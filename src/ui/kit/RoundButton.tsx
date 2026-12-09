import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { haptic } from '../haptics';
import { usePalette } from '../palette';
import { Icon, type IconName } from './Icon';
import { isDarkPalette } from './tone';

/**
 * A round button for the header and small actions: an icon (or any child) in a soft circle.
 * `label` is what a screen reader says.
 */
export function RoundButton({
  icon,
  label,
  onPress,
  size = 52,
  children,
  filled = false,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  children?: ReactNode;
  /** A dark circle (light ground) / light circle (dark ground), like the old settings button. */
  filled?: boolean;
}) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  const bg = filled ? c.chalk : dark ? c.raised : '#FFFFFF';
  const fg = filled ? c.ground : c.chalk;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.round,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderColor: dark && !filled ? c.line : 'transparent',
          borderWidth: dark && !filled ? 1 : 0,
          shadowOpacity: dark ? 0 : 0.08,
          shadowColor: c.chalk,
        },
        pressed && { transform: [{ scale: 0.94 }] },
      ]}
    >
      {children ?? (icon ? <Icon name={icon} color={fg} /> : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: { alignItems: 'center', justifyContent: 'center', shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
});
