import type { SessionSummary } from '@/engine/session';
import { isTimed } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';

/**
 * Ghost race: your best set of an exercise, at a level, kept as a timeline (when each rep landed,
 * or how the hold grew) and a light stick figure (the body points the camera saw, ten times a
 * second, no picture). The next set at that level races it rep for rep, on active time, so a pause
 * pauses the ghost too.
 *
 * Backflips never race: app stores turn away apps that push people into risky moves, and a race
 * is exactly that (see docs/BACKFLIP_STORE_REVIEW.md).
 */

export type GhostLevel = 'easy' | 'medium' | 'hard';

/** Which joints a frame holds, in the order the live overlay draws them (useSessionController CHAIN). */
export type GhostChain = 'side' | 'front' | 'full';

export interface GhostTrack {
  v: 1;
  exercise: Exercise;
  level: GhostLevel;
  /** The saved set this came from: a fix or delete of that set drops the ghost. */
  sessionId: string;
  savedAt: number;
  /** Active time of the set (pauses left out). */
  activeMs: number;
  /** Active time at each counted rep, in order. */
  reps: number[];
  /** Whether each rep was clean (missing in ghosts saved before the replay existed). */
  clean?: boolean[];
  /** Timed exercises: [active ms, time in good form ms], every half second or so. */
  hold: [number, number][];
  totalReps: number;
  heldMs: number;
  chain: GhostChain;
  /** Camera frame width / height, so the figure keeps its shape. */
  aspect: number;
  /** One frame every FRAME_MS of active time: x, y pairs in 0..1 of the frame, -1 = not seen; [] = nobody. */
  frames: number[][];
}

export const FRAME_MS = 100;
/** Three minutes of figure (about 150 KB); the count and clock race on past it. */
export const MAX_FRAMES = 1800;
/** The least a set needs to be worth racing. */
export const MIN_HOLD_MS = 5000;

export function canRace(exercise: Exercise): boolean {
  return exercise !== 'backflip';
}

export function levelOf(s: Pick<SessionSummary, 'difficulty'>): GhostLevel | null {
  const d = s.difficulty;
  return d === 'easy' || d === 'medium' || d === 'hard' ? d : null;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Records the set as it happens. Feed it from the live session; `finish` turns it into a track. */
export class GhostRecorder {
  private frames: number[][] = [];
  private reps: number[] = [];
  private clean: boolean[] = [];
  private hold: [number, number][] = [];
  private chain: GhostChain = 'side';
  private aspect = 16 / 9;

  /** Body points (normalized, NaN = unseen) at this much active time; null = nobody in view. */
  pose(activeMs: number, pts: number[] | null, chain: GhostChain, frameW: number, frameH: number): void {
    const idx = Math.floor(activeMs / FRAME_MS);
    if (idx >= MAX_FRAMES || idx < this.frames.length) return;
    if (pts) {
      this.chain = chain;
      if (frameW > 0 && frameH > 0) this.aspect = frameW / frameH;
    }
    const row = pts ? pts.map((v) => (Number.isFinite(v) ? r2(Math.min(1.5, Math.max(-0.5, v))) : -1)) : [];
    // A frame or two without a pose (a slow camera): hold the last figure rather than blink.
    const fill = this.frames.length ? this.frames[this.frames.length - 1] : [];
    while (this.frames.length < idx) this.frames.push(fill);
    this.frames.push(row);
  }

  rep(activeMs: number, clean = true): void {
    this.reps.push(Math.round(activeMs));
    this.clean.push(clean);
  }

  /** The engine took reps back (another person stepped in, a video): they never happened. */
  revoke(n: number): void {
    this.reps.splice(Math.max(0, this.reps.length - n), n);
    this.clean.splice(Math.max(0, this.clean.length - n), n);
  }

  holdAt(activeMs: number, heldMs: number): void {
    const last = this.hold[this.hold.length - 1];
    if (last && activeMs - last[0] < 500) return;
    this.hold.push([Math.round(activeMs), Math.round(heldMs)]);
  }

  finish(s: SessionSummary, sessionId: string, now = Date.now()): GhostTrack | null {
    const level = levelOf(s);
    const exercise = s.exercise ?? 'pushup';
    if (!level || !canRace(exercise)) return null;
    const heldMs = Math.round(s.hold?.goodMs ?? 0);
    const track: GhostTrack = {
      v: 1,
      exercise,
      level,
      sessionId,
      savedAt: now,
      activeMs: Math.round(s.activeMs),
      // The summary is the truth: never more rep times than reps it counted.
      reps: this.reps.slice(0, s.totalReps),
      clean: this.clean.slice(0, s.totalReps),
      hold: isTimed(exercise) ? [...this.hold, [Math.round(s.activeMs), heldMs]] : [],
      totalReps: s.totalReps,
      heldMs,
      chain: this.chain,
      aspect: this.aspect,
      frames: trimEmpty(this.frames),
    };
    return worthRacing(track) ? track : null;
  }
}

/** Trailing frames with nobody in them (walking off to stop the set) aren't worth keeping. */
function trimEmpty(frames: number[][]): number[][] {
  let end = frames.length;
  while (end > 0 && frames[end - 1].length === 0) end--;
  return frames.slice(0, end);
}

export function worthRacing(t: Pick<GhostTrack, 'exercise' | 'totalReps' | 'heldMs'>): boolean {
  return isTimed(t.exercise) ? t.heldMs >= MIN_HOLD_MS : t.totalReps >= 1;
}

/** Whether set `a` beats the ghost `b`: more reps (on a tie, quicker), or a longer hold. */
export function beats(a: Pick<GhostTrack, 'exercise' | 'totalReps' | 'heldMs' | 'activeMs'>, b: GhostTrack | null): boolean {
  if (!b) return true;
  if (isTimed(a.exercise)) return a.heldMs > b.heldMs;
  return a.totalReps > b.totalReps || (a.totalReps === b.totalReps && a.activeMs < b.activeMs);
}

/** Where the ghost is after `ms` of active time. */
export interface GhostNow {
  reps: number;
  heldMs: number;
  /** The figure to draw, or null when there is none for this moment. */
  frame: number[] | null;
  /** The ghost's set has ended: it stays at its final count. */
  done: boolean;
}

export function ghostAt(t: GhostTrack, ms: number): GhostNow {
  let reps = 0;
  while (reps < t.reps.length && t.reps[reps] <= ms) reps++;
  // Between two samples the hold grew evenly (or not at all, if form was off): read it in between.
  let heldMs = 0;
  for (let i = 0; i < t.hold.length; i++) {
    const [at, held] = t.hold[i];
    if (at > ms) {
      const [pa, ph] = i > 0 ? t.hold[i - 1] : [0, 0];
      heldMs = at > pa ? ph + ((held - ph) * (ms - pa)) / (at - pa) : ph;
      break;
    }
    heldMs = held;
  }
  const done = ms >= t.activeMs;
  const f = done ? null : (t.frames[Math.floor(Math.max(0, ms) / FRAME_MS)] ?? null);
  return { reps: done ? t.totalReps : reps, heldMs: done ? t.heldMs : heldMs, frame: f && f.length ? f : null, done };
}

export type RaceState = 'ahead' | 'behind' | 'level' | 'beaten';

/** You against the ghost right now. `beaten`: past the ghost's final score (a new best is on). */
export function raceState(t: GhostTrack, now: GhostNow, you: { reps: number; heldMs: number }): { state: RaceState; gap: number } {
  const timed = isTimed(t.exercise);
  const mine = timed ? you.heldMs : you.reps;
  const best = timed ? t.heldMs : t.totalReps;
  if (mine > best) return { state: 'beaten', gap: mine - best };
  const theirs = timed ? now.heldMs : now.reps;
  // Holds: a second either way is level (the two clocks tick at slightly different moments).
  const slack = timed ? 1000 : 0;
  if (mine > theirs + slack) return { state: 'ahead', gap: mine - theirs };
  if (mine < theirs - slack) return { state: 'behind', gap: theirs - mine };
  return { state: 'level', gap: 0 };
}

/** "2 ahead", "1 behind", "4 s ahead": the gap the way it's read from the floor. */
export function gapText(exercise: Exercise, r: { state: RaceState; gap: number }): string {
  if (r.state === 'level') return 'Level';
  const n = isTimed(exercise) ? `${Math.round(r.gap / 1000)} s` : String(r.gap);
  if (r.state === 'beaten') return `New best, +${n}`;
  return `${n} ${r.state}`;
}

/** The card's line under the ghost's count, and how it reads (good, a nudge, or neutral). */
export function raceLine(
  t: GhostTrack,
  now: GhostNow,
  you: { reps: number; heldMs: number },
): { text: string; tone: 'good' | 'cue' | 'quiet' } {
  const r = raceState(t, now, you);
  const timed = isTimed(t.exercise);
  if (r.state === 'beaten') return { text: gapText(t.exercise, r), tone: 'good' };
  if (now.done) {
    // The ghost has stopped: what's left to beat it.
    const need = timed ? Math.max(1, Math.ceil((t.heldMs - you.heldMs) / 1000)) : t.totalReps - you.reps + 1;
    return { text: timed ? `${need} s to a new best` : need === 1 ? '1 more for a new best' : `${need} to a new best`, tone: 'cue' };
  }
  return { text: gapText(t.exercise, r), tone: r.state === 'ahead' ? 'good' : r.state === 'behind' ? 'cue' : 'quiet' };
}

/** A stored track, checked: anything malformed is dropped rather than raced. */
export function parseTrack(raw: unknown): GhostTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (o.v !== 1 || typeof o.exercise !== 'string' || typeof o.sessionId !== 'string') return null;
  if (o.level !== 'easy' && o.level !== 'medium' && o.level !== 'hard') return null;
  if (!num(o.activeMs) || !num(o.totalReps) || !num(o.heldMs) || !num(o.savedAt) || !num(o.aspect)) return null;
  if (o.chain !== 'side' && o.chain !== 'front' && o.chain !== 'full') return null;
  if (!Array.isArray(o.reps) || !o.reps.every(num)) return null;
  if (o.clean !== undefined && (!Array.isArray(o.clean) || !o.clean.every((c) => typeof c === 'boolean'))) return null;
  if (!Array.isArray(o.hold) || !o.hold.every((h) => Array.isArray(h) && h.length === 2 && h.every(num))) return null;
  if (!Array.isArray(o.frames) || !o.frames.every((f) => Array.isArray(f) && f.every(num))) return null;
  return raw as GhostTrack;
}

/**
 * A still for the proof card: the figure at the bottom of a middle rep (or mid-hold), the most
 * telling moment of the set. Null when the set has no figure.
 */
export function keyFrame(t: GhostTrack, avgRepMs: number | null): number[] | null {
  const seen = (f: number[] | undefined) => !!f && f.length > 0 && f.filter((v) => v >= 0).length >= f.length * 0.7;
  let at = t.activeMs / 2;
  if (!isTimed(t.exercise) && t.reps.length) at = t.reps[Math.floor((t.reps.length - 1) / 2)] - (avgRepMs ?? 1500) / 2;
  const i = Math.min(t.frames.length - 1, Math.max(0, Math.floor(at / FRAME_MS)));
  // The nearest frame where most of the body was seen.
  for (let d = 0; d < 30; d++) {
    if (seen(t.frames[i - d])) return t.frames[i - d];
    if (seen(t.frames[i + d])) return t.frames[i + d];
  }
  return null;
}

/** What the summary says about the race, or null when there's nothing to say. */
export function ghostNote(
  outcome: { kind: 'first' } | { kind: 'new-best'; before: GhostTrack } | { kind: 'kept'; ghost: GhostTrack },
  mine: Pick<GhostTrack, 'exercise' | 'level' | 'totalReps' | 'heldMs'>,
): string {
  const timed = isTimed(mine.exercise);
  const level = mine.level === 'easy' ? 'Easy' : mine.level === 'medium' ? 'Medium' : 'Hard';
  // Rounded like the summary's own clock (formatDuration), so the two never disagree.
  const fmt = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const score = (t: Pick<GhostTrack, 'totalReps' | 'heldMs'>) => (timed ? fmt(t.heldMs) : String(t.totalReps));
  if (outcome.kind === 'first') return `Your first ${level} set to race: next time, its ghost runs beside you.`;
  if (outcome.kind === 'new-best')
    // The personal-best card already says "new best": this says what changes for the race.
    return `You beat your ${level} ghost, ${score(mine)} to ${score(outcome.before)}. Next time, you race this set.`;
  const g = outcome.ghost;
  if (!timed && mine.totalReps === g.totalReps) return `Level with your ghost on ${level}, ${g.totalReps} each. It was a little quicker.`;
  if (timed && g.heldMs - mine.heldMs < 1000) return `Level with your ghost on ${level}: both held ${fmt(g.heldMs)}.`;
  if (timed) return `Your ghost held ${fmt(g.heldMs)} on ${level}. You were ${fmt(Math.max(0, g.heldMs - mine.heldMs))} short.`;
  const short = g.totalReps - mine.totalReps;
  return `Your ghost did ${g.totalReps} on ${level}. You were ${short} short.`;
}

/** "1 minute 12 seconds", "45 seconds": a time the way the voice coach says it. */
export function spokenTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const sec = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;
  if (m === 0) return sec(r);
  const min = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  return r ? `${min} ${sec(r)}` : min;
}

/** What has been said about the race so far this set. */
export interface CueState {
  started: boolean;
  /** "Your ghost is ahead" was said, and the gap hasn't closed since. */
  behindSaid: boolean;
  doneSaid: boolean;
  lastAt: number;
}

export const NEW_CUES: CueState = { started: false, behindSaid: false, doneSaid: false, lastAt: -Infinity };

/** Behind by this much before the voice says so: 2 reps, or 5 seconds of a hold. */
const BEHIND_REPS = 2;
const BEHIND_MS = 5000;
/** Race lines never closer together than this. */
const CUE_GAP_MS = 6000;

/**
 * The race in words, for a phone too far away to read: only at the moments that matter (the start,
 * falling clearly behind, catching up, the ghost stopping). Passing the ghost's final score is said
 * by the "New best" banner, not here. `unit` is "push-ups", "pull-ups", "crunches"; timed exercises
 * are said in time. Returns the line to say (or null) and the new state.
 */
export function raceCue(
  t: GhostTrack,
  now: GhostNow,
  you: { reps: number; heldMs: number },
  st: CueState,
  at: number,
  unit: string,
): { text: string | null; st: CueState } {
  const timed = isTimed(t.exercise);
  if (!st.started) {
    // "1 push-up", "1 crunch".
    const one = unit.endsWith('ches') ? unit.slice(0, -2) : unit.endsWith('s') ? unit.slice(0, -1) : unit;
    const best = timed ? spokenTime(t.heldMs) : `${t.totalReps} ${t.totalReps === 1 ? one : unit}`;
    return { text: `Racing your best: ${best}.`, st: { ...st, started: true, lastAt: at } };
  }
  const r = raceState(t, now, you);
  if (r.state === 'beaten') return { text: null, st };
  if (now.done && !st.doneSaid) {
    const left = timed ? `${spokenTime(t.heldMs - you.heldMs + 1000)} to beat` : `${t.totalReps - you.reps + 1} to beat`;
    const stopped = timed ? `Your ghost held ${spokenTime(t.heldMs)}.` : `Your ghost stopped at ${t.totalReps}.`;
    return { text: `${stopped} ${left}.`, st: { ...st, doneSaid: true, behindSaid: false, lastAt: at } };
  }
  if (now.done || at - st.lastAt < CUE_GAP_MS) return { text: null, st };
  const clearlyBehind = r.state === 'behind' && r.gap >= (timed ? BEHIND_MS : BEHIND_REPS);
  if (clearlyBehind && !st.behindSaid) {
    const gap = timed ? spokenTime(r.gap) : String(r.gap);
    return { text: `Your ghost is ${gap} ahead.`, st: { ...st, behindSaid: true, lastAt: at } };
  }
  if (st.behindSaid && (r.state === 'level' || r.state === 'ahead')) {
    return {
      text: r.state === 'ahead' ? 'You’re ahead of your ghost.' : 'Level with your ghost.',
      st: { ...st, behindSaid: false, lastAt: at },
    };
  }
  return { text: null, st };
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * What the replay says about the race: where you fell behind and what cost the most. Reps compare
 * rep by rep; holds compare good-form time in 10-second stretches. Lines in the order to show.
 */
export function raceInsights(you: GhostTrack, ghost: GhostTrack): string[] {
  const out: string[] = [];
  if (isTimed(you.exercise)) {
    const at = (t: GhostTrack, ms: number) => ghostAt(t, ms).heldMs;
    const end = Math.min(you.activeMs, ghost.activeMs);
    let worst = { from: 0, lost: 0 };
    let behindFrom: number | null = null;
    for (let from = 0; from < end; from += 10_000) {
      const to = Math.min(end, from + 10_000);
      const lost = at(ghost, to) - at(ghost, from) - (at(you, to) - at(you, from));
      if (lost > worst.lost) worst = { from, lost };
      if (behindFrom === null && at(ghost, to) - at(you, to) >= 2000) behindFrom = from;
    }
    if (behindFrom === null) out.push('You kept up with your ghost the whole way.');
    else out.push(`You fell behind your ghost around ${clock(behindFrom)}.`);
    if (worst.lost >= 2000)
      out.push(
        `Most time went between ${clock(worst.from)} and ${clock(Math.min(end, worst.from + 10_000))}: ${secs(worst.lost)} less in good form than the ghost.`,
      );
    return out;
  }
  const n = Math.min(you.reps.length, ghost.reps.length);
  if (n === 0) return out;
  const dur = (r: number[], i: number) => r[i] - (i > 0 ? r[i - 1] : 0);
  // Where you first reached a rep later than the ghost did, and stayed behind on the next.
  let behind: number | null = null;
  for (let i = 0; i < n; i++) {
    if (you.reps[i] > ghost.reps[i] + 250 && (i + 1 >= n || you.reps[i + 1] > ghost.reps[i + 1])) {
      behind = i;
      break;
    }
  }
  out.push(behind === null ? 'You kept pace with your ghost from the first rep.' : `You fell behind at rep ${behind + 1}.`);
  // The rep (after the first, which includes getting going) that cost the most against the ghost's.
  let worst = { i: -1, lost: 0 };
  for (let i = 1; i < n; i++) {
    const lost = dur(you.reps, i) - dur(ghost.reps, i);
    if (lost > worst.lost) worst = { i, lost };
  }
  if (worst.i >= 0 && worst.lost >= 500)
    out.push(`Rep ${worst.i + 1} cost the most: ${secs(dur(you.reps, worst.i))}, the ghost’s ${secs(dur(ghost.reps, worst.i))}.`);
  if (n >= 3) {
    const avg = (r: number[]) => (r[n - 1] - r[0]) / (n - 1);
    const a = avg(you.reps);
    const b = avg(ghost.reps);
    if (Math.abs(a - b) >= 100) out.push(`Your reps took ${secs(a)} on average, the ghost’s ${secs(b)}.`);
  }
  const flagged = (you.clean ?? []).filter((c) => !c).length;
  if (flagged) out.push(`${flagged} of your reps were flagged: they show in amber.`);
  return out;
}
