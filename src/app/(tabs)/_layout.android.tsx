import { BlurTargetView, BlurView } from 'expo-blur';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { forwardRef, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIcon, type TabIconName } from '@/ui/TabIcons';
import { setTabBarMinimized, useTabBarMinimized } from '@/ui/tabBarState';
import { color, font, still, type Palette } from '@/ui/theme';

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

export default function TabLayout() {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <Tabs>
      <BlurTargetView ref={target} style={{ flex: 1 }}>
        <TabSlot />
      </BlurTargetView>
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
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={60}
          tint={dark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
        {/* The theme's own tint over the frost, so the bar belongs to the page under it. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.surface, dark ? 0.62 : 0.55) }]} pointerEvents="none" />
        <Animated.View style={[styles.row, { width: full || '100%' }, row]} pointerEvents={minimized ? 'none' : 'auto'}>
          {children}
        </Animated.View>
        {/* Shrunk: the open tab alone, in the circle. A tap brings the whole bar back. */}
        <Animated.View style={[styles.dot, dot]} pointerEvents={minimized ? 'auto' : 'none'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${current.label}. Show all tabs`}
            onPress={() => setTabBarMinimized(false)}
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
  const dark = isDark(c.ground);
  const tint = isFocused ? c.vialText : c.chalk;
  return (
    <Pressable
      ref={ref}
      {...press}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      android_ripple={{ color: alpha(c.chalk, 0.12), borderless: true, radius: 36 }}
      style={styles.tab}
    >
      {isFocused && <View style={[styles.pill, { backgroundColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.75)' }]} />}
      <TabIcon name={icon} selected={!!isFocused} color={tint} />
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
  row: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 },
  tab: { flex: 1, height: HEIGHT - 12, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 4, right: 4, borderRadius: (HEIGHT - 12) / 2 },
  label: { fontFamily: font.bodySemi, fontSize: 11 },
  dot: { position: 'absolute', top: 0, left: 0, bottom: 0, width: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  dotPress: { width: HEIGHT, height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
});
