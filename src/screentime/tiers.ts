import { EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import type { BodyNow, BodyTarget } from '@/storage/profile';
import { DEFAULT_RATES, LOCK_PRESETS } from './rules';
import { formatMin, workText } from './summary';
import type { LockTime, ScreenTimeRules, Strictness } from './types';

/**
 * How tough the plan is, picked in the intro. One choice sets the free daily allowance, what
 * exercise buys back, the strictness and the lock times. Exercise only ever buys a little back:
 * 30 min at a time (15 on Committed), each step twice the work of the one before, up to a short
 * most a day. Tougher plans ask more for less.
 */
export type Tier = 'gentle' | 'steady' | 'committed';
export const TIERS: Tier[] = ['gentle', 'steady', 'committed'];

/** What the user notices after scrolling (the intro's "how does it leave you?"). */
export type Feel = 'foggy' | 'time' | 'sleep' | 'start';
export const FEELS: Feel[] = ['foggy', 'time', 'sleep', 'start'];

export interface TierPlan {
  title: string;
  /** The end of the line under the title, after the free time and the first step. */
  tail: string;
  /** Free minutes a day in the blocked apps. */
  dailyLimitMin: number;
  /** Minutes each step of the ladder opens. */
  stepMin: number;
  /** What the first step costs, in push-up equivalents (each step after costs twice as much). */
  firstStepPe: number;
  /** The most exercise can earn a day. */
  dailyCapMin: number;
  strictness: Strictness;
  /** Lock times turned on, by preset name; Work only when asked for, below Committed. */
  locks: ('Sleep' | 'Work')[];
}

export const TIER_PLANS: Record<Tier, TierPlan> = {
  gentle: {
    title: 'Gentle',
    tail: 'Easy to keep up.',
    dailyLimitMin: 90,
    stepMin: 30,
    firstStepPe: 10,
    dailyCapMin: 90,
    strictness: 'nudge',
    locks: ['Sleep'],
  },
  steady: {
    title: 'Steady',
    tail: 'The usual pick.',
    dailyLimitMin: 60,
    stepMin: 30,
    firstStepPe: 15,
    dailyCapMin: 90,
    strictness: 'standard',
    locks: ['Sleep'],
  },
  committed: {
    title: 'Committed',
    tail: 'Strict for 7 days.',
    dailyLimitMin: 30,
    stepMin: 15,
    firstStepPe: 15,
    dailyCapMin: 60,
    strictness: 'strict',
    locks: ['Sleep', 'Work'],
  },
};

/**
 * The exercise the plan's prices are shown in, from the intro's body answers: squats for a leaner
 * body (the biggest muscles, kind to a larger frame), push-ups for strength, a plank for all-round
 * fitness, and otherwise what suits the body now. Every exercise earns; this is only the one the
 * numbers are said in, and the first one Home offers.
 */
export function earnExerciseFor(now: BodyNow | null, target: BodyTarget | null): Exercise {
  if (target === 'leaner') return 'squat';
  if (target === 'stronger') return 'pushup';
  if (now === 'larger') return 'squat';
  if (target === 'fitter') return 'plank';
  if (now === 'athletic' || now === 'strong') return 'pushup';
  return 'squat';
}

/** The work for one step of a plan in an exercise: "25 squats", "a 1 min 30 s plank". */
export function stepWork(rates: ScreenTimeRules['earning']['rates'], ex: Exercise, pe: number): string {
  return workText(rates[ex], pe, EXERCISES[ex].unit);
}

/** The line under a tier's title: "1 h free a day, then 25 squats for 30 more minutes. The usual pick." */
export function tierDetail(tier: Tier, ex: Exercise): string {
  const t = TIER_PLANS[tier];
  return `${formatMin(t.dailyLimitMin)} free a day, then ${stepWork(DEFAULT_RATES, ex, t.firstStepPe)} for ${t.stepMin} more minutes. ${t.tail}`;
}

/** The lock times a tier starts with: hard to start work adds a Work lock at any tier. */
export function tierLocks(tier: Tier, feel: Feel[]): LockTime[] {
  const names = new Set<string>(TIER_PLANS[tier].locks);
  if (feel.includes('start')) names.add('Work');
  return LOCK_PRESETS.filter((p) => names.has(p.name)).map((p) => ({ ...p, id: `lock-${p.name.toLowerCase()}` }));
}

/**
 * Rules for a tier, starting from `base` (the apps picked stay). Every exercise keeps its default
 * rate, so the effort balance between them never changes; the tier sets the steps. Strict is set
 * as a level only: setup starts its 7 days when Screen Time is turned on.
 */
export function applyTier(base: ScreenTimeRules, tier: Tier, feel: Feel[]): ScreenTimeRules {
  const t = TIER_PLANS[tier];
  return {
    ...base,
    dailyLimitMin: t.dailyLimitMin,
    lockTimes: tierLocks(tier, feel),
    strictness: t.strictness,
    strictUntil: null,
    pending: null,
    earning: {
      ...base.earning,
      enabled: true,
      rates: DEFAULT_RATES,
      stepMin: t.stepMin,
      firstStepPe: t.firstStepPe,
      dailyCapMin: t.dailyCapMin,
    },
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

/** Hours a week the plan gives back at most: phone time over the free allowance, earning nothing. */
export function hoursBackPerWeek(hoursPerDay: number, dailyLimitMin: number): number {
  return Math.max(0, Math.round(((hoursPerDay * 60 - dailyLimitMin) * 7) / 60));
}

/**
 * Hours a week the plan gives back, as a range: `high` if no time is earned back, `low` if the
 * day's most is earned every day. "10–21 h" for 4 h a day on Steady, never the best case alone.
 */
export function hoursBackRange(hoursPerDay: number, plan: Pick<TierPlan, 'dailyLimitMin' | 'dailyCapMin'>): { low: number; high: number } {
  const high = hoursBackPerWeek(hoursPerDay, plan.dailyLimitMin);
  const low = Math.min(high, hoursBackPerWeek(hoursPerDay, plan.dailyLimitMin + plan.dailyCapMin));
  return { low, high };
}

/** "10–21", or "21" when both ends are the same. */
export const rangeText = (low: number, high: number) => (low < high ? `${low}–${high}` : String(high));
