import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';
import { EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { beginWorkout, clearWorkout, type WorkoutPlan } from '@/features/workouts/workout';
import { rotationCopy } from '@/session/copy';
import { confirmRotationOff, rotationRecentlyConfirmed } from '@/session/rotationCheck';
import { targetFor, useSettings } from '@/storage/settings';
import { useTapGuard } from '@/ui/useTapGuard';

/**
 * Starting a set from an exercise's screen: the sets chosen there make a workout, a program's stage
 * is one too, and the guide comes first in guided mode and before anyone's first set of an exercise.
 * A landscape set asks about Rotation Lock first. Both themes' exercise screens use it.
 */
export function useStartSet(exercise: Exercise, firstSet: boolean) {
  const [settings, update] = useSettings();
  const guard = useTapGuard();
  const guided = settings.experience !== 'quick';

  // More than one set (never for backflips) is a workout: each set at the target, with a rest between.
  const sets = exercise === 'backflip' ? 1 : settings.sets;
  const plan: WorkoutPlan | null =
    sets > 1 ? { exercise, targets: Array.from({ length: sets }, () => targetFor(settings, exercise)), restSec: settings.restSec } : null;
  /** The guide shows before the set (not for a demo). */
  const guideFirst = guided || firstSet;

  const go = (demo: boolean, workout: WorkoutPlan | null) => {
    // The set runs with this exercise; the choice is remembered for next time.
    update({ exercise });
    // A new start always replaces a workout left unfinished.
    if (!demo && workout) beginWorkout(workout);
    else clearWorkout();
    if (demo) router.push({ pathname: '/session', params: { demo: '1', ex: exercise } });
    else if (guideFirst) router.push({ pathname: '/guide', params: { ex: exercise } });
    else router.push('/session');
  };

  const start = (demo = false, workout: WorkoutPlan | null = plan) =>
    guard(() => {
      // Landscape only tracks well when the picture turns with the phone: ask first.
      // Pull-ups, squats and backflips always run in portrait.
      if (
        demo ||
        exercise === 'pullup' ||
        EXERCISES[exercise].portraitOnly ||
        settings.orientation !== 'landscape' ||
        !settings.rotationReminder ||
        rotationRecentlyConfirmed()
      ) {
        go(demo, workout);
        return;
      }
      const c = rotationCopy(Platform.OS);
      Alert.alert(c.title, c.body, [
        {
          text: "Don't remind me",
          onPress: () => {
            update({ rotationReminder: false });
            go(false, workout);
          },
        },
        {
          text: c.ok,
          style: 'default',
          isPreferred: true,
          onPress: () => {
            confirmRotationOff();
            go(false, workout);
          },
        },
      ]);
    });

  return { plan, start, guideFirst, guard };
}
