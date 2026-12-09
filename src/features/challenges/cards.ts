import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';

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
  /** The exercise the card is played with. Basic is played with whatever the usual price is in. */
  exercise: Exercise | 'any';
  /** Share of the usual work the card asks for (before rounding up and the floor). */
  share: number;
  /** Fewest reps (or seconds, for holds) the card asks for, unless the usual price is even less. */
  floor: number;
  /** Only drawn late in the evening (calm cards that won't keep you up). */
  nightOnly?: boolean;
  /** Not drawn late in the evening (fast or hard cards). */
  dayOnly?: boolean;
}

export const CARDS: Record<CardId, CardDef> = {
  basic: { id: 'basic', suit: 'basic', rarity: 1, exercise: 'any', share: 1, floor: 1 },
  slow: { id: 'slow', suit: 'tempo', rarity: 2, exercise: 'pushup', share: 0.5, floor: 3 },
  perfect: { id: 'perfect', suit: 'form', rarity: 2, exercise: 'pushup', share: 0.8, floor: 3, dayOnly: true },
  deep: { id: 'deep', suit: 'depth', rarity: 2, exercise: 'pushup', share: 0.6, floor: 3, dayOnly: true },
  clock: { id: 'clock', suit: 'clock', rarity: 1, exercise: 'pushup', share: 0.7, floor: 3, dayOnly: true },
  beat: { id: 'beat', suit: 'beat', rarity: 3, exercise: 'pushup', share: 0.8, floor: 4, dayOnly: true },
  plank: { id: 'plank', suit: 'switch', rarity: 1, exercise: 'plank', share: 0.8, floor: 15 },
  night: { id: 'night', suit: 'night', rarity: 1, exercise: 'plank', share: 0.6, floor: 15, nightOnly: true },
};

export const CARD_IDS = Object.keys(CARDS) as CardId[];

export function isCardId(v: unknown): v is CardId {
  // Own keys only: `in` would also let through "toString", "constructor" and the like.
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CARDS, v);
}

/** Slow: each rep takes at least this long on the way down. */
export const SLOW_DOWN_MS = 3000;
/** Deep: elbows bend to this angle or less. */
export const DEEP_ELBOW_DEG = 90;
/** Beat the clock: this much time per rep, from the first rep's start to the last one's end. */
export const CLOCK_MS_PER_REP = 2500;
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

/** The card's name for its size: "Slow 5", "Plank 40". */
export function cardName(card: CardId, n: number): string {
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
      return `Plank ${n}`;
    case 'night':
      return 'Night hold';
  }
}

/** Seconds a Beat the clock card gives. */
export const clockSeconds = (n: number) => Math.round((n * CLOCK_MS_PER_REP) / 1000);

/** The rule in two plain lines, for the card's face. `usualText` says the usual price ("10 push-ups"). */
export function cardRule(card: CardId, n: number, usualText = ''): [string, string] {
  switch (card) {
    case 'basic':
      return [usualText ? `${usualText[0].toUpperCase()}${usualText.slice(1)}.` : 'The usual price.', 'Any pace. Sloppy reps count half.'];
    case 'slow':
      return [`Do ${n} push-ups.`, 'Take 3 seconds to go down each time.'];
    case 'perfect':
      return [`Do ${n} push-ups.`, 'Every one in good form.'];
    case 'deep':
      return [`Do ${n} push-ups.`, 'Bend your elbows past a right angle.'];
    case 'clock':
      return [`Do ${n} push-ups`, `in ${clockSeconds(n)} seconds.`];
    case 'beat':
      return [`Do ${n} push-ups, one per beat.`, 'Follow the voice: down on each beat.'];
    case 'plank':
      return [`Hold a plank for ${n} s.`, 'Only time in a straight line counts.'];
    case 'night':
      return [`A calm ${n} s plank.`, 'Easy on your body before sleep.'];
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
  if (d.exercise !== 'any' && d.exercise !== ex) return { won: false, got: 0, n, why: 'This set was a different exercise.' };
  const reps = summary.reps;
  switch (card) {
    case 'basic':
      return { won: false, got: 0, n, why: '' };
    case 'slow': {
      const slow = reps.filter((r) => r.bottomT - r.startT >= SLOW_DOWN_MS);
      const fast = reps.filter((r) => r.bottomT - r.startT < SLOW_DOWN_MS).slice(0, 2);
      const which = fast.map((r) => `rep ${r.index} took ${seconds(r.bottomT - r.startT)}`).join(' and ');
      return verdict(slow.length, which ? `Going down, ${which}. The card needs 3 s.` : `Only ${slow.length} of ${n} reps.`);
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
      const limit = clockSeconds(n) * 1000;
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
