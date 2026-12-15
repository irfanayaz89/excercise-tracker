import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { offeredExercises } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { loosens, strictActive } from '@/screentime/rules';
import { saveRules, screenTimeNow, useScreenTime } from '@/screentime/store';
import { applyTier, earnExerciseFor } from '@/screentime/tiers';
import { defaultProfile, startProfile, useProfile, type Aim, type Profile } from '@/storage/profile';
import { useSettings, type SafetyFlag } from '@/storage/settings';
import { introReplay } from '@/ui/theme';

/**
 * What both intros share (Living light's dots and Graphite's cards): the steps, the answers, and
 * what finishing does. Each theme only draws them its own way.
 */

export type StepId = 'hook' | 'phone' | 'body' | 'tier' | 'you' | 'goal' | 'plan' | 'access' | 'rotation';
const ALL_STEPS: StepId[] = ['hook', 'phone', 'body', 'tier', 'you', 'goal', 'plan', 'access', 'rotation'];
/** Steps shown once, on first launch: "Your goal and plan" in Settings goes straight to the body question. */
const FIRST_ONLY: StepId[] = ['hook', 'phone', 'tier'];
/** Steps that aren't questions (not counted in "n of 6"). */
const NOT_QUESTIONS: StepId[] = ['hook', 'access', 'rotation'];

/** The exercises shown first on Home for each aim. */
const FOCUS: Record<Aim, Exercise[]> = {
  'lose-fat': ['pushup', 'squat', 'plank', 'crunch', 'pullup', 'sidePlank'],
  'get-stronger': ['pushup', 'pullup', 'squat', 'plank'],
  // Opt-in exercises (backflips) are never offered here: they're turned on later, in Settings.
  'stay-active': offeredExercises(undefined),
  'less-screen': ['pushup', 'squat', 'plank', 'crunch', 'pullup', 'sidePlank'],
};

/** Why the earning prices are shown in this exercise, for the "How tough" step. */
export const EARN_WHY: Record<Exercise, string> = {
  squat: 'Shown in squats: big muscles, done anywhere.',
  pushup: 'Shown in push-ups, for strength.',
  plank: 'Shown in planks, for all-round fitness.',
  pullup: 'Shown in pull-ups.',
  crunch: 'Shown in crunches.',
  sidePlank: 'Shown in side planks.',
  backflip: 'Shown in backflips.',
};

/** The other exercises that earn time, in words: "Push-ups, pull-ups, crunches and planks". */
export function alsoCount(shown: Exercise): string {
  const words: [Exercise, string][] = [
    ['pushup', 'push-ups'],
    ['pullup', 'pull-ups'],
    ['squat', 'squats'],
    ['crunch', 'crunches'],
    ['plank', 'planks'],
  ];
  const rest = words.filter(([e]) => e !== shown).map(([, w]) => w);
  const text = `${rest.slice(0, -1).join(', ')} and ${rest[rest.length - 1]}`;
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * The intro's state and moves. A saved profile is the starting point whenever there is one (redo,
 * or settings lost while the profile survived), except right after a theme switch, which starts
 * blank. Coming back later to add a weight (setup was skipped) starts from Stay active; a first
 * launch starts from the screen-time goal until a body direction is picked.
 */
export function useIntro() {
  const { redo } = useLocalSearchParams<{ redo?: string }>();
  const [settings, updateSettings] = useSettings();
  const [saved, setProfile] = useProfile();
  const screenTime = useScreenTime();
  const [p, setP] = useState<Profile>(() =>
    saved && !introReplay ? { ...saved } : { ...defaultProfile(), aim: redo ? 'stay-active' : 'less-screen' },
  );
  // The tier step needs Screen Time on this phone; without it the plan is about workouts only.
  const canBlock = screenTime.availability !== 'unsupported';
  const [safety, setSafety] = useState<SafetyFlag[]>(introReplay ? [] : settings.safety);
  const set = (patch: Partial<Profile>) => setP((d) => ({ ...d, ...patch }));

  const steps = useMemo<StepId[]>(
    () =>
      ALL_STEPS.filter(
        (s) =>
          (!redo || !FIRST_ONLY.includes(s)) &&
          (s !== 'tier' || canBlock) &&
          (s !== 'rotation' || (Platform.OS === 'ios' && settings.orientation === 'landscape')),
      ),
    [redo, canBlock, settings.orientation],
  );
  const [at, setAt] = useState<StepId>(steps[0]);
  // Which way the words move: forward rises from below, back comes down from above.
  const [dir, setDir] = useState(1);
  const index = steps.indexOf(at);
  /** Skip the questions: no goal, just count reps. */
  const [skipped, setSkipped] = useState(false);

  const finish = () => {
    if (!skipped) setProfile(startProfile(p, saved));
    // A heart condition or recent injury starts gently.
    const gentle = safety.includes('heart') || safety.includes('injury');
    // A strength goal starts with its own exercise (the big set's), then the rest.
    // Otherwise, with Screen Time, the exercise the plan's prices were shown in comes first.
    const earnEx = earnExerciseFor(p.bodyNow, p.bodyTarget);
    const goalEx = p.aim === 'get-stronger' && p.repGoal ? p.repGoal.exercise : null;
    const lead = goalEx ?? (canBlock ? earnEx : null);
    const focus = lead ? [lead, ...FOCUS[p.aim].filter((e) => e !== lead)] : FOCUS[p.aim];
    const first = skipped ? settings.exercise : focus[0];
    updateSettings({
      experience: settings.experience ?? 'guided',
      difficulty: gentle ? 'easy' : redo ? settings.difficulty : 'medium',
      focus: skipped ? [] : focus,
      exercise: first,
      safety,
    });
    if (redo && router.canGoBack()) {
      router.back();
      return;
    }
    // Replayed after a theme switch with Screen Time already on: the new answers set its plan, unless
    // a strict week is still running and the new plan would loosen it.
    if (introReplay && !skipped && canBlock && screenTime.meta.setUp) {
      const plan = applyTier(screenTime.rules, p.tier, p.feel);
      if (!(strictActive(screenTime.rules, screenTimeNow()) && loosens(screenTime.rules, plan))) saveRules(plan);
    }
    // First launch ends on Today. With a plan, Screen Time setup opens on top of it first (with the
    // chosen tier) and returns there; without Screen Time, or skipping the questions, Today straight away.
    router.replace('/');
    if (!skipped && canBlock && !screenTime.meta.setUp)
      router.push({ pathname: '/screen-time/setup', params: { tier: p.tier, feel: p.feel.join(','), ex: earnEx, intro: '1' } });
  };

  const next = () => {
    setDir(1);
    if (index === steps.length - 1) finish();
    else setAt(steps[index + 1]);
  };
  const back = () => {
    setDir(-1);
    // Skipped straight to the camera: Back returns to the intro, and the questions count again.
    if (skipped && at === 'access') {
      setSkipped(false);
      setAt(steps[0]);
      return;
    }
    if (index > 0) setAt(steps[index - 1]);
    else if (redo && router.canGoBack()) router.back();
  };
  const skip = () => {
    setDir(1);
    setSkipped(true);
    setAt('access');
  };

  const questions = steps.filter((s) => !NOT_QUESTIONS.includes(s));
  return { redo: !!redo, p, set, safety, setSafety, canBlock, at, index, dir, next, back, skip, questions, qIndex: questions.indexOf(at) };
}
