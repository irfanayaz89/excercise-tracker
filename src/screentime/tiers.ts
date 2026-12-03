import { DEFAULT_RATES, LOCK_PRESETS } from './rules';
import type { LockTime, ScreenTimeRules, Strictness } from './types';

/**
 * How tough the plan is, picked in the intro. One choice sets the free daily allowance, what a rep
 * earns, the strictness and the lock times. Tougher halves the free time and what each rep earns:
 * Committed needs twice the push-ups of Steady for the same minutes.
 */
export type Tier = 'gentle' | 'steady' | 'committed';
export const TIERS: Tier[] = ['gentle', 'steady', 'committed'];

/** What the user notices after scrolling (the intro's "how does it leave you?"). */
export type Feel = 'foggy' | 'time' | 'sleep' | 'start';
export const FEELS: Feel[] = ['foggy', 'time', 'sleep', 'start'];

export interface TierPlan {
  title: string;
  /** One line under the title. */
  detail: string;
  /** Free minutes a day in the blocked apps. */
  dailyLimitMin: number;
  /** Minutes one clean push-up earns (other exercises scale the same way). */
  minPerPushup: number;
  strictness: Strictness;
  /** Lock times turned on, by preset name; Work only when asked for, below Committed. */
  locks: ('Sleep' | 'Work')[];
}

export const TIER_PLANS: Record<Tier, TierPlan> = {
  gentle: {
    title: 'Gentle',
    detail: '1 h 30 min free a day, then 7 push-ups for an extra hour. Easy to keep up.',
    dailyLimitMin: 90,
    // 10/7, so the first hour is exactly 7 push-ups and the ladder doubles cleanly: 7, 14, 28.
    minPerPushup: 10 / 7,
    strictness: 'nudge',
    locks: ['Sleep'],
  },
  steady: {
    title: 'Steady',
    detail: '1 h free a day, then 10 push-ups for an extra hour. The usual pick.',
    dailyLimitMin: 60,
    minPerPushup: 1,
    strictness: 'standard',
    locks: ['Sleep'],
  },
  committed: {
    title: 'Committed',
    detail: '30 min free a day, then 20 push-ups for an extra hour, and Strict for 7 days.',
    dailyLimitMin: 30,
    minPerPushup: 0.5,
    strictness: 'strict',
    locks: ['Sleep', 'Work'],
  },
};

/** The lock times a tier starts with: hard to start work adds a Work lock at any tier. */
export function tierLocks(tier: Tier, feel: Feel[]): LockTime[] {
  const names = new Set<string>(TIER_PLANS[tier].locks);
  if (feel.includes('start')) names.add('Work');
  return LOCK_PRESETS.filter((p) => names.has(p.name)).map((p) => ({ ...p, id: `lock-${p.name.toLowerCase()}` }));
}

/**
 * Rules for a tier, starting from `base` (the apps picked stay). Rates scale from the defaults, so
 * every exercise keeps the same effort balance. Strict is set as a level only: setup starts its
 * 7 days when Screen Time is turned on.
 */
export function applyTier(base: ScreenTimeRules, tier: Tier, feel: Feel[]): ScreenTimeRules {
  const t = TIER_PLANS[tier];
  const k = t.minPerPushup;
  const rates = Object.fromEntries(
    Object.entries(DEFAULT_RATES).map(([ex, r]) => [
      ex,
      {
        ...(r.perCleanRep !== undefined && { perCleanRep: r.perCleanRep * k }),
        ...(r.perFlaggedRep !== undefined && { perFlaggedRep: r.perFlaggedRep * k }),
        ...(r.per10s !== undefined && { per10s: r.per10s * k }),
      },
    ]),
  ) as ScreenTimeRules['earning']['rates'];
  return {
    ...base,
    dailyLimitMin: t.dailyLimitMin,
    lockTimes: tierLocks(tier, feel),
    strictness: t.strictness,
    strictUntil: null,
    pending: null,
    earning: { ...base.earning, enabled: true, rates },
  };
}

/** Waking hours in a day, for turning phone time into days of life. */
const WAKING_H = 16;

/**
 * Daily phone hours as waking days a year: 4 h a day is about 91 days. An estimate from the
 * user's own answer, said as one.
 */
export function wakingDaysPerYear(hoursPerDay: number): number {
  return Math.round((hoursPerDay * 365) / WAKING_H);
}

/** Hours a week the plan gives back: phone time over the free allowance. Earned time isn't counted against it. */
export function hoursBackPerWeek(hoursPerDay: number, dailyLimitMin: number): number {
  return Math.max(0, Math.round(((hoursPerDay * 60 - dailyLimitMin) * 7) / 60));
}
