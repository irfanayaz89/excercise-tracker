import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { haptic } from '../haptics';
import { usePalette } from '../palette';
import { space } from '../theme';
import { cardSurface } from './tone';

export const KIT_RADIUS = 28;

/**
 * The app's card: soft, big corners, floating a little over the ground. With `onPress` the whole
 * card is one button (give it `accessibilityLabel`). `raised` lifts it higher: the card that matters
 * most in its row.
 */
export function Card({
  children,
  style,
  raised = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  raised?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const c = usePalette();
  const surface = cardSurface(c, raised);
  if (!onPress) return <View style={[styles.card, surface, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.card, surface, style, pressed && { transform: [{ scale: 0.985 }], opacity: 0.92 }]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: KIT_RADIUS, padding: space.lg + 4, gap: space.md },
});
