import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { formatDuration } from '@/session/copy';
import type { SessionRow } from '@/storage/history';
import { setKcal, type ExerciseBody } from '@/fitness/energy';
import { kcalText } from '@/fitness/format';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Body, Display, Mono, Rule, Strong } from '@/ui/primitives';
import { color, space, themeName, type } from '@/ui/theme';
import { RepRing } from '@/features/living/trainDots';
import { geist, orb } from '@/features/onboarding/orb/theme';

const LIVING = themeName === 'living';

/** A set's headline number: reps, or time in good form. */
export function rowValue(r: SessionRow): string {
  return isTimed(r.exercise) ? formatDuration(r.holdMs) : String(r.totalReps);
}

/** Past sets, newest first; tapping one opens its summary. */
export function HistoryList({
  rows,
  guard,
  empty,
  showExercise = true,
  body = null,
}: {
  rows: SessionRow[];
  guard: (fn: () => void) => () => void;
  empty: string;
  /** Show each set's exercise (off on an exercise's own screen). */
  showExercise?: boolean;
  /** Weight and age, for each set's calories (none shown without them). */
  body?: ExerciseBody | null;
}) {
  if (rows.length === 0) return <Body tone="muted">{empty}</Body>;
  return (
    <View style={styles.list}>
      {rows.map((r, i) => {
        const timed = isTimed(r.exercise);
        const share = timed ? Math.min(1, r.holdMs / Math.max(1, r.activeMs)) : r.totalReps > 0 ? r.cleanReps / r.totalReps : 0;
        const detail = `${timed ? `${Math.round(share * 100)}% good form` : `${r.cleanReps} clean · ${formatDuration(r.activeMs)}`}${body ? ` · ${kcalText(setKcal(r, body), false)}` : ''}`;
        // Living light: the set's reps as a ring of dots with the number in it, then what and when.
        if (LIVING)
          return (
            <View key={r.id}>
              {i > 0 && <Rule />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${EXERCISES[r.exercise].label}, ${rowValue(r)}, ${formatWhen(r.startedAt)}`}
                onPress={guard(() => router.push({ pathname: '/summary/[id]', params: { id: r.id } }))}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: 'rgba(207,230,242,0.05)' }]}
              >
                <View style={styles.ring}>
                  <RepRing reps={r.totalReps} hold={timed} />
                  <View style={styles.ringNum}>
                    <Text style={styles.ringText} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {rowValue(r)}
                    </Text>
                  </View>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.lMain} maxFontSizeMultiplier={1.4} numberOfLines={1}>
                    {showExercise ? EXERCISES[r.exercise].label : formatWhen(r.startedAt)}
                  </Text>
                  <Text style={styles.lSub} maxFontSizeMultiplier={1.4}>
                    {detail}
                  </Text>
                </View>
                {showExercise && (
                  <Text style={styles.lWhen} maxFontSizeMultiplier={1.3}>
                    {formatWhen(r.startedAt)}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        return (
          <View key={r.id}>
            {i > 0 && <Rule />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${EXERCISES[r.exercise].label}, ${rowValue(r)}, ${formatWhen(r.startedAt)}`}
              onPress={guard(() => router.push({ pathname: '/summary/[id]', params: { id: r.id } }))}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.surface }]}
            >
              <Display size={type.stat} fit style={{ minWidth: 72, maxWidth: 140 }}>
                {rowValue(r)}
              </Display>
              <View style={{ flex: 1, gap: 2 }}>
                <Strong size={type.detail}>{formatWhen(r.startedAt)}</Strong>
                <Mono size={type.small} tone="muted">
                  {`${showExercise ? `${EXERCISES[r.exercise].label} · ` : ''}${detail}`}
                </Mono>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                {showExercise && <ExerciseGlyph exercise={r.exercise} active={false} size={32} />}
                <View style={styles.bar} accessible accessibilityLabel={`${Math.round(share * 100)} percent good form`}>
                  <View style={{ width: `${share * 100}%`, height: '100%', backgroundColor: color.vial, borderRadius: 3 }} />
                </View>
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

export function formatWhen(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

const styles = StyleSheet.create({
  list: LIVING
    ? { borderRadius: 28, borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.42)', overflow: 'hidden' }
    : { borderRadius: 26, borderWidth: 1, borderColor: color.glassLine, backgroundColor: color.glass, overflow: 'hidden' },
  ring: { width: 44, height: 44 },
  ringNum: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  ringText: { fontFamily: geist.medium, fontSize: 12, color: orb.ink },
  lMain: { fontFamily: geist.medium, fontSize: 15, color: orb.ink },
  lSub: { fontFamily: geist.regular, fontSize: 13, lineHeight: 18, color: orb.muted },
  lWhen: { fontFamily: geist.regular, fontSize: 12, color: orb.muted, textAlign: 'right', maxWidth: 96 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md },
  bar: { width: 56, height: 6, borderRadius: 3, backgroundColor: color.line, overflow: 'hidden' },
});
