import type { PhotoMeta } from './photoStore';

/**
 * Where a proof photo sits in its frame on the card, and where the face is to blur. The photo
 * fills the frame (no empty bands), zoomed in on the body when there's room, and the face circle
 * comes from the body points of that same frame (nose, eyes, ears).
 */
export interface PhotoLayout {
  /** The photo, positioned inside the frame (it may run past the frame's edges, which clip). */
  img: { left: number; top: number; width: number; height: number };
  /** The face to blur, in frame coordinates; null when the head wasn't seen. */
  head: { x: number; y: number; r: number } | null;
}

const NOSE = 0;
const HEAD = [0, 2, 5, 7, 8];
const SHOULDERS = [11, 12];
/** Room around the body when zooming in. */
const MARGIN = 1.25;
/** Never zoom past this much of the full frame. */
const MAX_ZOOM = 2.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function photoLayout(meta: Pick<PhotoMeta, 'aspect' | 'points'>, W: number, H: number): PhotoLayout {
  const a = meta.aspect > 0 ? meta.aspect : 16 / 9;
  const p = (i: number) => ({ x: meta.points[i * 3], y: meta.points[i * 3 + 1], v: meta.points[i * 3 + 2] });
  const seen = Array.from({ length: 33 }, (_, i) => p(i)).filter(
    (q) => q.v >= 0.5 && q.x >= -0.2 && q.x <= 1.2 && q.y >= -0.2 && q.y <= 1.2,
  );

  // The photo's shown width: at least enough to cover the frame, more to bring the body closer.
  const cover = Math.max(W, H * a);
  let width = cover;
  let cx = 0.5;
  let cy = 0.5;
  if (seen.length >= 4) {
    const x0 = Math.min(...seen.map((q) => q.x));
    const x1 = Math.max(...seen.map((q) => q.x));
    const y0 = Math.min(...seen.map((q) => q.y));
    const y1 = Math.max(...seen.map((q) => q.y));
    const fit = Math.min(W / Math.max(0.05, (x1 - x0) * MARGIN), (H * a) / Math.max(0.05, (y1 - y0) * MARGIN));
    width = clamp(fit, cover, cover * MAX_ZOOM);
    cx = (x0 + x1) / 2;
    cy = (y0 + y1) / 2;
  }
  const height = width / a;
  const left = clamp(W / 2 - cx * width, W - width, 0);
  const top = clamp(H / 2 - cy * height, H - height, 0);
  const at = (q: { x: number; y: number }) => ({ x: q.x * width + left, y: q.y * height + top });

  const head = HEAD.map(p).filter((q) => q.v >= 0.3);
  if (!head.length) return { img: { left, top, width, height }, head: null };
  const pts = head.map(at);
  const c = { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length };
  const spread = Math.max(...pts.map((q) => Math.hypot(q.x - c.x, q.y - c.y)));
  // Side-on only one ear and the nose show, close together: the neck's length sizes the head too.
  const shoulders = SHOULDERS.map(p)
    .filter((q) => q.v >= 0.3)
    .map(at);
  const neck = shoulders.length
    ? Math.hypot(
        shoulders.reduce((s, q) => s + q.x, 0) / shoulders.length - c.x,
        shoulders.reduce((s, q) => s + q.y, 0) / shoulders.length - c.y,
      )
    : 0;
  const nose = p(NOSE).v >= 0.3 ? at(p(NOSE)) : null;
  const toNose = nose ? Math.hypot(nose.x - c.x, nose.y - c.y) : 0;
  // Generous: a face reaches well past the nose, eyes and ears, and a sharp edge must never show.
  const r = Math.max(spread * 2.4, toNose * 2.4, neck * 0.85, height * 0.06);
  return { img: { left, top, width, height }, head: { x: c.x, y: c.y, r } };
}
