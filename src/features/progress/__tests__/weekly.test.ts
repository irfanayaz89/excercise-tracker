/// <reference types="jest" />
/**
 * The week: which week of the streak it is and what keeps it, the hours given back against the
 * phone time someone started with, and Monday's look back at last week.
 */
import { daysLeftInWeek, hoursBack, lastDays, localKey, standingText, weekReview, weekStanding } from '../weekly';

/** Local time on a day of December 2026 (Monday is the 7th). */
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();
/** The same, in November (Monday the 23rd and 30th). */
const nov = (day: number, hour = 12) => new Date(2026, 10, day, hour).getTime();

describe('the weekly streak', () => {
  it('counts days this week and which week of the streak it is', () => {
    // Two weeks before met (3 days each), this week 2 of 3 so far, on Wednesday.
    const starts = [nov(23), nov(24), nov(25), nov(30), at(1), at(2), at(7), at(8)];
    const w = weekStanding(starts, 3, at(9));
    expect(w).toMatchObject({ week: 3, days: 2, target: 3, met: false, atRisk: false, missed: false });
    expect(w.dayFlags).toEqual([true, true, false, false, false, false, false]);
    expect(standingText(w)).toBe('1 more day this week to make it 3 weeks in a row.');
  });

  it('at risk when every day left is needed, missed when there are too few, done when met', () => {
    const before = [nov(30), at(1), at(2)];
    // Saturday with 1 of 3: needs Saturday and Sunday.
    const risk = weekStanding([...before, at(7)], 3, at(12));
    expect(risk).toMatchObject({ atRisk: true, missed: false });
    expect(standingText(risk)).toContain('every day left');
    // Sunday with 1 of 3: can't be done.
    expect(weekStanding([...before, at(7)], 3, at(13))).toMatchObject({ missed: true, atRisk: false });
    const met = weekStanding([...before, at(7), at(8), at(9)], 3, at(9, 18));
    expect(met).toMatchObject({ met: true, week: 2 });
    expect(standingText(met)).toContain('Week 2');
  });

  it('a set today counts towards what is left', () => {
    expect(daysLeftInWeek(at(7))).toBe(7);
    expect(daysLeftInWeek(at(13))).toBe(1);
    // Saturday, a set today, 2 of 3: Sunday alone is left, and it's needed.
    expect(weekStanding([nov(30), at(1), at(2), at(7), at(12)], 3, at(12, 20))).toMatchObject({ atRisk: true });
  });
});

describe('hours back', () => {
  it('counts only days with a log, never below zero a day', () => {
    const days = [
      { day: localKey(new Date(at(9))), usedMin: 60 },
      { day: localKey(new Date(at(8))), usedMin: 300 },
      { day: localKey(new Date(at(1))), usedMin: 0 },
    ];
    expect(hoursBack(days, 4, lastDays(7, at(9)))).toEqual({ days: 2, usedMin: 360, backMin: 180 });
  });
});

describe("Monday's review", () => {
  const row = (t: number, reps: number, exercise: 'pushup' | 'plank' = 'pushup', holdMs = 0) => ({
    startedAt: t,
    exercise,
    totalReps: reps,
    holdMs,
  });

  it('looks back at last week on Monday and Tuesday only', () => {
    const rows = [row(at(1), 20), row(at(3), 30), row(at(3, 18), 0, 'plank', 60_000)];
    const r = weekReview(rows, 3, at(7, 9));
    expect(r).toMatchObject({ last: { sets: 3, reps: 50, holdMs: 60_000, days: 2, bestDay: 3 }, before: { sets: 0 } });
    expect(r?.tweak).toContain('2 of your 3 days');
    expect(weekReview(rows, 3, at(9, 9))).toBeNull();
    // Nothing last week: nothing to review.
    expect(weekReview([row(at(7), 10)], 3, at(8))).toBeNull();
  });
});
