/// <reference types="jest" />
/** Weekly and monthly stats: calendar ranges, totals, the best day and run, screen time. */
import type { SessionRow } from '@/storage/history';
import type { DayLog } from '@/screentime/types';
import { change, dayRange, periodRange, periodStats } from '../stats';

// Wednesday 18 November 2026, noon, local time.
const NOW = new Date(2026, 10, 18, 12, 0).getTime();
const at = (m: number, d: number, h = 9) => new Date(2026, m, d, h, 0).getTime();
let n = 0;
const set = (startedAt: number, exercise: SessionRow['exercise'], amount: number): SessionRow => ({
  id: `s${++n}`,
  exercise,
  startedAt,
  endedAt: startedAt + 60_000,
  holdMs: exercise === 'plank' || exercise === 'sidePlank' ? amount : 0,
  totalReps: exercise === 'plank' || exercise === 'sidePlank' ? 0 : amount,
  cleanReps: exercise === 'plank' || exercise === 'sidePlank' ? 0 : amount,
  activeMs: 60_000,
  endReason: 'user',
});

describe('periods', () => {
  it('a week runs Monday to Sunday, and steps back a week at a time', () => {
    const w = periodRange('week', 0, NOW);
    expect(w.title).toBe('This week');
    expect(w.days[0]).toEqual(new Date(2026, 10, 16));
    expect(w.days).toHaveLength(7);
    expect(periodRange('week', 1, NOW).title).toBe('Last week');
    expect(periodRange('week', 2, NOW).title).toBe('2 – 8 Nov');
    expect(periodRange('week', 3, NOW).title).toBe('26 Oct – 1 Nov');
  });

  it('a month is the calendar month, named once it is past', () => {
    const m = periodRange('month', 0, NOW);
    expect(m.title).toBe('This month');
    expect(m.days).toHaveLength(30);
    expect(periodRange('month', 1, NOW)).toMatchObject({ title: 'October' });
    expect(periodRange('month', 1, NOW).days).toHaveLength(31);
    expect(periodRange('month', 11, NOW).title).toBe('December 2025');
  });
});

describe('totals', () => {
  const rows = [
    set(at(10, 16), 'pushup', 20),
    set(at(10, 16, 18), 'plank', 60_000),
    set(at(10, 17), 'pushup', 30),
    set(at(10, 17), 'crunch', 25),
    set(at(10, 18), 'pullup', 6),
    // Last week and next month: outside this week.
    set(at(10, 12), 'pushup', 99),
    set(at(11, 2), 'pushup', 99),
  ];
  const week = periodStats(rows, periodRange('week', 0, NOW), null, [], NOW);

  it('counts only the period: sets, reps, plank time and active days', () => {
    expect(week).toMatchObject({ sets: 5, reps: 81, holdMs: 60_000, activeDays: 3, daysSoFar: 3, bestRun: 3 });
  });

  it('per exercise: sets, the total and the best set, most-done first', () => {
    expect(week.byExercise[0]).toEqual({ exercise: 'pushup', sets: 2, amount: 50, best: 30 });
    expect(week.byExercise.find((e) => e.exercise === 'plank')).toEqual({ exercise: 'plank', sets: 1, amount: 60_000, best: 60_000 });
  });

  it('the best day is the one with the most reps', () => {
    expect(week.bestDay?.day).toEqual(new Date(2026, 10, 17));
    expect(week.bestDay?.reps).toBe(55);
  });

  it('days after today are marked, and today is known', () => {
    expect(week.byDay.filter((d) => d.future)).toHaveLength(4);
    expect(week.byDay[2].today).toBe(true);
  });

  it('calories need body details', () => {
    expect(week.kcal).toBe(0);
    const withBody = periodStats(rows, periodRange('week', 0, NOW), { weightKg: 75, heightCm: 175, sex: 'male' }, [], NOW);
    expect(withBody.kcal).toBeGreaterThan(0);
  });

  it('an empty period', () => {
    const empty = periodStats([], periodRange('week', 0, NOW), null, [], NOW);
    expect(empty).toMatchObject({ sets: 0, activeDays: 0, bestRun: 0, bestDay: null, screen: null });
  });
});

describe('screen time', () => {
  const log = (day: string, usedMin: number, earnedMin = 0): DayLog => ({ day, usedMin, earnedMin, earnedUsedMin: 0, grants: [], unlocks: [] });

  it('totals and a daily average over the days with a log', () => {
    const s = periodStats([], periodRange('week', 0, NOW), null, [log('2026-11-16', 40), log('2026-11-17', 80, 60), log('2026-11-10', 999)], NOW);
    expect(s.screen).toMatchObject({ usedMin: 120, earnedMin: 60, avgUsedMin: 60, days: 2, onPlanDays: null, finishedDays: 2 });
    expect(s.byDay[0].usedMin).toBe(40);
    expect(s.byDay[5].usedMin).toBeNull();
  });

  it('days on plan count earned time as allowed, and leave today out', () => {
    // Limit 60: Mon 40 (on plan), Tue 80 with 30 earned (on plan), today Wed 200 (not over yet).
    const logs = [log('2026-11-16', 40), log('2026-11-17', 80, 30), log('2026-11-18', 200)];
    const s = periodStats([], periodRange('week', 0, NOW), null, logs, NOW, 60);
    expect(s.screen).toMatchObject({ onPlanDays: 2, finishedDays: 2, usedMin: 320 });
    // Tue 80 with only 10 earned went over.
    const over = periodStats([], periodRange('week', 0, NOW), null, [log('2026-11-16', 40), log('2026-11-17', 80, 10)], NOW, 60);
    expect(over.screen?.onPlanDays).toBe(1);
  });

  it('lightest and heaviest day, once there are two different finished days', () => {
    const s = periodStats([], periodRange('week', 0, NOW), null, [log('2026-11-16', 40), log('2026-11-17', 95), log('2026-11-18', 5)], NOW);
    expect(s.screen?.lightest).toEqual({ day: new Date(2026, 10, 16), usedMin: 40 });
    expect(s.screen?.heaviest).toEqual({ day: new Date(2026, 10, 17), usedMin: 95 });
    const one = periodStats([], periodRange('week', 0, NOW), null, [log('2026-11-16', 40)], NOW);
    expect(one.screen?.lightest).toBeNull();
  });

  it('a single day: yesterday', () => {
    const y = dayRange(new Date(2026, 10, 17));
    const s = periodStats([set(at(10, 17), 'pushup', 20), set(at(10, 16), 'pushup', 5)], y, null, [log('2026-11-17', 80, 30)], NOW);
    expect(s).toMatchObject({ reps: 20, sets: 1, screen: { usedMin: 80, earnedMin: 30 } });
  });
});

describe('change from the last period', () => {
  it('a whole percent, or nothing to compare with', () => {
    expect(change(120, 100)).toBe(20);
    expect(change(50, 100)).toBe(-50);
    expect(change(10, 0)).toBeNull();
  });
});
