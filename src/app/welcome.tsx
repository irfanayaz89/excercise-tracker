import { router, useLocalSearchParams } from 'expo-router';
import { DeviceMotion } from 'expo-sensors';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraPermission } from 'react-native-vision-camera';
import { EXERCISES, offeredExercises } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { SAFETY_LABELS } from '@/features/onboarding/safety';
import {
  cmToFtIn,
  ftInToCm,
  kgToLb,
  lbToKg,
  lowestHealthyKg,
  relativeFatMass,
  maintenance,
  PACES,
  strengthFuel,
  weightPlan,
  workoutKcal,
  type Activity,
  type Pace,
  type Sex,
} from '@/fitness/energy';
import { dayMonth, kcal, paceLabel, weight, WHY_LABELS } from '@/fitness/format';
import { planWorkoutKcalPerDay, repGoalUnit } from '@/fitness/goal';
import { OrbBackdrop, useOrbScene, useSpin, type Stage } from '@/features/onboarding/orb/OrbScene';
import { STAGE_H, type Hero } from '@/features/onboarding/orb/scene';
import { orb } from '@/features/onboarding/orb/theme';
import {
  Big,
  Chips,
  Cta,
  Cta2,
  Field,
  Foot,
  Link,
  More,
  Muted,
  Note,
  NumRow,
  Options,
  Page,
  Pair,
  Points,
  Readout,
  Rows,
  Seg,
  Title,
  TopBar,
  type ReadoutValue,
} from '@/features/onboarding/orb/ui';
import { rotationCopy } from '@/session/copy';
import { DEFAULT_RULES, phoneOffSwitch, STRICT_EARLY_TEXT } from '@/screentime/rules';
import { useScreenTime } from '@/screentime/store';
import { formatMin, ladderText } from '@/screentime/summary';
import {
  applyTier,
  earnExerciseFor,
  FEELS,
  hoursBackPerWeek,
  stepWork,
  tierDetail,
  TIER_PLANS,
  TIERS,
  wakingDaysPerYear,
  type Feel,
} from '@/screentime/tiers';
import {
  aimFor,
  BIG_SET_EXERCISES,
  BIG_SET_MAX,
  BODY_NOW,
  BODY_TARGETS,
  bodyOf,
  defaultProfile,
  LIMITS,
  startProfile,
  useProfile,
  WHYS,
  type Aim,
  type BigSetExercise,
  type BodyNow,
  type BodyTarget,
  type Profile,
  type RepGoal,
} from '@/storage/profile';
import { SAFETY_FLAGS, useSettings, type SafetyFlag } from '@/storage/settings';
import { confirmRotationOff } from '@/session/rotationCheck';

type StepId = 'hook' | 'phone' | 'body' | 'tier' | 'you' | 'goal' | 'plan' | 'access' | 'rotation';
/** Steps shown once, on first launch: "Your goal and plan" in Settings goes straight to the body question. */
const FIRST_ONLY: StepId[] = ['hook', 'phone', 'tier'];
/** Steps that aren't questions (not counted in "n of 6"). */
const NOT_QUESTIONS: StepId[] = ['hook', 'access', 'rotation'];

/** The exercises shown first on Home for each aim. */
const FOCUS: Record<Aim, Exercise[]> = {
  'lose-fat': ['pushup', 'squat', 'plank', 'crunch', 'pullup', 'sidePlank'],
  'get-stronger': ['pushup', 'pullup', 'squat', 'plank'],
  // Opt-in exercises (backflips) are never offered here: they're turned on later, in Settings.
  'stay-active': offeredExercises(undefined),
  'less-screen': ['pushup', 'squat', 'plank', 'crunch', 'pullup', 'sidePlank'],
};

/**
 * First launch (and "Your goal and plan" in Settings). Screen time comes first: how much of the
 * day the phone takes and how it leaves you, then fitness as the way to earn it back (body now and
 * where to go, how tough), a few numbers, a goal and a plan with honest numbers. Then the camera,
 * and Screen Time setup with the chosen plan. Everything stays on the phone.
 *
 * One field of dots behind the words takes the shape of each step (Living light): a phone that
 * turns into a push-up and then an hour back, your body, a fill line, rings, an iris. The number
 * that matters counts up beneath it.
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const { redo } = useLocalSearchParams<{ redo?: string }>();
  const [settings, updateSettings] = useSettings();
  const [saved, setProfile] = useProfile();
  const screenTime = useScreenTime();
  // A saved profile is the starting point whenever there is one (redo, or settings lost while the profile survived).
  // Coming back later to add a weight (setup was skipped): start from Stay active, not a weight-loss goal.
  // A first launch starts from the screen-time goal until a body direction is picked.
  const [p, setP] = useState<Profile>(() => (saved ? { ...saved } : { ...defaultProfile(), aim: redo ? 'stay-active' : 'less-screen' }));
  // The tier step needs Screen Time on this phone; without it the plan is about workouts only.
  const canBlock = screenTime.availability !== 'unsupported';
  const [safety, setSafety] = useState<SafetyFlag[]>(settings.safety);
  const set = (patch: Partial<Profile>) => setP((d) => ({ ...d, ...patch }));

  const steps = useMemo<StepId[]>(
    () =>
      (['hook', 'phone', 'body', 'tier', 'you', 'goal', 'plan', 'access', 'rotation'] as StepId[]).filter(
        (s) =>
          (!redo || !FIRST_ONLY.includes(s)) &&
          (s !== 'tier' || canBlock) &&
          (s !== 'rotation' || (Platform.OS === 'ios' && settings.orientation === 'landscape')),
      ),
    [redo, canBlock, settings.orientation],
  );
  const [at, setAt] = useState<StepId>(steps[0]);
  // Which way the words move: forward rises from below, back comes down from above.
  const [dir, setDir] = useState(1);
  const index = steps.indexOf(at);
  const next = () => {
    setDir(1);
    if (index === steps.length - 1) finish();
    else setAt(steps[index + 1]);
  };
  /** Skip the questions: no goal, just count reps. */
  const [skipped, setSkipped] = useState(false);
  const back = () => {
    setDir(-1);
    // Skipped straight to the camera: Back returns to the intro, and the questions count again.
    if (skipped && at === 'access') {
      setSkipped(false);
      setAt(steps[0]);
      return;
    }
    if (index > 0) setAt(steps[index - 1]);
    else if (redo && router.canGoBack()) router.back();
  };

  const finish = () => {
    if (!skipped) setProfile(startProfile(p, saved));
    // A heart condition or recent injury starts gently.
    const gentle = safety.includes('heart') || safety.includes('injury');
    // A strength goal starts with its own exercise (the big set's), then the rest.
    // Otherwise, with Screen Time, the exercise the plan's prices were shown in comes first.
    const goalEx = p.aim === 'get-stronger' && p.repGoal ? p.repGoal.exercise : null;
    const lead = goalEx ?? (canBlock ? earnExerciseFor(p.bodyNow, p.bodyTarget) : null);
    const focus = lead ? [lead, ...FOCUS[p.aim].filter((e) => e !== lead)] : FOCUS[p.aim];
    const first = skipped ? settings.exercise : focus[0];
    updateSettings({
      experience: settings.experience ?? 'guided',
      difficulty: gentle ? 'easy' : redo ? settings.difficulty : 'medium',
      focus: skipped ? [] : focus,
      exercise: first,
      safety,
    });
    if (redo && router.canGoBack()) {
      router.back();
      return;
    }
    // First launch ends on Today. With a plan, Screen Time setup opens on top of it first (with the
    // chosen tier) and returns there; without Screen Time, or skipping the questions, Today straight away.
    router.replace('/');
    if (!skipped && canBlock && !screenTime.meta.setUp)
      router.push({ pathname: '/screen-time/setup', params: { tier: p.tier, feel: p.feel.join(','), ex: earnExerciseFor(p.bodyNow, p.bodyTarget), intro: '1' } });
  };

  const questions: StepId[] = steps.filter((s) => !NOT_QUESTIONS.includes(s));
  const qIndex = questions.indexOf(at);
  const props: StepProps = {
    p,
    set,
    next,
    safety,
    setSafety,
    canBlock,
    dir,
    bottomInset: insets.bottom,
    skip: () => {
      setDir(1);
      setSkipped(true);
      setAt('access');
    },
  };

  // The picture's place: across the top on a phone held upright, on the left when it's on its side.
  // A short screen (a small phone, or the sheet on iPhone) gets a smaller picture, not a cut-off one.
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const wide = size.width > size.height && size.height < 600;
  const avail = size.height - insets.top - insets.bottom;
  const leftW = wide ? Math.round(size.width * 0.44) : 0;
  const k = wide ? Math.min(1, avail / STAGE_H) : Math.min(1, Math.max(0.74, avail / 760));
  const stageH = STAGE_H * k;
  const stage: Stage = wide
    ? { left: insets.left, top: insets.top + Math.max(0, (avail - stageH) / 2), width: leftW - insets.left, k }
    : { left: insets.left, top: insets.top, width: size.width - insets.left - insets.right, k };
  const scene = useOrbScene();
  const spin = useSpin(scene);
  const hero = heroFor(at, p, safety);
  const readout = readoutFor(hero, p);

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (Math.abs(width - size.width) > 0.5 || Math.abs(height - size.height) > 0.5) setSize({ width, height });
      }}
    >
      <OrbBackdrop scene={scene} hero={hero} hours={p.phoneHours} stage={stage} screen={size} />
      {/* The picture can be spun with a finger; the number that matters sits under it. */}
      <View
        {...spin}
        style={[styles.hero, wide ? { left: stage.left, top: stage.top + 60, width: stage.width } : { left: stage.left, right: insets.right, top: insets.top + 60 }, { height: stageH - 60 }]}
      >
        <Readout r={readout} />
      </View>
      <View style={[styles.column, wide ? { left: leftW, right: insets.right } : { left: insets.left, right: insets.right }, { top: insets.top }]} pointerEvents="box-none">
        <TopBar back={index > 0 || !!redo} onBack={back} count={qIndex >= 0 ? `${qIndex + 1} of ${questions.length}` : null} />
        {!wide && <View style={{ height: stageH - 60 }} pointerEvents="none" />}
        <View style={styles.content}>
          <StepView key={at + (at === 'goal' ? goalMode(p, safety) : '')} at={at} {...props} />
        </View>
      </View>
    </View>
  );
}

interface StepProps {
  p: Profile;
  set: (patch: Partial<Profile>) => void;
  next: () => void;
  skip: () => void;
  safety: SafetyFlag[];
  setSafety: (s: SafetyFlag[]) => void;
  /** Screen Time works on this phone. */
  canBlock: boolean;
  /** 1 going forward, -1 going back: which way the words move in. */
  dir: number;
  bottomInset: number;
}

function StepView({ at, ...props }: StepProps & { at: StepId }) {
  switch (at) {
    case 'hook':
      return <HookStep {...props} />;
    case 'phone':
      return <PhoneStep {...props} />;
    case 'body':
      return <BodyStep {...props} />;
    case 'tier':
      return <TierStep {...props} />;
    case 'you':
      return <YouStep {...props} />;
    case 'goal':
      return <GoalStep {...props} />;
    case 'plan':
      return <PlanStep {...props} />;
    case 'access':
      return <AccessStep {...props} />;
    case 'rotation':
      return <RotationStep {...props} />;
  }
}

// ─── What the picture shows ─────────────────────────────────────────────────────────────────────

/** The weight-loss target: the lowest healthy one for the height, and whether there's room for any. */
function weightTarget(p: Profile) {
  const floor = Math.ceil(lowestHealthyKg(p.heightCm) * 2) / 2;
  // Room for a target above the floor (a kilo, so the lb field's lowest value stays under its highest). A goal
  // already set inside that room is kept: someone near their target can still change their pace or days.
  const hasTarget = p.targetKg !== null && p.targetKg >= floor && p.targetKg < p.weightKg;
  const tooLight = p.weightKg - 1 < floor && !hasTarget;
  const under = p.weightKg < lowestHealthyKg(p.heightCm);
  const suggested = Math.max(floor, Math.round(p.weightKg * 0.95 * 2) / 2);
  const target = p.targetKg !== null && p.targetKg < p.weightKg && p.targetKg >= floor ? p.targetKg : suggested;
  return { floor, tooLight, under, target };
}

/** Which goal question this is: no weight-loss goal, a weight, a big set, or just days a week. */
function goalMode(p: Profile, safety: SafetyFlag[]): 'stop' | 'weight' | 'reps' | 'days' {
  if (p.aim === 'lose-fat') {
    if (p.age < 18 || safety.includes('pregnancy') || weightTarget(p).tooLight) return 'stop';
    return 'weight';
  }
  return p.aim === 'get-stronger' ? 'reps' : 'days';
}

const DEFAULT_GOAL: RepGoal = { exercise: 'pushup', reps: 20 };
const statsOf = (p: Profile) => ({ heightCm: p.heightCm, weightKg: p.weightKg, sex: p.sex, muscular: p.muscular });

function heroFor(at: StepId, p: Profile, safety: SafetyFlag[]): Hero {
  switch (at) {
    case 'hook':
      return { kind: 'hook' };
    case 'phone':
      return { kind: 'phone', days: p.phoneHours !== null ? wakingDaysPerYear(p.phoneHours) : null };
    case 'body':
      return { kind: 'body', now: p.bodyNow, target: p.bodyTarget };
    case 'tier': {
      const t = tierNumbers(p);
      return { kind: 'tier', tier: p.tier, free: t.free, reps: t.beads };
    }
    case 'you':
      return { kind: 'you', stats: statsOf(p) };
    case 'goal': {
      const mode = goalMode(p, safety);
      if (mode === 'stop') return { kind: 'goal', mode };
      if (mode === 'weight') return { kind: 'goal', mode, from: p.weightKg, to: weightTarget(p).target };
      if (mode === 'reps') return { kind: 'goal', mode, exercise: (p.repGoal ?? DEFAULT_GOAL).exercise, stats: statsOf(p) };
      return { kind: 'goal', mode, days: p.daysPerWeek };
    }
    case 'plan':
      return { kind: 'plan', aim: p.aim };
    case 'access':
      return { kind: 'access' };
    case 'rotation':
      return { kind: 'rotation' };
  }
}

/**
 * The first step at a tier, in the exercise that suits the body answers: how many reps (or seconds
 * held), how long it opens, and the free time before it. `beads` is what the clock counts out: one
 * per rep, or one per 5 s of a hold.
 */
function tierNumbers(p: Profile) {
  const rules = applyTier(DEFAULT_RULES, p.tier, p.feel);
  const ex = earnExerciseFor(p.bodyNow, p.bodyTarget);
  const e = rules.earning;
  const r = e.rates[ex];
  const hold = r.per10s !== undefined;
  const first = hold
    ? r.per10s! > 0
      ? Math.ceil(Math.ceil((e.firstStepPe / r.per10s!) * 10 - 1e-9) / 5) * 5
      : 0
    : r.perCleanRep
      ? Math.ceil(e.firstStepPe / r.perCleanRep - 1e-9)
      : 0;
  return { ex, hold, first, beads: hold ? Math.round(first / 5) : first, stepMin: e.stepMin, free: rules.dailyLimitMin ?? 0 };
}

function readoutFor(h: Hero, p: Profile): ReadoutValue | null {
  const imp = p.units === 'imperial';
  switch (h.kind) {
    case 'phone':
      return h.days == null ? null : { v: h.days, l1: 'of 365 days a year', l2: 'awake, on your phone' };
    case 'tier': {
      const t = tierNumbers(p);
      return {
        v: t.first,
        l1: t.hold ? `seconds of ${EXERCISES[t.ex].unit} for ${t.stepMin} min` : `${EXERCISES[t.ex].unit} for ${t.stepMin} min`,
        l2: `after ${formatMin(t.free)} free`,
      };
    }
    case 'you': {
      const { ft, inch } = cmToFtIn(p.heightCm);
      return {
        v: imp ? Math.round(kgToLb(p.weightKg)) : Math.round(p.weightKg * 2) / 2,
        l1: imp ? 'lb' : 'kg',
        l2: `${imp ? `${ft} ft ${inch} in` : `${Math.round(p.heightCm)} cm`}, ${p.age} years`,
        half: !imp,
      };
    }
    case 'goal': {
      if (h.mode === 'days') return { v: h.days, l1: 'days a week', l2: 'about 10 minutes each' };
      if (h.mode === 'reps') {
        const g = p.repGoal ?? DEFAULT_GOAL;
        const hold = EXERCISES[g.exercise].kind === 'hold';
        return {
          v: g.reps,
          l1: hold ? (g.exercise === 'sidePlank' ? 'seconds each side' : 'seconds') : EXERCISES[g.exercise].unit,
          l2: hold ? 'held in good form' : 'in one set',
        };
      }
      if (h.mode === 'weight') {
        const u = imp ? 'lb' : 'kg';
        const kgU = (kg: number) => (imp ? Math.round(kgToLb(kg)) : Math.round(kg * 2) / 2);
        const plan = weightPlan(bodyOf(p), h.to, p.pace, undefined, planWorkoutKcalPerDay(p));
        return {
          v: kgU(h.to),
          l1: `${u}, your target`,
          l2: `from ${kgU(h.from)} ${u}${Number.isFinite(plan.weeks) ? `, about ${plan.weeks} weeks` : ''}`,
          half: !imp,
        };
      }
      return null;
    }
  }
  return null;
}

// ─── Steps ──────────────────────────────────────────────────────────────────────────────────────

function HookStep({ next, skip, canBlock, dir, bottomInset }: StepProps) {
  // Without Screen Time on this phone the story is just the exercises.
  return (
    <Page
      dir={dir}
      bottomInset={bottomInset}
      acts={[
        <Cta key="go" label="Make my plan" onPress={next} />,
        <Cta2 key="skip" label="Skip, just count reps" onPress={skip} />,
        <Foot key="foot">The camera only counts your reps. No video is saved or sent anywhere.</Foot>,
      ]}
    >
      <Title
        hook
        title={canBlock ? 'Scroll less.\nEarn it back.' : 'Every rep,\ncounted.'}
        detail={
          canBlock
            ? 'The apps that eat your day stay locked until you earn the time with push-ups, squats and planks, counted by your camera.'
            : 'Push-ups, squats and planks, counted by your camera, with honest calories for each set.'
        }
      />
    </Page>
  );
}

/** Daily phone time choices, in hours (null: not sure). */
const PHONE_HOURS: [number | null, string][] = [
  [1, '1 h'],
  [2, '2 h'],
  [3, '3 h'],
  [4, '4 h'],
  [5, '5 h'],
  [6, '6 h or more'],
  [null, 'Not sure'],
];

const FEEL_LABEL: Record<Feel, string> = {
  foggy: 'Foggy, slow to focus',
  time: 'Lose track of time',
  sleep: 'Up later than I meant',
  start: 'Hard to start work',
};

/** Phone time and how it leaves you, on one screen: both shape the plan. The days a year count up under the picture. */
function PhoneStep({ p, set, next, dir, bottomInset }: StepProps) {
  const [picked, setPicked] = useState(p.phoneHours !== null);
  const toggle = (f: Feel) => set({ feel: p.feel.includes(f) ? p.feel.filter((x) => x !== f) : [...p.feel, f] });
  const adds = [p.feel.includes('sleep') && 'a bedtime lock', p.feel.includes('start') && 'a weekday work lock'].filter(Boolean);
  return (
    <Page
      dir={dir}
      bottomInset={bottomInset}
      acts={[
        <Cta key="go" label="Continue" disabled={!picked} onPress={next} />,
        <Foot key="foot">In a 2025 study of 467 adults, two weeks with less mobile internet on their phones improved their focus and mood.</Foot>,
      ]}
    >
      <Title title="How long is your phone in your hand each day?" detail="A guess is fine." />
      <Field>
        <Chips
          label="Hours a day"
          options={PHONE_HOURS.map(([h, label]) => ({ v: h, label }))}
          value={picked ? p.phoneHours : undefined}
          onChange={(h) => {
            setPicked(true);
            set({ phoneHours: h });
          }}
        />
      </Field>
      <Field label="After scrolling, you feel (optional)">
        <Chips multi options={FEELS.map((f) => ({ v: f, label: FEEL_LABEL[f] }))} value={p.feel} onChange={toggle} />
      </Field>
      {adds.length > 0 && <Muted>Your plan adds {adds.join(' and ')}.</Muted>}
    </Page>
  );
}

const BODY_NOW_LABEL: Record<BodyNow, string> = {
  slim: 'Slim',
  average: 'Average',
  athletic: 'Athletic',
  strong: 'Strong',
  larger: 'Larger',
};

const BODY_TARGET_TEXT: Record<BodyTarget, { title: string; detail: string }> = {
  leaner: { title: 'Leaner', detail: 'Lose fat at a safe pace, with a daily calorie number.' },
  stronger: { title: 'Stronger', detail: 'Work up to a big set: push-ups, pull-ups, squats or a long plank.' },
  fitter: { title: 'Fitter, same shape', detail: 'A few short workouts every week, counted for you.' },
  move: { title: 'Just move more', detail: 'Move instead of scroll. No body goal.' },
};

function BodyStep({ p, set, next, dir, bottomInset }: StepProps) {
  const pickTarget = (t: BodyTarget) =>
    set({
      bodyTarget: t,
      aim: aimFor(t),
      repGoal: t === 'stronger' ? (p.repGoal ?? DEFAULT_GOAL) : p.repGoal,
    });
  return (
    <Page
      dir={dir}
      bottomInset={bottomInset}
      acts={[
        <Cta key="go" label="Continue" onPress={next} />,
        ...(p.bodyTarget === null && p.bodyNow === null
          ? [<Foot key="foot">Skip both and your plan is about screen time, with workouts to earn it.</Foot>]
          : []),
      ]}
    >
      <Title title="What's your aim?" detail="Both questions are optional and stay on this phone." />
      <Field label="Your body now">
        <Chips
          label="Your body now"
          options={BODY_NOW.map((b) => ({ v: b, label: BODY_NOW_LABEL[b] }))}
          value={p.bodyNow ?? undefined}
          // Tap again to clear. "Strong" switches the calorie maths to the one for muscular builds.
          onChange={(b) => set(p.bodyNow === b ? { bodyNow: null, muscular: false } : { bodyNow: b, muscular: b === 'strong' })}
        />
      </Field>
      <Field label="Where you want to go">
        <Options
          label="Where you want to go"
          options={BODY_TARGETS.map((t) => ({ v: t, ...BODY_TARGET_TEXT[t] }))}
          value={p.bodyTarget}
          onChange={pickTarget}
        />
      </Field>
      <More label="+ Add what would make it worth it (optional)" open={p.why.length > 0}>
        <Field label="What would make it worth it?">
          <Chips
            multi
            options={WHYS.map((w) => ({ v: w, label: WHY_LABELS[w] }))}
            value={p.why}
            onChange={(w) => set({ why: p.why.includes(w) ? p.why.filter((x) => x !== w) : [...p.why, w] })}
          />
        </Field>
      </More>
    </Page>
  );
}

/** Why the plan's numbers are in this exercise, said under the tier question. */
const EARN_WHY: Record<Exercise, string> = {
  squat: 'Shown in squats: big muscles, done anywhere.',
  pushup: 'Shown in push-ups, for strength.',
  plank: 'Shown in planks, for all-round fitness.',
  pullup: 'Shown in pull-ups.',
  crunch: 'Shown in crunches.',
  sidePlank: 'Shown in side planks.',
  backflip: 'Shown in backflips.',
};

function TierStep({ p, set, next, dir, bottomInset }: StepProps) {
  const rules = applyTier(DEFAULT_RULES, p.tier, p.feel);
  const locks = rules.lockTimes.map((l) => l.name).join(' and ');
  const strict = TIER_PLANS[p.tier].strictness;
  const ex = earnExerciseFor(p.bodyNow, p.bodyTarget);
  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="Continue" onPress={next} />]}>
      <Title
        title="How tough should it be?"
        detail={`${EARN_WHY[ex]} Every exercise earns time. You can change this later in Screen time.`}
      />
      <Field>
        <Options
          label="How tough"
          options={TIERS.map((t) => ({ v: t, title: TIER_PLANS[t].title, detail: tierDetail(t, ex) }))}
          value={p.tier}
          onChange={(tier) => set({ tier })}
        />
      </Field>
      <Rows
        rows={[
          ['Free each day', formatMin(rules.dailyLimitMin ?? 0)],
          ['After that', ladderText(rules, 3, ex, EXERCISES[ex].unit)],
          ['Earn up to', `${formatMin(rules.earning.dailyCapMin)} a day`],
          ['Lock times', locks],
          ['Strictness', strict === 'nudge' ? 'Nudge' : strict === 'strict' ? 'Strict' : 'Standard'],
        ]}
      />
      {p.tier === 'committed' && (
        <Note>{`Strict lasts 7 days: no unlocks, and apps can’t come off the list. ${STRICT_EARLY_TEXT} ${phoneOffSwitch(Platform.OS)}`}</Note>
      )}
    </Page>
  );
}

const SEXES: [Sex, string][] = [
  ['female', 'Female'],
  ['male', 'Male'],
  ['unspecified', 'Rather not say'],
];

const ACTIVITY: { value: Activity; title: string; detail: string }[] = [
  { value: 'low', title: 'Mostly sitting', detail: 'Desk work, little walking.' },
  { value: 'some', title: 'Some', detail: 'On your feet some of the day: walking, standing, light work.' },
  { value: 'high', title: 'Very active', detail: 'A physical job or regular sport.' },
];

/** Short chip labels for the health answers (the full wording is read out by screen readers). */
const SAFETY_SHORT: Record<SafetyFlag, string> = {
  heart: 'Heart or blood pressure',
  back: 'Lower back',
  neck: 'Neck or shoulder',
  wrist: 'Wrists',
  pregnancy: 'Pregnant or new baby',
  injury: 'Recent injury',
};

const clampH = (cm: number) => Math.min(LIMITS.heightCm[1], Math.max(LIMITS.heightCm[0], cm));

function YouStep({ p, set, next, safety, setSafety, dir, bottomInset }: StepProps) {
  const imperial = p.units === 'imperial';
  const { ft, inch } = cmToFtIn(p.heightCm);
  const toggle = (f: SafetyFlag) => setSafety(safety.includes(f) ? safety.filter((x) => x !== f) : [...safety, f]);
  // A calorie plan needs sex, height and activity; otherwise weight and age are enough for each set's calories.
  const full = p.aim === 'lose-fat' || p.aim === 'get-stronger';
  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="Continue" onPress={next} />]}>
      <Title
        title="A bit about you"
        detail={
          full
            ? 'Used for your calorie plan and the calories each set burns. It stays on this phone.'
            : 'Your weight gives the calories each set burns. It stays on this phone.'
        }
      />
      <Seg
        label="Units"
        value={p.units}
        options={[
          ['metric', 'kg and cm'],
          ['imperial', 'lb and ft'],
        ]}
        onChange={(units) => set({ units })}
      />
      {full && <Seg label="Sex" value={p.sex} options={SEXES} onChange={(sex) => set({ sex })} />}
      {full && p.sex === 'unspecified' && <Muted>Calorie needs differ by sex, so the plan uses a midpoint. It may be off by about 80 kcal a day.</Muted>}
      <Pair>
        <NumRow label="Age" value={p.age} onChange={(age) => set({ age })} min={LIMITS.age[0]} max={LIMITS.age[1]} />
        {imperial ? (
          <NumRow
            label="Weight"
            value={Math.round(kgToLb(p.weightKg))}
            onChange={(lb) => set({ weightKg: lbToKg(lb) })}
            min={Math.round(kgToLb(LIMITS.weightKg[0]))}
            max={Math.round(kgToLb(LIMITS.weightKg[1]))}
            unit="lb"
          />
        ) : (
          <NumRow
            label="Weight"
            value={p.weightKg}
            onChange={(weightKg) => set({ weightKg })}
            min={LIMITS.weightKg[0]}
            max={LIMITS.weightKg[1]}
            step={0.5}
            decimals={1}
            unit="kg"
          />
        )}
      </Pair>
      {!full ? null : imperial ? (
        <Pair>
          <NumRow label="Height" value={ft} onChange={(f) => set({ heightCm: clampH(ftInToCm(f, inch)) })} min={4} max={7} unit="ft" />
          <NumRow
            label="and"
            a11yName="Height inches"
            value={inch}
            onChange={(i) => set({ heightCm: clampH(ftInToCm(ft, i)) })}
            min={0}
            max={11}
            unit="in"
          />
        </Pair>
      ) : (
        <NumRow
          label="Height"
          value={p.heightCm}
          onChange={(heightCm) => set({ heightCm })}
          min={LIMITS.heightCm[0]}
          max={LIMITS.heightCm[1]}
          unit="cm"
        />
      )}
      {full && (
        <Seg
          label="Outside workouts, you are"
          value={p.activity}
          options={ACTIVITY.map((a) => [a.value, a.title])}
          onChange={(activity) => set({ activity })}
          hint={ACTIVITY.find((a) => a.value === p.activity)?.detail}
        />
      )}
      {full && (
        <More label="+ Make the numbers more accurate (optional)" open={p.muscular || p.waistCm !== null}>
          <Seg
            label="Build"
            value={p.muscular ? 'muscular' : 'average'}
            options={[
              ['average', 'Average'],
              ['muscular', 'I lift / very muscular'],
            ]}
            onChange={(v) => set({ muscular: v === 'muscular' })}
          />
          <WaistField p={p} set={set} />
        </More>
      )}
      <Field label="Anything to take care with? Optional">
        <Chips multi options={SAFETY_FLAGS.map((f) => ({ v: f, label: SAFETY_SHORT[f], a11y: SAFETY_LABELS[f] }))} value={safety} onChange={toggle} />
      </Field>
      {(safety.includes('heart') || safety.includes('injury')) && (
        <Note>Check with your doctor before you start. Trueline will start you on Easy, and you can stop any time.</Note>
      )}
    </Page>
  );
}

/** Optional waist, for a body-fat estimate (Relative Fat Mass). It never changes workout calories. */
function WaistField({ p, set }: Pick<StepProps, 'p' | 'set'>) {
  const imperial = p.units === 'imperial';
  if (p.waistCm === null) return <Link label="Add your waist for a body-fat estimate (optional)" onPress={() => set({ waistCm: p.sex === 'female' ? 80 : 90 })} />;
  const bf = relativeFatMass(p.sex, p.heightCm, p.waistCm);
  return (
    <View>
      <NumRow
        label="Waist, at the navel, relaxed"
        value={imperial ? Math.round(p.waistCm / 2.54) : p.waistCm}
        onChange={(v) => set({ waistCm: imperial ? v * 2.54 : v })}
        min={imperial ? 20 : LIMITS.waistCm[0]}
        max={imperial ? 79 : LIMITS.waistCm[1]}
        unit={imperial ? 'in' : 'cm'}
      />
      {bf !== null && (
        <Muted>{`Body fat about ${Math.round(bf)}% (give or take 5), from your waist and height. Measure again from Your goal and plan to see it change.`}</Muted>
      )}
      <Link muted label="Remove waist" onPress={() => set({ waistCm: null })} />
    </View>
  );
}

function GoalStep(props: StepProps) {
  const { p, set, safety, dir, bottomInset } = props;
  if (p.aim === 'lose-fat' && (p.age < 18 || safety.includes('pregnancy'))) {
    return (
      <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="Stay active instead" onPress={() => set({ aim: 'stay-active' })} />]}>
        <Title
          title="Let's not set a weight-loss goal"
          detail={
            p.age < 18
              ? 'Under 18, your body is still growing, so Trueline won’t set a weight or calorie target. Regular workouts are the plan.'
              : 'While pregnant or soon after birth, dieting to lose weight isn’t advised. Ask your midwife or doctor what suits you; gentle, regular workouts are the plan here.'
          }
        />
      </Page>
    );
  }
  if (p.aim === 'lose-fat') return <WeightGoal {...props} />;
  if (p.aim === 'get-stronger') return <StrengthGoal {...props} />;
  return <ActiveGoal {...props} />;
}

function WeightGoal({ p, set, next, dir, bottomInset }: StepProps) {
  const { floor, tooLight, under, target } = weightTarget(p);
  useEffect(() => {
    if (!tooLight && p.targetKg !== target) set({ targetKg: target });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tooLight, target]);

  if (tooLight) {
    return (
      <Page
        dir={dir}
        bottomInset={bottomInset}
        acts={[<Cta key="go" label="Get stronger instead" onPress={() => set({ aim: 'get-stronger', repGoal: p.repGoal ?? DEFAULT_GOAL })} />]}
      >
        <Title
          title={under ? 'Losing weight isn’t advised for you' : 'You are already at a healthy weight'}
          detail={
            under
              ? `At your height, a healthy weight starts at ${weight(floor, p.units)}, so Trueline won't set a weight-loss goal. Building strength is a better aim.`
              : `At your height, going under ${weight(floor, p.units)} would put you below a healthy weight (BMI 18.5), so Trueline won't set a weight-loss goal. Building strength is a better aim.`
          }
        />
      </Page>
    );
  }

  const plan = weightPlan(bodyOf(p), target, p.pace, undefined, planWorkoutKcalPerDay(p));
  const imperial = p.units === 'imperial';
  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="See my plan" onPress={next} />]}>
      <Title title="Where do you want to get to?" detail={`You weigh ${weight(p.weightKg, p.units)} now.`} />
      {imperial ? (
        <NumRow
          label="Target weight"
          value={Math.round(kgToLb(target))}
          onChange={(lb) => set({ targetKg: Math.max(floor, Math.min(p.weightKg - 0.5, lbToKg(lb))) })}
          min={Math.ceil(kgToLb(floor))}
          max={Math.floor(kgToLb(p.weightKg - 0.5))}
          unit="lb"
        />
      ) : (
        <NumRow
          label="Target weight"
          value={target}
          onChange={(kg) => set({ targetKg: kg })}
          min={floor}
          max={p.weightKg - 0.5}
          step={0.5}
          decimals={1}
          unit="kg"
        />
      )}
      <Muted>The lowest target for your height is {weight(floor, p.units)}.</Muted>
      <Seg
        label="How fast"
        value={String(p.pace)}
        options={PACES.map((pace) => [String(pace), pace === 0.25 ? 'Gentle' : pace === 0.5 ? 'Steady' : 'Faster'])}
        onChange={(v) => set({ pace: Number(v) as Pace })}
        hint={`${paceLabel(p.pace, p.units)}: ${p.pace === 0.25 ? 'easy to keep up.' : p.pace === 0.5 ? 'the usual advice.' : 'needs a bigger change in eating.'}`}
      />
      <Muted style={{ color: orb.ink2, fontSize: 15, lineHeight: 22.5, marginTop: 16 }}>
        {Number.isFinite(plan.weeks)
          ? `${plan.floored ? 'Without eating too little, that' : 'That'} gets you to ${weight(target, p.units)} by about ${dayMonth(plan.by)}, in ${plan.weeks} weeks, counting your ${p.daysPerWeek} workouts a week.`
          : 'Your body already runs on very little, so eating less is not safe. Workouts and strength are the way forward.'}
      </Muted>
      <DaysPicker {...{ p, set }} />
    </Page>
  );
}

/** Each big-set exercise: a line about it, where a goal starts, how it steps, and a tip. */
const BIG_SET: Record<BigSetExercise, { d: string; start: number; step: number; tip: string }> = {
  pushup: { d: 'Chest, shoulders and arms', start: 20, step: 1, tip: 'A good first target is about twice what you can do today.' },
  pullup: { d: 'Back and arms, at a bar', start: 8, step: 1, tip: 'Can’t do one yet? Set 1. Slow lowering from the top and long dead hangs build up to it.' },
  squat: { d: 'Legs and hips, standing', start: 30, step: 1, tip: 'Hips down to knee height counts as a rep.' },
  crunch: { d: 'Core, lying on your back', start: 25, step: 1, tip: 'Shoulders off the floor, lower back down.' },
  plank: { d: 'Whole core, a timed hold', start: 60, step: 5, tip: 'Only time in a straight line counts.' },
  sidePlank: { d: 'Side core, timed, each side', start: 45, step: 5, tip: 'Held on each side; the shorter side counts.' },
};

/** The big set: the dotted body acts out the exercise picked, and the goal counts up beneath it. */
function StrengthGoal({ p, set, next, dir, bottomInset }: StepProps) {
  const g = p.repGoal ?? DEFAULT_GOAL;
  const e = BIG_SET[g.exercise];
  const hold = EXERCISES[g.exercise].kind === 'hold';
  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="See my plan" onPress={next} />]}>
      <Title title="Pick your big set" detail="One set, strict form, counted by the camera." />
      <Field label="Exercise">
        <Options
          label="Exercise"
          options={BIG_SET_EXERCISES.map((x) => ({ v: x, title: EXERCISES[x].label, detail: BIG_SET[x].d }))}
          value={g.exercise}
          onChange={(exercise) => set({ repGoal: { exercise, reps: BIG_SET[exercise].start } })}
        />
      </Field>
      <NumRow
        label={hold ? (g.exercise === 'sidePlank' ? 'Seconds in one hold, each side' : 'Seconds in one hold') : 'Reps in one set'}
        value={g.reps}
        onChange={(reps) => set({ repGoal: { ...g, reps } })}
        step={e.step}
        min={e.step}
        max={BIG_SET_MAX[g.exercise]}
        unit={hold ? 's' : undefined}
      />
      <Muted>{e.tip}</Muted>
      <DaysPicker {...{ p, set }} />
    </Page>
  );
}

function ActiveGoal({ p, set, next, dir, bottomInset }: StepProps) {
  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="See my plan" onPress={next} />]}>
      <Title
        title="How many days a week?"
        detail={
          p.aim === 'less-screen'
            ? 'On workout days your sets earn screen time back. Each workout is about 10 minutes; two days is a good start.'
            : 'Each workout is about 10 minutes of sets. Two days is a good start.'
        }
      />
      <DaysPicker {...{ p, set }} hideLabel />
    </Page>
  );
}

function DaysPicker({ p, set, hideLabel }: Pick<StepProps, 'p' | 'set'> & { hideLabel?: boolean }) {
  return (
    <Field label={hideLabel ? undefined : 'Workout days a week'}>
      <Chips
        label="Workout days a week"
        options={[2, 3, 4, 5, 6, 7].map((n) => ({ v: n, label: `${n} days` }))}
        value={p.daysPerWeek}
        onChange={(n) => set({ daysPerWeek: n })}
      />
    </Field>
  );
}

/** The other exercises that earn time, in words: "Push-ups, pull-ups, crunches and planks". */
function alsoCount(shown: Exercise): string {
  const words: [Exercise, string][] = [
    ['pushup', 'push-ups'],
    ['pullup', 'pull-ups'],
    ['squat', 'squats'],
    ['crunch', 'crunches'],
    ['plank', 'planks'],
  ];
  const rest = words.filter(([e]) => e !== shown).map(([, w]) => w);
  const text = `${rest.slice(0, -1).join(', ')} and ${rest[rest.length - 1]}`;
  return text[0].toUpperCase() + text.slice(1);
}

function PlanStep({ p, next, safety, canBlock, dir, bottomInset }: StepProps) {
  const st = applyTier(DEFAULT_RULES, p.tier, p.feel);
  const tierPlan = TIER_PLANS[p.tier];
  const b = bodyOf(p);
  const maint = maintenance(b);
  const perWorkout = workoutKcal({ weightKg: p.weightKg, heightCm: p.heightCm, sex: p.sex });
  const week = perWorkout.kcal * p.daysPerWeek;
  const noDiet = safety.includes('pregnancy') || p.age < 18;
  const burn: [string, string] = ['Your workouts burn', `about ${kcal(week)} kcal a week`];
  const lose = p.aim === 'lose-fat' && p.targetKg !== null && !noDiet;
  const plan = lose ? weightPlan(b, p.targetKg!, p.pace, undefined, planWorkoutKcalPerDay(p)) : null;

  // One headline number and a few plain rows.
  let head: ReactNode;
  let rows: [string, string][] = [burn];
  let note: string | null = null;
  if (plan && Number.isFinite(plan.weeks)) {
    const sub = `kcal a day, to reach ${weight(p.targetKg!, p.units)}${Number.isFinite(plan.by) ? ` by ${dayMonth(plan.by)}` : ''}`;
    head = <Big feature label="Eat about this much a day" value={Math.round(plan.eatKcal)} format={kcal} unit="kcal" sub={sub} a11y={`Eat about ${kcal(plan.eatKcal)} ${sub}`} />;
    rows = [
      ['Your body uses', `about ${kcal(maint)} kcal a day`],
      ['You lose about', plan.floored ? weeklyLoss((plan.dailyDeficit * 7) / 7700, p.units) : paceLabel(p.pace, p.units)],
      burn,
    ];
    if (plan.floored) note = `A little slower than ${paceLabel(p.pace, p.units)}, so you never eat less than your body needs at rest.`;
  } else if (p.aim === 'get-stronger' && p.repGoal) {
    const fuel = strengthFuel(b);
    const g = p.repGoal;
    const hold = EXERCISES[g.exercise].kind === 'hold';
    head = <Big feature label="Your goal" value={g.reps} unit={hold ? 's' : undefined} sub={repGoalUnit(g)} a11y={`Your goal: ${g.reps} ${repGoalUnit(g)}`} />;
    rows = [
      ['Train', `${p.daysPerWeek} days a week`],
      ['Protein', `about ${fuel.proteinG} g a day`],
      ...(noDiet ? [] : ([['Eat', `about ${kcal(fuel.eatKcal)} kcal a day`]] as [string, string][])),
      burn,
    ];
  } else if (p.aim === 'less-screen' && canBlock && p.phoneHours !== null && hoursBackPerWeek(p.phoneHours, tierPlan.dailyLimitMin) > 0) {
    const back = hoursBackPerWeek(p.phoneHours, tierPlan.dailyLimitMin);
    const sub = `a week, compared with ${p.phoneHours} h a day now`;
    head = <Big feature label="Your plan gives back" value={back} unit="h" sub={sub} a11y={`Your plan gives back ${back} hours ${sub}`} />;
    rows = [['Workouts', `${p.daysPerWeek} days a week, about 10 minutes`], ['Also count', alsoCount(earnExerciseFor(p.bodyNow, p.bodyTarget))], burn];
  } else if (p.aim === 'less-screen') {
    const t = tierNumbers(p);
    const step = formatMin(t.stepMin);
    const sub = `${t.hold ? `seconds of ${EXERCISES[t.ex].unit} ` : ''}for ${step}, then twice the work for each ${step} after`;
    const text = `${step} for ${stepWork(st.earning.rates, t.ex, st.earning.firstStepPe)}, then twice the work for each ${step} after`;
    head = <Big feature label="Earn more screen time" value={t.first} unit={t.hold ? 's' : EXERCISES[t.ex].unit} sub={sub} a11y={text} />;
    rows = [['Workouts', `${p.daysPerWeek} days a week, about 10 minutes`], ['Also count', alsoCount(earnExerciseFor(p.bodyNow, p.bodyTarget))], burn];
  } else {
    head = (
      <Big
        feature
        label="Your week"
        value={p.daysPerWeek}
        sub="workout days, about 10 minutes each"
        a11y={`${p.daysPerWeek} workout days a week, about 10 minutes each`}
      />
    );
  }

  return (
    <Page dir={dir} bottomInset={bottomInset} acts={[<Cta key="go" label="Looks good" onPress={next} />]}>
      <Title title="Your plan" detail="Change any of it later in Settings and Screen time." />
      {head}
      <Rows rows={rows} />
      {note && <Muted>{note}</Muted>}
      {canBlock && (
        <Rows
          label="Your screen time"
          rows={[
            ['Free each day', formatMin(st.dailyLimitMin ?? 0)],
            ['After that', ladderText(st, 3, earnExerciseFor(p.bodyNow, p.bodyTarget), EXERCISES[earnExerciseFor(p.bodyNow, p.bodyTarget)].unit)],
            ['Earn up to', `${formatMin(st.earning.dailyCapMin)} a day`],
            ['Lock times', st.lockTimes.map((l) => l.name).join(' and ')],
            ['How tough', tierPlan.title],
          ]}
        />
      )}
      {noDiet && (
        <Note>
          {p.age < 18
            ? 'Under 18, your body is still growing: Trueline won’t set a calorie target. Workouts and a varied diet are the plan.'
            : 'While pregnant or soon after birth, don’t diet to lose weight. Ask your midwife or doctor what suits you.'}
        </Note>
      )}
      <Muted>{lose ? 'Not medical advice. Your weekly weigh-in is the real check.' : 'Not medical advice.'}</Muted>
    </Page>
  );
}

/** A weekly loss in the user's units, to the nearest 0.25 lb or 0.05 kg. */
const weeklyLoss = (kg: number, units: Profile['units']) =>
  units === 'imperial' ? `${Math.round(kgToLb(kg) * 4) / 4} lb a week` : `${Math.round(kg * 20) / 20} kg a week`;

function AccessStep({ next, dir, bottomInset }: StepProps) {
  const camera = useCameraPermission();
  const [motion, setMotion] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [asked, setAsked] = useState(false);

  const ask = async () => {
    const ok = camera.hasPermission || (await camera.requestPermission());
    // Only after the answer: "Camera access is off" must not show behind the system prompt.
    setAsked(true);
    try {
      const m = await DeviceMotion.getPermissionsAsync();
      // Android's motion sensors need no permission (expo-sensors would ask for "physical activity", which isn't needed).
      const granted = Platform.OS === 'android' || m.granted || (m.canAskAgain && (await DeviceMotion.requestPermissionsAsync()).granted);
      setMotion(granted ? 'granted' : 'denied');
    } catch {
      setMotion('denied');
    }
    if (ok) next();
  };

  const deniedCamera = asked && !camera.hasPermission;
  const motionOff = motion === 'denied' ? [<Foot key="motion">Motion is off: the level check will ask you to confirm the phone is set instead.</Foot>] : [];
  return (
    <Page
      dir={dir}
      bottomInset={bottomInset}
      acts={
        deniedCamera
          ? [
              <Cta key="settings" label="Open Settings" onPress={() => void Linking.openSettings()} />,
              <Cta2 key="without" label="Continue without camera" onPress={next} />,
              ...motionOff,
            ]
          : [
              <Cta key="go" label={camera.hasPermission ? 'Continue' : 'Allow camera'} onPress={() => void ask()} />,
              ...(camera.hasPermission ? [] : [<Cta2 key="later" label="Not now" onPress={next} />]),
              ...motionOff,
            ]
      }
    >
      <Title title="Trueline needs your camera to see your reps" />
      <Points
        items={[
          'It runs on this phone. Nothing is recorded or uploaded.',
          'The camera is only on while a set is running.',
          'Motion sensors check the phone stands level, so angles read true.',
        ]}
      />
      {deniedCamera && <Note>Camera access is off. You can turn it on in Settings any time; until then you can still explore the guides.</Note>}
    </Page>
  );
}

function RotationStep({ next, dir, bottomInset }: StepProps) {
  const c = rotationCopy(Platform.OS);
  const ios = Platform.OS === 'ios';
  return (
    <Page
      dir={dir}
      bottomInset={bottomInset}
      acts={[
        <Cta
          key="go"
          label={c.ok.replace(', start', '')}
          onPress={() => {
            confirmRotationOff();
            next();
          }}
        />,
      ]}
    >
      {/* On iPhone the steps below say how, so the paragraph only says why (its first sentence). */}
      <Title title={c.title} detail={ios ? c.body.slice(0, c.body.indexOf('. ') + 1) : c.body} />
      {ios && (
        <Points
          items={[
            'Swipe down from the top-right corner of the screen.',
            'Find the lock with a circular arrow. If it is highlighted, tap it so it turns off.',
            "That's it: the picture now turns with the phone.",
          ]}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: orb.bg },
  hero: { position: 'absolute' },
  column: { position: 'absolute', bottom: 0 },
  content: { flex: 1 },
});
