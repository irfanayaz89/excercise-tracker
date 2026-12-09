import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { haptic } from './haptics';
import { usePalette } from './palette';
import { Body, Strong } from './primitives';
import { fadeIn } from './Stagger';
import { space, type } from './theme';

/**
 * A choice on its own row: a title, a line under it, and a mark on the right that fills when it's
 * picked (round for one-of-several, square for any-of). Used wherever a step asks you to choose,
 * so every choice looks and answers the same.
 */
export function OptionRow({
  title,
  detail,
  selected,
  onPress,
  multi,
}: {
  title: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  /** Any number can be picked (a checkbox), not just one (a radio). */
  multi?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      onPress={() => {
        if (multi || !selected) haptic.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: c.glass, borderColor: selected ? c.vialText : c.glassLine },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Strong size={type.callout}>{title}</Strong>
        {detail && (
          <Body tone="muted" size={type.note}>
            {detail}
          </Body>
        )}
      </View>
      <View style={[styles.mark, { borderColor: selected ? c.vialText : c.line }, multi && styles.markSquare]}>
        {selected && (
          <Animated.View entering={fadeIn()} style={[styles.markDot, { backgroundColor: c.vialText }, multi && styles.markDotSquare]} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, borderWidth: 1.5 },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  markSquare: { borderRadius: 7 },
  markDot: { width: 12, height: 12, borderRadius: 6 },
  markDotSquare: { borderRadius: 3 },
});
