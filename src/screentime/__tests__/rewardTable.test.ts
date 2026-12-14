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

describe('the first 30 min, in each exercise', () => {
  test.each([
    ['14 push-ups (one short)', 0, reps('pushup', 14)],
    ['15 push-ups', 30, reps('pushup', 15)],
    ['18 push-ups, 6 flagged (15 PE)', 30, reps('pushup', 18, 12)],
    ['6 pull-ups', 30, reps('pullup', 6)],
    ['38 crunches', 30, reps('crunch', 38)],
    ['90 s plank', 30, hold('plank', 90_000)],
    ['60 s side plank (10 PE)', 0, hold('sidePlank', 60_000)],
    ['45 push-ups (the first two steps)', 60, reps('pushup', 45)],
  ])('%s: %i min', (_name, minutes, s) => {
    expect(first(s)).toBe(minutes);
  });
});

describe('a day of sets', () => {
  test('sets of 20 push-ups: 30 min, then two sets for the next 30, three for the last, then the day’s most', () => {
    let log: DayLog = freshDay(london, NOW);
    const earned: number[] = [];
    for (let i = 0; i < 7; i++) {
      const res = earnFromSet(london, r, log, { summary: reps('pushup', 20), sessionId: `s${i}`, demo: false }, NOW + i * 60_000);
      earned.push(res.minutes);
      log = res.log;
    }
    // Totals 20, 40, 60, 80, 100, 120, 140: steps at 15, 45 and 105 push-ups, then the most (1 h 30 min).
    expect(earned).toEqual([30, 0, 30, 0, 0, 30, 0]);
    expect(log.earnedMin).toBe(90);
  });

  test('two sets of 10 pay the same as one of 20', () => {
    const one = first(reps('pushup', 20));
    expect(one).toBe(30);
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
