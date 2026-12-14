'worklet';
// Runs on the UI thread (see OrbScene.tsx): every function here is a worklet.
/**
 * The dotted body: a jointed figure the orb's dots wrap around. Poses are in metres (y up; standing
 * faces +z, the camera; exercises are side-on along +x). Each dot belongs to one body part with a
 * fixed place on it, so a change of pose or build moves every dot smoothly.
 */

export type V3 = [number, number, number];
export type Pose = 'stand' | 'walk' | 'pushup' | 'squat' | 'pullup' | 'crunch' | 'plank' | 'sidePlank';
export type Muscles = 'none' | 'leaner' | 'stronger' | 'fitter' | 'move' | Exclude<Pose, 'stand' | 'walk'>;

/** How broad, how tall and where the weight sits, as multipliers of an average build. */
export interface Build {
  bG: number;
  bSh: number;
  bWa: number;
  bHp: number;
  bAm: number;
  bLg: number;
  bCh: number;
  bBe: number;
  bH: number;
}
export const BUILD0: Build = { bG: 1, bSh: 1, bWa: 1, bHp: 1, bAm: 1, bLg: 1, bCh: 1, bBe: 1, bH: 1 };
export const BUILD_KEYS = Object.keys(BUILD0) as (keyof Build)[];

type Joints = Record<string, V3>;
interface Frame {
  j: Joints;
  c: V3;
  prop: { type: 'floor' | 'mat' | 'bar'; x: number; y?: number };
  s: number;
  side: boolean;
}
type B2 = Build & { sw: number; hw: number };

const TAU = Math.PI * 2;
const wave = (ph: number) => 0.5 - 0.5 * Math.cos(TAU * ph);
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a: V3) => mul(a, 1 / (len(a) || 1));
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const Y = (p: V3, v: number): V3 => [p[0], p[1] + v, p[2]];

/** Two-bone reach: where the elbow or knee sits so both bones keep their length. */
function ik(a: V3, c: V3, l1: number, l2: number, hint: V3): V3 {
  const d = sub(c, a);
  const L0 = len(d) || 1e-6;
  const dir = mul(d, 1 / L0);
  const L = Math.min(L0, (l1 + l2) * 0.999);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n = nrm(sub(hint, mul(dir, dot(hint, dir))));
  return add(add(a, mul(dir, x)), mul(n, h));
}

const POSES: Record<Pose, (t: number, B: B2) => Frame> = {
  stand(t, B) {
    const br = Math.sin(t * 1.7) * 0.006;
    const { sw, hw } = B;
    const j: Joints = {
      pelvis: [0, 0.95, 0],
      neckB: [0, 1.47 + br, 0],
      head: [0, 1.63 + br, 0.015],
      shL: [sw, 1.42 + br, 0],
      shR: [-sw, 1.42 + br, 0],
      wrL: [sw + 0.09, 0.9, 0.05],
      wrR: [-sw - 0.09, 0.9, 0.05],
      hipL: [hw, 0.93, 0],
      hipR: [-hw, 0.93, 0],
      anL: [hw + 0.01, 0.08, -0.01],
      anR: [-hw - 0.01, 0.08, -0.01],
    };
    j.toL = add(j.anL, [0.01, -0.06, 0.13]);
    j.toR = add(j.anR, [-0.01, -0.06, 0.13]);
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [0.3, 0, -1]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [-0.3, 0, -1]);
    j.knL = ik(j.hipL, j.anL, 0.45, 0.43, [0, 0, 1]);
    j.knR = ik(j.hipR, j.anR, 0.45, 0.43, [0, 0, 1]);
    return { j, c: [0, 0.86, 0], prop: { type: 'floor', x: 0 }, s: 0, side: false };
  },
  walk(t, B) {
    const ph = (t / 1.15) % 1;
    const a = Math.sin(TAU * ph);
    const cph = Math.cos(TAU * ph);
    const { sw, hw } = B;
    const bob = 0.012 * Math.cos(2 * TAU * ph);
    const leg = (side: number, th: number, lift: number): [V3, V3] => [
      [side * hw, 0.92 + bob, 0],
      [side * (hw + 0.01), 0.92 + bob - 0.84 * Math.cos(th) + lift, 0.84 * Math.sin(th)],
    ];
    const [hipL, anL] = leg(1, 0.42 * a, 0.09 * Math.max(0, cph));
    const [hipR, anR] = leg(-1, -0.42 * a, 0.09 * Math.max(0, -cph));
    const j: Joints = {
      pelvis: [0, 0.94 + bob, 0],
      neckB: [0, 1.46 + bob, 0.02],
      head: [0, 1.62 + bob, 0.04],
      shL: [sw, 1.41 + bob, 0],
      shR: [-sw, 1.41 + bob, 0],
      hipL,
      hipR,
      anL,
      anR,
    };
    const arm = (sh: V3, s: number, ps: number) => add(sh, [s * 0.06, -0.52 * Math.cos(ps), 0.52 * Math.sin(ps)]);
    j.wrL = arm(j.shL, 1, -0.4 * a);
    j.wrR = arm(j.shR, -1, 0.4 * a);
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [0, 0, -1]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [0, 0, -1]);
    j.knL = ik(hipL, anL, 0.45, 0.43, [0, 0, 1]);
    j.knR = ik(hipR, anR, 0.45, 0.43, [0, 0, 1]);
    j.toL = add(anL, [0.01, -0.06, 0.13]);
    j.toR = add(anR, [-0.01, -0.06, 0.13]);
    return { j, c: [0, 0.86, 0], prop: { type: 'floor', x: 0 }, s: 0, side: false };
  },
  pushup(t, B) {
    const s = wave((t / 1.7) % 1);
    const { sw, hw } = B;
    const an: V3 = [-0.82, 0.09, 0];
    const L = 1.4;
    const shAt = (ys: number): V3 => [an[0] + Math.sqrt(L * L - (ys - an[1]) ** 2), ys, 0];
    const top = shAt(0.55);
    const sh = shAt(0.55 - 0.34 * s);
    const dir = nrm(sub(sh, an));
    const up: V3 = [-dir[1], dir[0], 0];
    const hip = add(an, mul(dir, 0.86));
    const j: Joints = {
      pelvis: hip,
      neckB: add(sh, add(mul(dir, 0.06), mul(up, 0.02))),
      head: add(sh, add(mul(dir, 0.22), mul(up, 0.04))),
      shL: [sh[0], sh[1], sw],
      shR: [sh[0], sh[1], -sw],
      hipL: [hip[0], hip[1], hw],
      hipR: [hip[0], hip[1], -hw],
      anL: [an[0], an[1], hw * 0.8],
      anR: [an[0], an[1], -hw * 0.8],
      wrL: [top[0] + 0.03, 0.03, sw + 0.07],
      wrR: [top[0] + 0.03, 0.03, -sw - 0.07],
    };
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [-1, 0.5, 0.9]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [-1, 0.5, -0.9]);
    j.knL = lerp3(j.hipL, j.anL, 0.52);
    j.knR = lerp3(j.hipR, j.anR, 0.52);
    j.toL = [an[0] + 0.04, 0, hw * 0.8];
    j.toR = [an[0] + 0.04, 0, -hw * 0.8];
    return { j, c: [-0.02, 0.32, 0], prop: { type: 'mat', x: -0.02 }, s, side: true };
  },
  squat(t, B) {
    const s = wave((t / 2.0) % 1);
    const { sw, hw } = B;
    const hip: V3 = [-0.28 * s, 0.92 - 0.43 * s, 0];
    const a = 0.12 + 0.55 * s;
    const td: V3 = [Math.sin(a), Math.cos(a), 0];
    const sh = add(hip, mul(td, 0.47));
    const be = -1.5 + 1.5 * s;
    const wr = add(sh, [0.54 * Math.cos(be), 0.54 * Math.sin(be), 0]);
    const j: Joints = {
      pelvis: hip,
      neckB: add(hip, mul(td, 0.53)),
      head: add(add(hip, mul(td, 0.69)), [0.02, 0, 0]),
      shL: [sh[0], sh[1], sw],
      shR: [sh[0], sh[1], -sw],
      hipL: [hip[0], hip[1], hw],
      hipR: [hip[0], hip[1], -hw],
      anL: [0, 0.08, hw + 0.05],
      anR: [0, 0.08, -hw - 0.05],
      wrL: [wr[0], wr[1], sw - 0.04],
      wrR: [wr[0], wr[1], -sw + 0.04],
    };
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [0, -1, 0.3]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [0, -1, -0.3]);
    j.knL = ik(j.hipL, j.anL, 0.45, 0.43, [1, 0, 0.2]);
    j.knR = ik(j.hipR, j.anR, 0.45, 0.43, [1, 0, -0.2]);
    j.toL = add(j.anL, [0.14, -0.06, 0.02]);
    j.toR = add(j.anR, [0.14, -0.06, -0.02]);
    return { j, c: [-0.08, 0.84, 0], prop: { type: 'floor', x: -0.04 }, s, side: true };
  },
  pullup(t, B) {
    const s = wave((t / 2.4) % 1);
    const { sw, hw } = B;
    const bar = 2.02;
    const sh: V3 = [-0.03 * s, 1.44 + 0.36 * s, 0];
    const pel = add(sh, [-0.03, -0.5, 0]);
    const j: Joints = {
      pelvis: pel,
      neckB: add(sh, [0.005, 0.06, 0]),
      head: add(sh, [0.03, 0.21, 0]),
      shL: [sh[0], sh[1], sw],
      shR: [sh[0], sh[1], -sw],
      wrL: [0.03, bar, sw + 0.14],
      wrR: [0.03, bar, -sw - 0.14],
      hipL: [pel[0], pel[1], hw],
      hipR: [pel[0], pel[1], -hw],
    };
    j.knL = add(j.hipL, [0.03, -0.44, 0]);
    j.knR = add(j.hipR, [0.03, -0.44, 0]);
    j.anL = add(j.knL, [-0.17, -0.38, -0.02]);
    j.anR = add(j.knR, [-0.17, -0.38, 0.02]);
    j.toL = add(j.anL, [0.06, -0.11, 0]);
    j.toR = add(j.anR, [0.06, -0.11, 0]);
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [0.25, -1, 0.9]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [0.25, -1, -0.9]);
    return { j, c: [0, 1.05, 0], prop: { type: 'bar', x: 0.03, y: bar + 0.03 }, s, side: true };
  },
  crunch(t, B) {
    const s = wave((t / 1.9) % 1);
    const { sw, hw } = B;
    const hip: V3 = [0.05, 0.11, 0];
    const a = 0.1 + 0.55 * s;
    const td: V3 = [-Math.cos(a), Math.sin(a), 0];
    const sh = add(hip, mul(td, 0.47));
    const head = add(hip, mul([-Math.cos(a + 0.08), Math.sin(a + 0.08), 0], 0.68));
    const j: Joints = {
      pelvis: hip,
      neckB: add(hip, mul(td, 0.53)),
      head,
      shL: [sh[0], sh[1], sw],
      shR: [sh[0], sh[1], -sw],
      hipL: [hip[0], hip[1], hw],
      hipR: [hip[0], hip[1], -hw],
      knL: [0.3, 0.47, hw + 0.02],
      knR: [0.3, 0.47, -hw - 0.02],
      anL: [0.55, 0.08, hw + 0.03],
      anR: [0.55, 0.08, -hw - 0.03],
      wrL: add(head, [0.02, 0, 0.11]),
      wrR: add(head, [0.02, 0, -0.11]),
    };
    j.toL = add(j.anL, [0.14, -0.06, 0]);
    j.toR = add(j.anR, [0.14, -0.06, 0]);
    j.elL = ik(j.shL, j.wrL, 0.29, 0.27, [0.3, 0.4, 1]);
    j.elR = ik(j.shR, j.wrR, 0.29, 0.27, [0.3, 0.4, -1]);
    return { j, c: [0.02, 0.3, 0], prop: { type: 'mat', x: 0 }, s, side: true };
  },
  plank(t, B) {
    const b = 0.012 * Math.sin(t * 1.5);
    const { sw, hw } = B;
    const an: V3 = [-0.85, 0.09, 0];
    const sh: V3 = [0.5, 0.33 + b * 0.3, 0];
    const dir = nrm(sub(sh, an));
    const up: V3 = [-dir[1], dir[0], 0];
    const hip = add(add(an, mul(dir, 0.86)), [0, b, 0]);
    const j: Joints = {
      pelvis: hip,
      neckB: add(sh, add(mul(dir, 0.06), mul(up, 0.02))),
      head: add(sh, add(mul(dir, 0.22), mul(up, 0.05))),
      shL: [sh[0], sh[1], sw],
      shR: [sh[0], sh[1], -sw],
      hipL: [hip[0], hip[1], hw],
      hipR: [hip[0], hip[1], -hw],
      elL: [sh[0] - 0.02, 0.04, sw - 0.02],
      elR: [sh[0] - 0.02, 0.04, -sw + 0.02],
      wrL: [sh[0] + 0.25, 0.03, sw - 0.06],
      wrR: [sh[0] + 0.25, 0.03, -sw + 0.06],
      anL: [an[0], an[1], hw * 0.8],
      anR: [an[0], an[1], -hw * 0.8],
    };
    j.knL = lerp3(j.hipL, j.anL, 0.52);
    j.knR = lerp3(j.hipR, j.anR, 0.52);
    j.toL = [an[0] + 0.04, 0, hw * 0.8];
    j.toR = [an[0] + 0.04, 0, -hw * 0.8];
    return { j, c: [-0.08, 0.28, 0], prop: { type: 'mat', x: -0.05 }, s: 0.6 + 0.4 * Math.sin(t * 1.5), side: true };
  },
  sidePlank(t, B) {
    const b = 0.01 * Math.sin(t * 1.4);
    const { sw, hw } = B;
    const anC: V3 = [-0.85, 0.13, 0];
    const shC: V3 = [0.5, 0.52 + b * 0.3, 0];
    const dir = nrm(sub(shC, anC));
    const hipC = add(add(anC, mul(dir, 0.86)), [0, b, 0]);
    const j: Joints = {
      pelvis: hipC,
      neckB: add(shC, mul(dir, 0.06)),
      head: add(shC, mul(dir, 0.22)),
      shR: Y(shC, -sw),
      shL: Y(shC, sw),
      hipR: Y(hipC, -hw),
      hipL: Y(hipC, hw),
      anR: Y(anC, -0.05),
      anL: Y(anC, 0.05),
      elR: [shC[0], 0.03, 0.02],
      wrR: [shC[0] + 0.02, 0.03, 0.27],
    };
    j.elL = Y(j.shL, 0.29);
    j.wrL = Y(j.elL, 0.27);
    j.knL = lerp3(j.hipL, j.anL, 0.52);
    j.knR = lerp3(j.hipR, j.anR, 0.52);
    j.toL = add(j.anL, [0.02, 0, 0.13]);
    j.toR = add(j.anR, [0.02, 0, 0.13]);
    return { j, c: [-0.1, 0.6, 0], prop: { type: 'mat', x: -0.05 }, s: 0.6 + 0.4 * Math.sin(t * 1.4), side: true };
  },
};

/** Which muscles light up, by body part and how far along the torso (0 hips, 1 neck). */
const MUSCLE: Record<Muscles, (n: string, t: number) => number> = {
  none: () => 0,
  leaner: (n, t) => (n === 'torso' && t > 0.08 && t < 0.55 ? 0.9 : 0),
  stronger: (n, t) => (/^(ua|fa)/.test(n) ? 0.9 : n === 'torso' && t > 0.6 ? 0.8 : 0),
  fitter: (n, t) => (/^(th|cf)/.test(n) ? 0.7 : n === 'torso' && t > 0.5 && t < 0.82 ? 0.6 : 0),
  move: (n) => (/^(th|cf|ft)/.test(n) ? 0.85 : 0),
  pushup: (n, t) => (/^ua/.test(n) ? 0.9 : /^fa/.test(n) ? 0.4 : n === 'torso' && t > 0.55 && t < 0.95 ? 0.9 : 0),
  squat: (n, t) => (/^th/.test(n) ? 1 : /^cf/.test(n) ? 0.35 : n === 'torso' && t < 0.18 ? 0.8 : 0),
  pullup: (n, t) => (/^ua/.test(n) ? 1 : /^(fa|hd)/.test(n) ? 0.6 : n === 'torso' && t > 0.45 ? 0.8 : 0),
  crunch: (n, t) => (n === 'torso' && t > 0.05 && t < 0.62 ? 1 : 0),
  plank: (n, t) => (n === 'torso' && t < 0.85 ? 0.85 : /^(th|ua)/.test(n) ? 0.35 : 0),
  sidePlank: (n, t) => (n === 'torso' && t < 0.8 ? 0.9 : /^(uaR|faR)$/.test(n) ? 0.4 : 0),
};

interface Seg {
  n: string;
  k: 'ball' | 'limb' | 'torso' | 'hand' | 'prop';
  w: number;
  a?: string;
  b?: string;
  r?: string;
  r0?: string;
  r1?: string;
  i0: number;
  i1: number;
}

const SEG_DEFS: Omit<Seg, 'i0' | 'i1'>[] = [
  { n: 'head', k: 'ball', w: 0.085, a: 'head', r: 'head' },
  { n: 'neck', k: 'limb', w: 0.012, a: 'neckB', b: 'head', r0: 'neck', r1: 'neck' },
  { n: 'torso', k: 'torso', w: 0.29 },
  { n: 'uaL', k: 'limb', w: 0.045, a: 'shL', b: 'elL', r0: 'ua0', r1: 'ua1' },
  { n: 'uaR', k: 'limb', w: 0.045, a: 'shR', b: 'elR', r0: 'ua0', r1: 'ua1' },
  { n: 'faL', k: 'limb', w: 0.035, a: 'elL', b: 'wrL', r0: 'fa0', r1: 'fa1' },
  { n: 'faR', k: 'limb', w: 0.035, a: 'elR', b: 'wrR', r0: 'fa0', r1: 'fa1' },
  { n: 'hdL', k: 'hand', w: 0.012, a: 'wrL', b: 'elL', r: 'hand' },
  { n: 'hdR', k: 'hand', w: 0.012, a: 'wrR', b: 'elR', r: 'hand' },
  { n: 'thL', k: 'limb', w: 0.08, a: 'hipL', b: 'knL', r0: 'th0', r1: 'th1' },
  { n: 'thR', k: 'limb', w: 0.08, a: 'hipR', b: 'knR', r0: 'th0', r1: 'th1' },
  { n: 'cfL', k: 'limb', w: 0.055, a: 'knL', b: 'anL', r0: 'cf0', r1: 'cf1' },
  { n: 'cfR', k: 'limb', w: 0.055, a: 'knR', b: 'anR', r0: 'cf0', r1: 'cf1' },
  { n: 'ftL', k: 'limb', w: 0.014, a: 'anL', b: 'toL', r0: 'ft', r1: 'ft' },
  { n: 'ftR', k: 'limb', w: 0.014, a: 'anR', b: 'toR', r0: 'ft', r1: 'ft' },
  { n: 'prop', k: 'prop', w: 0.07 },
];

type Knots = [number, number][];
const pw = (K: Knots, t: number) => {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (t <= K[i][0]) {
      const a = K[i - 1];
      const b = K[i];
      const x = (t - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * x * x * (3 - 2 * x);
    }
  return K[K.length - 1][1];
};
function radii(B: Build): Record<string, number> {
  const g = B.bG;
  return {
    head: 0.105,
    neck: 0.056 * g,
    ua0: 0.05 * B.bAm * g,
    ua1: 0.04 * B.bAm * g,
    fa0: 0.039 * B.bAm * g,
    fa1: 0.029 * g,
    hand: 0.036,
    th0: 0.088 * B.bLg * g,
    th1: 0.06 * B.bLg * g,
    cf0: 0.056 * B.bLg * g,
    cf1: 0.036 * g,
    ft: 0.03,
  };
}
function torsoK(B: Build): [Knots, Knots] {
  const g = B.bG;
  return [
    [
      [0, 0.165 * B.bHp * g],
      [0.3, 0.135 * B.bWa * g],
      [0.62, 0.16 * B.bCh * g],
      [0.86, 0.185 * B.bSh * g],
      [1, 0.07 * g],
    ],
    [
      [0, 0.11 * B.bHp * g],
      [0.3, 0.1 * B.bWa * B.bBe * g],
      [0.62, 0.12 * B.bCh * g],
      [0.86, 0.095 * g],
      [1, 0.055 * g],
    ],
  ];
}

/** Which body part each dot belongs to, and its fixed place on that part. */
function layout(N: number) {
  const segs: Seg[] = [];
  const PA = new Float32Array(N);
  const PB = new Float32Array(N);
  const U3 = new Float32Array(N * 3);
  const SID = new Uint8Array(N);
  const tot = SEG_DEFS.reduce((s, x) => s + x.w, 0);
  let i = 0;
  SEG_DEFS.forEach((d, si) => {
    const n = si === SEG_DEFS.length - 1 ? N - i : Math.round((d.w / tot) * N);
    const s: Seg = { ...d, i0: i, i1: i + n };
    segs.push(s);
    for (let k = 0; k < n; k++, i++) {
      SID[i] = si;
      const f = (k + 0.5) / n;
      if (s.k === 'limb') {
        PA[i] = -0.1 + 1.2 * f;
        PB[i] = k * 2.39996323;
      } else if (s.k === 'torso') {
        PA[i] = -0.1 + 1.1 * f;
        PB[i] = k * 2.39996323;
      } else if (s.k === 'prop') {
        PA[i] = f;
        PB[i] = (k * 0.6180339887) % 1;
      } else {
        const y = 1 - 2 * f;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const ph = k * 2.39996323;
        U3[i * 3] = Math.cos(ph) * r;
        U3[i * 3 + 1] = y;
        U3[i * 3 + 2] = Math.sin(ph) * r;
      }
    }
  });
  return { segs, PA, PB, U3, SID };
}

/** Where a floor, mat or bar dot sits, in metres, before centring. */
function propPoint(pr: Frame['prop'], q: number, g: number): V3 {
  if (pr.type === 'floor') {
    const k = g < 0.34 ? 0.62 : 1;
    return [pr.x + Math.cos(q * TAU) * 0.46 * k, 0, Math.sin(q * TAU) * 0.3 * k];
  }
  if (pr.type === 'bar') {
    const a = g * TAU;
    return [pr.x + Math.cos(a) * 0.014, (pr.y ?? 0) + Math.sin(a) * 0.014, -0.62 + 1.24 * q];
  }
  const x0 = pr.x - 1.0;
  const x1 = pr.x + 0.98;
  const zz = 0.36;
  const w = x1 - x0;
  let u = q * 2 * (w + 2 * zz);
  if (u < w) return [x0 + u, 0, -zz];
  if ((u -= w) < 2 * zz) return [x1, 0, -zz + u];
  if ((u -= 2 * zz) < w) return [x1 - u, 0, zz];
  return [x0, 0, zz - (u - w)];
}

const withSides = (build: Build): B2 => ({ ...build, sw: 0.17 * build.bSh * build.bG, hw: 0.09 * build.bHp * build.bG });

/** Number of body parts (the last is the floor, mat or bar). */
export const SEGS = SEG_DEFS.length;

/**
 * Every dot's place is a fixed mix of four vectors of its body part: O + X·a + Y·b + Z·c + X̂·d.
 * The dot's mix (a, b, c, d) changes only with the build, so each frame the CPU works out 16 body
 * parts and the GPU places the 2600 dots. That keeps the frame cheap on any phone.
 */
export interface BodyGpu {
  /** Per body part, already centred and scaled: O, X, Y and Z (3 floats each), part after part. */
  O: Float32Array;
  X: Float32Array;
  Y: Float32Array;
  Z: Float32Array;
  /** Per dot: its mix (a, b, c, d). */
  coef: Float32Array;
  /** Per dot: body part, light from, light to, and 1 for the body (0 for the floor, mat or bar). */
  meta: Float32Array;
  /** Blend from the old light to the new, the effort pulse, the scan line's height and whether it runs. */
  lit: [number, number, number, number];
  coefDirty: boolean;
  metaDirty: boolean;
  /** The floor, mat or bar's dots (from this index on) changed this frame. */
  propDirty: boolean;
  propStart: number;
}

export interface DottedBody {
  gpu: BodyGpu;
  st: { pose: Pose; side: boolean; s: number; yaw: number };
  set(pose: Pose, mus: Muscles, scan: boolean, instant: boolean): void;
  update(dt: number, time: number, build: Build, reduce: boolean): void;
  /** Every dot's x, y, z and light, worked out the way the GPU does (for tests). */
  evaluate(out: Float32Array): void;
}

/** Each body part's vectors for one frame, before centring and scaling. */
function partVectors(segs: Seg[], P0: Frame, out: Float32Array) {
  const { j } = P0;
  const pel = j.pelvis;
  const d0 = sub(j.neckB, pel);
  const TL = len(d0);
  const td = mul(d0, 1 / TL);
  let lat = sub(j.shL, j.shR);
  lat = nrm(sub(lat, mul(td, dot(lat, td))));
  const dep = cross(td, lat);
  const E1: V3 = [1, 0, 0];
  const E2: V3 = [0, 1, 0];
  const E3: V3 = [0, 0, 1];
  segs.forEach((s, si) => {
    let O: V3;
    let X: V3;
    let Yv: V3;
    let Z: V3;
    if (s.k === 'torso') [O, X, Yv, Z] = [pel, mul(td, TL), lat, dep];
    else if (s.k === 'limb') {
      const A = j[s.a!];
      const d = sub(j[s.b!], A);
      const L = len(d) || 1e-6;
      const dir = mul(d, 1 / L);
      const ref: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = nrm(cross(dir, ref));
      [O, X, Yv, Z] = [A, d, u, cross(dir, u)];
    } else if (s.k === 'ball') [O, X, Yv, Z] = [j[s.a!], td, lat, dep];
    else if (s.k === 'hand') [O, X, Yv, Z] = [add(j[s.a!], mul(nrm(sub(j[s.a!], j[s.b!])), 0.05)), E1, E2, E3];
    else [O, X, Yv, Z] = [[0, 0, 0], E1, E2, E3];
    out.set(O, si * 12);
    out.set(X, si * 12 + 3);
    out.set(Yv, si * 12 + 6);
    out.set(Z, si * 12 + 9);
  });
}

export function createBody(N: number): DottedBody {
  const { segs, PA, PB, U3, SID } = layout(N);
  const PROP = SEGS - 1;
  const propStart = segs[PROP].i0;
  const gpu: BodyGpu = {
    O: new Float32Array(SEGS * 3),
    X: new Float32Array(SEGS * 3),
    Y: new Float32Array(SEGS * 3),
    Z: new Float32Array(SEGS * 3),
    coef: new Float32Array(N * 4),
    meta: new Float32Array(N * 4),
    lit: [1, 1, -9, 0],
    coefDirty: true,
    metaDirty: true,
    propDirty: true,
    propStart,
  };
  for (let i = 0; i < N; i++) {
    gpu.meta[i * 4] = SID[i];
    gpu.meta[i * 4 + 3] = SID[i] === PROP ? 0 : 1;
  }

  /** Each dot's mix for this build (the floor, mat or bar's dots are placed directly, below). */
  let coefFor: number[] = [];
  const setCoefs = (B: Build) => {
    const S = 1.02 * B.bH;
    const R = radii(B);
    const [KW, KD] = torsoK(B);
    const c = gpu.coef;
    for (const s of segs) {
      if (s.k === 'prop') continue;
      for (let i = s.i0; i < s.i1; i++) {
        const o = i * 4;
        const t = PA[i];
        const th = PB[i];
        if (s.k === 'torso') {
          const cap = t < 0 ? -t / 0.1 : 0;
          const tt = Math.max(0, t);
          const f = Math.sqrt(Math.max(0, 1 - cap * cap));
          c[o] = t < 0 ? 0 : tt;
          c[o + 1] = Math.cos(th) * pw(KW, tt) * f;
          c[o + 2] = Math.sin(th) * pw(KD, tt) * f;
          c[o + 3] = t < 0 ? -cap * 0.07 * S : 0;
        } else if (s.k === 'limb') {
          const r0 = R[s.r0!];
          const r1 = R[s.r1!];
          const cap = t < 0 ? -t / 0.1 : t > 1 ? (t - 1) / 0.1 : 0;
          const tt = Math.min(1, Math.max(0, t));
          const r = r0 + (r1 - r0) * tt;
          const rc = r * Math.sqrt(Math.max(0, 1 - cap * cap));
          c[o] = tt;
          c[o + 1] = Math.cos(th) * rc;
          c[o + 2] = Math.sin(th) * rc;
          c[o + 3] = (t < 0 ? -cap * r : t > 1 ? cap * r : 0) * S;
        } else {
          const r = R[s.r!];
          const ux = U3[i * 3];
          const uy = U3[i * 3 + 1];
          const uz = U3[i * 3 + 2];
          // The head is an upright egg turned with the chest; a hand is a ball.
          if (s.k === 'ball') [c[o], c[o + 1], c[o + 2]] = [uy * 1.12 * r, ux * r, uz * r];
          else [c[o], c[o + 1], c[o + 2]] = [ux * r, uy * r, uz * r];
          c[o + 3] = 0;
        }
      }
    }
    gpu.coefDirty = true;
  };

  const vA = new Float32Array(SEGS * 12);
  const vB = new Float32Array(SEGS * 12);
  let propKey = '';
  let prev: Pose | null = null;
  let prevFrame: Frame | null = null;
  let k = 1;
  let mus: Muscles = 'none';
  let scan = false;
  let primed = false;
  let litK = 1;
  let pulse = 1;
  const st = { pose: 'stand' as Pose, side: false, s: 0, yaw: 0 };
  const litTarget = (m: Muscles, i: number) => {
    const s = segs[SID[i]];
    const fn = MUSCLE[m] ?? MUSCLE.none;
    return s.k === 'prop' ? 0 : fn(s.n, s.k === 'torso' ? Math.max(0, PA[i]) : 0);
  };

  return {
    gpu,
    st,
    set(pose, m, sc, instant) {
      if (pose !== st.pose) {
        prev = st.pose;
        st.pose = pose;
        k = instant || !primed ? 1 : 0;
      }
      if (m !== mus) {
        mus = m;
        // Start the fade from wherever the light is now.
        const M = gpu.meta;
        for (let i = 0; i < N; i++) {
          const o = i * 4;
          M[o + 1] = M[o + 1] + (M[o + 2] - M[o + 1]) * litK;
          M[o + 2] = litTarget(m, i);
        }
        litK = instant ? 1 : 0;
        gpu.metaDirty = true;
      }
      scan = sc;
    },
    update(dt, time, build, reduce) {
      if (BUILD_KEYS.some((key, n) => Math.abs(build[key] - (coefFor[n] ?? -1)) > 1e-4)) {
        coefFor = BUILD_KEYS.map((key) => build[key]);
        setCoefs(build);
      }
      const B = withSides(build);
      const cur = POSES[st.pose](time, B);
      st.side = cur.side;
      st.s = cur.s;
      const S = 1.02 * build.bH;
      let e = 1;
      partVectors(segs, cur, vB);
      if (k < 1 && prev) {
        k = Math.min(1, k + dt / 0.9);
        e = k * k * (3 - 2 * k);
        prevFrame = POSES[prev](time, B);
        partVectors(segs, prevFrame, vA);
      } else prevFrame = null;
      const ca = prevFrame?.c ?? cur.c;
      const cb = cur.c;
      for (let si = 0; si < SEGS; si++) {
        const o = si * 12;
        for (let a = 0; a < 3; a++) {
          const mix = (n: number) => (prevFrame ? vA[o + n] + (vB[o + n] - vA[o + n]) * e : vB[o + n]);
          const c = ca[a] + (cb[a] - ca[a]) * e;
          // The floor, mat or bar's dots carry their own places, so its part is the identity.
          gpu.O[si * 3 + a] = si === PROP ? 0 : (mix(a) - c) * S;
          gpu.X[si * 3 + a] = si === PROP ? mix(3 + a) : mix(3 + a) * S;
          gpu.Y[si * 3 + a] = si === PROP ? mix(6 + a) : mix(6 + a) * S;
          gpu.Z[si * 3 + a] = si === PROP ? mix(9 + a) : mix(9 + a) * S;
        }
      }
      // The floor, mat or bar: placed here (a few dozen dots), and only when it moves.
      const pk = `${JSON.stringify(cur.prop)}|${prevFrame ? JSON.stringify(prevFrame.prop) : ''}|${e.toFixed(4)}|${cb}|${ca}|${S}`;
      if (pk !== propKey) {
        propKey = pk;
        const s = segs[PROP];
        for (let i = s.i0; i < s.i1; i++) {
          const pb = propPoint(cur.prop, PA[i], PB[i]);
          const pa = prevFrame ? propPoint(prevFrame.prop, PA[i], PB[i]) : pb;
          for (let a = 0; a < 3; a++) {
            const wa = (pa[a] - ca[a]) * S;
            const wb = (pb[a] - cb[a]) * S;
            gpu.coef[i * 4 + a] = wa + (wb - wa) * e;
          }
          gpu.coef[i * 4 + 3] = 0;
        }
        gpu.propDirty = true;
      }
      primed = true;
      // Lit muscles swell with the effort of each rep; a scan line measures you on "A bit about you".
      const kk = reduce ? 1 : 1 - Math.exp(-dt * 6);
      litK += (1 - litK) * kk;
      pulse += ((cur.side ? 0.45 + 0.55 * cur.s : 1) - pulse) * kk;
      gpu.lit[0] = litK;
      gpu.lit[1] = pulse;
      gpu.lit[2] = 1.0 - ((time * 0.42) % 1) * 2.1;
      gpu.lit[3] = scan ? 1 : 0;
    },
    evaluate(out) {
      const { O, X, Y: Yv, Z, coef, meta, lit } = gpu;
      for (let i = 0; i < N; i++) {
        const si = meta[i * 4];
        const c = i * 4;
        const xl = Math.hypot(X[si * 3], X[si * 3 + 1], X[si * 3 + 2]) || 1e-5;
        for (let a = 0; a < 3; a++) {
          const xa = X[si * 3 + a];
          out[c + a] = O[si * 3 + a] + xa * coef[c] + Yv[si * 3 + a] * coef[c + 1] + Z[si * 3 + a] * coef[c + 2] + (xa / xl) * coef[c + 3];
        }
        let l = (meta[c + 1] + (meta[c + 2] - meta[c + 1]) * lit[0]) * lit[1];
        if (lit[3] > 0.5 && meta[c + 3] > 0.5) {
          const dy = (out[c + 1] - lit[2]) / 0.035;
          l = Math.max(l, Math.exp(-dy * dy) * 0.95);
        }
        out[c + 3] = l;
      }
    },
  };
}

/** The original CPU placement of every dot for one pose (x, y, z): the reference the GPU path must match. */
export function referenceBody(N: number, pose: Pose, time: number, build: Build): Float32Array {
  const { segs, PA, PB, U3 } = layout(N);
  const out = new Float32Array(N * 4);
  const computeInto = (out: Float32Array, P0: Frame, B: Build) => {
    const { j, c } = P0;
    const S = 1.02 * B.bH;
    const R = radii(B);
    const [KW, KD] = torsoK(B);
    const put = (i: number, x: number, y: number, z: number) => {
      out[i * 4] = (x - c[0]) * S;
      out[i * 4 + 1] = (y - c[1]) * S;
      out[i * 4 + 2] = (z - c[2]) * S;
    };
    const pel = j.pelvis;
    const d0 = sub(j.neckB, pel);
    const TL = len(d0);
    const td = mul(d0, 1 / TL);
    let lat = sub(j.shL, j.shR);
    lat = nrm(sub(lat, mul(td, dot(lat, td))));
    const dep = cross(td, lat);
    for (const s of segs) {
      if (s.k === 'torso') {
        for (let i = s.i0; i < s.i1; i++) {
          const t = PA[i];
          const th = PB[i];
          const cap = t < 0 ? -t / 0.1 : 0;
          const tt = Math.max(0, t);
          const f = Math.sqrt(Math.max(0, 1 - cap * cap));
          const al = t < 0 ? -cap * 0.07 : tt * TL;
          const cw = Math.cos(th) * pw(KW, tt) * f;
          const sd = Math.sin(th) * pw(KD, tt) * f;
          put(
            i,
            pel[0] + td[0] * al + lat[0] * cw + dep[0] * sd,
            pel[1] + td[1] * al + lat[1] * cw + dep[1] * sd,
            pel[2] + td[2] * al + lat[2] * cw + dep[2] * sd,
          );
        }
      } else if (s.k === 'limb') {
        const A = j[s.a!];
        const Bj = j[s.b!];
        const d = sub(Bj, A);
        const L = len(d) || 1e-6;
        const dir = mul(d, 1 / L);
        const ref: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const u = nrm(cross(dir, ref));
        const v = cross(dir, u);
        const r0 = R[s.r0!];
        const r1 = R[s.r1!];
        for (let i = s.i0; i < s.i1; i++) {
          const t = PA[i];
          const th = PB[i];
          const cap = t < 0 ? -t / 0.1 : t > 1 ? (t - 1) / 0.1 : 0;
          const tt = Math.min(1, Math.max(0, t));
          const r = r0 + (r1 - r0) * tt;
          const rc = r * Math.sqrt(Math.max(0, 1 - cap * cap));
          const al = t < 0 ? -cap * r : t > 1 ? L + cap * r : t * L;
          const cu = Math.cos(th) * rc;
          const sv = Math.sin(th) * rc;
          put(
            i,
            A[0] + dir[0] * al + u[0] * cu + v[0] * sv,
            A[1] + dir[1] * al + u[1] * cu + v[1] * sv,
            A[2] + dir[2] * al + u[2] * cu + v[2] * sv,
          );
        }
      } else if (s.k === 'ball' || s.k === 'hand') {
        const ctr = s.k === 'hand' ? add(j[s.a!], mul(nrm(sub(j[s.a!], j[s.b!])), 0.05)) : j[s.a!];
        const r = R[s.r!];
        for (let i = s.i0; i < s.i1; i++) {
          const ux = U3[i * 3];
          const uy = U3[i * 3 + 1];
          const uz = U3[i * 3 + 2];
          if (s.k === 'ball') {
            const yy = uy * 1.12;
            put(
              i,
              ctr[0] + (lat[0] * ux + td[0] * yy + dep[0] * uz) * r,
              ctr[1] + (lat[1] * ux + td[1] * yy + dep[1] * uz) * r,
              ctr[2] + (lat[2] * ux + td[2] * yy + dep[2] * uz) * r,
            );
          } else put(i, ctr[0] + ux * r, ctr[1] + uy * r, ctr[2] + uz * r);
        }
      } else {
        const pr = P0.prop;
        for (let i = s.i0; i < s.i1; i++) {
          const q = PA[i];
          const g = PB[i];
          if (pr.type === 'floor') {
            const k = g < 0.34 ? 0.62 : 1;
            put(i, pr.x + Math.cos(q * TAU) * 0.46 * k, 0, Math.sin(q * TAU) * 0.3 * k);
          } else if (pr.type === 'bar') {
            const a = g * TAU;
            put(i, pr.x + Math.cos(a) * 0.014, (pr.y ?? 0) + Math.sin(a) * 0.014, -0.62 + 1.24 * q);
          } else {
            const x0 = pr.x - 1.0;
            const x1 = pr.x + 0.98;
            const zz = 0.36;
            const w = x1 - x0;
            let u = q * 2 * (w + 2 * zz);
            let x: number;
            let z: number;
            if (u < w) {
              x = x0 + u;
              z = -zz;
            } else if ((u -= w) < 2 * zz) {
              x = x1;
              z = -zz + u;
            } else if ((u -= 2 * zz) < w) {
              x = x1 - u;
              z = zz;
            } else {
              x = x0;
              z = zz - (u - w);
            }
            put(i, x, 0, z);
          }
        }
      }
    }
  }

  computeInto(out, POSES[pose](time, withSides(build)), build);
  return out;
}

const NOWB: Record<string, Partial<Build>> = {
  slim: { bG: 0.86, bWa: 0.92 },
  average: {},
  athletic: { bSh: 1.07, bAm: 1.12, bWa: 0.95, bCh: 1.06 },
  strong: { bG: 1.06, bSh: 1.13, bAm: 1.3, bCh: 1.12, bLg: 1.1 },
  larger: { bG: 1.12, bWa: 1.38, bBe: 1.35, bHp: 1.12, bCh: 1.08 },
};
const AIMB: Record<string, Partial<Build>> = {
  leaner: { bWa: 0.86, bG: 0.95, bBe: 0.88 },
  stronger: { bSh: 1.12, bAm: 1.28, bCh: 1.1 },
  fitter: { bLg: 1.06, bWa: 0.95 },
  move: {},
};

/** The build for "your body now", reshaped toward where you want to go. */
export function bodyBuild(now: string | null, target: string | null): Build {
  const o = { ...BUILD0 };
  for (const [key, v] of Object.entries(NOWB[now ?? ''] ?? {})) o[key as keyof Build] *= v as number;
  for (const [key, v] of Object.entries(AIMB[target ?? ''] ?? {})) o[key as keyof Build] *= v as number;
  return o;
}

/** The build from your numbers: BMI sets the girth, sex the hips and shoulders, height the size. */
export function statBuild(p: { heightCm: number; weightKg: number; sex: string; muscular: boolean }): Build {
  const m = p.heightCm / 100;
  const bmi = p.weightKg / (m * m);
  const fem = p.sex === 'female';
  const mus = p.muscular;
  return {
    bG: Math.min(1.45, Math.max(0.8, Math.pow(bmi / 22.5, 0.75))),
    bWa: 1 + Math.max(0, bmi - 24) * 0.035 - Math.max(0, 20.5 - bmi) * 0.02,
    bBe: 1 + Math.max(0, bmi - 25) * 0.04,
    bHp: fem ? 1.1 : 1,
    bSh: (fem ? 0.9 : 1.03) * (mus ? 1.07 : 1),
    bCh: mus ? 1.08 : 1,
    bAm: mus ? 1.22 : 1,
    bLg: mus ? 1.08 : 1,
    bH: Math.min(1.12, Math.max(0.86, p.heightCm / 172)),
  };
}
