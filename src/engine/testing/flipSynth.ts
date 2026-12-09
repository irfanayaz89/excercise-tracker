import { LANDMARK_COUNT, LM, type Landmark, type PoseSample } from '../types';

/**
 * Synthetic backflips, seen side-on in a portrait picture: a stick body standing on a floor, with
 * legs as two links, that dips, jumps, turns about its hips through the air and lands. All 33
 * points come out of the geometry, so the engine sees the same turn, hip height and feet a real
 * flip would give it. Angles: 0 = upright; positive leans towards +x (the right of the picture).
 */

const W = 720;
const H = 1280;
const FLOOR = 1000;
const THIGH = 150;
const SHIN = 150;
const TORSO = 220;
/** Standing hip height above the floor line. */
const HIP_UP = THIGH + SHIN;

interface P {
  x: number;
  y: number;
}

export type Landing = 'clean' | 'deep' | 'step' | 'knees' | 'hands' | 'sit' | 'none';

export interface FlipOptions {
  fps?: number;
  startT?: number;
  /** Which way the body faces: +1 right, -1 left. */
  facing?: 1 | -1;
  /** Turn in the air, degrees: negative = backwards, positive = forwards (a front flip). Default -360. */
  turn?: number;
  /** Time in the air (ms). */
  flightMs?: number;
  /** How high the hips rise, in standing body lengths (shoulder to ankle). */
  rise?: number;
  /** Knees pulled to the chest mid-air (0 = straight body, a layout). */
  tuck?: number;
  landing?: Landing;
  /** Hands reach the floor while upside down (a back handspring). */
  handsMidFlip?: boolean;
  /** Turned sideways in the air: the shoulders show their full width (side flip, twist). */
  sideways?: boolean;
  /** The model loses the body while it is upside down (frames with nobody found). */
  dropInverted?: boolean;
  /** Every duration stretched by this (a slow-motion video). */
  slow?: number;
  /** Standing still before the flip (ms). */
  standMs?: number;
  /** Standing after landing (ms). */
  afterMs?: number;
  /** Where the body stands across the picture (px). */
  x?: number;
  /** Visibility of every seen point. */
  vis?: number;
}

const ease = (x: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
const rad = (d: number) => (d * Math.PI) / 180;

/** A pose: hip position, the body's angle, and the joints' shape. */
interface Pose {
  hip: P;
  angle: number;
  /** Thigh and shin directions from straight down, towards the way the body faces (degrees). */
  thigh: number;
  shin: number;
  /** Arm direction from hanging down, towards the way the body faces (degrees). */
  arm: number;
  wide?: boolean;
  /** Force the hands to the floor. */
  handsFloor?: boolean;
  /** Force the knees to the floor. */
  kneesFloor?: boolean;
  /** The leg directions are in the picture's frame (feet planted), not the trunk's. */
  worldLegs?: boolean;
}

/** A standing or landing pose with the feet on the floor at `x`: dip `c` bends hips and knees. */
function onFloor(x: number, f: number, c: number, lean: number, arm: number): Pose {
  return legsDown(x, f, 60 * c, -45 * c, lean, arm);
}

/** Feet planted at `x` with these thigh and shin directions. */
function legsDown(x: number, f: number, thigh: number, shin: number, lean: number, arm: number): Pose {
  const kx = x - f * SHIN * Math.sin(rad(shin));
  const ky = FLOOR - SHIN * Math.cos(rad(shin));
  const hip = { x: kx - f * THIGH * Math.sin(rad(thigh)), y: ky - THIGH * Math.cos(rad(thigh)) };
  return { hip, angle: f * lean, thigh, shin, arm, worldLegs: true };
}

function render(t: number, p: Pose, f: number, vis: number): PoseSample {
  const a = rad(p.angle);
  // Body frame: x forward along the facing, y down; turned by the body's angle about the hips.
  const at = (bx: number, by: number): P => {
    const x = f * bx;
    return { x: p.hip.x + x * Math.cos(a) - by * Math.sin(a), y: p.hip.y + x * Math.sin(a) + by * Math.cos(a) };
  };
  const dir = (deg: number, len: number) => ({ x: len * Math.sin(rad(deg)), y: len * Math.cos(rad(deg)) });
  // Legs are drawn relative to the trunk, so take the lean out of floor poses (their legs are absolute).
  const k = dir(p.thigh, THIGH);
  const an = { x: k.x + dir(p.shin, SHIN).x, y: k.y + dir(p.shin, SHIN).y };
  const leanOut = (q: { x: number; y: number }) => {
    // Rotate a world-frame leg offset back into the body frame (so `at` rotates it forward again).
    const c = Math.cos(-a);
    const s = Math.sin(-a);
    const wx = f * q.x;
    return { x: f * (wx * c - q.y * s), y: wx * s + q.y * c };
  };
  const kneeB = p.worldLegs ? leanOut(k) : k;
  const ankleB = p.worldLegs ? leanOut(an) : an;
  const sw = p.wide ? 0.45 * TORSO : 6;
  const e = dir(p.arm, 120);
  const wr = dir(p.arm + 10, 110);
  const pts: P[] = new Array(LANDMARK_COUNT).fill(null).map(() => ({ x: 0, y: 0 }));
  const set = (i: number, q: P) => (pts[i] = q);
  set(LM.nose, at(28, -TORSO - 60));
  set(LM.leftEye, at(20, -TORSO - 70));
  set(LM.rightEye, at(20, -TORSO - 70));
  set(LM.leftEar, at(-4, -TORSO - 64));
  set(LM.rightEar, at(-4, -TORSO - 64));
  set(LM.mouthLeft, at(22, -TORSO - 44));
  set(LM.mouthRight, at(22, -TORSO - 44));
  for (const [s, side] of [
    [LM.leftShoulder, -1],
    [LM.rightShoulder, 1],
  ] as const) {
    const base = at(0, -TORSO);
    // Shoulder width shows across the picture (perpendicular to the trunk).
    set(s, { x: base.x + side * sw * Math.cos(a), y: base.y + side * sw * Math.sin(a) });
  }
  set(LM.leftElbow, at(e.x, -TORSO + e.y));
  set(LM.rightElbow, at(e.x, -TORSO + e.y));
  set(LM.leftWrist, at(e.x + wr.x, -TORSO + e.y + wr.y));
  set(LM.rightWrist, at(e.x + wr.x, -TORSO + e.y + wr.y));
  set(LM.leftHip, at(0, -2));
  set(LM.rightHip, at(0, 2));
  set(LM.leftKnee, at(kneeB.x, kneeB.y));
  set(LM.rightKnee, at(kneeB.x, kneeB.y));
  set(LM.leftAnkle, at(ankleB.x, ankleB.y));
  set(LM.rightAnkle, at(ankleB.x, ankleB.y));
  if (p.handsFloor) {
    const wx = pts[LM.leftWrist].x;
    set(LM.leftWrist, { x: wx, y: FLOOR - 4 });
    set(LM.rightWrist, { x: wx, y: FLOOR - 4 });
  }
  if (p.kneesFloor) {
    set(LM.leftKnee, { x: pts[LM.leftKnee].x, y: FLOOR - 4 });
    set(LM.rightKnee, { x: pts[LM.rightKnee].x, y: FLOOR - 4 });
  }
  const la = pts[LM.leftAnkle];
  set(LM.leftHeel, { x: la.x - f * 22, y: la.y + 8 });
  set(LM.rightHeel, { x: la.x - f * 22, y: la.y + 8 });
  set(LM.leftFootIndex, { x: la.x + f * 40, y: la.y + 10 });
  set(LM.rightFootIndex, { x: la.x + f * 40, y: la.y + 10 });
  const landmarks: Landmark[] = pts.map((q) => ({ x: q.x / W, y: q.y / H, z: 0, visibility: vis, presence: vis }));
  return { t, width: W, height: H, landmarks };
}

/** Standing still, side-on (the start pose). */
export function standFrames(startT: number, ms: number, o: Pick<FlipOptions, 'fps' | 'facing' | 'x' | 'vis'> = {}): PoseSample[] {
  const fps = o.fps ?? 30;
  const f = o.facing ?? 1;
  const dt = 1000 / fps;
  const out: PoseSample[] = [];
  for (let t = 0; t < ms; t += dt) {
    // A tiny sway, as a real standing body has.
    out.push(render(startT + t, onFloor((o.x ?? 360) + Math.sin(t / 300) * 0.5, f, 0, 0, 8), f, o.vis ?? 0.95));
  }
  return out;
}

/** One whole attempt: stand, dip, jump, turn, land, settle and stand. */
export function flipFrames(o: FlipOptions = {}): PoseSample[] {
  const fps = o.fps ?? 30;
  const f = o.facing ?? 1;
  const slow = o.slow ?? 1;
  const dt = 1000 / fps;
  const x0 = o.x ?? 360;
  const vis = o.vis ?? 0.95;
  const turn = o.turn ?? -360 * f;
  const flight = (o.flightMs ?? 600) * slow;
  const bodyLen = TORSO + HIP_UP;
  const rise = (o.rise ?? 0.3) * bodyLen;
  const tuck = o.tuck ?? 1;
  const landing = o.landing ?? 'clean';
  const stand = o.standMs ?? 1600;
  const dip = 350 * slow;
  const drive = 120 * slow;
  const absorb = 220 * slow;
  const up = 320 * slow;
  const after = o.afterMs ?? 1400;
  // Where the body comes down: a front flip travels forwards, a backflip a little back.
  const travel = turn * f > 0 ? 0.25 * bodyLen * f : -0.08 * bodyLen * f;
  const xL = x0 + travel;
  const t0 = o.startT ?? 1000;
  const out: PoseSample[] = [];
  const total = stand + dip + drive + flight + absorb + up + after;
  for (let el = 0; el < total; el += dt) {
    const t = t0 + el;
    let p: Pose;
    let gone = false;
    let e = el;
    if (e < stand) p = onFloor(x0, f, 0, 0, 8);
    else if ((e -= stand) < dip) {
      const k = ease(e / dip);
      p = onFloor(x0, f, k, 25 * k, 8 - 58 * k);
    } else if ((e -= dip) < drive) {
      const k = ease(e / drive);
      p = onFloor(x0, f, 1 - k, 25 * (1 - k), -50 + 220 * k);
    } else if ((e -= drive) < flight) {
      const s = e / flight;
      const tk = tuck * Math.sin(Math.PI * s);
      const angle = turn * ease(s);
      const hip = { x: x0 + (xL - x0) * s, y: FLOOR - HIP_UP - rise * Math.sin(Math.PI * s) };
      const thigh = 120 * tk;
      p = { hip, angle, thigh, shin: thigh - 140 * tk, arm: s < 0.3 ? 170 - 70 * (s / 0.3) : 100, wide: o.sideways };
      const inv = Math.abs((((angle % 360) + 540) % 360) - 180) > 100;
      if (inv && o.handsMidFlip) {
        // A handspring: the hips stay low and the hands go to the floor.
        p.hip = { x: hip.x, y: FLOOR - HIP_UP * 0.9 };
        p.handsFloor = true;
      }
      gone = !!o.dropInverted && inv;
    } else if ((e -= flight) < absorb + up + after) {
      // After touching down: the settled turn is the turn in the air, done the rest of the way
      // round by the legs for a full flip; a short one stays where it stopped.
      const k = e < absorb ? ease(e / absorb) : e < absorb + up ? 1 - ease((e - absorb) / up) : 0;
      const stepX = landing === 'step' ? Math.min(1, e / (absorb + up)) * 0.5 * bodyLen * -f : 0;
      if (landing === 'sit') {
        p = { hip: { x: xL - f * 30, y: FLOOR - 20 }, angle: -f * 30, thigh: 90, shin: 90, arm: 40 };
        p.handsFloor = true;
      } else if (landing === 'knees') {
        const base = onFloor(xL, f, 1, 20, 60);
        p = { ...base, hip: { x: base.hip.x, y: FLOOR - 0.6 * HIP_UP }, kneesFloor: true };
      } else if (landing === 'hands') {
        const base = onFloor(xL, f, 1, 70, 20);
        p = { ...base, handsFloor: true };
      } else if (landing === 'deep') {
        // Down into a full squat (hips just below the knees, knees ~0.25 body lengths up), then up.
        const kk = e < absorb ? ease(e / absorb) : e < absorb + up * 2 ? 1 - ease((e - absorb) / (up * 2)) : 0;
        p = legsDown(xL, f, 94 * kk, -30 * kk, 30 * kk, 60 * (1 - kk) + 8);
      } else if (landing === 'none') {
        gone = true;
        p = onFloor(xL, f, 0, 0, 8);
      } else {
        p = onFloor(xL + stepX, f, 0.55 * k, 15 * k, 80 - 72 * Math.min(1, e / (absorb + up)));
      }
      // A short flip stops where the air left it: a little short lands on the feet bent over
      // forwards; far short comes down on the back or head.
      const left = turn - Math.round(turn / 360) * 360;
      if (landing !== 'none' && Math.abs(left) > 40) {
        p =
          Math.abs(left) < 100
            ? { ...onFloor(xL, f, 0.6, 0, 30), angle: left }
            : { ...p, angle: left, hip: { x: xL, y: FLOOR - 40 }, worldLegs: true };
      }
    } else p = onFloor(xL, f, 0, 0, 8);
    out.push(gone ? { t, width: W, height: H, landmarks: [] } : render(t, p, f, vis));
  }
  return out;
}

/** Frames of a 24 fps source filmed at 30 fps: every fourth frame repeats the one before it. */
export function withDuplicates(frames: PoseSample[]): PoseSample[] {
  return frames.map((s, i) => (i % 5 === 4 && i > 0 ? { ...frames[i - 1], t: s.t } : s));
}

/** Shift every point across the picture (a cut to another shot). */
export function shifted(frames: PoseSample[], dx: number): PoseSample[] {
  return frames.map((s) => ({ ...s, landmarks: s.landmarks.map((l) => ({ ...l, x: l.x + dx / W })) }));
}

export const FLIP_FRAME = { W, H, FLOOR, bodyLen: TORSO + HIP_UP };

export interface SquatOptions {
  fps?: number;
  startT?: number;
  facing?: 1 | -1;
  /** Standing still before the first rep (ms). */
  standMs?: number;
  reps?: number;
  /** Thigh direction at the bottom, from straight down (90 = level). Default 70 (knee about 75°). */
  thigh?: number;
  /** Shin lean at the bottom, backwards from straight down. Default 30. */
  shin?: number;
  /** Trunk lean forward at the bottom (degrees). Default 30. */
  lean?: number;
  downMs?: number;
  upMs?: number;
  /** A pause at the bottom (ms). */
  bottomMs?: number;
  /** Standing between reps and after the last (ms). */
  betweenMs?: number;
  vis?: number;
}

/**
 * Bodyweight squats, side-on in a portrait picture: standing, hips back and down to the depth
 * asked for, the trunk leaning in, arms reaching forward, and back up to standing.
 */
export function squatFrames(o: SquatOptions = {}): PoseSample[] {
  const fps = o.fps ?? 30;
  const f = o.facing ?? 1;
  const dt = 1000 / fps;
  const vis = o.vis ?? 0.95;
  const thigh = o.thigh ?? 70;
  const shin = o.shin ?? 30;
  const lean = o.lean ?? 30;
  const pose = (c: number) => legsDown(360, f, thigh * c, -shin * c, lean * c, 8 + 75 * c);
  const out: PoseSample[] = [];
  let t = o.startT ?? 1000;
  const span = (ms: number, c: (k: number) => number) => {
    for (let s = 0; s < ms; s += dt) out.push(render(t + s, pose(c(s / ms)), f, vis));
    t += ms;
  };
  span(o.standMs ?? 3500, () => 0);
  for (let i = 0; i < (o.reps ?? 1); i++) {
    span(o.downMs ?? 1200, (k) => ease(k));
    span(o.bottomMs ?? 150, () => 1);
    span(o.upMs ?? 1000, (k) => 1 - ease(k));
    span(o.betweenMs ?? 500, () => 0);
  }
  return out;
}
