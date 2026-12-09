import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';
import type { Exercise } from '@/engine/types';
import { isExercise } from '@/engine/exercises';
import { dayKey, deviceZone, type Zone } from '@/screentime/time';
import { CARD_IDS, isCardId, type CardId } from './cards';
import { bingoBoard, bingoMarks, linesDone, STARTERS, SWAPS_PER_DAY, unlockedBy, weekKey } from './draw';

/** The card picked for the next set: it rides along to the set, then is used up. */
export interface Armed {
  card: CardId;
  /** Reps (or seconds) the card asks for. */
  n: number;
  exercise: Exercise;
  day: string;
  /** The ladder step it was picked for. */
  step: number;
  at: number;
}

export interface Play {
  at: number;
  card: CardId;
  won: boolean;
  day: string;
  week: string;
}

export interface ChallengeState {
  armed: Armed | null;
  plays: Play[];
  /** When each card past the starters was unlocked. */
  unlocked: Partial<Record<CardId, number>>;
  /** Swaps used today, and on which hour's hand. */
  swap: { day: string; step: number; used: number } | null;
  /** The hands turned face up (day:step), so the draw plays once per hand. */
  revealed: string[];
  /** A bingo line was finished at least once. */
  everLine: boolean;
}

const KEY = 'challenges.v1';
const EMPTY: ChallengeState = { armed: null, plays: [], unlocked: {}, swap: null, revealed: [], everLine: false };
/** Plays older than this are dropped (the week's bingo and the totals only need recent ones). */
const KEEP_MS = 120 * 86_400_000;
/** A card picked and not played within this long is put back. */
const ARMED_FOR_MS = 45 * 60_000;

const str = (v: unknown, max = 40) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function normalizeChallenges(raw: unknown): ChallengeState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const a = o.armed && typeof o.armed === 'object' ? (o.armed as Record<string, unknown>) : null;
  const armed: Armed | null =
    a && isCardId(a.card) && isExercise(a.exercise) && num(a.n) !== null && str(a.day) && num(a.step) !== null && num(a.at) !== null
      ? {
          card: a.card,
          n: Math.max(1, Math.round(a.n as number)),
          exercise: a.exercise,
          day: a.day as string,
          step: a.step as number,
          at: a.at as number,
        }
      : null;
  const plays: Play[] = Array.isArray(o.plays)
    ? o.plays.flatMap((p): Play[] => {
        const q = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
        const at = num(q.at);
        const day = str(q.day);
        const week = str(q.week);
        return at !== null && isCardId(q.card) && typeof q.won === 'boolean' && day && week
          ? [{ at, card: q.card, won: q.won, day, week }]
          : [];
      })
    : [];
  const u = o.unlocked && typeof o.unlocked === 'object' ? (o.unlocked as Record<string, unknown>) : {};
  const unlocked: Partial<Record<CardId, number>> = {};
  for (const id of CARD_IDS) {
    const at = num(u[id]);
    if (at !== null) unlocked[id] = at;
  }
  const s = o.swap && typeof o.swap === 'object' ? (o.swap as Record<string, unknown>) : null;
  const swap =
    s && str(s.day) && num(s.step) !== null && num(s.used) !== null
      ? { day: s.day as string, step: s.step as number, used: s.used as number }
      : null;
  const revealed = Array.isArray(o.revealed) ? o.revealed.filter((x): x is string => typeof x === 'string').slice(-20) : [];
  return { armed, plays, unlocked, swap, revealed, everLine: o.everLine === true };
}

let state: ChallengeState | null = null;
const listeners = new Set<() => void>();

function load(): ChallengeState {
  if (state) return state;
  try {
    const raw = Storage.getItemSync(KEY);
    state = raw ? normalizeChallenges(JSON.parse(raw)) : EMPTY;
  } catch {
    state = EMPTY;
  }
  return state;
}

function save(next: ChallengeState): void {
  state = next;
  try {
    Storage.setItemSync(KEY, JSON.stringify(next));
  } catch {
    // Non-fatal: cards are a game on top of earning, never in the way of it.
  }
  for (const l of listeners) l();
}

export function getChallenges(): ChallengeState {
  return load();
}

export function useChallenges(): ChallengeState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    load,
  );
}

/** Every card the user has: the starters and the unlocked ones. */
export function ownedCards(s: ChallengeState = load()): CardId[] {
  return CARD_IDS.filter((id) => STARTERS.includes(id) || s.unlocked[id] !== undefined);
}

export const handKey = (day: string, step: number) => `${day}:${step}`;

/** Swaps used on this hour's hand, and whether today's swap is still free. */
export function swapsFor(s: ChallengeState, day: string, step: number): { used: number; left: boolean } {
  const today = s.swap?.day === day ? s.swap : null;
  return { used: today && today.step === step ? today.used : 0, left: (today?.used ?? 0) < SWAPS_PER_DAY };
}

export function spendSwap(day: string, step: number): void {
  const s = load();
  if (!swapsFor(s, day, step).left) return;
  save({ ...s, swap: { day, step, used: (s.swap?.day === day ? s.swap.used : 0) + 1 } });
}

export function reveal(day: string, step: number): void {
  const s = load();
  const key = handKey(day, step);
  if (s.revealed.includes(key)) return;
  save({ ...s, revealed: [...s.revealed, key].slice(-20) });
}

/** Pick a card for the next set of its exercise. */
export function arm(card: Omit<Armed, 'at'>, at = Date.now()): void {
  save({ ...load(), armed: { ...card, at } });
}

export function disarm(): void {
  const s = load();
  if (s.armed) save({ ...s, armed: null });
}

/**
 * The card waiting for a set of this exercise, if it's still for today and recent, and (given
 * `step`) still for the hour on sale: once another set opens that hour, the card is put back.
 */
export function armedFor(exercise: Exercise, now = Date.now(), zone: Zone = deviceZone, step?: number): Armed | null {
  const a = load().armed;
  if (!a || a.exercise !== exercise) return null;
  if (step !== undefined && a.step !== step) return null;
  if (a.day !== dayKey(zone.local(now)) || now - a.at > ARMED_FOR_MS || now < a.at) return null;
  return a;
}

export interface PlayResult {
  /** Cards this play unlocked. */
  unlocked: CardId[];
  /** Bingo lines this play finished. */
  newLines: number;
  /** The week's board after it. */
  marks: boolean[];
}

/** Record a played card (won or not) and use it up. */
export function recordPlay(card: CardId, won: boolean, now = Date.now(), zone: Zone = deviceZone): PlayResult {
  const s = load();
  const week = weekKey(zone, now);
  const plays = [...s.plays.filter((p) => now - p.at < KEEP_MS), { at: now, card, won, day: dayKey(zone.local(now)), week }];
  const board = bingoBoard(week);
  const wonIn = (ps: Play[]) => ps.filter((p) => p.won && p.week === week).map((p) => p.card);
  const before = linesDone(bingoMarks(board, wonIn(s.plays)));
  const marks = bingoMarks(board, wonIn(plays));
  const after = linesDone(marks);
  const everLine = s.everLine || after > 0;
  // Unlocks already earned stay, even after the plays behind them are dropped.
  const totalWins = plays.filter((p) => p.won).length;
  const unlocked = { ...s.unlocked };
  const fresh: CardId[] = [];
  for (const id of unlockedBy(totalWins, everLine)) {
    if (unlocked[id] === undefined) {
      unlocked[id] = now;
      fresh.push(id);
    }
  }
  save({ ...s, armed: null, plays, unlocked, everLine });
  return { unlocked: fresh, newLines: Math.max(0, after - before), marks };
}

/** This week's board and how it stands. */
export function weekBoard(s: ChallengeState = load(), now = Date.now(), zone: Zone = deviceZone) {
  const week = weekKey(zone, now);
  const board = bingoBoard(week);
  const won = s.plays.filter((p) => p.won && p.week === week).map((p) => p.card);
  const marks = bingoMarks(board, won);
  return { week, board, marks, lines: linesDone(marks), wins: won.length };
}

/** Cards won in the last 7 days. */
export function winsThisWeek(s: ChallengeState = load(), now = Date.now()): number {
  return s.plays.filter((p) => p.won && now - p.at < 7 * 86_400_000).length;
}

/** For tests. */
export function resetChallengesForTest(next: ChallengeState = EMPTY): void {
  state = next;
}
