/// <reference types="jest" />
/** How tough the plan is (picked in the intro): what each tier sets, and what a set earns under it. */
import type { SessionSummary } from '@/engine/session';
import { setWorth } from '../earn';
import { DEFAULT_RULES, DEFAULT_RATES } from '../rules';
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

const minutes = (tier: Parameters<typeof applyTier>[1], reps: number) =>
  setWorth(applyTier(DEFAULT_RULES, tier, []), pushups(reps), { earnedToday: 0 }).minutes;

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
    expect(applyTier(DEFAULT_RULES, 'gentle', []).earning.rates.crunch.perCleanRep).toBeCloseTo(0.6);
  });

  test('Committed needs twice the push-ups for the same minutes', () => {
    expect(minutes('steady', 10)).toBe(15);
    expect(minutes('committed', 20)).toBe(15);
    expect(minutes('steady', 20)).toBe(30);
    expect(minutes('committed', 40)).toBe(30);
    // Ten push-ups under Committed reach no milestone yet: 5 minutes.
    expect(minutes('committed', 10)).toBe(5);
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
