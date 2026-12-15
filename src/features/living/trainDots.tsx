import { Canvas, createPicture, PaintStyle, Picture, PointMode, Skia, StrokeCap } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef } from 'react';
import { useDerivedValue, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import type { Exercise } from '@/engine/types';
import { AMBER, type Batch, DARK, flush, INK, MINT, onScreen, put, rgba, seeded, TAU, TEAL, useTime, WHITE } from './dots';

/**
 * Train's dotted pictures for Living light: each exercise as a small figure made of dots, the goal
 * as a dotted path, the skills as a line of stars, and a set's reps as a dotted ring.
 */

type Joint = 'he' | 'sh' | 'el' | 'ha' | 'hi' | 'kn' | 'ft' | 'tp';
type Pose = Partial<Record<Joint, [number, number]>>;

/** Two poses per exercise in a 64×52 box; the lit tile's figure eases between them. */
const POSE: Record<Exercise, [Pose, Pose]> = {
  pushup: [
    { he: [11, 21], sh: [16, 26], el: [16, 34], ha: [16, 43], hi: [37, 31], kn: [47, 36], ft: [58, 42] },
    { he: [11, 33], sh: [16, 36], el: [24, 39], ha: [16, 43], hi: [37, 38], kn: [47, 40], ft: [58, 42] },
  ],
  squat: [
    { he: [32, 6], sh: [32, 13], el: [38, 19], ha: [45, 21], hi: [32, 27], kn: [33, 35], ft: [32, 43] },
    { he: [27, 16], sh: [29, 22], el: [37, 24], ha: [45, 24], hi: [38, 31], kn: [28, 35], ft: [32, 43] },
  ],
  pullup: [
    { he: [35, 17], sh: [32, 21], el: [28, 14], ha: [32, 7], hi: [32, 33], kn: [33, 40], ft: [31, 47] },
    { he: [35, 7], sh: [32, 13], el: [24, 11], ha: [32, 7], hi: [32, 25], kn: [33, 32], ft: [31, 39] },
  ],
  crunch: [
    { he: [12, 37], sh: [18, 39], el: [12, 35], ha: [11, 39], hi: [35, 42], kn: [45, 31], ft: [55, 42] },
    { he: [19, 27], sh: [23, 31], el: [18, 27], ha: [17, 31], hi: [35, 42], kn: [45, 31], ft: [55, 42] },
  ],
  plank: [
    { he: [11, 29], sh: [16, 32], el: [16, 42], ha: [26, 42], hi: [37, 34], kn: [47, 38], ft: [58, 42] },
    { he: [11, 30], sh: [16, 33], el: [16, 42], ha: [26, 42], hi: [37, 36], kn: [47, 39], ft: [58, 42] },
  ],
  sidePlank: [
    { he: [13, 21], sh: [18, 26], el: [18, 43], ha: [18, 43], hi: [37, 35], kn: [47, 39], ft: [57, 43], tp: [19, 10] },
    { he: [13, 23], sh: [18, 28], el: [18, 43], ha: [18, 43], hi: [37, 37], kn: [47, 40], ft: [57, 43], tp: [19, 12] },
  ],
  backflip: [
    { he: [32, 8], sh: [32, 15], el: [27, 8], ha: [26, 2], hi: [32, 29], kn: [33, 36], ft: [32, 43], tp: [38, 9] },
    { he: [28, 14], sh: [31, 19], el: [36, 24], ha: [38, 29], hi: [35, 28], kn: [41, 23], ft: [36, 33], tp: [37, 26] },
  ],
};
const SEG: [Joint, Joint][] = [
  ['sh', 'el'],
  ['el', 'ha'],
  ['sh', 'hi'],
  ['hi', 'kn'],
  ['kn', 'ft'],
  ['sh', 'tp'],
];
const HOLDS: Exercise[] = ['plank', 'sidePlank'];

/** A dotted line from a to b, a dot every `step` points. */
function dline(b: Batch, rgb: string, a: number, d: number, x1: number, y1: number, x2: number, y2: number, step: number) {
  'worklet';
  const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step));
  for (let i = 0; i <= n; i++) put(b, rgb, a, d, x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
}

/** One exercise drawn in dots. On the lit tile (`main`) it is dark ink and does the movement. */
function DotFigureDots({ exercise, main, width = 92, height = 72 }: { exercise: Exercise; main: boolean; width?: number; height?: number }) {
  const t = useTime();
  const still = useSharedValue(0);
  const reduce = useReducedMotion();
  // Only the lit figure follows the clock; the others are drawn once.
  const clock = main && !reduce ? t : still;
  const [A, B] = POSE[exercise];
  const hold = HOLDS.includes(exercise);
  const picture = useDerivedValue(() => {
    const time = clock.value;
    const e = main && !reduce ? (hold ? 0.5 - 0.5 * Math.cos(time * 1.4) : 0.5 - 0.5 * Math.cos(time * 2.1)) : main ? 0.3 : 0.15;
    const k = Math.min(width / 64, height / 52);
    const ox = (width - 64 * k) / 2;
    const oy = (height - 52 * k) / 2;
    const P: Pose = {};
    for (const j in A) {
      const jj = j as Joint;
      const a = A[jj] as [number, number];
      const bb = (B[jj] ?? a) as [number, number];
      P[jj] = [ox + (a[0] + (bb[0] - a[0]) * e) * k, oy + (a[1] + (bb[1] - a[1]) * e) * k];
    }
    return createPicture((canvas) => {
      const b: Batch = {};
      const ink = main ? DARK : INK;
      if (exercise === 'pullup') dline(b, ink, main ? 0.45 : 0.35, 1.8, ox + 14 * k, oy + 6 * k, ox + 50 * k, oy + 6 * k, 3 * k);
      else dline(b, ink, main ? 0.25 : 0.18, 1.4, ox + 4 * k, oy + 46 * k, ox + 60 * k, oy + 46 * k, 3.2 * k);
      for (const [p, q] of SEG) {
        const a = P[p];
        const c = P[q];
        if (a && c) dline(b, ink, main ? 0.88 : 0.82, 2.8, a[0], a[1], c[0], c[1], 2.3 * k);
      }
      const head = P.he;
      if (head) for (let i = 0; i < 12; i++) put(b, main ? DARK : MINT, main ? 0.9 : 1, 2.2, head[0] + Math.cos((i / 12) * TAU) * 3.6 * k, head[1] + Math.sin((i / 12) * TAU) * 3.6 * k);
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width, height }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

/** The goal as a dotted path from the start to the goal, lit up to how far along it is, a bead at now. */
function GoalPathDots({ width, fraction, met }: { width: number; fraction: number; met: boolean }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const h = 40;
  const f = Math.min(1, Math.max(0, fraction));
  const picture = useDerivedValue(() => {
    const time = t.value;
    const cy = h / 2;
    const yAt = (u: number) => cy + Math.sin(u * 3.2 + 0.4) * 6;
    return createPicture((canvas) => {
      const b: Batch = {};
      const n = 60;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const lit = u <= f;
        put(b, lit ? TEAL : INK, lit ? 0.6 + 0.35 * Math.sin(time * 1.6 + i * 0.4) : 0.2, lit ? 3 : 2.2, 6 + u * (width - 12), yAt(u));
      }
      const gx = width - 8;
      const gy = yAt(1);
      for (let i = 0; i < 14; i++) put(b, met ? TEAL : INK, 0.5, 1.6, gx + Math.cos((i / 14) * TAU) * 5, gy + Math.sin((i / 14) * TAU) * 5);
      flush(canvas, b);
      const bx = 6 + f * (width - 12);
      const by = yAt(f);
      const p = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.6);
      const ring = Skia.Paint();
      ring.setAntiAlias(true);
      ring.setStyle(PaintStyle.Stroke);
      ring.setStrokeWidth(1.2);
      ring.setColor(Skia.Color(`rgba(${WHITE},${0.2 + 0.4 * (1 - p)})`));
      canvas.drawCircle(bx, by, 6 + p * 6, ring);
      const glow: Batch = {};
      put(glow, TEAL, 0.9, 14, bx, by);
      flush(canvas, glow, 5);
      const dot = Skia.Paint();
      dot.setAntiAlias(true);
      dot.setColor(rgba(WHITE, 1));
      canvas.drawCircle(bx, by, 4, dot);
    });
  });
  return (
    <Canvas style={{ width, height: h }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

/**
 * The skills as a line of stars, one per skill in path order: lit when unlocked, the next one
 * pulsing. When the count of unlocked skills goes up, dots gather into the newest star.
 */
function SkillStarsDots({ width, lit, next }: { width: number; lit: boolean[]; next: number }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const h = 96;
  const n = lit.length;
  const key = lit.map((l) => (l ? 1 : 0)).join('');
  const stars = useMemo(() => {
    const R = seeded(23);
    return Array.from({ length: n }, (_, i) => [10 + (i * (width - 20)) / Math.max(1, n - 1), 50 + Math.sin(i * 0.95) * 22 + ((i % 3) - 1) * 5, R() * TAU]);
  }, [n, width]);
  const spark = useMemo(() => {
    const R = seeded(31);
    const g = () => (R() + R() + R() - 1.5) / 1.5;
    return Array.from({ length: 40 }, () => [g() * 70, g() * 40]);
  }, []);
  // The newest unlock: which star and when (clock time), for the gathering dots.
  const burst = useSharedValue(-10);
  const burstAt = useSharedValue(-1);
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = key;
    if (before === null || before.length !== key.length) return;
    for (let i = 0; i < key.length; i++)
      if (key[i] === '1' && before[i] === '0') {
        burstAt.value = i;
        burst.value = t.value;
      }
  }, [key, burst, burstAt, t]);
  const picture = useDerivedValue(() => {
    const time = t.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      for (let i = 0; i + 1 < n; i++) {
        const on = key[i] === '1' && key[i + 1] === '1';
        dline(b, on ? TEAL : INK, on ? 0.55 : 0.12, 1.4, stars[i][0], stars[i][1], stars[i + 1][0], stars[i + 1][1], 5);
      }
      flush(canvas, b);
      const glow: Batch = {};
      const top: Batch = {};
      for (let i = 0; i < n; i++) {
        const [x, y, ph] = stars[i];
        if (key[i] === '1') {
          put(glow, TEAL, 0.8, 12, x, y);
          put(top, '191,245,236', 1, 6 + 0.8 * Math.sin(time * 2 + ph), x, y);
        } else if (i === next) put(top, MINT, 0.9, 4.4, x, y);
        else put(top, INK, 0.3, 3, x, y);
      }
      flush(canvas, glow, 4);
      flush(canvas, top);
      if (next >= 0 && next < n) {
        const p = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.4);
        const ring = Skia.Paint();
        ring.setAntiAlias(true);
        ring.setStyle(PaintStyle.Stroke);
        ring.setStrokeWidth(1.2);
        ring.setColor(Skia.Color(`rgba(${MINT},${0.25 + 0.5 * (1 - p)})`));
        canvas.drawCircle(stars[next][0], stars[next][1], 4 + p * 6, ring);
      }
      const k = (time - burst.value) / 0.9;
      const i = burstAt.value;
      if (i >= 0 && i < n && k >= 0 && k < 1.4) {
        const s: Batch = {};
        const [sx, sy] = stars[i];
        const e = 1 - Math.pow(1 - Math.min(1, k), 3);
        for (const [dx, dy] of spark) put(s, WHITE, k < 1 ? 0.9 : 0.9 * (1 - (k - 1) / 0.4), 2.6, sx + dx * (1 - e), sy + dy * (1 - e));
        flush(canvas, s);
        if (k > 0.9) {
          const ring = Skia.Paint();
          ring.setAntiAlias(true);
          ring.setStyle(PaintStyle.Stroke);
          ring.setStrokeWidth(1.2);
          ring.setColor(Skia.Color(`rgba(${WHITE},${Math.max(0, 0.7 - (k - 0.9))})`));
          canvas.drawCircle(sx, sy, (k - 0.9) * 40, ring);
        }
      }
    });
  });
  return (
    <Canvas style={{ width, height: h }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

/** A set's size as a still ring of dots, one per rep (a full amber ring for a timed hold). */
function RepRingDots({ reps, hold, size = 44 }: { reps: number; hold: boolean; size?: number }) {
  const picture = useMemo(
    () =>
      createPicture((canvas) => {
        const k = hold ? 24 : Math.max(6, Math.min(30, reps));
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setStyle(PaintStyle.Stroke);
        paint.setStrokeCap(StrokeCap.Round);
        paint.setStrokeWidth(2.6);
        paint.setColor(rgba(hold ? AMBER : TEAL, 0.85));
        const r = (size / 44) * 16;
        const pts = [];
        for (let i = 0; i < k; i++) {
          const a = -Math.PI / 2 + (i / k) * TAU;
          pts.push({ x: size / 2 + Math.cos(a) * r, y: size / 2 + Math.sin(a) * r });
        }
        canvas.drawPoints(PointMode.Points, pts, paint);
      }),
    [reps, hold, size],
  );
  return (
    <Canvas style={{ width: size, height: size }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// Each picture moves only while it is on screen.
export const DotFigure = onScreen(DotFigureDots);
export const GoalPath = onScreen(GoalPathDots);
export const SkillStars = onScreen(SkillStarsDots);
export const RepRing = onScreen(RepRingDots);
