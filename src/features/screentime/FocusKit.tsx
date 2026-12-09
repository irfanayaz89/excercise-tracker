import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, Icon, IconDisc, withAlpha, type IconName, type IconTone } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { Toggle } from '@/ui/Toggle';
import { font, space, type } from '@/ui/theme';
import { haptic } from '@/ui/haptics';

/**
 * Small pieces the Focus tab and its rule editors share, in the card style of the kit: section
 * labels, notes, choice pills, switch cards, "add" cards and the danger button.
 */

/** The quiet sentence-case label above a group of cards. */
export function SectionLabel({ children }: { children: string }) {
  const c = usePalette();
  return (
    <Text accessibilityRole="header" style={[styles.label, { color: c.muted }]} maxFontSizeMultiplier={1.5}>
      {children}
    </Text>
  );
}

/** A label, then its cards. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      {title ? <SectionLabel>{title}</SectionLabel> : null}
      {children}
    </View>
  );
}

/**
 * A note card: plain (what just happened), `fault` (blocking is off) or `cue` (needs a look).
 * With `onPress` the whole card is the button.
 */
export function Note({
  children,
  tone = 'plain',
  onPress,
  accessibilityLabel,
  live = false,
}: {
  children: ReactNode;
  tone?: 'plain' | 'fault' | 'cue';
  onPress?: () => void;
  accessibilityLabel?: string;
  live?: boolean;
}) {
  const c = usePalette();
  const edge = tone === 'fault' ? c.fault : tone === 'cue' ? c.cue : null;
  const look = edge ? { backgroundColor: withAlpha(edge, 0.1), borderColor: withAlpha(edge, 0.55), borderWidth: 1 } : null;
  return (
    <View accessibilityLiveRegion={live ? 'polite' : undefined}>
      <Card onPress={onPress} accessibilityLabel={accessibilityLabel} style={[styles.note, look]}>
        {children}
      </Card>
    </View>
  );
}

/**
 * One choice of several, as an outlined pill; the chosen one fills with the accent. A radio
 * button, or a checkbox with `multi`.
 */
export function ChoicePill({
  label,
  selected,
  onPress,
  multi = false,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
  accessibilityLabel?: string;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        if (multi || !selected) haptic.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.choice,
        selected ? { backgroundColor: c.vial, borderColor: c.vial } : { borderColor: c.line },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <Text style={[styles.choiceText, { color: selected ? c.vialInk : c.chalk2 }]} maxFontSizeMultiplier={1.5}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Pills in a row that wraps. */
export function PillRow({ children }: { children: ReactNode }) {
  return <View style={styles.pills}>{children}</View>;
}

/**
 * A small outlined text button ("Skip next", "Cancel the change"): a pill, at least 44 pt to tap
 * with its slop.
 */
export function SmallButton({ label, onPress, accessibilityLabel, accent = false }: { label: string; onPress: () => void; accessibilityLabel?: string; accent?: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={8}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.small,
        accent ? { borderColor: c.vialText, backgroundColor: withAlpha(c.vialText, 0.1) } : { borderColor: c.line },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <Text style={[styles.smallText, { color: accent ? c.vialText : c.chalk }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A card with a title, a line under it and a switch. The whole card flips it, so a screen reader
 * hears one switch.
 */
export function SwitchCard({
  title,
  hint,
  value,
  onChange,
  disabled = false,
  icon,
  tone = 'soft',
  children,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  icon?: IconName;
  tone?: IconTone;
  /** More inside the card, under the row (shown while it's on, say). */
  children?: ReactNode;
}) {
  const c = usePalette();
  return (
    <Card style={styles.switchCard}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityHint={hint}
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        onPress={() => {
          // The switch buzzes for itself when it's the part tapped; the rest of the card buzzes here.
          haptic.toggle(!value);
          onChange(!value);
        }}
        style={({ pressed }) => [styles.switchRow, disabled && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
      >
        {icon ? <IconDisc icon={icon} tone={tone} size={46} /> : null}
        <View style={styles.switchText}>
          <Text style={[styles.title, { color: c.chalk }]} maxFontSizeMultiplier={1.5}>
            {title}
          </Text>
          <Text style={[styles.sub, { color: c.muted }]} maxFontSizeMultiplier={1.6}>
            {hint}
          </Text>
        </View>
        <Toggle value={value} disabled={disabled} onValueChange={onChange} accessible={false} importantForAccessibility="no-hide-descendants" />
      </Pressable>
      {children}
    </Card>
  );
}

/** The dashed "Add …" card at the end of a list. */
export function AddCard({ label, hint, onPress, disabled = false }: { label: string; hint?: string; onPress: () => void; disabled?: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.add,
        { borderColor: c.line },
        disabled && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.985 }], opacity: 0.9 },
      ]}
    >
      <IconDisc icon="plus" tone="soft" size={46} />
      <View style={styles.switchText}>
        <Text style={[styles.title, { color: c.chalk }]} maxFontSizeMultiplier={1.5}>
          {label}
        </Text>
        {hint ? (
          <Text style={[styles.sub, { color: c.muted }]} maxFontSizeMultiplier={1.6}>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The outlined red pill for what can't be taken back easily (Delete, Turn off). */
export function DangerButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.danger,
        { borderColor: withAlpha(c.fault, 0.7), backgroundColor: withAlpha(c.fault, 0.08) },
        disabled && { opacity: 0.4 },
        pressed && { transform: [{ scale: 0.97 }] },
      ]}
    >
      <Text style={[styles.dangerText, { color: c.fault }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A chevron at the end of a card that opens something. */
export function Chevron() {
  const c = usePalette();
  return <Icon name="chevron" size={20} color={c.muted} />;
}

const styles = StyleSheet.create({
  label: { fontFamily: font.bodySemi, fontSize: type.caption, marginLeft: space.xs },
  group: { gap: space.md },
  note: { gap: space.sm },
  choice: { minHeight: 44, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: space.lg, justifyContent: 'center' },
  choiceText: { fontFamily: font.bodySemi, fontSize: type.note },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  small: { minHeight: 36, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 14, justifyContent: 'center', alignSelf: 'flex-start' },
  smallText: { fontFamily: font.bodySemi, fontSize: type.caption },
  switchCard: { paddingVertical: space.lg, paddingHorizontal: space.lg },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  switchText: { flex: 1, gap: 3 },
  title: { fontFamily: font.bodySemi, fontSize: type.callout },
  sub: { fontFamily: font.body, fontSize: type.caption, lineHeight: 18 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 28,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  danger: { minHeight: 52, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  dangerText: { fontFamily: font.bodySemi, fontSize: type.body },
});
