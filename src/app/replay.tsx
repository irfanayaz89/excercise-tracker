import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { FRAME_MS, ghostAt, raceInsights, type GhostTrack } from '@/features/ghost/ghost';
import { GlowScroll } from '@/features/today/Surfaces';
import { formatDuration } from '@/session/copy';
import { getLastSummary } from '@/session/lastSummary';
import { GhostFigure, boundsOf, type Bounds } from '@/ui/GhostFigure';
import { Atmosphere, usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, Mono } from '@/ui/primitives';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { move, radius, space, type } from '@/ui/theme';

/** A stored set that cannot be shown must not take the app down. */
export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * The set just finished, replayed as stick figures: you against the ghost you raced (or you alone
 * when there was none). Play, pause, scrub to any rep, 1× or 2×, side by side or one over the
 * other, and a few lines on where the race was won or lost. Built from the body points the camera
 * saw during the set: no video is recorded.
 */
export default function ReplayScreen() {
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const data = useMemo(() => {
    const last = getLastSummary();
    const you = last?.track ?? null;
    return you && you.frames.length > 0 ? { you, ghost: last?.raced ?? null } : null;
  }, []);

  const header = (
    <View style={styles.header}>
      <Label tone="vial">Replay</Label>
      <BackPill label="Close" onPress={back} />
    </View>
  );

  if (!data) {
    return (
      <GlowScroll contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]} header={header}>
        <Display size={type.headline}>No replay for this set</Display>
        <Body tone="muted">
          A replay is kept only for the set you just finished, and only while the app stays open. The body wasn’t seen long enough in this
          one to draw it.
        </Body>
        <Button label="Back" onPress={back} />
      </GlowScroll>
    );
  }
  return (
    <GlowScroll contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]} header={header}>
      <Player you={data.you} ghost={data.ghost} />
    </GlowScroll>
  );
}

function Player({ you, ghost }: { you: GhostTrack; ghost: GhostTrack | null }) {
  const timed = isTimed(you.exercise);
  const total = Math.max(you.activeMs, ghost?.activeMs ?? 0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [overlay, setOverlay] = useState(false);
  const [stageW, setStageW] = useState(0);

  // Playback: real time × speed; stops at the end. The clock lives in the ref and every change goes
  // through it: synced from state after each render instead, frames that came before the render
  // read a stale time and lost theirs (replay ran at about half speed on a slower Android phone).
  const tRef = useRef(0);
  const seek = (v: number) => {
    tRef.current = v;
    setT(v);
  };
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const step = () => {
      const now = performance.now();
      const next = Math.min(total, tRef.current + (now - last) * speed);
      last = now;
      tRef.current = next;
      setT(next);
      if (next >= total) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, total]);

  const youB = useMemo(() => boundsOf(you.frames, you.aspect), [you]);
  const ghostB = useMemo(() => (ghost ? boundsOf(ghost.frames, ghost.aspect) : null), [ghost]);
  const insights = useMemo(() => (ghost ? raceInsights(you, ghost) : []), [you, ghost]);

  const unit = EXERCISES[you.exercise].unit;
  const score = (tr: GhostTrack) => {
    const n = ghostAt(tr, t);
    return timed ? formatDuration(n.heldMs) : String(n.reps);
  };
  const play = () => {
    // From the end, play starts over.
    if (t >= total) seek(0);
    setPlaying(true);
  };

  const boxH = Math.round((stageW > 0 ? stageW : 320) * (overlay || !ghost ? 0.5 : 0.42));
  return (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: space.xs }}>
        <Display size={type.headline}>{ghost ? 'You vs your ghost' : 'Your set'}</Display>
        <Body tone="muted" size={type.note}>
          {ghost
            ? `Your ghost is your best ${EXERCISES[you.exercise].label.toLowerCase()} set at this level. Drawn from body points: no video was recorded.`
            : 'Drawn from the body points the camera saw: no video was recorded. Your next set at this level races this one.'}
        </Body>
      </View>

      {/* The stage keeps the workout's dark colours, like the set itself. */}
      <Atmosphere palette={move}>
        <View
          style={[styles.stage, { backgroundColor: move.ground, borderColor: move.line }]}
          onLayout={(e: LayoutChangeEvent) => setStageW(e.nativeEvent.layout.width - space.lg * 2)}
        >
          {ghost && overlay ? (
            <Lane
              label={`You ${score(you)} · Ghost ${score(ghost)}`}
              size={{ w: stageW, h: boxH }}
              layers={[
                { track: ghost, bounds: ghostB, t, role: 'ghost' },
                { track: you, bounds: youB, t, role: 'you' },
              ]}
            />
          ) : (
            <>
              <Lane label={`You · ${score(you)}`} size={{ w: stageW, h: boxH }} layers={[{ track: you, bounds: youB, t, role: 'you' }]} />
              {ghost && (
                <Lane
                  label={`Ghost · ${score(ghost)}`}
                  size={{ w: stageW, h: boxH }}
                  layers={[{ track: ghost, bounds: ghostB, t, role: 'ghost' }]}
                />
              )}
            </>
          )}
          <Scrubber
            t={t}
            total={total}
            you={you}
            ghost={ghost}
            onSeek={(v) => {
              setPlaying(false);
              seek(v);
            }}
          />
          <View style={styles.times}>
            <Mono tone="chalk2" size={type.small}>
              {formatDuration(t)}
            </Mono>
            <Mono tone="muted" size={type.small}>
              {formatDuration(total)}
            </Mono>
          </View>
        </View>
      </Atmosphere>

      <View style={styles.controls}>
        <Button
          label={playing ? 'Pause' : t >= total ? 'Play again' : 'Play'}
          size="lg"
          onPress={playing ? () => setPlaying(false) : play}
          style={{ flex: 1 }}
        />
      </View>
      <View style={styles.chips}>
        <Chip label="1×" selected={speed === 1} onPress={() => setSpeed(1)} accessibilityLabel="Normal speed" />
        <Chip label="2×" selected={speed === 2} onPress={() => setSpeed(2)} accessibilityLabel="Double speed" />
        {ghost && (
          <>
            <Chip label="Side by side" selected={!overlay} onPress={() => setOverlay(false)} />
            <Chip label="Overlay" selected={overlay} onPress={() => setOverlay(true)} />
          </>
        )}
      </View>

      {insights.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Label tone="vial">How the race went</Label>
          {insights.map((line) => (
            <Body key={line} size={type.detail}>
              {line}
            </Body>
          ))}
        </View>
      )}
      {!timed && (you.clean ?? []).some((c) => !c) && !ghost && (
        <Body tone="muted" size={type.note}>{`Flagged ${unit} show in amber.`}</Body>
      )}
    </View>
  );
}

interface Layer {
  track: GhostTrack;
  bounds: Bounds | null;
  t: number;
  role: 'you' | 'ghost';
}

/** One box of the stage: one figure, or the ghost behind you. */
function Lane({ label, size, layers }: { label: string; size: { w: number; h: number }; layers: Layer[] }) {
  const c = usePalette();
  return (
    <View style={{ gap: space.xs }}>
      <Mono tone="chalk2" size={type.small} accessibilityLiveRegion="none">
        {label}
      </Mono>
      <View style={[styles.lane, { height: size.h, backgroundColor: c.surface }]} accessible={false}>
        {size.w > 0 &&
          layers.map((l) => {
            const frame = frameAt(l.track, l.t);
            if (!frame || !l.bounds) return null;
            const done = l.t >= l.track.activeMs;
            const tint = l.role === 'ghost' ? c.vial : flaggedAt(l.track, l.t) ? c.cue : c.chalk;
            return (
              <View
                key={l.role}
                style={[StyleSheet.absoluteFill, { opacity: (l.role === 'ghost' && layers.length > 1 ? 0.55 : 1) * (done ? 0.4 : 1) }]}
              >
                <GhostFigure
                  frame={frame}
                  chain={l.track.chain}
                  aspect={l.track.aspect}
                  bounds={l.bounds}
                  size={size}
                  color={tint}
                  strokeWidth={4}
                />
              </View>
            );
          })}
      </View>
    </View>
  );
}

/** The figure at `t`, or the last one seen when the set (or its three minutes of figure) is over. */
function frameAt(tr: GhostTrack, t: number): number[] | null {
  const frames = tr.frames;
  for (let i = Math.min(frames.length - 1, Math.floor(t / FRAME_MS)); i >= 0; i--) {
    if (frames[i].length) return frames[i];
    if (Math.floor(t / FRAME_MS) - i > 10) break;
  }
  return null;
}

/** The rep in progress at `t` was flagged (rep sets that recorded it). */
function flaggedAt(tr: GhostTrack, t: number): boolean {
  if (!tr.clean) return false;
  const i = tr.reps.findIndex((r) => r >= t);
  return i >= 0 && tr.clean[i] === false;
}

/** A track to scrub along, with a tick at each of your reps (and the ghost's, fainter). */
function Scrubber({
  t,
  total,
  you,
  ghost,
  onSeek,
}: {
  t: number;
  total: number;
  you: GhostTrack;
  ghost: GhostTrack | null;
  onSeek: (t: number) => void;
}) {
  const c = usePalette();
  const [w, setW] = useState(0);
  const seek = (e: GestureResponderEvent) => {
    if (w > 0) onSeek(Math.max(0, Math.min(total, (e.nativeEvent.locationX / w) * total)));
  };
  const pct = (ms: number) => `${(Math.min(total, ms) / Math.max(1, total)) * 100}%` as const;
  return (
    <View
      style={styles.scrub}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={seek}
      onResponderMove={seek}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Replay position"
      accessibilityValue={{ text: `${formatDuration(t)} of ${formatDuration(total)}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onSeek(Math.max(0, Math.min(total, t + (e.nativeEvent.actionName === 'increment' ? 2000 : -2000))))}
    >
      <View style={[styles.rail, { backgroundColor: c.line }]} />
      <View style={[styles.rail, { width: pct(t), backgroundColor: c.vial }]} />
      {ghost?.reps.map((r, i) => (
        <View key={`g${i}`} style={[styles.tick, styles.tickGhost, { left: pct(r), backgroundColor: c.vial }]} />
      ))}
      {you.reps.map((r, i) => (
        <View key={`y${i}`} style={[styles.tick, { left: pct(r), backgroundColor: you.clean?.[i] === false ? c.cue : c.chalk }]} />
      ))}
      <View style={[styles.thumb, { left: pct(t), backgroundColor: c.chalk, borderColor: c.ground }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stage: { padding: space.lg, gap: space.md, borderRadius: radius.lg, borderWidth: 1 },
  lane: { borderRadius: radius.md, overflow: 'hidden' },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -space.xs },
  controls: { flexDirection: 'row', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // A tall touch area around a thin rail: easy to grab with a thumb.
  scrub: { height: 44, justifyContent: 'center' },
  rail: { position: 'absolute', left: 0, height: 4, borderRadius: 2, width: '100%' },
  tick: { position: 'absolute', width: 2, height: 14, marginLeft: -1, top: 15 },
  tickGhost: { height: 8, top: 6, opacity: 0.7 },
  thumb: { position: 'absolute', width: 20, height: 20, marginLeft: -10, borderRadius: 10, borderWidth: 3, top: 12 },
});
