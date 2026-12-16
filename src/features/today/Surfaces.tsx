import { BlurMask, Canvas, Circle, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import { useState, type ReactNode } from 'react';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '@/ui/palette';
import { Stagger } from '@/ui/Stagger';
import { useTopPad } from '@/ui/StepChrome';
import { space, themeName } from '@/ui/theme';
import { haptic } from '@/ui/haptics';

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

/** How far the fixed header's backdrop fades out below its last row, so content slides under it softly. */
const HEADER_FADE = 24;
/** The system's glass (iOS 26 and later), checked once. */
const GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

/**
 * A screen's top row (title, Back, menu) pinned while the page scrolls under it. The backdrop is
 * see-through: the ground behind the status bar and the row, fading to nothing just below, so
 * content passes under the title instead of carrying it away. Reports its height so the page can
 * start below it (see useHeaderSpace).
 */
export function FixedHeader({
  children,
  onHeight,
  raised = true,
}: {
  children: ReactNode;
  onHeight: (h: number) => void;
  /** Something has scrolled under the header: show its backdrop. At the very top it stays clear. */
  raised?: boolean;
}) {
  const c = usePalette();
  const top = useTopPad();
  const { left, right } = useSafeAreaInsets();
  const [h, setH] = useState(0);
  const layout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.height);
    setH(next);
    onHeight(next);
  };
  return (
    <>
      {h > 0 && <HeaderBackdrop height={h} ground={c.ground} raised={raised} />}
      {/* Full width and clear of side cutouts in landscape; the row itself is centred like the page. */}
      <View style={[styles.fixed, { paddingTop: top, paddingLeft: left, paddingRight: right }]} onLayout={layout} pointerEvents="box-none">
        <View style={styles.fixedRow} pointerEvents="box-none">
          {children}
        </View>
      </View>
    </>
  );
}

/** Is this colour dark? For telling the system glass which way to lean. */
const isDark = (hex: string) => {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5) < 128;
};

/**
 * What sits behind the pinned header. On iOS 26 and later it's the system's own glass, like the
 * tab bar: content scrolling under it is frosted, not ghosted through a grey wash. Elsewhere it's
 * the page's own ground, solid behind the row, with a short soft fade below so nothing is cut off
 * with a hard line.
 */
function HeaderBackdrop({ height, ground, raised }: { height: number; ground: string; raised: boolean }) {
  const { width } = useWindowDimensions();
  const fadeIn = useAnimatedStyle(() => ({ opacity: withTiming(raised ? 1 : 0, { duration: 180 }) }), [raised]);
  if (GLASS)
    return (
      <GlassView
        pointerEvents="none"
        glassEffectStyle={{ style: raised ? 'regular' : 'none', animate: true, animationDuration: 0.2 }}
        colorScheme={isDark(ground) ? 'dark' : 'light'}
        tintColor={fade(ground, 0.35)}
        style={[styles.scrim, styles.glassBar, { width, height }]}
      />
    );
  const full = height + HEADER_FADE;
  return (
    <Animated.View style={[styles.scrim, fadeIn]} pointerEvents="none">
      <Canvas style={{ width, height: full }} pointerEvents="none">
        <RoundedRect x={0} y={0} width={width} height={full} r={0}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, full)}
            positions={[0, height / full, 1]}
            colors={[fade(ground, 1), fade(ground, 1), fade(ground, 0)]}
          />
        </RoundedRect>
      </Canvas>
    </Animated.View>
  );
}

/**
 * Whether the page has scrolled under its header, for FixedHeader's `raised`. Re-renders only
 * when it crosses the top, not on every scroll event.
 */
export function useRaised(): [boolean, (e: NativeSyntheticEvent<NativeScrollEvent>) => void] {
  const [raised, setRaised] = useState(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const r = e.nativeEvent.contentOffset.y > 2;
    if (r !== raised) setRaised(r);
  };
  return [raised, onScroll];
}

/**
 * Room for a FixedHeader: its measured height, and a setter to pass it. Before the first layout it
 * guesses one row, so the page doesn't start under the title and jump.
 */
export function useHeaderSpace(): [number, (h: number) => void] {
  const top = useTopPad();
  const [h, setH] = useState(top + 56);
  return [h, setH];
}

/**
 * A full screen that scrolls: the glow behind, and the page's pieces appearing top to bottom.
 * Keep the page's own `gap` in contentContainerStyle; each piece is one child. With `header`, that
 * row stays pinned at the top (FixedHeader) and the page starts just below it.
 */
export function GlowScroll({ children, header, ...rest }: ScrollViewProps & { children: ReactNode; header?: ReactNode }) {
  const c = usePalette();
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Glow />
      <ScrollView
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        {...rest}
        onScroll={(e) => {
          onRaise(e);
          rest.onScroll?.(e);
        }}
        {...(header
          ? {
              contentInsetAdjustmentBehavior: 'never' as const,
              scrollIndicatorInsets: { top: room },
              contentContainerStyle: [rest.contentContainerStyle, { paddingTop: room + space.lg }],
            }
          : null)}
      >
        <Stagger>{children}</Stagger>
      </ScrollView>
      {header ? (
        <FixedHeader onHeight={setRoom} raised={raised}>
          {header}
        </FixedHeader>
      ) : (
        <TopScrim />
      )}
    </View>
  );
}

const LIVING = themeName === 'living';

/** A frosted tile over the glow: translucent, a bright hairline edge, big corners. */
export function Glass({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  // Living light: a pane of dark glass the moving light shows through.
  const look = LIVING ? styles.livingGlass : { backgroundColor: c.glass, borderColor: c.glassLine };
  return <View style={[styles.glass, look, style]}>{children}</View>;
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

/** The round button top-right of each tab: four dots, opens Settings (dark glass in Living light). */
export function MenuButton({ onPress }: { onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Settings"
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={[styles.round, LIVING ? styles.roundGlass : { backgroundColor: c.chalk }]}
    >
      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dot, { backgroundColor: LIVING ? c.chalk2 : c.ground }]} />
        ))}
      </View>
    </Pressable>
  );
}

/** Text on a gradient card: the screen's palette with white text, so shared pieces render on it. */
export function onFeaturePalette<P extends { onFeature: string; onFeatureMuted: string; vial: string; feature: [string, string] }>(c: P): P {
  return {
    ...c,
    // The accent on the card is the card's white, with the card's own deep colour as the ink on it:
    // a blue button (Graphite) on a blue card would vanish.
    vial: c.onFeature,
    vialGradient: [c.onFeature, c.onFeature] as [string, string],
    vialInk: c.feature[0],
    chalk: c.onFeature,
    chalk2: c.onFeature,
    muted: c.onFeatureMuted,
    faint: c.onFeatureMuted,
    line: 'rgba(255,255,255,0.35)',
    lineSoft: 'rgba(255,255,255,0.25)',
    // Accent text and links on the card are the card's own white: a blue accent (Graphite) on a
    // blue card would vanish. Links stay underlined, so they still read as links.
    vialText: c.onFeature,
    // Fills on the card are see-through white whatever the theme, so white text on them reads.
    raised: 'rgba(255,255,255,0.18)',
    surface: 'rgba(255,255,255,0.12)',
    glass: 'rgba(255,255,255,0.14)',
    glassLine: 'rgba(255,255,255,0.28)',
  };
}

const styles = StyleSheet.create({
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  livingGlass: { backgroundColor: 'rgba(10,16,24,0.42)', borderColor: 'rgba(207,230,242,0.16)', borderRadius: 28 },
  roundGlass: { borderWidth: 1, borderColor: 'rgba(207,230,242,0.16)', backgroundColor: 'rgba(10,16,24,0.5)' },
  dots: { width: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  glow: { position: 'absolute', top: -120, left: 0 },
  scrim: { position: 'absolute', top: 0, left: 0 },
  fixed: { position: 'absolute', top: 0, left: 0, right: 0 },
  // Square top (it runs under the status bar), rounded bottom like the tab bar's.
  glassBar: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  fixedRow: { paddingHorizontal: space.xl, paddingBottom: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  glass: { borderRadius: CARD_RADIUS, borderWidth: 1, padding: space.lg },
  feature: { borderRadius: CARD_RADIUS, padding: space.xl, gap: space.md, overflow: 'hidden' },
});
