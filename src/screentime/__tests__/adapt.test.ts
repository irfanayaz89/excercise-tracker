/// <reference types="jest" />
/**
 * Adaptive strictness (docs/ADAPTIVE_STRICTNESS.md): the last two weeks move the price of the
 * first extra 30 min, by small steps, with a reason, within what the level allows. The first step
 * costs 15 push-ups; each step of the price doubles it (30, 60) or halves it (8, rounded up).
 */
import type { SessionSummary } from '@/engine/session';
import { adapt, offsetAt, parseAdapt, type AdaptState } from '../adapt';
import { freshDay } from '../decide';
import { earnFromSet, priceAt } from '../earn';
import type { DayLog, ScreenTimeRules } from '../types';
import { london, rules, T } from './helpers';

const TODAY = '2026-11-20';
const NOW = T(london, '2026-11-20 12:00');
const standard = rules();
const strict = rules({ strictness: 'strict', strictUntil: T(london, '2026-12-31 00:00') });
const nudge = rules({ strictness: 'nudge' });

/** The day key `n` days before TODAY. */
const before = (n: number) => {
  const d = new Date(Date.UTC(2026, 10, 20 - n));
  return d.toISOString().slice(0, 10);
};

interface DayOpts {
  /** Extra time bought, at this local hour. */
  boughtAt?: number;
  asked?: boolean;
  used?: number;
  emergency?: boolean;
  limitAtHour?: number;
}
function day(n: number, o: DayOpts = {}): DayLog {
  const key = before(n);
  const at = (h: number) => T(london, `${key} ${String(h).padStart(2, '0')}:00`);
  return {
    day: key,
    usedMin: o.used ?? 30,
    earnedMin: o.boughtAt !== undefined ? 30 : 0,
    earnedUsedMin: 0,
    grants: o.boughtAt !== undefined ? [{ id: `g${n}`, at: at(o.boughtAt), minutes: 30, exercise: 'pushup', sessionId: `s${n}`, pe: 15 }] : [],
    unlocks: o.emergency ? [{ kind: 'emergency', from: at(13), until: at(13) + 600_000 }] : [],
    ...(o.asked ? { asks: [at(15)] } : {}),
    ...(o.limitAtHour !== undefined ? { limitAt: at(o.limitAtHour) } : {}),
  };
}
/** Days 1..n before today, each shaped by `f`. */
const days = (n: number, f: (i: number) => DayOpts = () => ({})) => Array.from({ length: n }, (_, i) => day(i + 1, f(i + 1)));
const run = (r: ScreenTimeRules, past: DayLog[], prev: AdaptState | null = null, today = TODAY, now = NOW) =>
  adapt(london, r, past, prev, today, now);

describe('learning first', () => {
  it('changes nothing with less than 7 days of history', () => {
    const s = run(standard, days(6, () => ({ boughtAt: 15 })));
    expect(s).toMatchObject({ offset: 0, lateFrom: null, reasons: [], suggestions: [] });
  });

  it('changes nothing when switched off, or when earning is off', () => {
    const heavy = days(10, () => ({ boughtAt: 22 }));
    expect(run(rules({ earning: { ...standard.earning, adaptive: false } }), heavy).offset).toBe(0);
    expect(run(rules({ earning: { ...standard.earning, enabled: false } }), heavy).offset).toBe(0);
  });
});

describe('heavy days raise the price', () => {
  it('extra time on 3 of the last 7 days: the first extra 30 min take 30, with the reason', () => {
    const s = run(standard, days(10, (i) => (i <= 3 ? { boughtAt: 15 } : {})));
    expect(s.offset).toBe(1);
    expect(s.raisedOn).toBe(TODAY);
    expect(s.reasons[0]).toBe('You leaned on extra time on 3 of the last 7 days, so the first extra 30 min takes 30 push-ups.');
  });

  it('2 days is not a pattern', () => {
    expect(run(standard, days(10, (i) => (i <= 2 ? { boughtAt: 15 } : {}))).offset).toBe(0);
  });

  it('asking for more on the blocked screen counts, even without a set', () => {
    expect(run(standard, days(10, (i) => (i <= 3 ? { asked: true } : {}))).offset).toBe(1);
  });

  it('a second heavy week reaches +2 on Strict (60), and stays at +1 on Standard', () => {
    const heavy = days(14, () => ({ boughtAt: 15 }));
    const week1: AdaptState = { ...run(strict, heavy), day: before(7), raisedOn: before(7) };
    expect(week1.offset).toBe(1);
    const strictWeek2 = run(strict, heavy, week1);
    expect(strictWeek2.offset).toBe(2);
    expect(strictWeek2.reasons[0]).toContain('two weeks running, so the first extra 30 min takes 60 push-ups');
    expect(run(standard, heavy, week1).offset).toBe(1);
  });

  it('a raise is kept on ordinary days and not raised twice in the same week', () => {
    const prev: AdaptState = { ...run(strict, days(10, () => ({ boughtAt: 15 }))), day: before(1), raisedOn: before(3) };
    expect(run(strict, days(10, (i) => (i <= 3 ? { boughtAt: 15 } : {})), prev).offset).toBe(1);
    expect(run(strict, days(10, (i) => (i === 1 ? { boughtAt: 15 } : {})), prev).offset).toBe(1);
  });

  it('Nudge never raises the price', () => {
    expect(run(nudge, days(14, () => ({ boughtAt: 22 })))).toMatchObject({ offset: 0, lateFrom: null });
  });
});

describe('calm days bring it down, and a good week rewards', () => {
  const raised: AdaptState = { ...run(strict, days(14, () => ({ boughtAt: 15 }))), offset: 2, day: before(1), raisedOn: before(10) };

  it('3 calm days in a row: one step down, said so', () => {
    const s = run(strict, days(10, (i) => (i <= 3 ? {} : { boughtAt: 15 })), raised);
    expect(s.offset).toBe(1);
    expect(s.reasons[0]).toBe('3 calm days: the first extra 30 min is down to 30 push-ups.');
  });

  it('a week inside the free time: tomorrow the first extra 30 min take 8 (half of 15, rounded up)', () => {
    const s = run(standard, days(10, (i) => (i <= 7 ? {} : { boughtAt: 15 })), raised);
    expect(s.offset).toBe(-1);
    expect(s.reasons[0]).toBe('A week inside your free time: today the first extra 30 min takes 8 push-ups.');
  });

  it('a reward lasts one day', () => {
    const rewarded: AdaptState = { ...run(standard, days(10)), offset: -1, day: before(1) };
    // Yesterday was bought: no longer a good week, and not heavy either.
    expect(run(standard, days(10, (i) => (i === 1 ? { boughtAt: 15 } : {})), rewarded).offset).toBe(0);
  });

  it('a day that used all the free time, or an emergency unlock, is not a good one', () => {
    expect(run(standard, days(10, (i) => (i === 2 ? { used: 60 } : {}))).offset).toBe(0);
    expect(run(standard, days(10, (i) => (i === 2 ? { emergency: true } : {}))).offset).toBe(0);
  });

  it('a missing day (app not opened) breaks a good week: no credit for days not seen', () => {
    expect(run(standard, days(10).filter((d) => d.day !== before(4))).offset).toBe(0);
  });
});

describe('late nights', () => {
  const late = days(10, (i) => (i <= 3 ? { boughtAt: 22 } : {}));

  it('extra time after 9 pm on 3 nights: one more step from 9 pm', () => {
    const s = run(strict, late);
    expect(s.offset).toBe(1);
    expect(s.lateFrom).toBe(21 * 60);
    expect(s.reasons[1]).toBe('After 9 pm it takes 60 push-ups: you bought late-night time on 3 of the last 7 nights.');
  });

  it('the late step applies only from 9 pm (to 4 am), within the level', () => {
    const s = run(strict, late);
    expect(offsetAt(london, strict, s, T(london, '2026-11-20 20:59'))).toBe(1);
    expect(offsetAt(london, strict, s, T(london, '2026-11-20 21:00'))).toBe(2);
    // Standard allows +1 in all: the late step has no room.
    const std = run(standard, late);
    expect(std.lateFrom).toBeNull();
    expect(offsetAt(london, standard, std, T(london, '2026-11-20 22:00'))).toBe(1);
  });

  it('after midnight counts as late too', () => {
    expect(run(strict, days(10, (i) => (i <= 3 ? { boughtAt: 1 } : {}))).lateFrom).toBe(21 * 60);
  });
});

describe('suggestions are offered, never applied', () => {
  it('emergency unlocks on 3 days: look at the lock times', () => {
    const s = run(standard, days(10, (i) => (i <= 3 ? { emergency: true } : {})));
    expect(s.suggestions.map((x) => x.kind)).toEqual(['unlocks']);
  });

  it('free time gone before noon on 4 days: a Morning lock (unless there is one)', () => {
    const early = days(10, (i) => (i <= 4 ? { limitAtHour: 11, used: 60 } : {}));
    expect(run(standard, early).suggestions.map((x) => x.kind)).toEqual(['morning-lock']);
    const withMorning = rules({ lockTimes: [{ ...standard.lockTimes[0], id: 'm', name: 'Morning', days: [0, 1, 2, 3, 4, 5, 6], start: '06:00', end: '09:00', apps: 'main', earnable: false, enabled: true, skipDate: null }] });
    expect(run(withMorning, early).suggestions).toEqual([]);
  });

  it('two weeks never near the limit: offer one that still covers every day', () => {
    const s = run(standard, days(14, (i) => ({ used: i === 5 ? 35 : 20 })));
    // The most used (35) with 10 minutes to spare, in 15-minute steps: 45.
    expect(s.suggestions).toEqual([expect.objectContaining({ kind: 'lower-limit', minutes: 45 })]);
    // 50 used: the offer would be 60, no lower than now, so nothing is offered.
    expect(run(standard, days(14, () => ({ used: 50 }))).suggestions).toEqual([]);
  });

  it('"Not now" hides a suggestion until the day it was put off to', () => {
    const past = days(10, (i) => (i <= 3 ? { emergency: true } : {}));
    expect(adapt(london, standard, past, null, TODAY, NOW, { unlocks: '2026-11-27' }).suggestions).toEqual([]);
    expect(adapt(london, standard, past, null, TODAY, NOW, { unlocks: '2026-11-19' }).suggestions).toHaveLength(1);
  });
});

describe('steady through the day', () => {
  it('working it out again the same day gives the same answer (calm days lower it once, not every sync)', () => {
    const raised: AdaptState = { ...run(strict, days(14, () => ({ boughtAt: 15 }))), offset: 2, day: before(1), raisedOn: before(10) };
    const calm = days(10, (i) => (i <= 3 ? {} : { boughtAt: 15 }));
    const first = run(strict, calm, raised);
    expect(run(strict, calm, first)).toEqual(first);
    expect(run(strict, calm, run(strict, calm, first))).toEqual(first);
  });

  it('a stored state from an older or damaged build reads safely', () => {
    expect(parseAdapt(null)).toBeNull();
    expect(parseAdapt({ day: 1 })).toBeNull();
    expect(parseAdapt({ day: TODAY, offset: 9, reasons: [], suggestions: [] })).toMatchObject({ offset: 2, lateFrom: null });
  });
});

describe('the price on the ladder', () => {
  const pushups = (n: number): SessionSummary => ({
    exercise: 'pushup',
    startedAt: 0,
    endedAt: 60_000,
    activeMs: 60_000,
    endReason: 'user',
    reps: [],
    misses: [],
    totalReps: n,
    cleanReps: n,
    faultCounts: {},
    missCounts: {},
    avgRepMs: null,
    avgScore: null,
    bestCleanStreak: n,
    pauses: 0,
  });

  it('a raised day needs 30 push-ups for the first 30 min, then 60', () => {
    const s = run(standard, days(10, (i) => (i <= 3 ? { boughtAt: 15 } : {})));
    expect([0, 1].map((n) => priceAt(standard, s, n, NOW, london))).toEqual([30, 60]);
    const fifteen = earnFromSet(london, standard, freshDay(london, NOW), { summary: pushups(15), sessionId: 'a', demo: false }, NOW, s);
    expect(fifteen).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(fifteen.ladder).toMatchObject({ donePe: 15, pricePe: 30 });
  });

  it('a step started before 9 pm keeps its price after 9 pm', () => {
    const s = run(strict, days(10, (i) => (i <= 3 ? { boughtAt: 22 } : {})));
    const evening = T(london, '2026-11-20 20:30');
    const part = earnFromSet(london, strict, freshDay(london, evening), { summary: pushups(15), sessionId: 'a', demo: false }, evening, s);
    expect(part.ladder).toMatchObject({ donePe: 15, pricePe: 30 });
    const night = T(london, '2026-11-20 21:30');
    const rest = earnFromSet(london, strict, part.log, { summary: pushups(15), sessionId: 'b', demo: false }, night, s);
    expect(rest.minutes).toBe(30);
    // The next step starts at night: 60 × 2 = 120 rather than 60.
    expect(rest.ladder.pricePe).toBe(120);
  });
});
