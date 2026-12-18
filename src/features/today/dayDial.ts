import { formatClock, formatMin, windowsToday, type DayBudget } from '@/screentime/summary';
import type { Zone } from '@/screentime/time';
import type { Decision, ScreenTimeRules } from '@/screentime/types';

/**
 * What Living light's Today dial shows: the day as 24 hours round, the parts of it locked (lock
 * times and a running focus) and the time now, as fractions of the day; and in words, what the
 * number in the middle is and what happens next.
 */
export interface DayDial {
  /** Where now is round the day, 0 (midnight) to 1. */
  nowF: number;
  /** Locked stretches of today as [from, to] fractions of the day. */
  locks: [number, number][];
  /** The names of today's locks, for the key ("Locked: Sleep, Work"); empty when nothing locks today. */
  names: string[];
  /** Under the number in the middle. */
  sub: string;
  /** Under the dial: when the apps open or lock next, and how much is used. */
  line: string;
}

/** "at 17:00", or "tomorrow at 07:00" / "Mon at 07:00" when it isn't today. */
function at(zone: Zone, ms: number, now: number): string {
  const c = formatClock(zone, ms, now);
  return c.includes(' ') ? c.replace(' ', ' at ') : `at ${c}`;
}

export function dayDial(zone: Zone, rules: ScreenTimeRules, d: Decision, budget: DayBudget, now: number): DayDial {
  const { dayStart, dayEnd, windows } = windowsToday(zone, rules, now);
  const span = Math.max(1, dayEnd - dayStart);
  const f = (ms: number) => Math.min(1, Math.max(0, (ms - dayStart) / span));
  const locks: [number, number][] = windows.map((w) => [f(w.start), f(w.end)]);
  const names = [...new Set(windows.map((w) => w.name))];
  if (d.focus && d.focus.until > now) {
    locks.push([f(now), f(d.focus.until)]);
    if (!names.includes('Focus')) names.push('Focus');
  }

  // The next lock to start later today, after `from`.
  const nextAfter = (from: number) => windows.find((w) => w.start > from && w.start < dayEnd);
  const then = (from: number) => {
    const n = nextAfter(from);
    return n ? `, then ${n.name} locks ${at(zone, n.start, now)}` : '';
  };
  const usedText = budget.used < 0.5 ? 'None used yet.' : `${formatMin(budget.used)} of ${formatMin(budget.total)} used.`;

  let line: string;
  if (d.blocked && d.reason === 'focus' && d.focus) {
    line = `Opens when focus ends ${at(zone, d.focus.until, now)}${then(d.focus.until)}.`;
  } else if (d.blocked && d.reason === 'lock' && d.lock) {
    line = `Opens ${at(zone, d.lock.until, now)}${then(d.lock.until)}.`;
  } else if (d.blocked) {
    line = d.canEarn ? "Today's time is used up. A set earns more." : "Today's time is used up.";
  } else {
    const n = nextAfter(now);
    const open = n ? `Open till ${n.name} ${at(zone, n.start, now)}.` : 'No more locks today.';
    line = `${d.usingEarned ? 'On earned time now. ' : ''}${open} ${usedText}`;
  }

  return { nowF: f(now), locks, names, sub: budget.left > 0 ? 'to use while it’s open' : 'left today', line };
}
