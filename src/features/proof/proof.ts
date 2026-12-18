import { isTimed } from '@/engine/exercises';
import type { SessionSummary } from '@/engine/session';
import { countsForSkills } from '@/features/skills/skills';

/**
 * Proof cards: a set as an image to share, with only what the camera can stand behind. Each fact
 * on the card is true of this set; anything that weakens it (a count fixed by hand, Easy's missing
 * form checks, the real-person check off or tripped) is said on the card, not left out. "Verified"
 * is earned only when nothing weakens it.
 */

export type ProofBlock = { ok: true } | { ok: false; reason: string };

/** Whether this set can become a proof card at all, and if not, why (shown instead of the button). */
export function proofBlock(s: SessionSummary, opts: { saved: boolean; demo: boolean }): ProofBlock {
  const ex = s.exercise ?? 'pushup';
  if (opts.demo) return { ok: false, reason: 'Demo sets can’t be shared as proof: nobody did them.' };
  if (!opts.saved) return { ok: false, reason: 'Only saved sets can be shared as proof.' };
  // Store rules: nothing in the app may dare people into backflips (docs/BACKFLIP_STORE_REVIEW.md).
  if (ex === 'backflip') return { ok: false, reason: 'Backflips aren’t shared as proof cards.' };
  if (s.screenTest) return { ok: false, reason: 'A screen test counts a video, so it can’t be proof.' };
  const nothing = isTimed(ex) ? (s.hold?.goodMs ?? 0) < 1000 : s.totalReps <= 0;
  if (nothing) return { ok: false, reason: 'Nothing was counted in this set.' };
  return { ok: true };
}

export interface ProofFact {
  text: string;
  /** true: it holds; false: a caveat the card states plainly. */
  ok: boolean;
}

export interface Proof {
  verified: boolean;
  facts: ProofFact[];
}

const LEVEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** `os`: the phone the set was done on (proof cards never leave it), for what its check could see. */
export function proofOf(s: SessionSummary, os = 'ios'): Proof {
  const ex = s.exercise ?? 'pushup';
  const timed = isTimed(ex);
  const facts: ProofFact[] = [];
  const fixed = s.counted !== undefined;
  if (timed) facts.push({ text: 'Timed by the camera, second by second', ok: true });
  else if (fixed) facts.push({ text: `Count fixed by hand (the camera counted ${s.counted!.total})`, ok: false });
  else facts.push({ text: 'Counted by the camera, rep by rep', ok: true });

  const level = s.difficulty ? LEVEL[s.difficulty] : undefined;
  if (s.difficulty === 'easy') facts.push({ text: 'Easy: counted without form checks', ok: false });
  else if (level) facts.push({ text: `Form checked on ${level}`, ok: true });

  if (s.kneesAllowed && !timed && ex === 'pushup' && s.difficulty !== 'easy') facts.push({ text: 'Knee push-ups allowed', ok: false });
  else if (s.kneesAllowed && timed && s.difficulty !== 'easy') facts.push({ text: 'Knee planks allowed', ok: false });

  const flags = s.realityFlags ?? 0;
  if (flags > 0) facts.push({ text: `Paused ${flags === 1 ? 'once' : `${flags} times`}: it looked like a screen`, ok: false });
  // Android has no depth reading, so its check is the motion test alone: the card says exactly that.
  else if (s.realCheck === true)
    facts.push({ text: os === 'android' ? 'Real-person check on: motion test (no depth)' : 'Real-person check on', ok: true });
  else if (s.realCheck === false) facts.push({ text: 'Real-person check off', ok: false });

  const verified = !fixed && countsForSkills(s) && s.realCheck === true && flags === 0;
  return { verified, facts };
}
