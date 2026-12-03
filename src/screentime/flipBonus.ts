import type { SessionSummary } from '@/engine/session';
import { rollDay } from './decide';
import type { Zone } from './time';
import type { DayLog, Grant } from './types';

/** The first landed backflip of the day opens this much bonus time. */
export const FLIP_BONUS_MIN = 60;

export interface FlipBonusInput {
  summary: SessionSummary;
  sessionId: string;
  /** Demo sets and screen-test sets (a video on a TV) never earn the bonus. */
  demo: boolean;
  earningEnabled: boolean;
}

/**
 * The daily backflip bonus: the first set of the day with a landed flip (counted, clean or
 * flagged) adds an hour of earned time on top of what the set earns, once a day. It is kept apart
 * from the ladder (`bonusMin`, a grant with no work in it), so it never prices the next step or
 * swallows the next hour a set earns, and it doesn't count towards the day's most.
 */
export function flipBonus(zone: Zone, logIn: DayLog, input: FlipBonusInput, now: number): { log: DayLog; granted: boolean } {
  const log = rollDay(zone, logIn, now);
  const s = input.summary;
  const landed = s.exercise === 'backflip' && s.totalReps > 0;
  if (!landed || input.demo || !input.earningEnabled || (log.bonusMin ?? 0) > 0) return { log, granted: false };
  const grant: Grant = {
    id: `${input.sessionId}:flip-bonus`,
    at: now,
    minutes: FLIP_BONUS_MIN,
    exercise: 'backflip',
    sessionId: `${input.sessionId}:flip-bonus`,
    pe: 0,
    bonus: 'flip',
  };
  return {
    log: {
      ...log,
      earnedMin: log.earnedMin + FLIP_BONUS_MIN,
      bonusMin: (log.bonusMin ?? 0) + FLIP_BONUS_MIN,
      grants: [...log.grants, grant],
    },
    granted: true,
  };
}
