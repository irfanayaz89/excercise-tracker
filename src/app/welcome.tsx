import { router, useLocalSearchParams } from 'expo-router';
import { DeviceMotion } from 'expo-sensors';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraPermission } from 'react-native-vision-camera';
import { EXERCISE_IDS } from '@/engine/exercises';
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
import { ProjectionCard } from '@/features/energy/Projection';
import { FocusArt } from '@/features/onboarding/FocusArt';
import { FeatureCard, Glass, Glow, onFeaturePalette } from '@/features/today/Surfaces';
import { planWorkoutKcalPerDay } from '@/fitness/goal';
import { rotationCopy } from '@/session/copy';
import { DEFAULT_RULES } from '@/screentime/rules';
import { useScreenTime } from '@/screentime/store';
import { formatMin, ladderText, workText } from '@/screentime/summary';
import { applyTier, FEELS, hoursBackPerWeek, TIER_PLANS, TIERS, wakingDaysPerYear, type Feel } from '@/screentime/tiers';
import {
  aimFor,
  BODY_NOW,
  BODY_TARGETS,
  bodyOf,
  defaultProfile,
  LIMITS,
  startProfile,
  useProfile,
  WHYS,
  type Aim,
  type BodyNow,
  type BodyTarget,
  type Profile,
} from '@/storage/profile';
import { SAFETY_FLAGS, useSettings, type SafetyFlag } from '@/storage/settings';
import { NumberField } from '@/ui/NumberField';
import { Body, Button, Chip, Display, Label, LinkText, Strong } from '@/ui/primitives';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Atmosphere, usePalette } from '@/ui/palette';
import { Actions, fadeIn, Stagger } from '@/ui/Stagger';
import { BackPill, ProgressBar, useTopPad } from '@/ui/StepChrome';
import { AccentFill } from '@/ui/AccentFill';
import { confirmRotationOff } from '@/session/rotationCheck';
import { color, font, space, type } from '@/ui/theme';

type StepId = 'hook' | 'phone' | 'body' | 'tier' | 'you' | 'goal' | 'plan' | 'access' | 'rotation';
/** Steps shown once, on first launch: "Your goal and plan" in Settings goes straight to the body question. */
const FIRST_ONLY: StepId[] = ['hook', 'phone', 'tier'];
/** Steps that aren't questions (no progress dots). */
const NOT_QUESTIONS: StepId[] = ['hook', 'access', 'rotation'];

/** The exercises shown first on Home for each aim. */
const FOCUS: Record<Aim, Exercise[]> = {
  'lose-fat': ['pushup', 'plank', 'crunch', 'pullup', 'sidePlank'],
  'get-stronger': ['pushup', 'pullup', 'plank'],
  'stay-active': [...EXERCISE_IDS],
  'less-screen': ['pushup', 'plank', 'crunch', 'pullup', 'sidePlank'],
};

/**
 * First launch (and "Your goal and plan" in Settings). Screen time comes first: how much of the
 * day the phone takes and how it leaves you, then fitness as the way to earn it back (body now and
 * where to go, how tough), what Trueline is about, a few numbers, a goal and a plan with honest
 * numbers. Then the camera, and Screen Time setup with the chosen plan. Everything stays on the phone.
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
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
  const index = steps.indexOf(at);
  const next = () => {
    if (index === steps.length - 1) finish();
    else setAt(steps[index + 1]);
  };
  /** Skip the questions: no goal, just count reps. */
  const [skipped, setSkipped] = useState(false);
  const back = () => {
    // Skipped straight to the camera: Back returns to the intro, and the questions count again.
    if (skipped && at === 'access') {
      setSkipped(false);
      setAt(steps[0]);
      return;
    }
    if (index > 0) setAt(steps[index - 1]);
    else if (redo && router.canGoBack()) router.back();
  };

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [at]);

  const finish = () => {
    if (!skipped) setProfile(startProfile(p, saved));
    // A heart condition or recent injury starts gently.
    const gentle = safety.includes('heart') || safety.includes('injury');
    const first = skipped ? settings.exercise : FOCUS[p.aim][0];
    updateSettings({
      experience: settings.experience ?? 'guided',
      difficulty: gentle ? 'easy' : redo ? settings.difficulty : 'medium',
      focus: skipped ? [] : FOCUS[p.aim],
      exercise: first,
      safety,
    });
    if (redo && router.canGoBack()) {
      router.back();
      return;
    }
    // First launch: Screen Time setup with the chosen plan, then the first set (the first counted set
    // decides whether people come back). Without Screen Time, or skipping the questions, straight to the set.
    router.replace('/');
    if (!skipped && canBlock && !screenTime.meta.setUp)
      router.push({ pathname: '/screen-time/setup', params: { tier: p.tier, feel: p.feel.join(','), then: first } });
    else router.push({ pathname: '/exercise/[id]', params: { id: first } });
  };

  const c = usePalette();
  const questions: StepId[] = steps.filter((s) => !NOT_QUESTIONS.includes(s));
  const qIndex = questions.indexOf(at);
  const content = renderStep(at, {
    p,
    set,
    next,
    safety,
    setSafety,
    canBlock,
    skip: () => {
      setSkipped(true);
      setAt('access');
    },
  });

  // Left and right padding keeps clear of the notch, camera cutout or a side navigation bar in landscape.
  return (
    <View style={{ flex: 1, backgroundColor: c.ground, paddingLeft: insets.left, paddingRight: insets.right }}>
      <Glow />
      <View style={[styles.top, { paddingTop: topPad }]}>
        <View style={styles.header}>
          {index > 0 || redo ? (
            <BackPill onPress={back} />
          ) : (
            <View style={styles.wordmark}>
              <View style={styles.markLine} />
              <Display size={16} style={{ fontFamily: font.wide }} maxFontSizeMultiplier={1.2}>
                TRUELINE
              </Display>
            </View>
          )}
          {qIndex >= 0 && (
            <Label tone="muted">
              {qIndex + 1} of {questions.length}
            </Label>
          )}
        </View>
        {qIndex >= 0 && <ProgressBar value={(qIndex + 1) / questions.length} />}
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.xl }]}
        >
          {content}
        </ScrollView>
      </KeyboardAvoidingView>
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
}

function renderStep(at: StepId, props: StepProps): ReactNode {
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

// ─── Steps ──────────────────────────────────────────────────────────────────

function HookStep({ next, skip, canBlock }: StepProps) {
  const c = usePalette();
  // Without Screen Time on this phone the story is just the exercises, so they stay.
  return (
    <Stagger gap={space.lg}>
      <View style={{ gap: space.md, marginTop: space.md }}>
        <Display size={type.pageHero}>{canBlock ? 'Scroll less.\nEarn it back.' : 'Every rep, counted.'}</Display>
        <Body tone="muted">
          {canBlock
            ? 'The apps that eat your day stay locked until you earn the time with push-ups, crunches and planks, counted by your camera.'
            : 'Push-ups, crunches and planks, counted by your camera, with honest calories for each set.'}
        </Body>
      </View>
      {canBlock ? (
        <FocusArt />
      ) : (
        <View style={styles.glyphRow}>
          {EXERCISE_IDS.map((e, k) => (
            <Animated.View
              key={e}
              entering={fadeIn(350 + k * 70)}
              style={[styles.glyphTile, { backgroundColor: c.glass, borderColor: c.glassLine }]}
            >
              <ExerciseGlyph exercise={e} size={34} />
            </Animated.View>
          ))}
        </View>
      )}
      <Actions>
        <Button label="Make my plan" size="lg" onPress={next} />
        <Button label="Skip, just count reps" variant="ghost" onPress={skip} />
        <Body tone="muted" size={type.note} style={{ textAlign: 'center' }}>
          Video never leaves your phone.
        </Body>
      </Actions>
    </Stagger>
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

/** Phone time and how it leaves you, on one screen: both shape the plan. */
function PhoneStep({ p, set, next }: StepProps) {
  const c = usePalette();
  const [picked, setPicked] = useState(p.phoneHours !== null);
  const days = p.phoneHours !== null ? wakingDaysPerYear(p.phoneHours) : null;
  const toggle = (f: Feel) => set({ feel: p.feel.includes(f) ? p.feel.filter((x) => x !== f) : [...p.feel, f] });
  const adds = [p.feel.includes('sleep') && 'a bedtime lock', p.feel.includes('start') && 'a weekday work lock'].filter(Boolean);
  return (
    <Stagger gap={space.lg}>
      <Title title="How long is your phone in your hand each day?" detail="A guess is fine." />
      <View style={styles.chips} accessibilityRole="radiogroup">
        {PHONE_HOURS.map(([h, label]) => (
          <Chip
            key={label}
            label={label}
            selected={picked && p.phoneHours === h}
            onPress={() => {
              setPicked(true);
              set({ phoneHours: h });
            }}
          />
        ))}
      </View>
      {days !== null && (
        <FeatureCard>
          <Atmosphere palette={onFeaturePalette(c)}>
            <View accessible accessibilityLabel={`About ${days} days a year, awake, on your phone. An estimate from your answer.`}>
              {/* The number fades in again each time the answer changes. */}
              <Animated.View key={days} entering={fadeIn()} style={{ alignSelf: 'flex-start' }}>
                <Big value={String(days)} unit="days" label={`${days} days a year`} />
              </Animated.View>
              <Body size={type.detail}>a year, awake, on your phone. An estimate from your answer.</Body>
            </View>
          </Atmosphere>
        </FeatureCard>
      )}
      <View style={{ gap: space.sm }}>
        <Label>After scrolling, you feel (optional)</Label>
        <View style={styles.chips}>
          {FEELS.map((f) => (
            <Chip key={f} label={FEEL_LABEL[f]} multi selected={p.feel.includes(f)} onPress={() => toggle(f)} />
          ))}
        </View>
        {adds.length > 0 && (
          <Body tone="muted" size={type.note}>
            Your plan adds {adds.join(' and ')}.
          </Body>
        )}
      </View>
      <Actions>
        <Button label="Continue" size="lg" disabled={!picked} onPress={next} />
        <Body tone="muted" size={type.caption}>
          In a 2025 study of 467 adults, two weeks with less mobile internet on their phones improved their focus and mood.
        </Body>
      </Actions>
    </Stagger>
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
  stronger: { title: 'Stronger', detail: 'Work up to a big set of push-ups or pull-ups.' },
  fitter: { title: 'Fitter, same shape', detail: 'A few short workouts every week, counted for you.' },
  move: { title: 'Just move more', detail: 'Move instead of scroll. No body goal.' },
};

function BodyStep({ p, set, next }: StepProps) {
  const pickTarget = (t: BodyTarget) =>
    set({
      bodyTarget: t,
      aim: aimFor(t),
      repGoal: t === 'stronger' ? (p.repGoal ?? { exercise: 'pushup', reps: 20 }) : p.repGoal,
    });
  return (
    <Stagger gap={space.lg}>
      <Title title="What's your aim?" detail="Both questions are optional and stay on this phone." />
      <View style={{ gap: space.sm }}>
        <Label>Your body now</Label>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Your body now">
          {BODY_NOW.map((b) => (
            <Chip
              key={b}
              label={BODY_NOW_LABEL[b]}
              selected={p.bodyNow === b}
              // Tap again to clear. "Strong" switches the calorie maths to the one for muscular builds.
              onPress={() => set(p.bodyNow === b ? { bodyNow: null, muscular: false } : { bodyNow: b, muscular: b === 'strong' })}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Label>Where you want to go</Label>
        {BODY_TARGETS.map((t) => (
          <Lane
            key={t}
            title={BODY_TARGET_TEXT[t].title}
            detail={BODY_TARGET_TEXT[t].detail}
            selected={p.bodyTarget === t}
            onPress={() => pickTarget(t)}
          />
        ))}
      </View>
      <More label="+ Add what would make it worth it (optional)" open={p.why.length > 0}>
        <Label>What would make it worth it?</Label>
        <View style={styles.chips}>
          {WHYS.map((w) => (
            <Chip
              key={w}
              label={WHY_LABELS[w]}
              multi
              selected={p.why.includes(w)}
              onPress={() => set({ why: p.why.includes(w) ? p.why.filter((x) => x !== w) : [...p.why, w] })}
            />
          ))}
        </View>
      </More>
      <Actions>
        <Button label="Continue" size="lg" onPress={next} />
        {p.bodyTarget === null && p.bodyNow === null && (
          <Body tone="muted" size={type.note} style={{ textAlign: 'center' }}>
            Skip both and your plan is about screen time, with workouts to earn it.
          </Body>
        )}
      </Actions>
    </Stagger>
  );
}

/** The extra hours at a tier, in words: "1st hour: 10 push-ups · 2nd hour: 20 push-ups · 3rd hour: 40 push-ups". */
const tierEarnText = (rules: ReturnType<typeof applyTier>) => ladderText(rules);

function TierStep({ p, set, next }: StepProps) {
  const rules = applyTier(DEFAULT_RULES, p.tier, p.feel);
  const locks = rules.lockTimes.map((l) => l.name).join(' and ');
  return (
    <Stagger gap={space.lg}>
      <Title title="How tough should it be?" detail="You can change this later in Screen time." />
      <View style={{ gap: space.sm }}>
        {TIERS.map((t) => (
          <Lane
            key={t}
            title={TIER_PLANS[t].title}
            detail={TIER_PLANS[t].detail}
            selected={p.tier === t}
            onPress={() => set({ tier: t })}
          />
        ))}
      </View>
      <Glass style={styles.cardGap}>
        {(
          [
            ['Free each day', formatMin(rules.dailyLimitMin ?? 0)],
            ['After that', tierEarnText(rules)],
            ['Lock times', locks],
            [
              'Strictness',
              TIER_PLANS[p.tier].strictness === 'nudge' ? 'Nudge' : TIER_PLANS[p.tier].strictness === 'strict' ? 'Strict' : 'Standard',
            ],
          ] as [string, string][]
        ).map(([k, v]) => (
          <PlanRow key={k} k={k} v={v} />
        ))}
      </Glass>
      {p.tier === 'committed' && (
        <Note>Strict lasts 7 days: no unlocks, and apps can’t come off the list. 100 verified push-ups end it early.</Note>
      )}
      <Actions>
        <Button label="Continue" size="lg" onPress={next} />
      </Actions>
    </Stagger>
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

function YouStep({ p, set, next, safety, setSafety }: StepProps) {
  const imperial = p.units === 'imperial';
  const { ft, inch } = cmToFtIn(p.heightCm);
  const toggle = (f: SafetyFlag) => setSafety(safety.includes(f) ? safety.filter((x) => x !== f) : [...safety, f]);
  // A calorie plan needs sex, height and activity; otherwise weight and age are enough for each set's calories.
  const full = p.aim === 'lose-fat' || p.aim === 'get-stronger';
  return (
    <Stagger gap={space.lg}>
      <Title
        title="A bit about you"
        detail={
          full
            ? 'Used for your calorie plan and the calories each set burns. It stays on this phone.'
            : 'Your weight gives the calories each set burns. It stays on this phone.'
        }
      />
      <Segmented
        label="Units"
        value={p.units}
        options={[
          ['metric', 'kg and cm'],
          ['imperial', 'lb and ft'],
        ]}
        onChange={(units) => set({ units })}
      />
      {full && <Segmented label="Sex" value={p.sex} options={SEXES} onChange={(sex) => set({ sex })} />}
      {full && p.sex === 'unspecified' && (
        <Body tone="muted" size={type.note}>
          Calorie needs differ by sex, so the plan uses a midpoint. It may be off by about 80 kcal a day.
        </Body>
      )}
      <View style={styles.pair}>
        <NumberField label="Age" value={p.age} onChange={(age) => set({ age })} min={LIMITS.age[0]} max={LIMITS.age[1]} />
        {imperial ? (
          <NumberField
            label="Weight"
            value={Math.round(kgToLb(p.weightKg))}
            onChange={(lb) => set({ weightKg: lbToKg(lb) })}
            min={Math.round(kgToLb(LIMITS.weightKg[0]))}
            max={Math.round(kgToLb(LIMITS.weightKg[1]))}
            unit="lb"
          />
        ) : (
          <NumberField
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
      </View>
      {!full ? null : imperial ? (
        <View style={styles.pair}>
          <NumberField label="Height" value={ft} onChange={(f) => set({ heightCm: clampH(ftInToCm(f, inch)) })} min={4} max={7} unit="ft" />
          <NumberField label="and" value={inch} onChange={(i) => set({ heightCm: clampH(ftInToCm(ft, i)) })} min={0} max={11} unit="in" />
        </View>
      ) : (
        <NumberField
          label="Height"
          value={p.heightCm}
          onChange={(heightCm) => set({ heightCm })}
          min={LIMITS.heightCm[0]}
          max={LIMITS.heightCm[1]}
          unit="cm"
        />
      )}
      {full && (
        <Segmented
          label="Outside workouts, you are"
          value={p.activity}
          options={ACTIVITY.map((a) => [a.value, a.title])}
          onChange={(activity) => set({ activity })}
          hint={ACTIVITY.find((a) => a.value === p.activity)?.detail}
        />
      )}
      {full && (
        <More label="+ Make the numbers more accurate (optional)" open={p.muscular || p.waistCm !== null}>
          <Segmented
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
      <View style={{ gap: space.sm }}>
        <Label>Anything to take care with? Optional</Label>
        <View style={styles.chips}>
          {SAFETY_FLAGS.map((f) => (
            <Chip
              key={f}
              label={SAFETY_SHORT[f]}
              multi
              selected={safety.includes(f)}
              onPress={() => toggle(f)}
              accessibilityLabel={SAFETY_LABELS[f]}
            />
          ))}
        </View>
      </View>
      {(safety.includes('heart') || safety.includes('injury')) && (
        <Note>Check with your doctor before you start. Trueline will start you on Easy, and you can stop any time.</Note>
      )}
      <Actions>
        <Button label="Continue" size="lg" onPress={next} />
      </Actions>
    </Stagger>
  );
}

/** Optional waist, for a body-fat estimate (Relative Fat Mass). It never changes workout calories. */
function WaistField({ p, set }: Pick<StepProps, 'p' | 'set'>) {
  const imperial = p.units === 'imperial';
  if (p.waistCm === null) {
    return (
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => set({ waistCm: p.sex === 'female' ? 80 : 90 })}
        style={{ alignSelf: 'flex-start' }}
      >
        <LinkText>Add your waist for a body-fat estimate (optional) ›</LinkText>
      </Pressable>
    );
  }
  const bf = relativeFatMass(p.sex, p.heightCm, p.waistCm);
  return (
    <View style={{ gap: space.sm }}>
      <NumberField
        label="Waist, at the navel, relaxed"
        value={imperial ? Math.round(p.waistCm / 2.54) : p.waistCm}
        onChange={(v) => set({ waistCm: imperial ? v * 2.54 : v })}
        min={imperial ? 20 : LIMITS.waistCm[0]}
        max={imperial ? 79 : LIMITS.waistCm[1]}
        unit={imperial ? 'in' : 'cm'}
      />
      {bf !== null && (
        <Body tone="muted" size={type.note}>
          {`Body fat about ${Math.round(bf)}% (give or take 5), from your waist and height. Measure again from Your goal and plan to see it change.`}
        </Body>
      )}
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => set({ waistCm: null })} style={{ alignSelf: 'flex-start' }}>
        <LinkText tone="muted">Remove waist</LinkText>
      </Pressable>
    </View>
  );
}

const clampH = (cm: number) => Math.min(LIMITS.heightCm[1], Math.max(LIMITS.heightCm[0], cm));

function GoalStep(props: StepProps) {
  const { p, set, safety } = props;
  if (p.aim === 'lose-fat' && (p.age < 18 || safety.includes('pregnancy'))) {
    return (
      <Stagger gap={space.lg}>
        <Title
          title="Let's not set a weight-loss goal"
          detail={
            p.age < 18
              ? 'Under 18, your body is still growing, so Trueline won’t set a weight or calorie target. Regular workouts are the plan.'
              : 'While pregnant or soon after birth, dieting to lose weight isn’t advised. Ask your midwife or doctor what suits you; gentle, regular workouts are the plan here.'
          }
        />
        <Actions>
          <Button label="Stay active instead" size="lg" onPress={() => set({ aim: 'stay-active' })} />
        </Actions>
      </Stagger>
    );
  }
  if (p.aim === 'lose-fat') return <WeightGoal {...props} />;
  if (p.aim === 'get-stronger') return <StrengthGoal {...props} />;
  return <ActiveGoal {...props} />;
}

/** A weekly loss in the user's units, to the nearest 0.25 lb or 0.05 kg. */
const weeklyLoss = (kg: number, units: Profile['units']) =>
  units === 'imperial' ? `${Math.round(kgToLb(kg) * 4) / 4} lb a week` : `${Math.round(kg * 20) / 20} kg a week`;

function WeightGoal({ p, set, next }: StepProps) {
  const floor = Math.ceil(lowestHealthyKg(p.heightCm) * 2) / 2;
  // Room for a target above the floor (a kilo, so the lb field's lowest value stays under its highest). A goal
  // already set inside that room is kept: someone near their target can still change their pace or days.
  const hasTarget = p.targetKg !== null && p.targetKg >= floor && p.targetKg < p.weightKg;
  const tooLight = p.weightKg - 1 < floor && !hasTarget;
  const under = p.weightKg < lowestHealthyKg(p.heightCm);
  const suggested = Math.max(floor, Math.round(p.weightKg * 0.95 * 2) / 2);
  const target = p.targetKg !== null && p.targetKg < p.weightKg && p.targetKg >= floor ? p.targetKg : suggested;
  useEffect(() => {
    if (!tooLight && p.targetKg !== target) set({ targetKg: target });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tooLight, target]);

  if (tooLight) {
    return (
      <Stagger gap={space.lg}>
        <Title
          title={under ? 'Losing weight isn’t advised for you' : 'You are already at a healthy weight'}
          detail={
            under
              ? `At your height, a healthy weight starts at ${weight(floor, p.units)}, so Trueline won't set a weight-loss goal. Building strength is a better aim.`
              : `At your height, going under ${weight(floor, p.units)} would put you below a healthy weight (BMI 18.5), so Trueline won't set a weight-loss goal. Building strength is a better aim.`
          }
        />
        <Actions>
          <Button
            label="Get stronger instead"
            size="lg"
            onPress={() => set({ aim: 'get-stronger', repGoal: p.repGoal ?? { exercise: 'pushup', reps: 20 } })}
          />
        </Actions>
      </Stagger>
    );
  }

  const plan = weightPlan(bodyOf(p), target, p.pace, undefined, planWorkoutKcalPerDay(p));
  const imperial = p.units === 'imperial';
  return (
    <Stagger gap={space.lg}>
      <Title title="Where do you want to get to?" detail={`You weigh ${weight(p.weightKg, p.units)} now.`} />
      {imperial ? (
        <NumberField
          label="Target weight"
          value={Math.round(kgToLb(target))}
          onChange={(lb) => set({ targetKg: Math.max(floor, Math.min(p.weightKg - 0.5, lbToKg(lb))) })}
          min={Math.ceil(kgToLb(floor))}
          max={Math.floor(kgToLb(p.weightKg - 0.5))}
          unit="lb"
        />
      ) : (
        <NumberField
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
      <Body tone="muted" size={type.note}>
        The lowest target for your height is {weight(floor, p.units)}.
      </Body>
      <Segmented
        label="How fast"
        value={String(p.pace)}
        options={PACES.map((pace) => [String(pace), pace === 0.25 ? 'Gentle' : pace === 0.5 ? 'Steady' : 'Faster'])}
        onChange={(v) => set({ pace: Number(v) as Pace })}
        hint={`${paceLabel(p.pace, p.units)}: ${p.pace === 0.25 ? 'easy to keep up.' : p.pace === 0.5 ? 'the usual advice.' : 'needs a bigger change in eating.'}`}
      />
      <Body size={type.detail}>
        {Number.isFinite(plan.weeks)
          ? `${plan.floored ? 'Without eating too little, that' : 'That'} gets you to ${weight(target, p.units)} by about ${dayMonth(plan.by)}, in ${plan.weeks} weeks, counting your ${p.daysPerWeek} workouts a week.`
          : 'Your body already runs on very little, so eating less is not safe. Workouts and strength are the way forward.'}
      </Body>
      <DaysPicker {...{ p, set }} />
      <Actions>
        <Button label="See my plan" size="lg" onPress={next} />
      </Actions>
    </Stagger>
  );
}

function StrengthGoal({ p, set, next }: StepProps) {
  const g = p.repGoal ?? { exercise: 'pushup' as const, reps: 20 };
  return (
    <Stagger gap={space.lg}>
      <Title title="Pick your big set" detail="One set, strict form, counted by the camera." />
      <Segmented
        label="Exercise"
        value={g.exercise}
        options={[
          ['pushup', 'Push-ups'],
          ['pullup', 'Pull-ups'],
        ]}
        onChange={(exercise) => set({ repGoal: { exercise, reps: exercise === 'pullup' ? 8 : 20 } })}
      />
      <NumberField
        label="Reps in one set"
        value={g.reps}
        onChange={(reps) => set({ repGoal: { ...g, reps } })}
        min={LIMITS.reps[0]}
        max={LIMITS.reps[1]}
      />
      <Body tone="muted" size={type.note}>
        {g.exercise === 'pullup'
          ? 'Can’t do one yet? Set 1. Slow lowering from the top and long dead hangs build up to it.'
          : 'A good first target is about twice what you can do today.'}
      </Body>
      <DaysPicker {...{ p, set }} />
      <Actions>
        <Button label="See my plan" size="lg" onPress={next} />
      </Actions>
    </Stagger>
  );
}

function ActiveGoal({ p, set, next }: StepProps) {
  return (
    <Stagger gap={space.lg}>
      <Title
        title="How many days a week?"
        detail={
          p.aim === 'less-screen'
            ? 'On workout days your sets earn screen time back. Each workout is about 10 minutes; two days is a good start.'
            : 'Each workout is about 10 minutes of sets. Two days is a good start.'
        }
      />
      <DaysPicker {...{ p, set }} hideLabel />
      <Actions>
        <Button label="See my plan" size="lg" onPress={next} />
      </Actions>
    </Stagger>
  );
}

function DaysPicker({ p, set, hideLabel }: Pick<StepProps, 'p' | 'set'> & { hideLabel?: boolean }) {
  return (
    <View style={{ gap: space.sm }}>
      {!hideLabel && <Label>Workout days a week</Label>}
      <View style={styles.chips} accessibilityRole="radiogroup">
        {[2, 3, 4, 5, 6, 7].map((n) => (
          <Chip key={n} label={`${n} days`} selected={p.daysPerWeek === n} onPress={() => set({ daysPerWeek: n })} />
        ))}
      </View>
    </View>
  );
}

function PlanStep({ p, next, safety, canBlock }: StepProps) {
  const c = usePalette();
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

  // One headline number and a few plain rows. The method, the ranges and the sources are one tap away.
  let head: ReactNode;
  let rows: [string, string][] = [burn];
  let note: string | null = null;
  if (plan && Number.isFinite(plan.weeks)) {
    head = (
      <>
        <Label>Eat about this much a day</Label>
        <Big value={kcal(plan.eatKcal)} label={`${kcal(plan.eatKcal)} kcal a day`} />
        <Strong size={type.callout}>
          kcal a day, to reach {weight(p.targetKg!, p.units)}
          {Number.isFinite(plan.by) ? ` by ${dayMonth(plan.by)}` : ''}
        </Strong>
      </>
    );
    rows = [
      ['Your body uses', `about ${kcal(maint)} kcal a day`],
      ['You lose about', plan.floored ? weeklyLoss((plan.dailyDeficit * 7) / 7700, p.units) : paceLabel(p.pace, p.units)],
      burn,
    ];
    if (plan.floored) note = `A little slower than ${paceLabel(p.pace, p.units)}, so you never eat less than your body needs at rest.`;
  } else if (p.aim === 'get-stronger' && p.repGoal) {
    const fuel = strengthFuel(b);
    head = (
      <>
        <Label>Your goal</Label>
        <Big value={String(p.repGoal.reps)} label={`${p.repGoal.reps} in one set`} />
        <Strong size={type.callout}>{p.repGoal.exercise === 'pullup' ? 'pull-ups in one set' : 'push-ups in one set'}</Strong>
      </>
    );
    rows = [
      ['Train', `${p.daysPerWeek} days a week`],
      ['Protein', `about ${fuel.proteinG} g a day`],
      ...(noDiet ? [] : ([['Eat', `about ${kcal(fuel.eatKcal)} kcal a day`]] as [string, string][])),
      burn,
    ];
  } else if (p.aim === 'less-screen' && canBlock && p.phoneHours !== null && hoursBackPerWeek(p.phoneHours, tierPlan.dailyLimitMin) > 0) {
    const back = hoursBackPerWeek(p.phoneHours, tierPlan.dailyLimitMin);
    head = (
      <>
        <Label>Your plan gives back</Label>
        <Big value={String(back)} unit="h" label={`${back} hours a week`} />
        <Strong size={type.callout}>a week, compared with {p.phoneHours} h a day now</Strong>
      </>
    );
    rows = [['Workouts', `${p.daysPerWeek} days a week, about 10 minutes`], ['Also count', 'Pull-ups, crunches and planks'], burn];
  } else if (p.aim === 'less-screen') {
    head = (
      <>
        <Label>Earn more screen time</Label>
        <Strong
          size={type.callout}
        >{`An hour for ${workText(st.earning.rates.pushup, st.earning.firstStepPe, 'push-ups')}, then twice the work for each hour after`}</Strong>
      </>
    );
    rows = [['Workouts', `${p.daysPerWeek} days a week, about 10 minutes`], ['Also count', 'Pull-ups, crunches and planks'], burn];
  } else {
    head = (
      <>
        <Label>Your week</Label>
        <Big value={String(p.daysPerWeek)} label={`${p.daysPerWeek} workout days a week`} />
        <Strong size={type.callout}>workout days, about 10 minutes each</Strong>
      </>
    );
  }

  return (
    <Stagger gap={space.lg}>
      <Title title="Your plan" detail="Change any of it later in Settings and Screen time." />
      <FeatureCard>
        <Atmosphere palette={onFeaturePalette(c)}>
          <View style={{ gap: space.sm }}>{head}</View>
        </Atmosphere>
      </FeatureCard>
      <Glass style={styles.cardGap}>
        {rows.map(([k, v]) => (
          <PlanRow key={k} k={k} v={v} />
        ))}
      </Glass>
      {note && <Body size={type.note}>{note}</Body>}
      {canBlock && (
        <Glass style={styles.cardGap}>
          <Label>Your screen time</Label>
          <PlanRow k="Free each day" v={formatMin(st.dailyLimitMin ?? 0)} />
          <PlanRow k="After that" v={tierEarnText(st)} />
          <PlanRow k="Earn up to" v={`${formatMin(st.earning.dailyCapMin)} a day`} />
          <PlanRow k="Lock times" v={st.lockTimes.map((l) => l.name).join(' and ')} />
          <PlanRow k="How tough" v={tierPlan.title} />
        </Glass>
      )}
      {noDiet && (
        <Note>
          {p.age < 18
            ? 'Under 18, your body is still growing: Trueline won’t set a calorie target. Workouts and a varied diet are the plan.'
            : 'While pregnant or soon after birth, don’t diet to lose weight. Ask your midwife or doctor what suits you.'}
        </Note>
      )}
      <ProjectionCard
        perSession={perWorkout}
        perWeek={p.daysPerWeek}
        units={p.units}
        dailyDeficit={plan && Number.isFinite(plan.weeks) ? plan.dailyDeficit : 0}
        targetChangeKg={plan && Number.isFinite(plan.weeks) ? p.weightKg - p.targetKg! : null}
      />
      <Body tone="muted" size={type.caption}>
        {lose ? 'Not medical advice. Your weekly weigh-in is the real check.' : 'Not medical advice.'}
      </Body>
      <Actions>
        <Button label="Looks good" size="lg" onPress={next} />
      </Actions>
    </Stagger>
  );
}

function AccessStep({ next }: StepProps) {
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
  return (
    <Stagger gap={space.lg}>
      <Title title="Trueline needs your camera to see your reps" />
      <View style={{ gap: space.md }}>
        <Point text="It runs on this phone. Nothing is recorded or uploaded." />
        <Point text="The camera is only on while a set is running." />
        <Point text="Motion sensors check the phone stands level, so angles read true." />
      </View>
      <Actions>
        {deniedCamera ? (
          <>
            <Body tone="cue">
              Camera access is off. You can turn it on in Settings any time; until then you can still explore the guides.
            </Body>
            <Button label="Open Settings" size="lg" onPress={() => void Linking.openSettings()} />
            <Button label="Continue without camera" variant="ghost" onPress={next} />
          </>
        ) : (
          <>
            <Button label={camera.hasPermission ? 'Continue' : 'Allow camera'} size="lg" onPress={() => void ask()} />
            {!camera.hasPermission && <Button label="Not now" variant="ghost" onPress={next} />}
          </>
        )}
        {motion === 'denied' && (
          <Body tone="muted" size={type.caption}>
            Motion is off: the level check will ask you to confirm the phone is set instead.
          </Body>
        )}
      </Actions>
    </Stagger>
  );
}

function RotationStep({ next }: StepProps) {
  const c = rotationCopy(Platform.OS);
  const ios = Platform.OS === 'ios';
  return (
    <Stagger gap={space.lg}>
      {/* On iPhone the steps below say how, so the paragraph only says why (its first sentence). */}
      <Title title={c.title} detail={ios ? c.body.slice(0, c.body.indexOf('. ') + 1) : c.body} />
      {ios && (
        <View style={{ gap: space.md }}>
          <Point text="Swipe down from the top-right corner of the screen." />
          <Point text="Find the lock with a circular arrow. If it is highlighted, tap it so it turns off." />
          <Point text="That's it: the picture now turns with the phone." />
        </View>
      )}
      <Actions>
        <Button
          label={c.ok.replace(', start', '')}
          size="lg"
          onPress={() => {
            confirmRotationOff();
            next();
          }}
        />
      </Actions>
    </Stagger>
  );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

function Title({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      <Display size={type.headline}>{title}</Display>
      {detail && <Body tone="muted">{detail}</Body>}
    </View>
  );
}

/** A big number on a gradient card, in the wide face, with its unit set smaller beside it. */
function Big({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={label}>
      <Display size={type.hero} style={{ fontFamily: font.wide, letterSpacing: -1 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Display>
      {unit && (
        <Display size={type.headline} style={{ fontFamily: font.wide }}>
          {unit}
        </Display>
      )}
    </View>
  );
}

/** A choice row: title, one line of detail and a mark (round for one choice, square for several). */
function Lane({
  title,
  detail,
  selected,
  onPress,
  multi,
}: {
  title: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: c.glass, borderColor: selected ? c.vialText : c.glassLine },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Strong size={type.callout}>{title}</Strong>
        {detail && (
          <Body tone="muted" size={type.note}>
            {detail}
          </Body>
        )}
      </View>
      <View style={[styles.mark, { borderColor: selected ? c.vialText : c.line }, multi && styles.markSquare]}>
        {selected && (
          <Animated.View entering={fadeIn()} style={[styles.markDot, { backgroundColor: c.vialText }, multi && styles.markDotSquare]} />
        )}
      </View>
    </Pressable>
  );
}

/** One plan line: what on the left, the number on the right. */
/** A plan line: the name on the left, the value on the right. Parts joined by " · " go on their own lines. */
function PlanRow({ k, v }: { k: string; v: string }) {
  const lines = v.split(' · ');
  return (
    <View style={styles.planRow} accessible accessibilityLabel={`${k}: ${lines.join(', ')}`}>
      <Body tone="muted" size={type.detail} style={{ flexShrink: 0 }}>
        {k}
      </Body>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>
        {lines.map((line) => (
          <Strong key={line} size={type.detail} style={{ textAlign: 'right' }}>
            {line}
          </Strong>
        ))}
      </View>
    </View>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  /** One line about the current choice, instead of a description under every option. */
  hint?: string;
}) {
  const c = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      <Label>{label}</Label>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(([v, l]) => (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === v }}
            onPress={() => onChange(v)}
            style={({ pressed }) => [
              styles.choice,
              value === v ? { backgroundColor: c.vial, borderColor: c.vialText } : { backgroundColor: c.glass, borderColor: c.glassLine },
              pressed && { transform: [{ scale: 0.97 }] },
            ]}
          >
            {value === v && <AccentFill />}
            <Strong size={type.detail} style={{ textAlign: 'center', color: value === v ? c.vialInk : c.chalk }}>
              {l}
            </Strong>
          </Pressable>
        ))}
      </View>
      {hint && (
        <Body tone="muted" size={type.note}>
          {hint}
        </Body>
      )}
    </View>
  );
}

/** Optional extras, closed until asked for: keeps each step to the questions that matter. */
function More({ label, open: startOpen, children }: { label: string; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return open ? (
    <View style={{ gap: space.md }}>{children}</View>
  ) : (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => setOpen(true)}
      style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
    >
      <LinkText>{label}</LinkText>
    </Pressable>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <View style={styles.warn}>
      <Label tone="cue">Take care</Label>
      <Body size={type.note}>{children}</Body>
    </View>
  );
}

function Point({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={styles.tick} />
      <Body size={type.detail} style={{ flex: 1 }}>
        {text}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  // Opaque and on top, so content scrolled under the header never shows through it.
  top: {
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    zIndex: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
    minHeight: 28,
  },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  markLine: { width: 22, height: 4, borderRadius: 2, backgroundColor: color.vial },
  page: { flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  glyphRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', paddingVertical: space.sm },
  glyphTile: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: 22,
    borderWidth: 1.5,
  },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  markSquare: { borderRadius: 7 },
  markDot: { width: 12, height: 12, borderRadius: 6 },
  markDotSquare: { borderRadius: 3 },
  row: { flexDirection: 'row', gap: space.md },
  choice: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
    borderRadius: 20,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  cardGap: { gap: space.sm },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  warn: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: 22,
    backgroundColor: color.cueSoft,
    borderWidth: 1,
    borderColor: color.cue,
  },
  tick: { width: 14, height: 4, borderRadius: 2, backgroundColor: color.vial, marginTop: 10 },
  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md },
});
