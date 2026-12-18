import type { SessionSummary } from '@/engine/session';
import type { GhostTrack } from '@/features/ghost/ghost';

/** The set that just ended, kept in memory so the summary screen works even if saving failed. */
let last: {
  summary: SessionSummary;
  wallStart: number;
  savedId: string | null;
  /** Demo sets are never saved on purpose; only a real set without an id failed to save. */
  demo?: boolean;
  /**
   * Screen time earned by this set (minutes), whether it reached today's most, and what the next
   * hour of the ladder still takes in this set's exercise ("12 push-ups"; null when none is left).
   */
  /** `note`: a line of its own (the backflip badge or daily limit); `noteOnly`: nothing else to say (a screen test earns nothing). */
  earned?: { minutes: number; capped: boolean; next?: string | null; note?: string | null; noteOnly?: boolean; wait?: string | null; step?: string } | null;
  /** A challenge card played with this set: cards it unlocked and bingo lines it finished. */
  card?: { unlocked: string[]; newLines: number } | null;
  /** Skills this set unlocked (ids, in tree order). */
  skills?: string[];
  /** What the set did against your ghost (shown when the ghost race is on). */
  ghostNote?: string | null;
  /** The set's own figure and rep times, for its proof card and replay (kept in memory only). */
  track?: GhostTrack | null;
  /** The ghost this set raced, for the replay (null: there was none). */
  raced?: GhostTrack | null;
  /** Workout focus: minutes it held (ended with the set), or when a timed focus still ends. */
  focus?: { heldMin: number; continuesUntil: number | null } | null;
} | null = null;

export function setLastSummary(v: typeof last) {
  last = v;
}

export function getLastSummary() {
  return last;
}
