import { StyleSheet, View } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { formatDuration } from '@/session/copy';
import { Glass } from '@/features/today/Surfaces';
import { Body, Label, Mono, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { programById, stageText } from './programs';
import { isFinished, nextTarget, workoutTotals, type Workout } from './workout';

/**
 * Where a workout stands after one of its sets: each set against its target, then what's next (the
 * next set after a rest, or, after the last, the stage passed or to repeat, or the goal reached).
 */
export function WorkoutCard({ workout: w }: { workout: Workout }) {
  const ex = w.plan.exercise;
  const timed = isTimed(ex);
  const show = (v: number) => (timed ? formatDuration(v * 1000) : String(v));
  const unit = timed ? 'in good form' : EXERCISES[ex].unit;
  const program = w.plan.program ? programById(w.plan.program.id) : undefined;
  const stage = (w.plan.program?.stage ?? 0) + 1;
  const done = isFinished(w);
  const next = nextTarget(w);
  const { total } = workoutTotals(w);
  const r = w.result;
  // A set that reached its number but not in reps that count (flagged, Easy, knees, fixed by hand).
  const unproven = w.sets.some((s, i) => s.proof !== undefined && s.proof < (w.plan.targets[i] ?? 0) && s.value >= (w.plan.targets[i] ?? 0));
  const kneeVersion = ex === 'pushup' || ex === 'plank' || ex === 'sidePlank';

  const title = !done
    ? `Set ${w.sets.length} of ${w.plan.targets.length} done`
    : !program || !r
      ? 'Workout done'
      : r.kind === 'complete'
        ? `Goal reached: ${program.title}`
        : r.kind === 'passed'
          ? `Stage ${stage} done`
          : `Stage ${stage} again next time`;
  const detail = !done
    ? next
      ? `Next: ${show(next)} ${unit}, after a ${formatDuration(w.plan.restSec * 1000)} rest.`
      : `Next set after a ${formatDuration(w.plan.restSec * 1000)} rest. Go as long as your form holds.`
    : !program || !r
      ? `${show(total)} ${timed ? 'in good form' : unit} over ${w.sets.length} sets.`
      : r.kind === 'complete'
        ? `You reached the goal of the program. Try it again any time, or set a new target.`
        : r.kind === 'passed'
          ? `Next time: ${stageText(ex, program.stages[r.next])}. Rest a day first.`
          : unproven
            ? `Only ${timed ? 'time in good form' : 'clean reps'} the camera saw count for a stage, on Medium or Hard${kneeVersion ? ' and without knees' : ''}. Do this stage again after a rest day.`
            : `${r.short === 1 ? 'One set was' : `${r.short} sets were`} short of the target. Do this stage again after a rest day.`;

  return (
    <Glass style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Label tone="vial">{program ? `${program.title} · stage ${stage} of ${program.stages.length}` : 'Workout'}</Label>
        <Strong size={type.emphasis}>{title}</Strong>
      </View>
      <View style={styles.sets} accessible accessibilityLabel={w.plan.targets.map((t, i) => `Set ${i + 1}: ${w.sets[i] ? show(w.sets[i].value) : 'to do'}${t ? ` of ${show(t)}` : ''}`).join('. ')}>
        {w.plan.targets.map((t, i) => {
          const set = w.sets[i];
          const short = set && t > 0 && (set.proof ?? set.value) < t;
          return (
            <View key={i} style={styles.set}>
              <Label>{`Set ${i + 1}`}</Label>
              <Strong tone={!set ? 'muted' : short ? 'cue' : 'chalk'}>{set ? show(set.value) : '–'}</Strong>
              {t > 0 && (
                <Mono size={type.small} tone="muted">
                  {`of ${show(t)}`}
                </Mono>
              )}
            </View>
          );
        })}
      </View>
      <Body tone="muted" size={type.note}>
        {detail}
      </Body>
    </Glass>
  );
}

const styles = StyleSheet.create({
  sets: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  set: { width: '20%', minWidth: 56, gap: 2 },
});
