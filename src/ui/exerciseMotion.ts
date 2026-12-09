import type { Exercise } from '@/engine/types';

/**
 * Figure poses for the guide animation: a stick figure doing each exercise as
 * the phone sees it (side-on; facing it for the side plank and pull-ups). Pure functions of
 * progress 0..1 through one loop, marked as worklets so they run on the UI
 * thread every frame. Drawn in the animation's box (320 wide, y 44–160): the
 * camera view spans x 8–222 and y 60–152, the floor is at y 142.
 */

export interface P {
  x: number;
  y: number;
}

export interface Figure {
  /** Joints, for tests. */
  pts: Record<string, P>;
  /** Trunk and legs. */
  body: string;
  /** Near arm. */
  arm: string;
  /** Side plank: the top arm. Empty path otherwise. */
  extra: string;
  head: P;
}

export const FLOOR_Y = 142;

/** One loop of the animation, in ms: a rep, a few breaths, or both sides of a side plank. */
export const MOTION_MS: Record<Exercise, number> = {
  pushup: 2600,
  squat: 3000,
  pullup: 3200,
  crunch: 3000,
  plank: 4000,
  sidePlank: 12000,
  backflip: 2800,
};

function ease(x: number): number {
  'worklet';
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return (1 - Math.cos(Math.PI * c)) / 2;
}

/** 0 → 1 → 0 over a loop, with a short pause at both ends. */
function repWave(p: number): number {
  'worklet';
  if (p < 0.1) return 0;
  if (p < 0.45) return ease((p - 0.1) / 0.35);
  if (p < 0.55) return 1;
  if (p < 0.9) return 1 - ease((p - 0.55) / 0.35);
  return 0;
}

function pt(p: P): string {
  'worklet';
  return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
}

function line(ps: P[]): string {
  'worklet';
  let d = `M${pt(ps[0])}`;
  for (let i = 1; i < ps.length; i++) d += ` L${pt(ps[i])}`;
  return d;
}

/** Push-up: elbows from locked (172°) to about 85° and back. */
function pushup(p: number): Figure {
  'worklet';
  const w = repWave(p);
  const U = 27.6;
  const F = 24.8;
  const th = ((172 - 87 * w) * Math.PI) / 180;
  const d = Math.sqrt(U * U + F * F - 2 * U * F * Math.cos(th));
  const wrist = { x: 40, y: FLOOR_Y };
  const shoulder = { x: 40, y: FLOOR_Y - d };
  const a = (U * U - F * F + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, U * U - a * a));
  const elbow = { x: 40 + h, y: FLOOR_Y - d + a };
  const ankle = { x: 206, y: FLOOR_Y - 3 };
  const hip = { x: shoulder.x + 0.36 * (ankle.x - shoulder.x), y: shoulder.y + 0.36 * (ankle.y - shoulder.y) };
  const len = Math.hypot(ankle.x - shoulder.x, ankle.y - shoulder.y);
  const ux = (ankle.x - shoulder.x) / len;
  const uy = (ankle.y - shoulder.y) / len;
  const head = { x: shoulder.x - ux * 12, y: shoulder.y - uy * 12 - 3 };
  return {
    pts: { shoulder, elbow, wrist, hip, ankle },
    body: line([shoulder, hip, ankle]),
    arm: line([shoulder, elbow, wrist]),
    extra: '',
    head,
  };
}

/** Crunch: shoulders curl up about 30° about the hips, pause, and lower. */
function crunch(p: number): Figure {
  'worklet';
  const c = repWave(p);
  const L = ((2 + 30 * c) * Math.PI) / 180;
  const T = 46 * (1 - 0.1 * c);
  const hip = { x: 118, y: FLOOR_Y - 6 };
  const shoulder = { x: hip.x - T * Math.cos(L), y: hip.y - T * Math.sin(L) };
  const knee = { x: 146, y: FLOOR_Y - 34 };
  const ankle = { x: 170, y: FLOOR_Y - 3 };
  const toe = { x: 178, y: FLOOR_Y - 2 };
  const ux = (hip.x - shoulder.x) / T;
  const uy = (hip.y - shoulder.y) / T;
  // Up from the trunk (away from the floor).
  const nx = uy;
  const ny = -ux;
  const hand = { x: shoulder.x + ux * 26 + nx * 7, y: shoulder.y + uy * 26 + ny * 7 };
  const head = { x: shoulder.x - ux * 12 + nx * 3, y: shoulder.y - uy * 12 + ny * 3 };
  return {
    pts: { shoulder, hip, knee, ankle, hand },
    body: line([shoulder, hip, knee, ankle, toe]),
    arm: line([shoulder, hand]),
    extra: '',
    head,
  };
}

/** Where the bar sits in the pull-up picture. */
export const BAR_Y = 70;

/**
 * Pull-up, facing the phone: from a dead hang the elbows bend out and down until
 * the chin clears the bar, then back to straight arms. Arms are two equal links
 * from the shoulders to the hands on the bar, as in the engine's synthetic poses.
 */
function pullup(p: number): Figure {
  'worklet';
  const w = repWave(p);
  const cx = 115;
  // Sized to hang inside the camera view: bar at y 70, feet just above the floor at a dead hang.
  const sw = 15;
  const L = 0.8 * sw;
  const shY = BAR_Y + (1.6 - 1.25 * w) * sw;
  const ls = { x: cx - sw / 2, y: shY };
  const rs = { x: cx + sw / 2, y: shY };
  const elbowOf = (s: P, hand: P, out: number): P => {
    const dx = hand.x - s.x;
    const dy = hand.y - s.y;
    const full = Math.hypot(dx, dy);
    const d = Math.min(2 * L - 0.001, full);
    const m = { x: s.x + (dx / full) * (d / 2), y: s.y + (dy / full) * (d / 2) };
    const h = Math.sqrt(Math.max(0, L * L - (d / 2) * (d / 2)));
    // Perpendicular to the upper-arm line, pointing away from the body.
    let nx = -dy / full;
    let ny = dx / full;
    if (nx * out < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { x: m.x + nx * h, y: m.y + ny * h };
  };
  const lw = { x: cx - 0.75 * sw, y: BAR_Y };
  const rw = { x: cx + 0.75 * sw, y: BAR_Y };
  const le = elbowOf(ls, lw, -1);
  const re = elbowOf(rs, rw, 1);
  const neck = { x: cx, y: shY };
  const hip = { x: cx, y: shY + 1.3 * sw };
  const lk = { x: cx - 4, y: hip.y + 16 };
  const rk = { x: cx + 4, y: hip.y + 16 };
  const la = { x: cx - 3.5, y: lk.y + 12 };
  const ra = { x: cx + 3.5, y: rk.y + 12 };
  return {
    pts: { shoulder: ls, elbow: le, wrist: lw, hip, ankle: la },
    body:
      line([ls, rs]) +
      ' ' +
      line([neck, hip]) +
      ' ' +
      line([{ x: cx - 5, y: hip.y }, lk, la]) +
      ' ' +
      line([{ x: cx + 5, y: hip.y }, rk, ra]),
    arm: line([ls, le, lw]),
    extra: line([rs, re, rw]),
    head: { x: cx, y: shY - 11 },
  };
}

/** Forearm plank: held still, breathing. */
function plank(p: number): Figure {
  'worklet';
  const b = Math.sin(2 * Math.PI * p);
  const shoulder = { x: 42, y: FLOOR_Y - 24 };
  const elbow = { x: 43, y: FLOOR_Y - 2 };
  const wrist = { x: 22, y: FLOOR_Y - 2 };
  const ankle = { x: 206, y: FLOOR_Y - 4 };
  const hip = { x: 122, y: FLOOR_Y - 14 + 0.8 * b };
  return {
    pts: { shoulder, elbow, wrist, hip, ankle },
    body: line([shoulder, hip, ankle]),
    arm: line([shoulder, elbow, wrist]),
    extra: '',
    head: { x: 30, y: FLOOR_Y - 29 + 0.3 * b },
  };
}

/**
 * Side plank, facing the phone: hips lift, hold, lower; then the other side
 * (the picture mirrors). First half of the loop is the left side.
 */
function sidePlank(p: number): Figure {
  'worklet';
  const second = p >= 0.5;
  const k = second ? (p - 0.5) * 2 : p * 2;
  const h = k < 0.12 ? ease(k / 0.12) : k < 0.7 ? 1 : k < 0.82 ? 1 - ease((k - 0.7) / 0.12) : 0;
  const shoulder = { x: 44, y: FLOOR_Y - 28 };
  const elbow = { x: 42, y: FLOOR_Y - 2 };
  const ankle = { x: 206, y: FLOOR_Y - 3 };
  const lineY = shoulder.y + ((124 - shoulder.x) / (ankle.x - shoulder.x)) * (ankle.y - shoulder.y);
  const floorHip = FLOOR_Y - 5;
  const hip = { x: 124, y: floorHip - (floorHip - lineY) * h };
  const hand = { x: shoulder.x - 2, y: shoulder.y - 6 - 24 * h };
  const head = { x: 32, y: FLOOR_Y - 33 };
  const m = (q: P): P => (second ? { x: 228 - q.x, y: q.y } : q);
  const S = m(shoulder);
  return {
    pts: { shoulder: S, elbow: m(elbow), hip: m(hip), ankle: m(ankle), hand: m(hand) },
    body: line([S, m(hip), m(ankle)]),
    arm: line([S, m(elbow)]),
    extra: line([S, m(hand)]),
    head: m(head),
  };
}

/** A direction `deg` from straight down, turned towards the way the figure faces (+x). */
function rel(deg: number, len: number): P {
  'worklet';
  const a = (deg * Math.PI) / 180;
  return { x: len * Math.sin(a), y: len * Math.cos(a) };
}

/**
 * Squat, side-on, facing right: from standing, hips back and down until the thighs are about level,
 * chest up with the arms reaching forward for balance, then back up tall.
 */
function squat(p: number): Figure {
  'worklet';
  const c = repWave(p);
  const X = 118;
  const ankle = { x: X, y: FLOOR_Y };
  // Shins tip forward, thighs fold back to about level, the trunk leans in a little.
  const shinD = rel(-32 * c, 14);
  const thighD = rel(86 * c, 16);
  const knee = { x: ankle.x - shinD.x, y: ankle.y - shinD.y };
  const hip = { x: knee.x - thighD.x, y: knee.y - thighD.y };
  const lean = 36 * c;
  const up = rel(180 - lean, 24);
  const shoulder = { x: hip.x + up.x, y: hip.y + up.y };
  const headD = rel(180 - lean - 6, 33);
  const armDeg = 6 + 84 * c;
  const e = rel(armDeg, 12);
  const elbow = { x: shoulder.x + e.x, y: shoulder.y + e.y };
  const w = rel(armDeg + 6, 11);
  const wrist = { x: elbow.x + w.x, y: elbow.y + w.y };
  return {
    pts: { shoulder, elbow, wrist, hip, knee, ankle },
    body: line([shoulder, hip, knee, ankle]),
    arm: line([shoulder, elbow, wrist]),
    extra: '',
    head: { x: hip.x + headD.x, y: hip.y + headD.y },
  };
}

/**
 * Backflip, side-on, facing right: stand, swing the arms back and dip, drive up, tuck and turn
 * backwards through a whole circle, land soft and stand. The camera view leaves room above the head.
 */
function backflip(p: number): Figure {
  'worklet';
  const X = 118;
  const THIGH = 16;
  const SHIN = 14;
  const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
  // Arm: upper arm and forearm nearly straight, `deg` from hanging down.
  const arm = (shoulder: P, deg: number, turn: number) => {
    const elbow = add(shoulder, rel(deg + turn, 12));
    return { elbow, wrist: add(elbow, rel(deg + turn + 12, 11)) };
  };
  // On the floor: feet fixed, the dip bends hips and knees (c 0..1), the trunk leans forward.
  const ground = (c: number, armDeg: number, lean: number): Figure => {
    const ankle = { x: X, y: FLOOR_Y };
    const shinD = rel(-45 * c, SHIN);
    const thighD = rel(60 * c, THIGH);
    const knee = { x: ankle.x - shinD.x, y: ankle.y - shinD.y };
    const hip = { x: knee.x - thighD.x, y: knee.y - thighD.y };
    const up = rel(180 - lean, 24);
    const shoulder = add(hip, up);
    const head = add(hip, rel(180 - lean - 6, 33));
    const a = arm(shoulder, armDeg, 0);
    return {
      pts: { shoulder, elbow: a.elbow, wrist: a.wrist, hip, knee, ankle },
      body: line([shoulder, hip, knee, ankle]),
      arm: line([shoulder, a.elbow, a.wrist]),
      extra: '',
      head,
    };
  };
  if (p < 0.12) return ground(0, 8, 0);
  if (p < 0.3) {
    const k = ease((p - 0.12) / 0.18);
    return ground(k, 8 - 58 * k, 22 * k);
  }
  if (p < 0.36) {
    const k = ease((p - 0.3) / 0.06);
    return ground(1 - k, -50 + 190 * k, 22 * (1 - k));
  }
  if (p < 0.72) {
    // In the air: the hips rise and fall, the body turns backwards a full circle around them.
    const s = (p - 0.36) / 0.36;
    const tuck = Math.sin(Math.PI * s);
    const turn = -360 * ease(s);
    const hip = { x: X, y: FLOOR_Y - THIGH - SHIN - 23 * Math.sin(Math.PI * s) };
    const t = (q: P): P => {
      const a = (turn * Math.PI) / 180;
      return { x: hip.x + q.x * Math.cos(a) - q.y * Math.sin(a), y: hip.y + q.x * Math.sin(a) + q.y * Math.cos(a) };
    };
    const kneeB = rel(120 * tuck, THIGH);
    const ankleB = add(kneeB, rel(120 * tuck - 140 * tuck, SHIN));
    const shoulderB = { x: 0, y: -24 };
    const armDeg = s < 0.3 ? 140 - 45 * (s / 0.3) : 95 - 15 * ((s - 0.3) / 0.7);
    const elbowB = add(shoulderB, rel(armDeg, 12));
    const wristB = add(elbowB, rel(armDeg + 12, 11));
    const shoulder = t(shoulderB);
    const knee = t(kneeB);
    const ankle = t(ankleB);
    const elbow = t(elbowB);
    const wrist = t(wristB);
    return {
      pts: { shoulder, elbow, wrist, hip, knee, ankle },
      body: line([shoulder, hip, knee, ankle]),
      arm: line([shoulder, elbow, wrist]),
      extra: '',
      head: t(rel(174, 33)),
    };
  }
  if (p < 0.8) {
    const k = ease((p - 0.72) / 0.08);
    return ground(0.7 * k, 80, 16 * k);
  }
  if (p < 0.95) {
    const k = ease((p - 0.8) / 0.15);
    return ground(0.7 * (1 - k), 80 - 72 * k, 16 * (1 - k));
  }
  return ground(0, 8, 0);
}

export function figureAt(exercise: Exercise, p: number): Figure {
  'worklet';
  switch (exercise) {
    case 'pushup':
      return pushup(p);
    case 'squat':
      return squat(p);
    case 'crunch':
      return crunch(p);
    case 'plank':
      return plank(p);
    case 'sidePlank':
      return sidePlank(p);
    case 'pullup':
      return pullup(p);
    case 'backflip':
      return backflip(p);
  }
}

/** A still frame for reduced motion: the exercise's working position. */
export const STILL_P: Record<Exercise, number> = { squat: 0.5, pushup: 0.5, pullup: 0.5, crunch: 0.5, plank: 0.25, sidePlank: 0.3, backflip: 0.53 };

/**
 * Head-on figures (front view: push-ups and the plank), as the phone sees you
 * facing it from the head end: the face, shoulders and both arms, with the body
 * running away from the camera. `arm` is the left arm, `extra` the right one.
 */
export function figureFrontAt(exercise: Exercise, p: number): Figure {
  'worklet';
  const cx = 115;
  let shY: number;
  let elbowOut: number;
  let elbowY: number;
  let handX: number;
  if (exercise === 'pushup') {
    const w = repWave(p);
    shY = 80 + 40 * w;
    elbowOut = 40 + 14 * w;
    elbowY = (shY + FLOOR_Y) / 2 + 4 * w;
    handX = 46;
  } else {
    // Plank (forearm), breathing.
    shY = 108 + 0.8 * Math.sin(2 * Math.PI * p);
    elbowOut = 36;
    elbowY = FLOOR_Y - 3;
    handX = 14;
  }
  const ls = { x: cx - 36, y: shY };
  const rs = { x: cx + 36, y: shY };
  const lw = { x: cx - handX, y: FLOOR_Y - 1 };
  const rw = { x: cx + handX, y: FLOOR_Y - 1 };
  const le = { x: cx - elbowOut, y: elbowY };
  const re = { x: cx + elbowOut, y: elbowY };
  return {
    pts: { shoulder: ls, elbow: le, wrist: lw, ankle: lw },
    // Shoulders, and the body running away from the camera behind them.
    body:
      line([ls, rs]) +
      ' ' +
      line([
        { x: cx, y: shY },
        { x: cx, y: shY + 14 },
      ]),
    arm: line([ls, le, lw]),
    extra: line([rs, re, rw]),
    head: { x: cx, y: shY - 15 },
  };
}
