import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../palette';
import { font, space, type } from '../theme';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';
import { Pill } from './Pill';
import { isDarkPalette, withAlpha } from './tone';

export type IconTone = 'accent' | 'dark' | 'soft' | 'tint';

/** The round icon at the start of a list card. */
export function IconDisc({ icon, tone = 'soft', size = 56, children }: { icon?: IconName; tone?: IconTone; size?: number; children?: ReactNode }) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  const look: Record<IconTone, { bg: string; fg: string }> = {
    accent: { bg: dark ? c.vial : c.vialText, fg: dark ? c.vialInk : '#FFFFFF' },
    dark: { bg: dark ? c.chalk : c.chalk, fg: c.ground },
    soft: { bg: dark ? c.raised : withAlpha(c.chalk, 0.07), fg: c.chalk },
    tint: { bg: withAlpha(c.vialText, dark ? 0.22 : 0.12), fg: c.vialText },
  };
  const { bg, fg } = look[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {children ?? (icon ? <Icon name={icon} color={fg} size={Math.round(size * 0.4)} /> : null)}
    </View>
  );
}

/**
 * A list card: big round icon, a title with one line under it, and a pill (or anything) at the end.
 * With `onPress` the whole card is one button, read as "title, sub, pill".
 */
export function IconCard({
  icon,
  tone = 'soft',
  title,
  sub,
  pill,
  pillAccent = false,
  trailing,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  raised,
  disc,
}: {
  icon?: IconName;
  tone?: IconTone;
  title: string;
  sub?: string;
  pill?: string;
  pillAccent?: boolean;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  raised?: boolean;
  /** Something other than an icon in the disc (a count, a letter). */
  disc?: ReactNode;
}) {
  const c = usePalette();
  const label = accessibilityLabel ?? [title, sub, pill].filter(Boolean).join(', ');
  return (
    <Card onPress={onPress} accessibilityLabel={onPress ? label : undefined} accessibilityHint={accessibilityHint} raised={raised} style={styles.card}>
      <View style={styles.row} accessible={!onPress} accessibilityLabel={!onPress ? label : undefined}>
        <IconDisc icon={icon} tone={tone}>
          {disc}
        </IconDisc>
        <View style={styles.text}>
          <Text style={[styles.title, { color: c.chalk }]} maxFontSizeMultiplier={1.5}>
            {title}
          </Text>
          {sub ? (
            <Text style={[styles.sub, { color: c.muted }]} maxFontSizeMultiplier={1.5}>
              {sub}
            </Text>
          ) : null}
        </View>
        {pill ? <Pill label={pill} accent={pillAccent} /> : null}
        {trailing}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.lg, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text: { flex: 1, gap: 3 },
  title: { fontFamily: font.bodySemi, fontSize: type.callout },
  sub: { fontFamily: font.body, fontSize: type.caption, lineHeight: 18 },
});
