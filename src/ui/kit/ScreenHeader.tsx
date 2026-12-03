import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../palette';
import { font, type } from '../theme';

/**
 * A screen's top row: a round button on the left, the title with one line under it in the middle,
 * a round button on the right. Either side may be empty; the title stays centred. Put it in a
 * FixedHeader (tabs) or at the top of a pushed screen.
 */
export function ScreenHeader({ title, sub, left, right }: { title: string; sub?: string; left?: ReactNode; right?: ReactNode }) {
  const c = usePalette();
  return (
    <View style={styles.row}>
      <View style={styles.side}>{left}</View>
      <View style={styles.mid} accessible accessibilityRole="header" accessibilityLabel={sub ? `${title}. ${sub}` : title}>
        <Text style={[styles.title, { color: c.chalk }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {title}
        </Text>
        {sub ? (
          <Text style={[styles.sub, { color: c.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  side: { width: 56, alignItems: 'flex-start' },
  mid: { flex: 1, alignItems: 'center', gap: 2 },
  title: { fontFamily: font.bodySemi, fontSize: type.lead },
  sub: { fontFamily: font.body, fontSize: type.caption },
});
