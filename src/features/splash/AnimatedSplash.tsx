import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { color, font } from '@/ui/theme';

/**
 * The opening moment, picking up exactly where the phone's own splash leaves off (same mark, same
 * size, same place: keep MARK_WIDTH in step with `imageWidth` in app.json).
 *
 * The mark is a "T" whose crossbar is a spirit level. It tips as if the phone were just set down,
 * the bubble runs to the high side, then everything settles dead level: Trueline's idea, a phone
 * standing true on the floor so every rep counts. The true line then draws out to both edges and
 * the name appears, before the app fades in underneath.
 */
export const MARK_WIDTH = 140;

// Mark geometry, in the same unit box as the icon artwork (scratch render.swift): bounds x 0.06…0.94, y 0.205…0.94.
const B = { x: 0.06, y: 0.205, w: 0.88, h: 0.735 };

export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const { width: screenW } = useWindowDimensions();
  const reduced = useReducedMotion();
  const M = MARK_WIDTH / B.w;
  const px = (v: number) => v * M;

  const tilt = useSharedValue(0); // degrees
  const line = useSharedValue(0); // 0…1, the true line drawing out
  const word = useSharedValue(0); // 0…1, the name
  const out = useSharedValue(0); // 0…1, fading away
  const phone = useSharedValue(0); // 0…1, the phone and its apps appearing
  const clear = useSharedValue(0); // 0…1, the apps drifting away

  useEffect(() => {
    if (reduced) {
      out.value = withDelay(
        250,
        withTiming(1, { duration: 250 }, (fin) => fin && runOnJS(onDone)()),
      );
      return;
    }
    // A busy phone first: the apps, a few with badges, then they drift off as the level settles.
    phone.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    clear.value = withDelay(420, withTiming(1, { duration: 760, easing: Easing.inOut(Easing.cubic) }));
    // Set down a little crooked, rock once, then settle level.
    tilt.value = withSequence(
      withTiming(-7, { duration: 260, easing: Easing.out(Easing.cubic) }),
      withSpring(0, { damping: 7, stiffness: 120, mass: 0.7 }),
    );
    line.value = withDelay(950, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    word.value = withDelay(1100, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
    out.value = withDelay(
      1950,
      withTiming(1, { duration: 380, easing: Easing.in(Easing.quad) }, (fin) => fin && runOnJS(onDone)()),
    );
  }, [reduced, tilt, line, word, out, phone, clear, onDone]);

  const vialStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.value}deg` }] }));
  // The bubble runs uphill: opposite the tilt, a little behind it.
  // (A plain number: animated styles run on the UI thread and can't call back into JS helpers.)
  const run = px(0.2);
  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(tilt.value, [-8, 0, 8], [run, 0, -run]) }] }));
  const lineStyle = useAnimatedStyle(() => ({ opacity: line.value === 0 ? 0 : 1, transform: [{ scaleX: line.value }] }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 14 }] }));
  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - out.value }));
  const frameStyle = useAnimatedStyle(() => ({
    opacity: phone.value * (1 - clear.value),
    transform: [{ scale: 0.96 + phone.value * 0.04 + clear.value * 0.06 }],
  }));
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + out.value * 0.06 }] }));

  // Vial pieces, relative to the mark's bounds.
  const vial = { left: px(0.06 - B.x), top: px(0.205 - B.y), width: px(0.88), height: px(0.27) };
  const vialCentreY = px(0.34 - B.y);
  const bubble = { left: px(0.375 - B.x), top: px(0.2775 - B.y), width: px(0.25), height: px(0.125) };

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, rootStyle]} accessibilityLabel="Trueline">
      {/* The phone, busy with apps, around the mark. */}
      <Animated.View style={[styles.phone, frameStyle]}>
        <View style={styles.notch} />
      </Animated.View>
      {APPS.map((a, i) => (
        <AppTile key={i} app={a} order={i} phone={phone} clear={clear} tilt={tilt} />
      ))}
      <View style={{ width: MARK_WIDTH, height: px(B.h) }}>
        {/* The true line, behind the mark, through the vial's centre. */}
        <Animated.View style={[styles.trueLine, { top: vialCentreY - 1, left: MARK_WIDTH / 2 - screenW / 2, width: screenW }, lineStyle]} />
        <Animated.View style={[StyleSheet.absoluteFill, markStyle]}>
          {/* Stem */}
          <View
            style={[styles.stem, { left: px(0.435 - B.x), top: px(0.5 - B.y), width: px(0.13), height: px(0.44), borderRadius: px(0.065) }]}
          />
          {/* Crossbar: the vial, which tips and settles */}
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: MARK_WIDTH, height: px(0.27) + vial.top }, vialStyle]}>
            <View style={[styles.vial, vial, { borderRadius: vial.height / 2, borderWidth: px(0.04) }]}>
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    left: bubble.left - vial.left - px(0.2),
                    top: -px(0.02),
                    width: bubble.width + px(0.4),
                    height: vial.height,
                  },
                  bubbleStyle,
                ]}
              >
                <Svg width="100%" height="100%">
                  <Defs>
                    <RadialGradient id="glow" cx="50%" cy="50%" rx="50%" ry="50%">
                      <Stop offset="0" stopColor={color.vial} stopOpacity={0.35} />
                      <Stop offset="1" stopColor={color.vial} stopOpacity={0} />
                    </RadialGradient>
                  </Defs>
                  <Ellipse cx="50%" cy="50%" rx="50%" ry="62%" fill="url(#glow)" />
                </Svg>
              </Animated.View>
            </View>
            {[-0.175, 0.175].map((dx) => (
              <View
                key={dx}
                style={[
                  styles.tick,
                  { left: px(0.5 + dx - 0.013 - B.x), top: px(0.275 - B.y), width: px(0.026), height: px(0.13), borderRadius: px(0.013) },
                ]}
              />
            ))}
            <Animated.View style={[styles.bubble, bubble, { borderRadius: bubble.height / 2 }, bubbleStyle]}>
              <View
                style={[styles.glint, { left: px(0.035), top: px(0.022), width: px(0.1), height: px(0.034), borderRadius: px(0.017) }]}
              />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View style={[styles.words, wordStyle]}>
        <Animated.Text style={styles.name}>TRUELINE</Animated.Text>
        <Animated.Text style={styles.tag}>Scroll less. Stay focused.</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

/** App tiles around the mark (offsets from the centre, in pt), a gap where the mark sits. */
const TILE = 34;
const APPS: { x: number; y: number; tint: string; badge?: boolean }[] = [
  { x: -62, y: -150, tint: '#5B6CF0', badge: true },
  { x: 0, y: -150, tint: '#E4572E' },
  { x: 62, y: -150, tint: '#2BB3A3' },
  { x: -62, y: -96, tint: '#B05FD8' },
  { x: 0, y: -96, tint: '#3D8BFD', badge: true },
  { x: 62, y: -96, tint: '#F2994A' },
  { x: -62, y: 96, tint: '#27AE60' },
  { x: 0, y: 96, tint: '#EB5A8C' },
  { x: 62, y: 96, tint: '#5B6CF0', badge: true },
  { x: -62, y: 150, tint: '#F2C94C' },
  { x: 0, y: 150, tint: '#2D9CDB' },
  { x: 62, y: 150, tint: '#E4572E' },
];

/** One app: jitters while the phone is crooked, then drifts outward and fades, one after another. */
function AppTile({
  app,
  order,
  phone,
  clear,
  tilt,
}: {
  app: (typeof APPS)[number];
  order: number;
  phone: SharedValue<number>;
  clear: SharedValue<number>;
  tilt: SharedValue<number>;
}) {
  const len = Math.hypot(app.x, app.y) || 1;
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, clear.value * 1.6 - order * 0.05));
    return {
      opacity: phone.value * (1 - t),
      transform: [
        { translateX: app.x + (app.x / len) * 46 * t },
        { translateY: app.y + (app.y / len) * 46 * t },
        { rotate: `${tilt.value * (order % 2 === 0 ? 0.8 : -0.8)}deg` },
        { scale: 1 - t * 0.35 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.app, { backgroundColor: app.tint }, style]}>{app.badge && <View style={styles.badge} />}</Animated.View>
  );
}

const styles = StyleSheet.create({
  phone: {
    position: 'absolute',
    width: 214,
    height: 400,
    borderRadius: 44,
    borderWidth: 2,
    borderColor: color.muted,
    alignItems: 'center',
  },
  notch: { marginTop: 12, width: 64, height: 18, borderRadius: 9, backgroundColor: color.line },
  app: { position: 'absolute', width: TILE, height: TILE, borderRadius: 10, opacity: 0 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FF3B30',
    borderWidth: 2,
    borderColor: color.ground,
  },
  root: { backgroundColor: color.ground, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  trueLine: { position: 'absolute', height: 2, backgroundColor: color.vial, opacity: 0.85 },
  stem: { position: 'absolute', backgroundColor: color.chalk },
  vial: { position: 'absolute', backgroundColor: color.surface, borderColor: color.chalk, overflow: 'hidden' },
  tick: { position: 'absolute', backgroundColor: color.chalk, opacity: 0.6 },
  bubble: { position: 'absolute', backgroundColor: color.vial },
  glint: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.7)' },
  words: { position: 'absolute', bottom: '22%', alignItems: 'center', gap: 6 },
  name: { fontFamily: font.display, fontSize: 34, letterSpacing: 8, color: color.chalk },
  tag: { fontFamily: font.body, fontSize: 14, letterSpacing: 0.5, color: color.muted },
});
