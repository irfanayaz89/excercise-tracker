/// <reference types="jest" />
/**
 * Challenge cards: sized from the usual price and never bigger, judged only from what the camera
 * recorded, dealt the same way every time for the same hour, and the weekly bingo.
 */
import type { SessionSummary } from '@/engine/session';
import type { RepRecord } from '@/engine/repCounter';
import { deviceZone } from '@/screentime/time';
import { cardSize, cardName, CARDS, CARD_IDS, judge, SLOW_DOWN_MS, BEAT_MS } from '../cards';
import * as store from '../store';
import { bingoBoard, bingoMarks, canSwapHand, drawable, drawHand, isNight, linesDone, STARTERS, unlockedBy, weekKey } from '../draw';

const mem = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mem.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mem.set(k, v),
  },
}));

const base: SessionSummary = {
  exercise: 'pushup',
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

/** A rep starting at `start` ms that takes `down` ms to the bottom and `up` ms back. */
function rep(i: number, start: number, down: number, up = 800, extra: Partial<RepRecord> = {}): RepRecord {
  return {
    index: i,
    startT: start,
    bottomT: start + down,
    endT: start + down + up,
    durationMs: down + up,
    minElbowDeg: 85,
    maxElbowDeg: 170,
    minBodyLineDeg: 175,
    maxSag: 0,
    maxPike: 0,
    faults: [],
    score: 100,
    clean: true,
    ...extra,
  };
}
const set = (reps: RepRecord[], over: Partial<SessionSummary> = {}): SessionSummary => ({
  ...base,
  reps,
  totalReps: reps.length,
  cleanReps: reps.filter((r) => r.clean).length,
  ...over,
});

describe('card size', () => {
  it('asks for less than the usual price, rounded up, with a floor', () => {
    expect(cardSize('slow', 10)).toBe(5);
    expect(cardSize('perfect', 10)).toBe(8);
    expect(cardSize('deep', 10)).toBe(6);
    expect(cardSize('clock', 10)).toBe(7);
    expect(cardSize('beat', 10)).toBe(8);
    expect(cardSize('slow', 40)).toBe(20);
    expect(cardSize('plank', 60)).toBe(48);
  });

  it('never asks for more than the usual price, even under its floor', () => {
    for (const id of CARD_IDS) {
      for (const usual of [1, 2, 3, 5, 10, 17, 80]) expect(cardSize(id, usual)).toBeLessThanOrEqual(usual);
    }
    expect(cardSize('slow', 2)).toBe(2);
    expect(cardSize('plank', 10)).toBe(10);
  });

  it('names say the size', () => {
    expect(cardName('slow', 5)).toBe('Slow 5');
    expect(cardName('plank', 40)).toBe('Plank 40');
  });
});

describe('judging a set against its card', () => {
  it('Slow: every rep needs 3 s on the way down', () => {
    const slow = Array.from({ length: 5 }, (_, i) => rep(i + 1, i * 5000, SLOW_DOWN_MS + 200));
    expect(judge('slow', 5, set(slow))).toMatchObject({ won: true, got: 5 });
    const two = [...slow.slice(0, 3), rep(4, 20_000, 2200), rep(5, 25_000, 1900)];
    const v = judge('slow', 5, set(two));
    expect(v).toMatchObject({ won: false, got: 3 });
    expect(v.why).toContain('rep 4 took 2.2 s');
  });

  it('Perfect: the first n reps all clean', () => {
    const clean = Array.from({ length: 8 }, (_, i) => rep(i + 1, i * 2000, 900));
    expect(judge('perfect', 8, set(clean)).won).toBe(true);
    const one = clean.map((r, i) => (i === 2 ? { ...r, clean: false, faults: ['hips-sagging' as const] } : r));
    expect(judge('perfect', 8, set(one))).toMatchObject({ won: false, got: 7 });
  });

  it('Deep: elbows past a right angle', () => {
    const reps = [rep(1, 0, 900), rep(2, 2000, 900, 800, { minElbowDeg: 100 }), rep(3, 4000, 900), rep(4, 6000, 900)];
    expect(judge('deep', 3, set(reps)).won).toBe(true);
    expect(judge('deep', 4, set(reps))).toMatchObject({ won: false, got: 3 });
  });

  it('Beat the clock: n reps within n × 2.5 s', () => {
    const quick = Array.from({ length: 7 }, (_, i) => rep(i + 1, i * 2000, 900));
    expect(judge('clock', 7, set(quick)).won).toBe(true);
    const slowish = Array.from({ length: 7 }, (_, i) => rep(i + 1, i * 3000, 900));
    expect(judge('clock', 7, set(slowish)).won).toBe(false);
  });

  it('On the beat: one bottom per beat, give or take', () => {
    const onBeat = Array.from({ length: 8 }, (_, i) => rep(i + 1, i * BEAT_MS + (i % 2) * 200, 900));
    expect(judge('beat', 8, set(onBeat)).won).toBe(true);
    const rushed = onBeat.map((r, i) => (i === 5 ? rep(6, 5 * BEAT_MS - 1500, 900) : r));
    expect(judge('beat', 8, set(rushed)).won).toBe(false);
  });

  it('Plank cards count straight-line seconds only', () => {
    const plank = {
      ...base,
      exercise: 'plank' as const,
      hold: {
        variant: 'forearm' as const,
        goodMs: 41_000,
        totalMs: 50_000,
        longestMs: 41_000,
        breaks: 1,
        faultMs: {},
        headDownMs: 0,
        formPct: 0.8,
      },
    };
    expect(judge('plank', 40, plank).won).toBe(true);
    expect(judge('plank', 45, plank)).toMatchObject({ won: false, got: 41 });
  });

  it('a different exercise, a screen test or the basic card never wins', () => {
    const reps = Array.from({ length: 5 }, (_, i) => rep(i + 1, i * 5000, 3500));
    expect(judge('slow', 5, set(reps, { exercise: 'squat' })).won).toBe(false);
    expect(judge('slow', 5, set(reps, { screenTest: true })).won).toBe(false);
    expect(judge('basic', 1, set(reps)).won).toBe(false);
  });
});

describe('dealing a hand', () => {
  const input = {
    day: '2026-12-09',
    step: 0,
    swaps: 0,
    owned: STARTERS,
    minOfDay: 12 * 60,
    offered: ['pushup', 'plank', 'squat'] as const,
  };

  it('the basic card and two others, the same every time for the same hour', () => {
    const hand = drawHand({ ...input, offered: [...input.offered] });
    expect(hand[0]).toBe('basic');
    expect(hand).toHaveLength(3);
    expect(new Set(hand).size).toBe(3);
    expect(drawHand({ ...input, offered: [...input.offered] })).toEqual(hand);
  });

  it('the swap trades only the last card', () => {
    const a = drawHand({ ...input, offered: [...input.offered] });
    const b = drawHand({ ...input, swaps: 1, offered: [...input.offered] });
    expect(b.slice(0, 2)).toEqual(a.slice(0, 2));
    expect(b[2]).not.toBe(a[2]);
    expect(canSwapHand({ ...input, offered: [...input.offered] })).toBe(true);
  });

  it('late at night only calm cards come up', () => {
    expect(isNight(22 * 60 + 5)).toBe(true);
    expect(isNight(4 * 60)).toBe(true);
    const night = drawable({ owned: STARTERS, minOfDay: 23 * 60, offered: ['pushup', 'plank'] });
    expect(night.every((id) => !CARDS[id].dayOnly)).toBe(true);
    expect(night).toContain('night');
    expect(drawable({ owned: STARTERS, minOfDay: 12 * 60, offered: ['pushup', 'plank'] })).not.toContain('night');
  });

  it('no plank cards for someone who does no planks', () => {
    expect(drawable({ owned: STARTERS, minOfDay: 12 * 60, offered: ['pushup'] })).not.toContain('plank');
  });
});

describe('weekly bingo and unlocks', () => {
  it('weeks start on Monday', () => {
    expect(weekKey(deviceZone, new Date(2026, 11, 9, 12).getTime())).toBe('2026-12-07');
    expect(weekKey(deviceZone, new Date(2026, 11, 13, 23).getTime())).toBe('2026-12-07');
    expect(weekKey(deviceZone, new Date(2026, 11, 14, 1).getTime())).toBe('2026-12-14');
  });

  it('the board is fixed for the week, any card in the middle', () => {
    const b = bingoBoard('2026-12-07');
    expect(b).toHaveLength(9);
    expect(b[4]).toBe('any');
    expect(bingoBoard('2026-12-07')).toEqual(b);
  });

  it('a line of wins finishes a line', () => {
    const b = bingoBoard('2026-12-07');
    // The middle row: the two cards beside the middle square.
    const wins = [b[3], b[5]].filter((x) => x !== 'three' && x !== 'any') as never[];
    const marks = bingoMarks(b, [...wins, 'slow', 'perfect', 'plank']);
    expect(marks[4]).toBe(true);
    expect(linesDone(bingoMarks(b, []))).toBe(0);
    expect(linesDone(marks)).toBeGreaterThanOrEqual(1);
  });

  it('Deep after 3 wins, On the beat after a bingo line', () => {
    expect(unlockedBy(2, false)).toEqual([]);
    expect(unlockedBy(3, false)).toEqual(['deep']);
    expect(unlockedBy(0, true)).toEqual(['beat']);
  });
});

describe('the card store', () => {
  const now = new Date(2026, 11, 9, 12).getTime();

  beforeEach(() => {
    mem.clear();
    store.resetChallengesForTest();
  });

  it('a picked card waits for a set of its exercise, then is used up', () => {
    store.arm({ card: 'slow', n: 5, exercise: 'pushup', day: '2026-12-09', step: 0 }, now);
    expect(store.armedFor('plank', now + 1000)).toBeNull();
    expect(store.armedFor('pushup', now + 1000)?.card).toBe('slow');
    expect(store.armedFor('pushup', now + 60 * 60_000)).toBeNull();
    const res = store.recordPlay('slow', true, now + 2000);
    expect(store.getChallenges().armed).toBeNull();
    expect(res.marks.filter(Boolean).length).toBeGreaterThan(0);
  });

  it('three wins unlock Deep, once', () => {
    store.recordPlay('slow', true, now);
    store.recordPlay('clock', false, now + 1);
    store.recordPlay('perfect', true, now + 2);
    // (These wins may finish a bingo line too, which unlocks On the beat.)
    expect(store.recordPlay('plank', true, now + 3).unlocked).toContain('deep');
    expect(store.recordPlay('plank', true, now + 4).unlocked).toEqual([]);
    expect(store.ownedCards()).toContain('deep');
  });

  it('one free swap a day', () => {
    expect(store.swapsFor(store.getChallenges(), '2026-12-09', 0)).toEqual({ used: 0, left: true });
    store.spendSwap('2026-12-09', 0);
    expect(store.swapsFor(store.getChallenges(), '2026-12-09', 0)).toEqual({ used: 1, left: false });
    expect(store.swapsFor(store.getChallenges(), '2026-12-09', 1)).toEqual({ used: 0, left: false });
    expect(store.swapsFor(store.getChallenges(), '2026-12-10', 0)).toEqual({ used: 0, left: true });
  });

  it('broken saved data falls back safely', () => {
    expect(store.normalizeChallenges({ armed: { card: 'nope' }, plays: [{ at: 'x' }], unlocked: { deep: 'y' } })).toMatchObject({
      armed: null,
      plays: [],
      unlocked: {},
    });
  });
});
