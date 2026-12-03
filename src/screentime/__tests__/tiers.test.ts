/// <reference types="jest" />
/** How tough the plan is (picked in the intro): what each tier sets, and what a set earns under it. */
import type { SessionSummary } from '@/engine/session';
import { ladderFor, setPe } from '../earn';
import { DEFAULT_RULES, DEFAULT_RATES } from '../rules';
import { budgetDots, dayBudget, formatShort, ladderText } from '../summary';
import { applyTier, hoursBackPerWeek, tierLocks, wakingDaysPerYear } from '../tiers';

const pushups = (clean: number): SessionSummary => ({
  exercise: 'pushup',
  startedAt: 0,
  endedAt: 60_000,
  activeMs: 60_000,
  endReason: 'user',
  reps: [],
  misses: [],
  totalReps: clean,
  cleanReps: clean,
  faultCounts: {},
  missCounts: {},
  avgRepMs: null,
  avgScore: null,
  bestCleanStreak: 0,
  pauses: 0,
});

/** Extra hours a number of push-ups opens on a fresh day, under a tier. */
const hours = (tier: Parameters<typeof applyTier>[1], reps: number) => {
  const r = applyTier(DEFAULT_RULES, tier, []);
  return ladderFor(r, setPe(r, pushups(reps))).steps;
};

describe('tiers', () => {
  test('each tier sets the free time, the strictness and the lock times', () => {
    const gentle = applyTier(DEFAULT_RULES, 'gentle', []);
    const steady = applyTier(DEFAULT_RULES, 'steady', []);
    const committed = applyTier(DEFAULT_RULES, 'committed', []);
    expect([gentle.dailyLimitMin, steady.dailyLimitMin, committed.dailyLimitMin]).toEqual([90, 60, 30]);
    expect([gentle.strictness, steady.strictness, committed.strictness]).toEqual(['nudge', 'standard', 'strict']);
    expect(steady.lockTimes.map((l) => l.name)).toEqual(['Sleep']);
    expect(committed.lockTimes.map((l) => l.name)).toEqual(['Sleep', 'Work']);
    // Strict is only the level here: setup starts its 7 days when Screen Time is turned on.
    expect(committed.strictUntil).toBeNull();
  });

  test('Steady keeps the default rates; tougher tiers scale every exercise alike', () => {
    expect(applyTier(DEFAULT_RULES, 'steady', []).earning.rates).toEqual(DEFAULT_RATES);
    const c = applyTier(DEFAULT_RULES, 'committed', []).earning.rates;
    expect(c.pushup.perCleanRep).toBeCloseTo(0.5);
    expect(c.pushup.perFlaggedRep).toBeCloseTo(0.25);
    expect(c.pullup.perCleanRep).toBeCloseTo(1.25);
    expect(c.plank.per10s).toBeCloseTo(DEFAULT_RATES.plank.per10s! / 2);
    expect(applyTier(DEFAULT_RULES, 'gentle', []).earning.rates.crunch.perCleanRep).toBeCloseTo(0.4 * (10 / 7));
  });

  test('the first extra hour takes 7 push-ups (Gentle), 10 (Steady) or 20 (Committed), doubling after', () => {
    expect([hours('gentle', 6), hours('gentle', 7), hours('gentle', 21)]).toEqual([0, 1, 2]);
    expect([hours('steady', 9), hours('steady', 10), hours('steady', 30)]).toEqual([0, 1, 2]);
    expect([hours('committed', 19), hours('committed', 20), hours('committed', 60)]).toEqual([0, 1, 2]);
  });

  test('each tier’s ladder doubles in whole push-ups', () => {
    expect(ladderText(applyTier(DEFAULT_RULES, 'gentle', []))).toBe('1st hour: 7 push-ups · 2nd hour: 14 push-ups · 3rd hour: 28 push-ups');
    expect(ladderText(applyTier(DEFAULT_RULES, 'committed', []))).toBe('1st hour: 20 push-ups · 2nd hour: 40 push-ups · 3rd hour: 80 push-ups');
  });

  test('"hard to start work" adds a Work lock at any tier, once', () => {
    expect(tierLocks('gentle', ['start']).map((l) => l.name)).toEqual(['Sleep', 'Work']);
    expect(tierLocks('committed', ['start', 'sleep']).map((l) => l.name)).toEqual(['Sleep', 'Work']);
    expect(tierLocks('steady', ['sleep']).map((l) => l.id)).toEqual(['lock-sleep']);
  });

  test('picked apps carry over into the tier', () => {
    const base = { ...DEFAULT_RULES, blocked: { apps: ['a'], categories: ['c'], domains: [] } };
    expect(applyTier(base, 'steady', []).blocked).toEqual(base.blocked);
  });

  test('phone time as days a year and hours back a week', () => {
    expect(wakingDaysPerYear(4)).toBe(91);
    expect(wakingDaysPerYear(1)).toBe(23);
    // 4 h a day now, 1 h free: 3 h a day, 21 h a week back.
    expect(hoursBackPerWeek(4, 60)).toBe(21);
    // Already under the allowance: nothing back, never negative.
    expect(hoursBackPerWeek(1, 90)).toBe(0);
  });
});

describe('the day budget on Home', () => {
  const log = (usedMin: number, earnedMin: number, earnedUsedMin: number) => ({ ...freshLog, usedMin, earnedMin, earnedUsedMin });
  const freshLog = { day: '2026-11-30', usedMin: 0, earnedMin: 0, earnedUsedMin: 0, grants: [], unlocks: [] };

  test('free plus earned, less what was used', () => {
    const b = dayBudget({ ...DEFAULT_RULES, dailyLimitMin: 60 }, log(20, 40, 0))!;
    expect(b).toMatchObject({ total: 100, used: 20, left: 80 });
    expect(formatShort(b.left)).toBe('1h20');
  });

  test('use past the limit counts only up to it; no limit means no budget', () => {
    expect(dayBudget({ ...DEFAULT_RULES, dailyLimitMin: 60 }, log(90, 0, 0))!.left).toBe(0);
    expect(dayBudget({ ...DEFAULT_RULES, dailyLimitMin: null }, log(10, 0, 0))).toBeNull();
  });

  test('one dot a minute, in order: used, free, earned', () => {
    const { per, dots } = budgetDots(dayBudget({ ...DEFAULT_RULES, dailyLimitMin: 60 }, log(20, 40, 0))!);
    expect(per).toBe(1);
    expect(dots).toHaveLength(100);
    expect(dots.slice(0, 20).every((d) => d === 'used')).toBe(true);
    expect(dots.filter((d) => d === 'free')).toHaveLength(40);
    expect(dots.slice(-40).every((d) => d === 'earned')).toBe(true);
  });

  test('a long day uses fewer, bigger dots', () => {
    const { per, dots } = budgetDots(dayBudget({ ...DEFAULT_RULES, dailyLimitMin: 180 }, log(0, 60, 0))!);
    expect(per).toBe(2);
    expect(dots).toHaveLength(120);
  });

  test('short figures', () => {
    expect([formatShort(45), formatShort(120), formatShort(65)]).toEqual(['45m', '2h', '1h05']);
  });
});
