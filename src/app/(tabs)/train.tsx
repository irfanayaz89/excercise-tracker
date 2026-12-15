import { TAB_BAR_ROOM } from '@/ui/StepChrome';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { Stagger } from '@/ui/Stagger';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EXERCISES, isTimed, offeredExercises } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { HistoryList } from '@/features/history/HistoryList';
import { nextSkill, visiblePaths } from '@/features/skills/skills';
import { unlockedSet, useSkills } from '@/features/skills/store';
import { kgToLb, lbToKg, scaleKcal, weightPlan, workoutKcal } from '@/fitness/energy';
import { ProjectionCard } from '@/features/energy/Projection';
import { dayMonth, kcal, weight, WHY_LABELS } from '@/fitness/format';
import { goalProgress, planWorkoutKcalPerDay, repGoalText, setsKcal } from '@/fitness/goal';
import { formatDuration } from '@/session/copy';
import { dailyTotals, firstSessionAt, listSessions, listSessionsSince, sameRows, type SessionRow } from '@/storage/history';
import { bodyOf, LIMITS, useProfile, withWeighIn, type Profile } from '@/storage/profile';
import { useSettings } from '@/storage/settings';
import { celebrate, haptic } from '@/ui/haptics';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { NumberField } from '@/ui/NumberField';
import { Body, Button, Chip, Display, Label, LinkText, Mono, Strong } from '@/ui/primitives';
import { color, font, radius, space, themeName, type } from '@/ui/theme';
import { LightField } from '@/features/living/LightField';
import { DotTime } from '@/features/living/dots';
import { LivingCard, living, useInnerWidth } from '@/features/living/LivingHome';
import { DotFigure, GoalPath, SkillStars } from '@/features/living/trainDots';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import {
  CARD_RADIUS,
  FeatureCard,
  FixedHeader,
  Glass,
  Glow,
  MenuButton,
  onFeaturePalette,
  useHeaderSpace,
  useRaised,
} from '@/features/today/Surfaces';
import { Atmosphere, usePalette } from '@/ui/palette';
import { AccentFill } from '@/ui/AccentFill';
import { TabScrollMarker } from '@/ui/TabScrollMarker';

const LIVING = themeName === 'living';

const show = (e: Exercise, v: number) => (isTimed(e) ? formatDuration(v) : String(v));

/** Local midnight `daysAgo` calendar days back (safe across clock changes). */
const startOfDay = (daysAgo = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.getTime();
};

/**
 * The planned date stays the goal, but when today's weight puts the finish more than two weeks
 * later (weight went up, or less came off than planned), say when it now looks likely.
 */
const behindTo = (planned: number, fromToday: number) =>
  Number.isFinite(fromToday) && fromToday > planned + 14 * 86_400_000 ? `; from today's weight, about ${dayMonth(fromToday)}` : '';

/**
 * Train: the goal and how far along it is, every exercise one tap away, the 30/60-day outlook
 * and recent sets.
 */
const EMPTY_ALL = 'No sets yet. Pick an exercise above; each finished set is saved here.';
const EMPTY_ONE = 'No sets of this exercise yet.';

export default function Train() {
  const c = usePalette();
  const guard = useTapGuard();
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const [settings] = useSettings();
  const [profile, setProfile] = useProfile();
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [weekRows, setWeekRows] = useState<SessionRow[]>([]);
  const [goalRows, setGoalRows] = useState<SessionRow[]>([]);
  // The last two weeks of sets (calorie outlook), and one entry per active day ever (streaks).
  const [recent, setRecent] = useState<SessionRow[]>([]);
  const [firstFx, setFirstFx] = useState<number | null>(null);
  const [filter, setFilter] = useState<Exercise | 'all'>('all');
  const fx = profile?.repGoal?.exercise ?? 'pushup';

  const reload = useCallback(() => {
    setRows((p) => sameRows(p, listSessions()));
    // Totals need every set of the last 7 days, not just the latest 60.
    setWeekRows((p) => sameRows(p, listSessionsSince(startOfDay(6))));
    setRecent((p) => sameRows(p, listSessionsSince(startOfDay(13))));
    setFirstFx(firstSessionAt(fx));
    const g = profile?.repGoal;
    setGoalRows((p) =>
      sameRows(p, profile && profile.aim === 'get-stronger' && g ? listSessions(2000, profile.startedAt, g.exercise) : []),
    );
  }, [profile, fx]);
  useFocusEffect(reload);
  // Coming back to the app (e.g. the next morning) does not refocus the screen, but "Today" must
  // move on to the new day. Only while Home is showing: not under a live set.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') reload();
    });
    // Left open past midnight: "Today" starts again, every midnight it stays open.
    let midnight: ReturnType<typeof setTimeout>;
    const atMidnight = () => {
      midnight = setTimeout(
        () => {
          reload();
          atMidnight();
        },
        startOfDay(-1) - Date.now() + 1000,
      );
    };
    atMidnight();
    return () => {
      sub.remove();
      clearTimeout(midnight);
    };
  }, [reload, focused]);

  const week = useMemo(() => dailyTotals(weekRows, 7), [weekRows]);
  const weekTotal = (e: Exercise) => week.reduce((s, d) => s + d.byExercise[e], 0);
  // Picked exercises first, the rest after in the usual order.
  // Opt-in exercises (backflips) only once turned on.
  const offered = offeredExercises(settings.backflip);
  const order = [...settings.focus.filter((e) => offered.includes(e)), ...offered.filter((e) => !settings.focus.includes(e))];
  // A filter reads that exercise's own sets, not just those among the latest 60.
  // "Show more" adds 30 at a time; one extra row tells whether there is more to show.
  const [limit, setLimit] = useState(30);
  const shown = useMemo(
    () => (filter === 'all' && limit < rows.length ? rows : listSessions(limit + 1, 0, filter === 'all' ? undefined : filter)),
    [filter, rows, limit],
  );

  const progress = useMemo(
    () => (profile ? goalProgress(profile, profile.aim === 'get-stronger' ? goalRows : weekRows) : null),
    [profile, goalRows, weekRows],
  );
  // The first time a lasting goal is met: remember the day and celebrate once.
  useEffect(() => {
    // Only lasting goals are celebrated once; weekly ones (stay active, less phone time) just say the week is done.
    if (profile && progress?.met && (profile.aim === 'lose-fat' || profile.aim === 'get-stronger') && profile.goalMetAt === null) {
      celebrate();
      setProfile({ ...profile, goalMetAt: Date.now() });
    }
  }, [profile, progress?.met, setProfile]);

  const body = profile ? { weightKg: profile.weightKg, heightCm: profile.heightCm, sex: profile.sex } : null;
  // 30/60-day outlook: from the user's own last two weeks when there are some, else the plan's 10-minute workout.
  const since14 = startOfDay(13);
  const recentDays = useMemo(() => new Set(recent.map((r) => new Date(r.startedAt).toDateString())).size, [recent]);
  const perSession = useMemo(
    () => (body ? (recentDays >= 2 ? scaleKcal(setsKcal(recent, body), 1 / recentDays) : workoutKcal(body)) : null),
    // body is rebuilt each render from these three numbers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recent, recentDays, body?.weightKg, body?.heightCm, body?.sex],
  );
  const fxRecent = recent.filter((r) => r.exercise === fx);
  const forecast =
    fxRecent.length > 0 && firstFx !== null && firstFx < since14
      ? { label: fx === 'pullup' ? 'Pull-ups' : 'Push-ups', best: Math.max(...fxRecent.map((r) => r.cleanReps)) }
      : null;
  const deficit =
    profile && profile.aim === 'lose-fat' && profile.targetKg !== null && profile.weightKg > profile.targetKg
      ? weightPlan(bodyOf(profile), profile.targetKg, profile.pace).dailyDeficit
      : 0;

  const editGoal = guard(() => router.push({ pathname: '/welcome', params: { redo: '1' } }));

  return (
    <View style={{ flex: 1, backgroundColor: LIVING ? orb.bg : color.ground }}>
      {LIVING && <LightField active={focused} spot={0.84} />}
      <DotTime active={LIVING && focused}>
      <TabScrollMarker>
        <ScrollView
          style={{ flex: 1 }}
          scrollEventThrottle={32}
          onScroll={onRaise}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ top: room }}
          contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: TAB_BAR_ROOM }]}
        >
          {!LIVING && <Glow />}
          <Stagger>
            {profile && progress && LIVING ? (
              <LivingCard>
                <GoalBlock
                  profile={profile}
                  progress={progress}
                  onEdit={editGoal}
                  onWeigh={(kg) => setProfile(withWeighIn(profile, kg))}
                />
              </LivingCard>
            ) : profile && progress ? (
              // The goal on a gradient card, its text in white.
              <FeatureCard>
                <Atmosphere palette={onFeaturePalette(c)}>
                  <GoalBlock
                    profile={profile}
                    progress={progress}
                    onEdit={editGoal}
                    onWeigh={(kg) => setProfile(withWeighIn(profile, kg))}
                  />
                </Atmosphere>
              </FeatureCard>
            ) : (
              <Glass style={{ gap: space.sm }}>
                <Strong>No fitness goal yet</Strong>
                <Body tone="muted" size={type.note}>
                  Set one and Trueline works out the calories, a target date and how far along you are.
                </Body>
                <Button label="Set a goal" variant="ghost" onPress={editGoal} />
              </Glass>
            )}

            <View style={{ gap: space.md }}>
              <Label>Exercises</Label>
              <View style={styles.grid}>
                {order.map((e, i) => {
                  const last = settings.exercise === e;
                  if (LIVING)
                    return (
                      <LivingExerciseTile
                        key={e}
                        exercise={e}
                        main={last}
                        value={show(e, weekTotal(e))}
                        wide={i === order.length - 1 && order.length % 2 === 1}
                        onPress={guard(() => {
                          haptic.tap();
                          router.push({ pathname: '/exercise/[id]', params: { id: e } });
                        })}
                      />
                    );
                  return (
                    <Pressable
                      key={e}
                      accessibilityRole="button"
                      accessibilityLabel={`${EXERCISES[e].label}. ${EXERCISES[e].tagline}. ${show(e, weekTotal(e))}${isTimed(e) ? '' : ` ${EXERCISES[e].unit}`} in the last 7 days`}
                      onPress={guard(() => {
                        haptic.tap();
                        router.push({ pathname: '/exercise/[id]', params: { id: e } });
                      })}
                      style={({ pressed }) => [
                        styles.tile,
                        // The last one fills the row when the count is odd.
                        i === order.length - 1 && order.length % 2 === 1 && { flexBasis: '100%' },
                        last ? { backgroundColor: c.vial } : { backgroundColor: c.glass, borderColor: c.glassLine, borderWidth: 1 },
                        pressed && { transform: [{ scale: 0.98 }] },
                      ]}
                    >
                      {last && <AccentFill />}
                      <View style={styles.tileTop}>
                        <View style={[styles.bubble, { backgroundColor: last ? 'rgba(255,255,255,0.55)' : c.glassLine }]}>
                          {last ? (
                            <Atmosphere palette={{ ...c, chalk: c.vialInk, line: c.vialInk, muted: c.vialInk }}>
                              <ExerciseGlyph exercise={e} active size={40} />
                            </Atmosphere>
                          ) : (
                            <ExerciseGlyph exercise={e} active size={40} />
                          )}
                        </View>
                        <View style={[styles.badge, { backgroundColor: last ? 'rgba(29,26,5,0.10)' : c.glass }]}>
                          {/* One line: on a narrow phone the pill shrank and "0:00" stacked digit by digit. */}
                          <Text
                            style={[styles.badgeText, { color: last ? c.vialInk : c.chalk }]}
                            maxFontSizeMultiplier={1.3}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.6}
                          >
                            {show(e, weekTotal(e))}
                          </Text>
                        </View>
                      </View>
                      <View style={{ gap: 2 }}>
                        {/* One line, shrunk to fit: at the largest text sizes a half-width tile broke
                            names mid-word ("Push-up / s"). */}
                        <Text
                          style={[styles.tileTitle, { color: last ? c.vialInk : c.chalk }]}
                          maxFontSizeMultiplier={1.4}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {EXERCISES[e].label}
                        </Text>
                        <Text style={[styles.tileSub, { color: last ? c.vialInk : c.muted }]} maxFontSizeMultiplier={1.4}>
                          {EXERCISES[e].tagline}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              <Body tone="muted" size={type.caption}>
                Numbers are the last 7 days.
              </Body>
            </View>

            <SkillsCard focus={settings.exercise} backflipOn={settings.backflip.enabled} onOpen={guard(() => router.push('/skills'))} />

            {/* The outlook comes after today's work and the exercises: doing a set is the main job here. */}
            {profile && perSession && (
              <ProjectionCard
                perSession={perSession}
                perWeek={profile.daysPerWeek}
                units={profile.units}
                dailyDeficit={deficit}
                forecast={forecast}
                targetChangeKg={deficit > 0 && profile.targetKg !== null ? profile.weightKg - profile.targetKg : null}
              />
            )}

            <View style={{ gap: space.md }}>
              <Label>Recent sets</Label>
              {rows.length > 0 && (
                <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Show sets of">
                  <Chip
                    label="All"
                    selected={filter === 'all'}
                    onPress={() => {
                      setFilter('all');
                      setLimit(30);
                    }}
                  />
                  {offered.map((e) => (
                    <Chip
                      key={e}
                      label={EXERCISES[e].label}
                      selected={filter === e}
                      onPress={() => {
                        setFilter(e);
                        setLimit(30);
                      }}
                    />
                  ))}
                </View>
              )}
              {/* The list draws its own card; only the empty message needs one here. */}
              {shown.length === 0 ? (
                <Glass>
                  <HistoryList body={body} rows={[]} guard={guard} empty={rows.length === 0 ? EMPTY_ALL : EMPTY_ONE} />
                </Glass>
              ) : (
                <HistoryList body={body} rows={shown.slice(0, limit)} guard={guard} empty={EMPTY_ONE} />
              )}
              {shown.length > limit && <Button label="Show more" variant="ghost" size="sm" onPress={() => setLimit((n) => n + 30)} />}
            </View>
            {rows.length === 0 && (
              <Body tone="muted" size={type.caption}>
                More exercises are on the way.
              </Body>
            )}
          </Stagger>
        </ScrollView>
      </TabScrollMarker>
      </DotTime>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={styles.header}>
          <Display size={type.pageHero} accessibilityRole="header" style={LIVING ? living.hello : undefined}>
            Train
          </Display>
          <MenuButton onPress={guard(() => router.push('/settings'))} />
        </View>
      </FixedHeader>
    </View>
  );
}

/** The skills' stars, as wide as the card. */
function Stars({ lit, next }: { lit: boolean[]; next: number }) {
  const [w, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout} accessible={false}>
      <SkillStars width={w} lit={lit} next={next} />
    </View>
  );
}

/** An exercise in Living light: its figure in dots, the last 7 days' total, its name. The one you
 * last picked is the pale lit tile, and its figure does the movement. */
function LivingExerciseTile({ exercise: e, main, value, wide, onPress }: { exercise: Exercise; main: boolean; value: string; wide: boolean; onPress: () => void }) {
  const ink = main ? orb.bg : orb.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${EXERCISES[e].label}. ${EXERCISES[e].tagline}. ${value}${isTimed(e) ? '' : ` ${EXERCISES[e].unit}`} in the last 7 days`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, styles.lTile, main ? styles.lTileMain : styles.livingGlass, wide && { flexBasis: '100%' }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={styles.tileTop}>
        <DotFigure exercise={e} main={main} />
        <View style={[styles.lBadge, main && { backgroundColor: 'rgba(5,7,14,0.08)' }]}>
          <Text style={[styles.lBadgeText, { color: ink }]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {value}
          </Text>
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={[styles.lTitle, { color: ink }]} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {EXERCISES[e].label}
        </Text>
        <Text style={[styles.lSub, { color: main ? 'rgba(5,7,14,0.62)' : orb.muted }]} maxFontSizeMultiplier={1.4}>
          {EXERCISES[e].tagline}
        </Text>
      </View>
    </Pressable>
  );
}

/** The skill tree in a card: how many are unlocked, and the next one in the path you last trained. */
function SkillsCard({ focus, backflipOn, onOpen }: { focus: Exercise; backflipOn: boolean; onOpen: () => void }) {
  const c = usePalette();
  const state = useSkills();
  const have = unlockedSet(state);
  const paths = visiblePaths(have, backflipOn);
  const total = paths.reduce((n, p) => n + p.skills.length, 0);
  const done = paths.reduce((n, p) => n + p.skills.filter((k) => have.has(k.id)).length, 0);
  // The next skill in the path of the exercise you last picked, else the first path with one left.
  const own = paths.find((p) => p.exercises.includes(focus));
  const path = own && nextSkill(own, have) ? own : paths.find((p) => nextSkill(p, have));
  const next = path ? nextSkill(path, have) : null;
  const text = next ? `Next: ${next.title}. ${next.detail}` : 'Every skill unlocked.';
  const all = paths.flatMap((p) => p.skills);
  return (
    <View style={{ gap: space.md }}>
      <Label>Skills</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Skills: ${done} of ${total} unlocked. ${text}`}
        onPress={() => {
          haptic.tap();
          onOpen();
        }}
        style={({ pressed }) => [pressed && { transform: [{ scale: 0.98 }] }]}
      >
        <Glass style={{ gap: space.sm }}>
          <View style={styles.skillsTop}>
            <Strong>{`${done} of ${total} unlocked`}</Strong>
            <Text style={[styles.skillsGo, { color: c.vialText }]} maxFontSizeMultiplier={1.4}>
              See all ›
            </Text>
          </View>
          {LIVING ? (
            // A line of stars, one per skill: lit when unlocked, the next one pulsing.
            <Stars lit={all.map((k) => have.has(k.id))} next={next ? all.findIndex((k) => k.id === next.id) : -1} />
          ) : (
            // One segment per skill, filled when unlocked.
            <View style={styles.skillsBar}>
              {all.map((k) => (
                <View key={k.id} style={[styles.skillsSeg, { backgroundColor: have.has(k.id) ? c.vial : c.glassLine }]} />
              ))}
            </View>
          )}
          <Body tone="muted" size={type.note}>
            {text}
          </Body>
        </Glass>
      </Pressable>
    </View>
  );
}

/** The goal's dotted path, as wide as the card. */
function GoalLine({ fraction, met }: { fraction: number; met: boolean }) {
  const [w, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout} accessible={false}>
      <GoalPath width={w} fraction={fraction} met={met} />
    </View>
  );
}

function goalTitle(p: Profile): string {
  if (p.aim === 'lose-fat' && p.targetKg !== null) return `Get to ${weight(p.targetKg, p.units)}`;
  if (p.aim === 'get-stronger' && p.repGoal) return repGoalText(p.repGoal);
  if (p.aim === 'less-screen') return `${p.daysPerWeek} workout days a week, earning your screen time`;
  return `${p.daysPerWeek} workout days a week`;
}

/** The goal: a title, the filling scoreboard number, where it's heading, and the weigh-in. */
function GoalBlock({
  profile: p,
  progress,
  onEdit,
  onWeigh,
}: {
  profile: Profile;
  progress: ReturnType<typeof goalProgress>;
  onEdit: () => void;
  onWeigh: (kg: number) => void;
}) {
  const [weighing, setWeighing] = useState(false);
  const [draft, setDraft] = useState(p.weightKg);
  const imperial = p.units === 'imperial';
  const lose = p.aim === 'lose-fat' && p.targetKg !== null;
  const plan = lose ? weightPlan(bodyOf(p), p.targetKg!, p.pace, undefined, planWorkoutKcalPerDay(p)) : null;
  // The date set at the start, so it does not drift with every weigh-in.
  const startPlan = lose
    ? weightPlan(
        { ...bodyOf(p), weightKg: p.startKg },
        p.targetKg!,
        p.pace,
        p.startedAt,
        planWorkoutKcalPerDay({ ...p, weightKg: p.startKg }),
      )
    : null;
  const lastWeigh = p.log[p.log.length - 1];
  const weighedToday = lastWeigh && new Date(lastWeigh.at).toDateString() === new Date().toDateString();
  const value = lose && imperial ? String(Math.round(kgToLb(Number(progress.value)))) : progress.value;
  const unit = lose && imperial ? progress.unit.replace('kg', 'lb') : progress.unit;
  const of = lose && imperial ? `of ${Math.round(kgToLb(Math.max(p.startKg, p.weightKg) - p.targetKg!))} lb` : progress.of;
  const reached = progress.met && (p.aim === 'lose-fat' || p.aim === 'get-stronger');
  // The card's colours (white on the gradient), not the page's.
  const pal = usePalette();

  return (
    <View style={{ gap: space.md }}>
      <View style={styles.goalHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label>{goalTitle(p)}</Label>
          {p.why.length > 0 && (
            <Mono size={type.small} tone="muted">
              {`For ${p.why.map((w) => WHY_LABELS[w].toLowerCase()).join(', ')}`}
            </Mono>
          )}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Change goal" onPress={onEdit} hitSlop={12}>
          <LinkText>Change</LinkText>
        </Pressable>
      </View>
      <View style={styles.score} accessible accessibilityLabel={`${value} ${unit}, ${of}`}>
        <Display size={type.hero} fit tone={progress.met ? 'good' : 'chalk'} style={{ fontFamily: font.displayBlack }}>
          {value}
        </Display>
        <Mono size={type.small} tone="muted">
          {`${unit}, ${of}`}
        </Mono>
      </View>
      {LIVING ? (
        <View style={{ gap: space.xs }}>
          <GoalLine fraction={progress.fraction} met={progress.met} />
          {lose && (
            <View style={styles.goalEnds} accessible={false}>
              <Text style={styles.goalEnd} maxFontSizeMultiplier={1.3}>{`${weight(p.startKg, p.units)} start`}</Text>
              <Text style={[styles.goalEnd, { color: orb.ink }]} maxFontSizeMultiplier={1.3}>{`${weight(p.weightKg, p.units)} now`}</Text>
              <Text style={styles.goalEnd} maxFontSizeMultiplier={1.3}>{`${weight(p.targetKg!, p.units)} goal`}</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.track, { backgroundColor: pal.line }]}>
          <View
            style={[styles.fill, { width: `${Math.round(progress.fraction * 100)}%`, backgroundColor: progress.met ? pal.good : pal.vial }]}
          />
        </View>
      )}

      {reached ? (
        <View style={styles.won}>
          <Label tone="good">Goal reached</Label>
          <Body size={type.detail}>
            {p.goalMetAt ? `You got there on ${dayMonth(p.goalMetAt)}.` : 'You got there.'} Set the next one when you are ready.
          </Body>
          <Button label="Set a new goal" onPress={onEdit} style={{ marginTop: space.xs }} />
        </View>
      ) : (p.aim === 'stay-active' || p.aim === 'less-screen') && progress.met ? (
        <Body tone="good">This week is done. Anything more is a bonus.</Body>
      ) : lose && startPlan && plan ? (
        <Body tone="muted">
          {Number.isFinite(plan.weeks)
            ? `${Number.isFinite(startPlan.by) ? `Planned for ${dayMonth(startPlan.by)}${behindTo(startPlan.by, plan.by)}. ` : ''}Eat about ${kcal(plan.eatKcal)} kcal a day.`
            : 'Eating less isn’t safe for your body right now: workouts and strength are the plan.'}
        </Body>
      ) : null}

      {/* Weigh-ins stay open after the goal is reached: keeping the weight off is part of it. */}
      {lose &&
        (weighing ? (
          <View style={{ gap: space.md }}>
            <NumberField
              label="Today’s weight"
              value={imperial ? Math.round(kgToLb(draft)) : draft}
              onChange={(v) => setDraft(imperial ? lbToKg(v) : v)}
              min={imperial ? Math.round(kgToLb(LIMITS.weightKg[0])) : LIMITS.weightKg[0]}
              max={imperial ? Math.round(kgToLb(LIMITS.weightKg[1])) : LIMITS.weightKg[1]}
              step={imperial ? 1 : 0.1}
              decimals={imperial ? 0 : 1}
              unit={imperial ? 'lb' : 'kg'}
            />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                label="Save"
                style={{ flex: 1 }}
                onPress={() => {
                  onWeigh(draft);
                  setWeighing(false);
                }}
              />
              <Button label="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setWeighing(false)} />
            </View>
            <Body tone="muted" size={type.caption}>
              Weight swings by a kilo or two from water and food. Weigh in at the same time each week, before breakfast.
            </Body>
          </View>
        ) : (
          <Button
            label={weighedToday ? `Weighed in today: ${weight(p.weightKg, p.units)}` : 'Log my weight'}
            variant="quiet"
            onPress={() => {
              setDraft(p.weightKg);
              setWeighing(true);
            }}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skillsTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  skillsGo: { fontFamily: font.bodySemi, fontSize: type.note },
  skillsBar: { flexDirection: 'row', gap: 3 },
  skillsSeg: { flex: 1, height: 6, borderRadius: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  livingGlass: { borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.42)', borderRadius: 28 },
  lTile: { minHeight: 172, borderRadius: 26, padding: 16 },
  lTileMain: { backgroundColor: '#E6F0F2', shadowColor: orb.acc, shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  lBadge: { borderRadius: 999, paddingHorizontal: 9, height: 26, justifyContent: 'center', backgroundColor: 'rgba(207,230,242,0.1)', flexShrink: 1 },
  lBadgeText: { fontFamily: geist.medium, fontSize: type.caption },
  lTitle: { fontFamily: geist.regular, fontSize: 20, letterSpacing: -0.2 },
  lSub: { fontFamily: geist.regular, fontSize: type.caption },
  goalEnds: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  goalEnd: { fontFamily: geist.regular, fontSize: 13, color: orb.muted },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 168,
    borderRadius: CARD_RADIUS,
    padding: space.lg,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.xs },
  bubble: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, flexShrink: 1 },
  badgeText: { fontFamily: font.bodySemi, fontSize: type.caption },
  tileTitle: { fontFamily: font.bodySemi, fontSize: 19 },
  tileSub: { fontFamily: font.body, fontSize: type.caption },
  goal: { gap: space.sm, marginTop: space.xs },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  page: { paddingHorizontal: space.xl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  // Wraps at large text sizes instead of pushing Settings off the screen.
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    rowGap: space.sm,
    columnGap: space.lg,
  },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  markLine: { width: 22, height: 4, borderRadius: 2, backgroundColor: color.vialText },
  todayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: space.xs,
    alignItems: 'center',
    gap: space.md,
  },
  back: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.sm,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.vialText,
  },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  score: { flexDirection: 'row', alignItems: 'baseline', gap: space.md, flexWrap: 'wrap' },
  won: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: color.goodSoft,
    borderWidth: 1,
    borderColor: color.good,
  },
  todayRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xl },
  weekRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  tallies: { flexDirection: 'row', gap: space.md, alignItems: 'flex-end' },
  tallyDay: { alignItems: 'center', gap: 4, minWidth: 20 },
  tallyEmpty: { width: 3, height: 26, backgroundColor: color.lineSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
