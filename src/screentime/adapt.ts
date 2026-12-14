import { effectiveStrictness } from './rules';
import { stepWord, workText } from './summary';
import type { Zone } from './time';
import type { DayLog, ScreenTimeRules, Strictness } from './types';

/**
 * Adaptive strictness (docs/ADAPTIVE_STRICTNESS.md). Once a day, the last two weeks decide how
 * many steps the first extra hour of the ladder moves: one cheaper as a reward, up to two dearer
 * after heavy weeks, and one more from 9 pm after late nights. It never touches the free time
 * the user set, and every change carries a sentence saying why. Plain rules, on the phone.
 */

export type SuggestionKind = 'unlocks' | 'morning-lock' | 'lower-limit';

/** A change the user might want. Only ever offered: nothing happens until they tap it. */
export interface Suggestion {
  kind: SuggestionKind;
  text: string;
  /** For 'lower-limit': the limit offered. */
  minutes?: number;
}

export interface AdaptState {
  /** The day ("YYYY-MM-DD") this was worked out for. */
  day: string;
  /** Steps added to the first extra hour: -1 (a reward) to +2. Already within the level's most. */
  offset: number;
  /** The day the price went up for a run of heavy weeks, so a second heavy week can raise it again. */
  raisedOn: string | null;
  /** Local minute of the day from which one more step applies (late nights), or null. */
  lateFrom: number | null;
  /** Plain sentences: why the price is what it is today. */
  reasons: string[];
  suggestions: Suggestion[];
  /** Yesterday's offset and raise day, which today was worked out from (so working it out again the same day gives the same answer). */
  from: { offset: number; raisedOn: string | null };
}

/** Late night: from 21:00 to 04:00. */
export const LATE_FROM = 21 * 60;
const LATE_UNTIL = 4 * 60;
/** Days of history needed before anything changes. */
export const LEARN_DAYS = 7;

/** How far each level lets the price rise (Nudge only rewards). */
export function adaptMax(level: Strictness): number {
  return level === 'strict' ? 2 : level === 'standard' ? 1 : 0;
}

/** Calendar days from day key `a` back to day key `b` (UTC dates, so clock changes can't shift it). */
function daysBetween(a: string, b: string): number {
  const utc = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((utc(a) - utc(b)) / 86_400_000);
}

const isLate = (min: number) => min >= LATE_FROM || min < LATE_UNTIL;
const bought = (d: DayLog) => d.grants.some((g) => g.minutes > 0);
/** A day you leaned on extra time: bought some, or asked for it on the blocked screen. */
const heavy = (d: DayLog) => bought(d) || (d.asks?.length ?? 0) > 0;

/** The stored state, or null if it isn't one (older builds, damage). */
export function parseAdapt(raw: unknown): AdaptState | null {
  const o = raw as AdaptState | null;
  if (!o || typeof o.day !== 'string' || typeof o.offset !== 'number' || !Array.isArray(o.reasons) || !Array.isArray(o.suggestions)) return null;
  return {
    day: o.day,
    offset: Math.max(-1, Math.min(2, Math.round(o.offset))),
    raisedOn: typeof o.raisedOn === 'string' ? o.raisedOn : null,
    lateFrom: typeof o.lateFrom === 'number' ? o.lateFrom : null,
    reasons: o.reasons.filter((r): r is string => typeof r === 'string'),
    suggestions: o.suggestions.filter((s) => s && typeof s.kind === 'string' && typeof s.text === 'string'),
    from: o.from && typeof o.from.offset === 'number' ? o.from : { offset: 0, raisedOn: null },
  };
}

/**
 * Work out today's state from the days before it. `past` is the stored history (any order; today's
 * log, if in it, is ignored). `prev` is the last state worked out, from any earlier day or today.
 * `hidden`: suggestions the user put off, by kind, until a day key.
 */
export function adapt(
  zone: Zone,
  rules: ScreenTimeRules,
  past: DayLog[],
  prev: AdaptState | null,
  today: string,
  now: number,
  hidden: Partial<Record<SuggestionKind, string>> = {},
): AdaptState {
  const basis = prev ? (prev.day === today ? prev.from : { offset: prev.offset, raisedOn: prev.raisedOn }) : { offset: 0, raisedOn: null };
  const empty: AdaptState = { day: today, offset: 0, raisedOn: null, lateFrom: null, reasons: [], suggestions: [], from: basis };
  if (!rules.earning.adaptive || !rules.earning.enabled) return empty;

  const ago = (d: DayLog) => daysBetween(today, d.day);
  const recent = past.filter((d) => ago(d) >= 1 && ago(d) <= 14);
  if (recent.length < LEARN_DAYS) return empty;
  const week = recent.filter((d) => ago(d) <= 7);
  const on = (n: number) => recent.find((d) => ago(d) === n);
  const max = adaptMax(effectiveStrictness(rules, now));
  const e = rules.earning;
  const price = (offset: number) => workText(e.rates.pushup, e.firstStepPe * 2 ** offset, 'push-ups');
  const first = `the first extra ${stepWord(e.stepMin)}`;

  const heavyDays = week.filter(heavy).length;
  const calm3 = [1, 2, 3].every((n) => {
    const d = on(n);
    return d !== undefined && !heavy(d);
  });
  const good7 = [1, 2, 3, 4, 5, 6, 7].every((n) => {
    const d = on(n);
    return (
      d !== undefined &&
      !heavy(d) &&
      !d.unlocks.some((u) => u.kind === 'emergency') &&
      (rules.dailyLimitMin === null || d.usedMin < rules.dailyLimitMin)
    );
  });

  let offset = basis.offset;
  let raisedOn = basis.raisedOn;
  const reasons: string[] = [];
  if (good7) {
    offset = -1;
    raisedOn = null;
    reasons.push(`A week inside your free time: today ${first} takes ${price(-1)}.`);
  } else if (calm3 && basis.offset > 0) {
    offset = basis.offset - 1;
    if (offset === 0) raisedOn = null;
    reasons.push(`3 calm days: ${first} is down to ${price(Math.min(offset, max))}.`);
  } else if (heavyDays >= 3) {
    if (basis.offset <= 0) {
      offset = 1;
      raisedOn = today;
    } else if (basis.offset === 1 && raisedOn !== null && daysBetween(today, raisedOn) >= 7) {
      offset = 2;
    }
  } else {
    // A reward lasts a day; a raise stays until calm days bring it down.
    offset = Math.max(0, basis.offset);
  }
  offset = Math.max(-1, Math.min(max, offset));
  if (offset > 0 && !reasons.length) {
    reasons.push(
      `You leaned on extra time on ${heavyDays} of the last 7 days${offset === 2 ? ', two weeks running' : ''}, so ${first} takes ${price(offset)}.`,
    );
  }

  // Late nights: one more step from 9 pm, within the level's most.
  const lateNights = week.filter((d) => d.grants.some((g) => g.minutes > 0 && isLate(zone.local(g.at).min))).length;
  const lateFrom = max > 0 && lateNights >= 3 && offset < max ? LATE_FROM : null;
  if (lateFrom !== null)
    reasons.push(`After 9 pm it takes ${price(Math.min(max, offset + 1))}: you bought late-night time on ${lateNights} of the last 7 nights.`);

  // Suggestions: offered, never applied.
  const suggestions: Suggestion[] = [];
  const unlockDays = week.filter((d) => d.unlocks.some((u) => u.kind === 'emergency')).length;
  if (unlockDays >= 3)
    suggestions.push({
      kind: 'unlocks',
      text: `You took an emergency unlock on ${unlockDays} of the last 7 days. A lock time that fits your day better, or a lower daily limit, may be easier to keep.`,
    });
  const earlyDays = week.filter((d) => d.limitAt !== undefined && zone.local(d.limitAt).min < 12 * 60).length;
  if (earlyDays >= 4 && !rules.lockTimes.some((l) => l.enabled && l.name === 'Morning'))
    suggestions.push({
      kind: 'morning-lock',
      text: `Your free time ran out before noon on ${earlyDays} of the last 7 days. A Morning lock (06:00–09:00) keeps some for later.`,
    });
  const limit = rules.dailyLimitMin;
  if (limit !== null && recent.length >= 12 && recent.every((d) => d.usedMin < limit && d.limitAt === undefined)) {
    const most = Math.max(...recent.map((d) => d.usedMin));
    // The most used, plus at least 10 minutes to spare, in 15-minute steps.
    const offer = Math.max(15, Math.ceil((most + 10) / 15) * 15);
    if (offer < limit)
      suggestions.push({
        kind: 'lower-limit',
        minutes: offer,
        text: `You haven't used all your free time in two weeks: the most was ${most} min. A ${offer} min limit would still cover every day.`,
      });
  }

  return {
    day: today,
    offset,
    raisedOn,
    lateFrom,
    reasons,
    suggestions: suggestions.filter((s) => !(hidden[s.kind] && hidden[s.kind]! > today)),
    from: basis,
  };
}

/**
 * Steps added to a step's price at a moment: the day's offset, plus one late at night, never past
 * what the level allows (and never below one step cheaper).
 */
export function offsetAt(zone: Zone, rules: ScreenTimeRules, state: AdaptState | null, at: number): number {
  if (!state || !rules.earning.adaptive) return 0;
  const max = adaptMax(effectiveStrictness(rules, at));
  const late = state.lateFrom !== null && isLate(zone.local(at).min) ? 1 : 0;
  return Math.max(-1, Math.min(Math.max(max, Math.min(0, state.offset)), state.offset + late));
}
