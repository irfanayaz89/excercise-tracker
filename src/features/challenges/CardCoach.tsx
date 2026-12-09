import { useEffect, useRef } from 'react';
import { useSnapshot } from '@/session/snapshotStore';
import type { Controller } from '@/session/useSessionController';
import { EXERCISES } from '@/engine/exercises';
import { BEAT_MS, beatWord, cardName, clockSeconds, slowRule, type CardId } from './cards';
import type { Armed } from './store';

/** The card's rule in a few words, for the set screen's small line ("Slow 5: 3 s down"). */
export function cardHudLine(a: Armed): string {
  const short: Record<CardId, string> = {
    basic: '',
    slow: `${slowRule(a.exercise).ms / 1000} s ${a.exercise === 'crunch' || a.exercise === 'pullup' ? 'up' : 'down'}`,
    perfect: 'all clean',
    deep: a.exercise === 'squat' ? 'below level' : 'go deep',
    clock: `${clockSeconds(a.n, a.exercise)} s`,
    beat: `${beatWord(a.exercise).toLowerCase()} on the beat`,
    plank: 'straight line',
    night: 'calm and steady',
  };
  const s = short[a.card];
  const name = cardName(a.card, a.n, a.exercise);
  return s ? `${name}: ${s}` : name;
}

/** What the voice says as counting starts: the rule, once, in plain words. */
function openingLine(a: Armed): string {
  switch (a.card) {
    case 'slow':
      return slowRule(a.exercise).voice;
    case 'perfect':
      return 'Every rep in good form.';
    case 'deep':
      return a.exercise === 'squat' ? 'Thighs below level.' : 'Elbows past a right angle.';
    case 'clock':
      return `${a.n} ${EXERCISES[a.exercise].unit} in ${clockSeconds(a.n, a.exercise)} seconds. The clock starts with your first rep.`;
    case 'beat':
      return a.exercise === 'crunch' ? 'Curl up on each beat.' : 'Go down on each beat.';
    case 'plank':
    case 'night':
      return a.exercise === 'sidePlank' ? 'Keep a straight line, on each side.' : 'Keep a straight line.';
    default:
      return '';
  }
}

/**
 * The card's voice during a set: its rule as counting starts, "slower" after a rushed rep on a
 * Slow card, the beat on an On the beat card, and the time left on Beat the clock. It draws
 * nothing: the phone is on the floor, so the voice is how the card reaches you.
 */
export function CardCoach({ ctrl, card }: { ctrl: Controller; card: Armed }) {
  const snap = useSnapshot(ctrl.store);
  const counting = snap.phase === 'counting';
  const opened = useRef(false);
  const lastRep = useRef(0);
  const clockStarted = useRef(false);
  const say = ctrl.say;

  useEffect(() => {
    if (!counting || opened.current) return;
    opened.current = true;
    const line = openingLine(card);
    if (line) say(line);
  }, [counting, card, say]);

  // After each rep: a rushed one on a Slow card gets "slower".
  const reps = snap.reps;
  const rep = snap.lastRep;
  useEffect(() => {
    if (reps <= lastRep.current || !rep) return;
    lastRep.current = reps;
    const slow = slowRule(card.exercise);
    if (card.card === 'slow' && reps < card.n && rep.bottomT - rep.startT < slow.ms)
      say(card.exercise === 'crunch' || card.exercise === 'pullup' ? 'Slower on the way up.' : 'Slower on the way down.');
  }, [reps, rep, card, say]);

  // On the beat: a spoken beat while counting, until the card's reps are done.
  const beatOn = card.card === 'beat' && counting && reps < card.n;
  useEffect(() => {
    if (!beatOn) return;
    const word = beatWord(card.exercise);
    const id = setInterval(() => say(word), BEAT_MS);
    return () => clearInterval(id);
  }, [beatOn, say, card.exercise]);

  // Beat the clock: the clock starts with the first rep; the voice calls ten and five seconds left.
  // (Kept apart from the effect: a new rep must not cancel the calls already set.)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    if (card.card !== 'clock' || reps < 1 || clockStarted.current) return;
    clockStarted.current = true;
    const total = clockSeconds(card.n, card.exercise) * 1000;
    const since = rep ? Math.max(0, rep.endT - rep.startT) : 0;
    for (const [left, line] of [
      [10_000, 'Ten seconds left.'],
      [5000, 'Five seconds.'],
    ] as const) {
      const wait = total - left - since;
      if (wait > 0) timers.current.push(setTimeout(() => say(line), wait));
    }
  }, [card, reps, rep, say]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  return null;
}
