import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';
import { haptic } from '../haptics';
import { usePalette } from '../palette';
import { font, type } from '../theme';
import { Icon, type IconName } from './Icon';
import { actionColors, isDarkPalette } from './tone';

/**
 * The main action: a dark pill (light pill on dark grounds) with a sparkle. `ghost` is the outlined
 * second choice beside or under it.
 */
export function ActionButton({
  label,
  onPress,
  icon = 'sparkle',
  ghost = false,
  disabled = false,
  busy = false,
  hint,
  wide = false,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName | null;
  ghost?: boolean;
  disabled?: boolean;
  busy?: boolean;
  hint?: string;
  wide?: boolean;
}) {
  const c = usePalette();
  const { bg, fg } = actionColors(c);
  const dark = isDarkPalette(c);
  const ink = ghost ? c.chalk : fg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        wide && { alignSelf: 'stretch' },
        ghost
          ? { borderWidth: 1.5, borderColor: c.line, backgroundColor: 'transparent' }
          : { backgroundColor: bg, shadowColor: dark ? '#000' : c.chalk, shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
        (disabled || busy) && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.97 }] },
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon && !ghost ? <Icon name={icon} size={18} color={ink} /> : null}
      <Text style={[styles.text, { color: ink }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Height of the Android floating tab bar (src/app/(tabs)/_layout.android.tsx). */
const ANDROID_BAR = 64;

/**
 * Floats its child centred over the bottom of a tab, just above the tab bar. On iOS the native
 * tab bar is already inside the bottom safe area; on Android the glass bar floats over it.
 */
export function FloatingAction({ children, gap = 14 }: { children: ReactNode; gap?: number }) {
  const { bottom } = useSafeAreaInsets();
  const above = Platform.OS === 'ios' ? bottom + gap : Math.max(bottom, 12) + 4 + ANDROID_BAR + gap;
  return (
    <View pointerEvents="box-none" style={[styles.float, { bottom: above }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 999, paddingVertical: 17, paddingHorizontal: 28, minHeight: 56 },
  text: { fontFamily: font.bodySemi, fontSize: type.body },
  float: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
