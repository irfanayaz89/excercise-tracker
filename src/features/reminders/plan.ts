import type { WeekStanding } from '@/features/progress/weekly';

/**
 * Which reminders to schedule: one a day at the chosen time, only on days without a set, for the
 * next three days. They're planned again whenever the app opens or a set is saved, so someone who
 * stops opening the app gets three at most, then none: fewer when ignored, never a stream.
 */

export interface Reminder {
  at: number;
  title: string;
  body: string;
}

/** Days ahead a reminder is planned for (today included). */
export const REMINDER_DAYS = 3;

const NUDGES = [
  'A quick set keeps your week going. Two minutes is enough.',
  'Your next set is waiting. Even five clean reps count.',
  'A short set today keeps the habit. The camera does the counting.',
];

export function planReminders({
  hour,
  minute,
  lastSetAt,
  standing,
  earns,
  now = Date.now(),
}: {
  hour: number;
  minute: number;
  /** When the latest set started; null with none. */
  lastSetAt: number | null;
  /** This week so far, for a streak at risk today. */
  standing: WeekStanding | null;
  /** Sets earn screen time (Screen Time is set up). */
  earns: boolean;
  now?: number;
}): Reminder[] {
  const out: Reminder[] = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  for (let d = 0; d < REMINDER_DAYS; d++) {
    const day = new Date(today);
    day.setDate(today.getDate() + d);
    const at = new Date(day);
    at.setHours(hour, minute, 0, 0);
    if (at.getTime() <= now) continue;
    // Trained today already: no reminder today.
    if (d === 0 && lastSetAt !== null && lastSetAt >= today.getTime()) continue;
    const monday = day.getDay() === 1;
    const need = standing ? standing.target - standing.days : 0;
    const body =
      d === 0 && standing?.atRisk
        ? `Your ${standing.week - 1}-week streak needs ${need === 1 ? 'one more day' : `${need} more days`} this week. A set today keeps it.`
        : monday
          ? 'A new week. Your look back at last week is on Today.'
          : earns && d % 2 === 1
            ? 'A set earns your apps back. A few minutes of reps is all it takes.'
            : NUDGES[(day.getDate() + d) % NUDGES.length];
    out.push({ at: at.getTime(), title: d === 0 && standing?.atRisk ? 'Keep your streak' : 'Time for a set', body });
  }
  return out;
}
