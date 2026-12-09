import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { EXERCISES } from '@/engine/exercises';
import { Body, Button, Display, Label } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { celebrate } from '@/ui/haptics';
import { cardName, isCardId } from './cards';
import { CardFace, LandingCard } from './CardView';

/**
 * After a set played as a card: the card drops onto the table and gets stamped "Won" or "Not yet".
 * A miss says what was missed and that the reps still counted.
 */
export function CardResult({
  challenge,
  exercise = 'pushup',
  fresh,
  played,
  paid,
}: {
  challenge: NonNullable<SessionSummary['challenge']>;
  /** The set's exercise (the card was played with it). */
  exercise?: Exercise;
  /** Right after the set (animate); opened later from history, it just shows. */
  fresh: boolean;
  played?: { unlocked: string[]; newLines: number } | null;
  /** Right after the set: minutes it added (0 when today was already at its most). Unknown later. */
  paid?: number | null;
}) {
  const id = isCardId(challenge.card) ? challenge.card : null;
  const won = challenge.won;
  // Won, but no time came of it (the day's most was already reached): say so, not "the hour is yours".
  const unpaid = won && fresh && paid === 0;
  useEffect(() => {
    if (!fresh || !won) return;
    const t = setTimeout(celebrate, 1250);
    return () => clearTimeout(t);
  }, [fresh, won]);
  if (!id) return null;
  const name = cardName(id, challenge.n, exercise);
  const unit = EXERCISES[exercise].kind === 'hold' ? 'seconds' : 'reps';
  const extras = [
    ...(played?.unlocked ?? []).filter(isCardId).map((u) => `New card for your collection: ${cardName(u, 10)}.`),
    ...(played && played.newLines > 0 ? ['Bingo! You finished a line on this week’s board.'] : []),
  ];
  const card = (
    <CardFace
      card={id}
      n={challenge.n}
      exercise={exercise}
      size="sm"
      stamp={won ? 'won' : 'missed'}
      stampDelayMs={fresh ? 900 : undefined}
    />
  );
  return (
    <View style={styles.wrap}>
      <View style={styles.table}>{fresh ? <LandingCard kind={won ? 'won' : 'missed'}>{card}</LandingCard> : card}</View>
      <View
        style={{ gap: space.xs }}
        accessible
        accessibilityLabel={`${won ? 'Card won' : 'Card not won yet'}: ${name}. ${challenge.why ?? ''}`}
      >
        <Label tone={won ? 'good' : 'cue'}>
          {won ? 'Card won' : challenge.got > 0 && challenge.got >= challenge.n - 1 ? 'So close' : 'Not won yet'}
        </Label>
        <Display size={type.displayM}>
          {!won ? `${name}: not this time.` : unpaid ? `${name}: won.` : `${name}: the hour is yours.`}
        </Display>
        <Body tone="muted" size={type.note}>
          {won
            ? `${challenge.got} of ${challenge.n} ${unit} met the rule.${unpaid ? ' Today’s earning was already at its most, so no extra time.' : ''}`
            : `${challenge.why ? `${challenge.why} ` : ''}Your reps still count towards the hour, like any set.`}
        </Body>
        {extras.map((e) => (
          <Body key={e} tone="vial" size={type.note}>
            {e}
          </Body>
        ))}
      </View>
      {!won && fresh && <Button variant="ghost" label="Back to my cards" onPress={() => router.replace('/earn')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  table: { alignItems: 'center', paddingVertical: space.md },
});
