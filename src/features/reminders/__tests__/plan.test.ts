/// <reference types="jest" />
/** Reminders: one a day at the chosen time, never on a day already trained, three days ahead at most. */
import type { WeekStanding } from '@/features/progress/weekly';
import { planReminders, REMINDER_DAYS } from '../plan';

/** Local time in December 2026 (Wednesday the 9th, Monday the 14th). */
const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

const standing = (o: Partial<WeekStanding> = {}): WeekStanding => ({
  week: 3,
  days: 1,
  target: 3,
  dayFlags: [true, false, false, false, false, false, false],
  met: false,
  atRisk: false,
  missed: false,
  best: 3,
  ...o,
});

describe('reminders', () => {
  it('one a day at the chosen time, for three days', () => {
    const r = planReminders({ hour: 18, minute: 0, lastSetAt: at(8), standing: standing(), earns: false, now: at(9, 10) });
    expect(r.map((x) => x.at)).toEqual([at(9, 18), at(10, 18), at(11, 18)]);
    expect(r).toHaveLength(REMINDER_DAYS);
  });

  it('none today after a set today, or once the time has passed', () => {
    expect(planReminders({ hour: 18, minute: 0, lastSetAt: at(9, 8), standing: null, earns: false, now: at(9, 10) }).map((x) => x.at)).toEqual([
      at(10, 18),
      at(11, 18),
    ]);
    expect(planReminders({ hour: 7, minute: 0, lastSetAt: null, standing: null, earns: false, now: at(9, 10) })[0].at).toBe(at(10, 7));
  });

  it('says so when the streak needs today; Monday points at the review', () => {
    const r = planReminders({ hour: 18, minute: 0, lastSetAt: null, standing: standing({ atRisk: true, days: 1 }), earns: false, now: at(12, 9) });
    expect(r[0]).toMatchObject({ title: 'Keep your streak' });
    expect(r[0].body).toContain('2-week streak needs 2 more days');
    expect(r[2].body).toContain('last week');
    expect(r[1].title).toBe('Time for a set');
  });
});
