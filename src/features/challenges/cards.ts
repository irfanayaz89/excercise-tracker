import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { EXERCISES } from '@/engine/exercises';

/**
 * Challenge cards: a different way to pay for the next hour. Every card asks for less work than
 * the usual price, done a particular way (slowly, cleanly, deep, against the clock, on the beat).
 * Win the card's rule and the hour opens; miss it and the reps still count as usual work, so a
 * card can never cost more than paying the normal way.
 */

export type CardId = 'basic' | 'slow' | 'perfect' | 'deep' | 'clock' | 'beat' | 'plank' | 'night';

/** A card's family: its colour and icon. */
export type Suit = 'basic' | 'tempo' | 'form' | 'depth' | 'clock' | 'beat' | 'switch' | 'night';

/** 1 common, 2 rare, 3 epic. */
export type Rarity = 1 | 2 | 3;

export interface CardDef {
  id: CardId;
  suit: Suit;
  rarity: Rarity;
  /**
   * The exercises the card can be played with (one is picked when it's dealt). Basic is played
   * with whatever the usual price is in.
   */
  exercises: Exercise[] | 'any';
  /** Share of the usual work the card asks for (before rounding up and the floor). */
  share: number;
  /** Fewest reps (or seconds, for holds) the card asks for, unless the usual price is even less. */
  floor: number;
  /** Only drawn late in the evening (calm cards that won't keep you up). */
  nightOnly?: boolean;
  /** Not drawn late in the evening (fast or hard cards). */
  dayOnly?: boolean;
}

/** Counted-rep exercises a card can be played with (backflips never are). */
const REPS: Exercise[] = ['pushup', 'squat', 'crunch', 'pullup'];
const HOLDS: Exercise[] = ['plank', 'sidePlank'];

export const CARDS: Record<CardId, CardDef> = {
  basic: { id: 'basic', suit: 'basic', rarity: 1, exercises: 'any', share: 1, floor: 1 },
  slow: { id: 'slow', suit: 'tempo', rarity: 2, exercises: REPS, share: 0.5, floor: 3 },
  perfect: { id: 'perfect', suit: 'form', rarity: 2, exercises: REPS, share: 0.8, floor: 3, dayOnly: true },
  // Depth the camera measures: elbows for push-ups, knees for squats.
  deep: { id: 'deep', suit: 'depth', rarity: 2, exercises: ['pushup', 'squat'], share: 0.6, floor: 3, dayOnly: true },
  clock: { id: 'clock', suit: 'clock', rarity: 1, exercises: REPS, share: 0.7, floor: 3, dayOnly: true },
  // No pull-ups on the beat: hanging still between reps to wait for a beat is a different exercise.
  beat: { id: 'beat', suit: 'beat', rarity: 3, exercises: ['pushup', 'squat', 'crunch'], share: 0.8, floor: 4, dayOnly: true },
  plank: { id: 'plank', suit: 'switch', rarity: 1, exercises: HOLDS, share: 0.8, floor: 15 },
  night: { id: 'night', suit: 'night', rarity: 1, exercises: HOLDS, share: 0.6, floor: 15, nightOnly: true },
};

/** Can this card be played with this exercise? */
export function cardPlays(card: CardId, ex: Exercise): boolean {
  const e = CARDS[card].exercises;
  return e === 'any' || e.includes(ex);
}

/** The exercise a card shows when none was dealt for it (the collection screen). */
export const defaultExercise = (card: CardId): Exercise => {
  const e = CARDS[card].exercises;
  return e === 'any' ? 'pushup' : e[0];
};

export const CARD_IDS = Object.keys(CARDS) as CardId[];

export function isCardId(v: unknown): v is CardId {
  // Own keys only: `in` would also let through "toString", "constructor" and the like.
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CARDS, v);
}

/** Slow: each push-up takes at least this long on the way down. */
export const SLOW_DOWN_MS = 3000;
/**
 * Slow, for each exercise: the slow part of the rep, as the camera times it (start to its lowest
 * point; for a crunch or pull-up, start to the top), and how long it must take.
 */
const SLOW: Partial<Record<Exercise, { ms: number; line: string; part: string; voice: string }>> = {
  pushup: {
    ms: SLOW_DOWN_MS,
    line: 'Take 3 seconds to go down each time.',
    part: 'Going down',
    voice: 'Take three seconds to go down on each one.',
  },
  squat: {
    ms: 3000,
    line: 'Take 3 seconds to go down each time.',
    part: 'Going down',
    voice: 'Take three seconds to go down on each one.',
  },
  crunch: { ms: 2000, line: 'Take 2 seconds to curl up each time.', part: 'Curling up', voice: 'Take two seconds to curl up on each one.' },
  pullup: { ms: 2000, line: 'Take 2 seconds to pull up each time.', part: 'Pulling up', voice: 'Take two seconds to pull up on each one.' },
};
export const slowRule = (ex: Exercise) => SLOW[ex] ?? SLOW.pushup!;
/** Deep: elbows bend to this angle or less. */
export const DEEP_ELBOW_DEG = 90;
/** Deep squats: knees bend to this angle or less (thighs below level). */
export const DEEP_KNEE_DEG = 80;
/** Beat the clock: this much time per push-up, from the first rep's start to the last one's end. */
export const CLOCK_MS_PER_REP = 2500;
/** Beat the clock, for each exercise: crunches are quicker, pull-ups slower. */
const CLOCK_MS: Partial<Record<Exercise, number>> = { pushup: CLOCK_MS_PER_REP, squat: 2500, crunch: 2000, pullup: 4000 };
/** On the beat: one rep every this many ms, the bottom of each landing within the tolerance. */
export const BEAT_MS = 2500;
export const BEAT_TOLERANCE_MS = 600;

/**
 * How big a card is for the usual price: `usual` is the work the next hour takes in the card's
 * own exercise (reps, or seconds for a hold). Never more than the usual price.
 */
export function cardSize(card: CardId, usual: number): number {
  const d = CARDS[card];
  const want = Math.max(d.floor, Math.ceil(usual * d.share - 1e-9));
  return Math.max(1, Math.min(Math.ceil(usual - 1e-9), want));
}

/** The work in a card's own units: whole reps, or seconds rounded up to 5 (as the price is said). 0: the exercise earns nothing. */
export function unitsFor(rate: { perCleanRep?: number; per10s?: number }, pe: number): number {
  if (!(pe > 0)) return 0;
  if (rate.per10s !== undefined) return rate.per10s > 0 ? Math.ceil(Math.ceil((pe / rate.per10s) * 10 - 1e-9) / 5) * 5 : 0;
  return rate.perCleanRep ? Math.ceil(pe / rate.perCleanRep - 1e-9) : 0;
}

/** The card's name for its size: "Slow 5", "Plank 40", "Side plank 40". */
export function cardName(card: CardId, n: number, ex: Exercise = defaultExercise(card)): string {
  switch (card) {
    case 'basic':
      return 'Basic';
    case 'slow':
      return `Slow ${n}`;
    case 'perfect':
      return `Perfect ${n}`;
    case 'deep':
      return `Deep ${n}`;
    case 'clock':
      return `Beat the clock`;
    case 'beat':
      return `On the beat`;
    case 'plank':
      return ex === 'sidePlank' ? `Side plank ${n}` : `Plank ${n}`;
    case 'night':
      return 'Night hold';
  }
}

/** "5 squats", "1 crunch". */
function count(n: number, ex: Exercise): string {
  const unit = EXERCISES[ex].unit;
  const one = unit.endsWith('ches') ? unit.slice(0, -2) : unit.endsWith('s') ? unit.slice(0, -1) : unit;
  return `${n} ${n === 1 ? one : unit}`;
}

/** A side plank card's seconds are both sides together: half on each side. */
export const perSide = (n: number) => Math.ceil(n / 2);

/** Seconds a Beat the clock card gives. */
export const clockSeconds = (n: number, ex: Exercise = 'pushup') => Math.round((n * (CLOCK_MS[ex] ?? CLOCK_MS_PER_REP)) / 1000);

/** On the beat: what the voice says on each beat ("Up" for crunches: the top is the beat). */
export const beatWord = (ex: Exercise) => (ex === 'crunch' ? 'Up' : 'Down');

/** The rule in two plain lines, for the card's face. `usualText` says the usual price ("10 push-ups"). */
export function cardRule(card: CardId, n: number, usualText = '', ex: Exercise = defaultExercise(card)): [string, string] {
  const side = ex === 'sidePlank';
  switch (card) {
    case 'basic':
      return [usualText ? `${usualText[0].toUpperCase()}${usualText.slice(1)}.` : 'The usual price.', 'Any pace. Sloppy reps count half.'];
    case 'slow':
      return [`Do ${count(n, ex)}.`, slowRule(ex).line];
    case 'perfect':
      return [`Do ${count(n, ex)}.`, 'Every one in good form.'];
    case 'deep':
      return [
        `Do ${count(n, ex)}.`,
        ex === 'squat' ? 'Sit down until your thighs are below level.' : 'Bend your elbows past a right angle.',
      ];
    case 'clock':
      return [`Do ${count(n, ex)}`, `in ${clockSeconds(n, ex)} seconds.`];
    case 'beat':
      return [`Do ${count(n, ex)}, one per beat.`, `Follow the voice: ${beatWord(ex).toLowerCase()} on each beat.`];
    case 'plank':
      return side
        ? [`Hold a side plank for ${n} s.`, `${perSide(n)} s on each side, in a straight line.`]
        : [`Hold a plank for ${n} s.`, 'Only time in a straight line counts.'];
    case 'night':
      return side
        ? [`A calm ${n} s side plank.`, `${perSide(n)} s on each side. Easy before sleep.`]
        : [`A calm ${n} s plank.`, 'Easy on your body before sleep.'];
  }
}

export const RARITY_NAME: Record<Rarity, string> = { 1: 'Common', 2: 'Rare', 3: 'Epic' };

export interface Verdict {
  won: boolean;
  /** How far the set got towards the rule: matching reps (or seconds), of `n`. */
  got: number;
  n: number;
  /** One plain line on why it was missed (empty when won). */
  why: string;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Was the card's rule met by this set? Judged only from what the camera recorded. */
export function judge(card: CardId, n: number, summary: SessionSummary): Verdict {
  const d = CARDS[card];
  const ex = summary.exercise ?? 'pushup';
  const verdict = (got: number, why: string): Verdict => ({ won: got >= n, got: Math.min(got, n), n, why: got >= n ? '' : why });
  if (summary.screenTest) return { won: false, got: 0, n, why: 'Screen tests never win cards.' };
  if (d.exercises !== 'any' && !d.exercises.includes(ex)) return { won: false, got: 0, n, why: 'This set was a different exercise.' };
  const reps = summary.reps;
  switch (card) {
    case 'basic':
      return { won: false, got: 0, n, why: '' };
    case 'slow': {
      const rule = slowRule(ex);
      const slow = reps.filter((r) => r.bottomT - r.startT >= rule.ms);
      const fast = reps.filter((r) => r.bottomT - r.startT < rule.ms).slice(0, 2);
      const which = fast.map((r) => `rep ${r.index} took ${seconds(r.bottomT - r.startT)}`).join(' and ');
      return verdict(
        slow.length,
        which ? `${rule.part}, ${which}. The card needs ${rule.ms / 1000} s.` : `Only ${slow.length} of ${n} reps.`,
      );
    }
    case 'perfect': {
      const first = reps.slice(0, n);
      const clean = first.filter((r) => r.clean).length;
      const sloppy = first.length - clean;
      return verdict(
        clean,
        sloppy > 0 ? `${sloppy} of the first ${first.length} reps had a form fault.` : `Only ${first.length} of ${n} reps.`,
      );
    }
    case 'deep': {
      if (ex === 'squat') {
        const low = reps.filter((r) => r.minKneeDeg != null && r.minKneeDeg <= DEEP_KNEE_DEG);
        const seenKnees = reps.some((r) => r.minKneeDeg != null);
        return verdict(
          low.length,
          reps.length > 0 && !seenKnees
            ? 'The camera couldn’t see your knees. Set the phone side-on for Deep.'
            : `${low.length} of ${n} squats went below level.`,
        );
      }
      const deep = reps.filter((r) => r.minElbowDeg !== null && r.minElbowDeg <= DEEP_ELBOW_DEG);
      const seen = reps.some((r) => r.minElbowDeg !== null);
      return verdict(
        deep.length,
        reps.length > 0 && !seen
          ? 'The camera couldn’t see your elbows. Set the phone side-on for Deep.'
          : `${deep.length} of ${n} reps went past a right angle.`,
      );
    }
    case 'clock': {
      if (reps.length < n) return verdict(reps.length, `Only ${reps.length} of ${n} reps.`);
      const took = reps[n - 1].endT - reps[0].startT;
      const limit = clockSeconds(n, ex) * 1000;
      return took <= limit
        ? verdict(n, '')
        : { won: false, got: n - 1, n, why: `${n} reps took ${seconds(took)}; the clock gave ${seconds(limit)}.` };
    }
    case 'beat': {
      if (reps.length < n) return verdict(reps.length, `Only ${reps.length} of ${n} reps.`);
      // Each bottom lands about one beat after the one before (the first sets the rhythm).
      let onBeat = 1;
      let off = 0;
      for (let i = 1; i < n; i++) {
        const gap = reps[i].bottomT - reps[i - 1].bottomT;
        if (Math.abs(gap - BEAT_MS) <= BEAT_TOLERANCE_MS) onBeat++;
        else off++;
      }
      return onBeat >= n
        ? verdict(n, '')
        : { won: false, got: onBeat, n, why: `${off} ${off === 1 ? 'rep was' : 'reps were'} off the beat.` };
    }
    case 'plank':
    case 'night': {
      const good = Math.floor((summary.hold?.goodMs ?? 0) / 1000);
      return verdict(good, `${good} of ${n} seconds were in a straight line.`);
    }
  }
}
