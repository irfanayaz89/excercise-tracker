/// <reference types="jest" />
/** How tough the plan is (picked in the intro): what each tier sets, and what a set earns under it. */
import type { SessionSummary } from '@/engine/session';
import { ladderFor, setPe } from '../earn';
import { DEFAULT_RULES, DEFAULT_RATES } from '../rules';
import { budgetDots, dayBudget, formatShort, ladderText, stepWord } from '../summary';
import { applyTier, earnExerciseFor, hoursBackPerWeek, hoursBackRange, rangeText, TIER_PLANS, stepWork, tierDetail, tierLocks, wakingDaysPerYear } from '../tiers';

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

/** Steps of the ladder a number of push-ups opens on a fresh day, under a tier. */
const steps = (tier: Parameters<typeof applyTier>[1], reps: number) => {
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

  test('every tier keeps the default rates, so the balance between exercises never changes', () => {
    for (const tier of ['gentle', 'steady', 'committed'] as const) {
      expect(applyTier(DEFAULT_RULES, tier, []).earning.rates).toEqual(DEFAULT_RATES);
    }
    // Rates scaled by an older build are put back to the defaults.
    const scaled = { ...DEFAULT_RULES, earning: { ...DEFAULT_RULES.earning, rates: { ...DEFAULT_RATES, pushup: { perCleanRep: 0.5, perFlaggedRep: 0.25 } } } };
    expect(applyTier(scaled, 'steady', []).earning.rates).toEqual(DEFAULT_RATES);
  });

  test('each tier sets the steps: Gentle 30 min from 10, Steady 30 min from 15, Committed 15 min from 15', () => {
    const plan = (tier: Parameters<typeof applyTier>[1]) => {
      const e = applyTier(DEFAULT_RULES, tier, []).earning;
      return { stepMin: e.stepMin, firstStepPe: e.firstStepPe, dailyCapMin: e.dailyCapMin, enabled: e.enabled };
    };
    expect(plan('gentle')).toEqual({ stepMin: 30, firstStepPe: 10, dailyCapMin: 90, enabled: true });
    expect(plan('steady')).toEqual({ stepMin: 30, firstStepPe: 15, dailyCapMin: 90, enabled: true });
    expect(plan('committed')).toEqual({ stepMin: 15, firstStepPe: 15, dailyCapMin: 60, enabled: true });
  });

  test('the first extra step takes 10 push-ups (Gentle) or 15 (Steady, Committed), doubling after', () => {
    expect([steps('gentle', 9), steps('gentle', 10), steps('gentle', 30), steps('gentle', 70)]).toEqual([0, 1, 2, 3]);
    expect([steps('steady', 14), steps('steady', 15), steps('steady', 45), steps('steady', 105)]).toEqual([0, 1, 2, 3]);
    // Committed's 1 h most is four steps of 15 min: 15 + 30 + 60 + 120 = 225 push-ups.
    expect([steps('committed', 14), steps('committed', 15), steps('committed', 105), steps('committed', 225)]).toEqual([0, 1, 3, 4]);
    expect(steps('committed', 1000)).toBe(4);
  });

  test('each tier’s ladder doubles in whole push-ups, one entry per step', () => {
    expect(ladderText(applyTier(DEFAULT_RULES, 'gentle', []))).toBe('+30 min: 10 push-ups · +30 min: 20 push-ups · +30 min: 40 push-ups');
    expect(ladderText(applyTier(DEFAULT_RULES, 'steady', []))).toBe('+30 min: 15 push-ups · +30 min: 30 push-ups · +30 min: 60 push-ups');
    expect(ladderText(applyTier(DEFAULT_RULES, 'committed', []))).toBe('+15 min: 15 push-ups · +15 min: 30 push-ups · +15 min: 60 push-ups');
  });

  test('the ladder stops at the day’s most, and can be said in any exercise', () => {
    // Steady's 1 h 30 min most is three steps, however many are asked for.
    expect(ladderText(applyTier(DEFAULT_RULES, 'steady', []), 5).split(' · ')).toHaveLength(3);
    expect(ladderText(applyTier(DEFAULT_RULES, 'committed', []), 5).split(' · ')).toHaveLength(4);
    expect(ladderText(applyTier(DEFAULT_RULES, 'steady', []), 3, 'squat', 'squats')).toBe('+30 min: 25 squats · +30 min: 50 squats · +30 min: 100 squats');
    expect(ladderText(applyTier(DEFAULT_RULES, 'steady', []), 1, 'plank', 'plank')).toBe('+30 min: a 1 min 30 s plank');
  });

  test('a step is called "hour" only when it is one', () => {
    expect([stepWord(15), stepWord(30), stepWord(60)]).toEqual(['15 min', '30 min', 'hour']);
  });

  test('the line under each tier, in the exercise the plan is shown in', () => {
    expect(tierDetail('steady', 'squat')).toBe('1 h free a day, then 25 squats for 30 more minutes. The usual pick.');
    expect(tierDetail('gentle', 'pushup')).toBe('1 h 30 min free a day, then 10 push-ups for 30 more minutes. Easy to keep up.');
    expect(tierDetail('committed', 'plank')).toBe('30 min free a day, then a 1 min 30 s plank for 15 more minutes. Strict for 7 days.');
    expect(stepWork(DEFAULT_RATES, 'pullup', 15)).toBe('6 pull-ups');
    expect(stepWork(DEFAULT_RATES, 'crunch', 15)).toBe('38 crunches');
  });

  test('the exercise the prices are shown in follows the body answers', () => {
    // What the body should become comes first: leaner is squats, stronger is push-ups.
    expect(earnExerciseFor('athletic', 'leaner')).toBe('squat');
    expect(earnExerciseFor('larger', 'stronger')).toBe('pushup');
    // A larger body with no leaner or stronger aim: squats, even when fitter is the aim.
    expect(earnExerciseFor('larger', 'fitter')).toBe('squat');
    expect(earnExerciseFor('larger', null)).toBe('squat');
    // Fitter is a plank.
    expect(earnExerciseFor('slim', 'fitter')).toBe('plank');
    expect(earnExerciseFor(null, 'fitter')).toBe('plank');
    // Athletic or strong with no aim: push-ups.
    expect(earnExerciseFor('athletic', null)).toBe('pushup');
    expect(earnExerciseFor('strong', 'move')).toBe('pushup');
    // Nothing to go on: squats.
    expect(earnExerciseFor(null, null)).toBe('squat');
    expect(earnExerciseFor('average', 'move')).toBe('squat');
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

  test('hours back is a range: earning the day’s most every day is the low end', () => {
    // 4 h a day on Steady: 3 h over the free hour, less up to 1 h 30 min earned back.
    expect(hoursBackRange(4, TIER_PLANS.steady)).toEqual({ low: 11, high: 21 });
    expect(rangeText(11, 21)).toBe('11–21');
    // Committed: 30 min free, up to 1 h earned.
    expect(hoursBackRange(4, TIER_PLANS.committed)).toEqual({ low: 18, high: 25 });
    // Earning could cover it all: the low end is 0, never negative.
    expect(hoursBackRange(2, TIER_PLANS.gentle)).toEqual({ low: 0, high: 4 });
    expect(rangeText(5, 5)).toBe('5');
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
