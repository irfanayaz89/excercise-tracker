import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { Exercise } from '@/engine/types';
import { EXERCISES } from '@/engine/exercises';
import { boostedRate } from '@/features/skills/store';
import type { SkillState } from '@/features/skills/store';
import type { ScreenTimeRules } from '@/screentime/types';
import { workText } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { Body, Button, Display, Label, LinkText } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { haptic } from '@/ui/haptics';
import { CARDS, cardName, cardSize, RARITY_NAME, unitsFor, type CardId } from './cards';
import { canSwapHand, drawHand } from './draw';
import { CardHand, Deck, type HandCard } from './CardHand';
import { arm, disarm, handKey, ownedCards, reveal, spendSwap, swapsFor, useChallenges } from './store';

export interface CardsSectionProps {
  rules: ScreenTimeRules;
  skills: SkillState;
  /** Push-up equivalents the current hour still needs. */
  leftPe: number;
  /** The exercise the usual price is in. */
  pay: Exercise;
  offered: Exercise[];
  day: string;
  step: number;
  now: number;
  /** Go to a set of this exercise. */
  start: (x: Exercise) => void;
}

/** The hand on the Earn screen: draw, pick one of three, swap once a day, play. */
export function CardsSection({ rules, skills, leftPe, pay, offered, day, step, now, start }: CardsSectionProps) {
  const st = useChallenges();
  const owned = ownedCards(st);
  const minOfDay = deviceZone.local(now).min;
  const swaps = swapsFor(st, day, step);
  // Only exercises that earn: a card in one that doesn't would ask for nothing (a 1-second plank).
  const earning = offered.filter((x) => unitsFor(boostedRate(rules.earning.rates[x], x, skills), leftPe) > 0);
  const handInput = { day, step, swaps: swaps.used, owned, minOfDay, offered: earning };
  const ids = drawHand(handInput);
  const revealed = st.revealed.includes(handKey(day, step));
  const [dealtNow, setDealtNow] = useState(false);
  const [picked, setPicked] = useState(1);

  const hand: HandCard[] = ids.map((card) => {
    const ex: Exercise = CARDS[card].exercise === 'any' ? pay : (CARDS[card].exercise as Exercise);
    const rate = boostedRate(rules.earning.rates[ex], ex, skills);
    const usual = unitsFor(rate, leftPe);
    return card === 'basic'
      ? { card, n: usual, usual: workText(rate, leftPe, EXERCISES[ex].unit) }
      : { card, n: cardSize(card, Math.max(1, usual)) };
  });
  // Nothing to draw (no earning exercise a card is played with): the usual price below is all there is.
  if (hand.length < 2) return null;
  const pick = Math.min(picked, hand.length - 1);
  const chosen = hand[pick];
  const chosenEx: Exercise = CARDS[chosen.card].exercise === 'any' ? pay : (CARDS[chosen.card].exercise as Exercise);

  const play = () => {
    if (chosen.card === 'basic') disarm();
    else arm({ card: chosen.card, n: chosen.n, exercise: chosenEx, day, step });
    start(chosenEx);
  };
  const canSwap = swaps.left && canSwapHand(handInput) && hand.length === 3;

  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.row}>
        <Label tone="vial">{revealed ? 'Pick one card' : 'Or play a card'}</Label>
        <Pressable accessibilityRole="link" onPress={() => router.push('/cards')} hitSlop={10}>
          <LinkText>{`Your cards (${owned.filter((c) => c !== 'basic').length})`}</LinkText>
        </Pressable>
      </View>
      {!revealed ? (
        <View style={{ gap: space.sm }}>
          <Deck
            onDraw={() => {
              setDealtNow(true);
              reveal(day, step);
            }}
          />
          <Body tone="muted" size={type.note} style={{ textAlign: 'center' }}>
            Tap the deck. Each card is a shorter set done a special way, and wins the next hour.
          </Body>
        </View>
      ) : (
        <>
          <CardHand cards={hand} picked={pick} onPick={setPicked} dealt={!dealtNow} />
          <View accessibilityLiveRegion="polite" style={{ gap: space.xs }}>
            <View style={styles.row}>
              <Display size={type.displayS}>{chosen.card === 'basic' ? 'The usual' : cardName(chosen.card, chosen.n)}</Display>
              <Label>{`${RARITY_NAME[CARDS[chosen.card].rarity]} card`}</Label>
            </View>
            <Body tone="muted" size={type.note}>
              {whyText(chosen.card, chosen)}
            </Body>
          </View>
          {canSwap && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                haptic.select();
                spendSwap(day, step);
                // The new card deals in; the other two stay where they are.
                setDealtNow(true);
                setPicked(2);
              }}
              hitSlop={8}
              style={{ alignSelf: 'flex-start' }}
            >
              <LinkText>Swap the last card (1 free swap a day)</LinkText>
            </Pressable>
          )}
          <Button
            label={chosen.card === 'basic' ? `Start ${EXERCISES[chosenEx].label.toLowerCase()}` : `Play ${cardName(chosen.card, chosen.n)}`}
            size="lg"
            onPress={play}
          />
          <Body tone="muted" size={type.caption}>
            Every card wins the next hour. Miss its rule and your reps still count, like any set.
          </Body>
        </>
      )}
    </View>
  );
}

function whyText(card: CardId, h: HandCard): string {
  switch (card) {
    case 'basic':
      return `${h.usual ? h.usual[0].toUpperCase() + h.usual.slice(1) : 'The usual price'}, at any pace. Sloppy reps count half.`;
    case 'slow':
      return 'Fewer reps, more control: every rep takes 3 seconds on the way down. The voice tells you if one was too quick.';
    case 'perfect':
      return 'Fewer reps, but every one in good form. One sloppy rep and the card is missed (the reps still count).';
    case 'deep':
      return 'Fewer reps, each one deep: elbows past a right angle at the bottom.';
    case 'clock':
      return 'Quick and tense: the clock starts with your first rep. The voice calls 10 and 5 seconds left.';
    case 'beat':
      return 'A rhythm game: the voice says "down" every 2.5 seconds. Reach the bottom on each beat.';
    case 'plank':
      return 'Not feeling push-ups? Hold a plank instead. Only straight-line time counts.';
    case 'night':
      return 'A calm hold for late in the day, easy on your body before sleep.';
  }
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md, flexWrap: 'wrap' },
});
