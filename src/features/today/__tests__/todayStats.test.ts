/// <reference types="jest" />
/** The numbers behind the Today tab: greeting, the week's charts, sets by exercise, focus time. */
import { focusMinutes, greeting, setShares, weekReps, weekUsage } from '../todayStats';

const log = (day: string, usedMin: number) => ({ day, usedMin, earnedMin: 0, earnedUsedMin: 0, grants: [], unlocks: [] });

describe('today stats', () => {
  test('greeting by hour', () => {
    expect([greeting(7), greeting(13), greeting(19), greeting(2)]).toEqual(['Good morning', 'Good afternoon', 'Good evening', 'Still up?']);
  });

  test('a week of screen time, oldest first, missing days as 0', () => {
    const now = new Date(2026, 10, 30, 15).getTime(); // Monday 30 Nov
    const w = weekUsage([log('2026-11-30', 40), log('2026-11-28', 95)], now);
    expect(w.map((p) => p.label)).toEqual(['T', 'W', 'T', 'F', 'S', 'S', 'M']);
    expect(w.map((p) => p.value)).toEqual([0, 0, 0, 0, 95, 0, 40]);
    expect(w[6].today).toBe(true);
  });

  test('reps per day count only counted exercises', () => {
    const day = new Date(2026, 10, 30);
    const byExercise = { pushup: 20, squat: 0, crunch: 10, pullup: 5, plank: 60_000, sidePlank: 30_000, backflip: 0 };
    expect(weekReps([{ day, byExercise }])[0]).toMatchObject({ value: 35, today: true });
  });

  test('sets by exercise, largest first', () => {
    const s = setShares([{ exercise: 'plank' }, { exercise: 'pushup' }, { exercise: 'pushup' }, { exercise: 'pushup' }]);
    expect(s.map((x) => [x.exercise, x.sets])).toEqual([
      ['pushup', 3],
      ['plank', 1],
    ]);
    expect(s[0].part).toBeCloseTo(0.75);
    expect(setShares([])).toEqual([]);
  });

  test('focus minutes add up', () => {
    expect(focusMinutes({ ...log('2026-11-30', 0), focuses: [{ from: 0, to: 25 * 60_000, outcome: 'completed' as const }] })).toBe(25);
    expect(focusMinutes(null)).toBe(0);
  });
});
