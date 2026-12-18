import { effectiveStrictness, strictActive } from './rules';
import { dayKey, nextMidnight, occurrences, type Zone } from './time';
import type { Decision, DayLog, Focus, LockTime, ScreenTimeRules, Selection, Unlock } from './types';

/** Standard: one emergency unlock a day, this long. */
export const EMERGENCY_MIN = 10;
export const EMERGENCIES_PER_DAY = 1;
/** Nudge: "1 more minute", this many times a day. */
export const ONE_MORE_PER_DAY = 3;
export const ONE_MORE_MIN = 1;

const MIN_MS = 60_000;

export function freshDay(zone: Zone, now: number): DayLog {
  return { day: dayKey(zone.local(now)), usedMin: 0, earnedMin: 0, earnedUsedMin: 0, grants: [], unlocks: [] };
}

/**
 * Today's log. A new day starts fresh (the daily limit resets, earned time
 * expires). If the clock goes backwards to an earlier date, the log is kept:
 * moving the clock never hands out a fresh allowance by going back and forth.
 */
export function rollDay(zone: Zone, log: DayLog | null, now: number): DayLog {
  const today = dayKey(zone.local(now));
  if (!log || today > log.day) return freshDay(zone, now);
  return log;
}

const earnedLeft = (log: DayLog) => Math.max(0, log.earnedMin - log.earnedUsedMin);

interface ActiveLock {
  lock: LockTime;
  end: number;
}

/**
 * iPhone can only count time in apps that were picked, never "all apps", so an "Everything" lock
 * can't be opened with earned time there (the native side refuses it too). Set once at startup.
 */
let everythingEarnable = true;
export function setEverythingEarnable(on: boolean) {
  everythingEarnable = on;
}
/** Earned time opens this lock time on this phone. */
export const earnableHere = (l: { earnable: boolean; apps: unknown }) => l.earnable && (l.apps !== 'all' || everythingEarnable);

function activeLocks(zone: Zone, rules: ScreenTimeRules, now: number): ActiveLock[] {
  const out: ActiveLock[] = [];
  for (const lock of rules.lockTimes) {
    for (const o of occurrences(zone, lock, now, 0)) if (o.start <= now && now < o.end) out.push({ lock, end: o.end });
  }
  return out;
}

/** A lock time that earned time can't open (Sleep, Work) is on: what's earned now waits for it. */
export interface EarnWait {
  /** The lock's name, "Sleep". */
  name: string;
  /** When earned time could first open the apps again (the lock's end, or the end of one it runs into). */
  until: number;
  /** Earned time ends at midnight: false when the lock lasts past it, so a set now opens nothing. */
  today: boolean;
}

/**
 * Whether time earned right now can open the main apps: null when it can (or nothing's locked),
 * otherwise which lock is in the way and until when. Ignores unlocks: they end, the lock doesn't.
 */
export function earnWait(zone: Zone, rules: ScreenTimeRules, now: number): EarnWait | null {
  if (!rules.earning.enabled) return null;
  const hard = (t: number) =>
    activeLocks(zone, rules, t).filter((a) => (a.lock.apps === 'main' || a.lock.apps === 'all') && !earnableHere(a.lock));
  const first = hard(now);
  if (!first.length) return null;
  const name = first.reduce((a, b) => (b.end > a.end ? b : a)).lock.name;
  // Follow the locks it runs straight into (Sleep ends 07:00, a lock from 07:00 on): a few at most.
  let until = now;
  for (let i = 0, on = first; on.length && i < 8; i++) {
    until = Math.max(...on.map((a) => a.end));
    on = hard(until);
  }
  return { name, until, today: until < nextMidnight(zone, now) };
}

/**
 * What should happen right now (plan §5). Pure: the platform applies it and calls again at `nextChange`.
 * A running workout focus blocks the main apps whatever else applies; earned time doesn't open them
 * during it, but the strictness level's unlock still does (the safety valve).
 */
export function decide(zone: Zone, rules: ScreenTimeRules, logIn: DayLog, now: number, focusIn: Focus | null = null): Decision {
  const focus = focusIn && focusIn.startedAt <= now && now < focusIn.until ? focusIn : null;
  const log = rollDay(zone, logIn, now);
  const mode = effectiveStrictness(rules, now);
  const left = rules.earning.enabled ? earnedLeft(log) : 0;
  const unlock = log.unlocks.find((u) => u.from <= now && now < u.until) ?? null;

  const locks = activeLocks(zone, rules, now);
  // "Everything" lock times block the main apps too (and more): they decide like main ones.
  const main = locks.filter((a) => a.lock.apps === 'main' || a.lock.apps === 'all');
  const own = locks.filter((a) => a.lock.apps !== 'main' && a.lock.apps !== 'all');
  // Locked out entirely by a lock time that doesn't allow earning; earnable ones give way to earned time.
  const hardLock = main.filter((a) => !earnableHere(a.lock));
  const softLock = main.filter((a) => earnableHere(a.lock));
  const limitLeft = rules.dailyLimitMin === null ? null : Math.max(0, rules.dailyLimitMin - log.usedMin);

  let reason: Decision['reason'] = null;
  let usingEarned = false;
  if (hardLock.length) reason = 'lock';
  else if (softLock.length) {
    if (left > 0) usingEarned = true;
    else reason = 'lock';
  } else if (limitLeft !== null && limitLeft <= 0) {
    if (left > 0) usingEarned = true;
    else reason = 'limit';
  }
  if (focus) {
    reason = 'focus';
    usingEarned = false;
  }
  // A key lock or Strict focus can't be opened by an unlock: only the key (or its end) lifts it.
  const lockedFocus = !!focus && (focus.kind === 'key' || focus.strict);
  if (unlock && !lockedFocus) {
    reason = null;
    usingEarned = false;
  }
  const blocking = reason === 'lock' ? (hardLock.length ? hardLock : softLock) : [];
  const last = blocking.reduce<ActiveLock | null>((a, b) => (!a || b.end > a.end ? b : a), null);

  // An unlock taken late yesterday that runs past midnight doesn't use up today's.
  const takenToday = log.unlocks.filter((u) => dayKey(zone.local(u.from)) === log.day);
  const emergenciesUsed = takenToday.filter((u) => u.kind === 'emergency').length;
  const oneMoresUsed = takenToday.filter((u) => u.kind === 'one-more').length;
  const capLeft = Math.max(0, rules.earning.dailyCapMin - log.earnedMin);
  const canEarn =
    reason !== null &&
    reason !== 'focus' &&
    rules.earning.enabled &&
    capLeft > 0 &&
    (reason === 'limit' || blocking.every((a) => earnableHere(a.lock)));

  const ownLocks = own
    .filter((a) => !unlock && !(earnableHere(a.lock) && left > 0))
    .map((a) => ({ id: a.lock.id, name: a.lock.name, until: a.end, apps: a.lock.apps as Selection }));

  // Per-app limits: their own apps close once their time or opens are used up. Earned time doesn't
  // open them; an unlock does.
  const limitBlocks: Decision['limitBlocks'] = [];
  if (!unlock) {
    for (const l of rules.appLimits) {
      if (!l.enabled) continue;
      if (l.dailyMin !== null && (log.appUsed?.[l.id] ?? 0) >= l.dailyMin)
        limitBlocks.push({ id: l.id, name: l.name, apps: l.apps, why: 'time' });
      else if (l.opensPerDay !== null && (log.appOpens?.[l.id] ?? 0) >= l.opensPerDay)
        limitBlocks.push({ id: l.id, name: l.name, apps: l.apps, why: 'opens' });
    }
  }
  const blockAll = reason === 'focus' ? focus?.blockAll === true : reason === 'lock' && blocking.some((a) => a.lock.apps === 'all');

  // Next moment the answer may change on its own.
  const candidates = [nextMidnight(zone, now)];
  if (unlock) candidates.push(unlock.until);
  if (focus) candidates.push(focus.until);
  for (const lock of rules.lockTimes)
    for (const o of occurrences(zone, lock, now, 1)) for (const t of [o.start, o.end]) if (t > now) candidates.push(t);
  if (strictActive(rules, now)) candidates.push(rules.strictUntil!);
  if (rules.pending && rules.pending.effectiveAt > now) candidates.push(rules.pending.effectiveAt);

  const blockedAny = reason !== null || ownLocks.length > 0 || limitBlocks.length > 0;
  return {
    blocked: reason !== null,
    reason,
    lock: last ? { id: last.lock.id, name: last.lock.name, until: last.end } : null,
    usingEarned,
    earnedLeftMin: left,
    limitLeftMin: limitLeft,
    unlockedUntil: unlock ? unlock.until : null,
    canEarn,
    emergency: {
      available: blockedAny && !lockedFocus && mode === 'standard' && emergenciesUsed < EMERGENCIES_PER_DAY,
      minutes: EMERGENCY_MIN,
    },
    oneMore: {
      available: blockedAny && !lockedFocus && mode === 'nudge' && oneMoresUsed < ONE_MORE_PER_DAY,
      left: Math.max(0, ONE_MORE_PER_DAY - oneMoresUsed),
    },
    ownLocks,
    focus: focus ? { kind: focus.kind, until: focus.until, strict: focus.strict, ...(focus.vault && { vault: true }) } : null,
    blockAll,
    limitBlocks,
    nextChange: Math.min(...candidates),
  };
}

export type UnlockResult =
  { ok: true; log: DayLog; until: number } | { ok: false; log: DayLog; reason: 'not-blocked' | 'not-allowed' | 'used-up' };

/** Use the strictness level's way out: "1 more minute" (Nudge) or the daily emergency unlock (Standard). */
export function takeUnlock(
  zone: Zone,
  rules: ScreenTimeRules,
  logIn: DayLog,
  kind: Unlock['kind'],
  now: number,
  focus: Focus | null = null,
): UnlockResult {
  const log = rollDay(zone, logIn, now);
  const d = decide(zone, rules, log, now, focus);
  if (!d.blocked && d.ownLocks.length === 0 && d.limitBlocks.length === 0) return { ok: false, log, reason: 'not-blocked' };
  const option = kind === 'emergency' ? d.emergency : d.oneMore;
  const mode = effectiveStrictness(rules, now);
  if ((kind === 'emergency' && mode !== 'standard') || (kind === 'one-more' && mode !== 'nudge'))
    return { ok: false, log, reason: 'not-allowed' };
  if (!option.available) return { ok: false, log, reason: 'used-up' };
  const until = now + (kind === 'emergency' ? EMERGENCY_MIN : ONE_MORE_MIN) * MIN_MS;
  return { ok: true, log: { ...log, unlocks: [...log.unlocks, { kind, from: now, until }] }, until };
}
