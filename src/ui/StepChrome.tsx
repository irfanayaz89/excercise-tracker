import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptic } from './haptics';
import { usePalette } from './palette';
import { Strong } from './primitives';
import { space, type } from './theme';

/** Gap between the status bar and a screen's top row (Back pill, title): where iOS puts its own back button. */
export const TOP_GAP = space.xs;

/**
 * Padding above a screen's top row. Under the status bar it's the bar plus TOP_GAP; in a sheet,
 * which already starts below the bar (top inset 0, see SheetInsets), a little room from its edge.
 */
export function useTopPad() {
  const { top } = useSafeAreaInsets();
  return top > 0 ? top + TOP_GAP : space.md;
}

/**
 * Space under the last button on a screen (a fixed footer, or the end of a page that scrolls), the
 * same everywhere on iPhone and Android: the safe area and nothing more, so the buttons end right
 * above the home indicator or the Android gesture or button bar. A phone with neither (older
 * iPhones, Android without edge-to-edge) gets a plain margin instead.
 */
export function useBottomPad(): number {
  const { bottom } = useSafeAreaInsets();
  return bottom > 0 ? bottom : space.lg;
}

/** Space to leave under a tab's last button so the floating tab bar never covers it. */
export const TAB_BAR_ROOM = 140;

/** How far through a set of steps: a pill that fills smoothly as you go. */
export function ProgressBar({ value }: { value: number }) {
  const c = usePalette();
  const fill = useSharedValue(value);
  useEffect(() => {
    fill.value = withTiming(value, { duration: 450, easing: Easing.out(Easing.cubic) });
  }, [value, fill]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, fill.value)) * 100}%` }));
  return (
    <View style={[styles.track, { backgroundColor: c.line }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.fill, { backgroundColor: c.vial }, style]} />
    </View>
  );
}

/** The small glass pill at the top of a step: "‹ Back" or "Close". */
export function BackPill({ label = '‹ Back', onPress }: { label?: string; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={12}
      style={({ pressed }) => [
        styles.back,
        { backgroundColor: c.glass, borderColor: c.glassLine },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <Strong size={type.detail}>{label}</Strong>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: space.xs },
  fill: { height: 6, borderRadius: 3 },
  back: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: space.lg,
    minHeight: 40,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});
