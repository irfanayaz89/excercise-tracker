/**
 * When the user last said Rotation Lock is off (in the intro, or before a set). Kept in memory
 * only: a little later, or after a restart, it's worth asking again, but not twice in a row.
 */
let confirmedAt = 0;
const FRESH_MS = 15 * 60 * 1000;

export function confirmRotationOff(now = Date.now()) {
  confirmedAt = now;
}

export function rotationRecentlyConfirmed(now = Date.now()): boolean {
  return confirmedAt > 0 && now - confirmedAt < FRESH_MS;
}
