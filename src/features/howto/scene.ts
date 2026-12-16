import { EXERCISES } from '@/engine/exercises';
import type { CameraView, Exercise, PhoneOrientation } from '@/engine/types';
import type { Batch } from '@/features/living/batch';
import { BODY, STACKED } from './bodyPoses';
import { PLACEMENT } from '@/session/copy';

/**
 * The set-up animation: a small room drawn in dots, seen by a camera that moves between four steps.
 * 1. The phone drops in, turns to the chosen orientation and leans on the wall (or stands on a chair
 *    for pull-ups, on a stand for backflips). 2. A line on the floor shows how far to step back.
 * 3. The view swings round to the phone's side and lines from its lens show what it sees, with the
 *    person inside. 4. The person does the exercise and the count goes up.
 *
 * Plain code with no Skia or React, so it runs as a worklet on the UI thread and in tests. World
 * axes, in metres: x out from the wall into the room, y up, z along the wall.
 */

export type Mode = 'side' | 'front' | 'pull' | 'flip';

/** Where everything stands for one exercise, orientation and camera view. */
export interface Setup {
  exercise: Exercise;
  hold: boolean;
  orientation: PhoneOrientation;
  mode: Mode;
  /** Phone to where you are (hips, or the bar), m. */
  D: number;
  /** The same as words, for the floor and the captions. */
  dist: string;
  /** Height of what the phone stands on, m. */
  phoneY: number;
  /** Facing the phone: where your hands go, m from the wall. */
  hands: number;
  /** The pose's middle (x in its 64×52 box), so the body is centred on the line. */
  uc: number;
  /** One rep, s. */
  period: number;
  /** The words drawn in the picture. */
  inView: string;
  unit: string;
}

/** How long the card shows each step, s. */
export const DUR = [4.6, 3.4, 3.4, 7.2] as const;
export const CYCLE = DUR[0] + DUR[1] + DUR[2] + DUR[3];
export const STEP_COUNT = 4;
/** Focal length per px of the picture's height and width: the room fits both ways. */
/** The count's size when the full one has nowhere clear to go, px. */
export const SMALL_COUNT = 40;

/** Focal length as a share of the card's height and width, and of the guide's clear band and width. */
export const FIT = { cardH: 1.25, cardW: 1.15, guideH: 1.5, guideW: 1.1 };
/** The phone's placement loops on step 1 of the full-screen guide, s. */
const PLACE_LOOP = 5.2;

const UC: Record<Exercise, number> = { pushup: 36, squat: 33, pullup: 32, crunch: 34, plank: 34, sidePlank: 31, backflip: 32 };
const PERIOD: Record<Exercise, number> = { pushup: 1.9, squat: 2.3, pullup: 2.6, crunch: 2.0, plank: 3.4, sidePlank: 3.4, backflip: 3.2 };

/** The orientation a set really runs in: pull-ups, squats and backflips are always portrait. */
export function orientationFor(exercise: Exercise, chosen: PhoneOrientation): PhoneOrientation {
  return exercise === 'pullup' || EXERCISES[exercise].portraitOnly ? 'portrait' : chosen;
}

/** Whether the phone can stand either way for this exercise. */
export function canTurn(exercise: Exercise): boolean {
  return orientationFor(exercise, 'landscape') === 'landscape';
}

export function setupFor(exercise: Exercise, chosen: PhoneOrientation, view: CameraView, easy = false): Setup {
  const info = EXERCISES[exercise];
  const orientation = orientationFor(exercise, chosen);
  const mode: Mode =
    exercise === 'pullup' ? 'pull' : exercise === 'backflip' ? 'flip' : view === 'front' && info.frontView ? 'front' : 'side';
  const base = {
    exercise,
    hold: info.kind === 'hold',
    orientation,
    mode,
    phoneY: 0,
    hands: 1.6,
    uc: UC[exercise],
    period: PERIOD[exercise],
    unit: info.kind === 'hold' ? (info.perSide ? 'held, this side' : 'held') : info.unit,
  };
  let D: number;
  let dist: string;
  let phoneY = 0;
  let inView = easy ? (exercise === 'squat' ? 'Hips to feet in view' : 'Shoulders and hips in view') : 'All of you in view';
  if (mode === 'pull') {
    D = 2.25;
    dist = '2–2.5 m';
    phoneY = 0.45;
    inView = 'Bar to hips in view';
  } else if (mode === 'flip') {
    D = 4;
    dist = '3–5 m';
    phoneY = 0.82;
    inView = 'All of you, room above';
  } else if (mode === 'front') {
    D = 2.3;
    dist = '1.2–2 m';
    inView = 'Face and hands in view';
  } else if (exercise === 'squat') {
    D = 2.5;
    dist = '2–3 m';
  } else {
    D = orientation === 'landscape' ? 1.75 : 2.75;
    dist = PLACEMENT[orientation].distance;
  }
  return { ...base, D, dist, phoneY, inView };
}

/** What each step says, as a title and one line under it. */
export function captionsFor(s: Setup, opts: { easy?: boolean; backCamera?: boolean; aloud?: boolean } = {}): [string, string][] {
  const O = s.orientation === 'landscape' ? 'Landscape' : 'Portrait';
  const facing = opts.backCamera ? 'back camera facing the room' : 'screen facing the room';
  const place: [string, string] =
    s.mode === 'pull'
      ? ['Stand your phone on a chair', `Portrait, about waist high, ${opts.backCamera ? 'back camera' : 'screen'} facing the bar.`]
      : s.mode === 'flip'
        ? ['Put your phone at hip height', 'Portrait, on a stand or something steady, back camera facing the room.']
        : ['Lean your phone on a wall', `${O}, on the floor, ${facing}.`];
  const back: [string, string] =
    s.mode === 'pull'
      ? [`Step back ${s.dist}`, 'Measure from the phone to the bar.']
      : s.mode === 'front'
        ? [`Hands ${s.dist} from the phone`, 'Lie with your head towards it.']
        : s.mode === 'flip'
          ? [`Step back ${s.dist}`, 'Clear the floor all round where you land.']
          : [`Step back ${s.dist}`, 'Measure from the phone to your hips.'];
  const enough = s.exercise === 'squat' ? 'Hips, knees and feet in view is enough.' : 'Shoulders and hips in view is enough.';
  const view: [string, string] =
    s.mode === 'pull'
      ? ['Face the phone', 'Bar, hands, face and hips in view.']
      : s.mode === 'front'
        ? ['Face the phone', 'Face, shoulders and both hands in view.']
        : s.mode === 'flip'
          ? ['Side-on, all of you in view', 'With room above your head for the jump.']
          : [
              s.exercise === 'sidePlank' ? 'Face the phone' : 'Side-on to the phone',
              opts.easy ? enough : 'Head to feet inside the picture.',
            ];
  const go: [string, string] = s.hold
    ? [
        'Hold it, the clock runs',
        s.exercise === 'sidePlank'
          ? 'Each side is timed on its own, while your body stays straight.'
          : 'While your body stays in one straight line.',
      ]
    : [
        s.mode === 'flip' ? 'Go, every landing is counted' : 'Go, every rep is counted',
        opts.aloud ? 'Out loud too, so you never need to look at the screen.' : 'Half reps don’t count.',
      ];
  return [place, back, view, go];
}

// ─── the frame ───────────────────────────────────────────────────────────────────────────────────

export const CHALK = '179,195,203';
export const TEAL = '79,216,194';
export const MINT = '111,224,205';
export const PALE = '214,250,243';

/** Text drawn in the picture. */
export interface SceneLabel {
  text: string;
  x: number;
  y: number;
  /** 0 small, 1 the distance, 2 the count, 3 the count made smaller to fit. */
  size: 0 | 1 | 2 | 3;
  rgb: string;
  a: number;
  /** 0 left, 1 centred. */
  align: 0 | 1;
}

export interface Frame {
  batch: Batch;
  labels: SceneLabel[];
  /** The soft light: centre and radius, px. */
  glow: [number, number, number] | null;
  step: number;
  /** Dots drawn (for tests and tuning). */
  dots: number;
  /** Dots of the body that fell outside the picture. */
  lost: number;
  /** With `roomCache`: the room's dots when it changed, null when the last ones still hold. */
  room?: Batch | null;
}

/** Looking at (tx, ty, tz) from angle a and pitch p (deg), R m away, zoomed in by `zoom`. */
type Cam = { tx: number; ty: number; tz: number; a: number; p: number; R: number; zoom: number };

/** What a picture keeps between frames, on the UI thread. */
export interface SceneState {
  cam: Cam | null;
  key: string;
  vis: { dist: number; mat: number; person: number; frame: number };
  lastT: number;
  /** Clock time the card's loop (or the guide's step) started. */
  start: number;
  step: number;
  jump: number;
  flash: number;
  /** Where the person shows on screen, px [left, top, right, bottom], eased so the count stays put. */
  box: number[];
  /** The clear band, eased as the guide's panel changes height. */
  band: number[];
  /** What the room was last drawn from (with `roomCache`). */
  roomKey?: string;
}

export function newSceneState(): SceneState {
  'worklet';
  return {
    cam: null,
    key: '',
    vis: { dist: 0, mat: 0, person: 0, frame: 0 },
    lastT: -1,
    start: 0,
    step: -1,
    jump: 0,
    flash: 0,
    box: [0, 0, -1, -1],
    band: [0, 0],
  };
}

export interface FrameInput {
  setup: Setup;
  W: number;
  H: number;
  /** The full-screen guide (the step is chosen) rather than the card (it loops). */
  guide: boolean;
  reduce: boolean;
  /** Clock, s. */
  t: number;
  /**
   * Full screen, the clear band between the guide's top bar and its text panel, px from the top;
   * what lies outside it is covered. The picture is framed into it.
   */
  top?: number;
  clear?: number;
  /**
   * The caller keeps the room (floor, wall, stand, phone outline) as its own picture: the room then
   * comes back as `room` only when it changed, and is left out of `batch`.
   */
  roomCache?: boolean;
  /** The guide's step, or the card's step when it doesn't loop (reduced motion, screen reader). */
  step: number;
  /** The card loops through the steps by itself. */
  loop: boolean;
  /** A tap on a step bar: its step and a count that changes with each tap. */
  jumpStep: number;
  jumpN: number;
}

function clamp(v: number, a: number, b: number) {
  'worklet';
  return v < a ? a : v > b ? b : v;
}

export function ease(t: number) {
  'worklet';
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** The card's step and time into it, from time into its loop. */
export function stepOfLoop(time: number): [number, number] {
  'worklet';
  let t = ((time % CYCLE) + CYCLE) % CYCLE;
  let step = 0;
  while (step < 3 && t >= DUR[step]) {
    t -= DUR[step];
    step++;
  }
  return [step, t];
}

function loopOffset(step: number) {
  'worklet';
  let t = 0;
  for (let i = 0; i < step; i++) t += DUR[i];
  return t;
}

/** Where the camera sits for a step: looking at (tx, ty, tz) from angle a and pitch p (deg), R away. */
function camAt(s: Setup, step: number) {
  'worklet';
  const D = s.D;
  const side = s.mode === 'side';
  if (step === 0) return { tx: 0.45, ty: 0.42 + s.phoneY, tz: 0.1, a: 42, p: 17, R: 2.3 };
  if (step === 1) return { tx: D * 0.5, ty: 0.3, tz: 0.25, a: side ? 52 : 58, p: 30, R: D + 2.8 };
  if (step === 2) {
    if (s.mode === 'pull') return { tx: D * 0.6, ty: 1.15, tz: 0, a: 156, p: 12, R: D + 2.4 };
    if (s.mode === 'flip') return { tx: D * 0.6, ty: 1.0, tz: 0, a: 156, p: 12, R: D + 1.9 };
    return { tx: D * 0.62, ty: 0.55, tz: 0, a: 156, p: 15, R: D + 1.5 };
  }
  // A side plank is all about the hips off the floor: seen from low down, the gap under it shows.
  if (side && STACKED[s.exercise]) return { tx: D * 0.62, ty: 0.42, tz: 0, a: 26, p: 6, R: D + 2.5 };
  // On the floor, a little lower too, so the gap under the body shows.
  if (side && (s.exercise === 'pushup' || s.exercise === 'plank' || s.exercise === 'crunch'))
    return { tx: D * 0.62, ty: 0.45, tz: 0, a: 26, p: 10, R: D + 2.5 };
  if (side) return { tx: D * 0.62, ty: 0.5, tz: 0, a: 24, p: 15, R: D + 2.5 };
  if (s.mode === 'pull') return { tx: D * 0.62, ty: 1.15, tz: 0, a: 58, p: 12, R: D + 3.2 };
  if (s.mode === 'flip') return { tx: D * 0.7, ty: 1.1, tz: 0, a: 30, p: 10, R: D + 2.2 };
  return { tx: D * 0.7, ty: 0.6, tz: 0, a: 68, p: 15, R: D + 2.3 };
}

export function camFor(s: Setup, step: number, guide = false): Cam {
  'worklet';
  const c = camAt(s, step);
  // Full screen, the phone and the floor fill more of a tall picture; the person needs all of it.
  return { ...c, zoom: guide && step <= 1 ? 1.45 : 1 };
}

/** The phone at time tau of its placement: it drops in, turns to its orientation, lands, and leans back. */
function phoneAt(s: Setup, tau: number) {
  'worklet';
  const land = s.orientation === 'landscape';
  const Wp = 0.165;
  const Hp = 0.34;
  // On a stand it stays upright; on the floor or a chair it leans back on the wall.
  const stand = s.mode === 'flip';
  const lean = stand ? 0 : (12 * Math.PI) / 180;
  const rot = (land ? Math.PI / 2 : 0) * ease((tau - 0.15) / 0.75);
  const drop = 0.6 * (1 - ease(tau / 1.0));
  const tilt = lean * ease((tau - 1.05) / 0.55);
  const ext = (Math.abs(Math.sin(rot)) * Wp) / 2 + (Math.abs(Math.cos(rot)) * Hp) / 2;
  const finalExt = land ? Wp / 2 : Hp / 2;
  const base = stand ? 0.32 : 2 * finalExt * Math.sin(lean) + 0.012;
  const ux = -Math.sin(tilt);
  const uy = Math.cos(tilt);
  const nx = Math.cos(tilt);
  const ny = Math.sin(tilt);
  const cx = base + ux * ext;
  const cy = s.phoneY + drop + uy * ext;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  // A point on the phone's face, (lu across, lv up) in its own frame.
  const at = (lu: number, lv: number): [number, number, number] => {
    const cu = lu * cr - lv * sr;
    const cv = lu * sr + lv * cr;
    return [cx + ux * cv, cy + uy * cv, cu];
  };
  return { at, Wp, Hp, base, lens: at(0, Hp / 2 - 0.028), nx, ny, ux, uy, settled: tau > 1.7, land };
}

/**
 * The figure between its two poses (k 0 → 1): a body with volume, not a stick. Each limb is a
 * tapered tube, the torso a flattened one, the head a ball, all as dots on their surface. Dots
 * facing the viewer are bright, the edges catch the teal light, and the far side stays faint.
 * A backflip lifts (m) and spins (rad) the whole body about the hips.
 */
function bodyDots(
  s: Setup,
  k: number,
  lift: number,
  spin: number,
  ex: number,
  ey: number,
  ez: number,
  fadeIn: number,
  dotAt: (x: number, y: number, z: number, rgb: string, al: number, rad: number) => void,
  pxm: number,
) {
  'worklet';
  // Dots spaced by how big the body shows (px a metre at the person): never closer than about
  // 3.6 px, so a small figure isn't thousands of dots on top of each other, and a little apart
  // full screen too, a little bigger to fill the gaps. Fewer dots is what keeps a frame cheap.
  const g = clamp(3.6 / (Math.max(1, pxm) * 0.028), 1.2, 2.2);
  const dr = Math.sqrt(g);
  const S = 0.045;
  const P0 = BODY[s.exercise][0];
  const P1 = BODY[s.exercise][1];
  // Left and right one above the other (the side plank), rather than side by side.
  const stack = !!STACKED[s.exercise] && s.mode === 'side';
  const uc = s.uc;
  const floorY = s.mode === 'pull' ? 52 : 43;
  const cs = Math.cos(spin);
  const sn = Math.sin(spin);
  // The spin's centre, in pose units: the hips of the first pose.
  const hip0 = P0.hi ?? [32, 27];
  /** A joint between the two poses: [u, v, w, f] (w and f are -1 when the pose leaves them out). */
  const joint = (n: keyof typeof P0): number[] | null => {
    const a = P0[n];
    if (!a) return null;
    const b = P1[n] ?? a;
    let u = a[0] + (b[0] - a[0]) * k;
    let v = a[1] + (b[1] - a[1]) * k;
    const w = a.length > 2 ? a[2] + ((b.length > 2 ? b[2] : a[2]) - a[2]) * k : -1;
    const f = a.length > 3 ? a[3] + ((b.length > 3 ? b[3] : a[3]) - a[3]) * k : 0;
    if (spin !== 0) {
      const du = u - hip0[0];
      const dv = hip0[1] - v;
      // Turned in the picture's plane, up being +v.
      const ru = du * cs - dv * sn;
      const rv = du * sn + dv * cs;
      u = hip0[0] + ru;
      v = hip0[1] - rv;
    }
    return [u, v, w, f];
  };
  // Across the body: x when side-on to the phone, z when facing it.
  const acrossX = s.mode === 'side' || s.mode === 'flip';
  const W = (pt: number[], depth: number): [number, number, number] => {
    const u = pt[0];
    const v = (floorY - pt[1]) * S + lift;
    // Stacked: left and right go up and down, and a limb can reach forward, towards the phone.
    if (stack) return [s.D + (pt.length > 3 ? pt[3] : 0), v + depth, (u - uc) * S];
    if (acrossX) return [s.D + depth, v, (u - uc) * S];
    if (s.mode === 'front') return [s.hands + (u - 16) * S, v, depth];
    return [s.D - (u - 32) * S, v, depth];
  };
  const put3 = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    back: boolean,
  ) => {
    const face = nx * vx + ny * vy + nz * vz;
    if (face < -0.15) {
      // The far side: only one dot in four, faint, for a hint of depth.
      if (back) {
        dotAt(x, y, z, PALE, 0.05 * scale * fadeIn, 0.006 * dr);
      }
      return;
    }
    const rim = face < 0.32;
    const al = rim ? 0.55 + 0.5 * (0.32 - Math.max(face, 0)) : 0.22 + 0.62 * face;
    dotAt(x, y, z, rim ? MINT : PALE, al * scale * fadeIn, 0.0075 * dr);
  };
  const trig: Record<number, number[]> = ((globalThis as { __howToTrig?: Record<number, number[]> }).__howToTrig ??= {});
  // A tube from A to B, radius r1 → r2, squashed to `flat` front to back, dots on its surface.
  const tube = (A: number[], B: number[], r1: number, r2: number, flat: number, scale: number) => {
    let ax = B[0] - A[0];
    let ay = B[1] - A[1];
    let az = B[2] - A[2];
    const L = Math.hypot(ax, ay, az);
    if (L < 1e-4) return;
    ax /= L;
    ay /= L;
    az /= L;
    // The wide way across the body: up for a stacked body, else across.
    let e1x = !stack && acrossX ? 1 : 0;
    let e1y = stack ? 1 : 0;
    let e1z = !stack && !acrossX ? 1 : 0;
    if (stack && Math.abs(ay) > 0.9) {
      e1x = 1;
      e1y = 0;
    } else if (!stack && Math.abs(e1x * ax + e1z * az) > 0.9) {
      e1x = 0;
      e1y = 1;
      e1z = 0;
    }
    const d = e1x * ax + e1y * ay + e1z * az;
    e1x -= ax * d;
    e1y -= ay * d;
    e1z -= az * d;
    const el = Math.hypot(e1x, e1y, e1z) || 1;
    e1x /= el;
    e1y /= el;
    e1z /= el;
    const e2x = ay * e1z - az * e1y;
    const e2y = az * e1x - ax * e1z;
    const e2z = ax * e1y - ay * e1x;
    const rings = Math.max(2, Math.round(L / (0.028 * g)));
    for (let i = 0; i <= rings; i++) {
      const tt = i / rings;
      const r = r1 + (r2 - r1) * tt;
      const ccx = A[0] + ax * L * tt;
      const ccy = A[1] + ay * L * tt;
      const ccz = A[2] + az * L * tt;
      // Towards the eye, once per ring.
      let vx = ex - ccx;
      let vy = ey - ccy;
      let vz = ez - ccz;
      const vl = Math.hypot(vx, vy, vz) || 1;
      vx /= vl;
      vy /= vl;
      vz /= vl;
      const n = Math.max(7, Math.round((2 * Math.PI * r) / (0.026 * g)));
      // Cos and sin around a ring of n, in half steps (every other ring is turned half a step).
      let tr = trig[n];
      if (!tr) {
        tr = trig[n] = [];
        for (let j = 0; j < 2 * n; j++) tr.push(Math.cos((j / (2 * n)) * Math.PI * 2), Math.sin((j / (2 * n)) * Math.PI * 2));
      }
      const off = i % 2;
      for (let m = 0; m < n; m++) {
        const c = tr[(2 * m + off) * 2];
        const sv = tr[(2 * m + off) * 2 + 1];
        const nx = e1x * c + e2x * sv;
        const ny = e1y * c + e2y * sv;
        const nz = e1z * c + e2z * sv;
        const dx = e1x * c + e2x * sv * flat;
        const dy = e1y * c + e2y * sv * flat;
        const dz = e1z * c + e2z * sv * flat;
        put3(ccx + dx * r, ccy + dy * r, ccz + dz * r, nx, ny, nz, vx, vy, vz, scale, (m + i) % 4 === 0);
      }
    }
  };
  const ball = (c: number[], r: number, scale: number) => {
    const n = Math.round((4 * Math.PI * r * r) / (0.0006 * g * g)) + 12;
    const ga = Math.PI * (3 - Math.sqrt(5));
    let vx = ex - c[0];
    let vy = ey - c[1];
    let vz = ez - c[2];
    const vl = Math.hypot(vx, vy, vz) || 1;
    vx /= vl;
    vy /= vl;
    vz /= vl;
    for (let i = 0; i < n; i++) {
      const y = 1 - ((i + 0.5) * 2) / n;
      const rr = Math.sqrt(1 - y * y);
      const th = ga * i;
      const nx = Math.cos(th) * rr;
      const nz = Math.sin(th) * rr;
      put3(c[0] + nx * r, c[1] + y * r, c[2] + nz * r, nx, y, nz, vx, vy, vz, scale, i % 2 === 0);
    }
  };
  const lerp = (a: number[], b: number[], tt: number) => [a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt, a[2] + (b[2] - a[2]) * tt];
  const he = joint('he');
  const sh = joint('sh');
  const el = joint('el');
  const ha = joint('ha');
  const hi = joint('hi');
  const kn = joint('kn');
  const ft = joint('ft');
  const to = joint('to');
  const el2 = joint('el2');
  const ha2 = joint('ha2');
  if (!he || !sh || !hi || !kn || !ft) return;
  const SW = 0.18;
  const HW = 0.1;
  /** Where a left (d -1) or right (d 1) joint is: its own width from the middle, or `def`. */
  const at = (p: number[], d: number, def: number) => W(p, d * (p[2] >= 0 ? p[2] : def));
  // Legs and arms: the near side full, the far side (or the top one, stacked) a little fainter.
  for (const [d, sc0] of [
    [-1, 1],
    [1, 0.75],
  ]) {
    // Stacked, the top side faces the camera as much as the bottom one.
    const sc = stack ? 1 : sc0;
    const H = at(hi, d, HW);
    const K = at(kn, d, HW);
    const A = at(ft, d, HW);
    tube(H, K, 0.078, 0.058, 1, sc);
    tube(K, A, 0.054, 0.04, 1, sc);
    // The foot, heel to toes, so you can tell which way the person faces.
    if (to) tube(A, at(to, d, HW), 0.042, 0.03, 0.7, sc);
    else ball(A, 0.042, sc);
    const e = d > 0 && el2 ? el2 : el;
    const h = d > 0 && ha2 ? ha2 : ha;
    if (!e || !h) continue;
    const Sj = at(sh, d, SW);
    const E = at(e, d, SW);
    const Hd = at(h, d, SW);
    tube(Sj, E, 0.05, 0.042, 1, sc);
    tube(E, Hd, 0.04, 0.032, 1, sc);
    ball(Hd, 0.036, sc);
  }
  // Torso: wide across the shoulders, narrower at the waist, flatter front to back.
  const S0 = W(sh, 0);
  const H0 = W(hi, 0);
  const waist = lerp(S0, H0, 0.62);
  tube(S0, waist, SW + 0.02, 0.14, 0.62, 1);
  tube(waist, H0, 0.14, HW + 0.07, 0.66, 1);
  // Shoulders rounded off, so the arms join the body rather than stick out of it.
  ball(at(sh, -1, SW), 0.055, 1);
  ball(at(sh, 1, SW), 0.055, stack ? 1 : 0.75);
  // Neck and head.
  const hc = W([sh[0] + (he[0] - sh[0]) * 0.86, sh[1] + (he[1] - sh[1]) * 0.86], 0);
  tube(S0, lerp(S0, hc, 0.62), 0.05, 0.045, 1, 1);
  ball(hc, 0.115, 1);
}

/**
 * Where the count goes (its centre x and baseline y, and 1 if it is clear of the person): above
 * them, else beside them, else under them. The number is `size` px and its label
 * sits 18 px under it; all of it stays between `top` and `bottom`, the picture's clear band.
 */
export function countAt(
  B: number[],
  text: string,
  unit: string,
  W: number,
  guide: boolean,
  top: number,
  bottom: number,
  ax: number,
  size: number,
) {
  'worklet';
  const capH = size * 0.72;
  const below = 22;
  const gap = 10;
  // Rough widths: Geist's light digits are about 0.56 em, the small label about 7 px a letter.
  const w = Math.max(text.length * size * 0.56, unit.length * 7.2);
  const lo = w / 2 + 6;
  const hi = Math.max(lo, W - w / 2 - 6);
  const yMax = bottom - below;
  // The highest a number's top may reach; on the card, under the expand button in its corner.
  const topAt = (x: number) => (!guide && x + w / 2 > W - 64 ? Math.max(top, 62) : top);
  const fits = (x: number, y: number) =>
    y - capH >= topAt(x) - 0.5 &&
    y <= yMax + 0.5 &&
    !(x + w / 2 > B[0] - 2 && x - w / 2 < B[2] + 2 && y + below > B[1] - 2 && y - capH < B[3] + 2);
  if (!(B[2] > B[0])) {
    const x = clamp(ax, lo, hi);
    return [x, Math.min(topAt(x) + capH, yMax), 1];
  }
  const xc = clamp((B[0] + B[2]) / 2, lo, hi);
  // Above.
  const ya = B[1] - gap - below;
  if (fits(xc, ya)) return [xc, ya, 1];
  // Beside, the roomier side first, the top level with the head.
  const right = W - B[2];
  const left = B[0];
  const sides = right >= left ? [B[2] + gap + w / 2, B[0] - gap - w / 2] : [B[0] - gap - w / 2, B[2] + gap + w / 2];
  for (let i = 0; i < 2; i++) {
    const x = clamp(sides[i], lo, hi);
    const y = Math.max(B[1], topAt(x)) + capH;
    if (fits(x, y)) return [x, y, 1];
  }
  // Under.
  const yb = B[3] + gap + capH;
  if (fits(xc, yb)) return [xc, yb, 1];
  // Nowhere clear (a very small picture): the top corner on the roomier side.
  const xf = right >= left ? hi : lo;
  return [xf, Math.min(topAt(xf) + capH, yMax), 0];
}

/**
 * One frame of the picture, W×H px, as batched dots and a few labels. `st` carries the camera and
 * fades from the frame before, so steps glide into each other.
 */
export function sceneFrame(st: SceneState, inp: FrameInput): Frame {
  'worklet';
  const s = inp.setup;
  const { W, H, guide, reduce, t } = inp;
  const D = s.D;
  // Dots go into bins by colour, strength (16 steps) and size (half px): small whole-number keys
  // keep each dot cheap, and the few bins they make are a few dozen draw calls a frame.
  const bins: number[][] = [];
  // The room's dots, kept apart when the caller keeps the room as a picture of its own.
  const roomBins: number[][] = [];
  let tgt = bins;
  const binRgb: string[] = [];
  const colorIx: Record<string, number> = {};
  let colors = 0;
  const labels: SceneLabel[] = [];
  let dots = 0;
  // Body dots that fell outside the picture (the framing tests want none).
  let lost = 0;
  let inBody = false;
  // This frame's person on screen.
  let bx0 = 1e9;
  let by0 = 1e9;
  let bx1 = -1e9;
  let by1 = -1e9;
  const dt = st.lastT < 0 ? 0 : clamp(t - st.lastT, 0, 0.05);
  st.lastT = t;

  // A new exercise, orientation, view or size starts again from the first step, the camera in place.
  const key = s.exercise + s.mode + s.orientation + s.D + '|' + W + 'x' + H + (guide ? 'g' : 'c');
  const fresh = key !== st.key;
  if (fresh) {
    st.key = key;
    st.start = t;
    st.jump = inp.jumpN;
  }

  // Which step, and how long into it.
  let step: number;
  let tau: number;
  if (guide || !inp.loop) {
    step = clamp(Math.round(inp.step), 0, 3);
    if (step !== st.step) st.start = t;
    tau = t - st.start;
    if (step === 0) tau = tau % PLACE_LOOP;
    if (step === 3) tau = tau % DUR[3];
  } else {
    if (inp.jumpN !== st.jump) {
      st.jump = inp.jumpN;
      st.start = t - loopOffset(clamp(inp.jumpStep, 0, 3));
    }
    const sl = stepOfLoop(t - st.start);
    step = sl[0];
    tau = sl[1];
  }
  if (reduce) tau = 99;
  const newStep = step !== st.step;
  st.step = step;

  // The camera glides towards this step's view.
  const want = camFor(s, step, guide);
  const kc = reduce ? 1 : 1 - Math.exp(-dt * 2.4);
  // (A state kept from older code may lack a field: start it again rather than draw NaN.)
  if (fresh || !st.cam || !(st.cam.zoom > 0)) st.cam = { ...want };
  if (!st.box) st.box = [0, 0, -1, -1];
  // The clear band: the card is all clear; the guide has its buttons above and its words below.
  const bTop = guide ? clamp(inp.top ?? H * 0.12, 0, H * 0.4) : 0;
  const bBot = guide ? clamp(inp.clear ?? H * 0.68, bTop + H * 0.22, H) : H;
  if (!st.band || fresh || !(st.band[1] > st.band[0])) st.band = [bTop, bBot];
  const BD = st.band;
  BD[0] += (bTop - BD[0]) * kc;
  BD[1] += (bBot - BD[1]) * kc;
  const C = st.cam;
  C.tx += (want.tx - C.tx) * kc;
  C.ty += (want.ty - C.ty) * kc;
  C.tz += (want.tz - C.tz) * kc;
  C.a += (want.a - C.a) * kc;
  C.p += (want.p - C.p) * kc;
  C.R += (want.R - C.R) * kc;
  C.zoom += (want.zoom - C.zoom) * kc;
  // Once there, exactly there: a still camera lets the room be drawn once and kept.
  if (
    Math.abs(want.tx - C.tx) + Math.abs(want.ty - C.ty) + Math.abs(want.tz - C.tz) + Math.abs(want.R - C.R) < 4e-4 &&
    Math.abs(want.a - C.a) + Math.abs(want.p - C.p) < 0.02 &&
    Math.abs(want.zoom - C.zoom) < 2e-4
  ) {
    C.tx = want.tx;
    C.ty = want.ty;
    C.tz = want.tz;
    C.a = want.a;
    C.p = want.p;
    C.R = want.R;
    C.zoom = want.zoom;
  }
  if (Math.abs(bTop - BD[0]) + Math.abs(bBot - BD[1]) < 0.3) {
    BD[0] = bTop;
    BD[1] = bBot;
  }
  const ar = (C.a * Math.PI) / 180;
  const pr = (C.p * Math.PI) / 180;
  const Px = C.tx + C.R * Math.cos(pr) * Math.cos(ar);
  const Py = C.ty + C.R * Math.sin(pr);
  const Pz = C.tz + C.R * Math.cos(pr) * Math.sin(ar);
  // Forward, right and up.
  let fx = C.tx - Px;
  let fy = C.ty - Py;
  let fz = C.tz - Pz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // right = f × (0,1,0)
  let rx = -fz;
  const ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  // up = r × f
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  // Focal length: the room fits the height, and narrow pictures by their width too.
  const F = Math.min(guide ? (BD[1] - BD[0]) * FIT.guideH : H * FIT.cardH, W * (guide ? FIT.guideW : FIT.cardW) * C.zoom);
  const cx = W / 2;
  const cy = guide ? (BD[0] + BD[1]) / 2 : H * 0.38;
  const fade = C.R * 1.7;

  let px = 0;
  let py = 0;
  /** Projects a world point into px, py; false when it is behind the camera. */
  const proj = (x: number, y: number, z: number) => {
    const dx = x - Px;
    const dy = y - Py;
    const dz = z - Pz;
    const zz = dx * fx + dy * fy + dz * fz;
    if (zz < 0.15) return false;
    px = cx + (F * (dx * rx + dy * ry + dz * rz)) / zz;
    py = cy - (F * (dx * ux + dy * uy + dz * uz)) / zz;
    return true;
  };
  // The projection again, written out: this runs for every dot, thousands a frame.
  const bTop2 = BD[0] - 2;
  const bBot2 = BD[1] + 2;
  const dotAt = (x: number, y: number, z: number, rgb: string, al: number, rad: number) => {
    const dx = x - Px;
    const dy = y - Py;
    const dz = z - Pz;
    const zz = dx * fx + dy * fy + dz * fz;
    if (zz < 0.15) return;
    const sx = cx + (F * (dx * rx + dz * rz)) / zz;
    const sy = cy - (F * (dx * ux + dy * uy + dz * uz)) / zz;
    if (sx < -6 || sx > W + 6 || sy < -6 || sy > H + 6) {
      if (inBody) lost++;
      return;
    }
    // Drawn, but under the guide's buttons or words.
    if (inBody && (sy < bTop2 || sy > bBot2)) lost++;
    let dep = 1.5 - zz / fade;
    dep = dep < 0.2 ? 0.2 : dep > 1 ? 1 : dep;
    const a = al * dep;
    // Too faint to show once rounded to a bin's strength.
    const q = Math.round((a > 1 ? 1 : a) * 16);
    if (q <= 0) return;
    let ci = colorIx[rgb];
    if (ci === undefined) {
      ci = colorIx[rgb] = colors++;
      binRgb[ci] = rgb;
    }
    let sz = (rad * F) / zz;
    sz = sz < 0.6 ? 0.6 : sz > 2.6 ? 2.6 : sz;
    const bk = (ci * 17 + q) * 12 + Math.round(sz * 4);
    const bin = tgt[bk];
    if (bin) bin.push(sx, sy);
    else tgt[bk] = [sx, sy];
    dots++;
    if (inBody) {
      if (sx < bx0) bx0 = sx;
      if (sx > bx1) bx1 = sx;
      if (sy < by0) by0 = sy;
      if (sy > by1) by1 = sy;
    }
  };
  const line = (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    stepM: number,
    rgb: string,
    al: number,
    rad: number,
    grow = 1,
    skipBelow = false,
  ) => {
    const L = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    const n = Math.max(1, Math.round(L / stepM));
    const m = Math.round(n * grow);
    for (let i = 0; i <= m; i++) {
      const k = i / n;
      const y = y1 + (y2 - y1) * k;
      if (skipBelow && y < 0) continue;
      dotAt(x1 + (x2 - x1) * k, y, z1 + (z2 - z1) * k, rgb, al, rad);
    }
  };
  const label = (x: number, y: number, z: number, text: string, size: 0 | 1 | 2, rgb: string, a: number, align: 0 | 1, minY = 0) => {
    if (a <= 0.02 || !proj(x, y, z)) return;
    // Full screen, the top is the guide's buttons: a label that would sit under them is left out.
    if (minY === 0 && (py < BD[0] + 18 || py > BD[1] - 4)) return;
    labels.push({ text, x: px, y: Math.max(py, minY), size, rgb, a: clamp(a, 0, 1), align });
  };

  // What fades in on each step.
  const V = st.vis;
  const tg = { dist: step === 1 ? 1 : 0, mat: step >= 1 ? 1 : 0, person: step >= 2 ? 1 : 0, frame: step === 2 ? 1 : step === 3 ? 0.28 : 0 };
  if (fresh) {
    V.dist = tg.dist;
    V.mat = tg.mat;
    V.person = tg.person;
    V.frame = tg.frame;
  }
  const kv = reduce ? 1 : 1 - Math.exp(-dt * 5);
  V.dist += (tg.dist - V.dist) * kv;
  V.mat += (tg.mat - V.mat) * kv;
  V.person += (tg.person - V.person) * kv;
  V.frame += (tg.frame - V.frame) * kv;

  const ph = phoneAt(s, step === 0 ? tau : 99);

  // The soft light: on the phone at first, then where you are.
  const gl = step <= 1 ? ph.lens : [D, 0.7, 0];
  const glow: [number, number, number] | null = proj(gl[0], gl[1], gl[2]) ? [px, py, H * 0.75] : null;

  // The room (floor, wall, stand, the phone's outline) is still once the camera and phone are: with
  // `roomCache` it is drawn only when what it is seen from changes.
  const bar = 0.8 * Math.max(V.person, 0.4);
  const roomKey =
    st.key +
    '|' +
    [Px, Py, Pz, fx, fy, fz, F, cx, cy].map((v) => Math.round(v * 1e4)).join(',') +
    '|' +
    Math.round(bar * 1000) +
    (step === 0 ? '|' + tau : '');
  const keepRoom = !!inp.roomCache && roomKey === st.roomKey;
  const drawRoom = !keepRoom;
  if (inp.roomCache) {
    st.roomKey = roomKey;
    tgt = roomBins;
  }

  // Floor and wall.
  const xMax = s.mode === 'front' ? 4.4 : D + 1.4;
  const behind = Px < 0;
  if (drawRoom) {
    for (let x = 0; x <= xMax + 0.01; x += 0.25)
      for (let z = -1.75; z <= 1.76; z += 0.25) dotAt(x, 0, z, CHALK, 0.3 * (1 - Math.abs(z) / 2.2) * (1 - x / (xMax + 1.2)), 0.007);
    for (let y = 0.2; y <= 2.01; y += 0.2)
      for (let z = -1.8; z <= 1.81; z += 0.2) {
        const near = Math.max(0, 1 - Math.hypot(y - 0.3 - s.phoneY, z) / 1.1);
        dotAt(0, y, z, CHALK, (behind ? 0.07 : 0.26 + 0.4 * near) * (1 - y / 2.6), 0.007);
      }
    const edge = behind ? 0.12 : 0.5;
    const post = behind ? 0.06 : 0.25;
    line(0, 0, -1.75, 0, 0, 1.75, 0.04, CHALK, edge, 0.006);
    line(0, 0, -1.75, 0, 2.1, -1.75, 0.06, CHALK, post, 0.005);
    line(0, 0, 1.75, 0, 2.1, 1.75, 0.06, CHALK, post, 0.005);
    line(0, 2.1, -1.75, 0, 2.1, 1.75, 0.06, CHALK, post, 0.005);
  }
  label(0, 2.15, -1.5, 'Wall', 0, '129,148,158', behind ? 0.3 : 0.8, 0);

  // What the phone stands on, and the bar.
  if (!drawRoom) {
    // Kept from before.
  } else if (s.mode === 'pull') {
    const top = s.phoneY;
    const cc = [
      [0.02, -0.24],
      [0.44, -0.24],
      [0.44, 0.24],
      [0.02, 0.24],
    ];
    for (let i = 0; i < 4; i++) {
      const A = cc[i];
      const B = cc[(i + 1) % 4];
      line(A[0], top, A[1], B[0], top, B[1], 0.03, CHALK, 0.55, 0.006);
      line(A[0], 0, A[1], A[0], top, A[1], 0.04, CHALK, 0.4, 0.006);
    }
    line(D, 2.03, -0.75, D, 2.03, 0.75, 0.025, PALE, bar, 0.009);
    line(D, 2.03, -0.75, D, 0, -0.75, 0.08, CHALK, 0.25, 0.006);
    line(D, 2.03, 0.75, D, 0, 0.75, 0.08, CHALK, 0.25, 0.006);
  } else if (s.mode === 'flip') {
    // A stand: three legs from under the phone to the floor.
    const top = s.phoneY;
    const bx = ph.base;
    line(bx, top, 0, bx + 0.2, 0, -0.17, 0.04, CHALK, 0.45, 0.006);
    line(bx, top, 0, bx + 0.2, 0, 0.17, 0.04, CHALK, 0.45, 0.006);
    line(bx, top, 0, bx - 0.22, 0, 0, 0.04, CHALK, 0.45, 0.006);
  }

  // The phone: a rounded outline, a faint screen, and the lens.
  {
    const w = ph.Wp / 2;
    const h = ph.Hp / 2;
    const rr = 0.03;
    const path = [
      [-w + rr, -h],
      [w - rr, -h],
      [w, -h + rr],
      [w, h - rr],
      [w - rr, h],
      [-w + rr, h],
      [-w, h - rr],
      [-w, -h + rr],
    ];
    for (let i = 0; drawRoom && i < path.length; i++) {
      const A = path[i];
      const B = path[(i + 1) % path.length];
      const n = Math.max(1, Math.round(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.007));
      for (let j = 0; j < n; j++) {
        const q = ph.at(A[0] + ((B[0] - A[0]) * j) / n, A[1] + ((B[1] - A[1]) * j) / n);
        dotAt(q[0], q[1], q[2], PALE, 0.9, 0.0035);
      }
    }
    tgt = bins;
    const lit = 0.18 + 0.5 * st.flash + (step === 0 && ph.settled ? 0.12 : 0);
    for (let gx = -w + 0.022; gx < w - 0.01; gx += 0.022)
      for (let gy = -h + 0.03; gy < h - 0.04; gy += 0.022) {
        const q = ph.at(gx, gy);
        dotAt(q[0], q[1], q[2], TEAL, lit, 0.003);
      }
    const pulse = ph.settled && !reduce ? 0.75 + 0.25 * Math.sin(tau * 5) : ph.settled ? 0.9 : 0.5;
    dotAt(ph.lens[0], ph.lens[1], ph.lens[2], MINT, pulse, 0.009);
    dotAt(ph.lens[0], ph.lens[1], ph.lens[2], TEAL, 0.25 * pulse, 0.022);
  }

  // How far to step back, on the floor beside you.
  if (V.dist > 0.01) {
    const dz = s.mode === 'side' || s.mode === 'flip' ? 1.38 : 0.62;
    const x0 = ph.base;
    const x1 = s.mode === 'front' ? s.hands : D;
    const grow = step === 1 ? ease((tau - 0.2) / 1.3) : step > 1 ? 1 : 0;
    line(x0, 0.005, dz, x1, 0.005, dz, 0.05, TEAL, 0.95 * V.dist, 0.011, grow);
    line(x0, 0.005, dz - 0.1, x0, 0.005, dz + 0.1, 0.04, TEAL, 0.9 * V.dist, 0.01);
    if (grow > 0.98) line(x1, 0.005, dz - 0.1, x1, 0.005, dz + 0.1, 0.04, TEAL, 0.9 * V.dist, 0.01);
    if (grow > 0.6) label((x0 + x1) / 2, 0.12, dz, s.dist, 1, MINT, V.dist, 1);
  }

  // Where you go: a mat (pull-ups go under the bar, so none).
  if (V.mat > 0.01 && s.mode !== 'pull') {
    const m =
      s.mode === 'front'
        ? [1.3, 4.0, -0.42, 0.42]
        : s.exercise === 'squat' || s.mode === 'flip'
          ? [D - 0.45, D + 0.45, -0.55, 0.55]
          : [D - 0.42, D + 0.42, -1.3, 1.12];
    const cs = [
      [m[0], m[2]],
      [m[1], m[2]],
      [m[1], m[3]],
      [m[0], m[3]],
    ];
    for (let j = 0; j < 4; j++) {
      const A = cs[j];
      const B = cs[(j + 1) % 4];
      line(A[0], 0.004, A[1], B[0], 0.004, B[1], 0.06, MINT, 0.35 * V.mat, 0.007);
    }
  }

  // The person, and the count.
  let k = 0;
  let count = 0;
  let lift = 0;
  let spin = 0;
  if (step === 3) {
    const per = s.period;
    if (s.mode === 'flip') {
      const time = reduce ? 0 : tau;
      const u = (time % per) / per;
      // A short stand, then most of the loop in the air, so the flip is what you see.
      const T0 = 0.14;
      const T1 = 0.84;
      const air = clamp((u - T0) / (T1 - T0), 0, 1);
      const up = u > T0 && u < T1 ? Math.sin(Math.PI * air) : 0;
      lift = 0.55 * up;
      spin = u > T0 ? 2 * Math.PI * ease(air) : 0;
      k = up;
      count = reduce ? 1 : Math.floor(time / per) + (u >= T1 ? 1 : 0);
    } else if (!s.hold) {
      k = reduce ? 0.5 : 0.5 - 0.5 * Math.cos((tau / per) * Math.PI * 2);
      count = reduce ? 3 : Math.floor(tau / per + 0.5);
    } else {
      k = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(tau * 1.6);
      count = reduce ? 20 : Math.floor(tau);
    }
  }
  if (V.person > 0.01) {
    inBody = true;
    bodyDots(s, k, lift, spin, Px, Py, Pz, V.person, dotAt, F / (Math.hypot(Px - D, Py - 0.5, Pz) || 1));
    inBody = false;
  }
  // The box grows at once to take the person in and shrinks back slowly, so the count beside it
  // doesn't bob with every rep.
  const B = st.box;
  if (bx1 > bx0) {
    if (fresh || newStep || B[2] < B[0] || reduce) {
      B[0] = bx0;
      B[1] = by0;
      B[2] = bx1;
      B[3] = by1;
    } else {
      const kb = 1 - Math.exp(-dt * 0.5);
      B[0] = Math.min(bx0, B[0] + (bx0 - B[0]) * kb);
      B[1] = Math.min(by0, B[1] + (by0 - B[1]) * kb);
      B[2] = Math.max(bx1, B[2] + (bx1 - B[2]) * kb);
      B[3] = Math.max(by1, B[3] + (by1 - B[3]) * kb);
    }
  }

  // What the camera sees: lines from the lens to where you are.
  if (V.frame > 0.01) {
    const land = ph.land;
    const hh = ((land ? 33 : 24) * Math.PI) / 180;
    const hv = ((land ? 24 : 33) * Math.PI) / 180;
    const Xp = s.mode === 'front' ? 1.9 : D;
    const L = ph.lens;
    const grow = step === 2 ? ease((tau - 0.2) / 1.2) : 1;
    const ok = step === 2 && tau > 1.6;
    const sgn = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const cs: number[][] = [];
    for (let i = 0; i < 4; i++) {
      const tv = Math.tan(hv) * sgn[i][1];
      const dx = ph.nx + ph.ux * tv;
      const dy = ph.ny + ph.uy * tv;
      const dz = Math.tan(hh) * sgn[i][0];
      const tt = (Xp - L[0]) / dx;
      cs.push([L[0] + dx * tt, L[1] + dy * tt, L[2] + dz * tt]);
    }
    const al = V.frame;
    for (let c = 0; c < 4; c++) line(L[0], L[1], L[2], cs[c][0], cs[c][1], cs[c][2], 0.06, TEAL, 0.32 * al, 0.005, grow, true);
    if (grow > 0.95)
      for (let e = 0; e < 4; e++) {
        const A = cs[e];
        const B = cs[(e + 1) % 4];
        line(A[0], A[1], A[2], B[0], B[1], B[2], 0.04, ok ? MINT : TEAL, (ok ? 0.95 : 0.6) * al, 0.008, 1, true);
      }
    if (ok)
      label(Xp, s.mode === 'pull' ? 2.45 : s.mode === 'flip' ? 2.7 : s.exercise === 'squat' ? 2.05 : 1.35, 0, s.inView, 0, MINT, al, 1, 28);
  }

  if (step === 3) {
    const top = s.mode === 'pull' ? 2.55 : s.mode === 'flip' ? 2.9 : s.exercise === 'squat' ? 2.2 : 1.35;
    const ax = s.mode === 'front' ? 2.6 : D;
    const text = s.hold ? Math.floor(count / 60) + ':' + (count % 60 < 10 ? '0' : '') + (count % 60) : String(count);
    const ax0 = proj(ax, top, 0) ? px : W / 2;
    const cTop = guide ? BD[0] + 6 : 8;
    let size = guide ? 60 : 48;
    let unit = s.unit;
    let n = countAt(B, text, unit, W, guide, cTop, BD[1] - 4, ax0, size);
    // Nowhere clear at full size (a small phone): a smaller number, and then without its words,
    // rather than one over the person.
    for (const u of [unit, '']) {
      if (n[2]) break;
      const m = countAt(B, text, u, W, guide, cTop, BD[1] - 4, ax0, SMALL_COUNT);
      if (m[2]) {
        n = m;
        size = SMALL_COUNT;
        unit = u;
      }
    }
    // A small label (the wall's, say) that would run into the count gives way to it.
    const cw = Math.max(text.length * size * 0.56, unit.length * 7.2) / 2 + 18;
    for (let i = labels.length - 1; i >= 0; i--) {
      const l = labels[i];
      const lw = l.text.length * (l.size === 1 ? 8.4 : 7.2);
      const lx0 = l.align === 1 ? l.x - lw / 2 : l.x;
      if (lx0 < n[0] + cw && lx0 + lw > n[0] - cw && l.y > n[1] - size * 0.72 - 6 && l.y - 12 < n[1] + 28) labels.splice(i, 1);
    }
    labels.push({ text, x: n[0], y: n[1], size: size === SMALL_COUNT ? 3 : 2, rgb: '238,245,247', a: 0.95, align: 1 });
    if (unit) labels.push({ text: unit, x: n[0], y: n[1] + 18, size: 0, rgb: '129,148,158', a: 0.95, align: 1 });
    st.flash =
      !s.hold && s.mode !== 'flip' && !reduce ? Math.exp(-Math.abs(tau / s.period - Math.round(tau / s.period)) * s.period * 5) : 0;
  } else st.flash = 0;

  // The bins as a batch: strength in 32nds and diameter in 8ths of a px, as the batch keys go.
  const toBatch = (from: number[][]) => {
    const out: Batch = {};
    for (const id in from) {
      const bk = Number(id);
      const si = bk % 12;
      const q = Math.floor(bk / 12) % 17;
      const rgb = binRgb[Math.floor(bk / 12 / 17)];
      const byColor = (out[rgb] ??= {});
      byColor[q * 2 * 1024 + si * 4] = from[bk];
    }
    return out;
  };
  const batch = toBatch(bins);
  const room = inp.roomCache ? (drawRoom ? toBatch(roomBins) : null) : undefined;
  return { batch, labels, glow, step, dots, lost, room };
}
