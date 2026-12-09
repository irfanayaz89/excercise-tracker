import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { haptic } from './haptics';
import { usePalette } from './palette';
import { Body, Label } from './primitives';
import { font, space, type as typeScale } from './theme';

/**
 * A number you can type or nudge with − and +. The typed text is kept while
 * editing and only checked (and kept within range) when the field is left.
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  step = 1,
  min,
  max,
  decimals = 0,
  a11yName,
}: {
  label: string;
  /** What a screen reader calls the value, when the visible label alone isn't a name ("and" for inches). */
  a11yName?: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  step?: number;
  min: number;
  max: number;
  decimals?: number;
}) {
  const c = usePalette();
  // The typed text's real width, from an invisible copy: the wide display digits vary too much to guess.
  const [textW, setTextW] = useState(0);
  // Room between the buttons: a long value ("75.5" in a half-width field) shrinks to fit instead of touching them.
  const [boxW, setBoxW] = useState(0);
  const fit = textW > 0 && boxW > 0 ? Math.min(1, (boxW - 12) / textW) : 1;
  const show = (v: number) => (decimals ? v.toFixed(decimals).replace(/\.0+$/, '') : String(Math.round(v)));
  // While typing, the field shows exactly what was typed; otherwise the value.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? show(value);

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10 ** decimals) / 10 ** decimals));
  const commit = () => {
    const unchanged = text === show(value);
    const v = Number(text.replace(',', '.'));
    const next = Number.isFinite(v) && text.trim() !== '' ? clamp(v) : value;
    setDraft(null);
    // Just tapping in and out changes nothing (no rounding drift, e.g. kg shown as whole lb).
    if (!unchanged) onChange(next);
  };
  // Pass on in-range values while typing, so a button tapped before the field
  // is left (e.g. Save) already has the new number.
  const type = (t: string) => {
    setDraft(t);
    const v = Number(t.replace(',', '.'));
    if (t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(clamp(v));
  };
  // Typed but outside the range: say so now, before Save (which keeps the last good number).
  const typed = draft === null ? NaN : Number(draft.replace(',', '.'));
  const outOfRange = draft !== null && draft.trim() !== '' && Number.isFinite(typed) && (typed < min || typed > max);
  const nudge = (d: number) => {
    // Step buzzes for itself; it's disabled at the ends, so every buzz is a real change.
    onChange(clamp(value + d));
  };

  return (
    <View style={styles.wrap}>
      {/* The unit sits with the label, so the field never runs out of room beside the buttons. */}
      <Label>
        {label}
        {unit ? <Text style={{ color: c.faint }}>{`  ${unit}`}</Text> : null}
      </Label>
      <View style={[styles.row, { backgroundColor: c.glass, borderColor: c.glassLine }]}>
        <Step label="−" a11y={`Less ${(a11yName ?? label).toLowerCase()}`} onPress={() => nudge(-step)} disabled={value <= min} />
        <View style={styles.valueBox} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
          <Text style={[styles.input, styles.measure]} onLayout={(e) => setTextW(e.nativeEvent.layout.width)} aria-hidden>
            {text || '0'}
          </Text>
          <TextInput
            accessibilityLabel={`${a11yName ?? label}${unit ? `, ${unit}` : ''}`}
            value={text}
            onChangeText={type}
            onFocus={() => setDraft(show(value))}
            onBlur={commit}
            onSubmitEditing={commit}
            keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
            returnKeyType="done"
            selectTextOnFocus
            maxLength={6}
            // Grows with what's typed, so "172" or "49.2" is never cut.
            style={[styles.input, { color: c.chalk, fontSize: 28 * fit, width: Math.max(28, Math.ceil(textW * fit) + 6) }]}
          />
        </View>
        <Step label="+" a11y={`More ${(a11yName ?? label).toLowerCase()}`} onPress={() => nudge(step)} disabled={value >= max} />
      </View>
      {outOfRange && (
        <View accessibilityLiveRegion="polite">
          <Body tone="cue" size={typeScale.caption}>{`Enter a number from ${show(min)} to ${show(max)}${unit ? ` ${unit}` : ''}.`}</Body>
        </View>
      )}
    </View>
  );
}

/** A round − or + button, drawn with thin bars to match the app's lines. Also used to fix a set's count. */
export function Step({ label, a11y, onPress, disabled }: { label: '−' | '+'; a11y: string; onPress: () => void; disabled: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.step,
        { borderColor: c.line, backgroundColor: pressed ? c.line : 'transparent', opacity: disabled ? 0.3 : 1 },
      ]}
    >
      {/* Drawn, not typed: a thin bar (and a cross bar for +), the same weight as the app's lines. */}
      <View style={[styles.bar, { backgroundColor: c.chalk }]} />
      {label === '+' && <View style={[styles.bar, styles.barUp, { backgroundColor: c.chalk }]} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  valueBox: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4 },
  input: {
    fontFamily: font.display,
    fontSize: 28,
    textAlign: 'center',
    padding: 0,
    fontVariant: ['tabular-nums'],
  },
  measure: { position: 'absolute', opacity: 0 },
  step: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', width: 14, height: 2, borderRadius: 1 },
  barUp: { transform: [{ rotate: '90deg' }] },
});
