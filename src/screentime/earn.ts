import { isTimed } from '@/engine/exercises';
import type { SessionSummary } from '@/engine/session';
import { rollDay } from './decide';
import { offsetAt, type AdaptState } from './adapt';
import { deviceZone, type Zone } from './time';
import type { DayLog, Grant, ScreenTimeRules } from './types';

export interface EarnInput {
  summary: SessionSummary;
  /** The saved set's id (a set can only earn once). */
  sessionId: string;
  /** Demo sets never earn. */
  demo: boolean;
  /** No set on the day before (the user came back after a break). */
  cameBack?: boolean;
  /**
   * The set's work counts this many times over (1–2; 1 when missing): the skill tree's boost for
   * the exercise's path, from skills unlocked before this set.
   */
  boost?: number;
  /**
   * The set won a challenge card (features/challenges): it pays the rest of the hour it was picked
   * for, however little work it took. Cards ask for less work done a harder way; a missed card earns
   * like any set. Never more than one hour, and never past the day's most.
   */
  cardWon?: boolean;
  /**
   * The ladder step the card was picked for. A card sized for one hour never tops up a later, dearer
   * one (another set may have opened the hour in between): then it earns like any set.
   */
  cardStep?: number;
}

/**
 * A set's work in push-up equivalents (PE): rates are minutes per unit, and a
 * push-up is 1 minute, so PE and base minutes are the same number.
 */
export function setPe(rules: ScreenTimeRules, summary: SessionSummary): number {
  const exercise = summary.exercise ?? 'pushup';
  const rate = rules.earning.rates[exercise];
  if (isTimed(exercise)) {
    // Time in good form only (both sides for the side plank). Head-on, the camera
    // can't see the hips sag, so a front-view hold earns half.
    const goodMs = summary.hold?.goodMs ?? 0;
    const view = summary.view === 'front' ? 0.5 : 1;
    return (goodMs / 10_000) * (rate.per10s ?? 0) * view;
  }
  // Counted reps only: reps taken back by the real-person check are already gone from the summary.
  const clean = summary.cleanReps;
  const flagged = Math.max(0, summary.totalReps - summary.cleanReps);
  return clean * (rate.perCleanRep ?? 0) + flagged * (rate.perFlaggedRep ?? 0);
}

/**
 * Backflips earn for this many landed flips a day; more are counted but earn nothing. Nobody should
 * be pushed into tired, repeated attempts for screen time.
 */
export const FLIPS_EARNING_PER_DAY = 5;

/** The day's backflip work so far (push-up equivalents), and the most it may reach. */
function flipRoom(rules: ScreenTimeRules, log: DayLog): number {
  const most = FLIPS_EARNING_PER_DAY * (rules.earning.rates.backflip?.perCleanRep ?? 0);
  const done = log.grants.filter((g) => g.exercise === 'backflip').reduce((a, g) => a + (g.pe ?? 0), 0);
  return Math.max(0, most - done);
}

/** Where the day stands on the ladder. */
export interface Ladder {
  /** Steps already opened today (hours earned, at the default step). */
  steps: number;
  /** Push-up equivalents done towards the next step, and what the next step costs in all. */
  donePe: number;
  pricePe: number;
  /** No more steps today: the day's most is reached. */
  full: boolean;
}

/** What step `n` (0 = the first after the daily limit) costs on the plan: 10, 20, 40, 80… push-up equivalents. */
export function stepPrice(rules: ScreenTimeRules, n: number): number {
  return rules.earning.firstStepPe * 2 ** n;
}

/** Steps the day's most allows. */
export function maxSteps(rules: ScreenTimeRules): number {
  return Math.floor(rules.earning.dailyCapMin / rules.earning.stepMin);
}

/** What step `n` costs at a moment, with what the last two weeks taught (adapt.ts). */
export function priceAt(rules: ScreenTimeRules, state: AdaptState | null, n: number, at: number, zone: Zone = deviceZone): number {
  return rules.earning.firstStepPe * 2 ** (n + offsetAt(zone, rules, state, at));
}

/**
 * Climb the ladder with the day's work, set by set. Each step costs twice the one before, and work
 * left over after a step counts towards the next, so one big set and several small ones pay the
 * same. A step's price is fixed when work on it starts: a price that changes later in the day
 * (late at night) never applies to an hour already under way.
 */
function climb(rules: ScreenTimeRules, work: { pe: number; at: number }[], price: (n: number, at: number) => number, now: number): Ladder {
  const most = maxSteps(rules);
  let steps = 0;
  let carry = 0;
  let current: number | null = null;
  for (const w of [...work].sort((a, b) => a.at - b.at)) {
    if (!(w.pe > 0) || steps >= most) continue;
    current ??= price(steps, w.at);
    carry += w.pe;
    while (steps < most && current !== null && carry + 1e-9 >= current) {
      carry -= current;
      steps++;
      current = steps < most && carry > 1e-9 ? price(steps, w.at) : null;
    }
  }
  const full = steps >= most;
  return { steps, donePe: full ? 0 : Math.max(0, Math.floor(carry + 1e-9)), pricePe: full ? 0 : (current ?? price(steps, now)), full };
}

/** The ladder for a day's total work at the plan's prices (no adapting). */
export function ladderFor(rules: ScreenTimeRules, totalPe: number): Ladder {
  return climb(rules, [{ pe: totalPe, at: 0 }], (n) => stepPrice(rules, n), 0);
}

/** The day's total work so far, from its credited sets. */
export function dayPe(log: DayLog): number {
  return log.grants.reduce((a, g) => a + (g.pe ?? 0), 0);
}

const workOf = (log: DayLog) => log.grants.map((g) => ({ pe: g.pe ?? 0, at: g.at }));

/** Where today stands on the ladder, with today's learned prices. */
export function todayLadder(
  rules: ScreenTimeRules,
  log: DayLog,
  state: AdaptState | null = null,
  now = Date.now(),
  zone: Zone = deviceZone,
): Ladder {
  return climb(rules, workOf(log), (n, at) => priceAt(rules, state, n, at, zone), now);
}

export type EarnResult = {
  minutes: number;
  log: DayLog;
  /** This set reached the day's most. */
  capped: boolean;
  /** Where the ladder stands after this set: what the next hour costs and how much is done. */
  ladder: Ladder;
  reason: 'earned' | 'progress' | 'disabled' | 'demo' | 'duplicate' | 'nothing' | 'cap-reached' | 'flip-limit';
  /** Backflips only: some of this set's flips were past the day's earning limit. */
  flipLimited?: boolean;
};

/**
 * Credit a finished set. Earned minutes only ever come from here, at the end of a set the engine
 * verified: demo sets, sets already credited, and anything past today's most earn nothing. A set
 * that doesn't finish a step still counts: its work carries over to the next set until midnight.
 */
export function earnFromSet(
  zone: Zone,
  rules: ScreenTimeRules,
  logIn: DayLog,
  input: EarnInput,
  now: number,
  state: AdaptState | null = null,
): EarnResult {
  const log = rollDay(zone, logIn, now);
  const price = (n: number, at: number) => priceAt(rules, state, n, at, zone);
  const before = climb(rules, workOf(log), price, now);
  const out = (reason: EarnResult['reason']): EarnResult => ({ minutes: 0, log, capped: false, ladder: before, reason });
  if (!rules.earning.enabled) return out('disabled');
  if (input.demo) return out('demo');
  if (log.grants.some((g) => g.sessionId === input.sessionId)) return out('duplicate');
  const boost = Math.min(2, Math.max(1, Number.isFinite(input.boost) ? input.boost! : 1));
  const full = setPe(rules, input.summary) * boost;
  if (full <= 0) return out('nothing');
  // Backflips earn for only so many flips a day.
  let pe = input.summary.exercise === 'backflip' ? Math.min(full, flipRoom(rules, log)) : full;
  const flipLimited = pe < full;
  if (pe <= 0) return { ...out('flip-limit'), flipLimited };
  if (before.full) return { ...out('cap-reached'), capped: true };
  // A won card tops this set up to exactly what the current hour still needs (backflips never play cards).
  const cardHour = input.cardStep === undefined || input.cardStep === before.steps;
  if (input.cardWon && cardHour && input.summary.exercise !== 'backflip') pe = Math.max(pe, before.pricePe - before.donePe);
  const after = climb(rules, [...workOf(log), { pe, at: now }], price, now);
  // Minutes come in whole steps; earlier days' grants (before the ladder) may already have used some.
  const target = Math.min(rules.earning.dailyCapMin, after.steps * rules.earning.stepMin);
  const minutes = Math.max(0, target - Math.max(log.earnedMin, before.steps * rules.earning.stepMin));
  const grant: Grant = {
    id: `${input.sessionId}:${now}`,
    at: now,
    minutes,
    exercise: input.summary.exercise ?? 'pushup',
    sessionId: input.sessionId,
    pe,
  };
  return {
    minutes,
    log: { ...log, earnedMin: log.earnedMin + minutes, grants: [...log.grants, grant] },
    capped: after.full,
    ladder: after,
    reason: minutes > 0 ? 'earned' : 'progress',
    ...(flipLimited ? { flipLimited } : {}),
  };
}
