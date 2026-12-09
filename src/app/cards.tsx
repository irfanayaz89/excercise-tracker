import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path, Rect } from 'react-native-svg';
import { GlowScroll } from '@/features/today/Surfaces';
import { EXERCISES } from '@/engine/exercises';
import { CARD_IDS, CARDS, cardName, cardRule, cardSize, defaultExercise, RARITY_NAME, type CardId } from '@/features/challenges/cards';
import { CARD_H, CARD_W, CardFace } from '@/features/challenges/CardView';
import { HOW_TO_UNLOCK, type Square } from '@/features/challenges/draw';
import { ownedCards, useChallenges, weekBoard } from '@/features/challenges/store';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { usePalette } from '@/ui/palette';
import { Body, Display, Label, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { haptic } from '@/ui/haptics';

/** A card's size as shown in the collection: for the first hour's price (10 push-ups, a 1 min plank). */
const sample = (id: CardId) => cardSize(id, EXERCISES[defaultExercise(id)].kind === 'hold' ? 60 : 10);

/** "push-ups, squats, crunches or pull-ups". */
function playedWith(id: CardId): string {
  const e = CARDS[id].exercises;
  if (e === 'any') return '';
  const names = e.map((x) => EXERCISES[x].label.toLowerCase());
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

const SQUARE_NAME: Record<Square, string> = {
  slow: 'Slow',
  perfect: 'Perfect',
  deep: 'Deep',
  clock: 'Beat the clock',
  beat: 'On the beat',
  plank: 'Plank',
  night: 'Night hold',
  any: 'Any card',
  three: '3 cards won',
};

/** Space between cards in the grid. */
const GAP = space.md;
/** A card's frame in the grid: the selection border and its padding, both sides. */
const CHROME = 8;
/** On wide screens the cards stop growing at half size. */
const MAX_SCALE = 0.5;
/** The page's widest. */
const PAGE_MAX = 560;

/** Your cards, the ones still to win, and this week's bingo. */
export default function CardsScreen() {
  const c = usePalette();
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const st = useChallenges();
  const owned = ownedCards(st);
  const [sel, setSel] = useState<CardId>(owned.find((x) => x !== 'basic') ?? 'basic');
  const wins = (id: CardId) => st.plays.filter((p) => p.won && p.card === id).length;
  const board = weekBoard(st);
  const shown = CARD_IDS.filter((id) => id !== 'basic');
  // Three cards to a row on any screen: the card is scaled to the page's width (a fixed size wrapped
  // to two uneven rows on narrower Android phones). Worked out from the window, not measured after
  // the first frame: a grid that resizes under the page's entrance animation left a gap on Android
  // and cut the end of the scroll short.
  const { width } = useWindowDimensions();
  const gridW = Math.min(width, PAGE_MAX) - space.xl * 2;
  const k = Math.min(MAX_SCALE, (gridW - GAP * 2 - CHROME * 3) / 3 / CARD_W - 0.002);
  // Bingo squares get a size the same way: a percentage width with an aspect ratio in a wrapping
  // row made Android work out the board taller than it is (a band of empty space below it).
  const squareW = Math.floor((gridW - space.sm * 2) / 3);
  const squareSize = { width: squareW, height: Math.round(squareW / 1.25) };
  const [l1, l2] = cardRule(sel, sample(sel));
  const w = wins(sel);

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
      header={
        <View style={styles.header}>
          <Label tone="vial">Your cards</Label>
          <BackPill label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/earn'))} />
        </View>
      }
    >
      <Display size={type.headline}>{`${owned.filter((x) => x !== 'basic').length} of ${shown.length} cards`}</Display>

      <View style={styles.grid}>
        {shown.map((id) => {
          const has = owned.includes(id);
          if (!has)
            return (
              <View
                key={id}
                accessible
                accessibilityLabel={`${cardName(id, sample(id))}, locked. ${HOW_TO_UNLOCK[id] ?? ''}`}
                style={[styles.locked, { width: CARD_W * k, height: CARD_H * k, borderColor: c.line }]}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24">
                  <Rect x={5} y={11} width={14} height={9} rx={2} stroke={c.muted} strokeWidth={2} fill="none" />
                  <Path d="M8 11V8a4 4 0 0 1 8 0v3" stroke={c.muted} strokeWidth={2} fill="none" strokeLinecap="round" />
                </Svg>
                {/* A card-sized box: like the card faces beside it, its text doesn't follow the system
                    text size (it ran out of the box; the panel below repeats it in text that does). */}
                <Strong
                  size={type.caption}
                  style={{ textAlign: 'center' }}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  allowFontScaling={false}
                >
                  {cardName(id, sample(id))}
                </Strong>
                <Body
                  size={type.micro}
                  tone="muted"
                  style={{ textAlign: 'center' }}
                  numberOfLines={3}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  allowFontScaling={false}
                >
                  {HOW_TO_UNLOCK[id] ?? ''}
                </Body>
              </View>
            );
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: sel === id }}
              accessibilityLabel={cardName(id, sample(id))}
              onPress={() => {
                if (sel !== id) haptic.select();
                setSel(id);
              }}
              style={[styles.cardWrap, sel === id && { borderColor: c.vial }]}
            >
              <CardFace card={id} n={sample(id)} size={k} />
            </Pressable>
          );
        })}
      </View>

      <View accessibilityLiveRegion="polite" style={[styles.panel, { backgroundColor: c.surface, borderColor: c.lineSoft }]}>
        <View style={styles.header}>
          <Display size={type.displayS}>{cardName(sel, sample(sel))}</Display>
          <Label>{`${RARITY_NAME[CARDS[sel].rarity]} card`}</Label>
        </View>
        <Body tone="muted" size={type.note}>
          {`${l1} ${l2} ${w === 0 ? 'Not won yet.' : `Won ${w === 1 ? 'once' : w === 2 ? 'twice' : `${w} times`}.`}`}
        </Body>
        {playedWith(sel) !== '' && (
          <Body tone="muted" size={type.caption}>
            {`Dealt with ${playedWith(sel)}: whichever you earn with.`}
          </Body>
        )}
        <Body tone="muted" size={type.caption}>
          Card sizes follow the price: this is how it looks for the first hour after your daily limit.
        </Body>
      </View>

      <View style={{ gap: space.md }}>
        <View style={styles.header}>
          <Strong size={type.callout}>This week’s bingo</Strong>
          <Label>{board.lines === 0 ? 'No lines yet' : `${board.lines} ${board.lines === 1 ? 'line' : 'lines'}`}</Label>
        </View>
        <View style={styles.bingo} accessibilityRole="list">
          {board.board.map((sq, i) => {
            const done = board.marks[i];
            return (
              <View
                key={`${sq}-${i}`}
                accessible
                accessibilityLabel={`${SQUARE_NAME[sq]}: ${done ? 'done' : 'not yet'}`}
                style={[
                  styles.square,
                  squareSize,
                  { borderColor: done ? c.good : c.lineSoft, backgroundColor: done ? c.goodSoft : c.surface },
                ]}
              >
                {done && (
                  <Svg width={18} height={18} viewBox="0 0 24 24">
                    <Path d="M5 12l5 5 9-10" stroke={c.good} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                )}
                <Body size={type.caption} style={{ textAlign: 'center' }} tone={done ? 'chalk' : 'muted'}>
                  {SQUARE_NAME[sq]}
                </Body>
              </View>
            );
          })}
        </View>
        <Body tone="muted" size={type.caption}>
          {st.everLine
            ? 'A new board every Monday. Lines are just for fun: no extra screen time, so there’s never a reason to overdo it.'
            : 'Win cards to fill squares. Finish a line of three to unlock On the beat. A new board every Monday.'}
        </Body>
      </View>
    </GlowScroll>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: PAGE_MAX, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, justifyContent: 'center' },
  cardWrap: { borderRadius: 10, borderWidth: 2, borderColor: 'transparent', padding: 2 },
  locked: {
    borderRadius: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: space.xs,
    margin: CHROME / 2,
  },
  panel: { gap: space.sm, padding: space.lg, borderRadius: 22, borderWidth: 1 },
  bingo: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  square: {
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: space.xs,
  },
});
