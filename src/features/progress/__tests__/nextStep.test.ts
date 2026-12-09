/// <reference types="jest" />
/**
 * The next step after a set: a little more after a target reached or an open set, the same again
 * after a miss, fewer cleaner reps when most were flagged, and the next level after three clean,
 * big enough sets in a row. Nothing honest to say: nothing at all.
 */
import type { SessionSummary } from '@/engine/session';
import { factsOf, nextStep, stepUp, type SetFacts } from '../nextStep';

const set = (o: Partial<SetFacts> = {}): SetFacts => ({
  exercise: 'pushup',
  level: 'medium',
  value: 20,
  quality: 1,
  target: 20,
  fixed: false,
  knees: false,
  ...o,
});

describe('a number to aim for', () => {
  it('target reached cleanly: about 10% more, with a tap to set it', () => {
    const n = nextStep(set({ quality: 0.8 }), []);
    expect(n).toMatchObject({ kind: 'target', target: 22, title: 'Next set: 22 push-ups' });
    expect(n?.kind === 'target' && n.action).toEqual({ label: 'Set target to 22', target: 22 });
  });

  it('an open set: a little more than today, never less than one more', () => {
    expect(nextStep(set({ target: 0, value: 7 }), [])).toMatchObject({ kind: 'target', target: 8 });
    expect(nextStep(set({ target: 0, value: 40 }), [])).toMatchObject({ target: 44 });
  });

  it('pull-ups go up one at a time', () => {
    expect(nextStep(set({ exercise: 'pullup', target: 5, value: 5 }), [])).toMatchObject({ target: 6, title: 'Next set: 6 pull-ups' });
  });

  it('a target missed: the same again, nothing to change', () => {
    const n = nextStep(set({ value: 16 }), []);
    expect(n).toMatchObject({ kind: 'target', target: 20, title: 'Next set: 20 push-ups again', action: null });
    expect(n?.detail).toContain('16 of 20');
  });

  it('mostly flagged reps: fewer, cleaner ones', () => {
    const n = nextStep(set({ value: 20, quality: 0.5, target: 0 }), []);
    expect(n).toMatchObject({ kind: 'target', target: 10, title: 'Next set: 10 clean push-ups' });
  });

  it('planks in 5 s steps under a minute, 10 s above, shown as a time', () => {
    expect(stepUp('plank', 30)).toBe(35);
    expect(stepUp('plank', 58)).toBe(65);
    expect(stepUp('plank', 90)).toBe(100);
    expect(nextStep(set({ exercise: 'plank', value: 45, target: 45 }), [])).toMatchObject({ target: 50, title: 'Next set: 0:50' });
  });

  it('never past the limit', () => {
    expect(stepUp('pushup', 200)).toBe(200);
    expect(nextStep(set({ value: 200, target: 200 }), [])).toBeNull();
  });
});

describe('the next level', () => {
  const clean = set({ value: 15, target: 0 });
  it('after three clean, big enough sets in a row at a level', () => {
    const n = nextStep(clean, [clean, clean]);
    expect(n).toMatchObject({ kind: 'level', to: 'hard', title: 'Ready for Hard' });
    expect(n?.kind === 'level' && n.action).toEqual({ label: 'Switch to Hard', difficulty: 'hard' });
  });

  it('not from two, from small sets, from a flagged one, or from sets at another level', () => {
    expect(nextStep(clean, [clean])?.kind).toBe('target');
    expect(nextStep(set({ value: 6, target: 0 }), [set({ value: 6 }), set({ value: 6 })])?.kind).toBe('target');
    expect(nextStep(clean, [clean, set({ quality: 0.7 })])?.kind).toBe('target');
    expect(nextStep(clean, [clean, set({ level: 'easy' }), clean])?.kind).toBe('level');
    expect(nextStep(clean, [set({ level: 'easy' }), set({ level: 'easy' })])?.kind).toBe('target');
  });

  it('never past Hard, and not with knees down', () => {
    const hard = set({ level: 'hard', value: 30, target: 0 });
    expect(nextStep(hard, [hard, hard])?.kind).toBe('target');
    const knees = set({ knees: true, value: 30, target: 0 });
    expect(nextStep(knees, [knees, knees])?.kind).toBe('target');
  });
});

describe('nothing honest to suggest', () => {
  it('no work, a count fixed by hand, or a backflip', () => {
    expect(nextStep(set({ value: 0 }), [])).toBeNull();
    expect(nextStep(set({ fixed: true }), [])).toBeNull();
    expect(nextStep(set({ exercise: 'backflip', value: 3, target: 3 }), [])).toBeNull();
  });
});

describe('facts from a saved set', () => {
  const base: SessionSummary = {
    startedAt: 0,
    endedAt: 1,
    activeMs: 1,
    endReason: 'user',
    reps: [],
    misses: [],
    totalReps: 0,
    cleanReps: 0,
    faultCounts: {},
    missCounts: {},
    avgRepMs: null,
    avgScore: null,
    bestCleanStreak: 0,
    pauses: 0,
  };
  it('reps and clean share; hold seconds and form share; target and a fix by hand', () => {
    expect(factsOf({ ...base, totalReps: 10, cleanReps: 8, difficulty: 'hard', target: 10 })).toMatchObject({
      exercise: 'pushup',
      level: 'hard',
      value: 10,
      quality: 0.8,
      target: 10,
      fixed: false,
    });
    const hold = { variant: 'high' as const, goodMs: 45_900, totalMs: 51_000, longestMs: 45_900, breaks: 1, faultMs: {}, headDownMs: 0, formPct: 0.9 };
    expect(factsOf({ ...base, exercise: 'plank', hold })).toMatchObject({ value: 45, quality: 0.9, target: 0, level: null });
    expect(factsOf({ ...base, totalReps: 5, cleanReps: 5, counted: { total: 4, clean: 4 } }).fixed).toBe(true);
  });
});
