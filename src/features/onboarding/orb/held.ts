'worklet';
// Runs on the UI thread (see OrbScene.tsx): every function here is a worklet.
/**
 * The phone-time step's shape: a hand holding the first screen's phone, its thumb flicking the feed
 * up one post at a time. The more hours you pick, the faster it scrolls and the brighter the screen.
 */

const rnd = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Where the phone sits in the shape (its own coordinates span ±0.47 by ±0.95), and the thumb's root. */
export const HELD = { k: 0.76, cx: -0.08, cy: 0.16, tx: 0.38, ty: -0.52 };

/** The shape is fixed; only the scroll, the thumb and the glow change, so the GPU places the dots. */
export interface HeldGpu {
  /**
   * Per dot: x, y, z, light. A hand dot as is; a thumb dot's light +30 (it swings about the root);
   * a phone dot in the phone's own coordinates, light +40; a feed dot the same, light +10, y before scrolling.
   */
  shape: Float32Array;
  /** Feed scroll, thumb swing (0–1), screen glow (0–1), unused. */
  u: [number, number, number, number];
  /** The turn, in radians. */
  yaw: number;
}

export interface Held {
  gpu: HeldGpu;
  /** How bright the screen is, 0–1 (set from the hours picked). */
  setGlow(g: number): void;
  frame(dt: number, spinA: number): void;
  /** Every dot's x, y, z and light the way the GPU places them (for tests). */
  evaluate(out: Float32Array): void;
}

type V3 = [number, number, number];

/**
 * @param phone the first screen's phone (see hook.ts): its first 740 dots are the frame and camera
 * island, the rest the feed.
 */
export function createHeld(N: number, phone: Float32Array): Held {
  const shape = new Float32Array(N * 4);
  let i = 0;
  const put = (x: number, y: number, z: number, l: number) => {
    if (i >= N) return;
    shape[i * 4] = x;
    shape[i * 4 + 1] = y;
    shape[i * 4 + 2] = z;
    shape[i * 4 + 3] = l;
    i++;
  };
  // The phone: the frame (front and back, in pairs) and camera island, then part of the feed.
  const PAIRS = 230;
  for (let j = 0; j < PAIRS; j++) {
    const s = Math.floor((j * 355) / PAIRS) * 2;
    for (const o of [s, s + 1]) put(phone[o * 4], phone[o * 4 + 1], phone[o * 4 + 2], phone[o * 4 + 3] + 40);
  }
  for (let o = 710; o < 740; o++) put(phone[o * 4], phone[o * 4 + 1], phone[o * 4 + 2], phone[o * 4 + 3] + 40);
  const FEED = 980;
  for (let j = 0; j < FEED; j++) {
    const o = 740 + Math.floor((j * (N - 740)) / FEED);
    put(phone[o * 4], phone[o * 4 + 1], phone[o * 4 + 2], phone[o * 4 + 3]);
  }

  // The hand, as dotted capsules. Anything behind the phone is hidden by it, so isn't drawn.
  const { k, cx, cy } = HELD;
  const left = cx - 0.47 * k + 0.02;
  const right = cx + 0.47 * k - 0.02;
  const top = cy + 0.95 * k - 0.02;
  const bottom = cy - 0.95 * k + 0.02;
  const hidden = (x: number, y: number, z: number) => z < 0 && x > left && x < right && y > bottom && y < top;
  let seed = 0;
  /** Dots on a chain of capsules (a finger, the thumb), radius tapering from r0 to r1. */
  const chain = (pts: V3[], r0: number, r1: number, count: number, light: number, flag: number) => {
    const lens: number[] = [];
    let total = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const d = Math.hypot(pts[s + 1][0] - pts[s][0], pts[s + 1][1] - pts[s][1], pts[s + 1][2] - pts[s][2]);
      lens.push(d);
      total += d;
    }
    let made = 0;
    for (let tries = 0; made < count && tries < count * 40; tries++) {
      seed++;
      // Along the chain, with rounded ends: the radius closes to nothing past either end.
      const along = -r0 + rnd(seed, 1) * (total + r0 + r1);
      const f = Math.min(1, Math.max(0, along / total));
      const rr = r0 + (r1 - r0) * f;
      const over = along < 0 ? -along : along > total ? along - total : 0;
      const rad = rr * Math.sqrt(Math.max(0, 1 - (over / rr) * (over / rr)));
      let a = Math.min(total, Math.max(0, along));
      let s = 0;
      while (s < lens.length - 1 && a > lens[s]) a -= lens[s++];
      const t = a / lens[s];
      const A = pts[s];
      const B = pts[s + 1];
      const dx = (B[0] - A[0]) / lens[s];
      const dy = (B[1] - A[1]) / lens[s];
      const dz = (B[2] - A[2]) / lens[s];
      // Two directions across the capsule.
      let ex = -dy;
      let ey = dx;
      let ez = 0;
      const el = Math.hypot(ex, ey, ez) || 1;
      ex /= el;
      ey /= el;
      ez /= el;
      const fx = dy * ez - dz * ey;
      const fy = dz * ex - dx * ez;
      const fz = dx * ey - dy * ex;
      const phi = rnd(seed, 2) * Math.PI * 2;
      const c = Math.cos(phi) * rad;
      const sn = Math.sin(phi) * rad;
      const x = A[0] + (B[0] - A[0]) * t + ex * c + fx * sn;
      const y = A[1] + (B[1] - A[1]) * t + ey * c + fy * sn;
      const z = A[2] + (B[2] - A[2]) * t + ez * c + fz * sn;
      if (hidden(x, y, z)) continue;
      put(x, y, z, light + flag);
      made++;
    }
  };
  /** Dots on a flattened ellipsoid (the palm). */
  const blob = (c: V3, r: V3, count: number, light: number) => {
    let made = 0;
    for (let tries = 0; made < count && tries < count * 40; tries++) {
      seed++;
      const u = rnd(seed, 3) * 2 - 1;
      const a = rnd(seed, 4) * Math.PI * 2;
      const q = Math.sqrt(1 - u * u);
      const x = c[0] + Math.cos(a) * q * r[0];
      const y = c[1] + u * r[1];
      const z = c[2] + Math.sin(a) * q * r[2];
      if (hidden(x, y, z)) continue;
      put(x, y, z, light);
      made++;
    }
  };

  const rest = N - i;
  const thumbN = Math.round(rest * 0.27);
  const fingerN = Math.round(rest * 0.085);
  // The wrist and the heel of the hand, below and to the right of the phone.
  chain(
    [
      [0.44, -1.06, -0.16],
      [0.27, -0.68, -0.12],
    ],
    0.15,
    0.17,
    Math.round(rest * 0.2),
    0.1,
    0,
  );
  blob([0.1, -0.5, -0.1], [0.32, 0.22, 0.09], Math.round(rest * 0.19), 0.14);
  // Four fingers wrapping round the left edge, their tips just over the front.
  const fy = [-0.02, -0.17, -0.31, -0.44];
  const fr = [0.052, 0.054, 0.05, 0.043];
  for (let f = 0; f < 4; f++)
    chain(
      [
        [0.02, fy[f] - 0.06, -0.12],
        [left - 0.04, fy[f], -0.08],
        [left - 0.02, fy[f] + 0.01, 0.02],
        [left + 0.06, fy[f] + 0.02, 0.06],
      ],
      fr[f],
      fr[f] * 0.85,
      fingerN,
      0.18,
      0,
    );
  // The thumb, across the screen: it does the scrolling.
  chain(
    [
      [HELD.tx, HELD.ty, -0.02],
      [0.34, -0.34, 0.07],
      [0.2, -0.2, 0.11],
      [0.08, -0.11, 0.11],
    ],
    0.08,
    0.056,
    thumbN,
    0.24,
    30,
  );
  // Whatever is left over rests on the palm.
  blob([0.1, -0.5, -0.1], [0.32, 0.22, 0.09], N - i, 0.14);

  const gpu: HeldGpu = { shape, u: [0, 0, 0, 0], yaw: 0 };
  let t = 0;
  let glow = 0;
  // The feed flicks up one post at a time (as on the first screen), quicker for more hours.
  const PERIOD = 0.9;
  const FLICK = 0.55;

  return {
    gpu,
    setGlow(g) {
      glow = Math.min(1, Math.max(0, g));
    },
    frame(dt, spinA) {
      t += dt * (1 + glow * 0.7);
      const n = Math.floor(t / PERIOD);
      const f = (t % PERIOD) / FLICK;
      gpu.u[0] = (n + (f >= 1 ? 1 : 1 - Math.pow(1 - f, 3))) * 0.56;
      gpu.u[1] = f >= 1 ? 0 : Math.sin(Math.PI * f);
      gpu.u[2] += (glow - gpu.u[2]) * (1 - Math.exp(-dt * 3));
      gpu.yaw = Math.sin(spinA) * 0.36;
    },
    evaluate(o) {
      const [scroll, swing, g] = gpu.u;
      const c = Math.cos(gpu.yaw);
      const s = Math.sin(gpu.yaw);
      for (let j = 0; j < N; j++) {
        let x = shape[j * 4];
        let y = shape[j * 4 + 1];
        let z = shape[j * 4 + 2];
        let l = shape[j * 4 + 3];
        if (l > 35) {
          l -= 40;
          x = x * k + cx;
          y = y * k + cy;
          z *= k;
        } else if (l > 25) {
          l = l - 30 + 0.25 * swing;
          const an = -0.22 * swing;
          const dx = x - HELD.tx;
          const dy = y - HELD.ty;
          x = HELD.tx + dx * Math.cos(an) - dy * Math.sin(an);
          y = HELD.ty + dx * Math.sin(an) + dy * Math.cos(an) + 0.05 * swing;
        } else if (l > 5) {
          l = Math.min(1, l - 10 + g * 0.45);
          const yy = y + scroll;
          y = (yy - 1.68 * Math.floor((yy + 0.85) / 1.68)) * k + cy;
          x = x * k + cx;
          z *= k;
        }
        o[j * 4] = x * c + z * s;
        o[j * 4 + 1] = y;
        o[j * 4 + 2] = -x * s + z * c;
        o[j * 4 + 3] = l;
      }
    },
  };
}
