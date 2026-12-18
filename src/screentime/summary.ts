import { addDays, occurrences, type Zone } from './time';
import type { DayLog, ScreenTimeRules } from './types';
import type { EarnWait } from './decide';

/** "45 min", "1 h", "1 h 30 min". */
export function formatMin(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "07:00", or "Tue 07:00" when it isn't today. */
export function formatClock(zone: Zone, at: number, now: number): string {
  const a = zone.local(at);
  const n = zone.local(now);
  const hhmm = `${String(Math.floor(a.min / 60)).padStart(2, '0')}:${String(a.min % 60).padStart(2, '0')}`;
  if (a.y === n.y && a.m === n.m && a.d === n.d) return hhmm;
  const t = addDays(n.y, n.m, n.d, 1);
  if (a.y === t.y && a.m === t.m && a.d === t.d) return `tomorrow ${hhmm}`;
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][a.dow]} ${hhmm}`;
}

/** "Sleep lock", but "Gym lock" for a lock named "Gym" and "Night lock" for one named "Night lock". */
const lockName = (name: string) => (/\block$/i.test(name) ? name : `${name} lock`);

/**
 * What a set does during a lock earned time can't open, for Earn and Today: "Work lock until
 * 17:00. What you earn now opens your apps after it, until midnight."
 */
export function earnWaitText(zone: Zone, w: EarnWait, now: number): string {
  const head = `${lockName(w.name)} until ${formatClock(zone, w.until, now)}.`;
  return w.today
    ? `${head} What you earn now opens your apps after it, until midnight.`
    : `${head} Earned time can't open apps during it and ends at midnight, so a set now won't unlock anything. It still counts for your history.`;
}

/** The same after a set that earned minutes: "Added to today's screen time, for after the Work lock (17:00)." */
export function earnedWaitText(zone: Zone, w: EarnWait, now: number): string {
  const at = formatClock(zone, w.until, now);
  return w.today
    ? `Added to today's screen time, for after the ${lockName(w.name)} (${at}).`
    : `Saved, but the ${lockName(w.name)} lasts until ${at} and earned time ends at midnight, so it can't open apps today.`;
}

/** "Thu 24 Dec": a day further off than formatClock's "Tue 07:00" can name. */
export function formatDate(zone: Zone, at: number): string {
  const a = zone.local(at);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][a.dow];
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][a.m - 1];
  return `${day} ${a.d} ${month}`;
}

export interface Window {
  id: string;
  name: string;
  start: number;
  end: number;
  earnable: boolean;
}

/** Lock windows that touch the local day containing `now`, clipped to it (for the day timeline). */
export function windowsToday(zone: Zone, rules: ScreenTimeRules, now: number): { dayStart: number; dayEnd: number; windows: Window[] } {
  const l = zone.local(now);
  const dayStart = zone.at(l.y, l.m, l.d, 0);
  const t = addDays(l.y, l.m, l.d, 1);
  const dayEnd = zone.at(t.y, t.m, t.d, 0);
  const windows: Window[] = [];
  for (const lock of rules.lockTimes) {
    for (const o of occurrences(zone, lock, dayStart, 1)) {
      if (o.end <= dayStart || o.start >= dayEnd) continue;
      windows.push({
        id: lock.id,
        name: lock.name,
        start: Math.max(o.start, dayStart),
        end: Math.min(o.end, dayEnd),
        earnable: lock.earnable,
      });
    }
  }
  return { dayStart, dayEnd, windows: windows.sort((a, b) => a.start - b.start) };
}

/** The next lock time to start (or the one running), for "Sleep at 22:00". */
export function nextLock(
  zone: Zone,
  rules: ScreenTimeRules,
  now: number,
): { name: string; start: number; end: number; running: boolean } | null {
  let best: { name: string; start: number; end: number; running: boolean } | null = null;
  for (const lock of rules.lockTimes) {
    for (const o of occurrences(zone, lock, now, 7)) {
      if (o.end <= now) continue;
      const cand = { name: lock.name, start: o.start, end: o.end, running: o.start <= now };
      if (!best || (cand.running && !best.running) || (cand.running === best.running && cand.start < best.start)) best = cand;
    }
  }
  return best;
}

/** One day for the history list. */
export interface DaySummary {
  day: string;
  usedMin: number;
  earnedMin: number;
  sets: number;
  unlocks: number;
  overLimit: boolean;
  /** Minutes in completed or expired workout focus. */
  focusMin: number;
  /** Minutes protection was off (access revoked, or the app stopped). */
  offMin: number;
}

export function summarizeDays(rules: ScreenTimeRules, days: DayLog[]): DaySummary[] {
  return days.map((d) => ({
    day: d.day,
    usedMin: d.usedMin,
    earnedMin: d.earnedMin,
    sets: d.grants.length,
    unlocks: d.unlocks.length,
    overLimit: rules.dailyLimitMin !== null && d.usedMin >= rules.dailyLimitMin,
    focusMin: Math.round((d.focuses ?? []).reduce((n, f) => n + Math.max(0, f.to - f.from), 0) / 60_000),
    offMin: Math.round((d.gaps ?? []).reduce((n, g) => n + Math.max(0, g.to - g.from), 0) / 60_000),
  }));
}

/**
 * An amount of work in one exercise's terms: "20 push-ups", "8 pull-ups", "a 2 min plank".
 * Rates are push-up equivalents per clean rep (or per 10 s in good form), so this is the work
 * the ladder asks for, said the way you'd do it.
 */
export function workText(r: { perCleanRep?: number; per10s?: number }, pe: number, unit: string): string {
  if (r.per10s !== undefined) {
    // Up to the next 5 s: always enough to earn it, and easier to read than "a 42 s plank".
    const s = r.per10s > 0 ? Math.ceil(Math.ceil((pe / r.per10s) * 10 - 1e-9) / 5) * 5 : 0;
    const m = Math.floor(s / 60);
    const rest = s % 60;
    const time = m === 0 ? `${s} s` : rest === 0 ? `${m} min` : `${m} min ${rest} s`;
    return `a ${time} ${unit}`;
  }
  const n = r.perCleanRep ? Math.ceil(pe / r.perCleanRep - 1e-9) : 0;
  // One of them: "1 backflip", "1 crunch".
  const one = unit.endsWith('ches') ? unit.slice(0, -2) : unit.endsWith('s') ? unit.slice(0, -1) : unit;
  return `${n} ${n === 1 ? one : unit}`;
}

/** What one step of the ladder is called: "hour" for an hour, otherwise its length ("30 min"). */
export const stepWord = (stepMin: number) => (stepMin === 60 ? 'hour' : formatMin(stepMin));

/**
 * The ladder in one exercise, one entry per step: "+30 min: 25 squats · +30 min: 50 squats · …".
 * Joined with " · " so plan rows can put each on its own line.
 */
export function ladderText(rules: ScreenTimeRules, steps = 3, ex: keyof ScreenTimeRules['earning']['rates'] = 'pushup', unit = 'push-ups'): string {
  const e = rules.earning;
  const most = Math.max(1, Math.min(steps, Math.floor(e.dailyCapMin / e.stepMin)));
  return Array.from({ length: most }, (_, i) => `+${formatMin(e.stepMin)}: ${workText(e.rates[ex], e.firstStepPe * 2 ** i, unit)}`).join(' · ');
}

/** "1h20", "45m", "2h": the big time-left figure on Home. */
export function formatShort(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

/** Today's minutes in the blocked apps: the free allowance plus what was earned, and how much of each is used. */
export interface DayBudget {
  free: number;
  earned: number;
  freeUsed: number;
  earnedUsed: number;
  used: number;
  left: number;
  total: number;
}

/** Null without a daily limit (there's no budget to show, only use). */
export function dayBudget(rules: ScreenTimeRules, log: DayLog): DayBudget | null {
  if (rules.dailyLimitMin === null) return null;
  const free = rules.dailyLimitMin;
  const freeUsed = Math.min(free, Math.max(0, log.usedMin));
  const earned = Math.max(0, log.earnedMin);
  const earnedUsed = Math.min(earned, Math.max(0, log.earnedUsedMin));
  return {
    free,
    earned,
    freeUsed,
    earnedUsed,
    used: freeUsed + earnedUsed,
    left: free - freeUsed + earned - earnedUsed,
    total: free + earned,
  };
}

export type BudgetDot = 'used' | 'free' | 'earned';

/**
 * The budget as dots, used first, then free minutes left, then earned minutes left: one dot a
 * minute, or one per 2, 3, 5 or 10 minutes when the day is longer than `max` dots.
 */
export function budgetDots(b: DayBudget, max = 120): { per: number; dots: BudgetDot[] } {
  const per = [1, 2, 3, 5, 10].find((p) => Math.ceil(b.total / p) <= max) ?? Math.ceil(b.total / max);
  const n = Math.ceil(b.total / per);
  const used = Math.min(n, Math.round(b.used / per));
  const earnedLeft = Math.min(n - used, Math.round((b.earned - b.earnedUsed) / per));
  const free = n - used - earnedLeft;
  return { per, dots: [...Array(used).fill('used'), ...Array(free).fill('free'), ...Array(earnedLeft).fill('earned')] };
}
