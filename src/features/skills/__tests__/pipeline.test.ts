/// <reference types="jest" />
/**
 * The skill tree end to end, as the app runs it when a set ends: synthetic bodies played through
 * the real engine (the app's own settings for each level), the summary it produces, the skills
 * that summary unlocks, and what the boost does to the screen time the next set earns.
 */
import type { SessionSummary } from '@/engine/session';
import { frames, play, setFor, type Case } from '@/engine/testing/edgeScenarios';
import { freshDay } from '@/screentime/decide';
import { earnFromSet } from '@/screentime/earn';
import { DEFAULT_RULES } from '@/screentime/rules';
import { deviceZone } from '@/screentime/time';
import { skillsMetBy } from '../skills';

const mockDisk = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockDisk.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockDisk.set(k, v),
    removeItemSync: (k: string) => void mockDisk.delete(k),
  },
}));
jest.mock('@/storage/history', () => ({ listSessions: () => [], getSession: () => null }));

const base: Case = {
  exercise: 'pushup',
  view: 'side',
  level: 'medium',
  portrait: false,
  facing: 'left',
  allowKneeling: false,
  realPersonCheck: true,
  plankTestMode: false,
};

/** A set through the real engine, labelled with its level as the app labels it. */
function set(c: Partial<Case>, n: number): SessionSummary {
  const k = { ...base, ...c };
  const { segs } = setFor(k.exercise, n);
  return { ...play(k, frames(k, segs, {}, { seed: 7 })).summary, difficulty: k.level };
}
const ids = (s: SessionSummary) => skillsMetBy(s).map((k) => k.id);

function load(): typeof import('../store') {
  let m!: typeof import('../store');
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh module instance is the point
    m = require('../store');
  });
  return m;
}

beforeEach(() => mockDisk.clear());

describe('real sets from the engine', () => {
  it('12 good push-ups on Medium: first push-up and 10 in a row', () => {
    const s = set({}, 12);
    expect(s.cleanReps).toBe(12);
    expect(s.kneesAllowed).toBeUndefined();
    expect(ids(s)).toEqual(['push-first', 'push-10-row']);
  });

  it('the same push-ups on Hard also count, on Easy never (no form checks, knees allowed)', () => {
    expect(ids(set({ level: 'hard' }, 12))).toEqual(['push-first', 'push-10-row']);
    const easy = set({ level: 'easy' }, 12);
    expect(easy.totalReps).toBe(12);
    expect(easy.kneesAllowed).toBe(true);
    expect(ids(easy)).toEqual([]);
  });

  it('"Allow knees down" on Medium: knee push-ups would pass as clean, so no push-up skills', () => {
    const s = set({ allowKneeling: true }, 12);
    expect(s.kneesAllowed).toBe(true);
    expect(ids(s)).toEqual([]);
  });

  it('a 70 s plank in good form, side-on: the 1-minute plank', () => {
    const s = set({ exercise: 'plank' }, 44);
    expect(s.hold!.longestMs).toBeGreaterThanOrEqual(60_000);
    expect(ids(s)).toEqual(['core-plank-60']);
    // Filmed head-on, the hips can't be seen: no skill.
    expect(ids({ ...s, view: 'front' })).toEqual([]);
  });

  it('30 crunches on Medium', () => {
    expect(ids(set({ exercise: 'crunch' }, 30))).toEqual(['core-crunch-30']);
  });
});

describe('from a set to the screen time the next one earns', () => {
  it('a set unlocks skills once; the next push-up set earns 10% more', () => {
    const st = load();
    const first = set({}, 12);
    expect(st.currentBoost('pushup')).toBe(1);
    expect(st.creditSkills(first, 'set-1', false).map((k) => k.title)).toEqual(['First push-up', '10 in a row']);
    // The same work again unlocks nothing new.
    expect(st.creditSkills(set({}, 12), 'set-2', false)).toEqual([]);
    const boost = st.currentBoost('pushup');
    expect(boost).toBeCloseTo(1.1);

    // 10 clean push-ups are 10 push-up equivalents of work; boosted, 11.
    const ten = { ...first, totalReps: 10, cleanReps: 10, bestCleanStreak: 10 };
    const now = Date.now();
    const plain = earnFromSet(deviceZone, DEFAULT_RULES, freshDay(deviceZone, now), { summary: ten, sessionId: 'a', demo: false }, now);
    const boosted = earnFromSet(
      deviceZone,
      DEFAULT_RULES,
      freshDay(deviceZone, now),
      { summary: ten, sessionId: 'b', demo: false, boost },
      now,
    );
    expect(plain.log.grants[0].pe).toBe(10);
    expect(boosted.log.grants[0].pe).toBeCloseTo(11);
    // Pull-ups aren't boosted by push-up skills.
    expect(st.currentBoost('pullup')).toBe(1);
  });

  it('a demo set, an unsaved set, or an Easy set unlocks nothing', () => {
    const st = load();
    expect(st.creditSkills(set({}, 12), 'demo', true)).toEqual([]);
    expect(st.creditSkills(set({}, 12), null, false)).toEqual([]);
    expect(st.creditSkills(set({ level: 'easy' }, 12), 'easy', false)).toEqual([]);
    expect(st.getSkills().unlocked).toEqual({});
  });
});
