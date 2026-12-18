import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { DIFFICULTIES } from '@/engine/difficulty';
import { EXERCISES, isTimed, viewFor } from '@/engine/exercises';
import type { CameraView, Exercise } from '@/engine/types';
import { AddWeightForCalories, CaloriesHow, useEnergyBody } from '@/features/energy/Calories';
import { FocusChooser } from '@/features/exercise/FocusChooser';
import { countsText } from '@/features/exercise/guideText';
import { TECHNIQUE } from '@/features/exercise/technique';
import { TechniqueSteps } from '@/features/exercise/TechniqueList';
import { useStartSet } from '@/features/exercise/useStartSet';
import { HistoryList } from '@/features/history/HistoryList';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { safetyNotes } from '@/features/onboarding/safety';
import { Glow } from '@/features/today/Surfaces';
import { usePrograms } from '@/features/workouts/programStore';
import { programsFor } from '@/features/workouts/programs';
import { ProgramCards } from '@/features/workouts/ProgramCard';
import { TYPICAL_SET, typicalSetKcal } from '@/fitness/energy';
import { kcalText } from '@/fitness/format';
import { setsKcal } from '@/fitness/goal';
import { useScreenTime } from '@/screentime/store';
import { difficultyCopy, formatDuration, PLACEMENT } from '@/session/copy';
import type { Difficulty } from '@/engine/difficulty';
import { bestFor, dailyTotals, listSessionsFor, listSessionsSince, type SessionRow } from '@/storage/history';
import { HOLD_TARGETS, repTargets, REST_CHOICES, SET_CHOICES, targetFor, useSettings } from '@/storage/settings';
import { Body, Button, Chip, LinkText, Stat, Strong } from '@/ui/primitives';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { space, type } from '@/ui/theme';
import { WeekBars } from '@/ui/WeekBars';
import { HowToScene } from './HowToScene';
import { Heading, IconButton, OnlyWay, Row, Segmented, Sheet, StepBars, useAppActive } from './parts';
import { canTurn, captionsFor, setupFor, STEP_COUNT } from './scene';

/**
 * One exercise in Living light: what to do and how to set up, shown rather than told. The card
 * plays the set-up in four steps (phone on the wall, step back, get in view, go); under it, only
 * what changes a set: how the phone stands, the camera view and the target. Everything else (the
 * week, history, programs, difficulty, sets, focus, the full technique) is a tap away in a sheet.
 */

type SheetName = 'options' | 'history' | 'form' | 'programs';

/** The target chips, plus the current target when it's a number of its own (set by a next step or a program). */
function targetChips(exercise: Exercise, current: number): number[] {
  const chips = isTimed(exercise) ? HOLD_TARGETS : repTargets(exercise);
  return chips.includes(current) ? chips : [...chips, current].sort((a, b) => a - b);
}

/** Whether a screen reader is on: the card then waits on each step instead of moving on by itself. */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((v) => live && setOn(v));
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

export function LivingExercise({ exercise }: { exercise: Exercise }) {
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const { width, height } = useWindowDimensions();
  const [settings, update] = useSettings();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const reader = useScreenReader();
  const info = EXERCISES[exercise];
  const timed = isTimed(exercise);
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [weekRows, setWeekRows] = useState<SessionRow[]>([]);
  const [best, setBest] = useState<number | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [step, setStep] = useState(0);
  const [jump, setJump] = useState({ step: 0, n: 0 });
  const [cardW, setCardW] = useState(Math.min(width, 560) - space.xl * 2 - 2);
  const { plan, start, guard } = useStartSet(exercise, rows.length === 0);

  // Opening an exercise makes it the chosen one: back on Home it stays highlighted, even without starting a set.
  useEffect(() => {
    if (settings.exercise !== exercise) update({ exercise });
    // Only when a different exercise is opened, not on every settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise]);

  useFocusEffect(
    useCallback(() => {
      setRows(listSessionsFor(exercise));
      setBest(bestFor(exercise, settings.difficulty));
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      from.setDate(from.getDate() - 6);
      setWeekRows(listSessionsSince(from.getTime()));
    }, [exercise, settings.difficulty]),
  );

  const view = viewFor(exercise, settings.views);
  const easy = settings.difficulty === 'easy';
  const setup = useMemo(() => setupFor(exercise, settings.orientation, view, easy), [exercise, settings.orientation, view, easy]);
  const backCamera = !!info.backCamera || settings.camera === 'back';
  const captions = useMemo(
    () => captionsFor(setup, { easy, backCamera, aloud: settings.voice && settings.countAloud }),
    [setup, easy, backCamera, settings.voice, settings.countAloud],
  );
  const shown = Math.max(0, Math.min(STEP_COUNT - 1, step));
  const [capTitle, capSub] = captions[shown];
  const heroH = Math.round(Math.max(210, Math.min(330, height * 0.34)));
  const loop = !reader;

  const target = targetFor(settings, exercise);
  const show = (v: number) => (timed ? formatDuration(v) : String(v));
  const week = useMemo(() => dailyTotals(weekRows, 7), [weekRows]);
  const values = week.map((d) => d.byExercise[exercise]);
  const today = values[values.length - 1] ?? 0;
  const notes = safetyNotes(settings.safety, exercise);
  const level = difficultyCopy(settings.difficulty, exercise);
  const sets = exercise === 'backflip' ? 1 : settings.sets;
  const optionsLine = [level.label, sets > 1 ? `${sets} sets · ${formatDuration(settings.restSec * 1000)} rest` : '1 set'].join(' · ');
  const programs = programsFor(exercise);
  const progress = usePrograms();
  const following = programs.find((p) => progress[p.id] && !progress[p.id].completedAt);

  const close = useCallback(() => setSheet(null), []);
  // A sheet sits above every screen, so it goes before this one is covered (a set, a summary, calories).
  useFocusEffect(useCallback(() => () => setSheet(null), []));
  const fromSheet: typeof guard = (fn) =>
    guard((...args) => {
      setSheet(null);
      fn(...args);
    });
  const pick = (i: number) => {
    setStep(i);
    setJump((j) => ({ step: i, n: j.n + 1 }));
  };
  // Any change to how the set is filmed starts the card again from the first step.
  const changeView = (v: CameraView) => update({ views: { ...settings.views, [exercise]: v } });

  return (
    <View style={{ flex: 1, backgroundColor: orb.bg }}>
      <Glow />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: space.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackPill label="‹ Exercises" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          <View style={styles.headerRight}>
            <IconButton icon="history" label="History" hint="Your sets of this exercise and this week" onPress={() => setSheet('history')} />
            <IconButton icon="options" label="Set options" hint="Difficulty, sets, rest and camera" onPress={() => setSheet('options')} />
          </View>
        </View>

        <View style={{ gap: 2 }}>
          <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
            {info.label}
          </Text>
          <Text style={styles.sub} maxFontSizeMultiplier={1.4}>
            {today > 0 ? `${show(today)} today · ${info.tagline}` : info.tagline}
          </Text>
        </View>

        {/* The set-up, played: the picture, the four step bars, and what this step says. */}
        <View style={styles.card} onLayout={(e) => setCardW(Math.round(e.nativeEvent.layout.width) - 2)}>
          <View style={{ height: heroH }}>
            <HowToScene
              setup={setup}
              width={cardW}
              height={heroH}
              step={shown}
              loop={loop}
              jumpStep={jump.step}
              jumpN={jump.n}
              onStep={setStep}
              active={focused && appActive && sheet === null}
            />
            <IconButton
              icon="expand"
              label="Set-up guide, full screen"
              hint="Shows each step full screen, one at a time"
              style={styles.expand}
              onPress={guard(() => router.push({ pathname: '/guide', params: { ex: exercise, view: '1' } }))}
            />
          </View>
          <View style={styles.caption}>
            <StepBars count={STEP_COUNT} step={shown} titles={captions.map((c) => c[0])} onPick={pick} />
            <Animated.View key={`${shown}|${capTitle}`} entering={FadeIn.duration(220)} style={{ gap: 4 }}>
              <Text style={styles.stepNo} maxFontSizeMultiplier={1.4}>{`Step ${shown + 1} of ${STEP_COUNT}`}</Text>
              <Text style={styles.capTitle} maxFontSizeMultiplier={1.3}>
                {capTitle}
              </Text>
              <Text style={styles.capSub} maxFontSizeMultiplier={1.4}>
                {capSub}
              </Text>
            </Animated.View>
          </View>
        </View>

        {canTurn(exercise) ? (
          <Segmented
            label="Phone orientation"
            value={settings.orientation}
            onChange={(orientation) => update({ orientation })}
            options={(['landscape', 'portrait'] as const).map((o) => ({
              value: o,
              label: PLACEMENT[o].label,
              a11y: `${PLACEMENT[o].label}, about ${PLACEMENT[o].spoken} away`,
              phone: o,
            }))}
          />
        ) : (
          <OnlyWay text="Portrait only: the phone stands upright" />
        )}

        {info.frontView && (
          <View style={{ gap: space.xs }}>
            <Segmented
              label="Camera view"
              value={view}
              onChange={changeView}
              options={[
                { value: 'side', label: 'Side-on' },
                { value: 'front', label: 'Facing the phone' },
              ]}
            />
            <Text style={styles.note} maxFontSizeMultiplier={1.4}>
              {view === 'side' ? 'Sees your whole body line: the strictest form checks.' : 'Easier to set up. Hips and knees are only judged side-on.'}
            </Text>
          </View>
        )}

        <View style={{ gap: space.sm }}>
          <Heading>{info.perSide ? 'Target, each side' : 'Target'}</Heading>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Target">
            {targetChips(exercise, target).map((t) => (
              <Chip
                key={t}
                label={t === 0 ? 'Open' : timed ? formatDuration(t * 1000) : String(t)}
                accessibilityLabel={t === 0 ? 'Open set, no target' : timed ? `${formatDuration(t * 1000)} hold` : `${t} ${info.unit}`}
                selected={target === t}
                onPress={() => update({ targets: { ...settings.targets, [exercise]: t } })}
              />
            ))}
          </View>
        </View>

        {notes.length > 0 && (
          <View style={styles.warn}>
            <Text style={styles.warnTitle} maxFontSizeMultiplier={1.4}>
              Take care
            </Text>
            {notes.map((n) => (
              <Body key={n} size={type.note}>
                {n}
              </Body>
            ))}
          </View>
        )}

        <View style={styles.rows}>
          <Row title="How to do it right" sub="The moves, the common mistakes and what counts" onPress={() => setSheet('form')} />
          {programs.length > 0 && (
            <>
              <View style={styles.rule} />
              <Row
                title={following ? `Program · ${following.title}` : 'Programs'}
                sub={
                  following
                    ? `Stage ${progress[following.id].stage + 1} of ${following.stages.length}`
                    : programs.map((p) => p.title).join(', ')
                }
                onPress={() => setSheet('programs')}
              />
            </>
          )}
        </View>
      </ScrollView>

      {/* Start is always in reach. */}
      <View style={[styles.footer, { paddingBottom: bottomPad }]}>
        <Button label={plan ? `Start ${plan.targets.length} sets` : `Start ${info.label.toLowerCase()}`} size="lg" onPress={start()} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Set options: ${optionsLine}`}
          accessibilityHint="Opens the set options"
          hitSlop={8}
          onPress={() => setSheet('options')}
          style={styles.optLine}
        >
          <Text style={styles.optText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
            {optionsLine}
            <Text style={{ color: orb.acc }}>{'  ·  Change'}</Text>
          </Text>
        </Pressable>
      </View>

      <Sheet open={sheet === 'options'} title="Set options" onClose={close}>
        <OptionsBody exercise={exercise} onDemo={fromSheet(() => start(true)())} />
      </Sheet>
      <Sheet open={sheet === 'history'} title={`${info.label}, so far`} onClose={close}>
        <HistoryBody exercise={exercise} rows={rows} weekRows={weekRows} best={best} level={settings.difficulty} guard={fromSheet} />
      </Sheet>
      <Sheet open={sheet === 'form'} title="How to do it right" onClose={close}>
        <FormBody exercise={exercise} />
      </Sheet>
      <Sheet open={sheet === 'programs'} title="Programs" onClose={close}>
        <ProgramCards
          exercise={exercise}
          onStart={(p) => () => {
            setSheet(null);
            start(false, p)();
          }}
        />
      </Sheet>
    </View>
  );
}

/** Difficulty, sets and rest, the camera, focus: set once, rarely changed. */
function OptionsBody({ exercise, onDemo }: { exercise: Exercise; onDemo: () => void }) {
  const [settings, update] = useSettings();
  const st = useScreenTime();
  const info = EXERCISES[exercise];
  const level = difficultyCopy(settings.difficulty, exercise);
  return (
    <>
      <View style={{ gap: space.sm }}>
        <Heading>Difficulty, for all exercises</Heading>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Difficulty, for all exercises">
          {DIFFICULTIES.map((d) => (
            <Chip key={d} label={difficultyCopy(d, exercise).label} selected={settings.difficulty === d} onPress={() => update({ difficulty: d })} />
          ))}
        </View>
        <Text style={styles.note} maxFontSizeMultiplier={1.4}>{`${level.short}. ${level.detail}`}</Text>
      </View>

      {exercise !== 'backflip' && (
        <View style={{ gap: space.sm }}>
          <Heading>Sets</Heading>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Sets">
            {SET_CHOICES.map((n) => (
              <Chip key={n} label={String(n)} selected={settings.sets === n} onPress={() => update({ sets: n })} />
            ))}
          </View>
          {settings.sets > 1 && (
            <>
              <Heading>Rest between sets</Heading>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Rest between sets">
                {REST_CHOICES.map((r) => (
                  <Chip key={r} label={formatDuration(r * 1000)} selected={settings.restSec === r} onPress={() => update({ restSec: r })} />
                ))}
              </View>
            </>
          )}
        </View>
      )}

      <View style={{ gap: space.sm }}>
        <Heading>Camera</Heading>
        {info.backCamera ? (
          <Text style={styles.note} maxFontSizeMultiplier={1.4}>
            Backflips always use the back camera, for its wider, sharper picture.
          </Text>
        ) : (
          <>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Camera">
              <Chip label="Front" selected={settings.camera === 'front'} onPress={() => update({ camera: 'front' })} />
              <Chip label="Back" selected={settings.camera === 'back'} onPress={() => update({ camera: 'back' })} />
            </View>
            <Text style={styles.note} maxFontSizeMultiplier={1.4}>
              {settings.camera === 'front' ? 'The screen faces you, so you can see yourself.' : 'The screen faces the wall; the back camera sees more.'}
            </Text>
          </>
        )}
      </View>

      {st.meta.setUp && st.availability !== 'unsupported' && <FocusChooser />}

      {__DEV__ && (
        <Pressable accessibilityRole="button" onPress={onDemo} hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
          <LinkText tone="muted">Preview a demo set</LinkText>
        </Pressable>
      )}
    </>
  );
}

/** How it has gone: today, the week and best, calories, and every set. */
function HistoryBody({
  exercise,
  rows,
  weekRows,
  best,
  level,
  guard,
}: {
  exercise: Exercise;
  rows: SessionRow[];
  weekRows: SessionRow[];
  best: number | null;
  /** The level the best is at: bests are kept per level. */
  level: Difficulty;
  guard: ReturnType<typeof useStartSet>['guard'];
}) {
  const info = EXERCISES[exercise];
  const timed = isTimed(exercise);
  const body = useEnergyBody();
  const week = useMemo(() => dailyTotals(weekRows, 7), [weekRows]);
  const values = week.map((d) => d.byExercise[exercise]);
  const show = (v: number) => (timed ? formatDuration(v) : String(v));
  const today = values[values.length - 1] ?? 0;
  const weekTotal = values.reduce((a, b) => a + b, 0);
  const weekKcal = body
    ? setsKcal(
        weekRows.filter((r) => r.exercise === exercise),
        body,
      )
    : null;
  return (
    <>
      <View style={{ gap: space.sm }}>
        <View style={styles.stats}>
          <Stat size="lg" label="Today" value={show(today)} />
          <Stat size="lg" label="Last 7 days" value={show(weekTotal)} />
          <Stat size="lg" label={`${timed ? 'Best hold' : 'Best set'}, ${level}`} value={best === null ? '—' : show(best)} />
        </View>
        <WeekBars days={week.map((d) => d.day)} values={values} label={`${show(weekTotal)} ${info.unit} in the last 7 days`} height={56} />
        {body ? (
          <View style={{ gap: space.xs }}>
            <Text style={styles.note} maxFontSizeMultiplier={1.4}>
              {`${weekKcal && weekKcal.kcal >= 1 ? `${kcalText(weekKcal)} this week from ${info.label.toLowerCase()} · ` : ''}${TYPICAL_SET[exercise].label} ${kcalText(typicalSetKcal(exercise, body))}`}
            </Text>
            <CaloriesHow />
          </View>
        ) : (
          <AddWeightForCalories />
        )}
      </View>
      <View style={{ gap: space.md }}>
        <Heading>Sets</Heading>
        <HistoryList rows={rows} guard={guard} showExercise={false} body={body} empty="No sets yet. Each finished set is saved here." />
      </View>
    </>
  );
}

/** The full technique: the moves, the common mistakes, and what counts. */
function FormBody({ exercise }: { exercise: Exercise }) {
  const [settings] = useSettings();
  const t = TECHNIQUE[exercise];
  return (
    <>
      <TechniqueSteps exercise={exercise} />
      <View style={{ gap: space.sm }}>
        <Heading>Avoid</Heading>
        <View style={{ gap: space.xs }} accessibilityRole="list">
          {t.avoid.map((a) => (
            <View key={a} style={styles.avoid}>
              <Strong tone="cue" style={{ width: 18 }}>
                ✕
              </Strong>
              <Body style={{ flex: 1 }} size={type.note}>
                {a}
              </Body>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.counts}>
        <Strong>{isTimed(exercise) ? 'How the clock works' : 'What counts'}</Strong>
        <Body tone="muted" size={type.detail}>
          {countsText(exercise, settings)}
        </Body>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  headerRight: { flexDirection: 'row', gap: space.sm },
  title: { fontFamily: geist.light, fontSize: type.headline, color: orb.ink, letterSpacing: -0.5 },
  sub: { fontFamily: geist.regular, fontSize: type.detail, color: '#6FE0CD' },
  card: { borderRadius: 28, borderWidth: 1, borderColor: orb.line2, backgroundColor: '#03050A', overflow: 'hidden' },
  expand: { position: 'absolute', top: space.md, right: space.md },
  caption: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: 2, minHeight: 156 },
  stepNo: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  capTitle: { fontFamily: geist.medium, fontSize: type.emphasis, color: orb.ink },
  capSub: { fontFamily: geist.regular, fontSize: type.note, color: orb.ink2, lineHeight: 20 },
  note: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  warn: { gap: space.sm, padding: space.lg, borderRadius: 22, backgroundColor: orb.warnA(0.1), borderWidth: 1, borderColor: orb.warnA(0.5) },
  warnTitle: { fontFamily: geist.medium, fontSize: type.detail, color: orb.warn },
  rows: { borderRadius: 22, borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.42)', paddingHorizontal: space.lg },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: orb.line2 },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.xs, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: orb.bg },
  optLine: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: space.sm },
  optText: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  stats: { flexDirection: 'row', gap: space.md },
  avoid: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  counts: { gap: space.xs, padding: space.lg, borderRadius: 22, backgroundColor: 'rgba(10,16,24,0.6)', borderWidth: 1, borderColor: orb.line2 },
});
