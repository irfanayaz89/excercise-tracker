import { View, StyleSheet } from 'react-native';
import type { AppCategory } from '@/screentime/types';
import { Body, Chip } from '@/ui/primitives';
import { space, type } from '@/ui/theme';

/**
 * In a limit or lock time editor: use one of your categories instead of picking apps again. The
 * rule then follows the category: edit it once, and every rule that uses it changes with it.
 */
export function CategoryChoice({
  categories,
  value,
  onChange,
}: {
  categories: AppCategory[];
  /** The linked category, if any. */
  value: string | undefined;
  /** A category, or null for "pick apps just for this". */
  onChange: (cat: AppCategory | null) => void;
}) {
  if (!categories.length) return null;
  return (
    <View style={styles.wrap}>
      <Body tone="muted" size={type.caption}>
        Use one of your categories
      </Body>
      <View style={styles.chips}>
        {categories.map((c) => (
          <Chip key={c.id} label={c.name} selected={value === c.id} onPress={() => onChange(value === c.id ? null : c)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
