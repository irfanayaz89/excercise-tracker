/// <reference types="jest" />
/**
 * The skill tree: what each skill takes, what never unlocks one (a count fixed by hand, a screen
 * test, a head-on plank), the earning boost and its cap, and the store that keeps them.
 */
import type { HoldSummary } from '@/engine/holdTimer';
import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { earnBoost, MAX_BOOST, nextSkill, PATHS, SKILLS, skillsMetBy, visiblePaths } from '../skills';

const mockDisk = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockDisk.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockDisk.set(k, v),
    removeItemSync: (k: string) => void mockDisk.delete(k),
  },
}));
// History: a few saved sets, newest first (as listSessions returns them).
const mockHistory: { id: string; startedAt: number; summary: SessionSummary }[] = [];
jest.mock('@/storage/history', () => ({
  listSessions: () => [...mockHistory].sort((a, b) => b.startedAt - a.startedAt).map(({ id, startedAt }) => ({ id, startedAt })),
  getSession: (id: string) => {
    const h = mockHistory.find((x) => x.id === id);
    return h ? { row: { id, startedAt: h.startedAt }, summary: h.summary } : null;
  },
}));

const base: SessionSummary = {
  startedAt: 0,
  endedAt: 60_000,
  activeMs: 60_000,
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
const reps = (exercise: Exercise, clean: number, extra: Partial<SessionSummary> = {}): SessionSummary => ({
  ...base,
  exercise,
  totalReps: clean,
  cleanReps: clean,
  bestCleanStreak: clean,
  ...extra,
});
const holdOf = (ms: number): HoldSummary => ({
  variant: 'forearm',
  goodMs: ms,
  totalMs: ms,
  longestMs: ms,
  breaks: 0,
  faultMs: {},
  headDownMs: 0,
  formPct: 1,
});
const plank = (ms: number, extra: Partial<SessionSummary> = {}): SessionSummary => ({
  ...base,
  exercise: 'plank',
  view: 'side',
  hold: holdOf(ms),
  ...extra,
});
const ids = (s: SessionSummary) => skillsMetBy(s).map((k) => k.id);

describe('what each skill takes', () => {
  it('push-ups: first, 10 in a row, 25 and 50 in a set, and 20 in a row on Hard', () => {
    expect(ids(reps('pushup', 1))).toEqual(['push-first']);
    expect(ids(reps('pushup', 12, { bestCleanStreak: 9 }))).toEqual(['push-first']);
    expect(ids(reps('pushup', 25))).toEqual(['push-first', 'push-10-row', 'push-25-set']);
    expect(ids(reps('pushup', 20, { difficulty: 'hard' }))).toContain('push-hard-20');
    expect(ids(reps('pushup', 20, { difficulty: 'medium' }))).not.toContain('push-hard-20');
    expect(ids(reps('pushup', 50))).toContain('push-50-set');
  });

  it('flagged reps are not clean ones', () => {
    expect(ids(reps('pushup', 10, { totalReps: 30, bestCleanStreak: 10 }))).toEqual(['push-first', 'push-10-row']);
  });

  it('pull-ups and core', () => {
    expect(ids(reps('pullup', 10, { difficulty: 'hard' }))).toEqual(['pull-first', 'pull-5-set', 'pull-10-row', 'pull-hard-10']);
    expect(ids(reps('crunch', 30))).toEqual(['core-crunch-30']);
    expect(ids(plank(60_000))).toEqual(['core-plank-60']);
    expect(ids(plank(120_000, { difficulty: 'hard' }))).toEqual(['core-plank-60', 'core-plank-hard-120']);
    const side: SessionSummary = { ...base, exercise: 'sidePlank', holdSides: { left: holdOf(45_000), right: holdOf(50_000) } };
    expect(ids(side)).toEqual(['core-side-45']);
    expect(ids({ ...side, holdSides: { left: holdOf(45_000), right: holdOf(30_000) } })).toEqual([]);
  });

  it('a plank must be unbroken: total good time with breaks in it is not a 1-minute plank', () => {
    expect(ids(plank(70_000, { hold: { ...holdOf(70_000), longestMs: 40_000, breaks: 2 } }))).toEqual([]);
  });

  it('backflips: landings, clean ones, three in a set, and on Hard', () => {
    expect(ids(reps('backflip', 0, { totalReps: 1 }))).toEqual(['flip-first']);
    expect(ids(reps('backflip', 3, { difficulty: 'hard' }))).toEqual(['flip-first', 'flip-clean', 'flip-3-set', 'flip-hard']);
  });
});

describe('what never unlocks a skill', () => {
  it('a count fixed by hand: only what the camera saw counts', () => {
    // The camera saw 8; the user typed 30.
    const fixed = reps('pushup', 30, { counted: { total: 8, clean: 8 } });
    expect(ids(fixed)).toEqual(['push-first']);
  });

  it('Easy (no form checks): no skills, except backflips', () => {
    expect(ids(reps('pushup', 50, { difficulty: 'easy' }))).toEqual([]);
    expect(ids(plank(120_000, { difficulty: 'easy' }))).toEqual([]);
    expect(ids(reps('backflip', 1, { difficulty: 'easy' }))).toEqual(['flip-first', 'flip-clean']);
  });

  it('knees allowed: no push-up or plank skills, but pull-ups and crunches still count', () => {
    expect(ids(reps('pushup', 25, { kneesAllowed: true }))).toEqual([]);
    expect(ids(plank(60_000, { kneesAllowed: true }))).toEqual([]);
    expect(ids(reps('pullup', 1, { kneesAllowed: true }))).toEqual(['pull-first']);
    expect(ids(reps('crunch', 30, { kneesAllowed: true }))).toEqual(['core-crunch-30']);
  });

  it('a backflip screen test (a video on a TV)', () => {
    expect(ids(reps('backflip', 3, { screenTest: true }))).toEqual([]);
  });

  it('a plank filmed head-on (the camera can’t see the hips sag)', () => {
    expect(ids(plank(120_000, { view: 'front' }))).toEqual([]);
  });

  it('every skill id is unique, and each belongs to its path', () => {
    expect(new Set(SKILLS.map((k) => k.id)).size).toBe(SKILLS.length);
    for (const p of PATHS) for (const k of p.skills) expect(k.path).toBe(p.id);
  });

  it('each skill names its own exercise ("Go for it" opens it), and only that exercise unlocks it', () => {
    // A huge set of every exercise: whatever it unlocks must be a skill of that exercise.
    const huge = (e: Exercise): SessionSummary => ({
      ...reps(e, 100, { difficulty: 'hard' }),
      view: 'side',
      hold: holdOf(600_000),
      holdSides: { left: holdOf(600_000), right: holdOf(600_000) },
    });
    for (const p of PATHS) for (const k of p.skills) expect(p.exercises).toContain(k.exercise);
    const all = new Set(PATHS.flatMap((p) => p.exercises));
    for (const e of all) for (const k of skillsMetBy(huge(e))) expect(k.exercise).toBe(e);
    // The core path's crunch and side plank skills don't send you to the plank.
    expect(SKILLS.find((k) => k.id === 'core-crunch-30')?.exercise).toBe('crunch');
    expect(SKILLS.find((k) => k.id === 'core-side-45')?.exercise).toBe('sidePlank');
  });
});

describe('the earning boost', () => {
  it('5% per skill in the exercise’s path, up to 20%', () => {
    expect(earnBoost('pushup', new Set())).toBe(1);
    expect(earnBoost('pushup', new Set(['push-first', 'push-10-row']))).toBeCloseTo(1.1);
    const all = new Set(PATHS.find((p) => p.id === 'push')!.skills.map((k) => k.id));
    expect(earnBoost('pushup', all)).toBeCloseTo(1 + MAX_BOOST);
  });

  it('only the path’s own skills count: pull-up skills don’t boost push-ups', () => {
    expect(earnBoost('pushup', new Set(['pull-first', 'pull-5-set']))).toBe(1);
    // Core skills boost every core exercise.
    expect(earnBoost('crunch', new Set(['core-plank-60']))).toBeCloseTo(1.05);
    expect(earnBoost('sidePlank', new Set(['core-plank-60']))).toBeCloseTo(1.05);
  });

  it('backflip skills are badges only: no extra screen time', () => {
    expect(earnBoost('backflip', new Set(['flip-first', 'flip-clean', 'flip-3-set', 'flip-hard']))).toBe(1);
  });
});

describe('what the tree shows', () => {
  it('the flip path only once backflips are on, or a flip skill is already unlocked', () => {
    const shown = (have: string[], on: boolean) => visiblePaths(new Set(have), on).map((p) => p.id);
    expect(shown([], false)).toEqual(['push', 'pull', 'legs', 'core']);
    expect(shown([], true)).toEqual(['push', 'pull', 'legs', 'core', 'flip']);
    expect(shown(['flip-first'], false)).toContain('flip');
  });

  it('the next skill is the first one not yet unlocked, in any order they were got', () => {
    const push = PATHS.find((p) => p.id === 'push')!;
    expect(nextSkill(push, new Set())?.id).toBe('push-first');
    expect(nextSkill(push, new Set(['push-first', 'push-25-set']))?.id).toBe('push-10-row');
    expect(nextSkill(push, new Set(push.skills.map((k) => k.id)))).toBeNull();
  });
});

describe('the skill store', () => {
  beforeEach(() => {
    mockDisk.clear();
    mockHistory.length = 0;
  });

  /** A fresh copy of the store module, as on a new launch. */
  function load(): typeof import('../store') {
    let m!: typeof import('../store');
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh module instance is the point
      m = require('../store');
    });
    return m;
  }

  it('on first launch, unlocks what saved sets already show, dated by the first set that did', () => {
    mockHistory.push(
      { id: 'b', startedAt: 2_000, summary: reps('pushup', 25) },
      { id: 'a', startedAt: 1_000, summary: reps('pushup', 1) },
      { id: 'tv', startedAt: 3_000, summary: reps('backflip', 3, { screenTest: true }) },
      // Saved before screen tests were marked: may have been a video, so never a badge.
      { id: 'old-flip', startedAt: 3_500, summary: reps('backflip', 3) },
    );
    const st = load();
    const u = st.getSkills().unlocked;
    expect(Object.keys(u).sort()).toEqual(['push-10-row', 'push-25-set', 'push-first']);
    expect(u['push-first']).toEqual({ at: 1_000, sessionId: 'a' });
    expect(u['push-25-set']).toEqual({ at: 2_000, sessionId: 'b' });
    // Only once: a set saved later is credited by creditSkills, not looked through again.
    mockHistory.push({ id: 'c', startedAt: 4_000, summary: reps('pullup', 1) });
    expect(load().getSkills().unlocked['pull-first']).toBeUndefined();
  });

  it('a set unlocks each skill once; a demo or an unsaved set unlocks nothing', () => {
    const st = load();
    expect(st.creditSkills(reps('pushup', 10), 's1', false, 5_000).map((k) => k.id)).toEqual(['push-first', 'push-10-row']);
    expect(st.creditSkills(reps('pushup', 12), 's2', false, 6_000)).toEqual([]);
    expect(st.creditSkills(reps('pushup', 25), 'demo', true)).toEqual([]);
    expect(st.creditSkills(reps('pushup', 25), null, false)).toEqual([]);
    expect(st.getSkills().unlocked['push-first']).toEqual({ at: 5_000, sessionId: 's1' });
    // Kept across a restart.
    expect(Object.keys(load().getSkills().unlocked).sort()).toEqual(['push-10-row', 'push-first']);
  });

  it('the boost counts skills from before the set, and shows in the rate', () => {
    const st = load();
    expect(st.currentBoost('pushup')).toBe(1);
    st.creditSkills(reps('pushup', 10), 's1', false);
    expect(st.currentBoost('pushup')).toBeCloseTo(1.1);
    expect(st.boostedRate({ perCleanRep: 1, perFlaggedRep: 0.5 }, 'pushup').perCleanRep).toBeCloseTo(1.1);
    expect(st.boostedRate({ per10s: 2 }, 'plank').per10s).toBe(2);
  });

  it('unknown or broken stored entries are dropped', () => {
    const st = load();
    expect(
      st.normalizeSkills({
        unlocked: { 'push-first': { at: 1, sessionId: 'x' }, 'old-skill': { at: 1 }, 'pull-first': { at: 'soon' } },
        backfilled: true,
      }),
    ).toEqual({ unlocked: { 'push-first': { at: 1, sessionId: 'x' } }, backfilled: true });
  });

  it('deleting all data clears skills, and history isn’t looked through again', () => {
    mockHistory.push({ id: 'a', startedAt: 1_000, summary: reps('pushup', 1) });
    const st = load();
    expect(st.getSkills().unlocked['push-first']).toBeDefined();
    st.resetSkills();
    expect(st.getSkills().unlocked).toEqual({});
  });
});
