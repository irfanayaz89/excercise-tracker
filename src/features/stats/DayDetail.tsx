import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { formatDuration } from '@/session/copy';
import { formatShort } from '@/screentime/summary';
import type { SessionRow } from '@/storage/history';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Card, IconCard } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { font, space, type } from '@/ui/theme';
import type { DayStat } from './stats';

type Guard = (fn: () => void) => () => void;

/** Sets listed under the day; the rest are in the history list. */
const MAX_SETS = 4;

/** "Today", "Yesterday", or "Monday, 30 Nov". */
export function dayTitle(day: Date, now = Date.now()): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  const ago = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
}

/** The sets that started on `day` (local), newest first. */
export function setsOn(rows: SessionRow[], day: Date): SessionRow[] {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  return rows.filter((r) => r.startedAt >= from && r.startedAt < to).sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * One day in full: reps, plank time, sets and calories, screen time used and earned when there's
 * a log for it, then each set of the day (tap for its summary).
 */
export function DayDetail({
  stat,
  sets,
  guard,
  showKcal,
  now,
}: {
  stat: DayStat;
  sets: SessionRow[];
  guard: Guard;
  showKcal: boolean;
  /** The current time, for "Today" and "Yesterday". */
  now: number;
}) {
  const c = usePalette();
  const title = dayTitle(stat.day, now);
  const tiles: { label: string; value: string }[] = [
    { label: 'Reps', value: String(stat.reps) },
    { label: 'Plank', value: formatDuration(stat.holdMs) },
    { label: 'Sets', value: String(stat.sets) },
    ...(showKcal ? [{ label: 'Calories', value: `${Math.round(stat.kcal)}` }] : []),
    ...(stat.usedMin !== null ? [{ label: 'Screen time', value: formatShort(stat.usedMin) }] : []),
    ...(stat.earnedMin !== null ? [{ label: 'Earned', value: formatShort(stat.earnedMin) }] : []),
  ];
  return (
    <View style={{ gap: space.md }} accessibilityLiveRegion="polite">
      <Card style={{ gap: space.md }}>
        <Text style={[styles.title, { color: c.chalk }]} maxFontSizeMultiplier={1.4} accessibilityRole="header">
          {title}
        </Text>
        {stat.future ? (
          <Text style={[styles.note, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
            This day hasn&apos;t happened yet.
          </Text>
        ) : (
          <View style={styles.grid}>
            {tiles.map((t) => (
              <View key={t.label} style={styles.tile} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
                <Text style={[styles.value, { color: c.chalk }]} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                  {t.value}
                </Text>
                <Text style={[styles.label, { color: c.muted }]} maxFontSizeMultiplier={1.3}>
                  {t.label}
                </Text>
              </View>
            ))}
          </View>
        )}
        {!stat.future && sets.length === 0 && (
          <Text style={[styles.note, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
            {title === 'Today' ? 'No sets yet today.' : 'No sets that day.'}
          </Text>
        )}
      </Card>
      {sets.slice(0, MAX_SETS).map((r) => {
        const time = new Date(r.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const value = isTimed(r.exercise) ? formatDuration(r.holdMs) : `${r.totalReps} ${EXERCISES[r.exercise].unit}`;
        return (
          <IconCard
            key={r.id}
            tone="tint"
            disc={<ExerciseGlyph exercise={r.exercise} size={32} />}
            title={value}
            sub={`${EXERCISES[r.exercise].label} at ${time}`}
            pill={isTimed(r.exercise) ? undefined : `${r.cleanReps} clean`}
            onPress={guard(() => router.push({ pathname: '/summary/[id]', params: { id: r.id } }))}
            accessibilityLabel={`${EXERCISES[r.exercise].label}, ${value}, at ${time}`}
            accessibilityHint="Opens the set"
          />
        );
      })}
      {sets.length > MAX_SETS && (
        <Text style={[styles.note, { color: c.muted, textAlign: 'center' }]} maxFontSizeMultiplier={1.4}>
          {`${sets.length - MAX_SETS} more ${sets.length - MAX_SETS === 1 ? 'set' : 'sets'} that day are in your set history.`}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.bodySemi, fontSize: type.callout },
  note: { fontFamily: font.body, fontSize: type.note },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  tile: { width: '33.33%', gap: 2, paddingRight: space.sm },
  value: { fontFamily: font.displayBlack, fontSize: 24, lineHeight: 30 },
  label: { fontFamily: font.body, fontSize: type.caption },
});
