import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import type { Exercise } from '@/engine/types';
import { Glass } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body, Button, Label, LinkText, Mono, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { leaveProgram, startProgram, usePrograms } from './programStore';
import { programsFor, stageText, type Program } from './programs';
import type { WorkoutPlan } from './workout';
import { haptic } from '@/ui/haptics';

/** A stage as a workout to start. */
export const stagePlan = (p: Program, stage: number): WorkoutPlan => ({
  exercise: p.exercise,
  targets: p.stages[stage],
  restSec: p.restSec,
  program: { id: p.id, stage },
});

/**
 * The exercise's programs on its screen: what each is and a way in, or, once following one, the
 * stage up next with the tap that starts it.
 */
export function ProgramCards({ exercise, onStart }: { exercise: Exercise; onStart: (plan: WorkoutPlan) => () => void }) {
  const progress = usePrograms();
  const programs = programsFor(exercise);
  if (!programs.length) return null;
  return (
    <>
      {programs.map((p) => (
        <ProgramCard key={p.id} program={p} progress={progress[p.id]} onStart={onStart} />
      ))}
    </>
  );
}

function ProgramCard({
  program: p,
  progress,
  onStart,
}: {
  program: Program;
  progress: ReturnType<typeof usePrograms>[string] | undefined;
  onStart: (plan: WorkoutPlan) => () => void;
}) {
  const c = usePalette();
  // When the card was drawn: enough to tell a stage done today.
  const [now] = useState(() => Date.now());
  if (!progress) {
    return (
      <Glass style={{ gap: space.sm }}>
        <Label tone="vial">Program</Label>
        <Strong size={type.emphasis}>{p.title}</Strong>
        <Body tone="muted" size={type.note}>
          {`${p.blurb} ${p.stages.length} short workouts of up to ${Math.max(...p.stages.map((s) => s.length))} sets, about three a week.`}
        </Body>
        <Button label="Follow this program" variant="quiet" size="sm" onPress={() => startProgram(p.id)} style={styles.button} />
      </Glass>
    );
  }
  if (progress.completedAt) {
    return (
      <Glass style={{ gap: space.sm }}>
        <Label tone="vial">{`Program · ${p.title}`}</Label>
        <Strong size={type.emphasis}>Goal reached</Strong>
        <Body tone="muted" size={type.note}>
          {`You finished it on ${new Date(progress.completedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}.`}
        </Body>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => startProgram(p.id)} style={styles.link}>
          <LinkText>Start it again</LinkText>
        </Pressable>
      </Glass>
    );
  }
  const stage = progress.stage;
  const pct = stage / p.stages.length;
  const final = stage === p.stages.length - 1;
  return (
    <Glass style={{ gap: space.sm }}>
      <Label tone="vial">{`Program · ${p.title}`}</Label>
      <Strong size={type.emphasis}>{final ? 'Final stage: the goal in one set' : `Stage ${stage + 1} of ${p.stages.length}`}</Strong>
      <Mono tone="muted">{stageText(p.exercise, p.stages[stage])}</Mono>
      <View
        style={[styles.bar, { backgroundColor: c.raised }]}
        accessible
        accessibilityLabel={`${stage} of ${p.stages.length} stages done`}
      >
        <View style={{ width: `${Math.max(2, pct * 100)}%`, height: '100%', backgroundColor: c.vial }} />
      </View>
      {progress.lastAt && now - progress.lastAt < 20 * 60 * 60 * 1000 && (
        <Body tone="muted" size={type.note}>
          You did a stage today. A rest day between them helps you get stronger.
        </Body>
      )}
      <View style={styles.row}>
        <Button label={`Start stage ${stage + 1}`} variant="quiet" size="sm" onPress={onStart(stagePlan(p, stage))} style={styles.button} />
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          style={styles.link}
          onPress={() =>
            Alert.alert(`Leave ${p.title}?`, 'Your progress in this program is cleared. Your sets stay in your history.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Leave',
                style: 'destructive',
                onPress: () => {
                  haptic.warning();
                  leaveProgram(p.id);
                },
              },
            ])
          }
        >
          <LinkText tone="muted">Leave</LinkText>
        </Pressable>
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', marginTop: space.xs },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xl, flexWrap: 'wrap' },
});
