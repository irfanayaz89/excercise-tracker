import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { heldMs, type SessionSnapshot } from '@/engine/session';
import { formatDuration, pauseCopy } from '@/session/copy';
import type { Banner } from '@/session/useSessionController';
import { DepthGauge } from '@/ui/DepthGauge';
import { LineGauge } from '@/ui/LineGauge';
import { Body, Button, Display, Label, Mono } from '@/ui/primitives';
import { StretchNumber } from '@/ui/StretchNumber';
import { Tally } from '@/ui/Tally';
import { move as color, radius, space, type } from '@/ui/theme';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { useSettings } from '@/storage/settings';

/** The giant rep counter column, readable from across a room. */
/**
 * The live number's size in the landscape side column: as big as the screen's height allows, with room
 * left for the label, the tally and Finish under it (a phone on its side is only ~400 points tall).
 */
export function liveSize(screenH: number, scale = 1): number {
  // About 270 points go to the safe areas, the label, the tally, the gaps and Finish; the number's
  // line is a little taller than its size. The floor is low enough that Finish stays on a very short
  // landscape screen (about 310 points tall at Android's largest display size; 64 pushed it off).
  return Math.round(Math.max(40, Math.min(type.liveCount, (screenH - 270) * 0.8)) * scale);
}

export function CountColumn({
  snap,
  repMarks,
  compact,
  screenH = 1000,
  extra,
  setOf,
}: {
  snap: SessionSnapshot;
  repMarks: boolean[];
  compact: boolean;
  /** Screen height, so the number fits in landscape. */
  screenH?: number;
  /** A line under the count (the ghost race). */
  extra?: ReactNode;
  /** Which set of a workout this is, e.g. "Set 2 of 3". */
  setOf?: string | null;
}) {
  const [{ voice }] = useSettings();
  // With a screen reader on and the voice coach off, each rep is read out once. Android: the count
  // is a live region (below). iPhone has no live regions, so it is announced. Doing both on
  // Android read every rep twice (checked with TalkBack).
  useEffect(() => {
    if (voice || snap.reps === 0 || Platform.OS !== 'ios') return;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (on) AccessibilityInfo.announceForAccessibility(String(snap.reps));
    });
  }, [snap.reps, voice]);
  const lastClean = snap.lastRep?.clean ?? true;
  const size = compact ? 120 : liveSize(screenH);

  return (
    // One stop for a screen reader, not four.
    <View
      style={styles.count}
      accessible
      // No running clock in the label: it would change every second and be read again and again.
      accessibilityLabel={`${setOf ? `${setOf}: ` : ''}${snap.reps} ${snap.reps === 1 ? 'rep' : 'reps'}${snap.targetReps ? ` of ${snap.targetReps}` : ''}, ${snap.cleanReps} clean`}
      accessibilityLiveRegion={!voice ? 'polite' : 'none'}
    >
      <Label>{`${setOf ?? 'Reps'}${snap.targetReps ? ` · target ${snap.targetReps}` : ''}`}</Label>
      {/* Each rep squeezes the number and springs it wide again: the screen moves with you. */}
      <StretchNumber value={String(snap.reps)} size={size} color={snap.reps > 0 && !lastClean ? color.cue : color.chalk} bump={snap.reps} />
      <View style={styles.subRow}>
        <Mono tone="chalk2">{`${snap.cleanReps} clean`}</Mono>
        <Mono tone="muted">{formatDuration(snap.elapsedMs)}</Mono>
      </View>
      {extra}
      {/* One row: the latest 30 reps. More rows would push Finish off a short landscape screen. */}
      <Tally reps={repMarks} height={compact ? 22 : 28} maxGroups={6} />
    </View>
  );
}

/**
 * Plank: the giant clock. It shows time in good form, and changes colour with
 * the hold: chalk running, amber slipping, red stopped.
 */
export function TimerColumn({
  snap,
  compact,
  screenH = 1000,
  extra,
  setOf,
}: {
  snap: SessionSnapshot;
  compact: boolean;
  screenH?: number;
  /** A line under the clock (the ghost race). */
  extra?: ReactNode;
  /** Which set of a workout this is, e.g. "Set 2 of 3". */
  setOf?: string | null;
}) {
  const h = snap.hold;
  const goodMs = h?.goodMs ?? 0;
  const target = snap.targetHoldMs;
  const tone = h?.state === 'broken' ? 'fault' : h?.state === 'warning' ? 'cue' : 'chalk';
  const size = compact ? 104 : liveSize(screenH, 0.82);
  const breaks = h?.breaks ?? 0;
  const side = snap.exercise === 'sidePlank';
  const name = EXERCISES[snap.exercise].label;
  const which = `${side && snap.activeSide ? ` · ${snap.activeSide}` : ''}${setOf ? ` · ${setOf.toLowerCase()}` : ''}`;
  const each = side ? ' each' : '';
  return (
    <View
      style={styles.count}
      accessible
      // Ten-second steps: a label that changes every second is read again and again.
      accessibilityLabel={`${name}${which}: ${Math.floor(goodMs / 10_000) * 10} seconds in good form${target ? ` of ${Math.round(target / 1000)}` : ''}, ${
        h?.state === 'broken' ? 'clock stopped' : h?.state === 'warning' ? 'form slipping' : 'good form'
      }`}
    >
      <Label>{target ? `${name}${which} · target ${formatDuration(target)}${each}` : `${name}${which}`}</Label>
      {/* One line whatever the time: the narrower cut of the display face, shrunk if it still won't fit
          (the landscape side bar is about 230 pt wide; "12:30" in the wide cut needs twice that). */}
      <Display
        size={size}
        tone={tone}
        fit
        style={{ fontFamily: 'AnybodyBlack80', fontVariant: ['tabular-nums'] }}
        accessibilityLabel={`${Math.floor(goodMs / 1000)} seconds in good form`}
      >
        {formatDuration(goodMs)}
      </Display>
      {target ? (
        <View style={styles.progress}>
          <View style={[styles.progressFill, { width: `${Math.min(100, (goodMs / target) * 100)}%` }]} />
        </View>
      ) : null}
      <View style={styles.subRow}>
        <Mono tone={h?.state === 'broken' ? 'fault' : h?.state === 'warning' ? 'cue' : 'good'}>
          {h?.state === 'broken' ? 'clock stopped' : h?.state === 'warning' ? 'form slipping' : 'good form'}
        </Mono>
        <Mono tone="muted">{`${h?.variant === 'forearm' ? 'forearm' : side ? 'straight arm' : 'high'} · ${breaks} ${breaks === 1 ? 'break' : 'breaks'}`}</Mono>
      </View>
      {extra}
      {side && (
        <View style={styles.subRow}>
          {(['left', 'right'] as const).map((s) => (
            <Mono key={s} tone={snap.activeSide === s ? 'chalk' : 'muted'}>
              {`${s === 'left' ? 'L' : 'R'} ${snap.holdSides?.[s] !== undefined ? formatDuration(snap.holdSides[s]!) : '–'}${snap.doneSides.includes(s) ? ' ✓' : ''}`}
            </Mono>
          ))}
        </View>
      )}
    </View>
  );
}

/** Plank: the hips meter beside the clock. */
export function LineColumn({ snap, warnAt }: { snap: SessionSnapshot; warnAt: number }) {
  return (
    <View style={styles.depthCol}>
      <LineGauge line={snap.phase === 'counting' ? (snap.hold?.line ?? null) : null} height={200} warnAt={warnAt} />
      {snap.metrics?.bodyLineDeg != null && <Mono tone="muted">{`${Math.round(snap.metrics.bodyLineDeg)}°`}</Mono>}
    </View>
  );
}

/** Big coaching banner after a rep, a miss, or a fault. */
export function CueBanner({ banner, detailed = true }: { banner: Banner | null; detailed?: boolean }) {
  const y = useSharedValue(0);
  const [{ voice }] = useSettings();
  // As with reps: iPhone screen readers ignore live regions, so say the cue when the voice coach is off.
  useEffect(() => {
    if (voice || !banner) return;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (on) AccessibilityInfo.announceForAccessibility(banner.short);
    });
  }, [banner, voice]);
  useEffect(() => {
    if (banner) y.value = withSequence(withTiming(-6, { duration: 80 }), withTiming(0, { duration: 160 }));
  }, [banner, y]);
  const s = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!banner) return null;
  const tone = banner.tone === 'good' ? color.good : banner.tone === 'fault' ? color.fault : color.cue;
  return (
    <Animated.View style={[styles.banner, { borderLeftColor: tone }, s]} accessibilityLiveRegion="polite">
      <Display size={type.liveCue} style={{ color: tone }}>
        {banner.short}
      </Display>
      {detailed && (
        <Body tone="chalk" size={type.detail}>
          {banner.detail}
        </Body>
      )}
    </Animated.View>
  );
}

export function DepthColumn({ snap }: { snap: SessionSnapshot }) {
  return (
    <View style={styles.depthCol}>
      {snap.exercise === 'crunch' ? (
        <DepthGauge depth={snap.phase === 'counting' ? snap.depth : null} height={200} label="Lift" rising />
      ) : snap.exercise === 'backflip' ? (
        // How far round the body has turned in this attempt.
        <DepthGauge depth={snap.phase === 'counting' ? snap.depth : null} height={200} label="Turn" rising />
      ) : snap.exercise === 'squat' ? (
        <>
          <DepthGauge depth={snap.phase === 'counting' ? snap.depth : null} height={200} />
          {snap.metrics?.kneeDeg != null && <Mono tone="muted">{`${Math.round(snap.metrics.kneeDeg)}°`}</Mono>}
        </>
      ) : (
        <>
          <DepthGauge depth={snap.phase === 'counting' ? snap.depth : null} height={200} />
          {snap.metrics?.elbowDeg != null && <Mono tone="muted">{`${Math.round(snap.metrics.elbowDeg)}°`}</Mono>}
        </>
      )}
    </View>
  );
}

export function PausedPanel({ snap, onEnd, confirming = false }: { snap: SessionSnapshot; onEnd: () => void; confirming?: boolean }) {
  const c = pauseCopy(snap.pauseReason ?? 'lost-tracking', snap.exercise);
  const saved = isTimed(snap.exercise) ? `${formatDuration(heldMs(snap))} saved` : `${snap.reps} reps saved`;
  // A screen instead of a person is an alert, not a rest: red, and stays up until a real person is back.
  const notReal = snap.pauseReason === 'not-real';
  return (
    <View style={[styles.paused, notReal && styles.alert]} accessibilityRole={notReal ? 'alert' : undefined}>
      <Label tone={notReal ? 'fault' : 'cue'}>{notReal ? `Not counted · ${saved}` : `Paused · ${saved}`}</Label>
      <Display size={type.liveCue} tone={notReal ? 'fault' : 'chalk'}>
        {c.short}
      </Display>
      <Body tone="muted" style={{ maxWidth: 420 }}>
        {c.detail}
      </Body>
      <View style={styles.hold}>
        <View style={[styles.holdFill, { width: `${Math.round(snap.plankProgress * 100)}%` }]} />
      </View>
      <Button
        label={confirming ? 'Tap again to finish' : 'Finish set'}
        variant="ghost"
        onPress={onEnd}
        style={{ alignSelf: 'flex-start' }}
      />
    </View>
  );
}

/** Live tracking numbers, shown when "Show tracking details" is on. */
export function TrackingDebug({
  snap,
  stats,
}: {
  snap: SessionSnapshot;
  stats: { fps: number; inferenceMs: number; delegate: string; model: string } | null;
}) {
  const m = snap.metrics;
  const f = (v: number | null | undefined, d = 0) => (v == null ? '—' : v.toFixed(d));
  return (
    <View style={styles.debug} pointerEvents="none">
      <Mono size={type.micro} tone="muted">
        {`${stats ? `${stats.fps.toFixed(0)}fps ${stats.inferenceMs.toFixed(0)}ms ${stats.model}/${stats.delegate}` : 'no stats'} · ${snap.phase}/${snap.repPhase ?? '-'} · side ${snap.side ?? '-'}`}
      </Mono>
      <Mono size={type.micro} tone="muted">
        {`elbow ${f(m?.elbowDeg)} line ${f(m?.bodyLineDeg)} hip ${f(m?.hipOffset, 2)} knee ${f(m?.kneeDeg)} tilt ${f(m?.trunkTiltDeg)} sh ${f(m?.shoulderHeight, 2)} vis ${snap.framing.meanVisibility.toFixed(2)}`}
      </Mono>
      {snap.exercise === 'crunch' && (
        <Mono size={type.micro} tone="muted">
          {`lift ${f(m?.trunkLiftDeg)} foot ${f(m?.footRise, 2)} neck ${f(m?.neckDeg)}`}
        </Mono>
      )}
      {snap.hold && (
        <Mono size={type.micro} tone="muted">
          {`hold ${(snap.hold.goodMs / 1000).toFixed(1)}/${(snap.hold.totalMs / 1000).toFixed(1)}s ${snap.hold.state}${snap.hold.fault ? ` (${snap.hold.fault})` : ''} ${snap.hold.variant} stack ${f(m?.elbowStack, 2)} rise ${f(m?.forearmRise, 2)}`}
        </Mono>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // A dark plate behind the count: readable from 2 m even against a bright wall or window.
  count: {
    gap: 6,
    alignItems: 'flex-start',
    alignSelf: 'flex-start',
    backgroundColor: color.scrimStrong,
    borderRadius: radius.lg,
    padding: space.md,
  },
  subRow: { flexDirection: 'row', gap: space.lg, marginBottom: 6 },
  banner: {
    backgroundColor: color.scrimStrong,
    borderLeftWidth: 6,
    borderRadius: radius.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: 2,
    maxWidth: 520,
  },
  depthCol: { alignItems: 'center', gap: space.sm },
  progress: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: color.raised, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: color.vial },
  paused: {
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: color.scrimStrong,
    borderWidth: 1,
    borderColor: color.cue,
    maxWidth: 520,
  },
  alert: { borderColor: color.fault, borderWidth: 2, backgroundColor: color.scrimStrong },
  hold: { height: 8, borderRadius: 4, backgroundColor: color.raised, overflow: 'hidden' },
  holdFill: { height: '100%', backgroundColor: color.vial },
  debug: { position: 'absolute', left: 12, bottom: 8, right: 12, gap: 2 },
});
