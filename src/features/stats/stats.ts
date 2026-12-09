import { EXERCISE_IDS, isTimed } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { setKcal, type ExerciseBody } from '@/fitness/energy';
import { weekStart } from '@/fitness/goal';
import type { DayLog } from '@/screentime/types';
import type { SessionRow } from '@/storage/history';

/**
 * Weekly and monthly stats: a calendar week (Monday to Sunday) or month, stepped back with
 * `offset` (0 = this one). Pure, so the Stats screen and its tests agree.
 */
export type Period = 'week' | 'month';

export interface Range {
  period: Period | 'day';
  from: number;
  /** Exclusive: the first moment after the period. */
  to: number;
  /** "This week", "Last week", "17 – 23 Nov"; "This month", "October 2026". */
  title: string;
  /** Each local day of the period, at midnight. */
  days: Date[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function periodRange(period: Period, offset: number, now = Date.now()): Range {
  if (period === 'week') {
    const start = new Date(weekStart(now));
    start.setDate(start.getDate() - offset * 7);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    const last = days[6];
    const span =
      start.getMonth() === last.getMonth()
        ? `${start.getDate()} – ${last.getDate()} ${MONTHS[last.getMonth()]}`
        : `${start.getDate()} ${MONTHS[start.getMonth()]} – ${last.getDate()} ${MONTHS[last.getMonth()]}`;
    const title = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : span;
    return { period, from: start.getTime(), to: end.getTime(), title, days };
  }
  const n = new Date(now);
  const start = new Date(n.getFullYear(), n.getMonth() - offset, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  const count = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  const days = Array.from({ length: count }, (_, i) => new Date(start.getFullYear(), start.getMonth(), i + 1));
  const sameYear = start.getFullYear() === n.getFullYear();
  const title =
    offset === 0 ? 'This month' : `${MONTHS_LONG[start.getMonth()]}${sameYear ? '' : ` ${start.getFullYear()}`}`;
  return { period, from: start.getTime(), to: end.getTime(), title, days };
}

/** One local day as a range (for "Yesterday"). */
export function dayRange(day: Date): Range {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return { period: 'day', from: start.getTime(), to: end.getTime(), title: start.toDateString(), days: [start] };
}

/** A day's screen time, for the lightest and heaviest day. */
export interface ScreenDay {
  day: Date;
  usedMin: number;
}

export interface DayStat {
  day: Date;
  /** Counted reps (push-ups, pull-ups, crunches). */
  reps: number;
  /** Time in good form, planks and side planks. */
  holdMs: number;
  sets: number;
  kcal: number;
  /** Minutes in the blocked apps, and minutes earned (null with no screen time log that day). */
  usedMin: number | null;
  earnedMin: number | null;
  /** After today: nothing yet to show. */
  future: boolean;
  today: boolean;
}

export interface ExerciseStat {
  exercise: Exercise;
  sets: number;
  /** Reps for counted exercises, milliseconds in good form for timed ones. */
  amount: number;
  /** The best single set in the period, in the same unit. */
  best: number;
}

export interface PeriodStats {
  sets: number;
  reps: number;
  holdMs: number;
  kcal: number;
  activeDays: number;
  /** Days of the period so far (all of them for a past period). */
  daysSoFar: number;
  /** Longest run of days in a row with a set, within the period. */
  bestRun: number;
  byDay: DayStat[];
  byExercise: ExerciseStat[];
  /** The day with the most reps (or plank time when no reps), or null with no sets. */
  bestDay: DayStat | null;
  /** Screen time over the days that have a log: total used and earned, and the daily average used. */
  screen: {
    usedMin: number;
    earnedMin: number;
    avgUsedMin: number;
    days: number;
    /** Finished days (not today) that stayed within the free time plus what was earned; null without a daily limit. */
    onPlanDays: number | null;
    /** Finished days with a log: the denominator for onPlanDays. */
    finishedDays: number;
    /** The finished days with the least and most use (null until there are two to compare). */
    lightest: ScreenDay | null;
    heaviest: ScreenDay | null;
  } | null;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function periodStats(
  rows: SessionRow[],
  range: Range,
  body: ExerciseBody | null,
  screenDays: DayLog[] = [],
  now = Date.now(),
  /** The daily limit (free minutes), for "days on plan". */
  limitMin: number | null = null,
): PeriodStats {
  const inRange = rows.filter((r) => r.startedAt >= range.from && r.startedAt < range.to);
  const todayKey = dayKey(new Date(now));
  const logs = new Map(screenDays.map((d) => [d.day, d]));

  const byDay: DayStat[] = range.days.map((day) => {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
    const sets = inRange.filter((r) => r.startedAt >= day.getTime() && r.startedAt < next);
    const log = logs.get(dayKey(day));
    return {
      day,
      reps: sets.filter((r) => !isTimed(r.exercise)).reduce((s, r) => s + r.totalReps, 0),
      holdMs: sets.filter((r) => isTimed(r.exercise)).reduce((s, r) => s + r.holdMs, 0),
      sets: sets.length,
      kcal: body ? Math.round(sets.reduce((s, r) => s + setKcal(r, body).kcal, 0)) : 0,
      usedMin: log ? log.usedMin : null,
      earnedMin: log ? log.earnedMin : null,
      future: day.getTime() > now,
      today: dayKey(day) === todayKey,
    };
  });

  const byExercise: ExerciseStat[] = EXERCISE_IDS.map((exercise) => {
    const sets = inRange.filter((r) => r.exercise === exercise);
    const value = (r: SessionRow) => (isTimed(exercise) ? r.holdMs : r.totalReps);
    return {
      exercise,
      sets: sets.length,
      amount: sets.reduce((s, r) => s + value(r), 0),
      best: sets.reduce((m, r) => Math.max(m, value(r)), 0),
    };
  })
    .filter((e) => e.sets > 0)
    .sort((a, b) => b.sets - a.sets);

  let bestRun = 0;
  let run = 0;
  for (const d of byDay) {
    run = d.sets > 0 ? run + 1 : 0;
    bestRun = Math.max(bestRun, run);
  }

  const active = byDay.filter((d) => d.sets > 0);
  const bestDay = active.reduce<DayStat | null>((best, d) => {
    if (!best) return d;
    return d.reps > best.reps || (d.reps === best.reps && d.holdMs > best.holdMs) ? d : best;
  }, null);

  const logged = byDay.filter((d) => d.usedMin !== null);
  const used = logged.reduce((s, d) => s + (d.usedMin ?? 0), 0);
  // Today isn't over, so it's left out of the day-by-day comparisons.
  const finished = logged.filter((d) => !d.today && !d.future);
  const byUse = [...finished].sort((a, b) => (a.usedMin ?? 0) - (b.usedMin ?? 0));
  const asScreenDay = (d: DayStat | undefined): ScreenDay | null => (d ? { day: d.day, usedMin: Math.round(d.usedMin ?? 0) } : null);
  const twoOrMore = byUse.length >= 2 && (byUse[0].usedMin ?? 0) !== (byUse[byUse.length - 1].usedMin ?? 0);
  return {
    sets: inRange.length,
    reps: byDay.reduce((s, d) => s + d.reps, 0),
    holdMs: byDay.reduce((s, d) => s + d.holdMs, 0),
    kcal: byDay.reduce((s, d) => s + d.kcal, 0),
    activeDays: active.length,
    daysSoFar: byDay.filter((d) => !d.future).length,
    bestRun,
    byDay,
    byExercise,
    bestDay,
    screen: logged.length
      ? {
          usedMin: used,
          earnedMin: logged.reduce((s, d) => s + (d.earnedMin ?? 0), 0),
          avgUsedMin: Math.round(used / logged.length),
          days: logged.length,
          // Earned time is allowed time: using it isn't going over.
          onPlanDays: limitMin === null ? null : finished.filter((d) => (d.usedMin ?? 0) <= limitMin + (d.earnedMin ?? 0) + 0.5).length,
          finishedDays: finished.length,
          lightest: twoOrMore ? asScreenDay(byUse[0]) : null,
          heaviest: twoOrMore ? asScreenDay(byUse[byUse.length - 1]) : null,
        }
      : null,
  };
}

/** Change from the last period, as a whole percent, or null when there's nothing to compare with. */
export function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}
