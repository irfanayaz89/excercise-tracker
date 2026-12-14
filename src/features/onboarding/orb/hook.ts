'worklet';
// Runs on the UI thread (see OrbScene.tsx): every function here is a worklet.
/**
 * The first screen's shape: the same dots become a phone scrolling a feed, then (handing over to the
 * dotted body) a push-up, then a clock that fills with the hour the reps earned, and back to the phone.
 */

const TAU = Math.PI * 2;
const PI = Math.PI;
const rnd = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const io = (x: number) => {
  x = Math.min(1, Math.max(0, x));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export type LoopPhase = 'phone' | 'body' | 'clock' | 'back';
const DURS: Record<LoopPhase, number> = { phone: 3.6, body: 3.9, clock: 3.6, back: 1.0 };
const NEXT: Record<LoopPhase, LoopPhase> = { phone: 'body', body: 'clock', clock: 'back', back: 'phone' };
/** How far the dotted threads from the apps reach into the shape, as a share of its radius. */
export const TETHER = 0.86;

/**
 * The shapes are fixed; only the feed's scroll, the clock's fill, the blend back to the phone and the
 * turn change, so the GPU places the dots from these.
 */
export interface HookGpu {
  /** Per dot, the phone: x, y, z, light (a feed dot's light is +10, and its y is before scrolling). */
  phone: Float32Array;
  /** Per dot, the clock: x, y, z, light (a hand: length, 1 for the minute hand, 0.05, light +10; the band: x, y, z, place +20). */
  clock: Float32Array;
  /** Feed scroll, clock fill, blend back to the phone, 1 when the clock shows. */
  u: [number, number, number, number];
  /**
   * The "how tough" step's beads, after the lit free time: push-ups for the next hour, how many are
   * counted so far, and 1 when shown.
   */
  beads: [number, number, number, number];
  /** The turn, in radians. */
  yaw: number;
}

export interface LoopHook {
  gpu: HookGpu;
  st: { phase: LoopPhase; flash: number };
  reset(): void;
  /**
   * Moves the loop on by dt (0 holds it still) and writes the dots. `bodyIn` says the push-up has
   * taken over the dots, so the phone can quietly become the clock out of sight.
   */
  frame(dt: number, spinA: number, bodyIn: boolean): void;
  /**
   * Holds the clock still for the "how tough" step: `fill` of the face lit as free time, then one bead
   * per push-up for the next hour, counted in turn. `now` skips the sweep (reduced motion).
   */
  hold(fill: number, reps: number, now: boolean): void;
  /** Whether the clock is held (until the loop starts over). */
  readonly held: boolean;
  /** Every dot's x, y, z and light the way the GPU places them (for tests). */
  evaluate(out: Float32Array): void;
  /** The original CPU placement (for tests to compare). */
  reference(out: Float32Array): void;
}

export function createLoopHook(N: number): LoopHook {
  let data: Float32Array = new Float32Array(N * 4);
  const st = { phase: 'phone' as LoopPhase, flash: 0 };
  let cy = 1;
  let sy = 0;
  const out = (i: number, x: number, y: number, z: number, l: number) => {
    data[i * 4] = x * cy + z * sy;
    data[i * 4 + 1] = y;
    data[i * 4 + 2] = -x * sy + z * cy;
    data[i * 4 + 3] = l;
  };

  const PF = 710;
  const PI0 = 710;
  const PIn = 30;
  const FD0 = 740;
  const CARD = 620;
  const PH = new Float32Array(N * 4);
  const CK = new Float32Array(N * 4);
  const CT = new Float32Array(CARD * 3);
  const CTl = new Float32Array(CARD);
  let hands = 0;
  let band = 0;
  {
    // Phone frame: a rounded rectangle traced twice, front and back.
    const hw = 0.47;
    const hh = 0.95;
    const cr = 0.16;
    const sx = hw - cr;
    const syy = hh - cr;
    const per = 4 * sx + 4 * syy + TAU * cr;
    const segs: [number, (t: number) => [number, number]][] = [
      [2 * sx, (t) => [-sx + t, hh]],
      [
        (PI / 2) * cr,
        (t) => {
          const a = PI / 2 - t / cr;
          return [sx + Math.cos(a) * cr, syy + Math.sin(a) * cr];
        },
      ],
      [2 * syy, (t) => [hw, syy - t]],
      [
        (PI / 2) * cr,
        (t) => {
          const a = -t / cr;
          return [sx + Math.cos(a) * cr, -syy + Math.sin(a) * cr];
        },
      ],
      [2 * sx, (t) => [sx - t, -hh]],
      [
        (PI / 2) * cr,
        (t) => {
          const a = -PI / 2 - t / cr;
          return [-sx + Math.cos(a) * cr, -syy + Math.sin(a) * cr];
        },
      ],
      [2 * syy, (t) => [-hw, -syy + t]],
      [
        (PI / 2) * cr,
        (t) => {
          const a = PI - t / cr;
          return [-sx + Math.cos(a) * cr, syy + Math.sin(a) * cr];
        },
      ],
    ];
    const edge = (d: number): [number, number] => {
      for (const [len, fn] of segs) {
        if (d <= len) return fn(d);
        d -= len;
      }
      return [-sx, hh];
    };
    for (let i = 0; i < PF; i++) {
      const [x, y] = edge((((i >> 1) + 0.5) / (PF / 2)) * per);
      PH[i * 4] = x;
      PH[i * 4 + 1] = y;
      PH[i * 4 + 2] = i % 2 ? 0.035 : -0.035;
      PH[i * 4 + 3] = 0.12;
    }
    // The camera island.
    for (let k = 0; k < PIn; k++) {
      const i = PI0 + k;
      const a = (k / PIn) * TAU;
      PH[i * 4] = Math.cos(a) * 0.09;
      PH[i * 4 + 1] = 0.875 + Math.sin(a) * 0.022;
      PH[i * 4 + 2] = 0.04;
      PH[i * 4 + 3] = 0.3;
    }
    // One feed card: avatar, picture, two lines of text, a heart.
    let k = 0;
    const c = (x: number, y: number, l: number) => {
      CT[k * 3] = x;
      CT[k * 3 + 1] = y;
      CT[k * 3 + 2] = 0.04;
      CTl[k] = l;
      k++;
    };
    for (let m = 0; m < 30; m++) {
      const a = (m / 30) * TAU;
      c(-0.33 + Math.cos(a) * 0.035, -0.05 + Math.sin(a) * 0.035, 0.35);
    }
    for (let m = 0; m < 430; m++) {
      const col = m % 31;
      const row = Math.floor(m / 31);
      c(-0.36 + (col / 30) * 0.72 + (rnd(m, 3) - 0.5) * 0.008, -0.11 - (row / 13) * 0.25, 0.04);
    }
    for (let m = 0; m < 70; m++) c(-0.36 + ((m % 35) / 34) * 0.58, m < 35 ? -0.41 : -0.425, 0.08);
    for (let m = 0; m < 50; m++) c(-0.36 + ((m % 25) / 24) * 0.4, m < 25 ? -0.47 : -0.485, 0.08);
    for (let m = 0; m < 40; m++) {
      const t = (m / 40) * TAU;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      c(0.31 + hx * 0.0032, -0.445 + hy * 0.0032, 1);
    }
    // Clock: rim, hub, ticks, then the hands, and a band that fills with the earned hour.
    for (let i = 0; i < PF; i++) {
      const a = (((i >> 1) + 0.5) / (PF / 2)) * TAU;
      CK[i * 4] = Math.sin(a) * 0.95;
      CK[i * 4 + 1] = Math.cos(a) * 0.95;
      CK[i * 4 + 2] = i % 2 ? 0.035 : -0.035;
      CK[i * 4 + 3] = 0.12;
    }
    for (let k2 = 0; k2 < PIn; k2++) {
      const i = PI0 + k2;
      const a = (k2 / PIn) * TAU;
      CK[i * 4] = Math.cos(a) * 0.035;
      CK[i * 4 + 1] = Math.sin(a) * 0.035;
      CK[i * 4 + 2] = 0.04;
      CK[i * 4 + 3] = 1;
    }
    let i = FD0;
    for (let t = 0; t < 60; t++)
      for (let m = 0; m < 8; m++, i++) {
        const a = (t / 60) * TAU;
        const major = t % 5 === 0;
        const r = (major ? 0.78 : 0.84) + (m / 7) * (major ? 0.12 : 0.06);
        CK[i * 4] = Math.sin(a) * r;
        CK[i * 4 + 1] = Math.cos(a) * r;
        CK[i * 4 + 2] = 0.02;
        CK[i * 4 + 3] = major ? 0.45 : 0.1;
      }
    hands = i;
    i += 150;
    band = i;
    const bandN = N - i;
    for (let m = 0; i < N; m++, i++) {
      const a = ((m + 0.5) / bandN) * TAU;
      const r = 0.56 + 0.15 * rnd(m, 5);
      CK[i * 4] = Math.sin(a) * r;
      CK[i * 4 + 1] = Math.cos(a) * r;
      CK[i * 4 + 2] = 0.03 * (rnd(m, 6) - 0.5);
      CK[i * 4 + 3] = a / TAU;
    }
  }

  const LP = { t: 0, geo: 'phone' as 'phone' | 'clock', fill: 0, sc: 0 };
  const HOLD = { on: false, fill: 0, reps: 0, t: 0 };
  // The feed flicks up one card at a time, like a thumb scrolling.
  const flick = (t: number) => {
    const n = Math.floor(t / 0.9);
    const f = (t % 0.9) / 0.55;
    return (n + (f >= 1 ? 1 : 1 - Math.pow(1 - f, 3))) * 0.56;
  };
  const P = [0, 0, 0, 0];
  const Q = [0, 0, 0, 0];
  const phonePt = (o: number[], i: number, scroll: number) => {
    if (i < FD0) {
      o[0] = PH[i * 4];
      o[1] = PH[i * 4 + 1];
      o[2] = PH[i * 4 + 2];
      o[3] = PH[i * 4 + 3];
      return;
    }
    const q = i - FD0;
    const card = q % 3;
    const m = Math.floor(q / 3) % CARD;
    let y = 0.83 - card * 0.56 + CT[m * 3 + 1] + scroll;
    y = y - 1.68 * Math.floor((y + 0.85) / 1.68);
    o[0] = CT[m * 3];
    o[1] = y;
    o[2] = CT[m * 3 + 2];
    o[3] = CTl[m];
  };
  const clockPt = (o: number[], i: number, fill: number) => {
    if (i >= hands && i < band) {
      const m = i - hands;
      const minute = m < 90;
      const f = minute ? (m + 0.5) / 90 : (m - 89.5) / 60;
      const len = minute ? 0.74 : 0.46;
      const a = minute ? fill * TAU : PI / 3 + (fill * TAU) / 12;
      const r = 0.06 + f * (len - 0.06);
      o[0] = Math.sin(a) * r;
      o[1] = Math.cos(a) * r;
      o[2] = 0.05;
      o[3] = minute ? 0.9 : 0.6;
      return;
    }
    const l = CK[i * 4 + 3];
    o[0] = CK[i * 4];
    o[1] = CK[i * 4 + 1];
    o[2] = CK[i * 4 + 2];
    o[3] = i >= band ? (l < fill ? 1 : 0.05) : l;
  };

  // The GPU's copy of the shapes, with the moving parts marked (see HookGpu).
  const gpu: HookGpu = { phone: new Float32Array(N * 4), clock: new Float32Array(N * 4), u: [0, 0, 0, 0], beads: [0, 0, 0, 0], yaw: 0 };
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (i < FD0) gpu.phone.set(PH.subarray(o, o + 4), o);
    else {
      const q = i - FD0;
      const m = Math.floor(q / 3) % CARD;
      gpu.phone.set([CT[m * 3], 0.83 - (q % 3) * 0.56 + CT[m * 3 + 1], CT[m * 3 + 2], CTl[m] + 10], o);
    }
    if (i >= hands && i < band) {
      const m = i - hands;
      const minute = m < 90;
      const f = minute ? (m + 0.5) / 90 : (m - 89.5) / 60;
      const len = minute ? 0.74 : 0.46;
      gpu.clock.set([0.06 + f * (len - 0.06), minute ? 1 : 0, 0.05, (minute ? 0.9 : 0.6) + 10], o);
    } else if (i >= band) gpu.clock.set([CK[o], CK[o + 1], CK[o + 2], CK[o + 3] + 20], o);
    else gpu.clock.set(CK.subarray(o, o + 4), o);
  }
  // A band dot past the free time: dark, or part of a push-up bead (lit brighter once counted).
  const bead = (pl: number, fill: number) => {
    const [reps, , counted, on] = gpu.beads;
    if (on < 0.5) return 0.05;
    const q = ((pl - fill) / Math.max(1 - fill, 1e-3)) * reps;
    const f = q - Math.floor(q);
    if (Math.abs(f - 0.5) > 0.28) return 0.03;
    return Math.floor(q) < counted ? 0.95 : 0.3;
  };
  // The same sums as the shader, for tests.
  const phoneG = (o: number[], i: number, scroll: number) => {
    const p = gpu.phone;
    o[0] = p[i * 4];
    o[1] = p[i * 4 + 1];
    o[2] = p[i * 4 + 2];
    o[3] = p[i * 4 + 3];
    if (o[3] > 5) {
      o[3] -= 10;
      const y = o[1] + scroll;
      o[1] = y - 1.68 * Math.floor((y + 0.85) / 1.68);
    }
  };
  const clockG = (o: number[], i: number, fill: number) => {
    const c = gpu.clock;
    o[0] = c[i * 4];
    o[1] = c[i * 4 + 1];
    o[2] = c[i * 4 + 2];
    o[3] = c[i * 4 + 3];
    if (o[3] > 15) {
      const pl = o[3] - 20;
      o[3] = pl < fill ? 1 : bead(pl, fill);
    } else if (o[3] > 5) {
      const a = o[1] > 0.5 ? fill * TAU : PI / 3 + (fill * TAU) / 12;
      const r = o[0];
      o[0] = Math.sin(a) * r;
      o[1] = Math.cos(a) * r;
      o[3] -= 10;
    }
  };

  return {
    gpu,
    st,
    get held() {
      return HOLD.on;
    },
    hold(fill, reps, now) {
      if (!HOLD.on) {
        // Arriving: the clock sweeps up to the free time from empty.
        LP.fill = 0;
        HOLD.t = 0;
      }
      HOLD.on = true;
      HOLD.fill = fill;
      HOLD.reps = reps;
      HOLD.t = 0;
      if (now) LP.fill = fill;
    },
    reset() {
      HOLD.on = false;
      gpu.beads[3] = 0;
      st.phase = 'phone';
      st.flash = 0;
      LP.t = 0;
      LP.geo = 'phone';
      LP.sc = 0;
      LP.fill = 0;
    },
    frame(dt, spinA, bodyIn) {
      const yaw = Math.sin(spinA) * 0.42;
      cy = Math.cos(yaw);
      sy = Math.sin(yaw);
      if (HOLD.on) {
        // The "how tough" clock: sweep to the free time, then count the push-ups for the next hour,
        // one every 0.3 s, rest a moment, and count again.
        LP.fill += (HOLD.fill - LP.fill) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 0);
        HOLD.t += dt;
        const lap = HOLD.reps * 0.3 + 1.4;
        const c = (Math.max(0, HOLD.t - 1.2) % lap) / 0.3;
        gpu.u[0] = 0;
        gpu.u[1] = LP.fill;
        gpu.u[2] = 0;
        gpu.u[3] = 1;
        gpu.beads[0] = HOLD.reps;
        gpu.beads[2] = dt === 0 && HOLD.t === 0 ? HOLD.reps : Math.min(HOLD.reps, c);
        gpu.beads[3] = 1;
        gpu.yaw = yaw;
        return;
      }
      LP.t += dt;
      if (LP.t >= DURS[st.phase]) {
        LP.t = 0;
        st.phase = NEXT[st.phase];
        if (st.phase === 'clock') st.flash = 0.8;
      }
      if (st.phase === 'body' && bodyIn) LP.geo = 'clock';
      if (st.phase === 'phone') LP.geo = 'phone';
      LP.fill = st.phase === 'clock' ? io((LP.t - 0.5) / 2.4) : st.phase === 'back' ? 1 : st.phase === 'phone' ? 0 : LP.fill;
      st.flash *= Math.exp(-dt * 3);
      if (st.phase === 'phone') LP.sc = flick(LP.t);
      const sc = LP.sc;
      const mx = st.phase === 'back' ? io(LP.t / 1.0) : 0;
      gpu.u[0] = sc;
      gpu.u[1] = LP.fill;
      gpu.u[2] = mx;
      gpu.u[3] = LP.geo === 'clock' ? 1 : 0;
      gpu.yaw = yaw;
    },
    evaluate(o) {
      const [sc, fill, mx, geo] = gpu.u;
      const c = Math.cos(gpu.yaw);
      const s2 = Math.sin(gpu.yaw);
      for (let i = 0; i < N; i++) {
        if (geo > 0.5) clockG(P, i, fill);
        else phoneG(P, i, sc);
        if (mx > 0) {
          phoneG(Q, i, 0);
          for (let k = 0; k < 4; k++) P[k] += (Q[k] - P[k]) * mx;
        }
        o[i * 4] = P[0] * c + P[2] * s2;
        o[i * 4 + 1] = P[1];
        o[i * 4 + 2] = -P[0] * s2 + P[2] * c;
        o[i * 4 + 3] = P[3];
      }
    },
    reference(o) {
      data = o;
      cy = Math.cos(gpu.yaw);
      sy = Math.sin(gpu.yaw);
      const [sc, fill, mx, geo] = gpu.u;
      for (let i = 0; i < N; i++) {
        if (geo > 0.5) clockPt(P, i, fill);
        else phonePt(P, i, sc);
        if (mx > 0) {
          phonePt(Q, i, 0);
          for (let k = 0; k < 4; k++) P[k] += (Q[k] - P[k]) * mx;
        }
        out(i, P[0], P[1], P[2], P[3]);
      }
    },
  };
}
