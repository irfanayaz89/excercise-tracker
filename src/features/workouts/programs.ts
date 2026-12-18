import { isTimed } from '@/engine/exercises';
import type { SessionSummary } from '@/engine/session';
import { countsForSkills } from '@/features/skills/skills';
import type { Exercise } from '@/engine/types';
import { formatDuration } from '@/session/copy';

/**
 * Programs: a goal (50 push-ups in a row, 10 pull-ups, a 2-minute plank) reached in small stages.
 * Each stage is one workout of a few sets with a target each. Every set of a stage at its target
 * and the next stage opens; a set short and the stage comes round again. The last stage is the goal
 * in one set. About three workouts a week, with a rest day between.
 */

export interface Program {
  id: string;
  exercise: Exercise;
  /** The goal, as a title: "50 push-ups". */
  title: string;
  /** Who it's for, in a line. */
  blurb: string;
  /** Rest between sets, in seconds. */
  restSec: number;
  /** Each stage's targets, set by set (reps, or seconds held in good form). */
  stages: number[][];
}

export const PROGRAMS: Program[] = [
  {
    id: 'pushup-50',
    exercise: 'pushup',
    title: '50 push-ups',
    blurb: 'From a few push-ups to 50 in a row, in about six weeks.',
    restSec: 90,
    stages: [
      [3, 3, 3],
      [4, 4, 3],
      [5, 5, 4],
      [6, 5, 5],
      [7, 6, 6],
      [8, 7, 6],
      [10, 8, 8],
      [12, 10, 8],
      [14, 12, 10],
      [16, 14, 12],
      [20, 16, 14],
      [24, 20, 16],
      [28, 24, 20],
      [32, 28, 22],
      [36, 30, 24],
      [40, 32, 26],
      [45, 35, 28],
      [50],
    ],
  },
  {
    id: 'squat-100',
    exercise: 'squat',
    title: '100 squats',
    blurb: 'From a few sets of ten to 100 squats in a row, in about five weeks.',
    restSec: 60,
    stages: [
      [10, 10, 8],
      [12, 12, 10],
      [15, 15, 12],
      [20, 18, 15],
      [25, 20, 18],
      [30, 25, 20],
      [35, 30, 25],
      [40, 35, 30],
      [50, 40, 30],
      [60, 45, 35],
      [70, 50, 40],
      [80, 60, 45],
      [90, 60, 50],
      [100],
    ],
  },
  {
    id: 'pullup-10',
    exercise: 'pullup',
    title: '10 pull-ups',
    blurb: 'From your first pull-up to 10 strict ones in a row.',
    restSec: 120,
    stages: [
      [1, 1, 1],
      [2, 1, 1],
      [2, 2, 1],
      [3, 2, 2],
      [3, 3, 2],
      [4, 3, 3],
      [5, 4, 3],
      [5, 5, 4],
      [6, 5, 4],
      [7, 6, 5],
      [8, 6, 5],
      [8, 7, 6],
      [9, 7, 6],
      [10],
    ],
  },
  {
    id: 'plank-2min',
    exercise: 'plank',
    title: '2-minute plank',
    blurb: 'From short holds to two minutes in good form.',
    restSec: 60,
    stages: [
      [20, 20, 20],
      [30, 25, 25],
      [30, 30, 30],
      [40, 35, 30],
      [45, 40, 35],
      [50, 45, 40],
      [60, 50, 45],
      [70, 60, 50],
      [80, 70, 60],
      [90, 75, 60],
      [100, 90, 75],
      [120],
    ],
  },
];

export const programById = (id: string): Program | undefined => PROGRAMS.find((p) => p.id === id);
export const programsFor = (exercise: Exercise): Program[] => PROGRAMS.filter((p) => p.exercise === exercise);

/** A stage's sets in a line: "6 · 5 · 5", or "0:30 · 0:25" for a hold. */
export function stageText(exercise: Exercise, targets: number[]): string {
  return targets.map((t) => (isTimed(exercise) ? formatDuration(t * 1000) : String(t))).join(' · ');
}

/** What a finished stage means: the next stage, the same again, or the goal reached. */
export type StageResult = { kind: 'passed'; next: number } | { kind: 'repeat'; short: number } | { kind: 'complete' };

/** A set's proof towards a stage (`WorkoutSet.proof`): clean reps or good-form seconds, at a real level. */
export function stageProof(s: SessionSummary): number {
  if (!countsForSkills(s)) return 0;
  if (isTimed(s.exercise ?? 'pushup')) return Math.floor((s.hold?.goodMs ?? 0) / 1000);
  return Math.max(0, Math.min(s.cleanReps, s.counted?.clean ?? Infinity));
}

/**
 * Judge a stage from what each set came to (in order). Every set at its target passes it; a set
 * missing (the workout ended early) or short repeats it. `short` is how many sets fell short.
 */
export function judgeStage(program: Program, stage: number, values: number[]): StageResult {
  const targets = program.stages[stage] ?? [];
  const short = targets.filter((t, i) => (values[i] ?? 0) < t).length;
  if (short > 0 || targets.length === 0) return { kind: 'repeat', short: Math.max(1, short) };
  return stage + 1 >= program.stages.length ? { kind: 'complete' } : { kind: 'passed', next: stage + 1 };
}
