import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { Glass } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body } from '@/ui/primitives';
import { space, type } from '@/ui/theme';

const TILE = 72;

/** An hourglass, Screen Time's idea, drawn in our own line style. */
function Hourglass({ size = 40, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={4.5} y={2} width={15} height={2.4} rx={1.2} fill={color} />
      <Rect x={4.5} y={19.6} width={15} height={2.4} rx={1.2} fill={color} />
      <Path
        d="M7 4.4c0 4.2 4 5.6 4 7.6s-4 3.4-4 7.6M17 4.4c0 4.2-4 5.6-4 7.6s4 3.4 4 7.6"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />
      <Path d="M9 7.2h6c-.6 1.4-2 2.2-3 3-1-.8-2.4-1.6-3-3z" fill={color} />
      <Path d="M8.6 19.2c.4-1.9 2-2.8 3.4-3.6 1.4.8 3 1.7 3.4 3.6z" fill={color} />
    </Svg>
  );
}

/**
 * The Give access picture: Trueline and Screen Time, joined by a line. A dot runs along it while
 * access is off (the request going across); a tick sits on it once access is on.
 */
export function AccessArt({ ready }: { ready: boolean }) {
  const c = usePalette();
  const reduce = useReducedMotion();
  const [gap, setGap] = useState(0);
  const t = useSharedValue(0);

  useEffect(() => {
    if (ready || reduce) {
      cancelAnimation(t);
      t.value = 0.5;
      return;
    }
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.cubic) }), -1, false);
    return () => cancelAnimation(t);
  }, [ready, reduce, t]);

  const dot = useAnimatedStyle(() => ({ transform: [{ translateX: t.value * Math.max(0, gap - 10) }], opacity: ready ? 0 : 1 }));

  return (
    <Glass style={styles.card}>
      <View
        style={styles.row}
        accessible
        accessibilityLabel={ready ? 'Trueline is connected to Screen Time' : 'Trueline asks Screen Time for access'}
      >
        <View style={styles.col}>
          <Image source={require('../../../assets/icon.png')} style={styles.tile} />
          <Body size={type.note} tone="muted">
            Trueline
          </Body>
        </View>
        <View style={styles.link} onLayout={(e: LayoutChangeEvent) => setGap(e.nativeEvent.layout.width)}>
          <View style={[styles.line, { backgroundColor: ready ? c.vial : c.line }]} />
          <Animated.View style={[styles.dot, { backgroundColor: c.vial }, dot]} />
          {ready && (
            <Animated.View entering={FadeIn.duration(260)} style={[styles.tick, { backgroundColor: c.vial }]}>
              <Svg width={14} height={14} viewBox="0 0 24 24">
                <Path
                  d="M5 12.5l4.5 4.5L19 7.5"
                  stroke={c.vialInk}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </Animated.View>
          )}
        </View>
        <View style={styles.col}>
          <View style={[styles.tile, styles.screenTime]}>
            <Hourglass color="#FFFFFF" />
          </View>
          <Body size={type.note} tone="muted">
            Screen Time
          </Body>
        </View>
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.xl },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { alignItems: 'center', gap: space.sm, width: 96 },
  tile: { width: TILE, height: TILE, borderRadius: 18 },
  screenTime: { backgroundColor: '#6E5BD8', alignItems: 'center', justifyContent: 'center' },
  link: { flex: 1, height: TILE, justifyContent: 'center' },
  line: { height: 2, borderRadius: 1 },
  dot: { position: 'absolute', left: 0, width: 10, height: 10, borderRadius: 5 },
  tick: {
    position: 'absolute',
    alignSelf: 'center',
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
