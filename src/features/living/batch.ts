/**
 * Dots sorted by colour, then by strength and size, so a frame is a few dozen draw calls, not
 * thousands. Keys are numbers (no strings built per dot) and strength has 32 steps, fine enough that
 * a breathing dot glides instead of ticking from one step to the next. Plain code (no Skia), so the
 * pictures that fill a batch can be tested.
 */
export type Batch = Record<string, Record<number, number[]>>;

/** Strength steps: a batch key is `strength * 1024 + size * 8`. */
export const STEPS = 32;

export function put(b: Batch, rgb: string, a: number, d: number, x: number, y: number) {
  'worklet';
  const q = Math.round(Math.min(1, Math.max(0, a)) * STEPS);
  if (q <= 0) return;
  const key = q * 1024 + Math.min(1023, Math.round(d * 8));
  let byColor = b[rgb];
  if (!byColor) byColor = b[rgb] = {};
  const list = byColor[key];
  if (list) list.push(x, y);
  else byColor[key] = [x, y];
}
