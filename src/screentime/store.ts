import Storage from 'expo-sqlite/kv-store';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { SessionSummary } from '@/engine/session';
import { ScreenTime } from '../../modules/screen-time/src';
import { decide, rollDay, takeUnlock as takeUnlockRule } from './decide';
import { mainList } from './categories';
import { adapt, parseAdapt, type AdaptState, type SuggestionKind } from './adapt';
import { earnFromSet, todayLadder, type EarnResult, type Ladder } from './earn';
import {
  endFocus,
  KEY_LOCK_MAX_MIN,
  logFocus,
  settleFocus,
  startFocus,
  startKeyLock,
  startVault,
  type EndReason,
  type EndResult,
  type FocusChoice,
} from './focus';
import { parseAnchor, trustedTime, type ClockAnchor } from './clock';
import { mergeGaps, mergeReport, nativePrice, parseReport, toNativePlan, type NativePrice } from './plan';
import { applyPending, clearOldSkips, normalizeRules, DEFAULT_RULES } from './rules';
import { dayKey, deviceZone } from './time';
import { refreshRules } from './tokens';
import type { DayLog, Decision, Focus, Rate, ScreenTimeRules, Selection, Unlock } from './types';

/**
 * The colours the phone's own screens use (Android's blocked screen), in solid hex: the app's Still
 * look in the chosen theme. The app sets them once at start (src/app/_layout.tsx); this module has no
 * UI imports of its own, so it runs in tests as plain Node. Without them the phone keeps its defaults.
 */
export type NativeTheme = Record<
  'ground' | 'surface' | 'raised' | 'line' | 'chalk' | 'chalk2' | 'muted' | 'vial' | 'vialInk' | 'vialText',
  string
>;
let nativeTheme: NativeTheme | null = null;
export function setNativeTheme(t: NativeTheme): void {
  nativeTheme = t;
}

/**
 * The exercise the blocked screen states its price in, with its rate (skill boost included). Set by
 * the app at start (src/app/_layout.tsx), like the colours, so this module keeps no UI imports.
 */
export type PriceSource = (rules: ScreenTimeRules) => { rate: Rate; unit: string } | null;
let priceSource: PriceSource | null = null;
export function setPriceSource(f: PriceSource): void {
  priceSource = f;
}

/** Today's price for the blocked screen; never stops a sync. */
function priceNow(rules: ScreenTimeRules, today: DayLog, adaptState: AdaptState | null, now: number): NativePrice | null {
  try {
    const learned = adaptState?.day === today.day ? adaptState : null;
    return nativePrice(rules, todayLadder(rules, today, learned, now, deviceZone), priceSource?.(rules) ?? null);
  } catch {
    return null;
  }
}

/**
 * Screen time state on the phone: the rules, and a log per day (today plus
 * the last two weeks, for history). Everything stays on the device.
 *
 * `syncScreenTime()` is the one place the app talks to the native blocking:
 * it takes in what happened while the app was closed, applies any change that
 * has come due, saves, and hands the native side a fresh plan. Call it on app
 * open, on return to the foreground, after a rule change and after a set.
 */

const RULES_KEY = 'screentime.rules.v1';
/** A second copy: a damaged rules file must not quietly turn protection off. */
const RULES_BACKUP_KEY = 'screentime.rules.backup.v1';
const DAYS_KEY = 'screentime.days.v1';
const META_KEY = 'screentime.meta.v1';
const FOCUS_KEY = 'screentime.focus.v1';
/** Days of screen time kept: two months, for monthly stats (the pattern rules read only the last 14). */
export const HISTORY_DAYS = 62;

export type Availability =
  /** No native support in this build (Expo Go, web, an iPhone build without SCREEN_TIME=1, iOS < 17.4). */
  | 'unsupported'
  /** Supported but the user hasn't given access yet (or took it away). */
  | 'needs-permission'
  | 'ready';

export interface Meta {
  /** The user has finished setup at least once. */
  setUp: boolean;
  /** Screen Time access was approved once and is now gone: protection was switched off outside Trueline. */
  permissionLost: boolean;
  /** Last time the native side was given a plan (ms). */
  lastSync: number | null;
  /** When access was first found missing (the start of a protection gap). */
  lostSince: number | null;
  /** iOS: the system expired the stored app lists; they must be picked again. */
  tokensExpired: boolean;
  /** Workout focus on the exercise screen: off (null), for the set, or a number of minutes. */
  focusChoice: FocusChoice | null;
  /** A workout focus blocks every app except the always-allowed ones, not just the blocked list. */
  focusBlockAll: boolean;
  /** The QR key that ends a key lock (its secret is what the code holds). */
  key: { secret: string; createdAt: number } | null;
  /** The last time the wall clock and the phone's boot clock agreed (see clock.ts). */
  clock: ClockAnchor | null;
  /** "Turn off" was asked for and is waiting (Standard: midnight; Strict: 24 h). */
  turnOffPending: boolean;
  /** The last day a set earned time ("YYYY-MM-DD"), kept past the stored history for the coming-back bonus. */
  lastSetDay: string | null;
  /** What the last two weeks taught about prices (adapt.ts), worked out once a day. */
  adapt: AdaptState | null;
  /** Suggestions put off with "Not now", by kind, until a day ("YYYY-MM-DD"). */
  adaptHidden: Partial<Record<SuggestionKind, string>>;
  /**
   * The backflip badge: how many days the user landed a backflip. Just for show: it never opens
   * screen time (a reward for a risky move is what app stores turn away).
   */
  flipDays: number;
  /** The day ("YYYY-MM-DD") the badge last went up. */
  flipDay?: string | null;
}

const DEFAULT_META: Meta = {
  setUp: false,
  permissionLost: false,
  lastSync: null,
  lostSince: null,
  tokensExpired: false,
  focusChoice: null,
  focusBlockAll: false,
  key: null,
  clock: null,
  turnOffPending: false,
  lastSetDay: null,
  adapt: null,
  adaptHidden: {},
  flipDays: 0,
};

function read<T>(key: string, parse: (raw: unknown) => T, fallback: T): T {
  try {
    const raw = Storage.getItemSync(key);
    return raw ? parse(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
}

/** A stored value: missing, readable, or there but unreadable (damaged). */
function readRaw(key: string): { state: 'missing' } | { state: 'ok'; value: unknown } | { state: 'bad' } {
  try {
    const raw = Storage.getItemSync(key);
    if (!raw) return { state: 'missing' };
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? { state: 'ok', value } : { state: 'bad' };
  } catch {
    return { state: 'bad' };
  }
}

/** A save failed since the app started (storage full or broken): the user is told, not left guessing. */
let saveFailed = false;

function write(key: string, value: unknown): boolean {
  try {
    Storage.setItemSync(key, JSON.stringify(value));
    return true;
  } catch {
    saveFailed = true;
    return false;
  }
}

const SAVE_FAILED = "Screen Time changes couldn't be saved on this phone (its storage may be full). They will be lost if Trueline closes.";
const RULES_UNREADABLE =
  "Your Screen Time rules couldn't be read. Blocking keeps the rules the phone already had; set your rules again to fix this.";

/**
 * The rules file and its backup were both there but unreadable. Until the user saves rules again,
 * the defaults (an empty blocked list) are neither saved over them nor sent to the phone: that
 * would quietly unblock everything.
 */
let rulesUnreadable = false;

/** Last good clock reading, kept in memory between syncs (saved in meta). */
let anchor: ClockAnchor | null | undefined;
let clockChanged = false;

/**
 * "Now" for every Screen Time decision: the wall clock, unless the user moved it (clock.ts).
 * Falls back to the wall clock where the native module isn't there.
 */
export function screenTimeNow(wall = Date.now()): number {
  if (anchor === undefined) anchor = parseAnchor(loadMeta().clock);
  let reading = null;
  try {
    reading = ScreenTime?.clock?.() ?? null;
  } catch {
    reading = null;
  }
  const t = trustedTime(anchor, wall, reading);
  anchor = t.anchor;
  clockChanged = t.jumped;
  return t.now;
}

const CLOCK_CHANGED =
  "Your phone's clock was changed, so Trueline keeps to the time that has really passed: your locks and limits carry on as before. If you were correcting a wrong clock, restart your phone and Trueline will use the new time.";

function isLog(x: unknown): x is DayLog {
  const o = x as DayLog;
  return !!o && typeof o.day === 'string' && Array.isArray(o.grants) && Array.isArray(o.unlocks) && typeof o.usedMin === 'number';
}

export function loadRules(): ScreenTimeRules {
  const main = readRaw(RULES_KEY);
  if (main.state === 'ok') return normalizeRules(main.value);
  const backup = readRaw(RULES_BACKUP_KEY);
  if (backup.state === 'ok') return normalizeRules(backup.value);
  rulesUnreadable = main.state === 'bad' || backup.state === 'bad';
  return DEFAULT_RULES;
}

/** Saved days, newest first. */
export function loadDays(): DayLog[] {
  return read(DAYS_KEY, (raw) => (Array.isArray(raw) ? raw.filter(isLog) : []), []);
}

export function loadMeta(): Meta {
  return read(
    META_KEY,
    (raw) => {
      const o = raw as Partial<Meta>;
      const hidden = o?.adaptHidden && typeof o.adaptHidden === 'object' ? o.adaptHidden : {};
      const flipDays = typeof o?.flipDays === 'number' && Number.isFinite(o.flipDays) && o.flipDays >= 0 ? Math.floor(o.flipDays) : 0;
      return { ...DEFAULT_META, ...o, clock: parseAnchor(o?.clock), adapt: parseAdapt(o?.adapt), adaptHidden: hidden, flipDays };
    },
    DEFAULT_META,
  );
}

function parseFocus(raw: unknown): Focus | null {
  const o = raw as Focus | null;
  if (!o || (o.kind !== 'set' && o.kind !== 'timed' && o.kind !== 'key') || typeof o.startedAt !== 'number' || typeof o.until !== 'number')
    return null;
  // Never trust a stored focus longer than its hard cap (a key lock may run longer than a workout).
  const cap = o.kind === 'key' ? KEY_LOCK_MAX_MIN * 60_000 : 3 * 60 * 60_000;
  if (o.until - o.startedAt > cap || o.until <= o.startedAt) return null;
  return { kind: o.kind, startedAt: o.startedAt, until: o.until, strict: o.strict === true, blockAll: o.blockAll === true, ...(o.vault === true && { vault: true }) };
}

export function loadFocus(): Focus | null {
  return read(FOCUS_KEY, parseFocus, null);
}

/** Replace today's log in the history, keeping two weeks. */
export function withToday(days: DayLog[], today: DayLog): DayLog[] {
  return [today, ...days.filter((d) => d.day !== today.day)].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, HISTORY_DAYS);
}

export function availability(): Availability {
  if (!ScreenTime || !ScreenTime.isSupported()) return 'unsupported';
  return ScreenTime.authorizationStatus() === 'approved' ? 'ready' : 'needs-permission';
}

export interface ScreenTimeState {
  rules: ScreenTimeRules;
  today: DayLog;
  days: DayLog[];
  meta: Meta;
  decision: Decision;
  availability: Availability;
  /** Problems the native side reported on the last sync. */
  problems: string[];
  /** The workout focus, if one was started and hasn't been settled yet. */
  focus: Focus | null;
  /** When this state was worked out (screens show times relative to it). */
  now: number;
}

let state: ScreenTimeState | null = null;
const listeners = new Set<(s: ScreenTimeState) => void>();

function build(
  rules: ScreenTimeRules,
  days: DayLog[],
  meta: Meta,
  problems: string[],
  focus: Focus | null,
  now = screenTimeNow(),
): ScreenTimeState {
  const today = rollDay(deviceZone, days[0] ?? null, now);
  return {
    rules,
    today,
    days: withToday(days, today),
    meta,
    focus,
    decision: decide(deviceZone, rules, today, now, focus),
    availability: availability(),
    problems,
    now,
  };
}

export function getScreenTime(): ScreenTimeState {
  return (state ??= build(loadRules(), loadDays(), loadMeta(), [], loadFocus()));
}

function publish(nextIn: ScreenTimeState, persist = true) {
  let next = nextIn;
  if (persist) {
    let ok = true;
    if (!rulesUnreadable) ok = write(RULES_KEY, next.rules) && write(RULES_BACKUP_KEY, next.rules) && ok;
    ok = write(DAYS_KEY, next.days) && ok;
    ok = write(META_KEY, next.meta) && ok;
    ok = write(FOCUS_KEY, next.focus) && ok;
    if (ok) saveFailed = false;
  }
  const extra = [saveFailed && SAVE_FAILED, rulesUnreadable && RULES_UNREADABLE].filter((x): x is string => !!x);
  if (extra.some((m) => !next.problems.includes(m)))
    next = { ...next, problems: [...next.problems.filter((m) => !extra.includes(m)), ...extra] };
  state = next;
  listeners.forEach((l) => l(next));
}

export interface SyncResult {
  /** "Earn time" was tapped on the blocked screen: open the earn screen. */
  openEarn: boolean;
  /** "Scan my key" was tapped on the blocked screen: open the scanner. */
  openScan: boolean;
}

/**
 * Take in what the native side saw, bring the rules up to date, save, and send
 * a fresh plan. Safe to call any time; does nothing native where unsupported.
 */
/**
 * `freshPick`: the blocked apps were just picked again. An expiry the phone noted before that was about the
 * old list (iOS can also post one while access is first granted), so it's dropped rather than shown.
 */
export function syncScreenTime(now = screenTimeNow(), { freshPick = false } = {}): SyncResult {
  const s = getScreenTime();
  let rules = clearOldSkips(deviceZone, applyPending(s.rules, now, s.focus), now);
  let today = rollDay(deviceZone, s.days[0] ?? null, now);
  const meta = { ...s.meta, clock: anchor ?? s.meta.clock };
  let turnedOff = false;
  // A waiting "Turn off" has now applied: finish it, rather than leave Screen Time set up with nothing in it.
  if (meta.turnOffPending && !rules.pending) {
    meta.turnOffPending = false;
    const empty =
      !mainList(rules).apps.length &&
      !mainList(rules).categories.length &&
      !mainList(rules).domains.length &&
      !rules.lockTimes.length &&
      rules.dailyLimitMin === null &&
      !rules.appLimits.length;
    if (empty && meta.setUp) {
      // The same clean-up as turnOff(): no focus left running, no lost-access gap carried on.
      ScreenTime?.stopAll();
      Object.assign(meta, { setUp: false, permissionLost: false, lostSince: null });
      turnedOff = true;
    }
  }
  let openEarn = false;
  let openScan = false;
  let problems: string[] = [];
  // A focus whose time is up goes into history, on the day it ended (not the day the app is next opened).
  const settled = settleFocus(s.focus, now);
  let pastDays = s.days;
  if (settled.record) {
    const ended = dayKey(deviceZone.local(Math.min(settled.record.to, now)));
    const past = ended !== today.day ? pastDays.find((d) => d.day === ended) : undefined;
    if (past)
      pastDays = pastDays.map((d) =>
        d === past && !(d.focuses ?? []).some((x) => x.from === settled.record!.from)
          ? { ...d, focuses: [...(d.focuses ?? []), settled.record!] }
          : d,
      );
    else today = logFocus(deviceZone, today, settled.record, now);
  }
  const focus = turnedOff ? null : settled.focus;
  const avail = availability();
  if (avail === 'needs-permission' && meta.setUp) {
    meta.permissionLost = true;
    meta.lostSince ??= now;
  }
  if (avail === 'ready' && ScreenTime) {
    meta.permissionLost = false;
    if (meta.lostSince !== null) {
      // Access is back: the time without it is a protection gap.
      today = { ...today, gaps: mergeGaps(today.gaps ?? [], [{ from: meta.lostSince, to: now, kind: 'permission' }]) };
      meta.lostSince = null;
    }
    // Taking the report clears it on the phone (unlocks, earned time spent), so only take it when a new plan
    // follows: with unreadable rules the phone keeps its old plan, and its unlocks must stay with it.
    if (meta.setUp && !rulesUnreadable) {
      const report = parseReport(ScreenTime.takeState());
      today = mergeReport(deviceZone, today, report, now);
      openEarn = report?.openEarn === true;
      // Asking for more on the blocked screen counts as leaning on extra time, even without a set.
      if (openEarn) today = { ...today, asks: [...(today.asks ?? []), now] };
      openScan = report?.openScan === true;
      if (report?.tokensExpired && !freshPick) meta.tokensExpired = true;
      // iOS 26.5+ can swap expired app codes for current ones: try that before asking the user to pick
      // their apps again. Swapping codes for the same apps isn't an edit, so it skips the easing checks.
      if (meta.tokensExpired) {
        const refreshed = refreshRules(rules, ScreenTime.refreshTokens?.bind(ScreenTime));
        if (refreshed) {
          rules = refreshed;
          meta.tokensExpired = false;
        }
      }
      // The phone's report was taken above: save it before sending the plan, so a failed send can't lose it.
      publish(build(normalizeRules(rules), withToday(pastDays, today), meta, s.problems, focus, now));
      try {
        problems = ScreenTime.sync(
          JSON.stringify({
            ...toNativePlan(deviceZone, rules, today, now, focus),
            theme: nativeTheme,
            price: priceNow(rules, today, meta.adapt, now),
          }),
        );
        meta.lastSync = now;
      } catch (e) {
        problems = [`Blocking couldn't be updated: ${e instanceof Error ? e.message : String(e)}`];
      }
    }
  }
  rules = normalizeRules(rules);
  // Worked out from the days before today; the same answer however often it runs in a day.
  meta.adapt = adapt(deviceZone, rules, pastDays, meta.adapt, today.day, now, meta.adaptHidden);
  if (clockChanged && meta.setUp) problems = [...problems, CLOCK_CHANGED];
  publish(build(rules, withToday(pastDays, today), meta, problems, focus, now));
  return { openEarn, openScan };
}

/**
 * Start a workout focus (if screen time is set up). Returns the focus, or
 * null when there's nothing to block with.
 */
export function startFocusNow(choice: FocusChoice, now = screenTimeNow()): Focus | null {
  const s = getScreenTime();
  if (!s.meta.setUp) return null;
  const focus = startFocus(s.rules, s.focus, choice, now, s.meta.focusBlockAll);
  publish({ ...s, focus });
  syncScreenTime(now);
  return focus;
}

/**
 * Start a Vault for `minutes` (if screen time is set up). Returns the focus, or null when there's
 * nothing to block with; the Vault then runs as a timer only.
 */
export function startVaultNow(minutes: number, now = screenTimeNow()): Focus | null {
  const s = getScreenTime();
  if (!s.meta.setUp) return null;
  const focus = startVault(s.rules, s.focus, minutes, now, s.meta.focusBlockAll);
  publish({ ...s, focus });
  syncScreenTime(now);
  return focus;
}

/** Lock the apps until the key is scanned (or `hours` at most). Needs a key. */
export function startKeyLockNow(hours: number, blockAll: boolean, now = screenTimeNow()): Focus | null {
  const s = getScreenTime();
  if (!s.meta.setUp || !s.meta.key) return null;
  const focus = startKeyLock(s.focus, hours, now, blockAll);
  publish({ ...s, focus });
  syncScreenTime(now);
  return focus;
}

/** The text a key's QR code holds. */
export const keyText = (secret: string) => `trueline-key:${secret}`;

/** A scanned code: ends the running focus or key lock if it's this phone's key. */
export function scanKey(text: string, now = screenTimeNow()): 'ended' | 'wrong-key' | 'nothing-running' {
  const s = getScreenTime();
  if (!s.meta.key || text.trim() !== keyText(s.meta.key.secret)) return 'wrong-key';
  if (!s.focus || s.focus.until <= now) return 'nothing-running';
  endFocusNow('key', now);
  return 'ended';
}

/** Make a new key (the old one stops working). Refused while a key lock runs: that key is the way out. */
export function newKey(now = screenTimeNow()): boolean {
  const s = getScreenTime();
  if (s.focus?.kind === 'key' && s.focus.until > now) return false;
  // The system's secure random source where the runtime has one; Math.random only as a fallback.
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  publish({ ...s, meta: { ...s.meta, key: { secret, createdAt: now } } });
  return true;
}

export function setFocusBlockAll(on: boolean) {
  const s = getScreenTime();
  publish({ ...s, meta: { ...s.meta, focusBlockAll: on } });
}

/**
 * End the focus: the set finished ("completed"), was left ("abandoned"), or the
 * user pressed End ("manual"). Strict and timed focuses may refuse (see focus.ts).
 */
export function endFocusNow(reason: EndReason, now = screenTimeNow()): EndResult {
  const s = getScreenTime();
  const res = endFocus(s.focus, reason, now);
  if (res.ended) {
    publish({ ...s, focus: null, days: withToday(s.days, logFocus(deviceZone, s.today, res.record, now)) });
    syncScreenTime(now);
  }
  return res;
}

export function setFocusChoice(choice: FocusChoice | null) {
  const s = getScreenTime();
  publish({ ...s, meta: { ...s.meta, focusChoice: choice } });
}

/**
 * Pick the blocked apps again after iOS expired the stored lists. The old app codes no longer block anything,
 * so this is a repair, not removing apps: it applies at once even in Strict (where a different-looking list
 * would otherwise be refused as "taking apps off").
 */
export function repairBlocked(picked: Selection): boolean {
  const s = getScreenTime();
  if (!s.meta.tokensExpired) return false;
  publish({ ...s, rules: { ...s.rules, blocked: picked }, meta: { ...s.meta, tokensExpired: false } });
  syncScreenTime(screenTimeNow(), { freshPick: true });
  return true;
}

/** Save new rules (already checked with requestChange) and apply them. */
export function saveRules(rules: ScreenTimeRules) {
  // The user set their rules again: they replace whatever couldn't be read.
  rulesUnreadable = false;
  const s = getScreenTime();
  publish({ ...s, rules });
  syncScreenTime();
}

/**
 * Setup is done: switch Screen Time on. `pickedBlocked` says the blocked apps were picked again during
 * setup, which replaces any expired app list; a list kept from before still needs picking again.
 */
export function markSetUp(pickedBlocked = false) {
  const s = getScreenTime();
  const tokensExpired = s.meta.tokensExpired && !pickedBlocked;
  publish({ ...s, meta: { ...s.meta, setUp: true, permissionLost: false, tokensExpired } });
  syncScreenTime(screenTimeNow(), { freshPick: pickedBlocked });
}

/** "Turn off" is waiting to apply: when it does, Screen Time is switched off fully (see syncScreenTime). */
export function markTurnOffPending() {
  const s = getScreenTime();
  publish({ ...s, meta: { ...s.meta, turnOffPending: true } });
}

/** Turn Screen Time off completely (only offered when the rules allow it). */
export function turnOff() {
  ScreenTime?.stopAll();
  const s = getScreenTime();
  publish({ ...s, focus: null, meta: { ...s.meta, setUp: false, permissionLost: false, lostSince: null } });
}

/** Where today stands on the ladder, at today's prices. */
export function currentLadder(s: ScreenTimeState = getScreenTime()): Ladder {
  return todayLadder(s.rules, s.today, s.meta.adapt?.day === s.today.day ? s.meta.adapt : null, s.now, deviceZone);
}

/** "Not now" on a suggestion: hide it for a week. */
export function hideSuggestion(kind: SuggestionKind, now = screenTimeNow()) {
  const s = getScreenTime();
  const until = dayKey(deviceZone.local(now + 7 * 86_400_000));
  const adaptHidden = { ...s.meta.adaptHidden, [kind]: until };
  const state = s.meta.adapt ? { ...s.meta.adapt, suggestions: s.meta.adapt.suggestions.filter((x) => x.kind !== kind) } : null;
  publish({ ...s, meta: { ...s.meta, adaptHidden, adapt: state } });
}

/** Credit a finished, verified set. Call once per saved set. */
export function creditSet(
  summary: SessionSummary,
  sessionId: string,
  demo: boolean,
  boost = 1,
  now = screenTimeNow(),
  /** A won challenge card, and the ladder step it was picked for. */
  card: { step: number } | null = null,
): EarnResult | null {
  const s = getScreenTime();
  if (!s.meta.setUp) return null;
  // Came back after a break: the last day with a set was two or more days ago.
  const today = rollDay(deviceZone, s.days[0] ?? null, now);
  const lastDay =
    s.days.find((d) => d.day !== today.day && d.grants.length > 0)?.day ?? (s.meta.lastSetDay !== today.day ? s.meta.lastSetDay : null);
  // Calendar days between the two day keys (UTC dates, so clock changes can't shave an hour off).
  const utcDay = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  const cameBack = !!lastDay && Math.round((utcDay(today.day) - utcDay(lastDay)) / 86_400_000) >= 2;
  const state = adapt(deviceZone, s.rules, s.days, s.meta.adapt, today.day, now, s.meta.adaptHidden);
  const res = earnFromSet(deviceZone, s.rules, s.days[0] ?? today, { summary, sessionId, demo, cameBack, boost, ...(card ? { cardWon: true, cardStep: card.step } : {}) }, now, state);
  if (res.reason === 'earned' || res.reason === 'progress') {
    // A set that didn't finish an hour is still kept: its work carries over to the next set.
    publish({ ...s, days: withToday(s.days, res.log), meta: { ...s.meta, adapt: state, lastSetDay: res.log.day } });
    // The blocked screen's price changes with every set (progress lowers it): send it along.
    syncScreenTime(now);
  }
  return res;
}

/**
 * The backflip badge, after a saved set: the first day's landed flip adds a day to it. It's only a
 * badge; flips earn screen time like any other set (and only so many a day, see earn.ts).
 * Returns the new day count when it went up, else null.
 */
export function creditFlipBadge(summary: SessionSummary, demo: boolean, now = screenTimeNow()): number | null {
  if (summary.exercise !== 'backflip' || demo || summary.totalReps <= 0) return null;
  const s = getScreenTime();
  const day = dayKey(deviceZone.local(now));
  if (s.meta.flipDay === day) return null;
  const flipDays = s.meta.flipDays + 1;
  publish({ ...s, meta: { ...s.meta, flipDays, flipDay: day } });
  return flipDays;
}

/** The strictness level's way out, taken in the app (the blocked screen uses the native side directly). */
export function unlockNow(kind: Unlock['kind'], now = screenTimeNow()) {
  const s = getScreenTime();
  const res = takeUnlockRule(deviceZone, s.rules, s.today, kind, now, s.focus);
  if (!res.ok) return res;
  if (s.availability === 'ready' && ScreenTime) {
    // The native side records it (and wakes up to block again when it ends); the sync reads it back.
    ScreenTime.takeUnlock(kind, Math.round((res.until - now) / 60_000));
  } else {
    publish({ ...s, days: withToday(s.days, res.log) });
  }
  // The phone stamps the unlock with its own clock, a moment after `now`. Read it back with a clock
  // that isn't earlier, or the unlock looks like it hasn't started and the app still shows "blocked".
  syncScreenTime(Math.max(now, screenTimeNow()));
  return res;
}

function subscribe(onChange: () => void) {
  const l = () => onChange();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useScreenTime(): ScreenTimeState {
  return useSyncExternalStore(subscribe, getScreenTime);
}

/** Refresh the decision on a timer while a screen shows it (lock times start and end on their own). */
export function useScreenTimeTick(): ScreenTimeState {
  const s = useScreenTime();
  const refresh = useCallback(() => {
    const cur = getScreenTime();
    const now = screenTimeNow();
    // A waiting change came due or a focus ran out: that needs a full sync (saved and sent to the
    // phone), or the screen keeps saying "starts at 00:00" after midnight.
    if ((cur.rules.pending && cur.rules.pending.effectiveAt <= now) || (cur.focus && cur.focus.until <= now)) {
      syncScreenTime(now);
      return;
    }
    // Only the decision changes on a tick: nothing new to save to disk.
    publish(build(cur.rules, cur.days, cur.meta, cur.problems, cur.focus, now), false);
  }, []);
  useEffect(() => {
    const wait = Math.max(1000, Math.min(60_000, s.decision.nextChange - screenTimeNow() + 500));
    const t = setTimeout(refresh, wait);
    return () => clearTimeout(t);
  }, [s.decision.nextChange, refresh]);
  return s;
}
