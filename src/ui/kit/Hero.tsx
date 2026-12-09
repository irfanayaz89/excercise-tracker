import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../palette';
import { font, type } from '../theme';

/**
 * The page's one big number, with a short label to its side ("reps today") and an optional line
 * under it. Read as one sentence.
 */
export function Hero({ value, side, note, size = type.hero, children, label }: { value: string; side?: string; note?: string; size?: number; children?: ReactNode; label?: string }) {
  const c = usePalette();
  return (
    <View style={styles.wrap} accessible accessibilityLabel={label ?? [value, side, note].filter(Boolean).join(' ')}>
      <View style={styles.row}>
        <Text style={[styles.value, { color: c.chalk, fontSize: size, lineHeight: size * 1.02 }]} maxFontSizeMultiplier={1.15} adjustsFontSizeToFit numberOfLines={1}>
          {value}
        </Text>
        {side ? (
          <Text style={[styles.side, { color: c.muted }]} maxFontSizeMultiplier={1.3}>
            {side}
          </Text>
        ) : null}
      </View>
      {note ? (
        <Text style={[styles.note, { color: c.chalk2 }]} maxFontSizeMultiplier={1.4}>
          {note}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  value: { fontFamily: font.displayBlack, letterSpacing: -1, flexShrink: 1 },
  side: { fontFamily: font.bodySemi, fontSize: type.note, lineHeight: 18, paddingBottom: 10, maxWidth: 120 },
  note: { fontFamily: font.body, fontSize: type.detail, lineHeight: 21 },
});
