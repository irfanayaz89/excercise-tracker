import {
  BlurMask,
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  usePathValue,
  vec,
  type SkPathBuilder,
} from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { color, themeName } from '@/ui/theme';
import { BODY, MARK } from './mark';

/**
 * The opening moment, picking up exactly where the phone's own launch screen leaves off: the same
 * dotted body in a push-up, the same arc of earned time, the same true line (keep MARK_WIDTH in
 * step with `imageWidth` in app.json; the dots come from the same drawing as assets/splash-icon.png).
 *
 * Then it acts out the app: two push-ups, and each one lights more of the arc, the time you earn
 * back. The true line runs out to both edges, the name appears, and it all fades into the app.
 * It starts on the launch screen's Living light ground and, in Graphite, eases into that theme's
 * ground and colours as the drawing takes over from the launch image.
 */
export const MARK_WIDTH = 288;

const DOWN = 0.2; // how far the body drops at the bottom of a rep, in radians about the feet
const LAYER_ALPHA = [0.9, 0.68, 0.48] as const;
/** '#RRGGBB' as 'r, g, b', for the rgba() colours below. */
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
const LIVING = themeName === 'living';
const INK = LIVING ? '238, 245, 247' : rgb(color.chalk);
const ACC = LIVING ? '79, 216, 194' : rgb(color.vial);
const GLOW = LIVING ? '42, 127, 134' : rgb(color.vial);
/** The theme's ground and text: the same as the launch screen's in Living light. */
const GROUND = LIVING ? orb.ground : color.ground;
const TEXT = LIVING ? { ink: orb.ink, muted: orb.muted, acc: orb.acc } : { ink: color.chalk, muted: color.muted, acc: color.vial };
const C = MARK.size / 2;

export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const theta = useSharedValue(0); // the push-up: 0 at the top, DOWN at the bottom
  const lit = useSharedValue(0); // 0…1 of the arc in light
  const pulse = useSharedValue(0); // the arc flaring when it fills
  const ext = useSharedValue(0); // 0…1, the line running out to the edges
  const word = useSharedValue(0);
  const out = useSharedValue(0);
  const still = useSharedValue(1); // the launch image, until the drawing has taken over
  const tint = useSharedValue(0); // 0: the launch screen's ground, 1: the theme's

  useEffect(() => {
    // The launch image covers the first frames while the canvas comes up, then steps aside.
    still.value = withDelay(160, withTiming(0, { duration: 0 }));
    tint.value = withDelay(160, withTiming(1, { duration: reduced ? 0 : 420 }));
    if (reduced) {
      lit.value = 1;
      out.value = withDelay(
        350,
        withTiming(1, { duration: 250 }, (fin) => fin && runOnJS(onDone)()),
      );
      return;
    }
    const down = { duration: 320, easing: Easing.inOut(Easing.cubic) };
    const up = { duration: 280, easing: Easing.out(Easing.cubic) };
    theta.value = withDelay(200, withSequence(withTiming(DOWN, down), withTiming(0, up), withTiming(DOWN, down), withTiming(0, up)));
    // Each press up earns light: half the arc, then the rest.
    lit.value = withDelay(520, withSequence(withTiming(0.5, up), withDelay(320, withTiming(1, up))));
    pulse.value = withDelay(1420, withSequence(withTiming(1, { duration: 160 }), withTiming(0, { duration: 700 })));
    ext.value = withDelay(1400, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
    word.value = withDelay(1600, withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }));
    out.value = withDelay(
      2450,
      withTiming(1, { duration: 380, easing: Easing.in(Easing.quad) }, (fin) => fin && runOnJS(onDone)()),
    );
  }, [reduced, theta, lit, pulse, ext, word, out, still, tint, onDone]);

  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  const rootStyle = useAnimatedStyle(() => ({
    opacity: 1 - out.value,
    backgroundColor: interpolateColor(tint.value, [0, 1], [orb.ground, GROUND]),
  }));
  const stillStyle = useAnimatedStyle(() => ({ opacity: still.value }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 12 }] }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.root, rootStyle]}
      onLayout={onLayout}
      accessibilityLabel="Trueline"
    >
      {size && <Mark w={size.w} theta={theta} lit={lit} pulse={pulse} ext={ext} out={out} />}
      <Animated.View style={[styles.still, stillStyle]}>
        <Image source={require('../../../assets/splash-icon.png')} style={{ width: MARK_WIDTH, height: MARK_WIDTH }} />
      </Animated.View>
      <Animated.View style={[styles.words, wordStyle]}>
        <View style={styles.nameRow}>
          <View style={styles.nameDot} />
          <Animated.Text style={styles.name}>Trueline</Animated.Text>
        </View>
        <Animated.Text style={styles.tag}>Scroll less. Earn it back.</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

/** The arm, bending at the elbow as the shoulder drops: the same rows of dots the artwork draws. */
function addArm(p: SkPathBuilder, layer: number, c: number, s: number) {
  'worklet';
  const [px, py] = MARK.pivot;
  const { shoulder, hand, r, step, dr } = MARK.arm;
  const sx = px + (shoulder[0] - px) * c - (shoulder[1] - py) * s;
  const sy = py + (shoulder[0] - px) * s + (shoulder[1] - py) * c;
  const [hx, hy] = hand;
  const half = Math.hypot(shoulder[0] - hx, shoulder[1] - hy) / 2;
  const d = Math.hypot(sx - hx, sy - hy);
  let ex = (sx + hx) / 2;
  let ey = (sy + hy) / 2;
  if (d < half * 2) {
    // The elbow bends back, toward the feet.
    const lift = Math.sqrt(half * half - (d / 2) * (d / 2));
    const nx = -(hy - sy) / d;
    const ny = (hx - sx) / d;
    const flip = ex + nx * lift < ex - nx * lift ? 1 : -1;
    ex += nx * lift * flip;
    ey += ny * lift * flip;
  }
  const segs = [
    [sx, sy, ex, ey],
    [ex, ey, hx, hy],
  ];
  for (const [ax, ay, bx, by] of segs) {
    const L = Math.max(Math.hypot(bx - ax, by - ay), 1e-6);
    const n = Math.max(1, Math.ceil(L / step));
    const nx = -(by - ay) / L;
    const ny = (bx - ax) / L;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      for (const o of [-0.5, 0, 0.5]) {
        if ((o === 0 ? 0 : 1) !== layer) continue;
        p.addCircle(ax + (bx - ax) * t + nx * o * r * 1.4, ay + (by - ay) * t + ny * o * r * 1.4, dr);
      }
    }
  }
  if (layer === 0) p.addCircle(hx, hy, dr);
}

/** The body's dots on one brightness layer, turned about the feet by `theta` (the push-up). */
function addBody(p: SkPathBuilder, layer: number, theta: number) {
  'worklet';
  const [px, py] = MARK.pivot;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  for (const [x, y, r, l] of BODY) {
    if (l !== layer) continue;
    const dx = x - px;
    const dy = y - py;
    p.addCircle(px + dx * c - dy * s, py + dx * s + dy * c, r);
  }
  if (layer < 2) addArm(p, layer, c, s);
}

/** The arc's beads: those in light up to `lit` (on), or the dim rest. */
function addArc(p: SkPathBuilder, lit: number, on: boolean) {
  'worklet';
  const { cx, cy, r, a0, a1, n, dr } = MARK.arc;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (t <= lit !== on) continue;
    const a = a0 + (a1 - a0) * t;
    p.addCircle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, on ? dr * 1.25 : dr);
  }
}

type Props = {
  w: number;
  theta: SharedValue<number>;
  lit: SharedValue<number>;
  pulse: SharedValue<number>;
  ext: SharedValue<number>;
  out: SharedValue<number>;
};

/** The mark, drawn in the launch image's own pixels and placed exactly where the image sits. */
function Mark({ w, theta, lit, pulse, ext, out }: Props) {
  const k = MARK_WIDTH / MARK.size;
  // The screen's edges, in the image's pixels.
  const left = C - w / 2 / k;
  const right = C + w / 2 / k;

  const body0 = usePathValue((p) => {
    'worklet';
    addBody(p, 0, theta.value);
  });
  const body1 = usePathValue((p) => {
    'worklet';
    addBody(p, 1, theta.value);
  });
  const body2 = usePathValue((p) => {
    'worklet';
    addBody(p, 2, theta.value);
  });
  const arcOn = usePathValue((p) => {
    'worklet';
    addArc(p, lit.value, true);
  });
  const arcOff = usePathValue((p) => {
    'worklet';
    addArc(p, lit.value, false);
  });
  const arcGlow = useDerivedValue(() => Math.min(1, lit.value * 3) * 0.4 + pulse.value * 0.6);

  // The true line: the same dots, more of them as it runs out to the edges.
  const ends = useDerivedValue(() => {
    const { x0, x1 } = MARK.line;
    return [x0 + (left - x0) * ext.value, x1 + (right - x1) * ext.value];
  });
  const line = usePathValue((p) => {
    'worklet';
    const { x0, y, gap, dr } = MARK.line;
    const [l, r] = ends.value;
    for (let i = Math.ceil((l - x0) / gap); x0 + i * gap <= r; i++) p.addCircle(x0 + i * gap, y, dr);
  });
  const lineStart = useDerivedValue(() => vec(ends.value[0], MARK.line.y));
  const lineEnd = useDerivedValue(() => vec(ends.value[1], MARK.line.y));
  // Centred like the launch image; it grows a touch as it leaves.
  const transform = useDerivedValue(() => [
    { translateX: w / 2 },
    { translateY: 0 },
    { scale: k * (1 + out.value * 0.06) },
    { translateX: -C },
    { translateY: 0 },
  ]);

  const [g0, g1] = MARK.glow;
  return (
    <Canvas style={styles.canvas}>
      <Group transform={transform}>
        <Circle cx={g0.x} cy={g0.y} r={g0.r}>
          <RadialGradient c={vec(g0.x, g0.y)} r={g0.r} colors={[`rgba(${GLOW}, ${g0.a})`, `rgba(${GLOW}, 0)`]} />
        </Circle>
        <Circle cx={g1.x} cy={g1.y} r={g1.r}>
          <RadialGradient c={vec(g1.x, g1.y)} r={g1.r} colors={[`rgba(${ACC}, ${g1.a})`, `rgba(${ACC}, 0)`]} />
        </Circle>
        <Path path={arcOff} color={`rgba(${INK}, 0.28)`} />
        <Path path={arcOn} color={`rgb(${ACC})`} opacity={arcGlow}>
          <BlurMask blur={16} style="normal" />
        </Path>
        <Path path={arcOn} color={`rgba(${ACC}, 0.95)`} />
        <Path path={line}>
          <LinearGradient
            start={lineStart}
            end={lineEnd}
            colors={[`rgba(${ACC}, 0.18)`, `rgb(${ACC})`, `rgba(${ACC}, 0.18)`]}
            positions={[0, 0.5, 1]}
          />
        </Path>
        <Path path={body2} color={`rgba(${INK}, ${LAYER_ALPHA[2]})`} />
        <Path path={body1} color={`rgba(${INK}, ${LAYER_ALPHA[1]})`} />
        <Path path={body0} color={`rgba(${INK}, ${LAYER_ALPHA[0]})`} />
      </Group>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  // A square band through the middle, the same box the launch image fills (height = the image's).
  canvas: { position: 'absolute', left: 0, right: 0, height: MARK_WIDTH },
  still: { position: 'absolute' },
  words: { position: 'absolute', bottom: '22%', alignItems: 'center', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: TEXT.acc },
  name: { fontFamily: geist.light, fontSize: 34, letterSpacing: 0.5, color: TEXT.ink },
  tag: { fontFamily: geist.regular, fontSize: 14, letterSpacing: 0.2, color: TEXT.muted },
});
