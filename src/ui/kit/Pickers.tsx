import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { usePalette } from '../palette';
import { font, type } from '../theme';
import { cardSurface, isDarkPalette, withAlpha } from './tone';

export type StripItem = { key: string; top: string; bottom: string; dot?: boolean; label?: string };

/**
 * A row of rounded day (or option) tiles; the chosen one turns dark and tips a little, like a
 * picked card. Screen readers get a radio group.
 */
export function TileStrip({ items, selected, onSelect }: { items: StripItem[]; selected: string; onSelect: (key: string) => void }) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  return (
    <View style={styles.strip} accessibilityRole="radiogroup">
      {items.map((it) => {
        const on = it.key === selected;
        const bg = on ? (dark ? c.vial : c.chalk) : undefined;
        const ink = on ? (dark ? c.vialInk : c.ground) : c.chalk;
        const soft = on ? (dark ? withAlpha(c.vialInk, 0.7) : withAlpha(c.ground, 0.7)) : c.muted;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={it.label ?? `${it.top} ${it.bottom}`}
            onPress={() => {
              if (!on) Haptics.selectionAsync().catch(() => {});
              onSelect(it.key);
            }}
            style={[styles.tile, on ? { backgroundColor: bg, transform: [{ rotate: '-8deg' }] } : cardSurface(c)]}
          >
            <Text style={[styles.top, { color: soft }]} maxFontSizeMultiplier={1.2}>
              {it.top}
            </Text>
            <Text style={[styles.bottom, { color: ink }]} maxFontSizeMultiplier={1.2}>
              {it.bottom}
            </Text>
            <View style={[styles.dot, { backgroundColor: it.dot ? (on ? ink : dark ? c.vial : c.vialText) : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A pill switch between a few options; the chosen one is a dark pill. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  flat = false,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
  /** Inside a card: a soft tinted track instead of a floating white one. */
  flat?: boolean;
}) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  return (
    <View style={[styles.seg, flat ? { backgroundColor: withAlpha(c.chalk, dark ? 0.1 : 0.06) } : cardSurface(c)]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (!on) Haptics.selectionAsync().catch(() => {});
              onChange(o.key);
            }}
            style={[styles.segItem, on && { backgroundColor: dark ? c.vial : c.chalk }]}
          >
            <Text style={[styles.segText, { color: on ? (dark ? c.vialInk : c.ground) : c.chalk2 }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap: 6 },
  tile: { flex: 1, minHeight: 74, borderRadius: 24, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8 },
  top: { fontFamily: font.body, fontSize: type.micro },
  bottom: { fontFamily: font.bodySemi, fontSize: type.emphasis },
  dot: { width: 6, height: 6, borderRadius: 3 },
  seg: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 999, minHeight: 44 },
  segText: { fontFamily: font.bodySemi, fontSize: type.note },
});
