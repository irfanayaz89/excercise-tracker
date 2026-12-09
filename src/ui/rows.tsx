import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { haptic } from './haptics';
import { Toggle } from './Toggle';
import { Body, Chip, Label, Strong } from './primitives';
import { usePalette } from './palette';
import { space, type } from './theme';

/** Grouped rows used by Settings and the Screen Time screens. */
/**
 * A titled group of rows: a rounded glass card, rows divided by hairlines. No title when the page
 * itself already says what the group is.
 */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  const c = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      {title ? <Label tone="vial">{title}</Label> : null}
      <View style={[styles.section, { backgroundColor: c.glass, borderColor: c.glassLine }]}>
        {/* The last row's divider tucks under the group's edge. */}
        <View style={{ marginBottom: -StyleSheet.hairlineWidth }}>{children}</View>
      </View>
    </View>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = usePalette();
  // The whole row flips it, not just the small switch: one control for a screen reader too.
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => {
        // The switch buzzes for itself when it's the part tapped; the rest of the row buzzes here.
        haptic.toggle(!value);
        onChange(!value);
      }}
      style={({ pressed }) => [styles.row, { borderBottomColor: c.line }, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Strong>{label}</Strong>
        <Body tone="muted" size={type.caption}>
          {hint}
        </Body>
      </View>
      <Toggle
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

export function ChoiceRow({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  const c = usePalette();
  return (
    <View style={[styles.row, { borderBottomColor: c.line, flexDirection: 'column', alignItems: 'stretch' }]}>
      <Strong>{label}</Strong>
      <Body tone="muted" size={type.caption}>
        {hint}
      </Body>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' }}>
        {options.map(([v, l]) => (
          <Chip key={v} label={l} selected={value === v} onPress={() => onChange(v)} />
        ))}
      </View>
    </View>
  );
}

/** A row that opens something: label, hint and a value on the right. */
export function LinkRow({
  label,
  hint,
  value,
  onPress,
  disabled,
}: {
  label: string;
  hint?: string;
  value?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, { borderBottomColor: c.line }, disabled && { opacity: 0.45 }, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Strong>{label}</Strong>
        {hint ? (
          <Body tone="muted" size={type.caption}>
            {hint}
          </Body>
        ) : null}
      </View>
      {value ? (
        <Body tone="muted" size={type.note}>
          {value}
        </Body>
      ) : null}
      <Text style={{ color: c.muted, fontSize: type.emphasis }} accessible={false}>
        ›
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { borderRadius: 24, borderWidth: 1, paddingHorizontal: space.lg, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
