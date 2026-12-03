import { EXERCISE_IDS, isTimed } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import type { DayLog } from '@/screentime/types';

/** "Good morning" before noon, "Good afternoon" to 6 pm, "Good evening" to 11 pm, then "Still up?". */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 23) return 'Good evening';
  return 'Still up?';
}

const DAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface WeekPoint {
  /** One letter for the axis: M, T, W… */
  label: string;
  value: number;
  today: boolean;
}

/**
 * Minutes used in the blocked apps on each of the last 7 days, oldest first, from the screen
 * time day logs (newest first, possibly with gaps). A day with no log is 0.
 */
export function weekUsage(days: DayLog[], now = Date.now()): WeekPoint[] {
  const byDay = new Map(days.map((d) => [d.day, d.usedMin]));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    return { label: DAY_LETTER[d.getDay()], value: Math.max(0, byDay.get(key(d)) ?? 0), today: i === 6 };
  });
}

/** Counted reps (push-ups, crunches, pull-ups) on each of the last 7 days, oldest first. */
export function weekReps(totals: { day: Date; byExercise: Record<Exercise, number> }[]): WeekPoint[] {
  return totals.map((t, i) => ({
    label: DAY_LETTER[t.day.getDay()],
    value: EXERCISE_IDS.filter((e) => !isTimed(e)).reduce((s, e) => s + t.byExercise[e], 0),
    today: i === totals.length - 1,
  }));
}

export interface Share {
  exercise: Exercise;
  sets: number;
  /** 0–1 of all sets. */
  part: number;
}

/** Sets per exercise, largest first, only those done. */
export function setShares(rows: { exercise: Exercise }[]): Share[] {
  const total = rows.length;
  if (total === 0) return [];
  return EXERCISE_IDS.map((exercise) => {
    const sets = rows.filter((r) => r.exercise === exercise).length;
    return { exercise, sets, part: sets / total };
  })
    .filter((s) => s.sets > 0)
    .sort((a, b) => b.sets - a.sets);
}

/** Minutes of workout focus that ended today, rounded. */
export function focusMinutes(log: DayLog | null | undefined): number {
  return Math.round((log?.focuses ?? []).reduce((s, f) => s + Math.max(0, f.to - f.from), 0) / 60_000);
}
