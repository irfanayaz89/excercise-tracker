import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { DIFFICULTIES } from '@/engine/difficulty';
import { EXERCISES, isExercise, isTimed, viewFor } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { TechniqueSteps } from '@/features/exercise/TechniqueList';
import { safetyNotes } from '@/features/onboarding/safety';
import { HistoryList } from '@/features/history/HistoryList';
import { AddWeightForCalories, CaloriesHow, useEnergyBody } from '@/features/energy/Calories';
import { TYPICAL_SET, typicalSetKcal } from '@/fitness/energy';
import { kcalText } from '@/fitness/format';
import { setsKcal } from '@/fitness/goal';
import { FOCUS_CHOICES, type FocusChoice } from '@/screentime/focus';
import { effectiveStrictness } from '@/screentime/rules';
import { setFocusBlockAll, setFocusChoice, useScreenTime } from '@/screentime/store';
import { difficultyCopy, formatDuration, rotationCopy } from '@/session/copy';
import { bestFor, dailyTotals, listSessionsFor, listSessionsSince, type SessionRow } from '@/storage/history';
import { HOLD_TARGETS, repTargets, REST_CHOICES, SET_CHOICES, targetFor, useSettings } from '@/storage/settings';
import { ProgramCards } from '@/features/workouts/ProgramCard';
import { beginWorkout, clearWorkout, type WorkoutPlan } from '@/features/workouts/workout';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { ExerciseAnimation } from '@/ui/ExerciseAnimation';
import { OrientationPicker } from '@/ui/OrientationPicker';
import { FixedHeader, Glow, useHeaderSpace, useRaised } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, LinkText, Mono, Stat, Strong } from '@/ui/primitives';
import { Stagger } from '@/ui/Stagger';
import { BackPill, useBottomPad } from '@/ui/StepChrome';
import { confirmRotationOff, rotationRecentlyConfirmed } from '@/session/rotationCheck';
import { color, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { WeekBars } from '@/ui/WeekBars';
import { haptic } from '@/ui/haptics';

/** The target chips, plus the current target when it's a number of its own (set by a next step or a program). */
function targetChips(exercise: Exercise, current: number): number[] {
  const chips = isTimed(exercise) ? HOLD_TARGETS : repTargets(exercise);
  return chips.includes(current) ? chips : [...chips, current].sort((a, b) => a - b);
}

/** One exercise: how it went this week, setup, level, target, Start, and its own history. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!isExercise(id)) return <Redirect href="/" />;
  return <ExerciseDetail exercise={id} />;
}

function ExerciseDetail({ exercise }: { exercise: Exercise }) {
  const bottomPad = useBottomPad();
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const pal = usePalette();
  const guard = useTapGuard();
  const { width } = useWindowDimensions();
  const [settings, update] = useSettings();
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [weekRows, setWeekRows] = useState<SessionRow[]>([]);
  const [best, setBest] = useState<number | null>(null);
  const info = EXERCISES[exercise];
  const timed = isTimed(exercise);

  // Opening an exercise makes it the chosen one: back on Home it stays highlighted, even without starting a set.
  useEffect(() => {
    if (settings.exercise !== exercise) update({ exercise });
    // Only when a different exercise is opened, not on every settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise]);

  useFocusEffect(
    useCallback(() => {
      setRows(listSessionsFor(exercise));
      setBest(bestFor(exercise));
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);
      setWeekRows(listSessionsSince(start.getTime()));
    }, [exercise]),
  );

  const week = useMemo(() => dailyTotals(weekRows, 7), [weekRows]);
  const values = week.map((d) => d.byExercise[exercise]);
  const show = (v: number) => (timed ? formatDuration(v) : String(v));
  const today = values[values.length - 1] ?? 0;
  const weekTotal = values.reduce((a, b) => a + b, 0);
  const body = useEnergyBody();
  const weekKcal = body
    ? setsKcal(
        weekRows.filter((r) => r.exercise === exercise),
        body,
      )
    : null;
  const guided = settings.experience !== 'quick';
  const art = Math.min(width, 560) - space.xl * 4;
  const view = viewFor(exercise, settings.views);
  const notes = safetyNotes(settings.safety, exercise);

  // More than one set (never for backflips) is a workout: each set at the target, with a rest between.
  const sets = exercise === 'backflip' ? 1 : settings.sets;
  const plan: WorkoutPlan | null =
    sets > 1 ? { exercise, targets: Array.from({ length: sets }, () => targetFor(settings, exercise)), restSec: settings.restSec } : null;

  const go = (demo: boolean, workout: WorkoutPlan | null) => {
    // The set runs with this exercise; the choice is remembered for next time.
    update({ exercise });
    // A new start always replaces a workout left unfinished.
    if (!demo && workout) beginWorkout(workout);
    else clearWorkout();
    if (demo) router.push({ pathname: '/session', params: { demo: '1', ex: exercise } });
    // The step-by-step guide comes first in guided mode, and before anyone's first set of an exercise.
    else if (guided || rows.length === 0) router.push({ pathname: '/guide', params: { ex: exercise } });
    else router.push('/session');
  };

  const start = (demo = false, workout: WorkoutPlan | null = plan) =>
    guard(() => {
      // Landscape only tracks well when the picture turns with the phone: ask first.
      // Pull-ups always run in portrait (the phone stands facing the bar).
      if (
        demo ||
        exercise === 'pullup' ||
        EXERCISES[exercise].portraitOnly ||
        settings.orientation !== 'landscape' ||
        !settings.rotationReminder ||
        rotationRecentlyConfirmed()
      ) {
        go(demo, workout);
        return;
      }
      const c = rotationCopy(Platform.OS);
      Alert.alert(c.title, c.body, [
        {
          text: "Don't remind me",
          onPress: () => {
            update({ rotationReminder: false });
            go(false, workout);
          },
        },
        {
          text: c.ok,
          style: 'default',
          isPreferred: true,
          onPress: () => {
            confirmRotationOff();
            go(false, workout);
          },
        },
      ]);
    });

  return (
    <View style={{ flex: 1, backgroundColor: pal.ground }}>
      <Glow />
      <ScrollView
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onScroll={onRaise}
        scrollIndicatorInsets={{ top: room }}
        contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: space.huge }]}
      >
        <Stagger gap={space.xxl}>
          <View style={styles.titleRow}>
            <ExerciseGlyph exercise={exercise} size={72} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display size={type.headline}>{info.label}</Display>
              <Mono tone="vial">{info.tagline}</Mono>
            </View>
          </View>

          <View style={{ gap: space.sm }}>
            <View style={styles.statsRow}>
              <Stat size="lg" label="Today" value={show(today)} />
              <Stat size="lg" label="Last 7 days" value={show(weekTotal)} />
              <Stat size="lg" label={timed ? 'Best hold' : 'Best set'} value={best === null ? '—' : show(best)} />
            </View>
            <WeekBars
              days={week.map((d) => d.day)}
              values={values}
              label={`${show(weekTotal)} ${info.unit} in the last 7 days`}
              height={56}
            />
            {body ? (
              <View style={{ gap: space.xs }}>
                <Mono size={type.small} tone="muted">
                  {`${weekKcal && weekKcal.kcal >= 1 ? `${kcalText(weekKcal)} this week from ${info.label.toLowerCase()} · ` : ''}${TYPICAL_SET[exercise].label} ${kcalText(typicalSetKcal(exercise, body))}`}
                </Mono>
                <CaloriesHow />
              </View>
            ) : (
              <AddWeightForCalories />
            )}
          </View>

          <View style={[styles.card, { backgroundColor: pal.glass, borderColor: pal.glassLine }]}>
            <View style={styles.cardHead}>
              <Label tone="vial">How to do it</Label>
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={guard(() => router.push({ pathname: '/guide', params: { ex: exercise, view: '1' } }))}
              >
                <LinkText>Step-by-step guide ›</LinkText>
              </Pressable>
            </View>
            <ExerciseAnimation exercise={exercise} orientation={settings.orientation} width={art} view={view} />
            <TechniqueSteps exercise={exercise} compact={!guided} />
          </View>

          {notes.length > 0 && (
            <View style={styles.warn}>
              <Label tone="cue">Take care</Label>
              {notes.map((n) => (
                <Body key={n} size={type.note}>
                  {n}
                </Body>
              ))}
            </View>
          )}

          <View style={{ gap: space.md }}>
            <Label>{info.perSide ? 'Target · each side' : 'Target'}</Label>
            <View style={styles.chips}>
              {targetChips(exercise, targetFor(settings, exercise)).map((t) => (
                <Chip
                  key={t}
                  label={t === 0 ? 'Open' : timed ? formatDuration(t * 1000) : String(t)}
                  selected={targetFor(settings, exercise) === t}
                  onPress={() => update({ targets: { ...settings.targets, [exercise]: t } })}
                />
              ))}
            </View>
          </View>

          {exercise !== 'backflip' && (
            <View style={{ gap: space.md }}>
              <Label>Sets</Label>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Sets">
                {SET_CHOICES.map((n) => (
                  <Chip key={n} label={String(n)} selected={settings.sets === n} onPress={() => update({ sets: n })} />
                ))}
              </View>
              {settings.sets > 1 && (
                <>
                  <Label>Rest between sets</Label>
                  <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Rest between sets">
                    {REST_CHOICES.map((r) => (
                      <Chip key={r} label={formatDuration(r * 1000)} selected={settings.restSec === r} onPress={() => update({ restSec: r })} />
                    ))}
                  </View>
                </>
              )}
            </View>
          )}

          <ProgramCards exercise={exercise} onStart={(p) => start(false, p)} />

          {/* Camera view, phone, difficulty and focus: set once, rarely changed, so one row says what they are. */}
          <SetOptions exercise={exercise} view={view} />

          {__DEV__ && (
            <Pressable accessibilityRole="button" onPress={start(true)} hitSlop={8} style={{ alignSelf: 'center' }}>
              <LinkText tone="muted">Preview a demo set</LinkText>
            </Pressable>
          )}

          <View style={{ gap: space.md }}>
            <Label>History</Label>
            <HistoryList rows={rows} guard={guard} showExercise={false} body={body} empty="No sets yet. Each finished set is saved here." />
          </View>
        </Stagger>
      </ScrollView>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={styles.header}>
          <BackPill label="‹ Exercises" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      </FixedHeader>
      {/* Start is always in reach, not after the whole page (like the guide's footer). */}
      <View style={[styles.footer, { backgroundColor: pal.ground, paddingBottom: bottomPad }]}>
        <Button label={plan ? `Start ${plan.targets.length} sets` : `Start ${info.label.toLowerCase()}`} size="lg" onPress={start()} />
      </View>
    </View>
  );
}

/**
 * The set's options in one row ("Side-on · Landscape · Medium · Focus off"), opening to change them.
 * Each choice keeps its one-line explanation once open.
 */
function SetOptions({ exercise, view }: { exercise: Exercise; view: ReturnType<typeof viewFor> }) {
  const [settings, update] = useSettings();
  const [open, setOpen] = useState(false);
  const st = useScreenTime();
  const info = EXERCISES[exercise];
  const level = difficultyCopy(settings.difficulty, exercise);
  // Pull-ups and backflips always run in portrait: no orientation to show.
  const pull = exercise === 'pullup' || !!EXERCISES[exercise].portraitOnly;
  const focusOn = st.meta.setUp && st.availability !== 'unsupported';
  const focus = st.meta.focusChoice;
  const c = usePalette();
  const summary = [
    info.frontView ? (view === 'side' ? 'Side-on' : 'Facing the phone') : null,
    pull ? null : settings.orientation === 'landscape' ? 'Landscape' : 'Portrait',
    level.label,
    focusOn ? (focus === null ? 'Focus off' : focus === 'set' ? 'Focus this set' : `Focus ${focus} min`) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.card, { backgroundColor: c.glass, borderColor: c.glassLine }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Set options: ${summary}`}
        accessibilityHint={open ? 'Hides the options' : 'Shows the options to change them'}
        onPress={() => {
          haptic.tap();
          setOpen((o) => !o);
        }}
        style={styles.optionsHead}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Label>Set options</Label>
          <Strong size={type.detail}>{summary}</Strong>
        </View>
        <LinkText>{open ? 'Done' : 'Change'}</LinkText>
      </Pressable>
      {open && (
        <>
          {info.frontView && (
            <View style={{ gap: space.sm }}>
              <Label>Camera view</Label>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Camera view">
                <Chip
                  label="Side-on"
                  selected={view === 'side'}
                  onPress={() => update({ views: { ...settings.views, [exercise]: 'side' } })}
                />
                <Chip
                  label="Facing the phone"
                  selected={view === 'front'}
                  onPress={() => update({ views: { ...settings.views, [exercise]: 'front' } })}
                />
              </View>
              <Body tone="muted" size={type.note}>
                {view === 'side'
                  ? 'The phone beside you sees your whole body line: the strictest form checks.'
                  : 'The phone on the floor beyond your hands: easier to set up. Hips and knees are only judged side-on.'}
              </Body>
            </View>
          )}
          {!pull && (
            <View style={{ gap: space.sm }}>
              <Label>Phone</Label>
              <OrientationPicker compact value={settings.orientation} onChange={(orientation) => update({ orientation })} />
            </View>
          )}
          <View style={{ gap: space.sm }}>
            <Label>Difficulty · all exercises</Label>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Difficulty, for all exercises">
              {DIFFICULTIES.map((d) => (
                <Chip
                  key={d}
                  label={difficultyCopy(d, exercise).label}
                  selected={settings.difficulty === d}
                  onPress={() => update({ difficulty: d })}
                />
              ))}
            </View>
            <Body tone="muted" size={type.note}>
              {`${level.short}. ${level.detail}`}
            </Body>
          </View>
          <FocusChooser />
        </>
      )}
    </View>
  );
}

/**
 * Workout focus: block the Screen Time apps while this set runs (research guide §10.4).
 * Only shown once screen time is set up on a phone that supports it.
 */
function FocusChooser() {
  const st = useScreenTime();
  if (!st.meta.setUp || st.availability === 'unsupported') return null;
  const choice = st.meta.focusChoice;
  const strict = effectiveStrictness(st.rules, st.now) === 'strict';
  const options: [FocusChoice | null, string][] = [
    [null, 'Off'],
    ['set', 'This set'],
    ...FOCUS_CHOICES.map((m) => [m, `${m} min`] as [FocusChoice, string]),
  ];
  const what = st.meta.focusBlockAll ? 'All apps except your always-allowed ones' : 'Your blocked apps';
  return (
    <View style={{ gap: space.sm }}>
      <Label>Focus</Label>
      <View style={styles.chips}>
        {options.map(([v, l]) => (
          <Chip key={l} label={l} selected={choice === v} onPress={() => setFocusChoice(v)} />
        ))}
      </View>
      {choice !== null && (
        <View style={styles.chips}>
          <Chip label="My blocked apps" selected={!st.meta.focusBlockAll} onPress={() => setFocusBlockAll(false)} />
          <Chip label="Everything" selected={st.meta.focusBlockAll} onPress={() => setFocusBlockAll(true)} />
        </View>
      )}
      <Body tone="muted" size={type.caption}>
        {choice === null
          ? 'Block your Screen Time apps while you train.'
          : choice === 'set'
            ? `${what} stay closed until the set ends (at most 1 hour)${strict ? '. Strict: leaving early doesn\u2019t end it' : ''}.`
            : `${what} stay closed for ${choice} minutes, even after the set${strict ? '. Strict: it can\u2019t be ended early' : ''}.`}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  page: { paddingHorizontal: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  statsRow: { flexDirection: 'row', gap: space.md },
  card: {
    gap: space.lg,
    padding: space.xl,
    borderRadius: 26,
    borderWidth: 1,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  optionsHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  warn: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: 22,
    backgroundColor: color.cueSoft,
    borderWidth: 1,
    borderColor: color.cue,
  },
});
