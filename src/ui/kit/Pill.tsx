import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../palette';
import { font, type } from '../theme';
import { withAlpha } from './tone';

/**
 * A small outlined tag on the right of a list card ("Goal 8", "Tonight", "Nudge"). `accent` for
 * the one that's good news or the current pick. Text only: the row around it is what you tap.
 */
export function Pill({ label, accent = false }: { label: string; accent?: boolean }) {
  const c = usePalette();
  return (
    <View
      style={[
        styles.pill,
        accent ? { borderColor: c.vialText, backgroundColor: withAlpha(c.vialText, 0.08) } : { borderColor: c.line },
      ]}
    >
      <Text style={[styles.text, { color: accent ? c.vialText : c.chalk2 }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, flexShrink: 0 },
  text: { fontFamily: font.bodySemi, fontSize: type.small },
});
