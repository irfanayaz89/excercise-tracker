/// <reference types="jest" />
/**
 * Workouts (a few sets with rests between) and programs (a goal in stages): which set is next and
 * at what target, when a workout is over, and when a program stage passes, repeats or ends it.
 */
import type { SessionSummary } from '@/engine/session';
import { judgeStage, programById, PROGRAMS, stageProof, stageText } from '../programs';
import { getPrograms, leaveProgram, normalizePrograms, settleStage, startProgram } from '../programStore';
import {
  activeWorkout,
  beginWorkout,
  clearWorkout,
  fixWorkoutSet,
  isFinished,
  nextTarget,
  recordWorkoutSet,
  WORKOUT_STALE_MS,
  workoutFor,
  workoutTotals,
} from '../workout';

const mockStore = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockStore.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockStore.set(k, v),
  },
}));


const pushups = programById('pushup-50')!;

describe('programs', () => {
  it('every stage climbs towards the goal, which is the last stage in one set', () => {
    for (const p of PROGRAMS) {
      const last = p.stages[p.stages.length - 1];
      expect(last).toHaveLength(1);
      for (let i = 1; i < p.stages.length; i++) expect(Math.max(...p.stages[i])).toBeGreaterThanOrEqual(Math.max(...p.stages[i - 1]));
    }
    expect(pushups.stages[pushups.stages.length - 1]).toEqual([50]);
  });

  it('hold stages are whole 5 s steps, as targets must be', () => {
    for (const p of PROGRAMS.filter((x) => x.exercise === 'plank')) for (const s of p.stages) for (const t of s) expect(t % 5).toBe(0);
  });

  it('a stage passes with every set at its target, repeats with any short, ends at the goal', () => {
    expect(judgeStage(pushups, 3, [6, 5, 5])).toEqual({ kind: 'passed', next: 4 });
    expect(judgeStage(pushups, 3, [7, 5, 4])).toEqual({ kind: 'repeat', short: 1 });
    expect(judgeStage(pushups, 3, [6])).toEqual({ kind: 'repeat', short: 2 });
    expect(judgeStage(pushups, pushups.stages.length - 1, [52])).toEqual({ kind: 'complete' });
  });

  it('a stage in a line', () => {
    expect(stageText('pushup', [6, 5, 5])).toBe('6 · 5 · 5');
    expect(stageText('plank', [30, 25])).toBe('0:30 · 0:25');
  });
});

describe('a workout', () => {
  beforeEach(() => clearWorkout());

  it('runs set by set at each target, then is finished', () => {
    const w = beginWorkout({ exercise: 'pushup', targets: [10, 8, 8], restSec: 90 }, 0);
    expect(workoutFor('pushup', 1)).toBe(w);
    expect(workoutFor('plank', 1)).toBeNull();
    expect(nextTarget(w)).toBe(10);
    recordWorkoutSet(w, { savedId: 'a', value: 11 }, 10);
    expect(nextTarget(w)).toBe(8);
    recordWorkoutSet(w, { savedId: 'b', value: 7 }, 20);
    recordWorkoutSet(w, { savedId: 'c', value: 8 }, 30);
    expect(isFinished(w)).toBe(true);
    expect(nextTarget(w)).toBeNull();
    // Finished: no next set belongs to it, but it stays for its summary.
    expect(workoutFor('pushup', 31)).toBeNull();
    expect(activeWorkout(31)).toBe(w);
    expect(workoutTotals(w)).toEqual({ total: 26, hit: 2 });
  });

  it('goes quiet after an hour with no set', () => {
    beginWorkout({ exercise: 'pushup', targets: [10, 10], restSec: 60 }, 0);
    expect(activeWorkout(WORKOUT_STALE_MS + 1)).toBeNull();
  });
});

describe('program progress', () => {
  beforeEach(() => {
    mockStore.clear();
    leaveProgram('pushup-50');
    clearWorkout();
  });

  const stageWorkout = (stage: number, values: number[]) => {
    const w = beginWorkout({ exercise: 'pushup', targets: pushups.stages[stage], restSec: 90, program: { id: 'pushup-50', stage } }, 0);
    values.forEach((v, i) => recordWorkoutSet(w, { savedId: String(i), value: v }, i + 1));
    return w;
  };

  it('a passed stage opens the next; a short one stays put; the result is kept once', () => {
    startProgram('pushup-50', 0);
    const w = stageWorkout(0, [3, 4, 3]);
    expect(settleStage(w, 100)).toEqual({ kind: 'passed', next: 1 });
    expect(getPrograms()['pushup-50']).toMatchObject({ stage: 1, lastAt: 100, completedAt: null });
    // Judged once: asking again changes nothing.
    expect(settleStage(w, 200)).toEqual({ kind: 'passed', next: 1 });
    expect(getPrograms()['pushup-50'].stage).toBe(1);

    expect(settleStage(stageWorkout(1, [4, 2, 3]), 300)).toMatchObject({ kind: 'repeat' });
    expect(getPrograms()['pushup-50']).toMatchObject({ stage: 1, lastAt: 300 });
  });

  it('a count fixed by hand shows in the workout, but a stage goes by what the camera saw', () => {
    startProgram('pushup-50', 0);
    const w = stageWorkout(0, [3, 2, 3]);
    expect(settleStage(w, 100)).toMatchObject({ kind: 'repeat', short: 1 });
    // Only this workout's sets: another set's id changes nothing.
    expect(fixWorkoutSet(w, 'elsewhere', 9)).toBe(false);
    expect(fixWorkoutSet(w, '1', 4)).toBe(true);
    expect(w.sets.map((x) => x.value)).toEqual([3, 4, 3]);
    expect(workoutTotals(w).total).toBe(10);
    expect(w.result).toMatchObject({ kind: 'repeat' });
    expect(getPrograms()['pushup-50'].stage).toBe(0);
  });

  it('a stage is judged on proof: flagged, Easy or knee reps reach the number but not the stage', () => {
    startProgram('pushup-50', 0);
    const w = stageWorkout(0, [3, 3, 3]);
    w.sets = w.sets.map((x, i) => ({ ...x, proof: i === 1 ? 2 : 3 }));
    expect(settleStage(w, 100)).toMatchObject({ kind: 'repeat', short: 1 });
    expect(getPrograms()['pushup-50'].stage).toBe(0);
  });

  it('stage proof: clean camera reps at a real level, good-form seconds for holds', () => {
    const base = { exercise: 'pushup', totalReps: 10, cleanReps: 8, difficulty: 'medium' } as unknown as SessionSummary;
    expect(stageProof(base)).toBe(8);
    expect(stageProof({ ...base, difficulty: 'easy' })).toBe(0);
    expect(stageProof({ ...base, kneesAllowed: true })).toBe(0);
    expect(stageProof({ ...base, screenTest: true })).toBe(0);
    // Fixed by hand to 12 clean: the camera's 6 stand.
    expect(stageProof({ ...base, cleanReps: 12, counted: { total: 8, clean: 6 } })).toBe(6);
    expect(stageProof({ ...base, exercise: 'plank', hold: { goodMs: 45_500 } } as unknown as SessionSummary)).toBe(45);
  });

  it('an old stage done again does not move the program; the last stage completes it', () => {
    startProgram('pushup-50', 0);
    settleStage(stageWorkout(0, [3, 3, 3]), 1);
    settleStage(stageWorkout(0, [3, 3, 3]), 2);
    expect(getPrograms()['pushup-50'].stage).toBe(1);

    // Every stage at its targets, in order, reaches the goal.
    for (let stage = 1; stage < pushups.stages.length; stage++) settleStage(stageWorkout(stage, pushups.stages[stage]), 10 + stage);
    expect(getPrograms()['pushup-50']).toMatchObject({ stage: pushups.stages.length - 1, completedAt: 10 + pushups.stages.length - 1 });
    // And it's what was saved.
    expect(normalizePrograms(JSON.parse(mockStore.get('programs.v1')!))['pushup-50'].completedAt).not.toBeNull();
  });

  it('stored progress is checked: unknown programs, bad stages and times are dropped or kept in range', () => {
    expect(
      normalizePrograms({
        'pushup-50': { stage: 99, startedAt: 5, lastAt: 'x', completedAt: null },
        'pullup-10': { stage: 1.5, startedAt: 5 },
        nope: { stage: 0, startedAt: 0 },
        'plank-2min': { stage: 2 },
      }),
    ).toEqual({ 'pushup-50': { stage: pushups.stages.length - 1, startedAt: 5, lastAt: null, completedAt: null } });
  });
});
