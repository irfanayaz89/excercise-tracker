import type { Exercise } from '@/engine/types';
import type { StageResult } from './programs';

/**
 * A workout: a few sets of one exercise with a rest between, each with its own target. Started from
 * the exercise screen (sets > 1) or a program stage; lives in memory until its last set, until it's
 * ended, or until it's gone quiet for a while. A single set is not a workout.
 */

export interface WorkoutPlan {
  exercise: Exercise;
  /** Each set's target (reps, or seconds in good form); 0 is an open set. */
  targets: number[];
  /** Rest between sets, in seconds. */
  restSec: number;
  /** The program stage this workout is, if any. */
  program?: { id: string; stage: number };
}

export interface WorkoutSet {
  savedId: string | null;
  /** Reps, or whole seconds held in good form. */
  value: number;
  /**
   * What counts towards a program stage, the same proof skills ask for: clean reps the camera saw,
   * or good-form seconds, and none on Easy, with knees, or from a screen test. Fixing the count by
   * hand changes `value`, never this. Missing on sets from before it was kept: `value` stands in.
   */
  proof?: number;
}

export interface Workout {
  id: string;
  plan: WorkoutPlan;
  sets: WorkoutSet[];
  startedAt: number;
  /** When the last set ended (or the workout began). */
  lastAt: number;
  /** A program stage, judged once its last set is in. */
  result?: StageResult;
}

/** A workout with no set for this long is over: the next set starts fresh. */
export const WORKOUT_STALE_MS = 60 * 60 * 1000;

let active: Workout | null = null;

export function beginWorkout(plan: WorkoutPlan, now = Date.now()): Workout {
  active = {
    id: `w${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    plan: { ...plan, targets: plan.targets.slice(0, 20) },
    sets: [],
    startedAt: now,
    lastAt: now,
  };
  return active;
}

export function clearWorkout(): void {
  active = null;
}

/** The workout under way, if one is (and hasn't gone quiet). Finished ones stay until cleared, for the summary. */
export function activeWorkout(now = Date.now()): Workout | null {
  if (active && now - active.lastAt > WORKOUT_STALE_MS) active = null;
  return active;
}

export const isFinished = (w: Workout): boolean => w.sets.length >= w.plan.targets.length;

/** The target of the next set, or null once every set is done. */
export const nextTarget = (w: Workout): number | null => (isFinished(w) ? null : w.plan.targets[w.sets.length]);

/** The workout the next set of `exercise` belongs to, if one is under way with sets to go. */
export function workoutFor(exercise: Exercise, now = Date.now()): Workout | null {
  const w = activeWorkout(now);
  return w && w.plan.exercise === exercise && !isFinished(w) ? w : null;
}

/** A finished set, added to its workout. */
export function recordWorkoutSet(w: Workout, set: WorkoutSet, now = Date.now()): Workout {
  w.sets = [...w.sets, set];
  w.lastAt = now;
  return w;
}

/**
 * A set's count fixed by hand after the camera: the workout keeps the corrected number. True when
 * the set was one of this workout's.
 */
export function fixWorkoutSet(w: Workout, savedId: string, value: number): boolean {
  const i = w.sets.findIndex((s) => s.savedId === savedId);
  if (i < 0) return false;
  w.sets = w.sets.map((s, j) => (j === i ? { ...s, value } : s));
  return true;
}

/** Totals for the recap: all reps (or seconds) and how many sets reached their target. */
export function workoutTotals(w: Workout): { total: number; hit: number } {
  return {
    total: w.sets.reduce((n, s) => n + s.value, 0),
    hit: w.sets.filter((s, i) => s.value >= (w.plan.targets[i] ?? 0)).length,
  };
}
