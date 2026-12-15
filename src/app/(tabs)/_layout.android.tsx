import { BlurTargetView, BlurView } from 'expo-blur';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { forwardRef, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/ui/haptics';
import { TabIcon, type TabIconName } from '@/ui/TabIcons';
import { setTabBarMinimized, useTabBarMinimized } from '@/ui/tabBarState';
import { color, font, still, themeName, type Palette } from '@/ui/theme';

const LIVING = themeName === 'living';

/**
 * Android's tab bar, drawn to match iPhone's Liquid Glass one (src/app/(tabs)/_layout.tsx): a
 * floating capsule over the page, frosting what scrolls under it, the chosen tab on a lighter pill
 * in the accent colour, and shrunk to one circle while you scroll down. The icons are drawn in the
 * same shapes as iPhone's (src/ui/TabIcons.tsx). Android's own tab bar is flat and full width, so
 * this one is ours.
 */
const TABS: { name: string; href: '/' | '/train' | '/stats' | '/screen-time'; label: string; icon: TabIconName }[] = [
  { name: 'index', href: '/', label: 'Today', icon: 'today' },
  { name: 'train', href: '/train', label: 'Train', icon: 'train' },
  { name: 'stats', href: '/stats', label: 'Stats', icon: 'stats' },
  { name: 'screen-time', href: '/screen-time', label: 'Focus', icon: 'focus' },
];

const HEIGHT = 64;
const SIDE = 16;
/** The row's side padding, and how far the pill sits inside its tab. */
const ROW_PAD = 6;
const PILL_INSET = 4;

export default function TabLayout() {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <Tabs>
      {/* Living light draws no blur under the bar, so its moving screens aren't captured for one. */}
      {LIVING ? (
        <View style={{ flex: 1 }}>
          <TabSlot />
        </View>
      ) : (
        <BlurTargetView ref={target} style={{ flex: 1 }}>
          <TabSlot />
        </BlurTargetView>
      )}
      <TabList asChild>
        <GlassBar target={target}>
          {TABS.map((t) => (
            <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
              <TabButton label={t.label} icon={t.icon} />
            </TabTrigger>
          ))}
        </GlassBar>
      </TabList>
    </Tabs>
  );
}

/** Which tab is open, shared from the buttons to the bar (Focus is always on the night ground). */
let focusedName = 'index';
const focusListeners = new Set<(n: string) => void>();
function setFocusedName(n: string) {
  if (n === focusedName) return;
  focusedName = n;
  focusListeners.forEach((l) => l(n));
}
function useFocusedName() {
  const [n, setN] = useState(focusedName);
  useEffect(() => {
    focusListeners.add(setN);
    return () => {
      focusListeners.delete(setN);
    };
  }, []);
  return n;
}

const paletteFor = (name: string): Palette => (name === 'screen-time' ? still : color);
const isDark = (hex: string) => {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5) < 128;
};
const alpha = (hex: string, a: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;

function GlassBar({
  target,
  children,
  style,
  ...rest
}: {
  target: RefObject<ComponentRef<typeof View> | null>;
  children?: ReactNode;
  style?: object;
}) {
  const insets = useSafeAreaInsets();
  const minimized = useTabBarMinimized();
  const name = useFocusedName();
  const c = paletteFor(name);
  const dark = isDark(c.ground);
  const [full, setFull] = useState(0);
  const shrink = useSharedValue(0);

  // A new tab starts with the bar open, like iPhone.
  useEffect(() => setTabBarMinimized(false), [name]);
  useEffect(() => {
    shrink.value = withTiming(minimized ? 1 : 0, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [minimized, shrink]);

  const bar = useAnimatedStyle(() => ({ width: full > 0 ? interpolate(shrink.value, [0, 1], [full, HEIGHT]) : '100%' }));
  const row = useAnimatedStyle(() => ({ opacity: 1 - shrink.value }));
  const dot = useAnimatedStyle(() => ({ opacity: shrink.value }));
  const current = TABS.find((t) => t.name === name) ?? TABS[0];

  // The chosen tab's pill, like iPhone's: one pill that slides to the new tab on a spring,
  // stretching wide while it travels and settling back into shape when it lands.
  const index = Math.max(0, TABS.findIndex((t) => t.name === name));
  const tabW = full > 0 ? (full - ROW_PAD * 2) / TABS.length : 0;
  const x = useSharedValue(0);
  const stretch = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (tabW === 0) return;
    const to = ROW_PAD + index * tabW;
    if (!placed.current) {
      // First layout: the pill is simply there.
      placed.current = true;
      x.value = to;
      return;
    }
    x.value = withSpring(to, { damping: 17, stiffness: 190, mass: 0.9 });
    stretch.value = withSequence(withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }), withSpring(0, { damping: 11, stiffness: 170 }));
  }, [index, tabW, x, stretch]);
  const pill = useAnimatedStyle(() => ({
    width: Math.max(0, tabW - PILL_INSET * 2),
    transform: [{ translateX: x.value + PILL_INSET }, { scaleX: 1 + 0.24 * stretch.value }, { scaleY: 1 - 0.08 * stretch.value }],
  }));

  return (
    <View
      {...rest}
      pointerEvents="box-none"
      style={[styles.dock, { left: SIDE + insets.left, right: SIDE + insets.right, bottom: Math.max(insets.bottom, 12) + 4 }, style]}
      onLayout={(e) => setFull(e.nativeEvent.layout.width)}
    >
      <Animated.View
        style={[
          styles.bar,
          bar,
          {
            borderColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.9)',
            shadowColor: dark ? '#000' : alpha(c.chalk, 1),
          },
        ]}
      >
        {/* Living light's pages move all the time, so frosting them would blur every frame; there the
            bar is the dark glass alone, which looks the same over the night ground. */}
        {!LIVING && (
          <BlurView
            blurTarget={target}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={60}
            tint={dark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        )}
        {/* The theme's own tint over the frost, so the bar belongs to the page under it. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: LIVING ? 'rgba(12,18,26,0.9)' : alpha(c.surface, dark ? 0.62 : 0.55) }]} pointerEvents="none" />
        <Animated.View style={[styles.row, { width: full || '100%' }, row]} pointerEvents={minimized ? 'none' : 'auto'}>
          {tabW > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[styles.pill, pill, { backgroundColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.75)' }]}
            />
          )}
          {children}
        </Animated.View>
        {/* Shrunk: the open tab alone, in the circle. A tap brings the whole bar back. */}
        <Animated.View style={[styles.dot, dot]} pointerEvents={minimized ? 'auto' : 'none'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${current.label}. Show all tabs`}
            onPress={() => {
              haptic.tap();
              setTabBarMinimized(false);
            }}
            style={styles.dotPress}
          >
            <TabIcon name={current.icon} selected color={c.vialText} size={26} />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

type ButtonProps = TabTriggerSlotProps & { label: string; icon: TabIconName };

const TabButton = forwardRef<ComponentRef<typeof View>, ButtonProps>(function TabButton({ label, icon, isFocused, ...press }, ref) {
  const name = TABS.find((t) => t.label === label)?.name ?? 'index';
  useEffect(() => {
    if (isFocused) setFocusedName(name);
  }, [isFocused, name]);
  const open = useFocusedName();
  const c = paletteFor(open);
  const tint = isFocused ? c.vialText : c.chalk;
  // The newly chosen tab's icon pops a little as the pill arrives, like iPhone.
  const pop = useSharedValue(1);
  const wasFocused = useRef(isFocused);
  useEffect(() => {
    if (isFocused && !wasFocused.current) {
      pop.value = withSequence(withTiming(1.18, { duration: 120, easing: Easing.out(Easing.quad) }), withSpring(1, { damping: 9, stiffness: 220 }));
    }
    wasFocused.current = isFocused;
  }, [isFocused, pop]);
  const iconPop = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Pressable
      ref={ref}
      {...press}
      onPress={(e) => {
        // A tick when the tab changes; tapping the open tab again stays quiet.
        if (!isFocused) haptic.select();
        press.onPress?.(e);
      }}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      android_ripple={{ color: alpha(c.chalk, 0.12), borderless: true, radius: 36 }}
      style={styles.tab}
    >
      <Animated.View style={iconPop}>
        <TabIcon name={icon} selected={!!isFocused} color={tint} />
      </Animated.View>
      <Text style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  dock: { position: 'absolute', height: HEIGHT },
  bar: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
    elevation: 10,
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  row: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: ROW_PAD },
  tab: { flex: 1, height: HEIGHT - 12, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pill: { position: 'absolute', top: 6, left: 0, height: HEIGHT - 12, borderRadius: (HEIGHT - 12) / 2 },
  label: { fontFamily: font.bodySemi, fontSize: 11 },
  dot: { position: 'absolute', top: 0, left: 0, bottom: 0, width: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  dotPress: { width: HEIGHT, height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
});
