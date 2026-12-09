import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { EXERCISES } from '@/engine/exercises';
import { useMark } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { font, space, type } from '@/ui/theme';
import type { Share, WeekPoint } from './todayStats';

/** Each day is drawn as a small cluster of spikes; the middle one is the day's true height. */
const ENVELOPE = [0.5, 0.8, 1, 0.72, 0.42];

/**
 * The week as clusters of thin spikes, one cluster a day, today in the accent. The tallest spike
 * of each cluster is that day's value; the others just shape it.
 */
export function WeekSpikes({ points, format, height = 96 }: { points: WeekPoint[]; format: (v: number) => string; height?: number }) {
  const c = usePalette();
  const m = useMark();
  const peak = Math.max(1, ...points.map((p) => p.value));
  const label = `Per day, oldest first: ${points.map((p) => `${p.label} ${format(p.value)}`).join(', ')}`;
  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.week, { height }]} accessible accessibilityRole="image" accessibilityLabel={label}>
        {points.map((p, d) => (
          <View key={d} style={styles.cluster}>
            {ENVELOPE.map((k, j) => {
              const h = p.value > 0 ? Math.max(5, (p.value / peak) * height * k) : 3;
              return <View key={j} style={[styles.spike, { height: h, backgroundColor: p.today ? m.mark : p.value > 0 ? m.soft : m.track, opacity: p.today || p.value === 0 ? 1 : 0.55 }]} />;
            })}
          </View>
        ))}
      </View>
      <View style={styles.axis} accessible={false}>
        {points.map((p, d) => (
          <Text key={d} style={[styles.axisText, { color: p.today ? c.vialText : c.muted, fontFamily: p.today ? font.bodySemi : font.body }]} maxFontSizeMultiplier={1.2}>
            {p.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/**
 * The day as a line from midnight to midnight: lock times as soft bands, each set as a dark
 * mark, and now as an accent square.
 */
export function DayFlow({
  dayStart,
  dayEnd,
  now,
  sets,
  locks,
  label,
}: {
  dayStart: number;
  dayEnd: number;
  now: number;
  sets: number[];
  locks: { start: number; end: number }[];
  label: string;
}) {
  const c = usePalette();
  const m = useMark();
  const span = Math.max(1, dayEnd - dayStart);
  const at = (t: number) => `${Math.max(0, Math.min(1, (t - dayStart) / span)) * 100}%` as const;
  const width = (a: number, b: number) => `${Math.max(0.01, Math.min(1, (b - a) / span)) * 100}%` as const;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ gap: 6 }}>
      <View style={styles.flow}>
        <View style={[styles.flowTrack, { backgroundColor: m.track }]} />
        {locks.map((l, i) => (
          <View key={`l${i}`} style={[styles.flowLock, { left: at(l.start), width: width(l.start, l.end), backgroundColor: m.dark ? c.line : c.faint, opacity: m.dark ? 1 : 0.45 }]} />
        ))}
        {sets.map((t, i) => (
          <View key={`s${i}`} style={[styles.flowSet, { left: at(t), backgroundColor: c.chalk }]} />
        ))}
        <View style={[styles.flowNow, { left: at(now), backgroundColor: m.mark }]} />
      </View>
      <View style={styles.axis}>
        {['00', '06', '12', '18', '24'].map((h) => (
          <Text key={h} style={[styles.axisText, { color: c.muted }]} maxFontSizeMultiplier={1.2}>
            {h}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Ring colours for the sets chart, largest share first. */
export function useRingColors(): string[] {
  const c = usePalette();
  const m = useMark();
  return [m.mark, c.chalk, m.soft, c.faint];
}

/** Sets by exercise as concentric rings (up to four), with a legend beside them. */
export function ShareRings({ shares, size = 150 }: { shares: Share[]; size?: number }) {
  const c = usePalette();
  const m = useMark();
  const colors = useRingColors();
  const parts = shares.slice(0, 4);
  const stroke = 10;
  const rings = Math.max(3, parts.length);
  return (
    <View style={styles.rings}>
      <Svg width={size} height={size} accessible={false}>
        {Array.from({ length: rings }, (_, i) => {
          const r = size / 2 - stroke / 2 - 2 - i * (stroke + 8);
          if (r <= stroke) return null;
          const len = 2 * Math.PI * r;
          const part = parts[i]?.part ?? 0;
          return (
            <G key={i}>
              <Circle cx={size / 2} cy={size / 2} r={r} stroke={m.track} strokeWidth={stroke} fill="none" />
              {part > 0 && (
                <Circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={colors[i]}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${Math.max(0.5, part * len - (part < 1 ? 0 : 0.01))} ${len}`}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              )}
            </G>
          );
        })}
      </Svg>
      <View style={styles.ringLegend}>
        {parts.map((s, i) => (
          <View key={s.exercise} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors[i] }]} />
            <Text style={[styles.legendText, { color: c.chalk }]} maxFontSizeMultiplier={1.4}>
              {`${EXERCISES[s.exercise].label} ${Math.round(s.part * 100)}%`}
            </Text>
          </View>
        ))}
        {shares.length > 4 && (
          <Text style={[styles.legendText, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
            {`and ${shares.length - 4} more`}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  cluster: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  spike: { width: 3, borderRadius: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  axisText: { fontSize: type.small, width: 22, textAlign: 'center' },
  flow: { height: 36, justifyContent: 'center' },
  flowTrack: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  flowLock: { position: 'absolute', height: 16, borderRadius: 8 },
  flowSet: { position: 'absolute', width: 4, height: 24, borderRadius: 2, marginLeft: -2 },
  flowNow: { position: 'absolute', width: 20, height: 20, borderRadius: 6, marginLeft: -10 },
  rings: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  ringLegend: { flex: 1, gap: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: font.body, fontSize: type.caption },
});
