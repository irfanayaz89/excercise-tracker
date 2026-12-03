import type { Exercise } from '@/engine/types';

/**
 * Screen time rules, decided entirely on the phone. These types are shared by
 * the rules engine (pure TypeScript, tested in Node) and, later, the native
 * iPhone/Android modules that apply its decisions. See docs/SCREEN_TIME_PLAN.md.
 */

/**
 * A set of apps, categories and websites picked by the user. On iPhone these
 * are opaque system tokens (we never learn which apps they are); on Android,
 * package names. The engine only compares them as strings.
 */
export interface Selection {
  apps: string[];
  categories: string[];
  domains: string[];
}

export type Strictness = 'nudge' | 'standard' | 'strict';

/**
 * A named list of apps, categories and sites the user makes once ("Social", "Chat") and then uses
 * in any rule: always blocked, an app limit, a lock time. Rules that use one keep a linked copy of
 * its apps (`catId`), refreshed whenever it changes, so the rest of the app and the phone only ever
 * see plain lists.
 */
export interface AppCategory {
  id: string;
  name: string;
  apps: Selection;
}

/** A recurring window when apps can't be opened at all (plan §2). */
export interface LockTime {
  id: string;
  name: string;
  /** Days the window starts on: 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** Local wall-clock "HH:MM". End may be earlier than start: the window then crosses midnight. */
  start: string;
  end: string;
  /** The main blocked apps, every app except the always-allowed ones, or its own selection. */
  apps: 'main' | 'all' | Selection;
  /** Earned time may open the apps during this window (off = truly locked). */
  earnable: boolean;
  enabled: boolean;
  /** Local date "YYYY-MM-DD" of a skipped occurrence (the one starting that day). */
  skipDate: string | null;
  /** Its own list is a category's (kept in step with it). */
  catId?: string;
}

/** Minutes earned per unit of work, per exercise (plan §4). */
export interface Rate {
  /** Counted exercises: minutes per clean rep and per flagged rep. */
  perCleanRep?: number;
  perFlaggedRep?: number;
  /** Timed exercises: minutes per 10 s in good form. */
  per10s?: number;
}

export interface EarningRules {
  enabled: boolean;
  rates: Record<Exercise, Rate>;
  /** Most minutes that can be earned in one day: a safety net, the doubling is the real brake. */
  dailyCapMin: number;
  /**
   * The ladder: once the daily limit is used, each step opens `stepMin` more minutes. The first
   * step costs `firstStepPe` push-up equivalents and each one after costs twice the one before
   * (10, 20, 40, 80…). Work carries over towards the next step until midnight.
   */
  firstStepPe: number;
  stepMin: number;
  /** Learn from the last two weeks and move the price of the first extra hour (see adapt.ts). */
  adaptive: boolean;
}

/**
 * A daily limit for a group of apps of its own ("Instagram 20 min", "YouTube 1 h"), on top of
 * the main daily limit. Earned time doesn't open them: the limit is the limit.
 */
export interface AppLimit {
  id: string;
  name: string;
  apps: Selection;
  /** Minutes a day (null = no time limit). */
  dailyMin: number | null;
  /** Opens a day (null = no limit). Android only: iPhone can't count opens. */
  opensPerDay: number | null;
  enabled: boolean;
  /** Its apps are a category's (kept in step with it). */
  catId?: string;
}

/** A pause before a blocked app opens outside lock times and limits (a speed bump, not a block). */
export interface PauseRules {
  enabled: boolean;
  /** The first wait of the day; each pass taken adds 5 s, up to a minute. */
  seconds: number;
}

/** The part of the rules a change can affect (pending changes store a full copy of it). */
export interface RulesCore {
  /** The apps picked straight into the blocked list. The list in force also has `blockedCats` (see mainList). */
  blocked: Selection;
  allowed: Selection;
  /** The user's own categories (at most MAX_CATEGORIES). */
  categories: AppCategory[];
  /** Categories that are always part of the blocked list. */
  blockedCats: string[];
  /** null = no daily limit (lock times only). */
  dailyLimitMin: number | null;
  lockTimes: LockTime[];
  earning: EarningRules;
  strictness: Strictness;
  /** Per-app daily limits (at most MAX_APP_LIMITS). */
  appLimits: AppLimit[];
  pause: PauseRules;
  /** Android: hide notifications from apps while they're blocked. */
  silenceNotifications: boolean;
}

export interface ScreenTimeRules extends RulesCore {
  version: 1;
  /** Strict: the lock period ends here (epoch ms). After it, Strict behaves as Standard. */
  strictUntil: number | null;
  /** A loosening change waiting to take effect (Standard: next midnight; Strict: 24 h). */
  pending: { effectiveAt: number; next: RulesCore } | null;
}

/** Minutes earned from one finished set. */
export interface Grant {
  id: string;
  at: number;
  minutes: number;
  exercise: Exercise;
  sessionId: string;
  /** The set's work in push-up equivalents: the day's total climbs the ladder. Missing on older grants. */
  pe?: number;
  /** A bonus on top of the ladder (the day's first landed backflip), not a set's own minutes. */
  bonus?: 'flip';
}

/** A temporary opening: an emergency unlock (Standard) or "1 more minute" (Nudge). */
export interface Unlock {
  kind: 'emergency' | 'one-more';
  from: number;
  until: number;
}

/**
 * Workout Focus Mode: the blocked apps stay closed during a set or a timed
 * challenge. Every focus has an end the phone knows about, so a crash or an
 * abandoned workout can never leave someone locked out.
 */
export interface Focus {
  /**
   * "set": ends when the set ends. "timed": stays for the chosen minutes. "key": stays until the
   * user scans their key (or the safety end).
   */
  kind: 'set' | 'timed' | 'key';
  startedAt: number;
  /** Planned end (epoch ms). For "set", a safety cap. */
  until: number;
  /** Started in Strict mode: can't be ended early by backing out or by hand. */
  strict: boolean;
  /** Blocks every app except the always-allowed ones, not just the blocked list. */
  blockAll?: boolean;
}

/** A finished focus, for history and the summary. */
export interface FocusRecord {
  from: number;
  to: number;
  outcome: 'completed' | 'abandoned' | 'expired' | 'ended';
}

/** A stretch when protection wasn't running: access revoked, or the app was stopped. */
export interface Gap {
  from: number;
  to: number;
  kind: 'permission' | 'stopped' | 'killed';
}

/** Everything that happened today; a new day starts a fresh log (earned time expires). */
export interface DayLog {
  /** Local date "YYYY-MM-DD". */
  day: string;
  /** Minutes the blocked apps were used today (reported by the platform). */
  usedMin: number;
  /** Earned minutes so far today, and how many of them were spent. */
  earnedMin: number;
  earnedUsedMin: number;
  /** Of earnedMin, minutes that came from a bonus (the daily backflip bonus), not the ladder. */
  bonusMin?: number;
  grants: Grant[];
  unlocks: Unlock[];
  /** Focus sessions that ended today (optional: older logs don't have it). */
  focuses?: FocusRecord[];
  /** Times protection was off today. */
  gaps?: Gap[];
  /** Per-app limits: minutes used and opens today, by limit id. */
  appUsed?: Record<string, number>;
  appOpens?: Record<string, number>;
  /** Passes taken through the pause screen today (each makes the next wait longer). */
  pauses?: number;
  /** When the daily limit first ran out today (adaptive strictness looks for early mornings). */
  limitAt?: number;
  /** Times "Earn time" was tapped on the blocked screen today (wanting more, even without a set). */
  asks?: number[];
}

/** Why the blocked apps are closed right now. */
export type BlockReason = 'focus' | 'lock' | 'limit';

/** What the platform should do right now (plan §5). */
export interface Decision {
  /** The main blocked apps are blocked. */
  blocked: boolean;
  reason: BlockReason | null;
  /** The lock time blocking them (the one ending last, when several overlap). */
  lock: { id: string; name: string; until: number } | null;
  /** Open because earned minutes are being spent (re-block when they run out). */
  usingEarned: boolean;
  earnedLeftMin: number;
  /** Daily-limit minutes left (null = no daily limit). */
  limitLeftMin: number | null;
  /** Open because of a temporary unlock, until this time. */
  unlockedUntil: number | null;
  /** Exercise can open the apps now (offered on the blocked screen). */
  canEarn: boolean;
  /** Options the blocked screen may offer. */
  emergency: { available: boolean; minutes: number };
  oneMore: { available: boolean; left: number };
  /** Lock times with their own app selection that are blocking right now. */
  ownLocks: { id: string; name: string; until: number; apps: Selection }[];
  /** A workout focus is running (it blocks the main apps, earned time doesn't open them). */
  focus: { kind: Focus['kind']; until: number; strict: boolean } | null;
  /** The block covers every app except the always-allowed ones. */
  blockAll: boolean;
  /** Per-app limits used up today (time or opens). */
  limitBlocks: { id: string; name: string; apps: Selection; why: 'time' | 'opens' }[];
  /** The next moment the decision may change on its own (lock start/end, unlock end, midnight). */
  nextChange: number;
}
