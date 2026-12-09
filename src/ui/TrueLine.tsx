import { Canvas, Path, usePathValue } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { usePalette } from './palette';

interface Props {
  /**
   * How shaky the line is, 0 (true) to 1 (as broken as it gets). Scrolling adds noise; reps
   * take it out.
   */
  noise?: number;
  /** The spirit-level bubble in the middle: the focus state. It breathes, slowly. */
  bubble?: boolean;
  /** Change this number to pluck the line: it bends, rings and settles straighter (a rep, a set). */
  pluck?: number;
  /** How long the noise keeps moving after it shows, in ms; then it holds still (battery). */
  liveMs?: number;
  thickness?: number;
  /** Colour of the line; the theme's main text colour by default. */
  tint?: string;
}

/**
 * Trueline's identity: one line, shaky or true. Drawn as one smooth stroke that can waver with
 * noise, bend like a plucked string and settle level. Respects reduced motion: it then shows its
 * end state and doesn't move.
 */
export function TrueLine({ noise = 0, bubble = false, pluck = 0, liveMs = 4000, thickness = 4, tint }: Props) {
  const c = usePalette();
  const reduce = useReducedMotion();
  const clock = useSharedValue(0);
  const amp = useSharedValue(noise);
  const bend = useSharedValue(0);
  const breath = useSharedValue(1);

  // Noise: a short burst of movement when it changes, then still.
  useEffect(() => {
    amp.value = reduce ? noise : withTiming(noise, { duration: 600 });
    if (reduce || noise <= 0.01) {
      cancelAnimation(clock);
      return;
    }
    const cycles = Math.max(1, Math.round(liveMs / 700));
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.linear }), cycles, false);
    return () => cancelAnimation(clock);
  }, [noise, reduce, liveMs, amp, clock]);

  // A pluck: bow out, then ring back to straight like a string.
  useEffect(() => {
    if (!pluck || reduce) return;
    bend.value = withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 9, stiffness: 140, mass: 0.6 }));
  }, [pluck, reduce, bend]);

  // Focus: the bubble breathes (about 8 s a breath), until the line leaves the screen.
  useEffect(() => {
    if (!bubble || reduce) return;
    breath.value = withRepeat(
      withSequence(
        withTiming(1.18, { duration: 4000, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 4000, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
    return () => cancelAnimation(breath);
  }, [bubble, reduce, breath]);

  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: breath.value }, { scaleY: 2 - breath.value * 0.85 }] }));

  const [w, setW] = useState(0);
  const h = Math.max(28, thickness * 6);
  // One smooth stroke: a slow wave whose height is the noise, plus the pluck's bow.
  const path = usePathValue((b) => {
    'worklet';
    if (w <= 0) return;
    const pad = thickness / 2;
    const span = w - thickness;
    const steps = 48;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const wave =
        Math.sin(t * Math.PI * 5 + clock.value * Math.PI * 2) * 0.6 + Math.sin(t * Math.PI * 11 - clock.value * Math.PI * 2) * 0.4;
      const y = h / 2 + wave * amp.value * 4 + Math.sin(Math.PI * t) * bend.value * 12;
      if (k === 0) b.moveTo(pad, y);
      else b.lineTo(pad + t * span, y);
    }
  });

  return (
    <View
      style={[styles.row, { height: h }]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {w > 0 && (
        <Canvas style={{ width: w, height: h }}>
          <Path path={path} style="stroke" strokeWidth={thickness} strokeCap="round" strokeJoin="round" color={tint ?? c.chalk} />
        </Canvas>
      )}
      {bubble && <Animated.View style={[styles.bubble, { backgroundColor: c.vial, top: '50%', marginTop: -9 }, bubbleStyle]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { justifyContent: 'center', width: '100%' },
  bubble: { position: 'absolute', left: '50%', marginLeft: -20, width: 40, height: 18, borderRadius: 9 },
});
