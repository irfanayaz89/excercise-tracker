import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { heldMs } from '@/engine/session';
import { formatDuration } from '@/session/copy';
import { useSnapshot } from '@/session/snapshotStore';
import type { Controller } from '@/session/useSessionController';
import { Mono } from '@/ui/primitives';
import { move as color, type } from '@/ui/theme';
import { ghostAt, NEW_CUES, raceCue, raceLine, raceState, type GhostTrack } from './ghost';

/**
 * The ghost race while you work: the phone is 1.5–3 m away, so it's heard and seen as a colour,
 * not read. The voice says the race at the moments that matter, the screen's edge glows green
 * while you're ahead and amber while clearly behind, and the big counter carries one line
 * ("Ghost 14 · 2 behind") for a glance. Every exercise races (reps, or time in good form for
 * planks); backflips never do.
 */

/** Where the race stands now, re-read a few times a second while counting (paused, the ghost waits). */
function useRace(ctrl: Controller, ghost: GhostTrack, hz: number) {
  const snap = useSnapshot(ctrl.store);
  const counting = snap.phase === 'counting';
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000 / hz);
    return () => clearInterval(t);
  }, [counting, hz]);
  const now = ghostAt(ghost, ctrl.activeMs());
  const you = { reps: snap.reps, heldMs: heldMs(snap) };
  return { snap, counting, now, you };
}

/** Speaks the race and draws the edge colour. Mounted while the set counts or is paused. */
export function GhostRace({ ctrl, ghost }: { ctrl: Controller; ghost: GhostTrack }) {
  const { counting, now, you } = useRace(ctrl, ghost, 4);
  const r = raceState(ghost, now, you);
  const timed = isTimed(ghost.exercise);
  const cues = useRef(NEW_CUES);
  const { say, celebrate } = ctrl;
  const unit = EXERCISES[ghost.exercise].unit;

  // The words: at most one line every few seconds. With reps, right after one is counted: the rep
  // number is spoken then, and the next rep's number would cut a race line said any later.
  const lastReps = useRef(you.reps);
  useEffect(() => {
    if (!counting) return;
    const justCounted = you.reps !== lastReps.current;
    lastReps.current = you.reps;
    if (!timed && cues.current.started && !justCounted) return;
    const res = raceCue(ghost, now, you, cues.current, performance.now(), unit);
    cues.current = res.st;
    if (res.text) say(res.text);
  });

  // Passing the ghost's final score: once, with the banner, the voice and a success tap.
  const marked = useRef(false);
  const beaten = r.state === 'beaten';
  useEffect(() => {
    if (!beaten || marked.current) return;
    marked.current = true;
    const best = timed ? formatDuration(ghost.heldMs) : `${ghost.totalReps} ${unit}`;
    celebrate({ short: 'New best', detail: `Past your ghost: ${best}.`, say: 'New best!' });
  }, [beaten, celebrate, ghost, timed, unit]);

  // The colour: green ahead (and past it), amber clearly behind, nothing when it's close.
  const behind = r.state === 'behind' && r.gap >= (timed ? 3000 : 2);
  const edge = !counting ? null : r.state === 'ahead' || beaten ? color.good : behind ? color.cue : null;
  if (!edge) return null;
  return <View style={[StyleSheet.absoluteFill, styles.edge, { borderColor: edge }]} pointerEvents="none" />;
}

/** One line under the big count: the ghost's score now, and the gap. */
export function GhostCountLine({ ctrl, ghost }: { ctrl: Controller; ghost: GhostTrack }) {
  const { now, you } = useRace(ctrl, ghost, 4);
  const line = raceLine(ghost, now, you);
  const score = isTimed(ghost.exercise) ? formatDuration(now.heldMs) : String(now.reps);
  const tone = line.tone === 'good' ? color.good : line.tone === 'cue' ? color.cue : color.chalk2;
  return (
    <View
      style={styles.line}
      accessible
      // Not a live region: the race is spoken by the voice coach and the banner.
      accessibilityLabel={`Ghost ${score}. ${line.text}.`}
    >
      <Mono tone="vial" size={type.caption} maxFontSizeMultiplier={1.3}>{`Ghost ${score}`}</Mono>
      <Mono size={type.caption} style={{ color: tone, flexShrink: 1 }} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {line.text}
      </Mono>
    </View>
  );
}

const styles = StyleSheet.create({
  // Thick enough to see from across the room, at the very edge so it never covers the counter.
  edge: { borderWidth: 10, opacity: 0.9 },
  line: { flexDirection: 'row', gap: 10, alignItems: 'baseline', marginBottom: 6 },
});
