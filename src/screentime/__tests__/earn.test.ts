/// <reference types="jest" />
/**
 * Earning time from finished sets: each set's work in push-up equivalents, then the ladder. Once
 * the daily limit is used, 30 min cost 15 push-ups, the next 30 min 30, then 60: the same work
 * whether it's done in one set or several, up to the day's most, and never for a demo.
 */
import type { SessionSummary } from '@/engine/session';
import { freshDay } from '../decide';
import { earnFromSet, FLIPS_EARNING_PER_DAY, ladderFor, setPe, stepPrice, todayLadder } from '../earn';
import { london, rules, T } from './helpers';
import { normalizeRules } from '../rules';
import { workText } from '../summary';

/** A set's work in whole push-up equivalents. */
const minutesFor = (...a: Parameters<typeof setPe>) => Math.floor(setPe(...a) + 1e-9);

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
const reps = (exercise: SessionSummary['exercise'], total: number, clean: number): SessionSummary => ({
  ...base,
  exercise,
  totalReps: total,
  cleanReps: clean,
});
const hold = (exercise: SessionSummary['exercise'], goodMs: number): SessionSummary => ({
  ...base,
  exercise,
  hold: { variant: 'forearm', goodMs, totalMs: goodMs, longestMs: goodMs, breaks: 0, faultMs: {}, headDownMs: 0, formPct: 1 },
});
const r = rules();

describe('work per set, in push-up equivalents', () => {
  it('push-ups: 1 per clean rep, ½ per flagged rep', () => {
    expect(minutesFor(r, reps('pushup', 20, 20))).toBe(20);
    expect(minutesFor(r, reps('pushup', 20, 15))).toBe(17);
    expect(minutesFor(r, reps('pushup', 3, 0))).toBe(1);
  });

  it('pull-ups are worth 2.5 push-ups; crunches 0.4 (a lighter effort class)', () => {
    expect(minutesFor(r, reps('pullup', 4, 4))).toBe(10);
    expect(minutesFor(r, reps('pullup', 5, 4))).toBe(11);
    expect(minutesFor(r, reps('crunch', 30, 30))).toBe(12);
    expect(minutesFor(r, reps('crunch', 10, 6))).toBe(3);
  });

  it('planks and side planks: 1 per 6 s in good form (a 60 s plank ≈ 10 push-ups)', () => {
    expect(minutesFor(r, hold('plank', 60_000))).toBe(10);
    expect(minutesFor(r, hold('plank', 5_999))).toBe(0);
    expect(minutesFor(r, hold('plank', 6_000))).toBe(1);
    expect(minutesFor(r, hold('sidePlank', 45_000))).toBe(7);
  });

  it('a plank seen head-on counts half: the camera cannot see the hips sag', () => {
    expect(minutesFor(r, { ...hold('plank', 60_000), view: 'front' })).toBe(5);
    expect(minutesFor(r, { ...hold('plank', 60_000), view: 'side' })).toBe(10);
  });

  it('older summaries with no exercise are push-ups', () => {
    expect(minutesFor(r, { ...base, totalReps: 5, cleanReps: 5 })).toBe(5);
  });

  it('nothing done is no work', () => {
    expect(minutesFor(r, reps('pushup', 0, 0))).toBe(0);
    expect(minutesFor(r, hold('plank', 0))).toBe(0);
  });
});

describe('the ladder: each step of 30 min takes twice the work of the one before', () => {
  it('a step costs 15, then 30, 60 and 120 push-up equivalents', () => {
    expect(r.earning.stepMin).toBe(30);
    expect([0, 1, 2, 3].map((n) => stepPrice(r, n))).toEqual([15, 30, 60, 120]);
  });

  it('a day’s work climbs the steps, and what is left counts towards the next', () => {
    expect(ladderFor(r, 0)).toEqual({ steps: 0, donePe: 0, pricePe: 15, full: false });
    expect(ladderFor(r, 14)).toEqual({ steps: 0, donePe: 14, pricePe: 15, full: false });
    expect(ladderFor(r, 15)).toEqual({ steps: 1, donePe: 0, pricePe: 30, full: false });
    expect(ladderFor(r, 30)).toEqual({ steps: 1, donePe: 15, pricePe: 30, full: false });
    expect(ladderFor(r, 45)).toEqual({ steps: 2, donePe: 0, pricePe: 60, full: false });
    expect(ladderFor(r, 104)).toEqual({ steps: 2, donePe: 59, pricePe: 60, full: false });
  });

  it('the day’s most (1 h 30 min by default) ends the ladder: 105 push-ups in all', () => {
    expect(r.earning.dailyCapMin).toBe(90);
    expect(ladderFor(r, 104)).toMatchObject({ steps: 2, full: false });
    expect(ladderFor(r, 105)).toEqual({ steps: 3, donePe: 0, pricePe: 0, full: true });
    expect(ladderFor(r, 1000)).toMatchObject({ steps: 3, full: true });
  });

  it('the highest most (2 h) adds a fourth step of 120: 225 push-ups in all', () => {
    const most = rules({ earning: { ...r.earning, dailyCapMin: 120 } });
    expect(ladderFor(most, 105)).toEqual({ steps: 3, donePe: 0, pricePe: 120, full: false });
    expect(ladderFor(most, 224)).toMatchObject({ steps: 3, full: false });
    expect(ladderFor(most, 225)).toEqual({ steps: 4, donePe: 0, pricePe: 0, full: true });
  });

  it('a lower most stops the ladder sooner', () => {
    const two = rules({ earning: { ...r.earning, dailyCapMin: 60 } });
    expect(ladderFor(two, 45)).toMatchObject({ steps: 2, full: true });
  });

  it('a plan’s first step sets the price: Gentle needs 10 push-ups for the first 30 min', () => {
    const gentle = rules({ earning: { ...r.earning, firstStepPe: 10 } });
    expect(ladderFor(gentle, setPe(gentle, reps('pushup', 9, 9)))).toMatchObject({ steps: 0 });
    expect(ladderFor(gentle, setPe(gentle, reps('pushup', 10, 10)))).toMatchObject({ steps: 1, pricePe: 20 });
  });
});

describe('crediting a set', () => {
  const input = (summary: SessionSummary, sessionId = 's1', demo = false) => ({ summary, sessionId, demo });

  it('the first 15 push-ups open 30 min, and the grant records the work', () => {
    const res = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 15, 15)), NOW);
    expect(res).toMatchObject({ minutes: 30, reason: 'earned', capped: false });
    expect(res.ladder).toEqual({ steps: 1, donePe: 0, pricePe: 30, full: false });
    expect(res.log.earnedMin).toBe(30);
    expect(res.log.grants).toEqual([{ id: `s1:${NOW}`, at: NOW, minutes: 30, exercise: 'pushup', sessionId: 's1', pe: 15 }]);
  });

  it('the next 30 min take 30: a smaller set is progress that carries over to the next set', () => {
    const first = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 15, 15), 'a'), NOW);
    const part = earnFromSet(london, r, first.log, input(reps('pushup', 20, 20), 'b'), NOW);
    expect(part).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(part.ladder).toEqual({ steps: 1, donePe: 20, pricePe: 30, full: false });
    expect(todayLadder(r, part.log)).toEqual(part.ladder);
    const rest = earnFromSet(london, r, part.log, input(reps('pushup', 10, 10), 'c'), NOW);
    expect(rest).toMatchObject({ minutes: 30, reason: 'earned' });
    expect(rest.log.earnedMin).toBe(60);
    expect(rest.ladder.pricePe).toBe(60);
  });

  it('one big set climbs several steps at once, the same as small ones', () => {
    const big = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 45, 45)), NOW);
    expect(big).toMatchObject({ minutes: 60, reason: 'earned' });
    expect(big.ladder).toEqual({ steps: 2, donePe: 0, pricePe: 60, full: false });
  });

  it('other exercises climb in push-up equivalents: 38 crunches, a 90 s plank or 6 pull-ups open the first 30 min', () => {
    const first = (s: SessionSummary) => earnFromSet(london, r, freshDay(london, NOW), input(s), NOW).minutes;
    // Crunches are 0.4 each: 37 are 14.8, one short.
    expect(first(reps('crunch', 37, 37))).toBe(0);
    expect(first(reps('crunch', 38, 38))).toBe(30);
    // A plank is 10/6 a 10 s: 90 s is 15.
    expect(first(hold('plank', 85_000))).toBe(0);
    expect(first(hold('plank', 90_000))).toBe(30);
    // Pull-ups are 2.5 each: 5 are 12.5.
    expect(first(reps('pullup', 5, 5))).toBe(0);
    expect(first(reps('pullup', 6, 6))).toBe(30);
  });

  it('demo sets never earn', () => {
    expect(earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 50, 50), 'd', true), NOW)).toMatchObject({
      minutes: 0,
      reason: 'demo',
    });
  });

  it('a set earns once only', () => {
    const first = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 15, 15)), NOW);
    expect(earnFromSet(london, r, first.log, input(reps('pushup', 15, 15)), NOW + 1000)).toMatchObject({ minutes: 0, reason: 'duplicate' });
  });

  it('stops at the day’s most, and says so', () => {
    const all = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 200, 200), 'a'), NOW);
    expect(all).toMatchObject({ minutes: 90, capped: true, reason: 'earned' });
    expect(all.ladder.full).toBe(true);
    expect(earnFromSet(london, r, all.log, input(reps('pushup', 5, 5), 'b'), NOW)).toMatchObject({
      minutes: 0,
      reason: 'cap-reached',
      capped: true,
    });
  });

  it('the ladder is per day: tomorrow starts at 15 again', () => {
    let log = freshDay(london, NOW);
    log = earnFromSet(london, r, log, input(reps('pushup', 45, 45), 'a'), NOW).log;
    const tomorrow = T(london, '2026-11-19 08:00');
    const next = earnFromSet(london, r, log, input(reps('pushup', 15, 15), 'b'), tomorrow);
    expect(next).toMatchObject({ minutes: 30, reason: 'earned' });
    expect(next.ladder.pricePe).toBe(30);
  });

  it('a day earned before the ladder never pays twice for the same time', () => {
    // An older grant: 45 minutes with no work recorded.
    const old = { ...freshDay(london, NOW), earnedMin: 45, grants: [{ id: 'x', at: NOW, minutes: 45, exercise: 'pushup' as const, sessionId: 'x' }] };
    // The first step's 30 min are already inside those 45: nothing new.
    expect(earnFromSet(london, r, old, input(reps('pushup', 15, 15)), NOW).minutes).toBe(0);
    // Two steps are 60 min, 15 more than the 45 already earned.
    expect(earnFromSet(london, r, old, input(reps('pushup', 45, 45)), NOW).minutes).toBe(15);
  });

  it('earning switched off: nothing is credited', () => {
    const off = rules({ earning: { ...r.earning, enabled: false } });
    expect(earnFromSet(london, off, freshDay(london, NOW), input(reps('pushup', 20, 20)), NOW)).toMatchObject({
      minutes: 0,
      reason: 'disabled',
    });
  });

  it('a set that ended on the real-person check counts only the reps it kept', () => {
    // The engine already took back the reps counted from the screen video.
    const kept = { ...reps('pushup', 4, 4), realityFlags: 1 };
    const res = earnFromSet(london, r, freshDay(london, NOW), input(kept), NOW);
    expect(res).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(res.ladder.donePe).toBe(4);
  });

  it('a set with nothing in it earns nothing', () => {
    expect(earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 0, 0)), NOW)).toMatchObject({
      minutes: 0,
      reason: 'nothing',
    });
  });
});

describe('backflips', () => {
  const flipInput = (summary: SessionSummary, sessionId: string) => ({ summary, sessionId, demo: false });

  it('one clean flip is worth 10 push-ups: two open the first 30 min', () => {
    expect(setPe(r, reps('backflip', 1, 1))).toBe(setPe(r, reps('pushup', 10, 10)));
    // A flagged one (a deep landing, a step out) is worth 10 flagged push-ups.
    expect(setPe(r, reps('backflip', 1, 0))).toBe(setPe(r, reps('pushup', 10, 0)));
    // One flip is 10 of the first step's 15: one more finishes it.
    const one = earnFromSet(london, r, freshDay(london, NOW), flipInput(reps('backflip', 1, 1), 'one'), NOW);
    expect(one).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(workText(r.earning.rates.backflip, one.ladder.pricePe - one.ladder.donePe, 'backflips')).toBe('1 backflip');
    const two = earnFromSet(london, r, freshDay(london, NOW), flipInput(reps('backflip', 2, 2), 'two'), NOW);
    expect(two).toMatchObject({ minutes: 30, reason: 'earned' });
    // The next 30 min take twice the work (30): 5 are done, 25 to go, so three more flips.
    expect(workText(r.earning.rates.backflip, two.ladder.pricePe - two.ladder.donePe, 'backflips')).toBe('3 backflips');
    // On Gentle (10 for the first step) one flip opens it on its own.
    const gentle = rules({ earning: { ...r.earning, firstStepPe: 10 } });
    expect(earnFromSet(london, gentle, freshDay(london, NOW), flipInput(reps('backflip', 1, 1), 'g'), NOW).minutes).toBe(30);
    // And one flip reads in the singular.
    expect(workText(r.earning.rates.backflip, 10, 'backflips')).toBe('1 backflip');
    expect(workText(r.earning.rates.crunch, 0.4, 'crunches')).toBe('1 crunch');
  });

  it('a flip follows the push-up rate: at half a push-up each, a flip is worth 5', () => {
    const half = normalizeRules({
      ...r,
      earning: { ...r.earning, rates: { ...r.earning.rates, pushup: { perCleanRep: 0.5, perFlaggedRep: 0.25 } } },
    });
    expect(half.earning.rates.backflip).toEqual({ perCleanRep: 5, perFlaggedRep: 2.5 });
    // Whatever an older build saved for backflips, it follows the push-up rate.
    const old = normalizeRules({
      ...r,
      earning: { ...r.earning, rates: { ...r.earning.rates, backflip: { perCleanRep: 2.5, perFlaggedRep: 1.25 } } },
    });
    expect(old.earning.rates.backflip).toEqual({ perCleanRep: 10, perFlaggedRep: 5 });
  });

  it(`only ${FLIPS_EARNING_PER_DAY} flips a day earn; the rest are counted but earn nothing`, () => {
    // Two sets of 4 clean flips: the first earns all 4, the second only 1 more.
    const a = earnFromSet(london, r, freshDay(london, NOW), flipInput(reps('backflip', 4, 4), 'a'), NOW);
    expect(a.flipLimited).toBeUndefined();
    expect(a.log.grants[0].pe).toBe(4 * 10);
    const b = earnFromSet(london, r, a.log, flipInput(reps('backflip', 4, 4), 'b'), NOW + 60_000);
    expect(b.flipLimited).toBe(true);
    expect(b.log.grants[1].pe).toBe(1 * 10);
    // A third set that day earns nothing at all, and says why.
    const c = earnFromSet(london, r, b.log, flipInput(reps('backflip', 2, 2), 'c'), NOW + 120_000);
    expect(c.reason).toBe('flip-limit');
    expect(c.minutes).toBe(0);
    expect(c.log.grants).toHaveLength(2);
  });

  it('the limit is for flips only: push-ups after it still earn', () => {
    const a = earnFromSet(london, r, freshDay(london, NOW), flipInput(reps('backflip', 8, 8), 'a'), NOW);
    const p = earnFromSet(london, r, a.log, flipInput(reps('pushup', 20, 20), 'p'), NOW + 60_000);
    expect(p.flipLimited).toBeUndefined();
    expect(p.log.grants[1].pe).toBe(20);
  });

  it('a new day starts the limit again', () => {
    const a = earnFromSet(london, r, freshDay(london, NOW), flipInput(reps('backflip', 5, 5), 'a'), NOW);
    const next = earnFromSet(london, r, a.log, flipInput(reps('backflip', 2, 2), 'b'), NOW + 24 * 3_600_000);
    expect(next.flipLimited).toBeUndefined();
    expect(next.log.grants.at(-1)?.pe).toBe(2 * 10);
  });
});

describe('the skill boost', () => {
  const at = (summary: SessionSummary, boost?: number) =>
    earnFromSet(london, r, freshDay(london, NOW), { summary, sessionId: 'b', demo: false, boost }, NOW);

  it('counts the set’s work that many times over', () => {
    expect(at(reps('pushup', 10, 10), 1.2).log.grants[0].pe).toBeCloseTo(12);
    // 13 push-ups fall short of the first step (15); with a 20% boost (15.6) they reach it.
    expect(at(reps('pushup', 13, 13)).reason).toBe('progress');
    expect(at(reps('pushup', 13, 13), 1.2).reason).toBe('earned');
  });

  it('is never below 1 or above 2, whatever is passed in', () => {
    expect(at(reps('pushup', 10, 10), 0.5).log.grants[0].pe).toBe(10);
    expect(at(reps('pushup', 10, 10), 5).log.grants[0].pe).toBe(20);
    expect(at(reps('pushup', 10, 10), Number.NaN).log.grants[0].pe).toBe(10);
  });
});

describe('challenge cards', () => {
  const input = (summary: SessionSummary, sessionId: string, cardWon?: boolean) => ({ summary, sessionId, demo: false, cardWon });

  it('a won card opens the step with less work', () => {
    const res = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 5, 5), 'a', true), NOW);
    expect(res).toMatchObject({ minutes: r.earning.stepMin, reason: 'earned' });
    // Only the one step: the next still costs its full price.
    expect(res.ladder).toMatchObject({ steps: 1, donePe: 0, pricePe: stepPrice(r, 1) });
  });

  it('a won card tops up work already done towards the step', () => {
    const part = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 4, 4), 'a'), NOW);
    expect(part.minutes).toBe(0);
    const won = earnFromSet(london, r, part.log, input(reps('pushup', 3, 3), 'b', true), NOW);
    expect(won.minutes).toBe(r.earning.stepMin);
    expect(won.ladder.donePe).toBe(0);
  });

  it('a missed card earns like any set', () => {
    const res = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 5, 5), 'a', false), NOW);
    expect(res).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(res.ladder.donePe).toBe(5);
  });

  const win = (summary: SessionSummary, sessionId: string, cardStep?: number) => ({
    summary,
    sessionId,
    demo: false,
    cardWon: true,
    ...(cardStep === undefined ? {} : { cardStep }),
  });

  it('a card picked for a step that another set has since opened earns like any set', () => {
    // Picked at step 0, then another set opened step 0: the card (sized for step 0) is now cheap
    // for step 1. It must not buy the dearer step.
    const opened = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 15, 15), 'a'), NOW);
    expect(opened.ladder.steps).toBe(1);
    const late = earnFromSet(london, r, opened.log, win(reps('pushup', 5, 5), 'b', 0), NOW + 1000);
    expect(late).toMatchObject({ minutes: 0, reason: 'progress' });
    expect(late.ladder).toMatchObject({ steps: 1, donePe: 5 });
    // Played for the step it was picked for, it pays it.
    const right = earnFromSet(london, r, opened.log, win(reps('pushup', 5, 5), 'c', 1), NOW + 1000);
    expect(right.minutes).toBe(r.earning.stepMin);
    expect(right.ladder.steps).toBe(2);
  });

  it('a won card on the last step of the day opens it and reaches the most', () => {
    const most = Math.floor(r.earning.dailyCapMin / r.earning.stepMin);
    let log = freshDay(london, NOW);
    for (let i = 0; i < most - 1; i++) log = earnFromSet(london, r, log, win(reps('pushup', 3, 3), `s${i}`, i), NOW + i).log;
    expect(todayLadder(r, log, null, NOW + most, london).steps).toBe(most - 1);
    const last = earnFromSet(london, r, log, win(reps('pushup', 3, 3), 'last', most - 1), NOW + most);
    expect(last).toMatchObject({ minutes: r.earning.stepMin, capped: true, reason: 'earned' });
    expect(last.log.earnedMin).toBe(r.earning.dailyCapMin);
    // Past the most, another won card earns nothing.
    const more = earnFromSet(london, r, last.log, win(reps('pushup', 3, 3), 'more', most), NOW + most + 1);
    expect(more).toMatchObject({ minutes: 0, reason: 'cap-reached', capped: true });
  });

  it('a won card earns nothing with earning off, or twice for the same set', () => {
    const off = { ...r, earning: { ...r.earning, enabled: false } };
    expect(earnFromSet(london, off, freshDay(london, NOW), win(reps('pushup', 5, 5), 'a', 0), NOW).reason).toBe('disabled');
    const once = earnFromSet(london, r, freshDay(london, NOW), win(reps('pushup', 5, 5), 'a', 0), NOW);
    expect(earnFromSet(london, r, once.log, win(reps('pushup', 5, 5), 'a', 1), NOW + 1)).toMatchObject({ minutes: 0, reason: 'duplicate' });
  });

  it('a won card with more work than the step needs keeps all of it (no less than a plain set)', () => {
    const big = earnFromSet(london, r, freshDay(london, NOW), win(reps('pushup', 40, 40), 'a', 0), NOW);
    const plain = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 40, 40), 'b'), NOW);
    expect(big.ladder).toEqual(plain.ladder);
    expect(big.minutes).toBe(plain.minutes);
  });

  it('a won plank card tops up too, even filmed head-on at half pay', () => {
    const front = { ...hold('plank', 15_000), view: 'front' as const };
    const res = earnFromSet(london, r, freshDay(london, NOW), win(front, 'a', 0), NOW);
    expect(res.minutes).toBe(r.earning.stepMin);
  });

  it('a won card with no work at all earns nothing', () => {
    expect(earnFromSet(london, r, freshDay(london, NOW), win(reps('pushup', 0, 0), 'a', 0), NOW).reason).toBe('nothing');
  });

  it('backflips never get a card’s top-up', () => {
    const res = earnFromSet(london, r, freshDay(london, NOW), win(reps('backflip', 1, 1), 'a', 0), NOW);
    expect(res.minutes).toBe(earnFromSet(london, r, freshDay(london, NOW), input(reps('backflip', 1, 1), 'b'), NOW).minutes);
  });

  it('a top-up over a part-done step opens exactly that step, never the next', () => {
    // Half reps leave fractional work behind (flagged reps pay less than clean ones).
    const part = earnFromSet(london, r, freshDay(london, NOW), input(reps('pushup', 7, 3), 'a'), NOW);
    const won = earnFromSet(london, r, part.log, win(reps('pushup', 1, 1), 'b', 0), NOW + 1);
    expect(won.minutes).toBe(r.earning.stepMin);
    expect(won.ladder.steps).toBe(1);
    expect(won.ladder.donePe).toBe(0);
  });

  it('a card never earns a demo set or past the day\'s most', () => {
    expect(earnFromSet(london, r, freshDay(london, NOW), { ...input(reps('pushup', 5, 5), 'a', true), demo: true }, NOW).minutes).toBe(0);
    const day = ladderFor(r, 1e6);
    expect(day.full).toBe(true);
  });
});
