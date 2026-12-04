import { EXERCISES, offeredExercises } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { boostedRate } from '@/features/skills/store';
import type { PriceSource } from '@/screentime/store';
import { loadSettings, type Settings } from '@/storage/settings';

/**
 * The exercise a blocked app's price is stated in: the one picked on Home. Never backflips (the
 * blocked screen must not dare anyone into one, see docs/BACKFLIP_STORE_REVIEW.md), and never one
 * that's no longer offered: push-ups then.
 */
export function payExercise(s: Pick<Settings, 'exercise' | 'backflip'>): Exercise {
  return s.exercise !== 'backflip' && offeredExercises(s.backflip).includes(s.exercise) ? s.exercise : 'pushup';
}

/** For setPriceSource: the price in that exercise, at the rate its skills give. */
export const priceSource: PriceSource = (rules) => {
  const ex = payExercise(loadSettings());
  return { rate: boostedRate(rules.earning.rates[ex], ex), unit: EXERCISES[ex].unit };
};
