import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { hapticsOn } from './hapticsFlag';

export { hapticsOn, setHapticsOn } from './hapticsFlag';

/**
 * The app's one way to buzz. Screens ask for a feeling (a tap, a pick, a win), never for a raw
 * vibration, so the whole app feels the same and one setting turns it all off.
 *
 * iPhone: the Taptic Engine. It stays silent in Low Power Mode, while the camera runs (so not
 * during a set: the voice coach covers that) and when the user turned system haptics off.
 * Android: the system's own haptic effects (performAndroidHapticsAsync), which follow the phone's
 * touch-feedback setting and need no vibrate permission; plain vibration is only the fallback.
 */

let last = 0;

const ios = Platform.OS === 'ios';
const android = Platform.OS === 'android';

/** Two buzzes closer than this blur into one: the later one is dropped (wins and stamps excepted). */
const GAP_MS = 35;

function fire(run: () => Promise<void>, force = false): void {
  if (!hapticsOn() || !(ios || android)) return;
  const now = Date.now();
  if (!force && now - last < GAP_MS) return;
  last = now;
  run().catch(() => {});
}

const droid = (t: Haptics.AndroidHaptics) => () => Haptics.performAndroidHapticsAsync(t);
const impact = (s: Haptics.ImpactFeedbackStyle) => () => Haptics.impactAsync(s);
const note = (t: Haptics.NotificationFeedbackType) => () => Haptics.notificationAsync(t);

export const haptic = {
  /** A button press. */
  tap: () => fire(android ? droid(Haptics.AndroidHaptics.Virtual_Key) : impact(Haptics.ImpactFeedbackStyle.Light)),
  /** A choice changed: a chip, a tab, a picker step, a card in a hand. */
  select: () => fire(android ? droid(Haptics.AndroidHaptics.Segment_Tick) : () => Haptics.selectionAsync()),
  /** A switch flipped. */
  toggle: (value: boolean) =>
    fire(
      android
        ? droid(value ? Haptics.AndroidHaptics.Toggle_On : Haptics.AndroidHaptics.Toggle_Off)
        : impact(Haptics.ImpactFeedbackStyle.Light),
    ),
  /** A small, steady beat: a countdown second, a metronome. */
  tick: () => fire(android ? droid(Haptics.AndroidHaptics.Clock_Tick) : () => Haptics.selectionAsync()),
  /** Something solid landed: a card flipped over, a sheet snapped open. */
  thud: () => fire(android ? droid(Haptics.AndroidHaptics.Context_Click) : impact(Haptics.ImpactFeedbackStyle.Rigid), true),
  /** A heavy hit: a stamp slammed down. */
  slam: () => fire(android ? droid(Haptics.AndroidHaptics.Long_Press) : impact(Haptics.ImpactFeedbackStyle.Heavy), true),
  /** A long press or drag picked something up. */
  grab: () => fire(android ? droid(Haptics.AndroidHaptics.Drag_Start) : impact(Haptics.ImpactFeedbackStyle.Soft)),
  /** Done and good: time earned, a card won, a skill unlocked, a setting saved. */
  success: () => fire(android ? droid(Haptics.AndroidHaptics.Confirm) : note(Haptics.NotificationFeedbackType.Success), true),
  /** Careful: a soft no (a missed card rule, a limit reached). */
  warning: () => fire(android ? droid(Haptics.AndroidHaptics.Gesture_End) : note(Haptics.NotificationFeedbackType.Warning), true),
  /** It didn't work: a wrong key, a failed save. */
  error: () => fire(android ? droid(Haptics.AndroidHaptics.Reject) : note(Haptics.NotificationFeedbackType.Error), true),
};

const impactOrTick = android ? droid(Haptics.AndroidHaptics.Clock_Tick) : impact(Haptics.ImpactFeedbackStyle.Light);

/** A win worth celebrating: one success, then two light taps as the screen settles. */
export function celebrate(): void {
  haptic.success();
  setTimeout(() => fire(impactOrTick, true), 180);
  setTimeout(() => fire(impactOrTick, true), 300);
}
