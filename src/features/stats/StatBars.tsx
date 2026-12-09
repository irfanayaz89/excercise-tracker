import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useMark, withAlpha } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { font } from '@/ui/theme';
import { haptic } from '@/ui/haptics';

export interface Bar {
  value: number;
  /** Under the bar: a day letter (week) or a day number every week (month), else empty. */
  label: string;
  today: boolean;
  future: boolean;
}

const H = 132;
const DAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Bars for a period's days: a week's letters, or the 1st, 8th, 15th… of a month. */
export function barsFor<T extends { day: Date; today: boolean; future: boolean }>(days: T[], value: (d: T) => number): Bar[] {
  const month = days.length > 7;
  return days.map((d) => ({
    value: Math.max(0, value(d)),
    label: month ? ((d.day.getDate() - 1) % 7 === 0 ? String(d.day.getDate()) : '') : DAY[d.day.getDay()],
    today: d.today,
    future: d.future,
  }));
}

/**
 * The period's days as thin bars on a light card: days with a set in the soft accent, today in the
 * full accent, empty days and days still to come as faint stubs. They grow up from the axis, left to right, each time the period or the
 * figure changes (`playKey`); with reduced motion they're simply there.
 */
export function StatBars({
  bars,
  playKey,
  format,
  selected = -1,
  onSelect,
  names,
}: {
  bars: Bar[];
  playKey: string;
  format: (v: number) => string;
  /** The picked day, shown with a soft column behind its bar. */
  selected?: number;
  /** Makes each day a button that picks it. */
  onSelect?: (i: number) => void;
  /** Each day's full name for screen readers ("Monday 30 November"). */
  names?: string[];
}) {
  const c = usePalette();
  const m = useMark();
  const max = Math.max(1, ...bars.map((b) => b.value));
  const month = bars.length > 7;
  return (
    <View
      accessible={!onSelect}
      accessibilityRole={onSelect ? undefined : 'image'}
      accessibilityLabel={bars
        .filter((b) => !b.future)
        .map((b, i) => `${b.label || i + 1}: ${format(b.value)}`)
        .join(', ')}
    >
      <View style={[styles.plot, { gap: month ? 3 : 10 }]}>
        {bars.map((b, i) => (
          <Grow
            key={`${playKey}-${i}`}
            delay={i * (month ? 14 : 45)}
            height={b.future ? 4 : Math.max(b.value > 0 ? 6 : 3, (b.value / max) * H)}
            color={b.future || b.value === 0 ? m.track : b.today ? m.mark : m.soft}
            width={month ? 4 : 12}
          />
        ))}
      </View>
      <View style={[styles.axis, { gap: month ? 3 : 10 }]}>
        {bars.map((b, i) => (
          // A month's slots are narrower than "22": the label is centred under its bar and may spill.
          <View key={i} style={styles.labelSlot}>
            <Text style={[styles.axisText, { color: b.today ? c.vialText : c.muted }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
              {b.label}
            </Text>
          </View>
        ))}
      </View>
      {onSelect && (
        <View style={[StyleSheet.absoluteFill, styles.hits, { gap: month ? 3 : 10 }]}>
          {bars.map((b, i) => (
            <Pressable
              key={i}
              disabled={b.future}
              accessibilityRole="button"
              accessibilityState={{ selected: i === selected, disabled: b.future }}
              accessibilityLabel={`${names?.[i] ?? b.label}: ${b.future ? 'still to come' : format(b.value)}`}
              accessibilityHint="Shows this day"
              onPress={() => {
                if (i !== selected) haptic.select();
                onSelect(i);
              }}
              style={[styles.hit, i === selected && { backgroundColor: withAlpha(m.mark, m.dark ? 0.18 : 0.1) }]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Grow({ height, color, delay, width }: { height: number; color: string; delay: number; width: number }) {
  const reduce = useReducedMotion();
  const k = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    k.value = withDelay(delay, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
  }, [k, delay, reduce]);
  // Grows from the axis up.
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: k.value }] }));
  return (
    <View style={styles.slot}>
      <Animated.View style={[{ height, width, backgroundColor: color, borderRadius: width / 2, transformOrigin: 'bottom' }, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  plot: { height: H, flexDirection: 'row', alignItems: 'flex-end' },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: H, overflow: 'hidden' },
  axis: { flexDirection: 'row', marginTop: 8 },
  labelSlot: { flex: 1, alignItems: 'center' },
  hits: { flexDirection: 'row', top: -6, bottom: -4 },
  hit: { flex: 1, borderRadius: 10 },
  axisText: { width: 28, textAlign: 'center', fontFamily: font.bodySemi, fontSize: 12 },
});
