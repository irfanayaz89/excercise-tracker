/// <reference types="jest" />
/**
 * The daily backflip bonus: the day's first landed flip adds an hour on top of what the set earns,
 * once a day, never for a demo or a screen test, and kept off the ladder so it neither prices nor
 * swallows the next hour a set earns.
 */
import type { SessionSummary } from '@/engine/session';
import { decide, freshDay, ladderMin } from '../decide';
import { earnFromSet } from '../earn';
import { FLIP_BONUS_MIN, flipBonus } from '../flipBonus';
import { HOUR, london, rules, T } from './helpers';

const NOW = T(london, '2026-12-03 12:00');
const set = (exercise: SessionSummary['exercise'], total: number, clean = total): SessionSummary => ({
  startedAt: 0,
  endedAt: 60_000,
  activeMs: 60_000,
  endReason: 'user',
  reps: [],
  misses: [],
  totalReps: total,
  cleanReps: clean,
  faultCounts: {},
  missCounts: {},
  avgRepMs: null,
  avgScore: null,
  bestCleanStreak: 0,
  pauses: 0,
  exercise,
});
const input = (summary: SessionSummary, sessionId = 's1', demo = false) => ({ summary, sessionId, demo, earningEnabled: true });

describe('the daily backflip bonus', () => {
  it('the first landed flip of the day adds an hour, kept apart as a bonus', () => {
    const res = flipBonus(london, freshDay(london, NOW), input(set('backflip', 1)), NOW);
    expect(res.granted).toBe(true);
    expect(res.log.earnedMin).toBe(FLIP_BONUS_MIN);
    expect(res.log.bonusMin).toBe(FLIP_BONUS_MIN);
    expect(ladderMin(res.log)).toBe(0);
    expect(res.log.grants).toHaveLength(1);
    expect(res.log.grants[0]).toMatchObject({ bonus: 'flip', pe: 0, minutes: 60 });
  });

  it('only once a day; again the next day', () => {
    const first = flipBonus(london, freshDay(london, NOW), input(set('backflip', 2)), NOW).log;
    expect(flipBonus(london, first, input(set('backflip', 1), 's2'), NOW + HOUR).granted).toBe(false);
    const tomorrow = T(london, '2026-12-04 09:00');
    const next = flipBonus(london, first, input(set('backflip', 1), 's3'), tomorrow);
    expect(next.granted).toBe(true);
    expect(next.log.day).toBe('2026-12-04');
    expect(next.log.earnedMin).toBe(60);
  });

  it('never for a set with no landed flip, another exercise, a demo or screen test, or with earning off', () => {
    const day = freshDay(london, NOW);
    expect(flipBonus(london, day, input(set('backflip', 0)), NOW).granted).toBe(false);
    expect(flipBonus(london, day, input(set('pullup', 5)), NOW).granted).toBe(false);
    expect(flipBonus(london, day, input(set('backflip', 1), 's1', true), NOW).granted).toBe(false);
    expect(flipBonus(london, day, { ...input(set('backflip', 1)), earningEnabled: false }, NOW).granted).toBe(false);
  });

  it('a flagged flip (deep landing, step out) still earns the bonus', () => {
    expect(flipBonus(london, freshDay(london, NOW), input(set('backflip', 1, 0)), NOW).granted).toBe(true);
  });

  it("doesn't swallow the next hour a set earns, or count towards the day's most", () => {
    const r = rules();
    const withBonus = flipBonus(london, freshDay(london, NOW), input(set('backflip', 1)), NOW).log;
    // 10 push-ups buy the first hour whether or not the bonus came first.
    const after = earnFromSet(london, r, withBonus, { summary: set('pushup', 10), sessionId: 'p1', demo: false }, NOW + 1000);
    expect(after.minutes).toBe(60);
    expect(after.log.earnedMin).toBe(120);
    expect(ladderMin(after.log)).toBe(60);
    // Both hours are there to spend.
    expect(decide(london, r, after.log, NOW + 2000).earnedLeftMin).toBe(120);
  });

  it('backflip sets earn on the ladder too: 3 push-up equivalents a clean flip', () => {
    const res = earnFromSet(london, rules(), freshDay(london, NOW), { summary: set('backflip', 4), sessionId: 'b1', demo: false }, NOW);
    // 4 clean flips = 12 PE, past the first step's 10.
    expect(res.minutes).toBe(60);
  });
});
