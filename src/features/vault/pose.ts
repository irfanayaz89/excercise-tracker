/**
 * Is the phone lying face down? Read from gravity along the axis out of the screen, turned into "how
 * face down" from -1 (face up) to 1 (face down). expo-sensors gives the same sign on both platforms:
 * iOS sends CoreMotion's gravity times g, and Android sends accelerometer − 2 × gravity, which turns
 * Android's reading round to match. Face down reads +9.81 on both.
 *
 * A pose only counts once it has held a moment, and the two thresholds are apart, so a wobble on
 * the desk or a glance while carrying the phone doesn't flip it back and forth.
 */

export type Pose = 'down' | 'up' | 'unknown';

export interface PoseState {
  /** The pose that has held long enough to count. */
  pose: Pose;
  /** What the sensor says right now, and since when. */
  seen: Pose;
  since: number;
}

export const POSE_START: PoseState = { pose: 'unknown', seen: 'unknown', since: 0 };

/** Face down once gravity is this much into the screen (about 30° from flat)… */
const DOWN = 0.86;
/** …and face up again once it is under this (about 55°: picked up, turned, or held). */
const UP = 0.55;
/** How long (ms) a pose must hold before it counts. */
export const POSE_HOLD_MS = 700;
const G = 9.81;

/** How face down the phone is, from gravity's z in m/s² (-1 face up, 1 face down). */
export function downness(z: number): number {
  if (!Number.isFinite(z)) return 0;
  const v = z / G;
  return Math.max(-1, Math.min(1, v));
}

export function nextPose(s: PoseState, down: number, now: number, holdMs = POSE_HOLD_MS): PoseState {
  const seen: Pose = down >= DOWN ? 'down' : down <= UP ? 'up' : s.seen === 'unknown' ? 'up' : s.seen;
  const since = seen === s.seen ? s.since : now;
  const pose = seen !== s.pose && now - since >= holdMs ? seen : s.pose;
  return { pose, seen, since };
}
