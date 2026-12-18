/// <reference types="jest" />
/** Living light's Today dial: where the locks and now sit round the day, and what it says. */
import { decide } from '@/screentime/decide';
import { dayBudget } from '@/screentime/summary';
import type { DayLog, Focus } from '@/screentime/types';
import { london, lock, rules, T } from '@/screentime/__tests__/helpers';
import { dayDial } from '../dayDial';

const day = (usedMin = 0, earnedMin = 0, earnedUsedMin = 0): DayLog => ({ day: '2026-12-18', usedMin, earnedMin, earnedUsedMin, grants: [], unlocks: [] });
const r = rules({ dailyLimitMin: 30, lockTimes: [lock({ name: 'Sleep', start: '22:00', end: '07:00' }), lock({ name: 'Work', start: '09:00', end: '17:00' })] });

function dial(log: DayLog, now: number, focus: Focus | null = null) {
  const d = decide(london, r, log, now, focus);
  return dayDial(london, r, d, dayBudget(r, log)!, now);
}

describe('today dial', () => {
  test('locks and now as fractions of the day, midnight at 0', () => {
    const x = dial(day(), T(london, '2026-12-18 10:12'));
    expect(x.nowF).toBeCloseTo(612 / 1440, 5);
    expect(x.locks.map(([a, b]) => [a * 24, b * 24])).toEqual([
      [0, 7],
      [9, 17],
      [22, 24],
    ]);
    expect(x.names).toEqual(['Sleep', 'Work']);
  });

  test('during a lock: when it opens, and the lock after it', () => {
    const x = dial(day(), T(london, '2026-12-18 10:12'));
    expect(x.line).toBe('Opens at 17:00, then Sleep locks at 22:00.');
    expect(x.sub).toBe('to use while it’s open');
  });

  test('open: until the next lock, and how much is used', () => {
    const x = dial(day(20, 15, 2), T(london, '2026-12-18 18:40'));
    expect(x.line).toBe('Open till Sleep at 22:00. 22 min of 45 min used.');
  });

  test('open on earned time says so', () => {
    const x = dial(day(30, 15, 5), T(london, '2026-12-18 18:40'));
    expect(x.line).toBe('On earned time now. Open till Sleep at 22:00. 35 min of 45 min used.');
  });

  test('in the Sleep lock late at night it opens tomorrow', () => {
    const x = dial(day(), T(london, '2026-12-18 23:10'));
    expect(x.line).toBe('Opens tomorrow at 07:00.');
  });

  test('after the last lock has started, no more locks today', () => {
    const solo = rules({ dailyLimitMin: 30, lockTimes: [lock({ name: 'Work', start: '09:00', end: '17:00' })] });
    const now = T(london, '2026-12-18 19:00');
    const x = dayDial(london, solo, decide(london, solo, day(), now), dayBudget(solo, day())!, now);
    expect(x.line).toBe('No more locks today. None used yet.');
  });

  test('used up', () => {
    const x = dial(day(30), T(london, '2026-12-18 18:40'));
    expect(x.line.startsWith("Today's time is used up.")).toBe(true);
    expect(x.sub).toBe('left today');
  });

  test('a running focus shows as a locked stretch from now to its end', () => {
    const now = T(london, '2026-12-18 18:00');
    const focus: Focus = { kind: 'timed', startedAt: now - 60_000, until: now + 25 * 60_000, strict: false };
    const x = dial(day(), now, focus);
    expect(x.names).toEqual(['Sleep', 'Work', 'Focus']);
    const [a, b] = x.locks[x.locks.length - 1];
    expect(a * 1440).toBeCloseTo(18 * 60, 5);
    expect(b * 1440).toBeCloseTo(18 * 60 + 25, 5);
    expect(x.line).toBe('Opens when focus ends at 18:25, then Sleep locks at 22:00.');
  });

  test('nothing locks today: no lock names', () => {
    const none = rules({ dailyLimitMin: 30, lockTimes: [] });
    const now = T(london, '2026-12-18 12:00');
    const x = dayDial(london, none, decide(london, none, day(), now), dayBudget(none, day())!, now);
    expect(x.locks).toEqual([]);
    expect(x.names).toEqual([]);
  });
});
