/// <reference types="jest" />
/**
 * The reward table the app promises (Earn screen, plan): each case run through the real earning
 * code, one set after another on the same day, so the ladder and the day's most apply as in use.
 */
import type { SessionSummary } from '@/engine/session';
import { freshDay } from '../decide';
import { earnFromSet } from '../earn';
import type { DayLog } from '../types';
import { london, rules, T } from './helpers';

const NOW = T(london, '2026-11-18 12:00');
const base: SessionSummary = {
  startedAt: 0,
  endedAt: 60_000,
  activeMs: 60_000,
  endReason: 'user',
  reps: [],
  misses: [],
  totalReps: 0,
  cleanReps: 0,
  faultCounts: {},
  missCounts: {},
  avgRepMs: null,
  avgScore: null,
  bestCleanStreak: 0,
  pauses: 0,
};
const reps = (exercise: SessionSummary['exercise'], total: number, clean = total): SessionSummary => ({
  ...base,
  exercise,
  totalReps: total,
  cleanReps: clean,
});
const hold = (exercise: 'plank' | 'sidePlank', goodMs: number): SessionSummary => ({
  ...base,
  exercise,
  hold: { variant: 'forearm', goodMs, totalMs: goodMs, longestMs: goodMs, breaks: 0, faultMs: {}, headDownMs: 0, formPct: 1 },
});
const r = rules();
/** Minutes one set opens on a fresh day. */
const first = (s: SessionSummary) => earnFromSet(london, r, freshDay(london, NOW), { summary: s, sessionId: 's', demo: false }, NOW).minutes;

describe('the first hour, in each exercise', () => {
  test.each([
    ['9 push-ups (one short)', reps('pushup', 9), 0],
    ['10 push-ups', reps('pushup', 10), 60],
    ['12 push-ups, 4 flagged (10 PE)', reps('pushup', 12, 8), 60],
    ['4 pull-ups', reps('pullup', 4), 60],
    ['25 crunches', reps('crunch', 25), 60],
    ['60 s plank', hold('plank', 60_000), 60],
    ['30 s side plank (5 PE)', hold('sidePlank', 30_000), 0],
    ['30 push-ups (the first two hours)', reps('pushup', 30), 120],
  ])('%s: %i min', (_name, s, minutes) => {
    expect(first(s)).toBe(minutes);
  });
});

describe('a day of sets', () => {
  test('sets of 20 push-ups: an hour, an hour, then three sets for the third, two more for the fourth', () => {
    let log: DayLog = freshDay(london, NOW);
    const earned: number[] = [];
    for (let i = 0; i < 9; i++) {
      const res = earnFromSet(london, r, log, { summary: reps('pushup', 20), sessionId: `s${i}`, demo: false }, NOW + i * 60_000);
      earned.push(res.minutes);
      log = res.log;
    }
    // Totals 20, 40, 60, 80, 100, 120, 140, 160: steps at 10, 30, 70 and 150 push-ups.
    expect(earned).toEqual([60, 60, 0, 60, 0, 0, 0, 60, 0]);
    expect(log.earnedMin).toBe(240);
  });

  test('two sets of 10 pay the same as one of 20', () => {
    const one = first(reps('pushup', 20));
    const a = earnFromSet(london, r, freshDay(london, NOW), { summary: reps('pushup', 10), sessionId: 'a', demo: false }, NOW);
    const b = earnFromSet(london, r, a.log, { summary: reps('pushup', 10), sessionId: 'b', demo: false }, NOW);
    expect(a.minutes + b.minutes).toBe(one);
  });

  test('demo sets and the same set twice earn nothing', () => {
    const log = freshDay(london, NOW);
    expect(earnFromSet(london, r, log, { summary: reps('pushup', 20), sessionId: 'd', demo: true }, NOW).minutes).toBe(0);
    const once = earnFromSet(london, r, log, { summary: reps('pushup', 20), sessionId: 's', demo: false }, NOW);
    expect(earnFromSet(london, r, once.log, { summary: reps('pushup', 20), sessionId: 's', demo: false }, NOW).minutes).toBe(0);
  });
});
