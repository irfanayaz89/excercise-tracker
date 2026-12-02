import { Canvas, Circle, DashPathEffect, Group, Line, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { usePalette } from '@/ui/palette';
import { font, space, type } from '@/ui/theme';
import type { WeekPoint } from './todayStats';

/**
 * A 0→1 progress that runs when `play` turns on and again whenever `key` changes (new data), so a
 * chart draws itself in. Reduced motion: straight to 1.
 */
function useDrawIn(play: boolean, key: string, duration: number): SharedValue<number> {
  const reduce = useReducedMotion();
  const t = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) {
      t.value = 1;
      return;
    }
    if (!play) return;
    t.value = 0;
    t.value = withDelay(120, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
  }, [play, key, reduce, duration, t]);
  return t;
}

/**
 * The week as a soft area chart: a white line over a fading fill, a marker on the best day with
 * its value, and the day letters underneath. Drawn on the gradient card. When it plays, the line
 * draws itself left to right, the fill rises under it, and the best day's marker and value land last.
 */
export function AreaChart({ points, format, play = true }: { points: WeekPoint[]; format: (v: number) => string; play?: boolean }) {
  const c = usePalette();
  const draw = useDrawIn(play, points.map((p) => `${p.label}${p.value}`).join(','), 1100);
  const lineEnd = useDerivedValue(() => draw.value);
  const fillOpacity = useDerivedValue(() => Math.min(1, draw.value * 1.4));
  const rise = useDerivedValue(() => [{ scaleY: 0.25 + 0.75 * draw.value }]);
  const markOpacity = useDerivedValue(() => Math.max(0, (draw.value - 0.75) / 0.25));
  const markR = useDerivedValue(() => 6 * Math.max(0, (draw.value - 0.75) / 0.25));
  const pillStyle = useAnimatedStyle(() => {
    const k = Math.max(0, (draw.value - 0.8) / 0.2);
    return { opacity: k, transform: [{ translateY: (1 - k) * 6 }] };
  });
  const [w, setW] = useState(0);
  const H = 150;
  const PAD = 18;
  const max = Math.max(1, ...points.map((p) => p.value));
  const peak = points.reduce((best, p, i) => (p.value > points[best].value ? i : best), 0);
  const xy = (i: number, v: number) => ({
    x: PAD + (i * (w - PAD * 2)) / Math.max(1, points.length - 1),
    y: 22 + (1 - v / max) * (H - 34),
  });

  const { line, area } = useMemo(() => {
    const l = Skia.PathBuilder.Make();
    const a = Skia.PathBuilder.Make();
    if (w === 0) return { line: l.build(), area: a.build() };
    points.forEach((p, i) => {
      const { x, y } = xy(i, p.value);
      if (i === 0) {
        l.moveTo(x, y);
        a.moveTo(x, H);
        a.lineTo(x, y);
      } else {
        // A gentle curve between days, not straight spikes.
        const prev = xy(i - 1, points[i - 1].value);
        const mx = (prev.x + x) / 2;
        l.cubicTo(mx, prev.y, mx, y, x, y);
        a.cubicTo(mx, prev.y, mx, y, x, y);
      }
    });
    a.lineTo(xy(points.length - 1, 0).x, H);
    a.close();
    return { line: l.build(), area: a.build() };
    // xy depends on w and max, which the points and width cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, w]);

  const p = w > 0 ? xy(peak, points[peak].value) : { x: 0, y: 0 };
  const label = `${format(points[peak].value)}`;
  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Last 7 days: ${points.map((pt) => format(pt.value)).join(', ')}. Highest ${label}.`}
    >
      <View style={{ height: H }}>
        {w > 0 && (
          <Canvas style={{ width: w, height: H }}>
            <Group transform={rise} origin={vec(0, H)} opacity={fillOpacity}>
              <Path path={area}>
                <LinearGradient start={vec(0, 0)} end={vec(0, H)} colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.02)']} />
              </Path>
            </Group>
            <Path path={line} style="stroke" strokeWidth={2.5} strokeCap="round" color={c.onFeature} start={0} end={lineEnd} />
            {points[peak].value > 0 && (
              <Group opacity={markOpacity}>
                <Line p1={vec(p.x, p.y)} p2={vec(p.x, H)} color="rgba(255,255,255,0.55)" strokeWidth={1.5}>
                  <DashPathEffect intervals={[4, 4]} />
                </Line>
                <Circle cx={p.x} cy={p.y} r={markR} color={c.onFeature} />
                <Circle cx={p.x} cy={p.y} r={3} color={c.vial} />
              </Group>
            )}
          </Canvas>
        )}
        {w > 0 && points[peak].value > 0 && (
          <Animated.View style={[styles.pill, { left: Math.min(w - 70, Math.max(0, p.x - 35)), top: Math.max(0, p.y - 30) }, pillStyle]}>
            <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>
              {label}
            </Text>
          </Animated.View>
        )}
      </View>
      <View style={styles.axis}>
        {points.map((pt, i) => (
          <Text key={i} style={[styles.axisText, { color: pt.today ? c.onFeature : c.onFeatureMuted }]} maxFontSizeMultiplier={1.3}>
            {pt.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/**
 * Sets by exercise as rings: one arc per exercise, sweep by share, each on its own ring, over
 * faint guide circles. Colours come in order: accent, white, dusk, then fainter. When it plays,
 * the guide rings fade in and each arc sweeps round from the top, outer ring first.
 */
export function RingChart({ parts, size = 190, play = true }: { parts: { part: number }[]; size?: number; play?: boolean }) {
  const c = usePalette();
  const colors = ringColors(c);
  const cx = size / 2;
  const rings = [0.92, 0.76, 0.6, 0.44, 0.28];
  const sweep = useDrawIn(play, parts.map((p) => p.part.toFixed(3)).join(','), 1300);
  const guide = useDerivedValue(() => Math.min(1, sweep.value * 3));
  // Each arc starts where the one before ended.
  const shown = parts.slice(0, 5);
  const starts = shown.map((_, i) => -90 + shown.slice(0, i).reduce((s, q) => s + Math.max(4, q.part * 360), 0));
  const arcs = shown.map((p, i) => {
    const r = (size / 2) * rings[i];
    const deg = Math.max(4, p.part * 360);
    const path = Skia.PathBuilder.Make()
      .addArc({ x: cx - r, y: cx - r, width: r * 2, height: r * 2 }, starts[i], deg - 3)
      .build();
    return { path, color: colors[i] };
  });
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group opacity={guide}>
        {rings.map((k, i) => (
          <Circle key={i} cx={cx} cy={cx} r={(size / 2) * k} style="stroke" strokeWidth={1} color="rgba(255,255,255,0.22)" />
        ))}
      </Group>
      {arcs.map((a, i) => (
        <Arc key={i} path={a.path} color={a.color} order={i} sweep={sweep} />
      ))}
    </Canvas>
  );
}

/** One ring's arc, sweeping in a little after the one outside it. */
function Arc({
  path,
  color,
  order,
  sweep,
}: {
  path: ReturnType<typeof Skia.Path.Make>;
  color: string;
  order: number;
  sweep: SharedValue<number>;
}) {
  const end = useDerivedValue(() => Math.min(1, Math.max(0, (sweep.value - order * 0.1) / 0.6)));
  return <Path path={path} style="stroke" strokeWidth={11} strokeCap="round" color={color} start={0} end={end} />;
}

/** A light lilac that stands out on the gradient card in both themes. */
const RING_LILAC = '#C4C0FF';

/** The accent mixed toward white, so it stands out on a gradient card made of the same hue (Graphite). */
export const onCard = (hex: string, t = 0.45) => {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  const m = (v: number) => Math.round(v + (255 - v) * t);
  return `rgb(${m(n(1))}, ${m(n(3))}, ${m(n(5))})`;
};

/** Is this colour violet (hue 240–300)? Then a lilac ring would look like the accent's. */
const isViolet = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 0.08) return false;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60 >= 240 && h * 60 <= 300;
};

/** A warm amber for the third ring when the accent is already violet (Lavender). */
const RING_AMBER = '#FFD28A';

export const ringColors = (c: { vial: string; onFeature: string; dusk: string }) => [
  onCard(c.vial),
  c.onFeature,
  isViolet(c.vial) ? RING_AMBER : RING_LILAC,
  'rgba(255,255,255,0.55)',
  'rgba(255,255,255,0.35)',
];

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    width: 70,
    alignItems: 'center',
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  pillText: { fontFamily: font.bodySemi, fontSize: type.small, color: '#14202A' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.sm, marginTop: space.sm },
  axisText: { fontFamily: font.bodySemi, fontSize: type.caption, width: 20, textAlign: 'center' },
});
