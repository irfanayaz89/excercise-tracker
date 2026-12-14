'worklet';
// Runs on the UI thread (see OrbScene.tsx): every function here is a worklet.
import { BUILD_KEYS, bodyBuild, createBody, statBuild, type BodyGpu, type Build, type Muscles, type Pose } from './body';
import { createHeld, type HeldGpu } from './held';
import { createLoopHook, TETHER, type HookGpu } from './hook';
import type { BigSetExercise } from '@/storage/profile';

/** How many dots make the orb. */
export const N = 2600;
/** Height of the picture, from the top of the screen's content (under the status bar). */
export const STAGE_H = 350;

/** What the picture shows on each step: the facts it needs, not the words. */
export type Hero =
  | { kind: 'hook' }
  | { kind: 'phone'; days: number | null }
  | { kind: 'body'; now: string | null; target: string | null }
  | { kind: 'tier'; tier: 'gentle' | 'steady' | 'committed'; free: number; reps: number }
  | { kind: 'you'; stats: Stats }
  | { kind: 'goal'; mode: 'stop' }
  | { kind: 'goal'; mode: 'days'; days: number }
  | { kind: 'goal'; mode: 'reps'; exercise: BigSetExercise; stats: Stats }
  | { kind: 'goal'; mode: 'weight'; from: number; to: number }
  | { kind: 'plan'; aim: string }
  | { kind: 'access' }
  | { kind: 'rotation' };

export interface Stats {
  heightCm: number;
  weightKg: number;
  sex: string;
  muscular: boolean;
}

/** Living light's colours, as 0–1 RGB. */
const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
export const INK = hex('#EEF5F7');
export const ACC = hex('#4FD8C2');
export const LIGHT_PALETTE = ['#05070E', '#10223A', '#36C9B4', '#F2B45A'].map(hex);

// ─── springs: critically damped, so motion settles in about 0.9 s with no overshoot ──────────────

const BASE = {
  wS: 1,
  wR: 0,
  wL: 0,
  wSl: 0,
  days: 0,
  daysOn: 0,
  level: 0,
  fillOn: 0,
  rings: 0,
  mark: 0.6,
  markOn: 0,
  all: 0,
  ap: 0.36,
  dim: 1,
  tilt: 0.32,
  glow: 0.22,
  focus: 0,
  cy: 200,
  R: 112,
  wB: 0,
  rollOn: 0,
  sweepOn: 0,
  apps: 0,
  wH: 0,
  wP: 0,
  bG: 1,
  bSh: 1,
  bWa: 1,
  bHp: 1,
  bAm: 1,
  bLg: 1,
  bCh: 1,
  bBe: 1,
  bH: 1,
};
type Key = keyof typeof BASE;
type Target = Partial<Record<Key, number>> & { _pose?: Pose; _mus?: Muscles; _scan?: boolean };

const UP = { cy: 172, R: 94 };
const MID = { cy: 200, R: 106 };
/** Where each exercise sits and how big, so a side-on body fills the picture. */
const EXV: Record<BigSetExercise, { cy: number; R: number }> = {
  pushup: { cy: 182, R: 122 },
  plank: { cy: 182, R: 122 },
  crunch: { cy: 178, R: 122 },
  sidePlank: { cy: 168, R: 100 },
  squat: { cy: 172, R: 110 },
  pullup: { cy: 165, R: 100 },
};

function orbFor(h: Hero): Target {
  switch (h.kind) {
    case 'hook':
      return { ...MID, R: 100, wS: 0, wH: 1, tilt: 0.06, glow: 0.24, apps: 1 };
    case 'phone':
      return { ...(h.days != null ? { cy: 164, R: 104 } : { cy: 196, R: 128 }), wS: 0, wP: 1, tilt: 0.05, glow: 0.18 + (h.days ?? 0) / 600 };
    case 'body':
      return {
        ...MID,
        R: 124,
        wS: 0,
        wB: 1,
        tilt: 0.1,
        focus: 0.15,
        glow: h.target || h.now ? 0.3 : 0.22,
        ...bodyBuild(h.now, h.target),
        _pose: h.target === 'move' ? 'walk' : 'stand',
        _mus: (h.target ?? 'none') as Muscles,
      };
    case 'tier':
      return { ...UP, wS: 0, wH: 1, tilt: 0.06, focus: 0.3, glow: 0.26 };
    case 'you':
      return { ...UP, cy: 170, R: 96, wS: 0, wB: 1, tilt: 0.1, focus: 0.1, glow: 0.22, ...statBuild(h.stats), _pose: 'stand', _mus: 'none', _scan: true };
    case 'goal': {
      const g = { ...UP, wS: 0, wR: 1, tilt: 1.0, focus: 0.8, glow: 0.24 };
      if (h.mode === 'stop') return { ...MID, wS: 0, wR: 1, tilt: 1.0, dim: 0.45, glow: 0.08 };
      if (h.mode === 'days') return { ...g, rings: h.days };
      if (h.mode === 'reps')
        return { ...EXV[h.exercise], wS: 0, wB: 1, tilt: 0.16, focus: 0.2, glow: 0.26, ...statBuild(h.stats), _pose: h.exercise, _mus: h.exercise };
      const lost = Math.max(0, (h.from - h.to) / h.from);
      return { ...g, markOn: 1, mark: 0.2 + 0.8 * Math.max(0, Math.min(1, 1 - lost * 4)), rings: 0.6 };
    }
    case 'plan':
      return { ...MID, all: 1, sweepOn: 1, glow: 0.45 };
    case 'access':
      return { ...MID, wS: 0, wL: 1, R: 104, focus: 0.4, glow: 0.24 };
    case 'rotation':
      return { ...MID, wS: 0, wSl: 1, R: 100, rollOn: 1, glow: 0.2 };
  }
}

// ─── Living light: what the field behind the screen does at each step ────────────────────────────

const LDEF = { dark: 0.25, energy: 0.3, glow: 0.55, glowY: 0.68, glowW: 0.22, sharp: 0.25, hor: 0.3, line: 0, dawn: 0, cool: 0.2 };
type LKey = keyof typeof LDEF;
function lightFor(h: Hero, hours: number | null): Partial<Record<LKey, number>> {
  switch (h.kind) {
    case 'phone': {
      const hr = hours ?? 0;
      return { dark: Math.min(0.8, 0.22 + hr * 0.09), energy: 0.3 + hr * 0.1, glow: 0.5 };
    }
    case 'body':
      return { glowW: 0.3, cool: 0.35, energy: h.target === 'move' ? 0.55 : 0.3 };
    case 'tier':
      return { sharp: { gentle: 0.15, steady: 0.45, committed: 0.8 }[h.tier], energy: 0.4 };
    case 'you':
      return { cool: 0.6, energy: 0.15, glow: 0.42 };
    case 'goal':
      return h.mode === 'stop' ? { dark: 0.5, glow: 0.3 } : { hor: 0.4, line: 0.55, glowY: 0.6 };
    case 'plan':
      return { dawn: 0.85, hor: 0.36, line: 0.5, glow: 0.7 };
    case 'access':
      return { glowY: 0.8, glowW: 0.14, cool: 0.4 };
  }
  return {};
}

// ─── the apps that eat the day, each on its own tilted orbit around the shape ────────────────────

export const APP_KINDS = ['social', 'video', 'chat', 'music', 'likes', 'games', 'shop'] as const;
/** Orbit radius (in shape radii), inclination and node, per app. */
const ORBIT: [number, number, number][] = [
  [1.4, 0.5, 0.2],
  [1.48, -0.42, -0.3],
  [1.36, 0.22, 0.5],
  [1.5, -0.6, -0.1],
  [1.42, 0.68, 0.35],
  [1.46, -0.18, -0.45],
  [1.38, 0.36, 0.15],
];
/** Per app: x, y, scale, opacity, behind (0/1), lit (0–1). */
export const TILE_FIELDS = 6;
/** Most sprites a frame needs: dotted threads plus the light running along each. */
const MAX_SPRITES = 600;

export interface Scene {
  aim(hero: Hero, hours: number | null): void;
  tick(dtRaw: number): void;
  dragStart(): void;
  dragMove(dx: number, dtSec: number): void;
  dragEnd(): void;
  /** Values the renderers read each frame. */
  readonly r: {
    clock: number;
    spin: number;
    x: Record<Key, number>;
    bodyYaw: number;
    /** The body's parts and dots, for the GPU to place. */
    body: BodyGpu;
    /** The first screen's shape, for the GPU to place. */
    hook: HookGpu;
    /** The phone-time step's hand and phone, for the GPU to place. */
    held: HeldGpu;
    hookFlash: number;
    sweepY: number;
    light: Record<LKey, number>;
    lightPhase: number;
    tiles: number[];
    sprites: Float32Array;
    spriteCount: number;
    /** The picture's scale: 1 on a tall phone, less where height is short. */
    k: number;
  };
  setReduce(v: boolean): void;
  /** The picture's width in points, and its scale. */
  setLayout(w: number, k: number): void;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createScene(): Scene {
  const SP = {} as Record<Key, { x: number; v: number; t: number }>;
  for (const k of Object.keys(BASE) as Key[]) SP[k] = { x: BASE[k], v: 0, t: BASE[k] };
  const x = {} as Record<Key, number>;
  const syncX = () => {
    for (const k of Object.keys(SP) as Key[]) x[k] = SP[k].x;
  };
  syncX();
  const L = {} as Record<LKey, { v: number; t: number }>;
  for (const k of Object.keys(LDEF) as LKey[]) L[k] = { v: LDEF[k], t: LDEF[k] };
  const light = {} as Record<LKey, number>;

  const body = createBody(N);
  const hook = createLoopHook(N);
  const held = createHeld(N, hook.gpu.phone);
  let hookActive = false;
  let planAt = -1;
  let lastKind = '';
  let reduce = false;
  let width = 375;
  let primed = false;

  const spin = { a: 0.6, v: 0.14, drag: false, side: false, ref: 0 };
  const idle = () => (reduce ? 0 : 0.14);
  const tiles = new Array(APP_KINDS.length * TILE_FIELDS).fill(0);
  const tileLit = new Array(APP_KINDS.length).fill(0);
  const sprites = new Float32Array(MAX_SPRITES * 7);

  const r: Scene['r'] = {
    clock: 0,
    spin: spin.a,
    x,
    bodyYaw: 0,
    body: body.gpu,
    hook: hook.gpu,
    held: held.gpu,
    hookFlash: 0,
    sweepY: -9,
    light,
    lightPhase: 0,
    tiles,
    sprites,
    spriteCount: 0,
    k: 1,
  };

  const aimSprings = (t: Target) => {
    for (const k of Object.keys(BASE) as Key[]) SP[k].t = t[k] ?? BASE[k];
    // The first look is already in place: no flying in from the defaults.
    if (!primed) {
      for (const k of Object.keys(SP) as Key[]) SP[k].x = SP[k].t;
      primed = true;
    }
  };

  const loopBody = (onBody: boolean) => {
    SP.wH.t = onBody ? 0 : 1;
    SP.wB.t = onBody ? 1 : 0;
    SP.R.t = onBody ? EXV.pushup.R : 100;
    SP.cy.t = onBody ? EXV.pushup.cy : 200;
    SP.tilt.t = onBody ? 0.16 : 0.06;
  };

  // Sprites: x, y, size (negative: soft glow), premultiplied r, g, b, a.
  let ns = 0;
  const sprite = (px: number, py: number, size: number, c: readonly number[], a: number) => {
    if (ns >= MAX_SPRITES || a <= 0.003) return;
    const o = ns * 7;
    sprites[o] = px;
    sprites[o + 1] = py;
    sprites[o + 2] = size;
    sprites[o + 3] = c[0] * a;
    sprites[o + 4] = c[1] * a;
    sprites[o + 5] = c[2] * a;
    sprites[o + 6] = a;
    ns++;
  };

  function apps() {
    ns = 0;
    const k = x.apps;
    const cx = width / 2;
    const cy = x.cy * r.k;
    const R = x.R * r.k;
    const ct = Math.cos(x.tilt);
    const st = Math.sin(x.tilt);
    const clock = r.clock;
    for (let i = 0; i < ORBIT.length; i++) {
      const [orb, inc, node] = ORBIT[i];
      const o = i * TILE_FIELDS;
      // Staggered: they fly out of the shape one after another, and get pulled back in when you leave.
      const ki = Math.min(1, Math.max(0, k * 1.5 - i * 0.07));
      const e = ki * ki * (3 - 2 * ki);
      if (e <= 0.001) {
        tiles[o + 3] = 0;
        tileLit[i] += (0 - tileLit[i]) * 0.2;
        tiles[o + 5] = tileLit[i];
        continue;
      }
      const th = node + i * ((Math.PI * 2) / ORBIT.length) + clock * 0.16 + spin.a * 0.55;
      const rr = orb * (0.35 + 0.65 * e);
      let px3 = Math.cos(th) * rr;
      let py3 = 0;
      let pz3 = Math.sin(th) * rr;
      const ci = Math.cos(inc);
      const si = Math.sin(inc);
      [py3, pz3] = [py3 * ci - pz3 * si, py3 * si + pz3 * ci];
      const cn = Math.cos(node);
      const sn = Math.sin(node);
      [px3, pz3] = [px3 * cn + pz3 * sn, -px3 * sn + pz3 * cn];
      [py3, pz3] = [py3 * ct - pz3 * st, py3 * st + pz3 * ct];
      const sc = 2.8 / (2.8 - pz3 * 0.55);
      const px = cx + px3 * R * sc;
      const py = cy - py3 * R * sc;
      const dd = Math.hypot(px - cx, py - cy);
      const behind = pz3 < 0;
      const hid = behind ? Math.max(0, 1 - Math.max(0, dd - R * 0.55) / (R * 0.5)) : 0;
      const op = e * (behind ? 0.62 - 0.5 * hid : 1);
      const s = (0.62 + (0.3 * sc) / 1.6) * (0.4 + 0.6 * e) * (0.75 + 0.25 * r.k);
      tiles[o] = px;
      tiles[o + 1] = py;
      tiles[o + 2] = s;
      tiles[o + 3] = op;
      tiles[o + 4] = behind ? 1 : 0;
      // The thread: a dotted line from the app into the shape, with time flowing along it.
      const TR = R * TETHER;
      let hot = false;
      if (dd >= TR) {
        const ux = (cx - px) / dd;
        const uy = (cy - py) / dd;
        const x0 = px + ux * 24 * s;
        const y0 = py + uy * 24 * s;
        const x1 = cx - ux * TR;
        const y1 = cy - uy * TR;
        const len = Math.hypot(x1 - x0, y1 - y0);
        const ta = op * (behind ? 0.4 : 0.75);
        for (let d = 0; d <= len; d += 5) sprite(x0 + (x1 - x0) * (d / len), y0 + (y1 - y0) * (d / len), 1.6, INK, ta);
        const q = (clock * 0.42 + i * 0.37) % 1;
        if (q < 0.8) {
          const f = q / 0.8;
          const pa = Math.sin(Math.PI * f) * op * (behind ? 0.5 : 1);
          const qx = x0 + (x1 - x0) * f;
          const qy = y0 + (y1 - y0) * f;
          sprite(qx, qy, -14, ACC, pa);
          sprite(qx, qy, 3.2, ACC, pa);
        }
        hot = q < 0.12;
      }
      // Lights up fast when the light leaves it, fades slower.
      tileLit[i] += ((hot ? 1 : 0) - tileLit[i]) * (hot ? 0.45 : 0.08);
      tiles[o + 5] = tileLit[i];
    }
    r.spriteCount = ns;
  }

  return {
    r,
    setReduce(v) {
      reduce = v;
    },
    setLayout(w, k) {
      width = w;
      r.k = k;
    },
    aim(h, hours) {
      const t = orbFor(h);
      aimSprings(t);
      if (t._pose) body.set(t._pose, t._mus ?? 'none', !!t._scan, reduce);
      const was = hookActive;
      hookActive = h.kind === 'hook';
      // Coming back to the first screen starts the story over, from the phone.
      if (hookActive && !was) hook.reset();
      if (hookActive) loopBody(hook.st.phase === 'body');
      // How tough: the first screen's clock, its free time lit out of two hours, then a bead per push-up.
      if (h.kind === 'tier') hook.hold(Math.min(1, h.free / 120), h.reps, reduce);
      if (h.kind === 'plan' && lastKind !== 'plan') planAt = r.clock;
      if (h.kind !== 'plan') planAt = -1;
      lastKind = h.kind;
      if (h.kind === 'phone') held.setGlow((h.days ?? 0) / 140);
      const lt = lightFor(h, hours);
      for (const k of Object.keys(L) as LKey[]) L[k].t = lt[k] ?? LDEF[k];
    },
    tick(dtRaw) {
      const dt = Math.min(0.05, Math.max(0, dtRaw));
      if (!reduce) r.clock += dt;
      // Springs.
      if (reduce) for (const k of Object.keys(SP) as Key[]) Object.assign(SP[k], { x: SP[k].t, v: 0 });
      else {
        const w = 6.2;
        const n = Math.max(1, Math.ceil(dt / 0.008));
        const h = dt / n;
        for (let s = 0; s < n; s++)
          for (const k of Object.keys(SP) as Key[]) {
            const p = SP[k];
            p.v += (w * w * (p.t - p.x) - 2 * w * p.v) * h;
            p.x += p.v * h;
          }
      }
      syncX();
      // Spin: drag it, let go and it coasts back to the idle drift; side-on exercises hold their angle.
      const side = body.st.side && x.wB > 0.5;
      if (side !== spin.side) {
        spin.side = side;
        spin.ref = spin.a;
      }
      if (!spin.drag) {
        spin.a += spin.v * dt;
        spin.v += ((side ? 0 : idle()) - spin.v) * (1 - Math.exp(-dt * 1.4));
      }
      r.spin = spin.a;
      // The first screen's loop: phone, then the push-up (the body takes the dots), then the clock.
      if (hookActive || x.wH > 0.002) {
        const before = hook.st.phase;
        hook.frame((hookActive || hook.held) && !reduce ? dt : 0, spin.a, x.wH < 0.02);
        if (hookActive && hook.st.phase !== before) {
          if (hook.st.phase === 'body') body.set('pushup', 'pushup', false, reduce);
          loopBody(hook.st.phase === 'body');
        }
      }
      r.hookFlash = hook.st.flash;
      // The phone-time step: the thumb keeps scrolling while the hand is in view.
      if (x.wP > 0.002) held.frame(reduce ? 0 : dt, spin.a);
      // The body.
      if (x.wB > 0.002) {
        const B = {} as Build;
        for (const k of BUILD_KEYS) B[k] = x[k];
        body.update(dt, r.clock, B, reduce);
        const yT = side ? 0.4 + 0.16 * Math.sin(r.clock * 0.3) + (spin.a - spin.ref) : spin.a;
        let dy = (yT - body.st.yaw) % (Math.PI * 2);
        if (dy > Math.PI) dy -= Math.PI * 2;
        if (dy < -Math.PI) dy += Math.PI * 2;
        body.st.yaw += dy * (reduce ? 1 : 1 - Math.exp(-dt * 4));
      } else body.st.yaw = spin.a;
      r.bodyYaw = body.st.yaw;
      // Plan: one sweep of light from the bottom to the top.
      if (planAt >= 0 && !reduce) {
        const k = (r.clock - planAt) / 1.7;
        r.sweepY = k < 1 ? -1.3 + 2.6 * (k * k * (3 - 2 * k)) : -9;
      } else r.sweepY = -9;
      // Light field.
      const kk = reduce ? 1 : 1 - Math.exp(-dt * 2.2);
      for (const k of Object.keys(L) as LKey[]) {
        L[k].v += (L[k].t - L[k].v) * kk;
        light[k] = L[k].v;
      }
      if (!reduce) r.lightPhase += dt * 0.05 * (1 + L.energy.v * 1.6);
      apps();
    },
    dragStart() {
      spin.drag = true;
      spin.v = 0;
    },
    dragMove(dx, dtSec) {
      const d = dx * 0.011;
      spin.a += d;
      spin.v = spin.v * 0.6 + (d / Math.max(0.008, dtSec)) * 0.4;
    },
    dragEnd() {
      spin.drag = false;
      spin.v = Math.max(-6, Math.min(6, spin.v));
    },
  };
}

/** The rotation step's slow turn of the phone shape, from the scene clock. */
export const rotationRoll = (rollOn: number, clock: number, reduce: boolean) =>
  rollOn * (Math.PI / 2) * (reduce ? 1 : smooth(1.2, 2.1, clock % 5) - smooth(3.7, 4.6, clock % 5));
