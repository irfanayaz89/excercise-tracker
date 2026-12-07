import { useState } from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { SessionSummary } from '@/engine/session';
import { DIFFICULTY_COPY, formatDuration } from '@/session/copy';
import { isTimed } from '@/engine/exercises';
import { getSession, listSessionsFor } from '@/storage/history';
import { targetFor, useSettings } from '@/storage/settings';
import { Glass } from '@/features/today/Surfaces';
import { Body, Button, Label, Mono, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { factsOf, nextStep, type SetFacts } from './nextStep';

/** How many earlier sets of the exercise are read to judge a level. */
const LOOK_BACK = 8;

/** The same exercise's earlier sets (newest first), started before this one. */
function earlierFacts(s: SessionSummary, id: string | null, wallStart: number): SetFacts[] {
  const ex = s.exercise ?? 'pushup';
  return listSessionsFor(ex, LOOK_BACK + 1)
    .filter((r) => r.id !== id && r.startedAt < wallStart)
    .slice(0, LOOK_BACK)
    .map((r) => getSession(r.id)?.summary)
    .filter((x): x is SessionSummary => !!x)
    .map(factsOf);
}

/**
 * After a set: the one next step (a number to aim for, or the next level), with the tap that sets it
 * up, and the form tip under it. `tip` is null outside guided mode; `tipIsGeneric` drops a tip that
 * only says "a little more" when the next step already says it with a number.
 */
export function NextStepCard({
  summary,
  id,
  wallStart,
  fixed,
  tip,
  tipIsGeneric,
}: {
  summary: SessionSummary;
  id: string | null;
  wallStart: number;
  /** The count was fixed by hand (here or earlier): no number to suggest from it. */
  fixed: boolean;
  tip: string | null;
  tipIsGeneric: boolean;
}) {
  const [settings, update] = useSettings();
  const [step] = useState(() => nextStep({ ...factsOf(summary), fixed }, earlierFacts(summary, id, wallStart)));
  const [done, setDone] = useState<string | null>(null);
  const shownTip = tip && (!step || !tipIsGeneric) ? tip : null;
  if (!step && !shownTip) return null;

  const ex = summary.exercise ?? 'pushup';
  // Already set up (an earlier tap, or set by hand): say so rather than offer it again.
  const already =
    step?.kind === 'level'
      ? settings.difficulty === step.to
      : step?.kind === 'target' && step.action
        ? targetFor(settings, ex) === step.target
        : false;
  const confirm =
    done ??
    (already && step
      ? step.kind === 'level'
        ? `${DIFFICULTY_COPY[step.to].label} is on for your next set.`
        : `Your target is ${isTimed(ex) ? formatDuration(step.target * 1000) : step.target}.`
      : null);

  const act = () => {
    if (!step?.action) return;
    if (step.kind === 'level' && 'difficulty' in step.action) {
      update({ difficulty: step.action.difficulty });
      setDone(`${DIFFICULTY_COPY[step.action.difficulty].label} is on for your next set.`);
    } else if (step.kind === 'target' && 'target' in step.action) {
      update({ targets: { ...settings.targets, [ex]: step.action.target } });
      setDone(`Target set to ${isTimed(ex) ? formatDuration(step.action.target * 1000) : step.action.target}.`);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  return (
    <Glass style={{ gap: space.sm }}>
      <Label tone="vial">{step ? 'Next step' : 'Next time'}</Label>
      {step && (
        <>
          <Strong size={type.emphasis}>{step.title}</Strong>
          <Body tone="muted" size={type.note}>
            {step.detail}
          </Body>
        </>
      )}
      {step?.action && !confirm && (
        <Button label={step.action.label} variant="quiet" size="sm" onPress={act} style={{ alignSelf: 'flex-start', marginTop: space.xs }} />
      )}
      {confirm && (
        <Mono tone="good" accessibilityLiveRegion="polite">
          {confirm}
        </Mono>
      )}
      {shownTip && (
        <View style={{ gap: 2, marginTop: step ? space.sm : 0 }}>
          {step && <Label>Form</Label>}
          <Body size={step ? type.note : type.body}>{shownTip}</Body>
        </View>
      )}
    </Glass>
  );
}
