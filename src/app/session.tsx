import { useKeepAwake } from 'expo-keep-awake';
import { useBottomPad } from '@/ui/StepChrome';
import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { creditFlipBadge, creditSet, currentLadder, endFocusNow, getScreenTime, startFocusNow } from '@/screentime/store';
import { focusMinutes } from '@/screentime/focus';
import { FLIPS_EARNING_PER_DAY } from '@/screentime/earn';
import { boostedRate, creditSkills, currentBoost } from '@/features/skills/store';
import { canRace, ghostNote, type GhostTrack } from '@/features/ghost/ghost';
import { getGhost, offerGhost } from '@/features/ghost/store';
import { GhostCountLine, GhostRace } from '@/features/ghost/GhostRace';
import { canPhoto } from '@/features/proof/photoPick';
import { earnedWaitText, formatMin, workText } from '@/screentime/summary';
import { earnWait } from '@/screentime/decide';
import { deviceZone } from '@/screentime/time';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, useCameraDevice, useCameraDevices, useCameraPermission, type CameraDevice } from 'react-native-vision-camera';
import { usePoseStream, type PoseStats } from '@/camera/usePoseStream';
import { heldMs, type SessionSnapshot, type SessionSummary } from '@/engine/session';
import type { Exercise, PhoneOrientation } from '@/engine/types';
import { Gate, openSettings } from '@/features/session/Gate';
import { demoScenario, useDemoFeed, type DemoScenario } from '@/features/session/useDemoFeed';
import { CountColumn, CueBanner, DepthColumn, LineColumn, PausedPanel, TimerColumn, TrackingDebug } from '@/features/session/LiveHud';
import { AlignmentGuide } from '@/features/session/AlignmentGuide';
import { BodyPanel, PhonePanel } from '@/features/session/SetupPanels';
import { usePhoneAttitude } from '@/sensors/usePhoneAttitude';
import { setLastSummary } from '@/session/lastSummary';
import { useSnapshot } from '@/session/snapshotStore';
import { useControllerUi, useSessionController, type Controller } from '@/session/useSessionController';
import { saveSession } from '@/storage/history';
import { targetFor, useSettings, type Settings } from '@/storage/settings';
import { factsOf } from '@/features/progress/nextStep';
import { settleStage } from '@/features/workouts/programStore';
import { stageProof } from '@/features/workouts/programs';
import { syncReminders } from '@/features/reminders/reminders';
import { isFinished, nextTarget, recordWorkoutSet, workoutFor } from '@/features/workouts/workout';
import { PlankGhost } from '@/ui/Diagrams';
import { armedFor, recordPlay, type Armed } from '@/features/challenges/store';
import { judge, perSide } from '@/features/challenges/cards';
import { CardCoach, cardHudLine } from '@/features/challenges/CardCoach';
import { Button, Label } from '@/ui/primitives';
import { SkeletonOverlay } from '@/ui/SkeletonOverlay';
import { Atmosphere } from '@/ui/palette';
import { move as color, radius, space } from '@/ui/theme';
import { EXERCISES, isExercise, isTimed, viewFor } from '@/engine/exercises';

/** Something worth saving: a counted rep, or a second of plank in good form. */
function hasWork(s: SessionSnapshot): boolean {
  return isTimed(s.exercise) ? heldMs(s) >= 1000 : s.reps > 0;
}

/** Back if there is somewhere to go back to (not after a cold-start deep link), else home. */
function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** The workout always uses the Move palette, whatever the phone's theme: it's read from the floor. */
/**
 * The challenge card picked for a set of this exercise, if it can still pay: earning is on, the day
 * isn't at its most, and no other set has opened the hour it was picked for since.
 */
function playableCard(exercise: Exercise): Armed | null {
  try {
    const s = getScreenTime();
    if (!s.meta.setUp || !s.rules.earning.enabled) return null;
    const ladder = currentLadder(s);
    return ladder.full ? null : armedFor(exercise, undefined, undefined, ladder.steps);
  } catch {
    return null;
  }
}

export default function SessionScreen() {
  return (
    <Atmosphere palette={color}>
      <SessionBody />
    </Atmosphere>
  );
}

function SessionBody() {
  // One set uses the settings it started with; changes apply to the next set.
  const [liveSettings] = useSettings();
  const params = useLocalSearchParams<{ demo?: string; ex?: string; level?: string; view?: string; save?: string }>();
  // demo=<scenario> plays a scripted synthetic set (see useDemoFeed); a demo can
  // also pick the exercise, level and camera view (`ex=plank`, `level=hard`,
  // `view=front`) without changing Settings.
  const scenario = demoScenario(params.demo);
  const demo = scenario !== null;
  // Development builds only: `save=1` keeps a demo set like a real one (history, workouts, programs),
  // so flows that need saved sets can be tried on a simulator, which has no camera.
  const keepDemo = __DEV__ && demo && params.save === '1';
  const [settings] = useState<Settings>(() => {
    // Pull-ups and backflips: the phone stands upright (portrait) to fit the bar, or the jump, and the body.
    const upright = (s: Settings): Settings =>
      s.exercise === 'pullup' || EXERCISES[s.exercise].portraitOnly ? { ...s, orientation: 'portrait' } : s;
    if (!demo || keepDemo) {
      const base = keepDemo && isExercise(params.ex) ? { ...liveSettings, exercise: params.ex } : liveSettings;
      // A workout's set runs to that set's own target.
      const w = workoutFor(base.exercise);
      // A challenge card's set runs to the card's size (a workout's own target comes first).
      const card = w || (demo && !keepDemo) ? null : playableCard(base.exercise);
      // A side plank's target is per side; a card's seconds are both sides together.
      const t = w ? nextTarget(w) : card ? (card.exercise === 'sidePlank' ? perSide(card.n) : card.n) : null;
      return upright(t === null ? base : { ...base, targets: { ...base.targets, [base.exercise]: t } });
    }
    const s: Settings = {
      ...liveSettings,
      ...(isExercise(params.ex) ? { exercise: params.ex } : {}),
      ...(params.level === 'easy' || params.level === 'medium' || params.level === 'hard' ? { difficulty: params.level } : {}),
    };
    // A demo's view override applies to the exercise it plays.
    // (front only applies where the exercise supports it; see viewFor)
    return upright(params.view === 'front' || params.view === 'side' ? { ...s, views: { ...s.views, [s.exercise]: params.view } } : s);
  });
  const permission = useCameraPermission();
  // Backflips always film with the back camera (see EXERCISES.backCamera).
  const position = EXERCISES[settings.exercise].backCamera ? 'back' : settings.camera;
  const preferred = useCameraDevice(position);
  const other = useCameraDevice(position === 'front' ? 'back' : 'front');
  // Real-person check: on iPhone, prefer the same-side camera that can also see
  // depth (the front TrueDepth camera, or the back dual camera).
  const devices = useCameraDevices();
  // A backflip screen test watches a TV on purpose: no real-person check, so no depth camera.
  const screenTest = settings.exercise === 'backflip' && settings.backflip.screenTest;
  const depthDevice =
    settings.realPersonCheck && !screenTest && Platform.OS === 'ios'
      ? devices.find((d) => d.position === position && d.mediaTypes.includes('depth'))
      : undefined;
  const device = depthDevice ?? preferred ?? other;
  useKeepAwake();

  // Lock the screen to the picked orientation only while this screen is in
  // front, so a screen opened on top (or left behind in the stack) is never
  // rotated; back to portrait when it loses focus. iOS may ignore the lock for
  // resizable apps, so the layout below adapts to the window's real shape.
  const orientation = settings.orientation;
  useFocusEffect(
    useCallback(() => {
      const lock = orientation === 'portrait' ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE;
      void ScreenOrientation.lockAsync(lock).catch(() => {});
      return () => {
        void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      };
    }, [orientation]),
  );

  if (demo)
    return (
      <LiveSession
        settings={settings}
        device={device ?? null}
        usingFallbackCamera={false}
        withDepth={false}
        demo
        keepDemo={keepDemo}
        scenario={scenario ?? 'basic'}
      />
    );
  if (!permission.hasPermission) {
    return permission.canRequestPermission ? (
      <Gate
        eyebrow="Camera"
        title="Let Trueline see you"
        body={`The camera watches your body position to count your reps and check your form. Everything runs on this phone; no video is saved or sent anywhere.${settings.proofPhoto ? ' Proof photos are on: one photo of each set stays on this phone for a day.' : ''}`}
        primary={{ label: 'Allow camera', onPress: () => void permission.requestPermission() }}
        secondary={{ label: 'Not now', onPress: goBack }}
      />
    ) : (
      <Gate
        eyebrow="Camera is off"
        title="Camera access needed"
        body="Camera access was turned off for Trueline. Turn it on in Settings to count your reps."
        primary={{ label: 'Open Settings', onPress: openSettings }}
        secondary={{ label: 'Back', onPress: goBack }}
      />
    );
  }
  if (!device) {
    return (
      <Gate
        eyebrow="No camera"
        title="No camera found"
        body="This device does not report a usable camera."
        primary={{ label: 'Back', onPress: goBack }}
      />
    );
  }
  return (
    <LiveSession
      settings={settings}
      device={device}
      usingFallbackCamera={!preferred && !depthDevice}
      withDepth={depthDevice !== undefined && device === depthDevice}
    />
  );
}

function LiveSession({
  settings,
  device,
  usingFallbackCamera,
  withDepth,
  demo = false,
  keepDemo = false,
  scenario = 'basic',
}: {
  settings: Settings;
  device: CameraDevice | null;
  usingFallbackCamera: boolean;
  /** The camera can deliver depth for the real-person check. */
  withDepth: boolean;
  demo?: boolean;
  /** Development only: save this demo set as if it were real. */
  keepDemo?: boolean;
  scenario?: DemoScenario;
}) {
  /** Synthetic and kept out of history: a demo, unless a development build asked to keep it. */
  const unsaved = demo && !keepDemo;
  // A set of a workout says which one it is, while it runs.
  const [setOf] = useState(() => {
    const w = unsaved ? null : workoutFor(settings.exercise);
    return w ? `Set ${w.sets.length + 1} of ${w.plan.targets.length}` : null;
  });
  // A challenge card picked for this set (not for a workout's set: those have their own targets).
  const [card] = useState<Armed | null>(() => (unsaved || workoutFor(settings.exercise) ? null : playableCard(settings.exercise)));
  const { width: winW, height: winH } = useWindowDimensions();
  const landscape = winW > winH;
  const [stage, setStage] = useState({ w: winW, h: winH });
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraKey, setCameraKey] = useState(0);
  const endedRef = useRef(false);
  /** The set reached its end (summary shown); otherwise leaving the screen abandons any workout focus. */
  const completedRef = useRef(false);
  const modelRef = useRef('full');
  const ctrlRef = useRef<Controller | null>(null);
  /** The HUD's finish logic (confirm, then save), reused for the Android back button. */
  const requestEndRef = useRef<(() => void) | null>(null);
  const allowLeaveRef = useRef<(() => void) | null>(null);
  // The best set at this level, to race. Not for a screen test (a video isn't you) or backflips.
  const [ghost] = useState<GhostTrack | null>(() => {
    const screenTest = settings.exercise === 'backflip' && settings.backflip.screenTest;
    if (!settings.ghostRace || screenTest || !canRace(settings.exercise)) return null;
    return getGhost(settings.exercise, settings.difficulty);
  });

  // Android back (and any other navigation away) must never silently throw a
  // set away: with reps on the board it goes through the same confirm-and-save
  // flow as the Finish button. With no reps, it just leaves.
  const [guarded, setGuarded] = useState(true);
  const allowLeave = usePreventRemove(guarded, ({ repeat }) => {
    const snap = ctrlRef.current?.store.get();
    if (endedRef.current || !snap || !hasWork(snap)) {
      endedRef.current = true;
      allowLeaveRef.current?.();
      repeat();
      return;
    }
    // No HUD on screen (e.g. "Camera stopped"): there is nothing to confirm on,
    // so finish and save the set; onEnded moves on to the summary.
    if (!requestEndRef.current) {
      ctrlRef.current?.end();
      return;
    }
    requestEndRef.current();
  });
  useLayoutEffect(() => {
    // Lift the guard and keep the hook's prop in sync with it.
    allowLeaveRef.current = () => {
      setGuarded(false);
      allowLeave();
    };
  });

  const onEnded = useCallback(
    (summary: SessionSummary) => {
      const c = ctrlRef.current;
      if (endedRef.current || !c) return;
      endedRef.current = true;
      const wallStart = c.wallStart();
      // A backflip screen test (a video on a TV) is kept in history, marked, but never earns or
      // unlocks a skill.
      const screenTest = summary.exercise === 'backflip' && settings.backflip.screenTest;
      if (screenTest) summary = { ...summary, screenTest: true };
      // Whether the real-person check watched this set: a proof card only claims what ran.
      summary = { ...summary, realCheck: settings.realPersonCheck && !screenTest && !demo };
      const ex = summary.exercise ?? 'pushup';
      // The target it ran with, so the summary can say what to aim for next.
      const target = targetFor(settings, ex);
      if (target > 0) summary = { ...summary, target };
      // A set of a workout (or a program stage) says which, so its summary can lead on to the next.
      const workout = unsaved ? null : workoutFor(ex);
      if (workout)
        summary = {
          ...summary,
          workout: { id: workout.id, set: workout.sets.length + 1, of: workout.plan.targets.length, restSec: workout.plan.restSec },
          ...(workout.plan.program ? { program: workout.plan.program } : {}),
        };
      // A challenge card: was its rule met? Judged from the reps the camera recorded.
      let won = false;
      if (card && !screenTest) {
        try {
          const v = judge(card.card, card.n, summary);
          won = v.won;
          summary = { ...summary, challenge: { card: card.card, n: card.n, won: v.won, got: v.got, ...(v.why ? { why: v.why } : {}) } };
        } catch {
          // A card must never get in the way of saving a set.
        }
      }
      // A demo set is synthetic: show its summary but keep it out of your history.
      const id = unsaved ? null : saveSession(summary, wallStart);
      let played: { unlocked: string[]; newLines: number } | null = null;
      try {
        if (card && id && !demo && !screenTest) played = recordPlay(card.card, won);
      } catch {
        // Ignore: the card stays picked and can be played again.
      }
      try {
        if (workout) {
          recordWorkoutSet(workout, { savedId: id, value: factsOf(summary).value, proof: stageProof(summary) });
          if (isFinished(workout)) settleStage(workout);
        }
      } catch {
        // A workout must never get in the way of saving a set.
      }
      // Only a saved, real set earns screen time (and only once: the id is its key).
      let earned: { minutes: number; capped: boolean; next?: string | null; note?: string | null; noteOnly?: boolean; wait?: string | null; step?: string } | null = null;
      // Skills unlocked before this set make it earn a little more; the ones it unlocks count from
      // the next set.
      let boost = 1;
      let skills: string[] = [];
      try {
        boost = currentBoost(ex);
        skills = creditSkills(summary, id, demo).map((k) => k.id);
      } catch {
        // Skills must never get in the way of saving a set.
      }
      try {
        const res = id ? creditSet(summary, id, demo || screenTest, boost, undefined, won && card ? { step: card.step } : null) : null;
        if (res && (res.reason === 'earned' || res.reason === 'progress' || res.reason === 'cap-reached')) {
          // What the next hour takes, at the boost the next set will have.
          const rate = boostedRate(getScreenTime().rules.earning.rates[ex], ex);
          const next = res.ladder.full ? null : workText(rate, Math.max(0, res.ladder.pricePe - res.ladder.donePe), EXERCISES[ex].unit);
          // During a lock earned time can't open (Sleep, Work), say when the minutes become usable.
          const st = getScreenTime();
          const w = res.minutes > 0 ? earnWait(deviceZone, st.rules, st.now) : null;
          const wait = w ? earnedWaitText(deviceZone, w, st.now) : null;
          earned = { minutes: res.minutes, capped: res.capped, next, wait, step: formatMin(st.rules.earning.stepMin) };
        }
        // Backflips earn for only so many flips a day: say so when this set went past it.
        if (res?.flipLimited) {
          const note = `Only ${FLIPS_EARNING_PER_DAY} backflips a day earn screen time. The rest still count.`;
          earned = earned ? { ...earned, note } : { minutes: 0, capped: false, next: null, note, noteOnly: true };
        }
        // The day's first landed backflip adds a day to the badge (just for show, no screen time).
        const badge = id ? creditFlipBadge(summary, demo || screenTest) : null;
        if (badge !== null && !earned?.note) {
          const note = `Backflip badge: ${badge} ${badge === 1 ? 'day' : 'days'} landed.`;
          earned = earned ? { ...earned, note } : { minutes: 0, capped: false, next: null, note, noteOnly: true };
        }
        if (screenTest && summary.totalReps > 0) {
          earned = {
            minutes: 0,
            capped: false,
            next: null,
            note: 'Screen test: flips from a video are counted but never earn screen time.',
            noteOnly: true,
          };
        }
      } catch {
        // Screen time must never get in the way of saving a set.
      }
      completedRef.current = true;
      let focus: { heldMin: number; continuesUntil: number | null } | null = null;
      try {
        if (!demo && getScreenTime().focus) {
          // A set with nothing in it didn't complete the workout a focus was waiting for.
          const empty = summary.totalReps === 0 && (summary.hold?.goodMs ?? 0) < 1000;
          const res = endFocusNow(empty ? 'abandoned' : 'completed');
          focus = res.ended
            ? { heldMin: focusMinutes(res.record), continuesUntil: null }
            : res.focus
              ? { heldMin: 0, continuesUntil: res.focus.until }
              : null;
        }
      } catch {
        // Never let screen time get in the way of the summary.
      }
      // The ghost: this set becomes it if it's the best yet at its level (a real, saved set only).
      let track: GhostTrack | null = null;
      let note: string | null = null;
      try {
        track = c.ghostTrack(summary, id ?? 'unsaved');
        if (track && id && !demo && !screenTest) {
          const outcome = offerGhost(track);
          if (outcome && settings.ghostRace) note = ghostNote(outcome, track);
        }
      } catch {
        // The race must never get in the way of saving a set.
      }
      // The proof photo, if the setting is on: the best rep's, kept under the set's id (else dropped).
      c.keepProofPhoto(id && !screenTest ? id : null);
      setLastSummary({ summary, wallStart, savedId: id, demo: unsaved, earned, focus, skills, ghostNote: note, track, raced: ghost, card: played });
      // Tuning recordings are of real people only.
      if (!demo) void c.saveTuningRecording(modelRef.current);
      // A set today: today's reminder isn't needed any more.
      if (id) void syncReminders();
      allowLeaveRef.current?.();
      router.replace({ pathname: '/summary/[id]', params: { id: id ?? 'last', fresh: '1' } });
    },
    [demo, unsaved, settings, ghost, card],
  );

  // A proof photo only of a real set of you: not a demo, a screen test (a video) or a backflip.
  const photos =
    settings.proofPhoto && !demo && !(settings.exercise === 'backflip' && settings.backflip.screenTest) && canPhoto(settings.exercise);
  const ctrl = useSessionController(settings, onEnded, { photos });
  const pose = usePoseStream({
    modelPreference: EXERCISES[settings.exercise].fullModel ? 'full' : settings.model,
    onPose: ctrl.onPose,
    depth: withDepth,
    onDepth: ctrl.onDepth,
    photo: ctrl.photo,
  });
  const motion = usePhoneAttitude(!demo, settings.orientation, ctrl.onAttitude);
  useDemoFeed(
    demo,
    settings.orientation === 'portrait',
    ctrl.onPose,
    ctrl.onAttitude,
    scenario,
    settings.exercise,
    ctrl.onDepth,
    viewFor(settings.exercise, settings.views),
  );
  useLayoutEffect(() => {
    ctrlRef.current = ctrl;
    modelRef.current = pose.model;
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // Workout focus: block the user's distracting apps while this set runs (if they turned it on).
  useEffect(() => {
    if (demo) return;
    try {
      const choice = getScreenTime().meta.focusChoice;
      if (choice !== null) startFocusNow(choice);
    } catch {
      // A set must start even if screen time can't.
    }
    return () => {
      // Left without finishing: a "for this set" focus ends (except in Strict); a timed one keeps going.
      if (!completedRef.current) {
        try {
          endFocusNow('abandoned');
        } catch {
          // Ignore: the phone still lifts the block at the focus end.
        }
      }
    };
  }, [demo]);

  // Fast movements (backflips) ask for more frames; the depth camera's formats stay at 30.
  const fps = !withDepth && EXERCISES[settings.exercise].cameraFps ? EXERCISES[settings.exercise].cameraFps! : 30;
  const constraints = useMemo(() => [{ fps }], [fps]);
  const onCameraError = useCallback(
    (e: Error) => {
      ctrl.interrupt();
      setCameraError(e.message || 'The camera reported an error.');
    },
    [ctrl],
  );
  const onInterruptStart = useCallback(() => ctrl.interrupt(), [ctrl]);
  // The camera running again means any interruption is over, even if its "ended" event never came
  // (otherwise the set can stay on "Paused · Welcome back" for good).
  const poseStarted = pose.onCameraStarted;
  const onCameraStarted = useCallback(() => {
    poseStarted();
    ctrl.resume();
  }, [poseStarted, ctrl]);
  const onInterruptEnd = useCallback(() => ctrl.resume(), [ctrl]);
  // Portrait frames are wider than a tall phone screen; "cover" would crop the
  // sides, which is exactly where the head and feet are. Show the whole frame.
  const fit = settings.orientation === 'portrait' ? 'contain' : 'cover';
  const onLayout = useCallback((e: LayoutChangeEvent) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }), []);
  const leave = useCallback(() => {
    endedRef.current = true;
    allowLeaveRef.current?.();
    goBack();
  }, []);

  if (pose.status === 'unsupported' && !demo) {
    return (
      <Gate
        eyebrow="Development build needed"
        title="Body tracking unavailable"
        body="This build does not include the pose tracking module. Install a development build (npx expo run:ios or run:android); Expo Go cannot run custom camera code."
        primary={{ label: 'Back', onPress: goBack }}
      />
    );
  }
  if (pose.status === 'error' && !demo) {
    return (
      <Gate
        eyebrow="Body tracker"
        title="Couldn’t start tracking"
        body={pose.error ?? 'The pose model failed to load.'}
        primary={{ label: 'Try again', onPress: () => void pose.retry() }}
        secondary={
          pose.model === 'full' ? { label: 'Use the light model', onPress: () => void pose.useLite() } : { label: 'Back', onPress: goBack }
        }
      />
    );
  }
  if (cameraError) {
    return (
      <Gate
        eyebrow="Camera"
        title="Camera stopped"
        body={cameraError}
        primary={{
          label: 'Restart camera',
          onPress: () => {
            setCameraError(null);
            setCameraKey((k) => k + 1);
            ctrl.resume();
          },
        }}
        secondary={{ label: 'Finish set', onPress: () => ctrl.end() }}
      />
    );
  }

  return (
    <View style={styles.root}>
      {/* The camera picture and its drawn guides are visual only: the HUD says the same in words. */}
      <View style={StyleSheet.absoluteFill} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {device && !demo ? (
          <Camera
            key={cameraKey}
            style={StyleSheet.absoluteFill}
            device={device}
            isActive={appActive}
            outputs={pose.outputs}
            onStarted={onCameraStarted}
            constraints={constraints}
            resizeMode={fit}
            // Frames follow the locked screen, not the phone's physical angle,
            // so landmarks always match what is drawn.
            orientationSource="interface"
            // Explicit so frames and preview agree on both platforms (the default
            // 'auto' leaves Android frames unmirrored under a mirrored preview).
            mirrorMode={device.position === 'front' ? 'on' : 'off'}
            onError={onCameraError}
            onInterruptionStarted={onInterruptStart}
            onInterruptionEnded={onInterruptEnd}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.demoFloor]} />
        )}
        <StageDecor ctrl={ctrl} width={stage.w} height={stage.h} fit={fit} landscape={landscape} />
        <SkeletonOverlay data={ctrl.overlay} width={stage.w} height={stage.h} fit={fit} />
      </View>
      <Hud
        ctrl={ctrl}
        landscape={landscape}
        guided={settings.experience !== 'quick'}
        allowSkip={settings.difficulty !== 'hard'}
        orientation={settings.orientation}
        demo={demo}
        loading={pose.status === 'loading' && !demo}
        usingFallbackCamera={usingFallbackCamera}
        motionUnavailable={motion === 'unavailable' || motion === 'denied'}
        showTracking={settings.showTracking}
        stats={pose.stats}
        onLeave={leave}
        requestEndRef={requestEndRef}
        ghost={ghost}
        setOf={setOf ?? (card ? cardHudLine(card) : null)}
      />
      {card && <CardCoach ctrl={ctrl} card={card} />}
    </View>
  );
}

/** Tint, plank ghost and alignment hints; re-renders on engine ticks without touching the camera. */
function StageDecor({
  ctrl,
  width,
  height,
  fit,
  landscape,
}: {
  ctrl: Controller;
  width: number;
  height: number;
  fit: 'cover' | 'contain';
  landscape: boolean;
}) {
  const snap = useSnapshot(ctrl.store);
  const insets = useSafeAreaInsets();
  // The outline only while nobody is found; once a body is seen, the live guide takes over.
  const showGhost = snap.phase === 'body-check' && !snap.framing.ok && !snap.placement;
  return (
    <>
      {/* Tint keeps chalk type legible over any room. */}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: snap.phase === 'counting' ? 'rgba(8,20,23,0.28)' : color.scrim }]}
        pointerEvents="none"
      />
      {showGhost && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <PlankGhost
            width={width * 0.78}
            height={width * 0.78 * 0.56}
            facing={snap.side === 'right' ? 'right' : 'left'}
            variant={
              snap.exercise === 'backflip' || snap.exercise === 'squat'
                ? 'stand'
                : snap.view === 'front'
                  ? 'front'
                  : snap.exercise === 'crunch'
                    ? 'crunch'
                    : snap.exercise === 'sidePlank'
                      ? 'side'
                      : isTimed(snap.exercise)
                        ? 'forearm'
                        : 'high'
            }
          />
        </View>
      )}
      <AlignmentGuide
        snap={snap}
        width={width}
        height={height}
        fit={fit}
        insetTop={insets.top + space.md}
        // Keep labels clear of the landscape side column (260 wide + margins).
        insetRight={landscape ? 260 + space.lg * 2 + insets.right : 0}
      />
    </>
  );
}

function Hud({
  ctrl,
  landscape,
  guided,
  allowSkip,
  orientation,
  demo,
  loading,
  usingFallbackCamera,
  motionUnavailable,
  showTracking,
  stats,
  onLeave,
  requestEndRef,
  ghost,
  setOf,
}: {
  ctrl: Controller;
  landscape: boolean;
  guided: boolean;
  /** Easy and Medium let the user skip the phone level check. */
  allowSkip: boolean;
  orientation: PhoneOrientation;
  demo: boolean;
  loading: boolean;
  usingFallbackCamera: boolean;
  motionUnavailable: boolean;
  showTracking: boolean;
  stats: PoseStats | null;
  onLeave: () => void;
  requestEndRef: React.RefObject<(() => void) | null>;
  ghost: GhostTrack | null;
  /** Which set of a workout this is, e.g. "Set 2 of 3". */
  setOf: string | null;
}) {
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomPad();
  const { height: winH } = useWindowDimensions();
  const snap = useSnapshot(ctrl.store);
  const ui = useControllerUi(ctrl);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const counting = snap.phase === 'counting';
  const plank = isTimed(snap.exercise);
  const worked = hasWork(snap);
  const racing = ghost !== null && (counting || snap.phase === 'paused');
  const ghostLine = racing ? <GhostCountLine ctrl={ctrl} ghost={ghost} /> : null;
  // The ghost line takes room in the landscape side column: the number gives it up, so Finish stays on screen.
  const countH = ghostLine ? winH - 28 : winH;

  useEffect(() => {
    if (!confirmEnd) return;
    const t = setTimeout(() => setConfirmEnd(false), 3000);
    return () => clearTimeout(t);
  }, [confirmEnd]);

  const confirmAtRef = useRef(0);
  const requestEnd = () => {
    // Nothing to save yet: leave straight away (same as the back button). Otherwise ask for a second tap.
    if (!worked) {
      onLeave();
      return;
    }
    if (!confirmEnd) {
      setConfirmEnd(true);
      confirmAtRef.current = Date.now();
      return;
    }
    // A fast double tap is one tap: the second tap must be a deliberate one.
    if (Date.now() - confirmAtRef.current < 400) return;
    ctrl.end();
  };
  useLayoutEffect(() => {
    requestEndRef.current = requestEnd;
  });
  // Unmounted (camera error screen): the back button must not call a dead HUD.
  useEffect(
    () => () => {
      requestEndRef.current = null;
    },
    [requestEndRef],
  );

  return (
    <>
      {/* The race heard and seen from the floor: the voice, and a coloured edge. */}
      {racing && <GhostRace ctrl={ctrl} ghost={ghost} />}
      <View
        style={[
          styles.hud,
          landscape ? styles.hudLandscape : styles.hudPortrait,
          {
            paddingTop: insets.top + space.md,
            paddingBottom: bottomPad,
            paddingLeft: insets.left + space.lg,
            paddingRight: insets.right + space.lg,
          },
        ]}
        pointerEvents="box-none"
      >
        <View style={[styles.main, landscape && { flexDirection: 'row' }]} pointerEvents="box-none">
          {counting && landscape && (plank ? <LineColumn snap={snap} warnAt={ctrl.config.hold.warnRatio} /> : <DepthColumn snap={snap} />)}
          <View style={styles.mainBody} pointerEvents="box-none">
            {demo && <Label tone="vial">Demo set · synthetic body, no camera</Label>}
            {loading && <Label tone="vial">Starting body tracker…</Label>}
            {usingFallbackCamera && <Label tone="cue">Preferred camera unavailable, using the other one</Label>}
            {snap.phase === 'phone-setup' && (
              <PhonePanel
                snap={snap}
                onManual={ctrl.confirmPhone}
                motionUnavailable={motionUnavailable}
                orientation={orientation}
                guided={guided}
                showDiagram={guided && !landscape}
                allowSkip={allowSkip}
                toleranceDeg={ctrl.config.phone.maxRollDeg}
              />
            )}
            {snap.phase === 'body-check' && <BodyPanel snap={snap} orientation={orientation} guided={guided} config={ctrl.config} />}
            {snap.phase === 'paused' && <PausedPanel snap={snap} onEnd={requestEnd} confirming={confirmEnd} />}
            {counting && <CueBanner banner={ui.banner} detailed={guided} />}
          </View>
        </View>

        <View style={[styles.side, landscape ? styles.sideLandscape : styles.sidePortrait]} pointerEvents="box-none">
          {(counting || worked) &&
            (plank ? (
              <TimerColumn snap={snap} compact={!landscape} screenH={countH} extra={ghostLine} setOf={setOf} />
            ) : (
              <CountColumn snap={snap} repMarks={ui.repMarks} compact={!landscape} screenH={countH} extra={ghostLine} setOf={setOf} />
            ))}
          <View style={{ flex: 1, minHeight: 0 }} />
          <Button
            label={confirmEnd ? 'Tap again to finish' : worked ? (plank ? 'Finish' : 'Finish set') : 'Close'}
            variant={confirmEnd ? 'danger' : 'quiet'}
            size="sm"
            // The side bar is narrow, and the set is read from the floor: the label stays its size.
            maxScale={1.2}
            onPress={requestEnd}
            style={{ alignSelf: landscape ? 'stretch' : 'flex-end' }}
          />
        </View>
      </View>
      {showTracking && <TrackingDebug snap={snap} stats={stats} />}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  demoFloor: { backgroundColor: color.surface },
  hud: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hudLandscape: { flexDirection: 'row' },
  hudPortrait: { flexDirection: 'column' },
  main: { flex: 1, gap: space.lg, alignItems: 'flex-end' },
  mainBody: { flex: 1, justifyContent: 'flex-end', gap: space.md, alignSelf: 'stretch' },
  side: { gap: space.md },
  sideLandscape: {
    width: 260,
    // The column never outgrows the screen: Finish stays on it however much is above.
    overflow: 'hidden',
    marginLeft: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.scrim,
  },
  sidePortrait: { flexDirection: 'row', alignItems: 'flex-end', marginTop: space.md },
});
