import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';
import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { getSession, listSessions } from '@/storage/history';
import { earnBoost, SKILLS, skillsMetBy, type Skill } from './skills';

/** When each skill was unlocked, and by which saved set (null when it came from older history). */
export interface Unlock {
  at: number;
  sessionId: string | null;
}

export interface SkillState {
  unlocked: Record<string, Unlock>;
  /** Sets saved before the skill tree existed have been looked through once. */
  backfilled: boolean;
}

const KEY = 'skills.v1';
const EMPTY: SkillState = { unlocked: {}, backfilled: false };
const KNOWN = new Set(SKILLS.map((k) => k.id));

export function normalizeSkills(raw: unknown): SkillState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const u = o.unlocked && typeof o.unlocked === 'object' ? (o.unlocked as Record<string, unknown>) : {};
  const unlocked: Record<string, Unlock> = {};
  for (const [id, v] of Object.entries(u)) {
    // A skill since renamed or removed is dropped; a broken entry too.
    if (!KNOWN.has(id) || !v || typeof v !== 'object') continue;
    const at = (v as { at?: unknown }).at;
    const sid = (v as { sessionId?: unknown }).sessionId;
    if (typeof at !== 'number' || !Number.isFinite(at)) continue;
    unlocked[id] = { at, sessionId: typeof sid === 'string' ? sid : null };
  }
  return { unlocked, backfilled: o.backfilled === true };
}

let state: SkillState | null = null;
const listeners = new Set<() => void>();

function save(next: SkillState): void {
  state = next;
  try {
    Storage.setItemSync(KEY, JSON.stringify(next));
  } catch {
    // Non-fatal: skills are worked out again from history next time.
  }
  for (const l of listeners) l();
}

/**
 * Skills from sets saved before the skill tree existed, oldest first, so each is dated by the set
 * that first showed it. Runs once.
 */
function backfill(from: SkillState): SkillState {
  const unlocked = { ...from.unlocked };
  const rows = listSessions(Number.MAX_SAFE_INTEGER).reverse();
  for (const row of rows) {
    const summary = getSession(row.id)?.summary;
    // Backflip sets saved before screen tests were marked may be a video on a TV: flip badges come
    // only from sets saved from now on.
    if (!summary || summary.exercise === 'backflip') continue;
    for (const k of skillsMetBy(summary)) unlocked[k.id] ??= { at: row.startedAt, sessionId: row.id };
  }
  return { unlocked, backfilled: true };
}

export function getSkills(): SkillState {
  if (state) return state;
  let loaded = EMPTY;
  try {
    const raw = Storage.getItemSync(KEY);
    loaded = raw ? normalizeSkills(JSON.parse(raw)) : EMPTY;
  } catch {
    loaded = EMPTY;
  }
  if (!loaded.backfilled) {
    try {
      save(backfill(loaded));
      return state!;
    } catch {
      // History unreadable: start from what's stored and try again next launch.
    }
  }
  state = loaded;
  return state;
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSkills(): SkillState {
  return useSyncExternalStore(subscribe, getSkills);
}

export function unlockedSet(s: SkillState = getSkills()): Set<string> {
  return new Set(Object.keys(s.unlocked));
}

/** How much more a set of this exercise earns now, from skills already unlocked. */
export function currentBoost(exercise: Exercise): number {
  return earnBoost(exercise, unlockedSet());
}

/**
 * After a set is saved: unlock the skills it shows for the first time. Returns them in tree order
 * (empty for a demo, a screen test, or nothing new).
 */
export function creditSkills(summary: SessionSummary, sessionId: string | null, demo: boolean, now = Date.now()): Skill[] {
  if (demo || !sessionId) return [];
  const cur = getSkills();
  const fresh = skillsMetBy(summary).filter((k) => !cur.unlocked[k.id]);
  if (!fresh.length) return [];
  const unlocked = { ...cur.unlocked };
  for (const k of fresh) unlocked[k.id] = { at: now, sessionId };
  save({ ...cur, unlocked });
  return fresh;
}

/** "Delete all data": skills go with the history they came from. */
export function resetSkills(): void {
  try {
    Storage.removeItemSync(KEY);
  } catch {
    // Ignore: the in-memory state below is what the app shows.
  }
  state = { unlocked: {}, backfilled: true };
  for (const l of listeners) l();
}

/** An exercise's earning rate with the skill boost in it: for "the next hour takes N push-ups". */
export function boostedRate<R extends { perCleanRep?: number; per10s?: number }>(
  rate: R,
  exercise: Exercise,
  s: SkillState = getSkills(),
): R {
  const b = earnBoost(exercise, unlockedSet(s));
  if (b === 1) return rate;
  return {
    ...rate,
    ...(rate.perCleanRep !== undefined ? { perCleanRep: rate.perCleanRep * b } : {}),
    ...(rate.per10s !== undefined ? { per10s: rate.per10s * b } : {}),
  };
}
