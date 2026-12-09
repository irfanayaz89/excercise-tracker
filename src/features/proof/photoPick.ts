import type { Exercise } from '@/engine/types';

/**
 * Proof photo: which moment of a set to keep a photo of. The best rep (clean first, then its form
 * score), at its peak (the deepest push-up, the chin highest over the bar, the crunch's top lift),
 * in a frame where most of the body was seen and it was moving least. A plank keeps its straightest
 * moment of good form.
 *
 * The camera thread can only save the frame it is holding, so this asks for photos as a rep nears
 * its peak (a few per rep at most, each a new deepest point), and keeps or drops each once the rep
 * is judged. Only the current best and the current rep's candidates are ever kept on disk.
 */

/** Reps: how far into the rep (0..1) a photo is worth taking from. */
export const PEAK_FROM = 0.75;
/** A new photo in the same rep only for a clearly deeper moment. */
const DEEPER_BY = 0.03;
/** At most this many photos per rep. */
const PER_REP = 3;
/** Never closer together than this (ms). */
const GAP_MS = 120;
/** Most of the body in view: share of the tracked points seen. */
const SEEN_FROM = 0.7;
/** Holds: good form for this long before the first photo, then one every so often. */
const HOLD_SETTLE_MS = 3000;
const HOLD_EVERY_MS = 4000;
/** A photo asked for that never came (nobody in the next frames): stop waiting for it. */
const PENDING_MS = 1500;

export function canPhoto(exercise: Exercise): boolean {
  // Backflips are never put on a card (app store rules, see docs/BACKFLIP_STORE_REVIEW.md).
  return exercise !== 'backflip';
}

export interface Candidate {
  id: number;
  /** How far into the rep (reps), or how straight the body was (holds: 1 = straight). */
  peak: number;
  /** Body movement at that moment (lower is sharper). */
  motion: number;
}

interface Kept extends Candidate {
  clean: boolean;
  score: number;
}

/** Better first: a clean rep, then its form score, then the deeper peak, then the stiller frame. */
function better(a: Kept, b: Kept | null): boolean {
  if (!b) return true;
  if (a.clean !== b.clean) return a.clean;
  if (a.score !== b.score) return a.score > b.score;
  if (Math.abs(a.peak - b.peak) > 1e-6) return a.peak > b.peak;
  return a.motion < b.motion;
}

export class PhotoPicker {
  private nextId = 1;
  /** A photo asked for and not yet back from the camera. */
  private pending: { id: number; peak: number; motion: number; at: number } | null = null;
  private repPeak = 0;
  private repShots = 0;
  private lastAsk = -Infinity;
  /** This rep's photos, waiting for the rep to be judged. */
  private repCandidates: Candidate[] = [];
  private best: Kept | null = null;
  /** A rep was judged while its photo was still on the way: judge that photo with it when it lands. */
  private lateVerdict: { clean: boolean; score: number } | null = null;
  private holdGoodSince: number | null = null;

  constructor(private readonly timed: boolean) {}

  /**
   * A rep exercise's reading this frame. Returns the id of a photo to take of the next frame, or
   * null. `depth` is how far into the rep (null when unknown), `seen` the share of tracked points
   * seen, `motion` how much the body moved since the last frame.
   */
  repSample(t: number, depth: number | null, seen: number, motion: number): number | null {
    if (this.timed || depth === null) return null;
    // Back near the start of a rep: the next peak is a new rep's.
    if (depth < 0.3 && this.repPeak > 0) {
      // (Infinity after a counted rep: the next rep's peak starts fresh here.)
      this.repPeak = 0;
      this.repShots = 0;
    }
    if (depth < PEAK_FROM || seen < SEEN_FROM) return null;
    if (depth < this.repPeak + DEEPER_BY || this.repShots >= PER_REP) return null;
    return this.ask(t, depth, motion);
  }

  /** A hold's reading: in good form or not, and how straight the body is (1 = a straight line). */
  holdSample(t: number, good: boolean, straight: number, seen: number, motion: number): number | null {
    if (!this.timed) return null;
    if (!good) {
      this.holdGoodSince = null;
      return null;
    }
    this.holdGoodSince ??= t;
    if (t - this.holdGoodSince < HOLD_SETTLE_MS || t - this.lastAsk < HOLD_EVERY_MS || seen < SEEN_FROM) return null;
    // Only a straighter moment than the one already kept is worth a photo.
    if (this.best && straight <= this.best.peak) return null;
    return this.ask(t, straight, motion);
  }

  private ask(t: number, peak: number, motion: number): number | null {
    if (this.pending && t - this.pending.at > PENDING_MS) this.pending = null;
    if (this.pending || t - this.lastAsk < GAP_MS) return null;
    const id = this.nextId++;
    this.pending = { id, peak, motion, at: t };
    this.lastAsk = t;
    if (!this.timed) {
      this.repPeak = peak;
      this.repShots++;
    }
    return id;
  }

  /**
   * The camera saved (or failed to save) photo `id`. Returns the ids whose files can go: none yet
   * for a rep (it waits for the rep's verdict), the beaten one for a hold.
   */
  photoTaken(id: number, ok: boolean): number[] {
    const p = this.pending;
    if (!p || p.id !== id) return ok ? [id] : [];
    this.pending = null;
    if (!ok) return [];
    const c: Candidate = { id: p.id, peak: p.peak, motion: p.motion };
    if (!this.timed) {
      const late = this.lateVerdict;
      this.lateVerdict = null;
      // Its rep was already counted (a pull-up counts at the top, the very moment it's photographed).
      if (late) return this.judge(c, late.clean, late.score, []);
      this.repCandidates.push(c);
      return [];
    }
    const kept: Kept = { ...c, clean: true, score: 0 };
    if (!better(kept, this.best)) return [id];
    const drop = this.best ? [this.best.id] : [];
    this.best = kept;
    return drop;
  }

  /** A rep was counted: keep its deepest photo if it beats the best so far. Returns ids to delete. */
  repCounted(clean: boolean, score: number): number[] {
    const c = this.repCandidates;
    this.repCandidates = [];
    // No more photos until the next rep starts (depth back near 0): the body is still at this
    // rep's peak, and a photo now would be credited to the next rep.
    this.repPeak = Infinity;
    this.repShots = 0;
    if (this.pending) this.lateVerdict = { clean, score };
    if (!c.length) return [];
    const top = c.reduce((a, b) => (b.peak > a.peak || (b.peak === a.peak && b.motion < a.motion) ? b : a));
    return this.judge(
      top,
      clean,
      score,
      c.filter((x) => x !== top).map((x) => x.id),
    );
  }

  /** Keep `c` as the best if it is; returns what to delete (the loser, and `drop`). */
  private judge(c: Candidate, clean: boolean, score: number, drop: number[]): number[] {
    const kept: Kept = { ...c, clean, score };
    if (!better(kept, this.best)) return [...drop, c.id];
    if (this.best) drop.push(this.best.id);
    this.best = kept;
    return drop;
  }

  /** The engine took reps back (another person, a video): their photo goes if it was the best. */
  revoked(): number[] {
    const drop = this.repCandidates.map((x) => x.id);
    this.repCandidates = [];
    if (this.best && !this.timed) {
      drop.push(this.best.id);
      this.best = null;
    }
    return drop;
  }

  /** The set is over: the photo to keep (or null), and every other id to delete. */
  finish(): { keep: number | null; drop: number[] } {
    const drop = this.repCandidates.map((x) => x.id);
    if (this.pending) drop.push(this.pending.id);
    this.repCandidates = [];
    this.pending = null;
    return { keep: this.best?.id ?? null, drop };
  }
}

/** Share of the given points seen (pts as x, y pairs; NaN = unseen). */
export function seenShare(pts: number[]): number {
  if (pts.length < 2) return 0;
  let seen = 0;
  for (let i = 0; i + 1 < pts.length; i += 2) if (Number.isFinite(pts[i]) && Number.isFinite(pts[i + 1])) seen++;
  return seen / (pts.length / 2);
}

/** Mean movement of the points seen in both frames, per 100 ms (in frame shares). */
export function motionBetween(a: number[] | null, b: number[], dtMs: number): number {
  if (!a || a.length !== b.length || dtMs <= 0) return 1;
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 1 < b.length; i += 2) {
    if (![a[i], a[i + 1], b[i], b[i + 1]].every(Number.isFinite)) continue;
    sum += Math.hypot(b[i] - a[i], b[i + 1] - a[i + 1]);
    n++;
  }
  return n ? (sum / n) * (100 / dtMs) : 1;
}
