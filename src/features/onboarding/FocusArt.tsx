import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Glass } from '@/features/today/Surfaces';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { usePalette } from '@/ui/palette';
import { font, space } from '@/ui/theme';

/** App colours on the little phone: generic, no real app's look. */
const APPS = ['#5B6CF0', '#E4572E', '#2BB3A3', '#B05FD8', '#3D8BFD', '#F2994A', '#27AE60', '#EB5A8C', '#F2C94C'];
const BADGES = [0, 4, 8];

/**
 * The intro's picture, in three beats: a phone busy with apps and badges; the apps go quiet under
 * a lock; a push-up beside it earns "+15 min", which floats into the phone. Plays once; with
 * reduced motion it shows the end state.
 */
export function FocusArt() {
  const c = usePalette();
  const reduce = useReducedMotion();
  const busy = useSharedValue(reduce ? 0 : 1); // 1: jittering, badges on
  const lock = useSharedValue(reduce ? 1 : 0); // 0…1: apps dim, lock appears
  const rep = useSharedValue(0); // the push-up's dip
  const earn = useSharedValue(reduce ? 1 : 0); // 0…1: the pill rises and moves into the phone
  const shake = useSharedValue(0);

  useEffect(() => {
    if (reduce) return;
    shake.value = withRepeat(withSequence(withTiming(1, { duration: 90 }), withTiming(-1, { duration: 90 })), 6, true);
    busy.value = withDelay(900, withTiming(0, { duration: 400 }));
    lock.value = withDelay(1000, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) }));
    rep.value = withDelay(1700, withSequence(withTiming(1, { duration: 260 }), withTiming(0, { duration: 260 })));
    earn.value = withDelay(2150, withTiming(1, { duration: 700, easing: Easing.inOut(Easing.cubic) }));
  }, [reduce, busy, lock, rep, earn, shake]);

  const gridStyle = useAnimatedStyle(() => ({
    opacity: 1 - lock.value * 0.7,
    transform: [{ translateX: shake.value * busy.value * 1.5 }, { rotate: `${shake.value * busy.value * 1.2}deg` }],
  }));
  const lockStyle = useAnimatedStyle(() => ({ opacity: lock.value, transform: [{ scale: 0.7 + lock.value * 0.3 }] }));
  const figureStyle = useAnimatedStyle(() => ({ transform: [{ translateY: rep.value * 6 }] }));
  const pillStyle = useAnimatedStyle(() => {
    // Rises off the figure, then travels left into the phone and settles under the lock.
    const up = Math.min(1, earn.value * 2);
    const across = Math.max(0, earn.value * 2 - 1);
    return {
      opacity: earn.value === 0 ? 0 : 1,
      transform: [{ translateY: -up * 34 + across * 118 }, { translateX: -across * 131 }, { scale: 0.8 + up * 0.2 }],
    };
  });

  return (
    <Glass style={styles.card}>
      <View
        style={styles.stage}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Your distracting apps stay locked; a set of push-ups earns 15 minutes back."
      >
        <View style={[styles.phone, { borderColor: c.chalk }]}>
          <View style={[styles.notch, { backgroundColor: c.line }]} />
          <Animated.View style={[styles.grid, gridStyle]}>
            {APPS.map((tint, i) => (
              <View key={i} style={[styles.app, { backgroundColor: tint }]}>
                {BADGES.includes(i) && <Badge busy={busy} ground={c.ground} />}
              </View>
            ))}
          </Animated.View>
          <Animated.View style={[styles.lockWrap, { backgroundColor: c.ground, borderColor: c.glassLine }, lockStyle]}>
            <LockGlyph color={c.chalk} />
          </Animated.View>
        </View>

        <View style={styles.side}>
          <Animated.View style={[styles.pill, { backgroundColor: c.vial }, pillStyle]}>
            <Text style={[styles.pillText, { color: c.vialInk }]} maxFontSizeMultiplier={1.2}>
              +15 min
            </Text>
          </Animated.View>
          <Animated.View style={[styles.figure, { backgroundColor: c.glass, borderColor: c.line }, figureStyle]}>
            <ExerciseGlyph exercise="pushup" size={46} />
          </Animated.View>
        </View>
      </View>
    </Glass>
  );
}

/** A red notification dot that goes away once the apps are locked. */
function Badge({ busy, ground }: { busy: SharedValue<number>; ground: string }) {
  const style = useAnimatedStyle(() => ({ opacity: busy.value, transform: [{ scale: 0.6 + busy.value * 0.4 }] }));
  return <Animated.View style={[styles.badge, { borderColor: ground }, style]} />;
}

/** A padlock drawn from two shapes: the shackle (an outlined arch) and the body. */
function LockGlyph({ color }: { color: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={[styles.shackle, { borderColor: color }]} />
      <View style={[styles.lockBody, { backgroundColor: color }]} />
    </View>
  );
}

const PHONE_W = 112;
const TILE = 22;

const styles = StyleSheet.create({
  card: { paddingVertical: space.xl },
  stage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xxl, height: 200 },
  phone: { width: PHONE_W, height: 200, borderRadius: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingBottom: 26 },
  notch: { position: 'absolute', top: 10, width: 34, height: 9, borderRadius: 5 },
  grid: { width: TILE * 3 + 12 * 2, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  app: { width: TILE, height: TILE, borderRadius: 7 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    backgroundColor: '#FF3B30',
  },
  lockWrap: {
    position: 'absolute',
    top: 56,
    alignSelf: 'center',
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shackle: { width: 16, height: 13, borderWidth: 3, borderBottomWidth: 0, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  lockBody: { width: 26, height: 19, borderRadius: 5, marginTop: -1 },
  side: { width: 86, height: 200, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 18 },
  figure: { width: 78, height: 78, borderRadius: 39, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', bottom: 104, paddingHorizontal: space.md, paddingVertical: 5, borderRadius: 999 },
  pillText: { fontFamily: font.bodySemi, fontSize: 13 },
});
