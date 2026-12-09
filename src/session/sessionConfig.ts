import type { DeepPartial, EngineConfig } from '@/engine/config';
import { mergeConfig } from '@/engine/config';
import { difficultyOverrides } from '@/engine/difficulty';
import type { Settings } from '@/storage/settings';
import { isTimed, viewFor } from '@/engine/exercises';

/** Engine overrides for a set: the level, the exercise and its options (saved with tuning recordings). */
type SetOptions = Pick<Settings, 'difficulty' | 'allowKneeling' | 'exercise' | 'plankTestMode'> &
  Partial<Pick<Settings, 'realPersonCheck' | 'views' | 'backflip'>>;

export function sessionOverrides(s: SetOptions): DeepPartial<EngineConfig> {
  let o = difficultyOverrides(s.difficulty, { allowKneeling: s.allowKneeling, exercise: s.exercise, view: viewFor(s.exercise, s.views) });
  if (isTimed(s.exercise) && s.plankTestMode) o = { ...o, hold: { ...o.hold, endOnBreak: true } };
  if (s.realPersonCheck === false) o = { ...o, reality: { enabled: false } };
  // Testing backflips from a video on a TV: the time limits come off (slow motion, 24 fps sources),
  // and the real-person check, whose whole job is to stop counting a screen, is off too. Such sets
  // never earn screen time (see useSessionController).
  // People in flip videos walk in and go, rarely standing still first, and the phone is often held
  // up to the screen: a quick, loose start and a forgiving phone check.
  if (s.exercise === 'backflip' && s.backflip?.screenTest) {
    o = {
      ...o,
      backflip: { ...o.backflip, screenTest: true, standLeanDeg: 35, standKneeDeg: 130 },
      plank: { ...o.plank, holdMs: 300, maxWobble: 0.35 },
      phone: { ...o.phone, maxPitchDeg: 60, maxRollDeg: 25, maxMotionDegPerSec: 45 },
      reality: { enabled: false },
    };
  }
  return o;
}

/** The full engine config a set runs with. */
export function sessionConfig(s: SetOptions): EngineConfig {
  return mergeConfig(sessionOverrides(s));
}
