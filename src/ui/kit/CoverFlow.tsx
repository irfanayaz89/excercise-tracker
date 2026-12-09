import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '../haptics';

/**
 * A sideways row of cards where the one in the middle is the star: full size, lifted and sharp,
 * while its neighbours shrink, sit lower and fade the further out they are. Swipes snap card by
 * card; tapping a side card brings it to the middle. Bleed it to the screen edges with a negative
 * margin so the side cards run off the page.
 */
export function CoverFlow({
  children,
  itemWidth = 140,
  gap = 6,
  initial = 0,
  bleed = 0,
}: {
  children: ReactNode;
  itemWidth?: number;
  gap?: number;
  /** The card in the middle at first. */
  initial?: number;
  /** How far past the page's side margin the row runs (it keeps that margin as padding). */
  bleed?: number;
}) {
  const items = Children.toArray(children);
  const ref = useAnimatedRef<Animated.ScrollView>();
  const [width, setWidth] = useState(0);
  const placed = useRef(false);
  const step = itemWidth + gap;
  const side = Math.max(0, (width - itemWidth) / 2);
  const start = Math.max(0, Math.min(items.length - 1, initial));
  // Starts where the first scroll will put it, so the right card is lifted from the first frame.
  const x = useSharedValue(start * step);
  // The card in the middle: a tick each time a new one takes its place, like a wheel's detent.
  const centre = useSharedValue(start);
  const pick = () => haptic.select();
  const last = items.length - 1;

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
    // Kept within the row, so the bounce past either end doesn't count as a new card.
    const now = Math.max(0, Math.min(last, Math.round(e.contentOffset.x / step)));
    if (now !== centre.value) {
      centre.value = now;
      scheduleOnRN(pick);
    }
  });

  // Put the first card in the middle once the row knows its width.
  useEffect(() => {
    if (width === 0 || placed.current) return;
    placed.current = true;
    const id = requestAnimationFrame(() => ref.current?.scrollTo({ x: start * step, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [width, start, step, ref]);

  return (
    <Animated.ScrollView
      ref={ref}
      horizontal
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      disableIntervalMomentum
      style={{ marginHorizontal: -bleed }}
      contentContainerStyle={[styles.row, { paddingHorizontal: side, gap }]}
    >
      {items.map((child, i) => (
        <FlowItem key={i} index={i} x={x} step={step} width={itemWidth} onPress={() => ref.current?.scrollTo({ x: i * step, animated: true })}>
          {child}
        </FlowItem>
      ))}
    </Animated.ScrollView>
  );
}

function FlowItem({
  index,
  x,
  step,
  width,
  onPress,
  children,
}: {
  index: number;
  x: SharedValue<number>;
  step: number;
  width: number;
  onPress: () => void;
  children: ReactNode;
}) {
  const look = useAnimatedStyle(() => {
    const d = Math.min(2, Math.abs(x.value - index * step) / step);
    return {
      opacity: interpolate(d, [0, 1, 2], [1, 0.55, 0.25]),
      transform: [{ translateY: interpolate(d, [0, 1, 2], [0, 16, 26]) }, { scale: interpolate(d, [0, 1, 2], [1, 0.82, 0.7]) }],
    };
  });
  return (
    <Animated.View style={[{ width }, look]}>
      {/* Touch only: the card inside carries what a screen reader says. */}
      <Pressable accessible={false} onPress={onPress}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { paddingTop: 10, paddingBottom: 30, alignItems: 'flex-start' },
});
