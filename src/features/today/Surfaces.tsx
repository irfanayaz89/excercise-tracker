import { BlurMask, Canvas, Circle, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '@/ui/palette';
import { Stagger } from '@/ui/Stagger';
import { space } from '@/ui/theme';

export const CARD_RADIUS = 26;

/** The soft glow behind the greeting: three blurred blobs in the accent, teal and dusk violet. */
export function Glow({ height = 820 }: { height?: number }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  // Blobs sit in the top ~500 pt; the canvas runs well past them so the blur fades out instead of being cut.
  return (
    <Canvas style={[styles.glow, { height, width }]} pointerEvents="none">
      <Circle cx={width * 0.78} cy={250} r={width * 0.34} color={c.glow[0]}>
        <BlurMask blur={70} style="normal" />
      </Circle>
      <Circle cx={width * 1.0} cy={90} r={width * 0.3} color={c.glow[1]}>
        <BlurMask blur={80} style="normal" />
      </Circle>
      <Circle cx={width * 0.45} cy={420} r={width * 0.3} color={c.glow[2]}>
        <BlurMask blur={90} style="normal" />
      </Circle>
    </Canvas>
  );
}

/** '#RRGGBB' at an opacity, for gradients that fade the ground out. */
const fade = (hex: string, a: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/**
 * A soft fade under the status bar, so content scrolled up never runs into the clock. Goes last in
 * a screen (on top), outside the ScrollView.
 */
export function TopScrim() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const h = insets.top + 6;
  return (
    <Canvas style={[styles.scrim, { width, height: h }]} pointerEvents="none">
      <RoundedRect x={0} y={0} width={width} height={h} r={0}>
        <LinearGradient
          start={vec(0, 0)}
          end={vec(0, h)}
          positions={[0, 0.8, 1]}
          colors={[fade(c.ground, 1), fade(c.ground, 0.97), fade(c.ground, 0)]}
        />
      </RoundedRect>
    </Canvas>
  );
}

/**
 * A full screen that scrolls: the glow behind, and the page's pieces appearing top to bottom.
 * Keep the page's own `gap` in contentContainerStyle; each piece is one child.
 */
export function GlowScroll({ children, ...rest }: ScrollViewProps & { children: ReactNode }) {
  const c = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Glow />
      <ScrollView style={{ flex: 1 }} {...rest}>
        <Stagger>{children}</Stagger>
      </ScrollView>
      <TopScrim />
    </View>
  );
}

/** A frosted tile over the glow: translucent, a bright hairline edge, big corners. */
export function Glass({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  return <View style={[styles.glass, { backgroundColor: c.glass, borderColor: c.glassLine }, style]}>{children}</View>;
}

/** A gradient card (teal to dusk violet) for the charts. Text on it uses `onFeature`. */
export function FeatureCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  return (
    <View onLayout={onLayout} style={[styles.feature, style]}>
      {size.w > 0 && (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <RoundedRect x={0} y={0} width={size.w} height={size.h} r={CARD_RADIUS}>
            <LinearGradient start={vec(0, 0)} end={vec(size.w, size.h)} colors={c.feature} />
          </RoundedRect>
        </Canvas>
      )}
      {children}
    </View>
  );
}

/** The round button top-right of each tab: four dots, opens Settings. */
export function MenuButton({ onPress }: { onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Settings"
      onPress={onPress}
      style={[styles.round, { backgroundColor: c.chalk }]}
    >
      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dot, { backgroundColor: c.ground }]} />
        ))}
      </View>
    </Pressable>
  );
}

/** Text on a gradient card: the screen's palette with white text, so shared pieces render on it. */
export function onFeaturePalette<P extends { onFeature: string; onFeatureMuted: string; vial: string }>(c: P): P {
  return {
    ...c,
    chalk: c.onFeature,
    chalk2: c.onFeature,
    muted: c.onFeatureMuted,
    faint: c.onFeatureMuted,
    line: 'rgba(255,255,255,0.35)',
    lineSoft: 'rgba(255,255,255,0.25)',
    vialText: c.vial,
    // Fills on the card are see-through white whatever the theme, so white text on them reads.
    raised: 'rgba(255,255,255,0.18)',
    surface: 'rgba(255,255,255,0.12)',
    glass: 'rgba(255,255,255,0.14)',
    glassLine: 'rgba(255,255,255,0.28)',
  };
}

const styles = StyleSheet.create({
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  dots: { width: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  glow: { position: 'absolute', top: -120, left: 0 },
  scrim: { position: 'absolute', top: 0, left: 0 },
  glass: { borderRadius: CARD_RADIUS, borderWidth: 1, padding: space.lg },
  feature: { borderRadius: CARD_RADIUS, padding: space.xl, gap: space.md, overflow: 'hidden' },
});
