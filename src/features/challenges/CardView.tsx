import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Palette } from '@/ui/theme';
import { usePalette } from '@/ui/palette';
import { font } from '@/ui/theme';
import { haptic } from '@/ui/haptics';
import type { Exercise } from '@/engine/types';
import { CARDS, cardName, cardRule, defaultExercise, RARITY_NAME, type CardId, type Suit } from './cards';

/** The card at full size; smaller ones are the same card scaled down. */
export const CARD_W = 240;
export const CARD_H = 336;
export type CardSize = 'lg' | 'md' | 'sm' | 'xs';
export const SCALE: Record<CardSize, number> = { lg: 1, md: 0.8, sm: 0.6, xs: 0.42 };
/** A named size, or an exact scale of the full-size card (to fit a measured space). */
export type CardFit = CardSize | number;
const scaleOf = (size: CardFit) => (typeof size === 'number' ? size : SCALE[size]);

const DARK_INK = '#0B0F14';

/**
 * Ink that reads on a card face of this colour: near-black on a light face, white on a dark one.
 * The light themes darken the amber and green faces, where the near-black art all but vanished.
 */
function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return DARK_INK;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  // Relative luminance: about 0.18 is where black and white text have the same contrast.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? DARK_INK : '#FFFFFF';
}

interface Look {
  label: string;
  colors: [string, string];
  ink: string;
  icon: string;
}

/** Each family's colours come from the theme, so cards follow whatever theme is picked. */
function looks(c: Palette): Record<Suit, Look> {
  return {
    basic: { label: 'Basic', colors: [c.line, c.raised], ink: c.chalk, icon: 'M5 12h14' },
    tempo: {
      label: 'Tempo',
      colors: c.vialGradient,
      ink: c.vialInk,
      icon: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
    },
    form: {
      label: 'Form',
      colors: [c.cue, c.cue],
      ink: inkOn(c.cue),
      icon: 'M12 3a9 9 0 1 0 0.01 0M12 7a5 5 0 1 0 0.01 0M12 11a1 1 0 1 0 0.01 0',
    },
    depth: { label: 'Depth', colors: [c.dusk, c.feature[1]], ink: c.onFeature, icon: 'M12 4v14M6 12l6 6 6-6' },
    clock: { label: 'Clock', colors: [c.cue, c.fault], ink: inkOn(c.cue), icon: 'M12 3a9 9 0 1 0 0.01 0M12 7v5l3 2' },
    beat: { label: 'Beat', colors: c.feature, ink: c.onFeature, icon: 'M3 12h4l2-6 4 12 2-6h6' },
    switch: { label: 'Switch', colors: [c.good, c.good], ink: inkOn(c.good), icon: 'M4 8h13l-3-3M20 16H7l3 3' },
    night: { label: 'Night', colors: [c.raised, c.surface], ink: c.chalk, icon: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z' },
  };
}

/** A stick figure per exercise, drawn in a 168 × 84 box (the floor at the bottom). */
const ART: Record<Exercise, string> = {
  pushup: 'M30 30a7 7 0 1 1-14 0a7 7 0 1 1 14 0M30 34L150 56M40 36L40 70M10 72H158',
  plank: 'M30 38a7 7 0 1 1-14 0a7 7 0 1 1 14 0M30 42L150 58M40 44L40 64L58 64M10 66H158',
  // On one forearm, the top arm raised.
  sidePlank: 'M33 32a7 7 0 1 1-14 0a7 7 0 1 1 14 0M32 39L150 64M42 42L42 64L60 64M48 42L56 10M10 66H158',
  // At the bottom: hips back, thighs level, arms out.
  squat: 'M79 12a7 7 0 1 1-14 0a7 7 0 1 1 14 0M71 21L62 48L96 50L88 72L100 72M70 27L106 31M10 72H158',
  // On the back, knees up, shoulders curled off the floor.
  crunch: 'M49 46a7 7 0 1 1-14 0a7 7 0 1 1 14 0M48 54L82 70L106 44L120 72M52 57L84 50M10 72H158',
  // Hanging from the bar, front on.
  pullup: 'M30 8H138M68 8L72 40M100 8L96 40M91 26a7 7 0 1 1-14 0a7 7 0 1 1 14 0M72 40H96M84 33L84 62L78 80M84 62L90 80',
  backflip: 'M30 30a7 7 0 1 1-14 0a7 7 0 1 1 14 0M30 34L150 56M40 36L40 70M10 72H158',
};

/** A fixed-size box that shows the full-size card scaled down. */
function Scaled({ size, children, style }: { size: CardFit; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const k = scaleOf(size);
  return (
    <View style={[{ width: CARD_W * k, height: CARD_H * k }, style]}>
      <View style={[styles.full, { transform: [{ scale: k }], transformOrigin: 'top left' }]}>{children}</View>
    </View>
  );
}

export interface CardFaceProps {
  card: CardId;
  /** The card's size: reps, or seconds for a hold. */
  n: number;
  /** The usual price, for the basic card ("10 push-ups"). */
  usual?: string;
  /** The exercise it's played with (the card's first one when not given). */
  exercise?: Exercise;
  size?: CardFit;
  stamp?: 'won' | 'missed' | null;
  /** Slam the stamp down (after this many ms) instead of showing it at once. */
  stampDelayMs?: number;
}

export function cardLabel(card: CardId, n: number, usual?: string, exercise?: Exercise): string {
  const [a, b] = cardRule(card, n, usual, exercise);
  return `${cardName(card, n, exercise)}, ${RARITY_NAME[CARDS[card].rarity].toLowerCase()} card. ${a} ${b}`;
}

/** A challenge card's face. */
export function CardFace({ card, n, usual, exercise, size = 'lg', stamp = null, stampDelayMs }: CardFaceProps) {
  const c = usePalette();
  const d = CARDS[card];
  const look = useMemo(() => looks(c)[d.suit], [c, d.suit]);
  const ex = exercise ?? defaultExercise(card);
  const [line1, line2] = cardRule(card, n, usual, ex);
  const gid = `g-${card}`;
  const art = ART[ex];
  return (
    <Scaled size={size}>
      <View style={[styles.card, { backgroundColor: c.raised, borderColor: c.line }]}>
        <View style={styles.face}>
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={look.colors[0]} />
                <Stop offset="1" stopColor={look.colors[1]} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid})`} />
            {d.rarity >= 2 && <Rect x="0" y="0" width="100%" height="45%" fill="#FFFFFF" opacity={0.1} />}
          </Svg>
          <View style={styles.faceTop}>
            <View style={styles.suit}>
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path d={look.icon} stroke={look.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
              <Text allowFontScaling={false} style={[styles.suitText, { color: look.ink }]}>
                {look.label}
              </Text>
            </View>
            <View style={styles.pips}>
              {Array.from({ length: d.rarity }, (_, i) => (
                <View key={i} style={[styles.pip, { backgroundColor: look.ink }]} />
              ))}
            </View>
          </View>
          <Svg width={168} height={84} viewBox="0 0 168 84" style={styles.art}>
            <Path d={art} stroke={look.ink} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </View>
        <View style={styles.body}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.name, { color: c.chalk }]}>
            {cardName(card, n, ex)}
          </Text>
          <Text allowFontScaling={false} style={[styles.line1, { color: c.chalk }]}>
            {line1}
          </Text>
          <Text allowFontScaling={false} style={[styles.line2, { color: c.chalk2 }]}>
            {line2}
          </Text>
          <View style={{ flex: 1 }} />
          <View style={[styles.reward, { backgroundColor: c.raised, borderColor: c.vial }]}>
            <Text allowFontScaling={false} style={[styles.rewardText, { color: c.vialText }]}>
              {card === 'basic' ? 'Opens the next hour' : 'Wins the next hour'}
            </Text>
          </View>
        </View>
        {stamp && <Stamp kind={stamp} delayMs={stampDelayMs} />}
      </View>
    </Scaled>
  );
}

/** "Won" or "Not yet", stamped across the card; slammed down with a thud when it has a delay. */
function Stamp({ kind, delayMs }: { kind: 'won' | 'missed'; delayMs?: number }) {
  const c = usePalette();
  const reduce = useReducedMotion();
  const animate = delayMs !== undefined && !reduce;
  const s = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return;
    s.value = withDelay(delayMs!, withSpring(1, { damping: 9, stiffness: 260, mass: 0.7 }));
    const t = setTimeout(() => (kind === 'won' ? haptic.slam() : haptic.warning()), delayMs! + 120);
    return () => clearTimeout(t);
  }, [animate, delayMs, kind, s]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, s.value * 2),
    transform: [{ rotate: '-12deg' }, { scale: 2.4 - 1.4 * s.value }],
  }));
  const tone = kind === 'won' ? c.good : c.cue;
  return (
    <Animated.View style={[styles.stamp, { borderColor: tone, backgroundColor: c.scrimStrong }, style]} pointerEvents="none">
      <Text allowFontScaling={false} style={[styles.stampText, { color: tone }]}>
        {kind === 'won' ? 'Won' : 'Not yet'}
      </Text>
    </Animated.View>
  );
}

/** The back of a card: the deck's face-down side. */
export function CardBack({ size = 'lg' }: { size?: CardSize }) {
  const c = usePalette();
  return (
    <Scaled size={size}>
      <View style={[styles.card, { backgroundColor: c.raised, borderColor: c.line, padding: 7 }]}>
        <View style={[styles.backInner, { borderColor: c.vial }]}>
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="back" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={c.feature[1]} />
                <Stop offset="1" stopColor={c.feature[0]} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#back)" />
            {Array.from({ length: 24 }, (_, i) => (
              <Path key={i} d={`M${-200 + i * 22} 0 l340 340`} stroke={c.vial} strokeOpacity={0.14} strokeWidth={2} />
            ))}
          </Svg>
          <View style={[styles.logo, { borderColor: c.vial, backgroundColor: c.ground }]}>
            <View style={[styles.logoBar, { backgroundColor: c.vial }]} />
          </View>
          <Text allowFontScaling={false} style={[styles.backWord, { color: c.vialText }]}>
            Trueline
          </Text>
        </View>
      </View>
    </Scaled>
  );
}

/**
 * A card that turns over in 3D: the back until `up`, then the face. The turn lifts the card
 * towards you a little and lands with a thud.
 */
export function FlipCard({
  up,
  size = 'lg',
  children,
  onTurned,
}: {
  up: boolean;
  size?: CardSize;
  children: ReactNode;
  onTurned?: () => void;
}) {
  const reduce = useReducedMotion();
  const turn = useSharedValue(up ? 1 : 0);
  useEffect(() => {
    if (reduce) {
      turn.value = up ? 1 : 0;
      return;
    }
    turn.value = withTiming(up ? 1 : 0, { duration: 750, easing: Easing.bezier(0.2, 0.9, 0.25, 1.15) });
    if (!up) return;
    const t = setTimeout(() => {
      haptic.thud();
      onTurned?.();
    }, 420);
    return () => clearTimeout(t);
  }, [up, reduce, turn, onTurned]);
  const back = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { translateY: -18 * Math.sin(turn.value * Math.PI) },
      { scale: 1 + 0.08 * Math.sin(turn.value * Math.PI) },
      { rotateY: `${turn.value * 180}deg` },
    ],
  }));
  const front = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { translateY: -18 * Math.sin(turn.value * Math.PI) },
      { scale: 1 + 0.08 * Math.sin(turn.value * Math.PI) },
      { rotateY: `${turn.value * 180 - 180}deg` },
    ],
  }));
  const k = SCALE[size];
  return (
    <View style={{ width: CARD_W * k, height: CARD_H * k }}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.side, back]}>
        <CardBack size={size} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.side, front]}>{children}</Animated.View>
    </View>
  );
}

/** A card dropping onto the table in 3D: spinning in from above for a win, wobbling for a miss. */
export function LandingCard({ kind, children }: { kind: 'won' | 'missed'; children: ReactNode }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? 1 : 0);
  const wobble = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    v.value = withTiming(1, { duration: kind === 'won' ? 850 : 600, easing: Easing.bezier(0.2, 0.8, 0.25, 1.05) });
    if (kind === 'missed')
      wobble.value = withDelay(
        600,
        withSequence(
          withTiming(14, { duration: 130 }),
          withTiming(-10, { duration: 130 }),
          withTiming(5, { duration: 120 }),
          withTiming(0, { duration: 120 }),
        ),
      );
  }, [kind, reduce, v, wobble]);
  const style = useAnimatedStyle(() => {
    const t = v.value;
    return {
      opacity: Math.min(1, t * 3),
      transform: [
        { perspective: 900 },
        { translateY: (1 - t) * -120 },
        { scale: 1 + (1 - t) * 0.5 },
        { rotateX: `${(1 - t) * (kind === 'won' ? 30 : -40)}deg` },
        { rotateY: `${kind === 'won' ? (1 - t) * -540 : wobble.value}deg` },
        { rotate: kind === 'won' ? '-3deg' : '3deg' },
      ],
    };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  full: { position: 'absolute', left: 0, top: 0, width: CARD_W, height: CARD_H },
  card: { width: CARD_W, height: CARD_H, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  face: { position: 'absolute', left: 8, right: 8, top: 8, height: 178, borderRadius: 12, overflow: 'hidden' },
  faceTop: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  suit: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  suitText: { fontFamily: font.bodySemi, fontSize: 12 },
  pips: { flexDirection: 'row', gap: 5 },
  pip: { width: 7, height: 7, transform: [{ rotate: '45deg' }] },
  art: { position: 'absolute', left: 28, bottom: 10 },
  body: { position: 'absolute', left: 16, right: 16, top: 196, bottom: 14, gap: 4 },
  name: { fontFamily: font.display, fontSize: 24, lineHeight: 27 },
  line1: { fontFamily: font.bodySemi, fontSize: 13, lineHeight: 17 },
  line2: { fontFamily: font.body, fontSize: 13, lineHeight: 17 },
  reward: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  rewardText: { fontFamily: font.bodySemi, fontSize: 12 },
  stamp: {
    position: 'absolute',
    right: 14,
    top: 132,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 3,
    borderRadius: 10,
  },
  stampText: { fontFamily: font.displayBlack, fontSize: 24 },
  backInner: { flex: 1, borderRadius: 10, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 10 },
  logo: { width: 96, height: 30, borderRadius: 15, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  logoBar: { width: 30, height: 12, borderRadius: 6 },
  backWord: { fontFamily: font.display, fontSize: 22 },
  side: { backfaceVisibility: 'hidden' },
});
