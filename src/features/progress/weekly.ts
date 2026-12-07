import { weekStart, weekStreak } from '@/fitness/goal';
import { isTimed } from '@/engine/exercises';
import type { DayLog } from '@/screentime/types';
import type { SessionRow } from '@/storage/history';

/**
 * The week, in the app's own terms: the weekly streak as "week 3, 2 of 3 days", the hours given back
 * against the phone time someone started with, and Monday's look back at the week before.
 */

const DAY = 86_400_000;

/** Monday 00:00 `weeksAgo` weeks back, safe across clock changes. */
function mondayOf(weeksAgo: number, now: number): number {
  const d = new Date(weekStart(now));
  d.setDate(d.getDate() - weeksAgo * 7);
  return d.getTime();
}

/** Days left in this week, today included (Monday 7 … Sunday 1). */
export function daysLeftInWeek(now = Date.now()): number {
  return 7 - ((new Date(now).getDay() + 6) % 7);
}

export interface WeekStanding {
  /** The week of the streak this one is: the weeks met in a row before it, plus this one. */
  week: number;
  /** Workout days so far this week. */
  days: number;
  target: number;
  /** Which days of this week (Monday first) had a set. */
  dayFlags: boolean[];
  met: boolean;
  /** Every day left is needed to reach the target (and a streak is at stake). */
  atRisk: boolean;
  /** Not reachable any more this week. */
  missed: boolean;
  best: number;
}

/** Where this week stands, from the start times of saved sets. */
export function weekStanding(starts: number[], target: number, now = Date.now()): WeekStanding {
  const from = weekStart(now);
  const s = weekStreak(
    starts.map((startedAt) => ({ startedAt })),
    target,
    now,
  );
  const dayFlags = Array.from({ length: 7 }, () => false);
  for (const t of starts) if (t >= from && t <= now) dayFlags[(new Date(t).getDay() + 6) % 7] = true;
  const days = dayFlags.filter(Boolean).length;
  const met = days >= target;
  const need = Math.max(0, target - days);
  const left = daysLeftInWeek(now);
  // A set today already counts: what's left needs only the days after today.
  const today = dayFlags[(new Date(now).getDay() + 6) % 7];
  const open = today ? left - 1 : left;
  const before = s.thisWeekMet ? s.current - 1 : s.current;
  return {
    week: before + 1,
    days,
    target,
    dayFlags,
    met,
    atRisk: !met && need > 0 && need === open && before > 0,
    missed: !met && need > open,
    best: s.best,
  };
}

/** One line for the week, near the top of Today. */
export function standingText(w: WeekStanding): string {
  if (w.met) return w.week > 1 ? `Week ${w.week} of your streak is done. Anything more is a bonus.` : 'This week is done. Keep it going next week.';
  if (w.missed) return w.best > 0 ? `This week won't reach ${w.target} days. Any set still counts.` : `Any set this week still counts.`;
  const need = w.target - w.days;
  if (w.atRisk)
    return need === 1
      ? `Your ${w.week - 1}-week streak needs one more workout day, and only one is left this week.`
      : `Your ${w.week - 1}-week streak needs a set on every day left this week.`;
  return `${need} more ${need === 1 ? 'day' : 'days'} this week${w.week > 1 ? ` to make it ${w.week} weeks in a row` : ' to start a streak'}.`;
}

/**
 * Time given back: for each day protected (a day log exists), the phone time someone said they used
 * a day before, less the time spent in the blocked apps. Days before setup aren't counted.
 */
export function hoursBack(
  days: Pick<DayLog, 'day' | 'usedMin'>[],
  phoneHours: number,
  keys: string[],
): { days: number; usedMin: number; backMin: number } {
  const want = new Set(keys);
  const inSpan = days.filter((d) => want.has(d.day));
  const usedMin = inSpan.reduce((n, d) => n + Math.max(0, d.usedMin), 0);
  const backMin = inSpan.reduce((n, d) => n + Math.max(0, phoneHours * 60 - Math.max(0, d.usedMin)), 0);
  return { days: inSpan.length, usedMin, backMin };
}

/** The keys of the last `span` days, today included. */
export function lastDays(span: number, now = Date.now()): string[] {
  return Array.from({ length: span }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    return localKey(d);
  });
}

/** "YYYY-MM-DD" in local time, as day logs are keyed. */
export function localKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface WeekTotals {
  sets: number;
  reps: number;
  holdMs: number;
  days: number;
  /** The day with the most work (reps, then hold time), Monday first; null with no sets. */
  bestDay: number | null;
}

function totals(rows: Pick<SessionRow, 'startedAt' | 'exercise' | 'totalReps' | 'holdMs'>[], from: number, to: number): WeekTotals {
  const inWeek = rows.filter((r) => r.startedAt >= from && r.startedAt < to);
  const per = Array.from({ length: 7 }, () => ({ reps: 0, holdMs: 0, any: false }));
  for (const r of inWeek) {
    const d = per[(new Date(r.startedAt).getDay() + 6) % 7];
    d.any = true;
    if (isTimed(r.exercise)) d.holdMs += r.holdMs;
    else d.reps += r.totalReps;
  }
  let bestDay: number | null = null;
  per.forEach((d, i) => {
    if (!d.any) return;
    const b = bestDay === null ? null : per[bestDay];
    if (!b || d.reps > b.reps || (d.reps === b.reps && d.holdMs > b.holdMs)) bestDay = i;
  });
  return {
    sets: inWeek.length,
    reps: per.reduce((n, d) => n + d.reps, 0),
    holdMs: per.reduce((n, d) => n + d.holdMs, 0),
    days: per.filter((d) => d.any).length,
    bestDay,
  };
}

export interface WeekReview {
  /** Monday 00:00 of the week looked back on (the key for "seen"). */
  week: number;
  last: WeekTotals;
  before: WeekTotals;
  target: number;
  /** One thing to change this week, in a line. */
  tweak: string;
}

/**
 * Monday's look back at last week (against the week before), for the first days of a new week.
 * Null with no sets last week, or later in the week.
 */
export function weekReview(
  rows: Pick<SessionRow, 'startedAt' | 'exercise' | 'totalReps' | 'holdMs'>[],
  target: number,
  now = Date.now(),
): WeekReview | null {
  // Monday and Tuesday: after that it's old news.
  if (now - weekStart(now) >= 2 * DAY + 3_600_000) return null;
  const thisMon = mondayOf(0, now);
  const lastMon = mondayOf(1, now);
  const last = totals(rows, lastMon, thisMon);
  if (last.sets === 0) return null;
  const before = totals(rows, mondayOf(2, now), lastMon);
  const tweak =
    last.days < target
      ? `Last week had ${last.days} of your ${target} days. Pick the days now: a set at the same time each day is easiest to keep.`
      : last.reps > 0 && before.reps > 0 && last.reps < before.reps * 0.8
        ? 'Fewer reps than the week before. A lighter week is fine; this week, aim to get back to where you were.'
        : last.days >= 5
          ? 'Lots of days last week. Keep one easy day to rest, and you will come back stronger.'
          : 'A good week. This week, add one rep (or five seconds) to your usual set.';
  return { week: lastMon, last, before, target, tweak };
}
