/// <reference types="jest" />
/**
 * Challenge cards at the edges: tiny and huge prices, sets that stop short or run long, missing
 * camera data, the night switch, a hand with nothing to draw, swaps, week and day boundaries, and
 * saved data from a broken or older build.
 */
import type { SessionSummary } from '@/engine/session';
import type { RepRecord } from '@/engine/repCounter';
import { deviceZone } from '@/screentime/time';
import { normalizeSummary } from '@/storage/summaryShape';
import {
  BEAT_MS,
  BEAT_TOLERANCE_MS,
  cardName,
  cardRule,
  CARDS,
  CARD_IDS,
  cardSize,
  clockSeconds,
  CLOCK_MS_PER_REP,
  isCardId,
  judge,
  SLOW_DOWN_MS,
  unitsFor,
  type CardId,
} from '../cards';
import {
  bingoBoard,
  bingoMarks,
  canSwapHand,
  drawable,
  drawHand,
  isNight,
  LINES,
  linesDone,
  NIGHT_FROM_MIN,
  NIGHT_UNTIL_MIN,
  seeded,
  STARTERS,
  weekKey,
} from '../draw';
import * as store from '../store';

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
/** `n` reps, one every `every` ms, each `down` ms to the bottom. */
const reps = (n: number, every: number, down = 1000, extra: Partial<RepRecord> = {}) =>
  Array.from({ length: n }, (_, i) => rep(i + 1, i * every, down, 800, extra));
const plank = (goodMs: number | undefined, over: Partial<SessionSummary> = {}): SessionSummary => ({
  ...base,
  exercise: 'plank',
  ...(goodMs === undefined
    ? {}
    : { hold: { variant: 'forearm', goodMs, totalMs: goodMs, longestMs: goodMs, breaks: 0, faultMs: {}, headDownMs: 0, formPct: 1 } }),
  ...over,
});

describe('card size at the edges', () => {
  it('a price of one rep asks for one rep, never the floor', () => {
    for (const id of CARD_IDS) expect(cardSize(id, 1)).toBe(1);
  });

  it('a price under the floor is the whole price, a price above it is the share', () => {
    expect(cardSize('slow', 2)).toBe(2);
    expect(cardSize('slow', 3)).toBe(3);
    expect(cardSize('slow', 7)).toBe(4);
    expect(cardSize('beat', 4)).toBe(4);
    expect(cardSize('beat', 5)).toBe(4);
    expect(cardSize('plank', 10)).toBe(10);
    expect(cardSize('plank', 60)).toBe(48);
  });

  it('never more than the usual price and never under 1, for any price', () => {
    for (const id of CARD_IDS)
      for (let usual = 1; usual <= 400; usual++) {
        const n = cardSize(id, usual);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(usual);
        expect(Number.isInteger(n)).toBe(true);
      }
  });

  it('shares that land on a whole number are not rounded up by float error', () => {
    // 10 × 0.7 is 7.000000000000001 in floating point.
    expect(cardSize('clock', 10)).toBe(7);
    expect(cardSize('perfect', 10)).toBe(8);
    expect(cardSize('night', 50)).toBe(30);
  });

  it('a fractional price rounds up to whole reps', () => {
    expect(cardSize('basic', 4.2)).toBe(5);
    expect(cardSize('slow', 2.5)).toBe(3);
  });

  it('the work in a card’s units: whole reps, seconds in steps of 5, nothing for a rate of 0', () => {
    expect(unitsFor({ perCleanRep: 1 }, 10)).toBe(10);
    expect(unitsFor({ perCleanRep: 1 }, 0.2)).toBe(1);
    expect(unitsFor({ perCleanRep: 2 }, 9)).toBe(5);
    expect(unitsFor({ perCleanRep: 0 }, 9)).toBe(0);
    expect(unitsFor({}, 9)).toBe(0);
    expect(unitsFor({ per10s: 2 }, 10)).toBe(50);
    expect(unitsFor({ per10s: 3 }, 10)).toBe(35);
    expect(unitsFor({ per10s: 0 }, 10)).toBe(0);
    expect(unitsFor({ per10s: 2 }, 0)).toBe(0);
  });

  it('every card has a name and two rule lines for any size, and Beat the clock says whole seconds', () => {
    for (const id of CARD_IDS)
      for (const n of [1, 3, 17, 200]) {
        expect(cardName(id, n).length).toBeGreaterThan(0);
        const [a, b] = cardRule(id, n, '10 push-ups');
        expect(a.length).toBeGreaterThan(0);
        expect(b.length).toBeGreaterThan(0);
      }
    expect(cardRule('basic', 10, '')[0]).toBe('The usual price.');
    expect(cardRule('basic', 10, 'a 1 min plank')[0]).toBe('A 1 min plank.');
    expect(clockSeconds(7)).toBe(Math.round((7 * CLOCK_MS_PER_REP) / 1000));
    expect(cardRule('clock', 7)[1]).toBe(`in ${clockSeconds(7)} seconds.`);
  });

  it('only known card ids pass', () => {
    expect(isCardId('slow')).toBe(true);
    expect(isCardId('toString')).toBe(false);
    expect(isCardId('constructor')).toBe(false);
    expect(isCardId('')).toBe(false);
    expect(isCardId(3)).toBe(false);
    expect(isCardId(null)).toBe(false);
  });
});

describe('judging at the edges', () => {
  it('an empty set misses every card, and says how far it got', () => {
    for (const id of CARD_IDS) {
      const ex = CARDS[id].exercises !== 'any' && CARDS[id].exercises.includes('plank') ? plank(0) : set([]);
      const v = judge(id, 5, ex);
      expect(v.won).toBe(false);
      expect(v.got).toBe(0);
      expect(v.n).toBe(5);
      if (id !== 'basic') expect(v.why.length).toBeGreaterThan(0);
    }
  });

  it('got never runs past n, and a won card has no reason', () => {
    const v = judge('slow', 3, set(reps(10, 5000, SLOW_DOWN_MS)));
    expect(v).toEqual({ won: true, got: 3, n: 3, why: '' });
  });

  it('Slow: exactly 3 s down counts, a hair under does not', () => {
    expect(judge('slow', 2, set(reps(2, 5000, SLOW_DOWN_MS))).won).toBe(true);
    const v = judge('slow', 2, set([rep(1, 0, SLOW_DOWN_MS), rep(2, 5000, SLOW_DOWN_MS - 1)]));
    expect(v.won).toBe(false);
    expect(v.got).toBe(1);
    expect(v.why).toContain('rep 2');
  });

  it('Slow: says which reps were quick, two at most, with 1-based rep numbers', () => {
    const v = judge('slow', 4, set([rep(1, 0, 1000), rep(2, 5000, 1200), rep(3, 10000, 900), rep(4, 15000, 3500)]));
    expect(v.why).toContain('rep 1 took 1.0 s and rep 2 took 1.2 s');
    expect(v.why).not.toContain('rep 3');
    expect(v.why).not.toContain('rep 0');
  });

  it('Perfect: only the first n reps are judged; a fault after them does not matter', () => {
    const r = [...reps(3, 3000), rep(4, 9000, 1000, 800, { clean: false, faults: ['hips-sagging'] })];
    expect(judge('perfect', 3, set(r)).won).toBe(true);
    const early = [
      rep(1, 0, 1000, 800, { clean: false, faults: ['hips-sagging'] }),
      ...reps(3, 3000).map((x, i) => ({ ...x, index: i + 2 })),
    ];
    const v = judge('perfect', 3, set(early));
    expect(v.won).toBe(false);
    expect(v.why).toBe('1 of the first 3 reps had a form fault.');
  });

  it('Perfect: stopping short says so, not a form fault', () => {
    expect(judge('perfect', 5, set(reps(3, 3000))).why).toBe('Only 3 of 5 reps.');
  });

  it('Deep: exactly 90° counts, 91° does not', () => {
    expect(judge('deep', 1, set([rep(1, 0, 1000, 800, { minElbowDeg: 90 })])).won).toBe(true);
    expect(judge('deep', 1, set([rep(1, 0, 1000, 800, { minElbowDeg: 91 })])).won).toBe(false);
  });

  it('Deep: elbows the camera never saw say how to fix it', () => {
    const v = judge('deep', 3, set(reps(3, 3000, 1000, { minElbowDeg: null })));
    expect(v.won).toBe(false);
    expect(v.why).toContain('side-on');
    // Some seen, some not: the plain count.
    const mixed = judge('deep', 3, set([rep(1, 0, 1000, 800, { minElbowDeg: null }), rep(2, 3000, 1000), rep(3, 6000, 1000)]));
    expect(mixed.why).toBe('2 of 3 reps went past a right angle.');
  });

  it('Beat the clock: right on the limit wins, a millisecond over misses', () => {
    const n = 4;
    const limit = clockSeconds(n) * 1000;
    // Reps back to back, the last one ending exactly on the limit.
    const each = limit / n;
    const onTime = Array.from({ length: n }, (_, i) => rep(i + 1, i * each, each / 2, each / 2));
    expect(judge('clock', n, set(onTime)).won).toBe(true);
    const late = onTime.map((r, i) => (i === n - 1 ? { ...r, endT: r.endT + 1 } : r));
    const v = judge('clock', n, set(late));
    expect(v.won).toBe(false);
    expect(v.got).toBe(n - 1);
    expect(v.why).toContain('the clock gave');
  });

  it('Beat the clock: the clock starts on the first rep, not when the set starts', () => {
    // A long set-up before rep 1 doesn't count against the clock.
    const r = reps(3, 2000).map((x) => ({ ...x, startT: x.startT + 60_000, bottomT: x.bottomT + 60_000, endT: x.endT + 60_000 }));
    expect(judge('clock', 3, set(r)).won).toBe(true);
  });

  it('Beat the clock: extra reps after n don’t count against it', () => {
    const r = [...reps(3, 2000), rep(4, 60_000, 1000)];
    expect(judge('clock', 3, set(r)).won).toBe(true);
  });

  it('On the beat: gaps at the edge of the tolerance count, just past it do not', () => {
    const at = (gaps: number[]) => {
      let t = 0;
      return [rep(1, 0, 1000), ...gaps.map((g, i) => rep(i + 2, (t += g), 1000))];
    };
    expect(judge('beat', 3, set(at([BEAT_MS + BEAT_TOLERANCE_MS, BEAT_MS - BEAT_TOLERANCE_MS]))).won).toBe(true);
    const v = judge('beat', 3, set(at([BEAT_MS + BEAT_TOLERANCE_MS + 1, BEAT_MS])));
    expect(v.won).toBe(false);
    expect(v.got).toBe(2);
    expect(v.why).toBe('1 rep was off the beat.');
    expect(judge('beat', 3, set(at([100, 9000]))).why).toBe('2 reps were off the beat.');
  });

  it('On the beat: a one-rep card is won by any single rep', () => {
    expect(judge('beat', 1, set([rep(1, 0, 1000)])).won).toBe(true);
  });

  it('plank cards: whole seconds only, and a hold with no hold data is 0', () => {
    expect(judge('plank', 30, plank(29_999)).won).toBe(false);
    expect(judge('plank', 30, plank(30_000)).won).toBe(true);
    expect(judge('night', 15, plank(undefined))).toMatchObject({ won: false, got: 0 });
  });

  it('a rep card played with planks (or the other way) never wins; side planks play hold cards', () => {
    expect(judge('slow', 3, plank(60_000)).why).toBe('This set was a different exercise.');
    expect(judge('plank', 3, set(reps(10, 3000))).won).toBe(false);
    expect(judge('plank', 3, plank(60_000, { exercise: 'sidePlank' })).won).toBe(true);
  });

  it('a summary with no exercise is read as push-ups (older saved sets)', () => {
    const { exercise: _, ...old } = set(reps(3, 5000, SLOW_DOWN_MS));
    expect(judge('slow', 3, old as SessionSummary).won).toBe(true);
  });

  it('a screen test never wins, even with perfect reps', () => {
    expect(judge('slow', 3, set(reps(3, 5000, SLOW_DOWN_MS), { screenTest: true }))).toMatchObject({ won: false, got: 0 });
  });
});

describe('dealing at the edges', () => {
  const at = (minOfDay: number, offered = ['pushup', 'plank'] as never[], owned: CardId[] = STARTERS) => ({
    day: '2026-12-09',
    step: 0,
    swaps: 0,
    owned,
    minOfDay,
    offered,
  });

  it('night starts at 22:00 sharp and ends at 05:00 sharp', () => {
    expect(isNight(NIGHT_FROM_MIN - 1)).toBe(false);
    expect(isNight(NIGHT_FROM_MIN)).toBe(true);
    expect(isNight(0)).toBe(true);
    expect(isNight(NIGHT_UNTIL_MIN - 1)).toBe(true);
    expect(isNight(NIGHT_UNTIL_MIN)).toBe(false);
  });

  it('the basic card is never drawn: it is always there already', () => {
    for (let m = 0; m < 1440; m += 30) expect(drawable(at(m))).not.toContain('basic');
  });

  it('every hand is basic first, then distinct cards that may be drawn now', () => {
    for (let day = 1; day <= 28; day++)
      for (let step = 0; step < 6; step++)
        for (const m of [8 * 60, 23 * 60])
          for (const swaps of [0, 1]) {
            const input = { ...at(m), day: `2026-02-${String(day).padStart(2, '0')}`, step, swaps };
            const hand = drawHand(input);
            const pool = drawable(input);
            expect(hand[0]).toBe('basic');
            expect(new Set(hand).size).toBe(hand.length);
            for (const c of hand.slice(1)) expect(pool).toContain(c);
            expect(hand).toHaveLength(Math.min(3, pool.length + 1));
          }
  });

  it('only push-ups offered, at night: the one calm push-up card, and no swap', () => {
    const input = at(23 * 60, ['pushup'] as never[]);
    expect(drawable(input)).toEqual(['slow']);
    expect(drawHand(input)).toEqual(['basic', 'slow']);
    expect(canSwapHand(input)).toBe(false);
  });

  it('nothing a card is played with (backflips only): only the basic card', () => {
    const input = at(12 * 60, ['backflip'] as never[]);
    expect(drawable(input)).toEqual([]);
    expect(drawHand(input)).toEqual(['basic']);
    expect(canSwapHand(input)).toBe(false);
  });

  it('exactly two drawable cards: a full hand, but nothing to swap in', () => {
    const input = at(23 * 60, ['pushup', 'plank'] as never[], ['basic', 'slow', 'night']);
    expect(drawHand(input)).toHaveLength(3);
    expect(canSwapHand(input)).toBe(false);
    // A swap count past the pool wraps instead of breaking.
    expect(drawHand({ ...input, swaps: 7 })).toHaveLength(3);
  });

  it('unlocked cards join the draw (and stay out at night when they are day cards)', () => {
    const all: CardId[] = [...STARTERS, 'deep', 'beat'];
    expect(drawable(at(12 * 60, ['pushup', 'plank'] as never[], all))).toEqual(expect.arrayContaining(['deep', 'beat']));
    expect(drawable(at(23 * 60, ['pushup', 'plank'] as never[], all))).not.toEqual(expect.arrayContaining(['deep']));
  });

  it('different hours of the same day are dealt independently', () => {
    const hands = new Set(Array.from({ length: 8 }, (_, step) => drawHand({ ...at(12 * 60), step }).join()));
    expect(hands.size).toBeGreaterThan(1);
  });

  it('the seeded source is steady and stays in [0, 1)', () => {
    const a = seeded('2026-12-09:0');
    const b = seeded('2026-12-09:0');
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(seeded('')()).toBeGreaterThanOrEqual(0);
  });
});

describe('bingo at the edges', () => {
  it('every week’s board has each square once and any card in the middle', () => {
    for (let d = 0; d < 400; d += 7) {
      const week = new Date(Date.UTC(2026, 0, 5 + d)).toISOString().slice(0, 10);
      const b = bingoBoard(week);
      expect(b[4]).toBe('any');
      expect(new Set(b).size).toBe(9);
      expect(b).toContain('three');
    }
  });

  it('no wins: nothing marked, not even the middle', () => {
    const b = bingoBoard('2026-12-07');
    expect(bingoMarks(b, []).some(Boolean)).toBe(false);
  });

  it('the same card won twice marks its square once; three wins mark “three”', () => {
    const b = bingoBoard('2026-12-07');
    const two = bingoMarks(b, ['slow', 'slow']);
    expect(two[b.indexOf('slow')]).toBe(true);
    expect(two[b.indexOf('three')]).toBe(false);
    expect(bingoMarks(b, ['slow', 'slow', 'slow'])[b.indexOf('three')]).toBe(true);
  });

  it('a full board is all 8 lines', () => {
    expect(linesDone(Array(9).fill(true))).toBe(LINES.length);
    expect(LINES).toHaveLength(8);
  });

  it('the week turns over at Monday 00:00 local time', () => {
    expect(weekKey(deviceZone, new Date(2026, 11, 13, 23, 59, 59).getTime())).toBe('2026-12-07');
    expect(weekKey(deviceZone, new Date(2026, 11, 14, 0, 0, 0).getTime())).toBe('2026-12-14');
    // Across a month and a year.
    expect(weekKey(deviceZone, new Date(2027, 0, 1, 12).getTime())).toBe('2026-12-28');
  });
});

describe('the card store at the edges', () => {
  const now = new Date(2026, 11, 9, 12).getTime();
  const slow = { card: 'slow' as const, n: 5, exercise: 'pushup' as const, day: '2026-12-09', step: 0 };

  beforeEach(() => {
    mem.clear();
    store.resetChallengesForTest();
  });

  it('a picked card lasts exactly 45 minutes', () => {
    store.arm(slow, now);
    expect(store.armedFor('pushup', now + 45 * 60_000)).not.toBeNull();
    expect(store.armedFor('pushup', now + 45 * 60_000 + 1)).toBeNull();
  });

  it('a card picked before midnight isn’t played after it', () => {
    const late = new Date(2026, 11, 9, 23, 50).getTime();
    store.arm(slow, late);
    expect(store.armedFor('pushup', late + 5 * 60_000)).not.toBeNull();
    expect(store.armedFor('pushup', late + 15 * 60_000)).toBeNull();
  });

  it('a clock set back before the pick doesn’t play it', () => {
    store.arm(slow, now);
    expect(store.armedFor('pushup', now - 1)).toBeNull();
  });

  it('a card for an hour that another set has since opened is put back', () => {
    store.arm(slow, now);
    expect(store.armedFor('pushup', now + 1000, deviceZone, 0)?.card).toBe('slow');
    expect(store.armedFor('pushup', now + 1000, deviceZone, 1)).toBeNull();
  });

  it('picking again replaces the card; the basic card puts it back', () => {
    store.arm(slow, now);
    store.arm({ ...slow, card: 'perfect', n: 8 }, now + 1);
    expect(store.armedFor('pushup', now + 2)?.card).toBe('perfect');
    store.disarm();
    expect(store.armedFor('pushup', now + 3)).toBeNull();
    // Disarming with nothing picked is harmless.
    store.disarm();
  });

  it('a played card is used up whether it was won or not', () => {
    store.arm(slow, now);
    store.recordPlay('slow', false, now + 1000);
    expect(store.getChallenges().armed).toBeNull();
  });

  it('losses never unlock anything or fill bingo squares', () => {
    for (let i = 0; i < 10; i++) {
      const res = store.recordPlay('slow', false, now + i);
      expect(res.unlocked).toEqual([]);
      expect(res.newLines).toBe(0);
      expect(res.marks.some(Boolean)).toBe(false);
    }
    expect(store.ownedCards()).toEqual(CARD_IDS.filter((id) => STARTERS.includes(id)));
  });

  it('wins from last week don’t count on this week’s board, but do count towards Deep', () => {
    const lastWeek = new Date(2026, 11, 2, 12).getTime();
    store.recordPlay('slow', true, lastWeek);
    store.recordPlay('perfect', true, lastWeek + 1);
    expect(store.weekBoard(store.getChallenges(), now).wins).toBe(0);
    expect(store.recordPlay('plank', true, now).unlocked).toContain('deep');
  });

  it('a new line is counted once, and a later win on the same line adds none', () => {
    const board = bingoBoard('2026-12-07');
    // Win every card on the middle row (beside the "any" square).
    const row = [board[3], board[5]];
    const cards = row.map((sq) => (sq === 'three' ? 'slow' : sq)) as CardId[];
    let lines = 0;
    for (const [i, c] of [...cards, 'slow', 'slow'].entries()) lines += store.recordPlay(c as CardId, true, now + i).newLines;
    expect(lines).toBeGreaterThanOrEqual(1);
    expect(store.getChallenges().everLine).toBe(true);
    expect(store.ownedCards()).toContain('beat');
    // Once a line has unlocked On the beat it stays, even on a fresh week's empty board.
    const nextWeek = new Date(2026, 11, 15, 12).getTime();
    expect(store.weekBoard(store.getChallenges(), nextWeek).lines).toBe(0);
    expect(store.ownedCards()).toContain('beat');
  });

  it('plays older than 120 days are dropped, unlocks they earned stay', () => {
    const long = now - 200 * 86_400_000;
    for (let i = 0; i < 3; i++) store.recordPlay('slow', true, long + i);
    expect(store.ownedCards()).toContain('deep');
    store.recordPlay('perfect', false, now);
    const s = store.getChallenges();
    expect(s.plays).toHaveLength(1);
    expect(s.unlocked.deep).toBeDefined();
    expect(store.ownedCards()).toContain('deep');
  });

  it('wins this week counts the last 7 days only', () => {
    store.recordPlay('slow', true, now - 8 * 86_400_000);
    store.recordPlay('slow', true, now - 86_400_000);
    store.recordPlay('slow', false, now);
    expect(store.winsThisWeek(store.getChallenges(), now)).toBe(1);
  });

  it('the swap is one a day, across all of that day’s hours', () => {
    store.spendSwap('2026-12-09', 0);
    // Spending again (a double tap) changes nothing.
    store.spendSwap('2026-12-09', 0);
    expect(store.getChallenges().swap).toEqual({ day: '2026-12-09', step: 0, used: 1 });
    store.spendSwap('2026-12-09', 1);
    expect(store.getChallenges().swap?.used).toBe(1);
    // A new day, a new swap.
    store.spendSwap('2026-12-10', 0);
    expect(store.getChallenges().swap).toEqual({ day: '2026-12-10', step: 0, used: 1 });
  });

  it('a hand is turned face up once, and only the last 20 are remembered', () => {
    store.reveal('2026-12-09', 0);
    store.reveal('2026-12-09', 0);
    expect(store.getChallenges().revealed).toEqual(['2026-12-09:0']);
    for (let i = 1; i <= 25; i++) store.reveal('2026-12-09', i);
    const r = store.getChallenges().revealed;
    expect(r).toHaveLength(20);
    expect(r[r.length - 1]).toBe('2026-12-09:25');
    expect(r).not.toContain('2026-12-09:0');
  });

  it('state survives a restart (saved, then read back)', () => {
    store.arm(slow, now);
    store.recordPlay('slow', true, now + 1);
    store.spendSwap('2026-12-09', 0);
    const saved = JSON.parse(mem.get('challenges.v1')!);
    store.resetChallengesForTest(store.normalizeChallenges(saved));
    expect(store.getChallenges().plays).toHaveLength(1);
    expect(store.getChallenges().swap?.used).toBe(1);
  });

  it('unreadable saved data starts fresh instead of crashing', () => {
    mem.set('challenges.v1', '{not json');
    store.resetChallengesForTest(null as never);
    expect(store.getChallenges()).toMatchObject({ armed: null, plays: [], everLine: false });
  });

  it('odd saved values are cleaned up', () => {
    const s = store.normalizeChallenges({
      armed: { card: 'slow', n: 4.6, exercise: 'pushup', day: '2026-12-09', step: 0, at: now },
      plays: [
        { at: now, card: 'slow', won: true, day: '2026-12-09', week: '2026-12-07' },
        { at: now, card: 'joker', won: true, day: '2026-12-09', week: '2026-12-07' },
        { at: now, card: 'slow', won: 'yes', day: '2026-12-09', week: '2026-12-07' },
        null,
      ],
      unlocked: { deep: now, joker: now, beat: Infinity },
      swap: { day: '2026-12-09', step: 'x', used: 1 },
      revealed: ['a', 3, null, 'b'],
      everLine: 'true',
    });
    expect(s.armed?.n).toBe(5);
    expect(s.plays).toHaveLength(1);
    expect(s.unlocked).toEqual({ deep: now });
    expect(s.swap).toBeNull();
    expect(s.revealed).toEqual(['a', 'b']);
    expect(s.everLine).toBe(false);
    expect(store.normalizeChallenges({ armed: { ...slow, n: -3, at: now } }).armed?.n).toBe(1);
    expect(store.normalizeChallenges(null)).toMatchObject({ armed: null, plays: [] });
    expect(store.normalizeChallenges('x')).toMatchObject({ armed: null, plays: [] });
  });
});

describe('a played card in a saved set', () => {
  const row = { startedAt: 0, endedAt: 60_000, totalReps: 5, cleanReps: 5, activeMs: 60_000, endReason: 'target', exercise: 'pushup' };

  it('is kept as it was played', () => {
    const s = normalizeSummary(
      { ...set(reps(5, 3000)), challenge: { card: 'slow', n: 5, won: false, got: 3, why: 'Going down, rep 1 took 1.0 s.' } },
      row,
    );
    expect(s.challenge).toEqual({ card: 'slow', n: 5, won: false, got: 3, why: 'Going down, rep 1 took 1.0 s.' });
  });

  it('a broken one is dropped, and the rest of the set still loads', () => {
    for (const challenge of [
      { card: 'slow', n: 0, won: true, got: 0 },
      { card: 'slow', n: 5, won: 'yes', got: 0 },
      { card: '', n: 5, won: true, got: 5 },
      { card: 'slow', n: 5, won: true },
      'slow',
      null,
    ]) {
      const s = normalizeSummary({ ...set(reps(5, 3000)), challenge }, row);
      expect(s.challenge).toBeUndefined();
      expect(s.totalReps).toBe(5);
    }
  });

  it('a set saved before cards has none', () => {
    expect(normalizeSummary(set(reps(5, 3000)), row).challenge).toBeUndefined();
  });

  it('an over-long reason is dropped but the card is kept', () => {
    const s = normalizeSummary({ ...set([]), challenge: { card: 'slow', n: 5, won: false, got: 0, why: 'x'.repeat(500) } }, row);
    expect(s.challenge).toEqual({ card: 'slow', n: 5, won: false, got: 0 });
  });
});
