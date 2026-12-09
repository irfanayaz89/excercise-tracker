import type { EngineConfig } from './config';
import type { FramingCheck, PlankCheck } from './gates';
import { angleDeg, median } from './geometry';
import type { MissReason, RepEvent, RepFault, RepRecord } from './repCounter';
import { percentile } from './smoothing';
import type { TrackedPose } from './tracker';
import { LM, type BodyMetrics, type Vec2 } from './types';

/**
 * Backflips, seen side-on from a phone standing 3–5 m away (a tripod, or propped up at hip height).
 *
 * A flip is read the way coaches and published somersault counters read it: stand, crouch, take
 * off, turn backwards through the air, land on the feet and stand. Two signals carry it:
 * - the body's turn: the hip→shoulder line's angle from upright, unwrapped frame to frame so a whole
 *   turn adds up to 360° instead of folding back (the shared tilt helpers fold upright and upside
 *   down together, so they can't be used here);
 * - the jump: the hips' height over the standing height, and the feet against the floor line.
 *
 * The pose model often loses the body for a few frames while it is upside down and tucked (its
 * person detector leans on the face). Those frames are simply missing: the turn across the gap is
 * filled from the turning speed on either side of it, and the result is checked against the
 * landing, so a lost middle never by itself makes or breaks a flip.
 *
 * Direction: "backwards" is against the way the user faced while standing (nose ahead of the ears,
 * toes ahead of the heels), so a mirrored video gives the same answer.
 *
 * Edge cases handled (each has a test in __tests__/backflip.test.ts):
 * - a jump, a tuck jump or an arm swing that never turns far → nothing (noise)
 * - a front flip (turning the way the user faces) → miss "front-flip"
 * - hands on the floor mid-flip (back handspring, walkover) → miss "handspring"
 * - turning sideways (side flip, aerial, twist; a front-on camera) → miss "side-flip"
 * - landing short of upright → miss "under-rotated"; on the knees → "knees-down"; hands down →
 *   "hands-down"; sitting or falling back → "fell"
 * - far too long in the air (a trampoline, a raised take-off) → miss "too-high"
 * - landed in a deep squat → fault "deep-landing"; stepping out → fault "step-out"
 * - the body lost for longer than `maxGapMs` mid-air → attempt dropped (noise)
 * - a jump cut in the picture (a video edit, another person) → the attempt and floor are reset
 * - repeated frames (a 24/25 fps video filmed at 30 fps) → harmless: a repeat adds no turn, and
 *   turning speed is only used across gaps, averaged over frames
 * - a single frame whose angle jumps further than any body can turn (left/right labels swapped) →
 *   ignored
 * Screen-test mode (a video on a TV) turns the time limits off: slow motion stretches flights many
 * times over.
 */

const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Wraps an angle difference into (-180, 180]. */
export function wrap180(d: number): number {
  let x = ((((d + 180) % 360) + 360) % 360) - 180;
  if (x === -180) x = 180;
  return x;
}

/** One frame's backflip measurements, in pixels unless noted. */
export interface FlipReading {
  t: number;
  width: number;
  height: number;
  hip: Vec2 | null;
  shoulder: Vec2 | null;
  /** Nose, or the ears' middle. */
  head: Vec2 | null;
  /** Lowest seen ankle (the one nearest the floor). */
  ankle: Vec2 | null;
  /** Lowest seen knee. */
  knee: Vec2 | null;
  /** Lowest seen hand. */
  wrist: Vec2 | null;
  /** Shoulder-to-hip length (px). */
  torsoPx: number | null;
  /** Shoulder width (px), when both shoulders are seen. */
  shoulderW: number | null;
  /** Hip–knee–ankle angle of the seen leg (180 = straight). */
  kneeDeg: number | null;
  /**
   * The body's angle from upright (degrees, -180..180): the hip→shoulder line, or hip→head when the
   * shoulders are lost. 0 = upright, positive = leaning towards +x (the right of the picture).
   */
  angle: number | null;
  /** Which way the user faces in the picture: +1 right, -1 left, 0 unknown. */
  facing: -1 | 0 | 1;
}

/** Points the counter trusts: seen this frame (not a value held over from an earlier one). */
function seen(pose: TrackedPose, cfg: EngineConfig, i: number): boolean {
  return pose.vis[i] >= cfg.minVisibility && !pose.held[i];
}

export function readFlip(pose: TrackedPose, cfg: EngineConfig): FlipReading | null {
  if (!pose.detected) return null;
  const P = pose.points;
  const ok = (i: number) => seen(pose, cfg, i);
  const pair = (l: number, r: number): Vec2 | null => (ok(l) && ok(r) ? mid(P[l], P[r]) : ok(l) ? P[l] : ok(r) ? P[r] : null);
  const lowest = (l: number, r: number): Vec2 | null =>
    ok(l) && ok(r) ? (P[l].y >= P[r].y ? P[l] : P[r]) : ok(l) ? P[l] : ok(r) ? P[r] : null;
  const hip = pair(LM.leftHip, LM.rightHip);
  const shoulder = pair(LM.leftShoulder, LM.rightShoulder);
  const ears = pair(LM.leftEar, LM.rightEar);
  const head = ok(LM.nose) ? P[LM.nose] : ears;
  if (!hip || (!shoulder && !head)) return null;
  const top = shoulder ?? head!;
  const dx = top.x - hip.x;
  const dy = top.y - hip.y;
  const torsoPx = shoulder ? Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) : null;
  // A body can't be shorter than this in the picture: the hip and shoulder landed on top of each other.
  const angle = Math.hypot(dx, dy) > 4 ? (Math.atan2(dx, -dy) * 180) / Math.PI : null;

  // Facing: the nose sits ahead of the ears; the toes ahead of the heels.
  let facing: -1 | 0 | 1 = 0;
  const scale = torsoPx ?? Math.hypot(dx, dy);
  if (ok(LM.nose) && ears && Math.abs(P[LM.nose].x - ears.x) > 0.08 * scale) facing = P[LM.nose].x > ears.x ? 1 : -1;
  else {
    const toe = pair(LM.leftFootIndex, LM.rightFootIndex);
    const heel = pair(LM.leftHeel, LM.rightHeel);
    if (toe && heel && Math.abs(toe.x - heel.x) > 0.1 * scale) facing = toe.x > heel.x ? 1 : -1;
  }

  // The leg nearest the camera: the side with the better-seen knee.
  const leftLeg = ok(LM.leftHip) && ok(LM.leftKnee) && ok(LM.leftAnkle);
  const rightLeg = ok(LM.rightHip) && ok(LM.rightKnee) && ok(LM.rightAnkle);
  const leg = leftLeg && (!rightLeg || pose.vis[LM.leftKnee] >= pose.vis[LM.rightKnee]) ? 'left' : rightLeg ? 'right' : null;
  const kneeDeg =
    leg === 'left'
      ? angleDeg(P[LM.leftHip], P[LM.leftKnee], P[LM.leftAnkle])
      : leg === 'right'
        ? angleDeg(P[LM.rightHip], P[LM.rightKnee], P[LM.rightAnkle])
        : null;

  return {
    t: pose.t,
    width: pose.width,
    height: pose.height,
    hip,
    shoulder,
    head,
    ankle: lowest(LM.leftAnkle, LM.rightAnkle),
    knee: lowest(LM.leftKnee, LM.rightKnee),
    wrist: lowest(LM.leftWrist, LM.rightWrist),
    torsoPx,
    shoulderW:
      ok(LM.leftShoulder) && ok(LM.rightShoulder)
        ? Math.hypot(P[LM.leftShoulder].x - P[LM.rightShoulder].x, P[LM.leftShoulder].y - P[LM.rightShoulder].y)
        : null,
    kneeDeg,
    angle,
    facing,
  };
}

/** The shared per-frame measurements the session uses for identity, coverage and the start hold. */
export function flipMetrics(r: FlipReading): BodyMetrics {
  const centre = r.hip ?? r.shoulder!;
  const top = r.shoulder ?? r.head;
  // Rotation-invariant length, so turning upside down never looks like another person.
  const torso = r.torsoPx ?? (top && r.hip ? Math.hypot(top.x - r.hip.x, top.y - r.hip.y) : 60);
  return {
    t: r.t,
    side: 'left',
    elbowDeg: null,
    bodyLineDeg: null,
    hipOffset: null,
    kneeDeg: r.kneeDeg,
    neckDeg: null,
    trunkTiltDeg: null,
    shoulderHeight: null,
    wristOffset: null,
    elbowStack: null,
    forearmRise: null,
    shoulderStack: null,
    trunkLiftDeg: null,
    footRise: null,
    torsoPx: Math.max(torso, 1),
    hipCenter: { x: centre.x / r.width, y: centre.y / r.height },
  };
}

/**
 * Is the picture right for a backflip? The whole body standing in view, side-on, with room above the
 * head for the jump. Only used before and between flips: mid-air the body is expected to leave it.
 */
/**
 * An upside-down body counts as an upside-down picture only once it has stayed still this long. A
 * flip is upside down for a moment, but a slow-motion flip in a video (or one filmed at a jump in a
 * clip) can stay inverted for well over a second; a person standing in a picture that is really
 * upside down doesn't move.
 */
const FLIPPED_STILL_MS = 2500;
/** "Still": the hips moved less than this (torso lengths) while upside down. */
const FLIPPED_STILL_MOVE = 0.25;

export class FlipFramingGate {
  private lowVisSince: number | null = null;
  private flippedSince: number | null = null;
  private flippedHip: Vec2 | null = null;

  constructor(private cfg: EngineConfig) {}

  reset(): void {
    this.lowVisSince = null;
    this.flippedSince = null;
    this.flippedHip = null;
  }

  check(pose: TrackedPose | null): FramingCheck {
    const f = this.cfg.framing;
    if (!pose || !pose.detected) {
      this.lowVisSince = null;
      return { ok: false, issue: 'no-person', hint: null, meanVisibility: 0 };
    }
    const keys = [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip, LM.leftAnkle, LM.rightAnkle];
    const meanVis = keys.reduce((s, i) => s + pose.vis[i], 0) / keys.length;
    if (meanVis < f.lowLightVisibility) {
      if (this.lowVisSince === null) this.lowVisSince = pose.t;
    } else this.lowVisSince = null;
    const lowLight = this.lowVisSince !== null && pose.t - this.lowVisSince >= f.lowLightMs;
    const out = (issue: FramingCheck['issue']): FramingCheck => ({ ok: false, issue, hint: null, meanVisibility: meanVis });
    const r = readFlip(pose, this.cfg);
    if (!r || !r.hip) return out(lowLight ? 'low-light' : 'no-person');
    if (!r.head) return out('show-head');
    // The picture upside down (the phone stood on its head): head below the hips and the feet above
    // them, held still for a while. A flip, even a slow-motion one on a screen, keeps moving.
    if (r.head.y > r.hip.y && (!r.ankle || r.ankle.y < r.hip.y)) {
      const torso = r.torsoPx ?? Math.abs(r.head.y - r.hip.y) * 0.8;
      const moved = this.flippedHip ? Math.hypot(r.hip.x - this.flippedHip.x, r.hip.y - this.flippedHip.y) / Math.max(torso, 1) : 0;
      if (this.flippedSince === null || moved > FLIPPED_STILL_MOVE) {
        this.flippedSince = pose.t;
        this.flippedHip = r.hip;
      }
      if (pose.t - this.flippedSince >= Math.max(f.upsideDownMs, FLIPPED_STILL_MS)) return out('upside-down');
    } else {
      this.flippedSince = null;
      this.flippedHip = null;
    }
    if (!r.ankle) return out(lowLight ? 'low-light' : 'show-feet');
    // Feet on the bottom edge are about to leave the picture on landing.
    if (r.ankle.y / pose.height > 1 - f.edgeMargin) return out('show-feet');
    const span = (r.ankle.y - r.head.y) / pose.height;
    // A standing body taller than ~60% of the picture leaves no room above it for the jump.
    if (span > 0.62 || r.head.y / pose.height < 0.12) return out('move-back');
    if (span < 0.18) return out('move-closer');
    // Facing the phone: both shoulders wide apart. The turn can't be seen head-on.
    if (r.shoulderW !== null && r.torsoPx !== null && r.torsoPx > 0 && r.shoulderW / r.torsoPx > this.cfg.backflip.sideOnRatio + 0.1) {
      return out('turn-sideways');
    }
    return { ok: true, issue: null, hint: lowLight ? 'low-light' : null, meanVisibility: meanVis };
  }
}

/** The start: standing up straight with the legs straight. */
export function checkStandStart(r: FlipReading | null, cfg: EngineConfig): PlankCheck {
  const upright = r !== null && r.angle !== null && Math.abs(r.angle) <= cfg.backflip.standLeanDeg;
  const head = r?.head && r.hip ? r.head.y < r.hip.y : false;
  const legs = r?.kneeDeg == null || r.kneeDeg >= cfg.backflip.standKneeDeg;
  const ok = upright && head && legs;
  return { ok, issues: ok ? [] : ['stand-up'], variant: 'high' };
}

export type FlipPhase = 'standing' | 'airborne' | 'landing' | 'resting';

interface Stand {
  hipY: number;
  groundY: number;
  /** Shoulder to ankle (px). */
  bodyLen: number;
  facing: -1 | 0 | 1;
}

interface Attempt {
  takeoffT: number;
  /** Seen take-off (hips up, feet off) rather than inferred from a turn already under way. */
  seenTakeoff: boolean;
  peakRise: number;
  handTouch: boolean;
  wideFrames: number;
  frames: number;
  landT: number | null;
  settleEnd: number | null;
  /** While settling. */
  handsDown: boolean;
  kneesDown: boolean;
  sat: boolean;
  deep: boolean;
  ankleXs: number[];
  lastAngles: number[];
  /** How far the body had turned when the feet came down (degrees, absolute). */
  turnAtLand: number;
  /** Times the settle was extended because the body was still turning. */
  extended: number;
}

/** A new attempt, taking off at `t`. */
function newAttempt(t: number, seenTakeoff: boolean, rise: number): Attempt {
  return {
    takeoffT: t,
    seenTakeoff,
    peakRise: Math.max(0, rise),
    handTouch: false,
    wideFrames: 0,
    frames: 0,
    landT: null,
    settleEnd: null,
    handsDown: false,
    kneesDown: false,
    sat: false,
    deep: false,
    ankleXs: [],
    lastAngles: [],
    turnAtLand: 0,
    extended: 0,
  };
}

/** How many standing frames the floor and hip height are the median of. */
const STAND_WINDOW = 30;
/** Standing frames needed before a flip can start (and again after each one). */
const STAND_MIN = 6;
/** Fastest whole-body turn a person manages (deg/s); a jump past it between frames is a misread. */
const MAX_TURN_DPS = 2200;

/**
 * Backflip state machine:
 *
 *   standing ──(hips up, feet off / turning)──▶ airborne ──(feet back on the floor)──▶ landing
 *      ▲                                                                                  │
 *      └──────────────────── resting ◀──(judged after `settleMs`: rep or miss)───────────┘
 *
 * A rep counts once the landing has settled: feet on the floor, upright, nothing else touching down.
 */
export class FlipCounter {
  phase: FlipPhase = 'standing';
  count = 0;
  private stands: { hipY: number; groundY: number; bodyLen: number; facing: -1 | 0 | 1 }[] = [];
  /**
   * Recent upright frames with the feet in view, still or not: the fallback floor when someone goes
   * straight into a flip without first standing still (walking in, bouncing on the spot).
   */
  private loose: { t: number; hipY: number; groundY: number; bodyLen: number; facing: -1 | 0 | 1 }[] = [];
  private stand: Stand | null = null;
  private attempt: Attempt | null = null;
  /** Unwrapped turn since the last upright standing frame, starting from that frame's own angle. */
  private turn = 0;
  private lastAngle: number | null = null;
  private lastT: number | null = null;
  /** Turning speed (deg/s), smoothed. */
  private rate = 0;
  private spikes = 0;
  private lastHip: Vec2 | null = null;
  private lastHipT: number | null = null;
  private restSince: number | null = null;
  /** Hip speed (px/s), smoothed: up is negative y. */
  private hipVx = 0;
  private hipVy = 0;
  /** Fastest upward hip speed in the last moments (body lengths/s), fading. */
  private upBurst = 0;

  constructor(private cfg: EngineConfig) {}

  /** After a pause the user stands again before the set resumes: re-learn the floor. */
  restart(): void {
    this.upBurst = 0;
    this.hipVx = 0;
    this.hipVy = 0;
    // Learning the floor again already waits for a still stand; then a flip can come straight away.
    this.phase = 'standing';
    this.attempt = null;
    this.stands = [];
    this.loose = [];
    this.stand = null;
    this.resetTurn();
    this.restSince = null;
    this.lastHip = null;
  }

  /** The floor line (px), once learned. */
  get floorY(): number | null {
    return this.stand?.groundY ?? null;
  }

  /** How far the current attempt has turned (degrees, absolute). */
  get turnDeg(): number {
    return Math.abs(this.turn);
  }

  /** 0 standing, 1 once a whole turn is done (for the live gauge). */
  depthProgress(): number {
    if (this.phase !== 'airborne' && this.phase !== 'landing') return 0;
    return Math.min(1, Math.abs(this.turn) / 360);
  }

  private resetTurn(base: number | null = null): void {
    this.turn = base ?? 0;
    this.lastAngle = base;
    this.rate = 0;
    this.spikes = 0;
  }

  private get screenTest(): boolean {
    return this.cfg.backflip.screenTest;
  }

  /**
   * Adds this frame's angle to the running turn. Within a run of frames, a jump faster than any body
   * turns is a misread and skipped; across a gap (lost frames), the turn is filled from the speed
   * before the gap and the direction the body was already turning.
   */
  private track(angle: number, t: number): void {
    if (this.lastAngle === null || this.lastT === null) {
      this.lastAngle = angle;
      this.lastT = t;
      return;
    }
    const dt = t - this.lastT;
    let d = wrap180(angle - this.lastAngle);
    const frameMs = 50;
    if (dt <= frameMs * 2) {
      const limit = Math.max(90, (MAX_TURN_DPS * dt) / 1000);
      if (Math.abs(d) > limit) {
        // Three misreads in a row means the reading really moved (or we lost the thread): re-anchor.
        this.spikes += 1;
        if (this.spikes >= 3) {
          this.lastAngle = angle;
          this.lastT = t;
          this.spikes = 0;
        }
        return;
      }
    } else {
      // Gap: pick the number of half turns that best matches the speed before it.
      const expected = Math.abs(this.rate) > 200 ? (this.rate * dt) / 1000 : 0;
      // Only mid-flip: someone bent over who comes back into view standing just took the short way.
      const midFlip = this.attempt !== null || Math.abs(this.rate) > 200;
      const dir = !midFlip ? 0 : Math.abs(this.turn) > 45 ? Math.sign(this.turn) : Math.sign(this.rate);
      let best = d;
      let bestErr = Infinity;
      for (const k of [-1, 0, 1]) {
        const c = d + 360 * k;
        // Never turn back against an established direction across a gap: bodies don't reverse mid-air.
        if (dir !== 0 && Math.sign(c) === -dir && Math.abs(c) > 30) continue;
        const err = Math.abs(c - expected);
        if (err < bestErr) {
          bestErr = err;
          best = c;
        }
      }
      d = best;
    }
    this.spikes = 0;
    this.turn += d;
    if (dt > 0) this.rate = this.rate * 0.5 + ((d * 1000) / dt) * 0.5;
    this.lastAngle = angle;
    this.lastT = t;
  }

  /** Hip speed, and the burst of upward speed a jump starts with (walking away drifts up slowly). */
  private trackHip(hip: Vec2, t: number): void {
    if (this.lastHip && this.lastHipT !== null && t > this.lastHipT && t - this.lastHipT <= 150) {
      const dt = (t - this.lastHipT) / 1000;
      this.hipVx = this.hipVx * 0.5 + ((hip.x - this.lastHip.x) / dt) * 0.5;
      this.hipVy = this.hipVy * 0.5 + ((hip.y - this.lastHip.y) / dt) * 0.5;
      const L = this.stand?.bodyLen;
      const up = L ? -this.hipVy / L : 0;
      this.upBurst = Math.max(up, this.upBurst * Math.pow(0.5, dt / 0.15));
    } else {
      this.hipVx = 0;
      this.hipVy = 0;
    }
    this.lastHipT = t;
  }

  update(r: FlipReading): RepEvent | null {
    const c = this.cfg.backflip;
    const t = r.t;
    if (!r.hip || r.angle === null) return null;

    // A cut in the picture: the hips jump further than a body moves between frames (even mid-flip
    // they travel well under a third of a body length in 150 ms).
    const L = this.stand?.bodyLen ?? (r.torsoPx ? r.torsoPx * 2.2 : null);
    if (this.lastHip && this.lastT !== null && L && t - this.lastT <= 150) {
      const jump = Math.hypot(r.hip.x - this.lastHip.x, r.hip.y - this.lastHip.y) / L;
      if (jump > 0.5) {
        const was = this.attempt;
        this.restart();
        this.lastHip = r.hip;
        this.lastT = t;
        return was ? { type: 'noise', t } : null;
      }
    }
    // Between flips, back in view somewhere else after a gap (stepped out and back, a video looping
    // or cut): the floor and standing height learned before no longer hold. Learn them again.
    if (!this.attempt && this.stand && this.lastHip && this.lastT !== null && L && t - this.lastT > 150) {
      const moved = Math.hypot(r.hip.x - this.lastHip.x, r.hip.y - this.lastHip.y) / L;
      if (moved > 0.3) {
        this.restart();
        this.lastHip = r.hip;
        this.lastT = t;
        return null;
      }
    }
    // Gone too long mid-flip: the attempt can't be judged.
    if (this.attempt && this.lastT !== null && t - this.lastT > (this.screenTest ? c.maxGapMs * 5 : c.maxGapMs)) {
      this.attempt = null;
      this.phase = 'resting';
      this.restSince = null;
      this.resetTurn();
      this.lastT = t;
      this.lastHip = r.hip;
      return { type: 'noise', t };
    }

    this.track(r.angle, t);
    this.trackHip(r.hip, t);
    this.lastHip = r.hip;

    const upright = Math.abs(r.angle) <= c.standLeanDeg && r.head !== null && r.head.y < r.hip.y;
    switch (this.phase) {
      case 'resting':
      case 'standing':
        return this.onGround(r, upright);
      case 'airborne':
        return this.inAir(r);
      case 'landing':
        return this.settling(r);
    }
  }

  /** Standing (or getting back up): learn the floor; start an attempt on take-off. */
  private onGround(r: FlipReading, upright: boolean): RepEvent | null {
    const c = this.cfg.backflip;
    const t = r.t;
    const hip = r.hip!;
    const straight = r.kneeDeg === null || r.kneeDeg >= c.standKneeDeg;
    const L0 = this.stand?.bodyLen ?? (r.torsoPx ? r.torsoPx * 2.2 : null);
    // Learn the floor only from standing still: walking about (towards or away from the phone moves
    // the feet up and down the picture) would drag it along.
    const still = L0 === null || Math.hypot(this.hipVx, this.hipVy) / L0 < 0.6;
    const stillStanding = this.stand === null || Math.abs(hip.y - this.stand.hipY) < 0.12 * this.stand.bodyLen;
    if (upright && r.ankle && r.shoulder) {
      this.loose.push({
        t,
        hipY: hip.y,
        groundY: r.ankle.y,
        bodyLen: Math.hypot(r.shoulder.x - r.ankle.x, r.shoulder.y - r.ankle.y),
        facing: r.facing,
      });
      while (this.loose.length && t - this.loose[0].t > 2000) this.loose.shift();
    }
    if (upright && straight && r.ankle && r.shoulder && stillStanding && still) {
      this.stands.push({
        hipY: hip.y,
        groundY: r.ankle.y,
        bodyLen: Math.hypot(r.shoulder.x - r.ankle.x, r.shoulder.y - r.ankle.y),
        facing: r.facing,
      });
      if (this.stands.length > STAND_WINDOW) this.stands.shift();
      if (this.stands.length >= STAND_MIN) {
        const f = median(this.stands.map((s) => s.facing));
        this.stand = {
          hipY: median(this.stands.map((s) => s.hipY)),
          groundY: median(this.stands.map((s) => s.groundY)),
          bodyLen: median(this.stands.map((s) => s.bodyLen)),
          facing: f > 0 ? 1 : f < 0 ? -1 : 0,
        };
      }
      // Standing upright: the turn starts from here.
      this.resetTurn(r.angle);
      this.lastT = t;
      if (this.phase === 'resting') {
        this.restSince ??= t;
        if (t - this.restSince >= 300 && this.stand) this.phase = 'standing';
      }
      return null;
    }
    // Getting back up after a flip. (With nothing learned yet, after a cut or a gap, a flip straight
    // away is still caught below.)
    if (this.phase === 'resting' && this.stand) {
      if (!upright) this.restSince = null;
      return null;
    }
    // Already turning hard (take-off frames lost): it's an attempt all the same. Bending over to
    // reach the phone turns slowly, so it never passes for this.
    const turning = Math.abs(this.turn) > 120 && Math.abs(this.rate) > (this.screenTest ? 100 : 300);
    // Straight into a flip without a still stand first: take the floor from the last upright frames.
    // Those frames include the crouch before take-off, so take the standing end of each: the highest
    // hips, the lowest feet, the longest body.
    if (!this.stand && turning && this.loose.length >= 4) {
      const f = median(this.loose.map((x) => x.facing));
      this.stand = {
        hipY: percentile(
          this.loose.map((x) => x.hipY),
          0.1,
        )!,
        groundY: percentile(
          this.loose.map((x) => x.groundY),
          0.9,
        )!,
        bodyLen: percentile(
          this.loose.map((x) => x.bodyLen),
          0.9,
        )!,
        facing: f > 0 ? 1 : f < 0 ? -1 : 0,
      };
    }
    const s = this.stand;
    if (!s) return null;
    const rise = (s.hipY - hip.y) / s.bodyLen;
    const feetUp = !r.ankle || r.ankle.y < s.groundY - c.feetOff * s.bodyLen;
    // A jump drives the hips up fast (over 1.2 body lengths a second at take-off); walking away from
    // the phone only drifts them up the picture. Slow-motion video drives them up slower.
    const burst = this.upBurst >= (this.screenTest ? 0.25 : 1.2);
    const tookOff = rise >= c.takeoffRise && feetUp && burst;
    if (tookOff || turning) {
      this.phase = 'airborne';
      this.attempt = newAttempt(t, tookOff, rise);
      return this.inAir(r);
    }
    return null;
  }

  private nearFloor(p: Vec2 | null, s: Stand, share: number): boolean {
    return p !== null && p.y >= s.groundY - share * s.bodyLen;
  }

  private inAir(r: FlipReading): RepEvent | null {
    const c = this.cfg.backflip;
    const a = this.attempt!;
    const s = this.stand!;
    const t = r.t;
    const hip = r.hip!;
    a.frames += 1;
    const rise = (s.hipY - hip.y) / s.bodyLen;
    a.peakRise = Math.max(a.peakRise, rise);
    const inverted = r.angle !== null && Math.abs(r.angle) > 100;
    const handsDown = this.nearFloor(r.wrist, s, c.groundTouch);
    // Hands on the floor while upside down, holding the hips up: a handspring or walkover, not a flip.
    // (Hips already at the floor is a crash, judged as a fall.)
    if (inverted && handsDown && !this.nearFloor(hip, s, 0.3)) a.handTouch = true;
    if (r.shoulderW !== null && r.torsoPx !== null && r.torsoPx > 0 && r.shoulderW / r.torsoPx > c.sideOnRatio) a.wideFrames += 1;
    const sinceTakeoff = t - a.takeoffT;
    // Far longer "in the air" than any flip, without turning: it wasn't a take-off (walking off, a
    // misread floor). Drop it and learn the floor again.
    if (sinceTakeoff > (this.screenTest ? 3000 : 2500) && Math.abs(this.turn) < c.jumpOnlyDeg) {
      this.attempt = null;
      this.phase = 'resting';
      this.restSince = null;
      this.stands = [];
      this.loose = [];
      this.stand = null;
      this.resetTurn();
      return { type: 'noise', t };
    }
    const feetDown = r.ankle ? this.nearFloor(r.ankle, s, c.feetDown) : rise < 0 && !inverted;
    // Something other than the feet hit the floor first: the hips, or the head with no hands under it.
    const crashed = this.nearFloor(hip, s, c.sitHip) || (inverted && !handsDown && this.nearFloor(r.head ?? r.shoulder, s, c.groundTouch));
    if ((feetDown && rise < c.takeoffRise && !inverted && sinceTakeoff >= 80) || crashed) {
      this.phase = 'landing';
      a.landT = t;
      a.settleEnd = t + c.settleMs;
      a.turnAtLand = Math.abs(this.turn);
      return this.settling(r);
    }
    return null;
  }

  private settling(r: FlipReading): RepEvent | null {
    const c = this.cfg.backflip;
    const a = this.attempt!;
    const s = this.stand!;
    const t = r.t;
    const hip = r.hip!;
    // That was a hop, not the flip: a run-up jump, or a rebound straight into the flip. Seen in real
    // clips: a big hop, and the flip takes off from its landing. If the hop barely turned and the
    // body now leaves the floor again, or starts turning hard, the flip is this new take-off.
    if (a.turnAtLand < c.jumpOnlyDeg) {
      const rise = (s.hipY - hip.y) / s.bodyLen;
      const feetUp = !r.ankle || r.ankle.y < s.groundY - c.feetOff * s.bodyLen;
      const againUp = rise >= c.takeoffRise && feetUp;
      const turning = Math.abs(this.turn) - a.turnAtLand > 90;
      if (againUp || turning) {
        this.attempt = newAttempt(t, againUp, rise);
        this.phase = 'airborne';
        return this.inAir(r);
      }
    }
    if (this.nearFloor(r.wrist, s, c.groundTouch)) a.handsDown = true;
    if (this.nearFloor(r.knee, s, c.groundTouch * 0.8)) a.kneesDown = true;
    if (this.nearFloor(hip, s, c.sitHip)) a.sat = true;
    // Hips down level with the knees or below them (a full squat).
    if (r.knee && hip.y > r.knee.y - 0.02 * s.bodyLen) a.deep = true;
    if (r.ankle) a.ankleXs.push(r.ankle.x);
    if (r.angle !== null) {
      a.lastAngles.push(r.angle);
      if (a.lastAngles.length > 4) a.lastAngles.shift();
    }
    if (t < a.settleEnd!) return null;
    // Still turning fast (a slow, heavy landing, or a slow-motion video): give it a little longer.
    if (Math.abs(this.rate) > 250 && a.extended < 2) {
      a.extended += 1;
      a.settleEnd = t + c.settleMs / 2;
      return null;
    }
    return this.judge(t);
  }

  private judge(t: number): RepEvent {
    const c = this.cfg.backflip;
    const a = this.attempt!;
    const s = this.stand!;
    this.attempt = null;
    this.phase = 'resting';
    this.restSince = null;
    const signed = this.turn;
    const turned = Math.abs(signed);
    this.resetTurn();
    const flightMs = (a.landT ?? t) - a.takeoffT;
    const finalLean = a.lastAngles.length ? Math.abs(median(a.lastAngles.map((x) => wrap180(x)))) : 180;
    const miss = (reason: MissReason): RepEvent => ({
      type: 'miss',
      miss: { t, reason, minElbowDeg: null, rotationDeg: Math.round(turned) },
    });

    // Barely turned: a jump, not a flip attempt.
    if (turned < c.jumpOnlyDeg) return { type: 'noise', t };
    // Faster than any real flight: misread frames.
    if (!this.screenTest && a.seenTakeoff && flightMs < c.minFlightMs) return { type: 'noise', t };
    // Backwards is against the way the user faced; unknown facing gives the benefit of the doubt. A
    // front flip is named as one however it landed.
    if (s.facing !== 0 && Math.sign(signed) === s.facing && turned >= 180) return miss('front-flip');
    // Ending up sitting or lying down outranks how it got there.
    if (a.sat) return miss('fell');
    if (a.handTouch) return miss('handspring');
    if (a.frames >= 3 && a.wideFrames / a.frames > 0.5) return miss('side-flip');
    if (s.facing !== 0 && Math.sign(signed) === s.facing) return miss('front-flip');
    if (!this.screenTest && flightMs > c.maxFlightMs) return miss('too-high');
    if (a.kneesDown) return miss('knees-down');
    if (a.handsDown) return miss('hands-down');
    // Must have turned (nearly) all the way round and ended up standing.
    if (turned < c.minRotationDeg || finalLean > c.uprightDeg)
      return miss(turned > 400 && finalLean > c.uprightDeg ? 'fell' : 'under-rotated');

    const faults: RepFault[] = [];
    if (this.cfg.form.enabled) {
      if (a.deep) faults.push('deep-landing');
      const travel = a.ankleXs.length ? Math.max(...a.ankleXs) - Math.min(...a.ankleXs) : 0;
      if (travel / s.bodyLen > c.stepFault) faults.push('step-out');
    }
    this.count += 1;
    const rep: RepRecord = {
      index: this.count,
      startT: a.takeoffT,
      bottomT: a.landT ?? t,
      endT: t,
      durationMs: flightMs,
      minElbowDeg: null,
      maxElbowDeg: null,
      minBodyLineDeg: null,
      maxSag: 0,
      maxPike: 0,
      faults,
      score: Math.max(0, 100 - faults.length * 25),
      clean: faults.length === 0,
      rotationDeg: Math.round(turned),
      flightMs: Math.round(flightMs),
      jumpHeight: Math.round(a.peakRise * 100) / 100,
    };
    return { type: 'rep', rep };
  }
}
