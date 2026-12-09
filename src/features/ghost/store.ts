import Storage from 'expo-sqlite/kv-store';
import { EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { beats, canRace, parseTrack, type GhostLevel, type GhostTrack } from './ghost';

/** One ghost per exercise and level: racing a Hard set against an Easy one wouldn't be a race. */
const LEVELS: GhostLevel[] = ['easy', 'medium', 'hard'];
const key = (exercise: Exercise, level: GhostLevel) => `ghost.v1.${exercise}.${level}`;

export function getGhost(exercise: Exercise, level: GhostLevel): GhostTrack | null {
  if (!canRace(exercise)) return null;
  try {
    const raw = Storage.getItemSync(key(exercise, level));
    if (!raw) return null;
    const t = parseTrack(JSON.parse(raw));
    // Stored under the wrong key: not this race's ghost.
    return t && t.exercise === exercise && t.level === level ? t : null;
  } catch {
    return null;
  }
}

/** What finishing a set did to the ghost. */
export type GhostOutcome =
  /** The first set at this level: it's the ghost from now on. */
  | { kind: 'first' }
  /** Beat the ghost: this set is the new one. */
  | { kind: 'new-best'; before: GhostTrack }
  /** Didn't beat it: the ghost stays. */
  | { kind: 'kept'; ghost: GhostTrack };

/** Keep the set as the ghost if it's the best yet at its level. Never throws. */
export function offerGhost(track: GhostTrack): GhostOutcome | null {
  try {
    const before = getGhost(track.exercise, track.level);
    if (!beats(track, before)) return before ? { kind: 'kept', ghost: before } : null;
    Storage.setItemSync(key(track.exercise, track.level), JSON.stringify(track));
    return before ? { kind: 'new-best', before } : { kind: 'first' };
  } catch {
    return null;
  }
}

function allKeys(): string[] {
  return (Object.keys(EXERCISES) as Exercise[]).flatMap((e) => LEVELS.map((l) => key(e, l)));
}

/**
 * The set a ghost came from was fixed by hand or deleted: its rep times no longer say what
 * happened, so the ghost goes (the next set at that level becomes the new one).
 */
export function forgetGhostOf(sessionId: string): void {
  for (const k of allKeys()) {
    try {
      const raw = Storage.getItemSync(k);
      if (raw && (JSON.parse(raw) as { sessionId?: unknown }).sessionId === sessionId) Storage.removeItemSync(k);
    } catch {
      // A broken entry is ignored by getGhost anyway.
    }
  }
}

export function clearGhosts(): void {
  for (const k of allKeys()) {
    try {
      Storage.removeItemSync(k);
    } catch {
      // ignore
    }
  }
}

/** Whether any ghost is kept (Settings shows "Forget my ghosts" only then). */
export function hasGhosts(): boolean {
  return allKeys().some((k) => {
    try {
      return Storage.getItemSync(k) !== null;
    } catch {
      return false;
    }
  });
}
