import { DIFFICULTIES, type Difficulty } from '@/engine/difficulty';
import { EXERCISES, isTimed } from '@/engine/exercises';
import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { formatDuration } from '@/session/copy';

/**
 * What to do next set, from this set and the last few of the same exercise at the same level: a
 * number to aim for, or the next level once the sets there are steadily clean. One suggestion, in
 * plain words, with the one tap that sets it up. Never for backflips: the app doesn't push anyone
 * towards more flips.
 */

/** What a set amounts to, for progress: reps, or seconds held in good form. */
export interface SetFacts {
  exercise: Exercise;
  level: Difficulty | null;
  /** Reps, or whole seconds in good form for a timed hold. */
  value: number;
  /** Share of the set done cleanly (clean reps / reps, or good time / time held), 0..1. */
  quality: number;
  /** The set's target (reps or seconds); 0 when it was open. */
  target: number;
  /** The count was fixed by hand: what the camera saw no longer says how it went. */
  fixed: boolean;
  /** Knee push-ups or knee planks were allowed. */
  knees: boolean;
}

export type NextStep =
  | { kind: 'level'; to: Difficulty; title: string; detail: string; action: { label: string; difficulty: Difficulty } }
  | { kind: 'target'; target: number; title: string; detail: string; action: { label: string; target: number } | null };

const levelOf = (s: SessionSummary): Difficulty | null =>
  s.difficulty === 'easy' || s.difficulty === 'medium' || s.difficulty === 'hard' ? s.difficulty : null;

export function factsOf(s: SessionSummary): SetFacts {
  const exercise = s.exercise ?? 'pushup';
  const timed = isTimed(exercise);
  const value = timed ? Math.floor((s.hold?.goodMs ?? 0) / 1000) : s.totalReps;
  const quality = timed ? (s.hold?.formPct ?? 0) : s.totalReps > 0 ? s.cleanReps / s.totalReps : 0;
  return {
    exercise,
    level: levelOf(s),
    value,
    quality,
    target: Math.max(0, Math.round(s.target ?? 0)),
    fixed: s.counted !== undefined,
    knees: s.kneesAllowed === true,
  };
}

/** Sets in a row at a level, clean enough and big enough, before the next level is suggested. */
export const LEVEL_UP_SETS = 3;
/** Clean share a set needs to count towards moving up (or a number going up). */
export const CLEAN_ENOUGH = 0.9;
/** Below this share of clean reps, the next step is fewer, cleaner reps. */
export const FORM_FIRST = 0.6;

/** The smallest set that says a level is comfortable (reps, or seconds held). */
const LEVEL_UP_MIN: Record<Exercise, number> = { squat: 15, pushup: 10, pullup: 5, crunch: 15, plank: 45, sidePlank: 30, backflip: Infinity };

/** The largest target the app sets (reps, or seconds). */
export const MAX_TARGET = { reps: 200, seconds: 600 };

/** The next number up from `base`: about 10% more (one more pull-up), holds in 5 or 10 s steps. */
export function stepUp(exercise: Exercise, base: number): number {
  if (isTimed(exercise)) {
    const next = base + (base < 60 ? 5 : 10);
    return Math.min(MAX_TARGET.seconds, Math.ceil(next / 5) * 5);
  }
  const inc = exercise === 'pullup' ? 1 : Math.max(1, Math.round(base * 0.1));
  return Math.min(MAX_TARGET.reps, base + inc);
}

const LEVEL_NAME: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** What the next level adds, in a line. */
function levelGain(exercise: Exercise, to: Difficulty): string {
  if (isTimed(exercise)) return to === 'hard' ? 'Hard keeps your body in a straighter line.' : 'Medium starts checking your hips.';
  if (exercise === 'crunch') return to === 'hard' ? 'Hard asks for a higher lift.' : 'Medium starts checking your feet and pace.';
  if (exercise === 'pullup') return to === 'hard' ? 'Hard is strict: no kipping, a full hang every rep.' : 'Medium checks the full range more closely.';
  return to === 'hard' ? 'Hard asks for deeper reps and checks your head too.' : 'Medium starts checking your hips and depth.';
}

const amount = (exercise: Exercise, n: number) => (isTimed(exercise) ? formatDuration(n * 1000) : `${n} ${EXERCISES[exercise].unit}`);

/**
 * The next step after `set`, given the earlier sets of the same exercise (newest first). Null when
 * there's nothing honest to suggest: no work, a count fixed by hand, or a backflip.
 */
export function nextStep(set: SetFacts, earlier: SetFacts[]): NextStep | null {
  const { exercise } = set;
  if (exercise === 'backflip' || set.value <= 0 || set.fixed) return null;
  const timed = isTimed(exercise);
  const unitWord = timed ? 'plank' : EXERCISES[exercise].unit;

  // Steadily clean, big enough sets at this level: time for the next one.
  if (set.level && set.level !== 'hard' && !set.knees) {
    const run = [set, ...earlier.filter((e) => e.exercise === exercise && e.level === set.level && !e.fixed)].slice(0, LEVEL_UP_SETS);
    const solid = (f: SetFacts) => f.quality >= CLEAN_ENOUGH && f.value >= LEVEL_UP_MIN[exercise] && !f.knees;
    if (run.length === LEVEL_UP_SETS && run.every(solid)) {
      const to = DIFFICULTIES[DIFFICULTIES.indexOf(set.level) + 1];
      return {
        kind: 'level',
        to,
        title: `Ready for ${LEVEL_NAME[to]}`,
        detail: `Your last ${LEVEL_UP_SETS} ${unitWord} sets on ${LEVEL_NAME[set.level]} were clean. ${levelGain(exercise, to)}`,
        action: { label: `Switch to ${LEVEL_NAME[to]}`, difficulty: to },
      };
    }
  }

  // Many flagged reps: fewer, cleaner ones first.
  if (!timed && set.value >= 5 && set.quality < FORM_FIRST) {
    const clean = Math.max(3, Math.round(set.value * set.quality));
    return {
      kind: 'target',
      target: clean,
      title: `Next set: ${clean} clean ${unitWord}`,
      detail: 'Fewer reps, each one clean, build strength faster than more flagged ones.',
      action: clean === set.target ? null : { label: `Set target to ${clean}`, target: clean },
    };
  }

  // A target missed: the same again.
  if (set.target > 0 && set.value < set.target) {
    return {
      kind: 'target',
      target: set.target,
      title: `Next set: ${amount(exercise, set.target)} again`,
      detail: `You got ${timed ? formatDuration(set.value * 1000) : set.value} of ${timed ? formatDuration(set.target * 1000) : set.target}. The last ones are where you get stronger.`,
      action: null,
    };
  }

  // A target reached, or an open set: a little more.
  const base = Math.max(set.value, set.target);
  const next = stepUp(exercise, base);
  if (next <= base) return null;
  const reached = set.target > 0;
  return {
    kind: 'target',
    target: next,
    title: `Next set: ${amount(exercise, next)}`,
    detail: reached
      ? set.quality >= CLEAN_ENOUGH
        ? `You hit ${timed ? formatDuration(set.target * 1000) : set.target} with clean form. A little more is the next step.`
        : `You hit your target. Keep the form as you add a little more.`
      : `A little more than today's ${timed ? formatDuration(set.value * 1000) : set.value}.`,
    action: { label: timed ? `Set target to ${formatDuration(next * 1000)}` : `Set target to ${next}`, target: next },
  };
}
