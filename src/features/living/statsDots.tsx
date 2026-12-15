import { Canvas, createPicture, Picture } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { haptic } from '@/ui/haptics';
import { AMBER, type Batch, flush, GREY, INK, MINT, onScreen, put, seeded, TAU, TEAL, useTime, WHITE } from './dots';

/**
 * Stats' dotted pictures for Living light: a period's days as dot columns (a week) or a calendar of
 * dot clusters (a month), each exercise's share as a row of dots, and screen time as columns with
 * the daily limit drawn in amber.
 */

export interface DotDay {
  value: number;
  today: boolean;
  future: boolean;
  /** Under the column: a day letter (week only). */
  label: string;
}

const ROWS = 14;
const WEEK_H = 130;
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Grows from 0 to 1 each time `key` changes (instantly with reduced motion). */
function useGrow(key: string) {
  const reduce = useReducedMotion();
  const g = useSharedValue(0);
  useEffect(() => {
    g.value = 0;
    g.value = reduce ? 1 : withTiming(1, { duration: 900 });
  }, [key, reduce, g]);
  return g;
}

/**
 * The period's days in dots: a week as dot-matrix columns, a month as a calendar where each day
 * fills with a cluster of dots. The picked day is teal; tapping a day picks it.
 * `firstWeekday` is the first day's place in a Monday-first week (months only).
 */
function DotDaysDots({
  width,
  days,
  selected,
  onSelect,
  names,
  playKey,
  firstWeekday = 0,
  format,
}: {
  width: number;
  days: DotDay[];
  selected: number;
  onSelect: (i: number) => void;
  names: string[];
  playKey: string;
  firstWeekday?: number;
  format: (v: number) => string;
}) {
  const t = useTime();
  const month = days.length > 7;
  const grow = useGrow(playKey);
  const max = Math.max(1, ...days.map((d) => d.value));
  const key = days.map((d) => `${(d.value / max).toFixed(3)}${d.today ? 't' : ''}${d.future ? 'f' : ''}`).join(',');
  const weeks = Math.ceil((firstWeekday + days.length) / 7);
  const cell = width / 7;
  const cellH = 40;
  const height = month ? weeks * cellH : WEEK_H;
  const cluster = useMemo(() => {
    const R = seeded(17);
    // A sunflower of 14 dots, the first ones at the centre, so a small value is a small cluster.
    return Array.from({ length: 14 }, (_, i) => {
      const r = Math.sqrt(i / 14) * 12;
      const a = i * 2.39996;
      return [Math.cos(a) * r, Math.sin(a) * r, R() * TAU];
    });
  }, []);

  const picture = useDerivedValue(() => {
    const time = t.value;
    const g = 1 - Math.pow(1 - grow.value, 3);
    const list = key.split(',');
    return createPicture((canvas) => {
      const b: Batch = {};
      for (let d = 0; d < list.length; d++) {
        const item = list[d];
        const future = item.endsWith('f');
        const level = parseFloat(item);
        const pick = d === selected;
        if (!month) {
          const x0 = cell * d + cell / 2 - 9;
          const lv = level * ROWS * g;
          const gy = WEEK_H / ROWS;
          for (let c = 0; c < 3; c++)
            for (let r = 0; r < ROWS; r++) {
              const on = !future && r < lv - 0.2;
              const top = on && Math.abs(r - (lv - 1)) < 1;
              const x = x0 + c * 9;
              const y = WEEK_H - gy * (r + 0.5);
              if (!on) put(b, INK, future ? 0.04 : 0.07, 3.2, x, y);
              else if (pick) put(b, TEAL, top ? 1 : 0.85, top ? 4.2 : 3.2, x, y);
              else put(b, INK, 0.45 + 0.1 * Math.sin(time * 1.2 + r * 0.5 + d), 3.2, x, y);
            }
        } else {
          const p = firstWeekday + d;
          const cx = cell * (p % 7) + cell / 2;
          const cy = cellH * Math.floor(p / 7) + cellH / 2;
          if (future) {
            put(b, INK, 0.08, 2.4, cx, cy);
            continue;
          }
          const n = level > 0 ? Math.max(1, Math.round(level * cluster.length * g)) : 0;
          if (n === 0) put(b, INK, 0.28, 3, cx, cy);
          for (let i = 0; i < n; i++) {
            const [dx, dy, ph] = cluster[i];
            put(b, pick ? TEAL : INK, pick ? 0.9 : 0.5 + 0.15 * Math.sin(time * 1.4 + ph), 3, cx + dx, cy + dy);
          }
          if (item.includes('t') || pick)
            for (let i = 0; i < 18; i++) {
              const a = (i / 18) * TAU;
              put(b, pick ? MINT : WHITE, pick ? 0.6 : 0.35, 1.6, cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
            }
        }
      }
      flush(canvas, b);
    });
  });

  return (
    <View>
      {month && (
        <View style={styles.letters}>
          {LETTERS.map((l, i) => (
            <Text key={i} style={styles.letter} maxFontSizeMultiplier={1.3}>
              {l}
            </Text>
          ))}
        </View>
      )}
      <View style={{ width, height }}>
        <Canvas style={{ width, height }} accessible={false}>
          <Picture picture={picture} />
        </Canvas>
        {/* One tap target per day, over its column or cell. */}
        {days.map((d, i) => {
          const p = firstWeekday + i;
          return (
            <Pressable
              key={i}
              disabled={d.future}
              accessibilityRole="button"
              accessibilityState={{ selected: i === selected, disabled: d.future }}
              accessibilityLabel={d.future ? `${names[i]}, still to come` : `${names[i]}: ${format(d.value)}`}
              onPress={() => {
                if (i !== selected) haptic.select();
                onSelect(i);
              }}
              style={
                month
                  ? { position: 'absolute', left: cell * (p % 7), top: cellH * Math.floor(p / 7), width: cell, height: cellH }
                  : { position: 'absolute', left: cell * i, top: 0, width: cell, height }
              }
            />
          );
        })}
      </View>
      {!month && (
        <View style={styles.letters}>
          {days.map((d, i) => (
            <Text key={i} style={[styles.letter, (i === selected || d.today) && { color: orb.ink }]} maxFontSizeMultiplier={1.3}>
              {d.label}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

/** One exercise's share of the sets as a row of dots, lit from the left. Drawn once. */
function DotShareDots({ width, share }: { width: number; share: number }) {
  const picture = useMemo(
    () =>
      createPicture((canvas) => {
        const b: Batch = {};
        const n = Math.max(8, Math.floor(width / 7));
        const lit = Math.max(1, Math.round(Math.min(1, share) * n));
        for (let i = 0; i < n; i++) put(b, i < lit ? TEAL : INK, i < lit ? 0.9 : 0.14, 3.4, 3 + (i * (width - 6)) / (n - 1), 5);
        flush(canvas, b);
      }),
    [width, share],
  );
  return (
    <Canvas style={{ width, height: 10 }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

export interface ScreenDay {
  used: number | null;
  earned: number | null;
  future: boolean;
}

/**
 * Screen time by day, a column of dots each: grey within the daily limit, teal in time earned with
 * exercise, amber past both. The limit is a dotted amber line across.
 */
function ScreenColumnsDots({ width, days, limit }: { width: number; days: ScreenDay[]; limit: number }) {
  const h = 120;
  const picture = useMemo(
    () =>
      createPicture((canvas) => {
        const b: Batch = {};
        const top = Math.max(limit * 1.4, ...days.map((d) => d.used ?? 0), 30);
        const step = 7;
        const rows = Math.floor(h / step);
        const per = top / rows;
        const cw = width / days.length;
        const cols = cw >= 16 ? 2 : 1;
        for (let d = 0; d < days.length; d++) {
          const day = days[d];
          const x0 = cw * d + cw / 2 - ((cols - 1) * 6) / 2;
          const used = day.used ?? 0;
          const allowed = limit + (day.earned ?? 0);
          for (let c = 0; c < cols; c++)
            for (let r = 0; r < rows; r++) {
              const m = (r + 0.5) * per;
              const x = x0 + c * 6;
              const y = h - (r + 0.5) * step;
              if (day.future || day.used === null || m > used) put(b, INK, 0.06, 2.8, x, y);
              else if (m <= limit) put(b, GREY, 0.6, 3, x, y);
              else if (m <= allowed) put(b, TEAL, 0.85, 3, x, y);
              else put(b, AMBER, 0.9, 3, x, y);
            }
        }
        if (limit > 0) {
          const y = h - (limit / per) * step;
          for (let x = 2; x < width; x += 6) put(b, AMBER, 0.7, 2, x, y);
        }
        flush(canvas, b);
      }),
    [width, days, limit],
  );
  return (
    <Canvas style={{ width, height: h }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  letters: { flexDirection: 'row', marginVertical: 4 },
  letter: { flex: 1, textAlign: 'center', fontFamily: geist.regular, fontSize: 13, color: orb.muted },
});

// Each picture moves only while it is on screen.
export const DotDays = onScreen(DotDaysDots);
export const DotShare = onScreen(DotShareDots);
export const ScreenColumns = onScreen(ScreenColumnsDots);
