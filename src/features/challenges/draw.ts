import type { Exercise } from '@/engine/types';
import { addDays, dayKey, type Zone } from '@/screentime/time';
import { CARDS, type CardId } from './cards';

/** Late evening and night: only calm cards are drawn (nothing fast that would keep you up). */
export const NIGHT_FROM_MIN = 22 * 60;
export const NIGHT_UNTIL_MIN = 5 * 60;
export const isNight = (minOfDay: number) => minOfDay >= NIGHT_FROM_MIN || minOfDay < NIGHT_UNTIL_MIN;

/** The cards everyone starts with. */
export const STARTERS: CardId[] = ['basic', 'slow', 'perfect', 'clock', 'plank', 'night'];

/** Wins it takes to unlock Deep. */
export const DEEP_AFTER_WINS = 3;

/** How each locked card is won, in plain words. */
export const HOW_TO_UNLOCK: Partial<Record<CardId, string>> = {
  deep: `Win ${DEEP_AFTER_WINS} cards.`,
  beat: 'Finish a bingo line.',
};

/** Free swaps a day (no paid rerolls, ever). */
export const SWAPS_PER_DAY = 1;

/** A small, steady random number source from a text seed, so the same day and hour always draw the same hand. */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], seed: string): T[] {
  const r = seeded(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface HandInput {
  day: string;
  /** Which hour of the day's ladder this hand is for (0 = the first after the daily limit). */
  step: number;
  /** Swaps used on this hand (0 or 1). */
  swaps: number;
  owned: CardId[];
  minOfDay: number;
  /** Exercises the user does (backflips and the like are never on a card). */
  offered: Exercise[];
}

/** The cards that could be drawn now. */
export function drawable({ owned, minOfDay, offered }: Pick<HandInput, 'owned' | 'minOfDay' | 'offered'>): CardId[] {
  const night = isNight(minOfDay);
  return owned.filter((id) => {
    const d = CARDS[id];
    if (id === 'basic') return false;
    if (d.exercises !== 'any' && !d.exercises.some((x) => offered.includes(x))) return false;
    if (d.nightOnly && !night) return false;
    if (d.dayOnly && night) return false;
    return true;
  });
}

/**
 * The hand for an hour: the basic card (the usual price, always there) and two drawn cards. The
 * same day and hour always deal the same hand, so closing and reopening can't fish for a better
 * one; the day's one swap trades the last card for the next one in the deck.
 */
export function drawHand(input: HandInput): CardId[] {
  const pool = shuffled(drawable(input), `${input.day}:${input.step}`);
  const [first, ...rest] = pool;
  const second = rest.length > 0 ? rest[input.swaps % rest.length] : undefined;
  return ['basic', ...(first ? [first] : []), ...(second ? [second] : [])];
}

/**
 * The exercise a drawn card is played with this hour: one of the card's exercises that the user
 * does, picked the same way for the same day and hour (so reopening can't fish for an easier one).
 * Basic is the usual price's exercise. Null: the user does none of the card's exercises.
 */
export function cardExercise(card: CardId, input: Pick<HandInput, 'day' | 'step' | 'offered'>, pay: Exercise): Exercise | null {
  const d = CARDS[card];
  if (d.exercises === 'any') return pay;
  const can = d.exercises.filter((x) => input.offered.includes(x));
  if (can.length === 0) return null;
  return can[Math.floor(seeded(`${input.day}:${input.step}:${card}:ex`)() * can.length)];
}

/** A swap only helps when there's another card to trade in. */
export function canSwapHand(input: Pick<HandInput, 'owned' | 'minOfDay' | 'offered'>): boolean {
  return drawable(input).length > 2;
}

/** Monday's day key for the week a moment is in. */
export function weekKey(zone: Zone, now: number): string {
  const l = zone.local(now);
  const back = (l.dow + 6) % 7;
  return dayKey(addDays(l.y, l.m, l.d, -back));
}

/** A bingo square: a card to win, any card (the middle), or three cards won in the week. */
export type Square = Exclude<CardId, 'basic'> | 'any' | 'three';

export const LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** The week's 3×3 board: the same for the whole week, any card in the middle. */
export function bingoBoard(week: string): Square[] {
  const around = shuffled<Square>(['slow', 'perfect', 'deep', 'clock', 'beat', 'plank', 'night', 'three'], `bingo:${week}`);
  return [...around.slice(0, 4), 'any', ...around.slice(4)];
}

/** Which squares are done, from the cards won this week (in order). */
export function bingoMarks(board: Square[], wonThisWeek: CardId[]): boolean[] {
  return board.map((sq) => (sq === 'any' ? wonThisWeek.length > 0 : sq === 'three' ? wonThisWeek.length >= 3 : wonThisWeek.includes(sq)));
}

export function linesDone(marks: boolean[]): number {
  return LINES.filter((line) => line.every((i) => marks[i])).length;
}

/** Cards a record of plays unlocks, beyond the starters. */
export function unlockedBy(totalWins: number, everLine: boolean): CardId[] {
  return [...(totalWins >= DEEP_AFTER_WINS ? (['deep'] as CardId[]) : []), ...(everLine ? (['beat'] as CardId[]) : [])];
}
