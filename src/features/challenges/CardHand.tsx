import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { haptic } from '@/ui/haptics';
import type { Exercise } from '@/engine/types';
import type { CardId } from './cards';
import { CARD_H, CARD_W, CardBack, CardFace, cardLabel, SCALE, type CardSize } from './CardView';

export interface HandCard {
  card: CardId;
  n: number;
  /** The exercise this card is played with this hour. */
  exercise: Exercise;
  usual?: string;
}

const SIZE: CardSize = 'sm';
const TILT = [-9, 0, 9];
const OVERLAP = 44;

/** One card of the hand: dealt in from below, leaning back on the table until it's picked. */
function Dealt({ item, i, picked, onPick, dealt }: { item: HandCard; i: number; picked: boolean; onPick: () => void; dealt: boolean }) {
  const reduce = useReducedMotion();
  const deal = useSharedValue(reduce || dealt ? 1 : 0);
  const up = useSharedValue(picked ? 1 : 0);
  useEffect(() => {
    if (reduce || dealt) return;
    deal.value = withDelay(120 + i * 150, withTiming(1, { duration: 650, easing: Easing.bezier(0.2, 0.85, 0.25, 1.1) }));
    const t = setTimeout(() => haptic.tick(), 120 + i * 150 + 450);
    return () => clearTimeout(t);
  }, [reduce, dealt, i, deal]);
  useEffect(() => {
    up.value = reduce ? (picked ? 1 : 0) : withSpring(picked ? 1 : 0, { damping: 14, stiffness: 180 });
  }, [picked, reduce, up]);
  const style = useAnimatedStyle(() => {
    const d = deal.value;
    const u = up.value;
    return {
      opacity: Math.min(1, d * 2),
      transform: [
        { perspective: 900 },
        { translateY: (1 - d) * 320 - 34 * u },
        { rotateX: `${(1 - d) * 70 + 16 * (1 - u)}deg` },
        { rotateZ: `${(1 - d) * -20 + TILT[i] * (1 - u)}deg` },
      ],
    };
  });
  return (
    // Each card tilts in 3D, and iOS depth-sorts 3D siblings, so the leaning side cards would cut
    // through the picked one. A plain wrapper flattens each card first; zIndex then orders them.
    <View style={{ marginLeft: i === 0 ? 0 : -OVERLAP, zIndex: picked ? 5 : i + 1, elevation: picked ? 8 : 2 }}>
      <Animated.View style={style}>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: picked }}
          accessibilityLabel={cardLabel(item.card, item.n, item.usual, item.exercise)}
          onPress={() => {
            if (!picked) haptic.select();
            onPick();
          }}
          style={[styles.cardShadow, picked && styles.picked]}
        >
          <CardFace card={item.card} n={item.n} usual={item.usual} exercise={item.exercise} size={SIZE} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** The hand of three, fanned. `dealt`: already dealt before (no deal-in animation). */
export function CardHand({
  cards,
  picked,
  onPick,
  dealt,
}: {
  cards: HandCard[];
  picked: number;
  onPick: (i: number) => void;
  dealt: boolean;
}) {
  const k = SCALE[SIZE];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Your cards" style={[styles.hand, { height: CARD_H * k + 40 }]}>
      {cards.map((c, i) => (
        <Dealt key={`${c.card}-${i}`} item={c} i={i} picked={picked === i} onPick={() => onPick(i)} dealt={dealt} />
      ))}
      <View style={[styles.floor, { width: CARD_W * k * 2 }]} pointerEvents="none" />
    </View>
  );
}

/** The face-down deck, floating over the table: tap it to deal your hand. */
export function Deck({ onDraw }: { onDraw: () => void }) {
  const reduce = useReducedMotion();
  const f = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    f.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
  }, [reduce, f]);
  const float = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { translateY: -10 * f.value },
      { rotateX: `${14 - 6 * f.value}deg` },
      { rotateY: `${-16 + 10 * f.value}deg` },
    ],
  }));
  const shadow = useAnimatedStyle(() => ({ opacity: 0.55 - 0.2 * f.value, transform: [{ scaleX: 1 - 0.14 * f.value }] }));
  const k = SCALE.md;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Draw your cards"
      onPress={() => {
        haptic.thud();
        onDraw();
      }}
      style={styles.deckWrap}
    >
      <Animated.View style={[styles.deckShadow, { width: CARD_W * k }, shadow]} />
      <Animated.View style={[{ width: CARD_W * k, height: CARD_H * k }, float]}>
        <View style={[StyleSheet.absoluteFill, { transform: [{ translateX: 10 }, { translateY: 12 }] }]}>
          <CardBack size="md" />
        </View>
        <View style={[StyleSheet.absoluteFill, { transform: [{ translateX: 5 }, { translateY: 6 }] }]}>
          <CardBack size="md" />
        </View>
        <CardBack size="md" />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hand: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', paddingTop: 30 },
  floor: { position: 'absolute', bottom: 0, alignSelf: 'center', height: 24, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.35)' },
  cardShadow: {
    borderRadius: 11,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  picked: { shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 18 } },
  deckWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  deckShadow: { position: 'absolute', bottom: 8, height: 26, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.6)' },
});
