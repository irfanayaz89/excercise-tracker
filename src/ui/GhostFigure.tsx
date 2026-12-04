import { memo } from 'react';
import Svg, { Circle, Polyline } from 'react-native-svg';
import type { GhostChain } from '@/features/ghost/ghost';

/** Joint runs per chain, in the live overlay's point order (useSessionController CHAIN). */
const RUNS: Record<GhostChain, number[][]> = {
  // shoulder 0, elbow 1, wrist 2, hip 3, knee 4, ankle 5, ear 6
  side: [
    [0, 1, 2],
    [6, 0, 3, 4, 5],
  ],
  // + other shoulder 7, elbow 8, wrist 9, hip 10
  front: [
    [2, 1, 0, 7, 8, 9],
    [0, 3, 10, 7],
  ],
  // + other knee 11, ankle 12, nose 13
  full: [
    [2, 1, 0, 7, 8, 9],
    [0, 3, 4, 5],
    [7, 10, 11, 12],
    [3, 10],
  ],
};
const HEAD: Record<GhostChain, number> = { side: 6, front: 6, full: 13 };

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A box for the figure that suits its shape: wide side-on, tall standing (pull-ups), else square. */
export function figureBox(b: Bounds | null, base: number): { w: number; h: number } {
  const r = b ? (b.x1 - b.x0) / Math.max(1e-3, b.y1 - b.y0) : 1;
  if (r > 1.4) return { w: Math.round(base * 1.7), h: base };
  if (r < 0.7) return { w: Math.round(base * 0.8), h: Math.round(base * 1.25) };
  return { w: base, h: base };
}

/** The box around every point seen in these frames (x in frame heights, so the figure keeps its shape). */
export function boundsOf(frames: number[][], aspect: number): Bounds | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of frames)
    for (let i = 0; i + 1 < f.length; i += 2) {
      if (f[i] < 0 || f[i + 1] < 0) continue;
      const x = f[i] * aspect;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, f[i + 1]);
      y1 = Math.max(y1, f[i + 1]);
    }
  return x1 > x0 || y1 > y0 ? { x0, y0, x1, y1 } : null;
}

/**
 * A stick figure from stored body points (a ghost, a proof card), fitted to its box. `bounds` keeps
 * it still in the box while it moves: the box of the whole set, not of one frame.
 */
export const GhostFigure = memo(function GhostFigure({
  frame,
  chain,
  aspect,
  bounds,
  size,
  color,
  strokeWidth = 3,
}: {
  frame: number[];
  chain: GhostChain;
  aspect: number;
  bounds: Bounds;
  size: { w: number; h: number };
  color: string;
  strokeWidth?: number;
}) {
  // Room for the head ring (2.2 strokes across) and its own stroke.
  const pad = strokeWidth * 3.2 + 2;
  const bw = Math.max(1e-3, bounds.x1 - bounds.x0);
  const bh = Math.max(1e-3, bounds.y1 - bounds.y0);
  const scale = Math.min((size.w - pad * 2) / bw, (size.h - pad * 2) / bh);
  const ox = (size.w - bw * scale) / 2;
  const oy = (size.h - bh * scale) / 2;
  const at = (i: number): { x: number; y: number } | null => {
    const x = frame[i * 2];
    const y = frame[i * 2 + 1];
    if (x === undefined || y === undefined || x < 0 || y < 0) return null;
    return { x: (x * aspect - bounds.x0) * scale + ox, y: (y - bounds.y0) * scale + oy };
  };
  // Each run breaks where a joint wasn't seen, like the live overlay.
  const lines: string[] = [];
  for (const run of RUNS[chain]) {
    let cur: string[] = [];
    for (const i of run) {
      const p = at(i);
      if (p) cur.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      else {
        if (cur.length > 1) lines.push(cur.join(' '));
        cur = [];
      }
    }
    if (cur.length > 1) lines.push(cur.join(' '));
  }
  const head = at(HEAD[chain]);
  return (
    <Svg width={size.w} height={size.h}>
      {lines.map((pts, k) => (
        <Polyline key={k} points={pts} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {head && <Circle cx={head.x} cy={head.y} r={strokeWidth * 2.2} fill="none" stroke={color} strokeWidth={strokeWidth} />}
    </Svg>
  );
});
