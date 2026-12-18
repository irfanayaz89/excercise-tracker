import { TAB_BAR_ROOM } from '@/ui/StepChrome';
import { boostedRate, useSkills } from '@/features/skills/store';
import Animated, { useAnimatedReaction, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Reveal, ScrollYProvider } from '@/ui/Reveal';
import { Redirect, router, useFocusEffect, useIsFocused } from 'expo-router';
import { Stagger } from '@/ui/Stagger';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { EXERCISES, isTimed, offeredExercises } from '@/engine/exercises';
import { AreaChart, RingChart, ringColors } from '@/features/today/Charts';
import { CARD_RADIUS, FeatureCard, FixedHeader, Glass, Glow, useHeaderSpace } from '@/features/today/Surfaces';
import { focusMinutes, greeting, setShares, weekReps, weekUsage } from '@/features/today/todayStats';
import { TodayHero } from '@/features/today/TodayHero';
import { WeekReviewCard, WeekStrip } from '@/features/progress/WeekCards';
import { hoursBack, lastDays, weekReview, weekStanding } from '@/features/progress/weekly';
import { DayFlow } from '@/features/today/TodayCards';
import { ZERO_KCAL } from '@/fitness/energy';
import { daysSinceLastSet, setsKcal, weekStreak } from '@/fitness/goal';
import { formatDuration } from '@/session/copy';
import { useScreenTimeTick, currentLadder } from '@/screentime/store';
import { dayBudget, formatClock, formatMin, nextLock, windowsToday, workText } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { earnWait } from '@/screentime/decide';
import {
  activeDays,
  countSessions,
  dailyTotals,
  listSessions,
  listSessionsSince,
  sameRows,
  sameNumbers,
  type SessionRow,
} from '@/storage/history';
import { useProfile } from '@/storage/profile';
import { GOAL_TARGETS, useSettings } from '@/storage/settings';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Atmosphere, usePalette } from '@/ui/palette';
import { Body, Label } from '@/ui/primitives';
import { font, space, themeName, type } from '@/ui/theme';
import { orb } from '@/features/onboarding/orb/theme';
import { LightField } from '@/features/living/LightField';
import { DotTime, GridMark, StartMark } from '@/features/living/dots';
import {
  DayLine,
  EarnNote,
  LivingCard,
  LivingStat,
  LivingTile,
  MiniSwitch,
  SetsRing,
  WeekMatrix,
  living,
  useEarnMoment,
} from '@/features/living/LivingHome';
import { useTapGuard } from '@/ui/useTapGuard';
import { AccentFill } from '@/ui/AccentFill';
import { TabScrollMarker } from '@/ui/TabScrollMarker';
import { Card, CoverFlow, IconCard, IconDisc, RoundButton, type IconName } from '@/ui/kit';
import { haptic } from '@/ui/haptics';

/** Local midnight `daysAgo` calendar days back (safe across clock changes). */
/** Living light draws Today its own way (the moving light, dots, dark glass); Graphite as before. */
const LIVING = themeName === 'living';

const startOfDay = (daysAgo = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.getTime();
};

/** Monday 00:00 of this week. */
const weekStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

/** "Today 10:10 AM", "Yesterday 6:05 PM", else "Mon 9:00 AM": when a set was done. */
function whenText(at: number): string {
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const ago = Math.round((startOfDay(0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (ago <= 0) return `Today ${time}`;
  if (ago === 1) return `Yesterday ${time}`;
  return `${new Date(at).toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

/**
 * Today: everything about the day on one screen, over a soft glow. Greeting, time left with the
 * line, two big actions (earn, screen time), a row of stat tiles, the week as an area chart, the
 * day's minutes as dots, sets by exercise as rings, and what's coming up.
 */
export default function Today() {
  const c = usePalette();
  const guard = useTapGuard();
  const [settings] = useSettings();
  const [profile] = useProfile();
  const st = useScreenTimeTick();
  const skills = useSkills();
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [weekRows, setWeekRows] = useState<SessionRow[]>([]);
  const [days, setDays] = useState<number[]>([]);
  // Three weeks of sets: this one, and the two Monday's review compares.
  const [reviewRows, setReviewRows] = useState<SessionRow[]>([]);
  const [totalSets, setTotalSets] = useState(0);
  const [chart, setChart] = useState<'screen' | 'reps'>('screen');
  // Charts below the fold wait until they're scrolled into view to draw themselves in.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const reload = useCallback(() => {
    setRows((p) => sameRows(p, listSessions(10)));
    setTotalSets(countSessions());
    setWeekRows((p) => sameRows(p, listSessionsSince(startOfDay(6))));
    setDays((p) => sameNumbers(p, activeDays()));
    setReviewRows((p) => sameRows(p, listSessionsSince(weekStart() - 14 * 86_400_000)));
  }, []);
  useFocusEffect(reload);
  // Coming back to the app the next morning doesn't refocus the screen: "Today" must still move on.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload();
    });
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
  const today = week[6]?.byExercise;
  const yesterday = week[5]?.byExercise;
  const todayRows = useMemo(() => weekRows.filter((r) => r.startedAt >= startOfDay(0)), [weekRows]);
  const repsOf = (b?: typeof today) => (b ? b.pushup + b.squat + b.crunch + b.pullup : 0);
  const holdOf = (b?: typeof today) => (b ? b.plank + b.sidePlank : 0);
  const body = profile ? { weightKg: profile.weightKg, heightCm: profile.heightCm, sex: profile.sex } : null;
  const burned = body ? setsKcal(todayRows, body) : ZERO_KCAL;
  const streakTarget = Math.min(profile?.daysPerWeek ?? 2, 3);
  const streak = useMemo(
    () =>
      weekStreak(
        days.map((startedAt) => ({ startedAt })),
        streakTarget,
      ),
    [days, streakTarget],
  );
  // Worked out again each new day, even when the sets haven't changed.
  const dayStart = startOfDay(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const standing = useMemo(() => weekStanding(days, streakTarget), [days, streakTarget, dayStart]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const review = useMemo(() => weekReview(reviewRows, streakTarget), [reviewRows, streakTarget, dayStart]);
  const daysThisWeek = new Set(weekRows.filter((r) => r.startedAt >= weekStart()).map((r) => new Date(r.startedAt).toDateString())).size;
  const shares = useMemo(() => setShares(weekRows), [weekRows]);
  const away = daysSinceLastSet(rows);
  // After a few saved sets, reminders are offered once, on their own screen, a moment after Today shows.
  const offerReminders = focused && settings.experience !== null && !settings.reminders.on && !settings.reminderOffered && totalSets >= 3;
  useEffect(() => {
    if (!offerReminders) return;
    const t = setTimeout(() => router.push('/reminders'), 1200);
    return () => clearTimeout(t);
  }, [offerReminders]);
  const daily = settings.dailyGoal === 'none' ? null : GOAL_TARGETS[settings.dailyGoal];

  const screenOn = st.meta.setUp && st.availability !== 'unsupported';
  // Time given back, against the phone time someone started with (asked in onboarding).
  const phoneHours = profile?.phoneHours ?? null;
  // Finished days only: this morning, nearly the whole of today would count as "back".
  const back = screenOn && phoneHours !== null ? hoursBack(st.days, phoneHours, lastDays(8, st.now).slice(1)) : null;
  const lastWeekBack =
    screenOn && phoneHours !== null && review
      ? hoursBack(st.days, phoneHours, lastDays(7, review.week + 6 * 86_400_000 + 43_200_000))
      : null;
  const budget = screenOn ? dayBudget(st.rules, st.today) : null;
  const showScreen = chart === 'screen' && screenOn;
  const points = useMemo(() => (showScreen ? weekUsage(st.days, st.now) : weekReps(week)), [showScreen, st.days, st.now, week]);
  const weekTotal = points.reduce((s, p) => s + p.value, 0);
  // The day as a line: lock windows (when Screen Time is on), today's sets, and now.
  const flow = useMemo(() => {
    const w = screenOn ? windowsToday(deviceZone, st.rules, st.now) : null;
    return {
      dayStart: w?.dayStart ?? startOfDay(0),
      dayEnd: w?.dayEnd ?? startOfDay(-1),
      locks: w?.windows ?? [],
      sets: todayRows.map((r) => r.startedAt),
    };
  }, [screenOn, st.rules, st.now, todayRows]);

  // The wordmark row stays pinned while the page scrolls under it.
  const [room, setRoom] = useHeaderSpace();
  const [raised, setRaised] = useState(false);
  useAnimatedReaction(
    () => scrollY.value > 2,
    (now, was) => {
      if (now !== was) scheduleOnRN(setRaised, now);
    },
  );

  // A set just earned time: the light warms and dots fly into the clock (Living light).
  const earn = useEarnMoment(st.today.earnedMin, dayStart, focused);
  // The light dims and cools in the last half hour of the day's time.
  const low = LIVING && budget ? Math.min(1, Math.max(0, 1 - budget.left / 30)) : 0;

  if (settings.experience === null) return <Redirect href="/welcome" />;

  const now = new Date();
  const ex = settings.exercise;
  const next = screenOn ? nextLock(deviceZone, st.rules, st.now) : null;
  // The next hour of the ladder: "+1 h" while there's one left today.
  const ladder = currentLadder(st);
  const earnOpen = st.rules.earning.enabled && !ladder.full;
  const last = rows[0];
  const price = workText(boostedRate(st.rules.earning.rates[ex], ex, skills), ladder.pricePe - ladder.donePe, EXERCISES[ex].unit);
  // In a lock earned time can't open (Sleep, Work), the tile says so instead of a price that buys nothing.
  const wait = screenOn && earnOpen ? earnWait(deviceZone, st.rules, st.now) : null;
  const waitClock = wait ? formatClock(deviceZone, wait.until, st.now) : '';
  const earnSub = wait
    ? wait.today
      ? `${price} for ${formatMin(st.rules.earning.stepMin)}, after ${waitClock}`
      : `Locked until ${waitClock}`
    : `${price} for ${formatMin(st.rules.earning.stepMin)}`;
  const earnLabel =
    screenOn && wait
      ? `Earn time. ${earnSub}`
      : screenOn && earnOpen
      ? `Earn ${formatMin(st.rules.earning.stepMin)} with ${price}`
      : screenOn
        ? `Earn time with ${EXERCISES[ex].label}`
        : `Start ${EXERCISES[ex].label}`;
  const screenBadge = budget ? `${Math.round(budget.used)}/${Math.round(budget.total)}` : `${Math.round(st.today.usedMin)} min`;
  const flowSub = [
    `${todayRows.length} ${todayRows.length === 1 ? 'set' : 'sets'} today`,
    next ? `${next.name} lock ${next.running ? 'on now' : lockWhen(next.start, false).toLowerCase()}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  const flowLabel =
    `Today's timeline. ${flow.sets.length ? `Sets at ${flow.sets.map((t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })).join(', ')}.` : 'No sets yet today.'}` +
    ` Now ${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` +
    (flow.locks.length
      ? ` Lock times: ${flow.locks.map((l) => `${l.name} ${formatClock(deviceZone, l.start, st.now)} to ${formatClock(deviceZone, l.end, st.now)}`).join(', ')}.`
      : '');

  return (
    <View style={{ flex: 1, backgroundColor: LIVING ? orb.bg : c.ground }}>
      {LIVING && <LightField active={focused} low={low} warm={earn.warm} scroll={scrollY} />}
      <DotTime active={LIVING && focused} fps={30}>
        <ScrollYProvider value={scrollY}>
          <TabScrollMarker>
            <Animated.ScrollView
              style={{ flex: 1 }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              contentInsetAdjustmentBehavior="never"
              scrollIndicatorInsets={{ top: room }}
              contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: TAB_BAR_ROOM }]}
            >
              {!LIVING && <Glow />}
              <Stagger>
                <View style={{ gap: 2 }}>
                  <Body tone="muted" size={type.note} style={LIVING ? living.date : undefined}>
                    {now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}
                  </Body>
                  <Text
                    style={LIVING ? living.hello : [styles.greeting, { color: c.chalk }]}
                    maxFontSizeMultiplier={1.4}
                    accessibilityRole="header"
                  >
                    {greeting(now.getHours())}
                  </Text>
                </View>

                {away !== null && away >= 7 && (
                  <Glass>
                    <Label tone="vial">Welcome back</Label>
                    <Body size={type.detail}>{`It's been ${away} days. All ${totalSets} sets are still here. Any set counts.`}</Body>
                  </Glass>
                )}

                <TodayHero guard={guard} burst={earn.burst} />

                {review && <WeekReviewCard review={review} back={lastWeekBack} />}
                <WeekStrip standing={standing} back={back} phoneHours={phoneHours} />

                {/* Two big actions, side by side. */}
                {LIVING ? (
                  <View style={styles.pair}>
                    <LivingTile
                      main
                      mark={<StartMark />}
                      onPress={guard(() => router.push({ pathname: '/exercise/[id]', params: { id: ex } }))}
                      label={earnLabel}
                      title={screenOn ? 'Earn time' : 'Start'}
                      sub={
                        screenOn && earnOpen ? earnSub : EXERCISES[ex].label
                      }
                    />
                    {screenOn ? (
                      <LivingTile
                        mark={<LockIcon color={orb.ink} />}
                        onPress={guard(() => router.navigate('/screen-time'))}
                        label="Screen time"
                        badge={screenBadge}
                        title="Screen time"
                        sub="Limits, locks and focus"
                      />
                    ) : (
                      <LivingTile
                        mark={<GridMark on={offeredExercises(settings.backflip).length} />}
                        onPress={guard(() => router.navigate('/train'))}
                        label="All exercises"
                        badge={String(offeredExercises(settings.backflip).length)}
                        title="All exercises"
                        sub="Plank, push-ups and more"
                      />
                    )}
                  </View>
                ) : (
                  <View style={styles.pair}>
                    <ActionTile
                      accent
                      onPress={guard(() => router.push({ pathname: '/exercise/[id]', params: { id: ex } }))}
                      label={earnLabel}
                      badge={screenOn && earnOpen && !(wait && !wait.today) ? `+${formatMin(st.rules.earning.stepMin)}` : undefined}
                      icon={<ExerciseGlyph exercise={ex} size={40} />}
                      title={screenOn ? `Earn\ntime` : `Start\n${EXERCISES[ex].label.toLowerCase()}`}
                    />
                    {screenOn ? (
                      <ActionTile
                        onPress={guard(() => router.navigate('/screen-time'))}
                        label="Screen time"
                        badge={screenBadge}
                        icon={<LockIcon color={c.chalk} />}
                        title={'Screen\ntime'}
                      />
                    ) : (
                      <ActionTile
                        onPress={guard(() => router.navigate('/train'))}
                        label="All exercises"
                        badge={String(offeredExercises(settings.backflip).length)}
                        icon={<ExerciseGlyph exercise="plank" size={40} />}
                        title={'All\nexercises'}
                      />
                    )}
                  </View>
                )}

                {/* Stat cards: swipe sideways; the one in the middle is lifted. */}
                <CoverFlow bleed={space.xl} initial={1}>
                  <StatTile icon="bolt" label="Reps today" value={String(repsOf(today))} note={`yesterday ${repsOf(yesterday)}`} />
                  <StatTile
                    icon="clock"
                    label="Plank today"
                    value={formatDuration(holdOf(today))}
                    note={`yesterday ${formatDuration(holdOf(yesterday))}`}
                  />
                  {body && (
                    <StatTile
                      icon="flame"
                      label="Burned today"
                      value={String(Math.round(burned.kcal))}
                      unit="kcal"
                      note={`likely ${Math.round(burned.low)}–${Math.round(burned.high)}`}
                    />
                  )}
                  {screenOn && (
                    <StatTile
                      icon="sparkle"
                      accent
                      label="Earned today"
                      value={String(Math.round(st.today.earnedMin))}
                      unit="min"
                      note={`of ${formatMin(st.rules.earning.dailyCapMin)} a day`}
                    />
                  )}
                  <StatTile
                    icon="star"
                    label="Weekly streak"
                    value={String(streak.current)}
                    unit={streak.current === 1 ? 'week' : 'weeks'}
                    note={`best ${streak.best}`}
                  />
                  <StatTile icon="grid" label="Workout days" value={`${daysThisWeek}/${profile?.daysPerWeek ?? 3}`} note="this week" />
                  {screenOn && <StatTile icon="moon" label="Focus held" value={String(focusMinutes(st.today))} unit="min" note="today" />}
                  {daily && (
                    <StatTile
                      icon="target"
                      label="Daily target"
                      value={`${Math.min(100, Math.round((repsOf(today) / daily.reps) * 100))}%`}
                      note={`${repsOf(today)} of ${daily.reps} reps`}
                    />
                  )}
                </CoverFlow>

                {/* The week on a gradient card (Living light: dot-matrix columns on glass). */}
                {LIVING ? (
                  <LivingCard>
                    <View style={living.head}>
                      <Text style={living.title} maxFontSizeMultiplier={1.4} accessibilityRole="header">
                        Last 7 days
                      </Text>
                      {screenOn && (
                        <MiniSwitch
                          label="Chart shows"
                          value={chart}
                          onChange={setChart}
                          options={[
                            ['screen', 'Screen time'],
                            ['reps', 'Reps'],
                          ]}
                        />
                      )}
                    </View>
                    <WeekMatrix
                      points={points}
                      label={`${showScreen ? 'Time in blocked apps' : 'Reps'}, last 7 days: ${points.map((p) => `${p.label} ${showScreen ? formatMin(p.value) : p.value}`).join(', ')}`}
                    />
                    <Text style={living.bigNum} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                      {showScreen ? formatMin(weekTotal) : String(weekTotal)}
                    </Text>
                    <Text style={living.sub} maxFontSizeMultiplier={1.4}>
                      {showScreen ? 'in blocked apps, last 7 days' : 'reps, last 7 days'}
                    </Text>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel="See all stats, by week and month"
                      onPress={guard(() => router.navigate('/stats'))}
                      hitSlop={8}
                      style={({ pressed }) => [living.link, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={living.linkText} maxFontSizeMultiplier={1.4}>
                        See all stats
                      </Text>
                    </Pressable>
                  </LivingCard>
                ) : (
                  <FeatureCard>
                    <View style={styles.cardHead}>
                      <Text style={[styles.cardTitle, { color: c.onFeature }]} maxFontSizeMultiplier={1.4}>
                        Your week
                      </Text>
                      {screenOn && (
                        <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel="Chart shows">
                          {(['screen', 'reps'] as const).map((k) => (
                            <Pressable
                              key={k}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: chart === k }}
                              onPress={() => {
                                if (chart !== k) haptic.select();
                                setChart(k);
                              }}
                              style={[styles.segBtn, chart === k && { backgroundColor: c.onFeature }]}
                            >
                              <Text style={[styles.segText, { color: chart === k ? '#14202A' : c.onFeature }]} maxFontSizeMultiplier={1.3}>
                                {k === 'screen' ? 'Screen time' : 'Reps'}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </View>
                    <Reveal>
                      {(play) => <AreaChart play={play} points={points} format={(v) => (showScreen ? formatMin(v) : `${v} reps`)} />}
                    </Reveal>
                    <View>
                      <Text
                        style={[styles.cardBig, { color: c.onFeature }]}
                        maxFontSizeMultiplier={1.2}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {showScreen ? formatMin(weekTotal) : String(weekTotal)}
                      </Text>
                      <Text style={[styles.cardSub, { color: c.onFeatureMuted }]} maxFontSizeMultiplier={1.4}>
                        {showScreen ? 'in blocked apps, last 7 days' : 'reps, last 7 days'}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel="See all stats, by week and month"
                      onPress={guard(() => router.navigate('/stats'))}
                      hitSlop={8}
                      style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={[styles.moreText, { color: c.onFeature }]} maxFontSizeMultiplier={1.4}>
                        See all stats
                      </Text>
                    </Pressable>
                  </FeatureCard>
                )}

                {/* The day as a timeline: sets, lock times and now. */}
                {LIVING ? (
                  <LivingCard>
                    <View style={styles.flowHead}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={living.title} maxFontSizeMultiplier={1.4} accessibilityRole="header">
                          Today&apos;s flow
                        </Text>
                        <Text style={living.sub} maxFontSizeMultiplier={1.4}>
                          {flowSub}
                        </Text>
                      </View>
                      <RoundButton icon="expand" label="Open stats" size={44} onPress={guard(() => router.navigate('/stats'))} />
                    </View>
                    <DayLine
                      dayStart={flow.dayStart}
                      dayEnd={flow.dayEnd}
                      now={st.now}
                      sets={flow.sets}
                      locks={flow.locks.map((l) => [l.start, l.end] as [number, number])}
                      label={flowLabel}
                    />
                    <Text style={[living.sub, { marginTop: space.sm }]} maxFontSizeMultiplier={1.4} accessible={false}>
                      {flow.locks.length
                        ? 'Bright dots are your sets, amber is locked time, the pulse is now.'
                        : 'Bright dots are your sets, the pulse is now.'}
                    </Text>
                  </LivingCard>
                ) : (
                  <Card>
                    <View style={styles.flowHead}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[styles.flowTitle, { color: c.chalk }]} maxFontSizeMultiplier={1.4} accessibilityRole="header">
                          Today&apos;s flow
                        </Text>
                        <Text style={[styles.flowSub, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
                          {flowSub}
                        </Text>
                      </View>
                      <RoundButton icon="expand" label="Open stats" size={44} onPress={guard(() => router.navigate('/stats'))} />
                    </View>
                    <DayFlow
                      dayStart={flow.dayStart}
                      dayEnd={flow.dayEnd}
                      now={st.now}
                      sets={flow.sets}
                      locks={flow.locks}
                      label={flowLabel}
                    />
                    <Text style={[styles.flowSub, { color: c.muted }]} maxFontSizeMultiplier={1.4} accessible={false}>
                      {flow.locks.length
                        ? 'Dark marks are your sets, the square is now, the soft bands are lock times.'
                        : 'Dark marks are your sets, the square is now.'}
                    </Text>
                  </Card>
                )}

                {/* Sets by exercise, as rings. */}
                {LIVING ? (
                  <LivingCard>
                    <Text style={living.title} maxFontSizeMultiplier={1.4} accessibilityRole="header">
                      Sets by exercise
                    </Text>
                    <SetsRing shares={shares} />
                    <Text style={living.bigNum} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                      {weekRows.length}
                    </Text>
                    <Text style={living.sub} maxFontSizeMultiplier={1.4}>
                      sets in the last 7 days
                    </Text>
                  </LivingCard>
                ) : (
                  <FeatureCard>
                    <Text style={[styles.cardTitle, { color: c.onFeature }]} maxFontSizeMultiplier={1.4}>
                      Sets by exercise
                    </Text>
                    {shares.length > 0 ? (
                      <>
                        <View style={styles.legend}>
                          {shares.map((s, i) => (
                            <View key={s.exercise} style={styles.legendItem}>
                              <View style={[styles.legendDot, { backgroundColor: ringColors(c)[i] ?? c.onFeatureMuted }]} />
                              <Text style={[styles.legendText, { color: c.onFeature }]} maxFontSizeMultiplier={1.4}>
                                {`${EXERCISES[s.exercise].label} ${Math.round(s.part * 100)}%`}
                              </Text>
                            </View>
                          ))}
                        </View>
                        <View
                          style={{ alignItems: 'center' }}
                          accessible
                          accessibilityRole="image"
                          accessibilityLabel={`Sets this week: ${shares.map((s) => `${EXERCISES[s.exercise].label} ${s.sets}`).join(', ')}`}
                        >
                          <Reveal>{(play) => <RingChart play={play} parts={shares} />}</Reveal>
                        </View>
                      </>
                    ) : (
                      <View style={{ alignItems: 'center', gap: space.md }}>
                        <Reveal>{(play) => <RingChart play={play} parts={[]} />}</Reveal>
                        <Text style={[styles.cardSub, { color: c.onFeatureMuted }]} maxFontSizeMultiplier={1.4}>
                          No sets this week yet. Your first one fills a ring.
                        </Text>
                      </View>
                    )}
                    <View>
                      <Text
                        style={[styles.cardBig, { color: c.onFeature }]}
                        maxFontSizeMultiplier={1.2}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {weekRows.length}
                      </Text>
                      <Text style={[styles.cardSub, { color: c.onFeatureMuted }]} maxFontSizeMultiplier={1.4}>
                        sets in the last 7 days
                      </Text>
                    </View>
                  </FeatureCard>
                )}

                {/* Coming up: list cards. */}
                <View style={{ gap: space.md }}>
                  <Label>Coming up</Label>
                  {next && (
                    <IconCard
                      icon="moon"
                      tone="dark"
                      onPress={guard(() => router.navigate('/screen-time'))}
                      title={`${next.name} lock`}
                      sub={
                        next.running
                          ? `Until ${formatClock(deviceZone, next.end, st.now)}`
                          : `${formatClock(deviceZone, next.start, st.now)} – ${formatClock(deviceZone, next.end, st.now)}`
                      }
                      pill={lockWhen(next.start, next.running)}
                      pillAccent={next.running}
                    />
                  )}
                  {screenOn &&
                    st.rules.appLimits
                      .filter((l) => l.enabled && l.dailyMin !== null)
                      .map((l) => {
                        const used = Math.min(l.dailyMin!, st.today.appUsed?.[l.id] ?? 0);
                        const out = used >= l.dailyMin!;
                        return (
                          <IconCard
                            key={l.id}
                            icon="clock"
                            tone="soft"
                            onPress={guard(() => router.navigate('/screen-time'))}
                            title={l.name}
                            sub={out ? 'Limit used, locked today' : `${formatMin(l.dailyMin! - used)} left of ${formatMin(l.dailyMin!)}`}
                            pill={out ? 'Locked' : `${Math.round((used / l.dailyMin!) * 100)}%`}
                          />
                        );
                      })}
                  {last ? (
                    <IconCard
                      tone="tint"
                      disc={<ExerciseGlyph exercise={last.exercise} size={32} />}
                      onPress={guard(() => router.push({ pathname: '/summary/[id]', params: { id: last.id } }))}
                      title={`Last set: ${isTimed(last.exercise) ? formatDuration(last.holdMs) : `${last.totalReps} ${EXERCISES[last.exercise].unit}`}`}
                      sub={whenText(last.startedAt)}
                      pill="Done"
                      pillAccent
                    />
                  ) : (
                    <IconCard
                      tone="tint"
                      disc={<ExerciseGlyph exercise={ex} size={32} />}
                      onPress={guard(() => router.push({ pathname: '/exercise/[id]', params: { id: ex } }))}
                      title="Your first set"
                      sub={`${EXERCISES[ex].label}, counted by the camera`}
                      pill="Start"
                    />
                  )}
                </View>
              </Stagger>
            </Animated.ScrollView>
          </TabScrollMarker>
        </ScrollYProvider>
      </DotTime>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={styles.header}>
          <View style={styles.wordmark} accessibilityRole="header" accessibilityLabel="Trueline">
            <View style={[styles.markLine, { backgroundColor: c.vialText }, LIVING && styles.markGlow]} />
            <Text style={[styles.wordmarkText, { color: c.chalk }]} maxFontSizeMultiplier={1.2}>
              TRUELINE
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={guard(() => {
              haptic.tap();
              router.push('/settings');
            })}
            style={[styles.round, LIVING ? styles.roundGlass : { backgroundColor: c.chalk }]}
          >
            <View style={styles.dots}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={[styles.dot, { backgroundColor: LIVING ? orb.ink2 : c.ground }]} />
              ))}
            </View>
          </Pressable>
        </View>
      </FixedHeader>
      {LIVING && <EarnNote note={earn.note} top={room + space.sm} />}
    </View>
  );
}

/** A tall action tile: icon top-left, a count badge top-right, a two-line title at the bottom. */
function ActionTile({
  title,
  label,
  badge,
  icon,
  onPress,
  accent,
}: {
  title: string;
  label: string;
  badge?: string;
  icon: ReactNode;
  onPress: () => void;
  accent?: boolean;
}) {
  const c = usePalette();
  const ink = accent ? c.vialInk : c.chalk;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.action,
        accent ? { backgroundColor: c.vial } : { backgroundColor: c.glass, borderColor: c.glassLine, borderWidth: 1 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {accent && <AccentFill />}
      <View style={styles.actionTop}>
        <View style={[styles.iconBubble, { backgroundColor: accent ? 'rgba(255,255,255,0.55)' : c.glassLine }]}>
          {/* On the yellow tile the figure is drawn in dark ink, whatever the theme. */}
          {accent ? <Atmosphere palette={{ ...c, chalk: c.vialInk, line: c.vialInk, muted: c.vialInk }}>{icon}</Atmosphere> : icon}
        </View>
        {badge && (
          <View style={[styles.badge, { backgroundColor: accent ? 'rgba(29,26,5,0.10)' : c.glass }]}>
            <Text style={[styles.badgeText, { color: ink }]} maxFontSizeMultiplier={1.3}>
              {badge}
            </Text>
          </View>
        )}
      </View>
      <Text style={[styles.actionTitle, { color: ink }]} maxFontSizeMultiplier={1.3}>
        {title}
      </Text>
    </Pressable>
  );
}

/** "On now", "Tonight", "Today", "Tomorrow" or a weekday: when a lock next starts, for its pill. */
function lockWhen(start: number, running: boolean): string {
  if (running) return 'On now';
  const days = Math.round((new Date(start).setHours(0, 0, 0, 0) - startOfDay(0)) / 86_400_000);
  if (days <= 0) return new Date(start).getHours() >= 17 ? 'Tonight' : 'Today';
  if (days === 1) return 'Tomorrow';
  return new Date(start).toLocaleDateString([], { weekday: 'short' });
}

/** A stat card for the sliding row: a round icon, the number, what it is, and a small note. */
function StatTile({
  icon,
  label,
  value,
  unit,
  note,
  accent,
}: {
  icon: IconName;
  label: string;
  value: string;
  unit?: string;
  note: string;
  accent?: boolean;
}) {
  const c = usePalette();
  if (LIVING) return <LivingStat label={label} value={value} unit={unit} note={note} accent={accent} />;
  return (
    <Card raised style={styles.stat}>
      <View accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}, ${note}`} style={styles.statInner}>
        <IconDisc icon={icon} tone={accent ? 'accent' : 'tint'} size={46} />
        <View style={styles.statValueRow}>
          <Text
            style={[styles.statValue, { color: accent ? c.vialText : c.chalk }]}
            maxFontSizeMultiplier={1.2}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {value}
          </Text>
          {unit && (
            <Text style={[styles.statUnit, { color: c.muted }]} maxFontSizeMultiplier={1.3}>
              {unit}
            </Text>
          )}
        </View>
        <Text style={[styles.statLabel, { color: c.chalk }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.statNote, { color: c.muted }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
          {note}
        </Text>
      </View>
    </Card>
  );
}

/** A small padlock, drawn with views (no icon font). */
function LockIcon({ color }: { color: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View
        style={{
          width: 12,
          height: 9,
          borderWidth: 2,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: 6,
          borderTopRightRadius: 6,
        }}
      />
      <View style={{ width: 18, height: 13, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  markLine: { width: 22, height: 4, borderRadius: 2 },
  wordmarkText: { fontFamily: font.wide, fontSize: 16 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  roundGlass: { borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.5)' },
  markGlow: { shadowColor: orb.acc, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  dots: { width: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  greeting: { fontFamily: font.display, fontSize: 28, lineHeight: 34 },
  pair: { flexDirection: 'row', gap: space.md },
  action: { flex: 1, minHeight: 176, borderRadius: CARD_RADIUS, padding: space.lg, justifyContent: 'space-between', overflow: 'hidden' },
  actionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.xs },
  iconBubble: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1 },
  badgeText: { fontFamily: font.bodySemi, fontSize: type.caption },
  actionTitle: { fontFamily: font.bodySemi, fontSize: 22, lineHeight: 26 },
  stat: { paddingVertical: space.lg, paddingHorizontal: space.md, minHeight: 168 },
  statInner: { alignItems: 'center', gap: 4 },
  statValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 6, maxWidth: '100%' },
  statValue: { fontFamily: font.displayBlack, fontSize: 28, lineHeight: 34, flexShrink: 1 },
  statUnit: { fontFamily: font.bodySemi, fontSize: type.caption },
  statLabel: { fontFamily: font.bodySemi, fontSize: type.detail },
  statNote: { fontFamily: font.body, fontSize: type.small },
  flowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  flowTitle: { fontFamily: font.bodySemi, fontSize: type.callout },
  flowSub: { fontFamily: font.body, fontSize: type.caption, lineHeight: 18 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  cardTitle: { fontFamily: font.bodySemi, fontSize: 20 },
  cardBig: { fontFamily: font.display, fontSize: 40, lineHeight: 46 },
  cardSub: { fontFamily: font.body, fontSize: type.note },
  more: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  moreText: { fontFamily: font.bodySemi, fontSize: type.detail, textDecorationLine: 'underline' },
  segment: { flexDirection: 'row', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', padding: 3 },
  segBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minHeight: 34, justifyContent: 'center' },
  segText: { fontFamily: font.bodySemi, fontSize: type.caption },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: font.body, fontSize: type.caption },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 76,
    paddingHorizontal: space.lg,
    borderRadius: 24,
    borderWidth: 1,
  },
  rowIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: font.bodySemi, fontSize: type.callout },
  rowSub: { fontFamily: font.body, fontSize: type.note },
});
