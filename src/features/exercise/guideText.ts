import { isTimed, viewFor } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { PLACEMENT } from '@/session/copy';
import { targetFor, type Settings } from '@/storage/settings';

/** The guide's words: where the phone goes, and what counts as a rep (or how the clock runs). */

/** Where the phone goes and what must be in view, in two short sentences. */
export function placementText(exercise: Exercise, s: Settings): string {
  const place = PLACEMENT[s.orientation];
  const easy = s.difficulty === 'easy';
  if (exercise === 'backflip') {
    return 'Portrait, on a tripod or propped up at hip height, 3–5 m away, side-on to you. Keep your whole body in view with room above your head for the jump.';
  }
  if (exercise === 'squat') {
    return `Portrait, upright on the floor or a low shelf, 2–3 m away, side-on to you. ${
      easy ? 'Hips, knees and feet in view is enough.' : 'Keep head to feet in view.'
    }`;
  }
  if (exercise === 'pullup') {
    return 'Portrait, 2–2.5 m from the bar, about waist high (or on the floor, leaning back). Keep the bar, your hands, face and hips in view.';
  }
  if (viewFor(exercise, s.views) === 'front') {
    return 'Upright on the floor 1.2–2 m beyond your hands, facing you. Keep your face, shoulders and both hands in view.';
  }
  const where = exercise === 'sidePlank' ? 'facing you' : 'side-on to you';
  return `${place.how} About ${place.distance} away, ${where}, level with your hips. ${
    easy ? 'Shoulders and hips in view is enough.' : 'Keep head to feet in view.'
  }`;
}

/** What counts (or how the clock runs), in a couple of short sentences. */
export function countsText(exercise: Exercise, s: Settings): string {
  const easy = s.difficulty === 'easy';
  const test = s.plankTestMode && isTimed(exercise) ? ' Test mode: the hold ends at the first real form break.' : '';
  const rest = ' Rest any time; your count is kept.';
  switch (exercise) {
    case 'pushup':
      return (
        (easy
          ? 'Get into position and counting starts. Easy mode just counts.'
          : 'Hold a plank to start. Down to about 90°, then all the way up. Half reps don’t count; form slips are flagged.') + rest
      );
    case 'squat':
      return (
        (easy
          ? 'Stand still, side-on, to start. Bend your knees and stand back up. Easy mode just counts.'
          : 'Stand still, side-on, to start. Down until your thighs are about level, then all the way up. Half squats don’t count; folding forward or bouncing is flagged.') +
        rest
      );
    case 'pullup':
      return (
        (easy
          ? 'Hang still to start. Chin over the bar counts. Easy mode just counts.'
          : 'Hang still to start. Chin over the bar, then back to straight arms. Kips and half reps don’t count; swinging or dropping is flagged.') +
        rest
      );
    case 'crunch':
      return (
        (easy
          ? 'Lie still to start. Curl up a little, then lower. Easy mode just counts.'
          : 'Lie still to start. Curl until your shoulder blades leave the floor, then lower. Half crunches don’t count.') + rest
      );
    case 'backflip':
      return (
        (easy
          ? 'Stand still side-on to start. Flip back and land on your feet. Easy mode just counts landings.'
          : 'Stand still side-on to start. Flip back, land on your feet and stand. Hands or knees down, front flips and handsprings don’t count; deep or stepped landings are flagged.') +
        rest
      );
    case 'plank':
      return 'Get into your plank and the clock starts. It runs while your body stays in one straight line.' + test;
    case 'sidePlank':
      return (
        `Lift your hips facing the phone and the clock starts. Each side is timed on its own${
          targetFor(s, 'sidePlank') > 0 ? `; at ${targetFor(s, 'sidePlank')} s you’ll hear “switch sides”` : ''
        }.` + test
      );
  }
}
