import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { DotTime, useTime } from '@/features/living/dots';
import { LightField } from '@/features/living/LightField';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { VAULT_MINUTES } from '@/screentime/focus';
import { endFocusNow, getScreenTime, startVaultNow, syncScreenTime } from '@/screentime/store';
import { useSettings } from '@/storage/settings';
import { haptic } from '@/ui/haptics';
import { formatClock } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { Button } from '@/ui/primitives';
import { useBottomPad, useTopPad } from '@/ui/StepChrome';
import { space } from '@/ui/theme';
import { kindFor } from './phoneModel';
import type { Pose } from './pose';
import { cancelEndNote, loadPrefs, loadRun, planEndNote, savePrefs, saveRun, timesText, type VaultPrefs, type VaultRun } from './session';
import * as sound from './sound';
import { CALM_SOUNDS, FOCUS_SOUNDS, SOUND_LABEL, type SoundName } from './sound';
import { useFaceDown } from './useFaceDown';
import { PHASE, VaultPhone, type Phase, type VaultMotion } from './VaultPhone';

/**
 * The Vault: a block of focused work with the phone face down. Pick a length and a sound, turn it
 * over; the phone's lock screen in dots is pulled into the camera, the phone turns, and the vault
 * starts once the real phone is lying face down. While it lies there the screen stays dark (nothing
 * is drawn), the sound plays on and the blocked apps stay locked. Picking it up shows how far you
 * are and leaves an amber tick; at the end it buzzes, rings a bowl and turns face up.
 */

const HOLD_MS = 1500;
const CONFIRM_S = 5;
/** Two pick-ups closer than this are one (the sensor and coming back to the app can both see it). */
const PICK_GAP_MS = 5000;

const pad = (n: number) => String(n).padStart(2, '0');
/** A vault that ended over an hour ago, with this screen closed, isn't shown ending again. */
const STALE_MS = 60 * 60_000;

/** The saved vault, if it is still running or ended only a little while ago. */
function freshRun(): VaultRun | null {
  const r = loadRun();
  if (r && Date.now() - r.until > STALE_MS) {
    saveRun(null);
    return null;
  }
  return r;
}
/** A time the way the rest of the app writes it (15:42). */
const clockOf = (ms: number) => formatClock(deviceZone, ms, Date.now());
/** The lock screen's clock in digits only ("9:41"), as the dot font draws it. */
// The dotted lock screen shows the phone's own clock, as a real lock screen would.
const lockClock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/[^\d:]/g, '');

type Mode = 'standard' | 'strict' | 'key' | 'none';

/** What the vault does to the blocked apps right now, from the screen-time settings. */
function lockMode(): Mode {
  const s = getScreenTime();
  if (!s.meta.setUp || s.availability === 'unsupported') return 'none';
  if (s.focus?.kind === 'key' && s.focus.until > Date.now()) return 'key';
  const r = s.rules;
  return r.strictness === 'strict' && (r.strictUntil == null || r.strictUntil > Date.now()) ? 'strict' : 'standard';
}

const LIGHT: Record<Phase, { spot: number; low: number; tint: { dawn?: number; cool?: number; glow?: number } }> = {
  idle: { spot: 0.8, low: 0, tint: {} },
  seal: { spot: 0.82, low: 0.5, tint: { glow: -0.1 } },
  run: { spot: 0.86, low: 1, tint: { glow: -0.3 } },
  confirm: { spot: 0.86, low: 0.8, tint: { glow: -0.25 } },
  done: { spot: 0.72, low: 0, tint: { glow: 0.2 } },
  ended: { spot: 0.8, low: 0.2, tint: {} },
};

export function Vault() {
  const [awake, setAwake] = useState(true);
  const [phase, setPhase] = useState<Phase>(() => (freshRun() ? 'run' : 'idle'));
  const warm = useSharedValue(0);
  const light = LIGHT[phase];
  return (
    <View style={styles.fill}>
      <LightField active={awake} spot={light.spot} low={light.low} tint={light.tint} warm={warm} />
      <DotTime active={awake} fps={120}>
        <VaultScreen onAwake={setAwake} onPhase={setPhase} warm={warm} />
      </DotTime>
    </View>
  );
}

function VaultScreen({
  onAwake,
  onPhase,
  warm,
}: {
  onAwake: (on: boolean) => void;
  onPhase: (p: Phase) => void;
  warm: SharedValue<number>;
}) {
  const { width, height } = useWindowDimensions();
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const reduce = useReducedMotion();
  const [settings] = useSettings();
  const t = useTime();
  const kind = kindFor(Platform.OS, (Platform.constants as { Manufacturer?: string }).Manufacturer);

  const [prefs, setPrefs] = useState<VaultPrefs>(loadPrefs);
  const [run, setRun] = useState<VaultRun | null>(freshRun);
  const [phase, setPhaseState] = useState<Phase>(() => (run ? (Date.now() >= run.until ? 'done' : 'run') : 'idle'));
  const [mode, setMode] = useState<Mode>(lockMode);
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState(false);
  const [count, setCount] = useState(CONFIRM_S);
  const [revealUntil, setRevealUntil] = useState(0);
  const [endedMin, setEndedMin] = useState(0);
  const [down, setDown] = useState(false);
  const [noSensor, setNoSensor] = useState(false);
  const [sealCap, setSealCap] = useState(false);
  const [lastTouch, setLastTouch] = useState(() => Date.now());

  const m: VaultMotion = {
    phase: useSharedValue<number>(PHASE[phase]),
    since: useSharedValue(-99),
    downAt: useSharedValue(-99),
    pickAt: useSharedValue(-99),
    used: useSharedValue(0),
    waveAt: useSharedValue(-99),
    pickups: useSharedValue(run?.pickups ?? 0),
    up: useSharedValue(run && !run.faceUp ? 1 : 0),
    tilt: useSharedValue(0),
  };
  const hold = useSharedValue(0);
  const lastPick = useRef(0);
  const bedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quarter = useRef(-1);
  const wasDown = useRef(false);

  const live = phase === 'seal' || phase === 'run' || phase === 'confirm';

  /** Moves to `p`, and starts the picture's timing for it on the same frame. */
  const go = useCallback(
    (p: Phase) => {
      setPhaseState(p);
      onPhase(p);
      const code = PHASE[p];
      runOnUI(() => {
        'worklet';
        m.phase.value = code;
        m.since.value = t.value;
      })();
    },
    // The shared values never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onPhase, t],
  );
  /** Marks a moment on the picture's clock (the ripple, a pick-up, a wave). */
  const mark = useCallback(
    (sv: SharedValue<number>) =>
      runOnUI(() => {
        'worklet';
        sv.value = t.value;
      })(),
    [t],
  );

  const updatePrefs = (p: Partial<VaultPrefs>) =>
    setPrefs((old) => {
      const next = { ...old, ...p };
      savePrefs(next);
      return next;
    });

  const close = () => (router.canGoBack() ? router.back() : router.replace('/screen-time'));

  // ─── starting ──────────────────────────────────────────────────────────────────────────────────

  const seal = () => {
    setMode(lockMode());
    setSealCap(false);
    setNoSensor(false);
    // With Silence chosen the phone's own music can carry on; a vault sound takes the speaker.
    if (prefs.sound !== 'silence') void sound.beginSession();
    sound.tone('seal', 0.8);
    go('seal');
    if (bedTimer.current) clearTimeout(bedTimer.current);
    if (prefs.sound !== 'silence') bedTimer.current = setTimeout(() => sound.play(prefs.sound, 7), 1400);
  };

  const unseal = () => {
    if (bedTimer.current) clearTimeout(bedTimer.current);
    sound.stop(0.8);
    void sound.endSession();
    go('idle');
  };

  /** The vault starts: face down (the sensor saw it), or face up on purpose. */
  const begin = useCallback(
    (faceUp: boolean) => {
      const at = Date.now();
      const focus = startVaultNow(prefs.minutes, at);
      const r: VaultRun = {
        startedAt: at,
        until: at + prefs.minutes * 60_000,
        minutes: prefs.minutes,
        pickups: 0,
        locked: !!focus,
        faceUp,
      };
      setRun(r);
      saveRun(r);
      setNow(at);
      quarter.current = 0;
      m.pickups.set(0);
      m.up.set(0);
      m.used.set(0);
      setDown(!faceUp);
      wasDown.current = !faceUp;
      if (!faceUp) {
        sound.tone('down');
        haptic.thud();
      }
      mark(m.downAt);
      go('run');
      void planEndNote(r.until, r.minutes, r.locked, prefs.sound !== 'silence');
      AccessibilityInfo.announceForAccessibility(`Vault started. ${prefs.minutes} minutes.`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.minutes, prefs.sound, go, mark],
  );

  // ─── the phone in the hand ────────────────────────────────────────────────────────────────────

  const pickedUp = useCallback(() => {
    if (!run || Date.now() - lastPick.current < PICK_GAP_MS) return;
    lastPick.current = Date.now();
    const r = { ...run, pickups: run.pickups + 1 };
    setRun(r);
    saveRun(r);
    m.pickups.set(r.pickups);
    m.up.set(1);
    mark(m.pickAt);
    setDown(false);
    setLastTouch(Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, mark]);

  const laidDown = useCallback(() => {
    m.up.set(0);
    setDown(true);
    mark(m.downAt);
    sound.tone('down', 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mark]);

  const onPose = (p: Pose) => {
    if (phase === 'seal' && p === 'down') return begin(false);
    if (phase !== 'run' && phase !== 'confirm') return;
    if (p === 'down') {
      wasDown.current = true;
      if (phase === 'run') laidDown();
    } else if (p === 'up' && wasDown.current) {
      wasDown.current = false;
      pickedUp();
    }
  };
  const { sensing } = useFaceDown(live, onPose);

  // Without a motion sensor (a simulator, a few phones) the vault can't tell it's face down: say so, and start by hand.
  useEffect(() => {
    if (phase !== 'seal') return;
    const a = setTimeout(() => setSealCap(true), reduce ? 0 : 2700);
    const b = setTimeout(() => setNoSensor(true), 2700);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [phase, reduce]);

  // Coming back to the app during a vault means the phone was picked up.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      setNow(Date.now());
      setMode(lockMode());
      if ((phase === 'run' || phase === 'confirm') && wasDown.current) {
        wasDown.current = false;
        pickedUp();
      }
    });
    return () => sub.remove();
  }, [phase, pickedUp]);

  // ─── time ─────────────────────────────────────────────────────────────────────────────────────

  const complete = useCallback(() => {
    setSheet(false);
    setDown(false);
    m.up.set(0);
    go('done');
    sound.stop(10);
    void cancelEndNote();
    // The bowl rings first (it may ring with the screen off), then the phone's audio goes back to normal.
    setTimeout(() => sound.tone('done'), 1800);
    setTimeout(() => void sound.endSession(), 15_000);
    haptic.slam();
    setTimeout(() => haptic.slam(), 750);
    if (!reduce)
      setTimeout(
        () =>
          warm.set(withSequence(withTiming(0.8, { duration: 600 }), withTiming(0, { duration: 2600, easing: Easing.out(Easing.quad) }))),
        3000,
      );
    saveRun(null);
    syncScreenTime();
    AccessibilityInfo.announceForAccessibility('Vault done.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, reduce]);

  useEffect(() => {
    if (!run || (phase !== 'run' && phase !== 'confirm')) return;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      if (at >= run.until) return complete();
      const f = (at - run.startedAt) / (run.until - run.startedAt);
      m.used.set(f);
      const q = Math.floor(f * 4);
      if (q !== quarter.current) {
        if (quarter.current >= 0 && q > quarter.current) mark(m.waveAt);
        quarter.current = q;
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, phase, complete, mark]);

  // A vault found running on opening: carry on, with the sound back.
  useEffect(() => {
    if (!run) return;
    if (Date.now() >= run.until) {
      // It ended while the screen was away: end it here, after this first frame.
      const id = setTimeout(complete, 0);
      return () => clearTimeout(id);
    }
    if (prefs.sound !== 'silence') {
      void sound.beginSession();
      sound.play(prefs.sound, 3);
      // The bowl will ring here at the end, so the note on the lock screen can be quiet again.
      void planEndNote(run.until, run.minutes, run.locked, true);
    }
    m.used.set((Date.now() - run.startedAt) / (run.until - run.startedAt));
    quarter.current = Math.floor(((Date.now() - run.startedAt) / (run.until - run.startedAt)) * 4);
    // Already showing the vault (the first render read it); only the picture's timing starts here.
    mark(m.since);
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the screen: the sound stops (the vault and the lock go on, and Focus shows it).
  useEffect(
    () => () => {
      sound.stop(0.8);
      const left = loadRun();
      if (!left || left.until <= Date.now()) void sound.endSession();
      // Nothing here will ring at the end now, so the note on the lock screen makes a sound.
      else void planEndNote(left.until, left.minutes, left.locked, false);
    },
    [],
  );

  // While it lies face down nothing is drawn, and the screen may sleep; face up, the timer stays on screen.
  const asleep = phase === 'run' && down && !sheet;
  useEffect(() => onAwake(!asleep), [asleep, onAwake]);
  useEffect(() => {
    if (!live || asleep) return;
    void activateKeepAwakeAsync('vault');
    return () => {
      void deactivateKeepAwake('vault');
    };
  }, [live, asleep]);

  // The lock screen's clock keeps the time while it is shown.
  useEffect(() => {
    if (phase === 'run' || phase === 'confirm') return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    m.tilt.set(withTiming(phase === 'confirm' ? 1 : 0, { duration: reduce ? 0 : 500 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reduce]);

  // ─── ending early ─────────────────────────────────────────────────────────────────────────────

  const toConfirm = () => {
    hold.set(0);
    setCount(CONFIRM_S);
    go('confirm');
    sound.duck(true);
    sound.tone('leave', 0.7);
    haptic.warning();
  };
  useEffect(() => {
    if (phase !== 'confirm' || count <= 0) return;
    const id = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [phase, count]);

  const keepGoing = () => {
    sound.duck(false);
    setLastTouch(Date.now());
    go('run');
  };

  const endNow = () => {
    if (count > 0 || !run) return;
    if (run.locked) {
      const res = endFocusNow('manual');
      if (!res.ended && res.why === 'strict') {
        setMode('strict');
        return keepGoing();
      }
    }
    setEndedMin(Math.max(0, Math.floor((Date.now() - run.startedAt) / 60_000)));
    sound.stop(3);
    void sound.endSession();
    void cancelEndNote();
    saveRun(null);
    go('ended');
  };

  // The ask opens when the finger lifts after a full hold: taking the button away under a finger that
  // is still down leaves the touch half-finished, and the next tap would only finish it.
  const pressing = useRef(false);
  const held = useRef(false);
  const holdFull = () => {
    if (!pressing.current) return toConfirm();
    held.current = true;
    haptic.tap();
  };
  const startHold = () => {
    pressing.current = true;
    held.current = false;
    hold.set(
      withTiming(1, { duration: HOLD_MS, easing: Easing.linear }, (fin) => {
        if (fin) runOnJS(holdFull)();
      }),
    );
  };
  const stopHold = () => {
    pressing.current = false;
    if (held.current) {
      held.current = false;
      return toConfirm();
    }
    if (phase === 'run') hold.set(withTiming(0, { duration: 180 }));
  };

  const again = () => {
    setRun(null);
    seal();
  };
  const finish = () => {
    setRun(null);
    close();
  };

  // ─── words ────────────────────────────────────────────────────────────────────────────────────

  const leftMs = run ? Math.max(0, run.until - now) : prefs.minutes * 60_000;
  const leftMin = Math.ceil(leftMs / 60_000 - 1e-9);
  const secs = Math.round(leftMs / 1000);
  const leftText = leftMs > 0 && leftMin <= 1 ? 'Under a minute left' : `${leftMin} min left`;
  const endClock = run ? clockOf(run.until) : '';
  const revealed = now < revealUntil;
  const dim = phase === 'run' && now - lastTouch > 30_000 && !sheet;
  const minutes = run?.minutes ?? prefs.minutes;
  const pickups = run?.pickups ?? 0;
  const entryNote =
    mode === 'strict'
      ? 'Strict is on. This one can’t be ended early.'
      : mode === 'key'
        ? 'A key lock is on. Ending early needs your key.'
        : mode === 'none'
          ? 'Set up screen time to lock your blocked apps during a vault. You can end it early: hold, then wait 5 seconds.'
          : 'Locks your blocked apps. You can end it early: hold, then wait 5 seconds.';
  const doneLine =
    run?.faceUp && pickups === 0
      ? `${minutes} min of focus`
      : `${minutes} min face down, ${pickups ? `picked up ${timesText(pickups)}` : 'never picked up'}`;
  const pickSound = (s: SoundName) => {
    updatePrefs({ sound: s });
    sound.hear(s);
  };
  const touch = () => {
    if (Date.now() - lastTouch > 1000) setLastTouch(Date.now());
  };

  const holdFill = useAnimatedStyle(() => ({ width: `${hold.value * 100}%` }));

  return (
    <View style={styles.flex} onTouchStart={touch}>
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <VaultPhone width={width} height={height} kind={kind} clock={lockClock(now)} still={reduce} m={m} />
      </View>

      {phase === 'idle' && (
        <>
          <View style={[styles.header, { paddingTop: topPad }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to Focus" onPress={close} hitSlop={12} style={styles.back}>
              <Text style={styles.backText}>‹ Focus</Text>
            </Pressable>
          </View>
          <Animated.View
            entering={reduce ? undefined : FadeInDown.duration(420)}
            style={[styles.sheet, { paddingBottom: bottomPad + space.sm }]}
          >
            <ScrollView bounces={false} contentContainerStyle={styles.sheetInner} showsVerticalScrollIndicator={false}>
              <View style={styles.titleBlock}>
                <Text style={styles.h1} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
                  Vault
                </Text>
                <Text style={styles.body} maxFontSizeMultiplier={1.5}>
                  {mode === 'none'
                    ? 'Lay your phone face down and leave it there until the time is up.'
                    : 'Lay your phone face down and leave it there. Your blocked apps stay locked until the time is up.'}
                </Text>
              </View>
              <Choice label="How long">
                {VAULT_MINUTES.map((n) => (
                  <Pill key={n} label={`${n} min`} on={prefs.minutes === n} onPress={() => updatePrefs({ minutes: n })} />
                ))}
              </Choice>
              <Choice label="Sound for focus (tap to hear)">
                {FOCUS_SOUNDS.map((s) => (
                  <Pill key={s.key} label={s.label} on={prefs.sound === s.key} onPress={() => pickSound(s.key)} />
                ))}
              </Choice>
              <Choice label="Sound for calm">
                {CALM_SOUNDS.map((s) => (
                  <Pill key={s.key} label={s.label} on={prefs.sound === s.key} onPress={() => pickSound(s.key)} />
                ))}
              </Choice>
              <Text style={[styles.note, mode !== 'standard' && mode !== 'none' && { color: orb.warn }]} maxFontSizeMultiplier={1.5}>
                {entryNote}
              </Text>
              <Button label="Turn it face down" size="lg" onPress={seal} />
            </ScrollView>
          </Animated.View>
        </>
      )}

      {phase === 'seal' && (
        <View style={[styles.bottom, { paddingBottom: bottomPad + space.md }]}>
          <Animated.View key={sealCap ? 'lay' : 'turn'} entering={reduce ? undefined : FadeIn.duration(400)} style={styles.caption}>
            <Text style={styles.capMain} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4}>
              {!sealCap ? 'Turning it over' : noSensor && !sensing ? 'Start when you’re ready' : 'Lay your phone face down'}
            </Text>
            {sealCap && (
              <Text style={styles.capSub} maxFontSizeMultiplier={1.5}>
                {noSensor && !sensing
                  ? 'This phone can’t tell when it’s face down, so start it yourself.'
                  : 'The vault starts once it’s down.'}
              </Text>
            )}
          </Animated.View>
          {sealCap && (
            <Animated.View entering={reduce ? undefined : FadeIn.duration(400)} style={styles.actions}>
              {noSensor && !sensing ? (
                <>
                  <Button label="Start the vault" size="lg" onPress={() => begin(true)} />
                  <Pressable accessibilityRole="button" onPress={unseal} style={styles.quiet} hitSlop={4}>
                    <Text style={styles.quietText}>Back</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => begin(true)} style={styles.quiet} hitSlop={4}>
                  <Text style={styles.quietText}>Keep it face up instead</Text>
                </Pressable>
              )}
            </Animated.View>
          )}
        </View>
      )}

      {(phase === 'run' || phase === 'confirm') && !asleep && (
        <>
          <View style={[styles.chrome, { paddingTop: topPad, opacity: dim ? 0.35 : 1 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sound: ${SOUND_LABEL[prefs.sound]}. Change it`}
              onPress={() => setSheet(true)}
              style={styles.soundChip}
            >
              <View style={[styles.soundDot, { backgroundColor: prefs.sound === 'silence' ? orb.muted : orb.acc }]} />
              <Text style={styles.soundText}>{SOUND_LABEL[prefs.sound]}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={run?.locked ? 'Close this screen. Apps stay locked.' : 'Close this screen. The vault keeps going.'}
              onPress={close}
              hitSlop={10}
              style={styles.closeBtn}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          {phase === 'run' ? (
            <View style={[styles.bottom, { paddingBottom: bottomPad + space.md, opacity: dim ? 0.35 : 1 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${leftText}. Show the exact time`}
                onPress={() => setRevealUntil(Date.now() + 5000)}
                style={styles.timer}
              >
                <Text style={styles.left} accessibilityRole="timer" maxFontSizeMultiplier={1.3}>
                  {leftText}
                </Text>
                <Text style={styles.reveal}>{revealed ? `${pad(Math.floor(secs / 60))}:${pad(secs % 60)} · until ${endClock}` : ' '}</Text>
                {pickups > 0 && !down && (
                  <Text style={styles.pick} maxFontSizeMultiplier={1.5}>
                    Picked up {timesText(pickups)}. Lay it back down when you’re ready.
                  </Text>
                )}
              </Pressable>
              {mode === 'strict' ? (
                <Text style={styles.strict}>Strict · ends {endClock}</Text>
              ) : mode === 'key' ? (
                <Text style={styles.strict}>A key lock is on · ends with your key</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hold to end early"
                  accessibilityActions={[{ name: 'activate', label: 'End early' }]}
                  onAccessibilityAction={toConfirm}
                  onPressIn={startHold}
                  onPressOut={stopHold}
                  style={styles.hold}
                >
                  <Animated.View style={[styles.holdFill, holdFill]} />
                  <Text style={styles.holdText}>Hold to end</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Animated.View
              entering={reduce ? undefined : FadeInDown.duration(260)}
              style={[styles.bottom, { paddingBottom: bottomPad + space.md }]}
            >
              <View style={styles.caption}>
                <Text style={styles.capMain}>{leftText}</Text>
                <Text style={styles.capSub}>Turn it back now? The dots you lit stay yours.</Text>
              </View>
              <Button label="Keep going" size="lg" onPress={keepGoing} />
              <Pressable
                accessibilityRole="button"
                disabled={count > 0}
                accessibilityState={{ disabled: count > 0 }}
                onPress={endNow}
                style={styles.quiet}
              >
                <Text style={[styles.quietText, { color: count > 0 ? orb.muted : orb.ink }]}>
                  {count > 0 ? `Turn it back · ${count}` : 'Turn it back'}
                </Text>
              </Pressable>
            </Animated.View>
          )}
        </>
      )}

      {asleep && (
        <Animated.View
          entering={reduce ? undefined : FadeIn.duration(600)}
          style={styles.dark}
          accessible
          accessibilityLabel={`Vault running, face down. ${leftText}.`}
        >
          <Text style={styles.darkText}>Face down · {leftText}</Text>
        </Animated.View>
      )}

      {phase === 'ended' && (
        <Animated.View
          entering={reduce ? undefined : FadeIn.delay(900).duration(500)}
          style={[styles.bottom, { paddingBottom: bottomPad + space.md }]}
        >
          <View style={styles.caption}>
            <Text style={styles.capMain} accessibilityRole="header">
              Turned back at {endedMin} min.
            </Text>
            <Text style={styles.capSub}>
              {endedMin < minutes / 2 && minutes > 25 ? 'The dots you lit stay yours. Try 25 next time?' : 'The dots you lit stay yours.'}
            </Text>
          </View>
          <Button label="Done" size="lg" onPress={finish} />
        </Animated.View>
      )}

      {phase === 'done' && (
        <Animated.View
          entering={reduce ? undefined : FadeIn.delay(4400).duration(600)}
          style={[styles.bottom, { paddingBottom: bottomPad + space.md }]}
        >
          <View style={styles.caption}>
            <Text style={styles.capMain} accessibilityRole="header">
              Face up again
            </Text>
            <Text style={styles.capSub}>{doneLine}</Text>
          </View>
          <Button
            label="Do a quick set"
            size="lg"
            onPress={() => {
              setRun(null);
              router.replace({ pathname: '/exercise/[id]', params: { id: settings.exercise } });
            }}
          />
          <View style={styles.row}>
            <Pressable accessibilityRole="button" onPress={again} style={[styles.ghost, styles.flex]}>
              <Text style={styles.ghostText}>Another {minutes}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={finish} style={[styles.ghost, styles.flex]}>
              <Text style={styles.ghostText}>Done</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}

      {sheet && (
        <SoundSheet
          value={prefs.sound}
          volume={prefs.volume}
          bottomPad={bottomPad}
          onPick={(s) => {
            updatePrefs({ sound: s });
            if (s === 'silence') sound.stop(1.5);
            else {
              void sound.beginSession();
              sound.play(s, 1.5);
            }
          }}
          onVolume={(v) => {
            updatePrefs({ volume: v });
            sound.setVolume(v);
          }}
          onClose={() => setSheet(false)}
        />
      )}
    </View>
  );
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.pills}>
        {children}
      </View>
    </View>
  );
}

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [styles.pill, on && styles.pillOn, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Text style={styles.pillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </Pressable>
  );
}

const LEVELS = [0.2, 0.4, 0.6, 0.8, 1];

function SoundSheet({
  value,
  volume,
  bottomPad,
  onPick,
  onVolume,
  onClose,
}: {
  value: SoundName;
  volume: number;
  bottomPad: number;
  onPick: (s: SoundName) => void;
  onVolume: (v: number) => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const level = LEVELS.reduce((best, l, i) => (Math.abs(l - volume) < Math.abs(LEVELS[best] - volume) ? i : best), 0);
  const step = (d: number) => onVolume(LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level + d))]);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close sound"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(3,5,10,0.55)' }]}
      />
      <Animated.View
        entering={reduce ? undefined : FadeInDown.duration(240)}
        style={[styles.soundSheet, { paddingBottom: bottomPad + space.md }]}
        accessibilityViewIsModal
      >
        <Text style={styles.sheetTitle} accessibilityRole="header">
          Sound
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Sound" style={styles.pills}>
          {[...FOCUS_SOUNDS, ...CALM_SOUNDS].map((s) => (
            <Pill key={s.key} label={s.label} on={value === s.key} onPress={() => onPick(s.key)} />
          ))}
        </View>
        <Text style={styles.label}>Volume. Just above the room is enough.</Text>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Volume"
          accessibilityValue={{ min: 1, max: LEVELS.length, now: level + 1 }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          style={styles.levels}
        >
          {LEVELS.map((l, i) => (
            <Pressable
              key={l}
              onPress={() => {
                haptic.select();
                onVolume(l);
              }}
              hitSlop={6}
              style={[styles.level, { height: 14 + i * 7, backgroundColor: i <= level ? orb.acc : 'rgba(207,230,242,0.14)' }]}
            />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: orb.bg },
  flex: { flex: 1 },
  header: { position: 'absolute', left: space.lg, right: space.lg, top: 0 },
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: orb.frost,
  },
  backText: { fontFamily: geist.medium, fontSize: 15, color: orb.ink },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '64%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: orb.line2,
    backgroundColor: 'rgba(8,12,20,0.78)',
  },
  sheetInner: { paddingHorizontal: space.xl, paddingTop: 20, gap: 14 },
  titleBlock: { gap: 4 },
  h1: { fontFamily: geist.light, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: orb.ink },
  body: { fontFamily: geist.regular, fontSize: 15, lineHeight: 21, color: orb.ink2 },
  choice: { gap: 6 },
  label: { fontFamily: geist.regular, fontSize: 13, color: orb.muted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: 'rgba(207,230,242,0.03)',
    justifyContent: 'center',
    flexGrow: 1,
    alignItems: 'center',
  },
  pillOn: { borderColor: orb.accA(0.75), backgroundColor: orb.accA(0.14) },
  pillText: { fontFamily: geist.regular, fontSize: 14, color: orb.ink },
  note: { fontFamily: geist.regular, fontSize: 13, lineHeight: 18, color: orb.muted },
  bottom: { position: 'absolute', left: space.xl, right: space.xl, bottom: 0, gap: 12 },
  caption: { alignItems: 'center', gap: 6, marginBottom: 6 },
  capMain: { fontFamily: geist.light, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: orb.ink, textAlign: 'center' },
  capSub: { fontFamily: geist.regular, fontSize: 15, lineHeight: 21, color: orb.ink2, textAlign: 'center' },
  actions: { gap: 4 },
  quiet: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  quietText: { fontFamily: geist.regular, fontSize: 15, color: orb.ink2 },
  chrome: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    top: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  soundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: orb.frost,
  },
  soundDot: { width: 7, height: 7, borderRadius: 4 },
  soundText: { fontFamily: geist.regular, fontSize: 14, color: orb.ink },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: orb.frost,
  },
  closeText: { fontFamily: geist.light, fontSize: 24, lineHeight: 28, color: orb.ink },
  timer: { alignItems: 'center', gap: 4, paddingVertical: 6 },
  left: { fontFamily: geist.extraLight, fontSize: 40, lineHeight: 46, letterSpacing: -1, color: orb.ink, fontVariant: ['tabular-nums'] },
  reveal: { fontFamily: geist.regular, fontSize: 14, color: orb.muted, fontVariant: ['tabular-nums'] },
  pick: { fontFamily: geist.regular, fontSize: 14, lineHeight: 20, color: orb.warn, textAlign: 'center', marginTop: 4 },
  strict: { fontFamily: geist.regular, fontSize: 14, color: orb.warn, textAlign: 'center', minHeight: 48, textAlignVertical: 'center' },
  hold: {
    minHeight: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: orb.frost,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: orb.accA(0.22) },
  holdText: { fontFamily: geist.medium, fontSize: 16, color: orb.ink },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  darkText: { fontFamily: geist.regular, fontSize: 13, color: 'rgba(207,230,242,0.22)' },
  row: { flexDirection: 'row', gap: 10 },
  ghost: {
    minHeight: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: orb.frost,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostText: { fontFamily: geist.medium, fontSize: 16, color: orb.ink },
  soundSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: '#0B1018',
    borderTopWidth: 1,
    borderColor: 'rgba(207,230,242,0.11)',
    paddingHorizontal: 22,
    paddingTop: 18,
    gap: 12,
  },
  sheetTitle: { fontFamily: geist.medium, fontSize: 20, color: orb.ink },
  levels: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, minHeight: 48 },
  level: { width: 28, borderRadius: 6 },
});
