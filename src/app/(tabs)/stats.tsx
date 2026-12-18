import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { LightField } from '@/features/living/LightField';
import { DotTime } from '@/features/living/dots';
import { LivingCard, LivingStat, living, useInnerWidth } from '@/features/living/LivingHome';
import { DotDays, DotShare, ScreenColumns } from '@/features/living/statsDots';
import { DotFigure } from '@/features/living/trainDots';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { barsFor, StatBars } from '@/features/stats/StatBars';
import { DayDetail, setsOn } from '@/features/stats/DayDetail';
import { Card, Pill } from '@/ui/kit';
import { change, dayRange, periodRange, periodStats, type DayStat, type Period, type PeriodStats } from '@/features/stats/stats';
import { FixedHeader, Glass, Glow, MenuButton, useHeaderSpace, useRaised } from '@/features/today/Surfaces';
import { formatDuration } from '@/session/copy';
import { useScreenTimeTick } from '@/screentime/store';
import { hoursBack, localKey } from '@/features/progress/weekly';
import { formatMin } from '@/screentime/summary';
import { listSessionsSince, sameRows, type SessionRow } from '@/storage/history';
import { useProfile } from '@/storage/profile';
import { useSettings } from '@/storage/settings';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, Strong } from '@/ui/primitives';
import { Stagger } from '@/ui/Stagger';
import { TAB_BAR_ROOM } from '@/ui/StepChrome';
import { font, space, themeName, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { AccentFill } from '@/ui/AccentFill';
import { TabScrollMarker } from '@/ui/TabScrollMarker';
import { haptic } from '@/ui/haptics';

const LIVING = themeName === 'living';

type Metric = 'reps' | 'plank' | 'sets' | 'kcal' | 'screen';

interface MetricDef {
  label: string;
  /** Under the big number: "reps this week". */
  unit: string;
  day: (d: DayStat) => number;
  total: (s: PeriodStats) => number;
  show: (v: number) => string;
  /** Less is better (screen time): a fall is good news. */
  lessIsBetter?: boolean;
}

const METRICS: Record<Metric, MetricDef> = {
  reps: { label: 'Reps', unit: 'reps', day: (d) => d.reps, total: (s) => s.reps, show: (v) => String(v) },
  plank: { label: 'Plank', unit: 'in good form', day: (d) => d.holdMs, total: (s) => s.holdMs, show: (v) => formatDuration(v) },
  sets: { label: 'Sets', unit: 'sets', day: (d) => d.sets, total: (s) => s.sets, show: (v) => String(v) },
  kcal: { label: 'Calories', unit: 'kcal above resting', day: (d) => d.kcal, total: (s) => s.kcal, show: (v) => `≈${v}` },
  screen: {
    label: 'Screen time',
    unit: 'in blocked apps',
    day: (d) => d.usedMin ?? 0,
    total: (s) => s.screen?.usedMin ?? 0,
    show: (v) => formatMin(v),
    lessIsBetter: true,
  },
};

/**
 * Stats: a week or a month at a glance, and the ones before it. One figure on the gradient card
 * with its bars and how it compares with the last period; then the period's tiles, each exercise,
 * and the highlights. A tab of its own, and linked from Today's "Your week".
 */
export default function StatsScreen() {
  const c = usePalette();
  const guard = useTapGuard();
  const focused = useIsFocused();
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const st = useScreenTimeTick();
  const [profile] = useProfile();
  const [settings] = useSettings();
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<Metric>('reps');
  const [picked, setPicked] = useState<string | null>(null);
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const range = useMemo(() => periodRange(period, offset, now), [period, offset, now]);
  const back =
    st.meta.setUp && st.availability !== 'unsupported' && profile?.phoneHours != null
      ? hoursBack(
          st.days,
          profile.phoneHours,
          // Finished days only: today isn't over, so it can't say what came back yet.
          range.days.map((d) => localKey(d)).filter((k) => k !== localKey(new Date(now))),
        )
      : null;
  const before = useMemo(() => periodRange(period, offset + 1, now), [period, offset, now]);
  useFocusEffect(
    useCallback(() => {
      // Only a new day moves the periods: the same day keeps `now`, so nothing recomputes.
      const t = Date.now();
      setNow((p) => (new Date(p).toDateString() === new Date(t).toDateString() ? p : t));
      setRows((p) => sameRows(p, listSessionsSince(before.from)));
    }, [before.from]),
  );

  const body = useMemo(() => (profile ? { weightKg: profile.weightKg, heightCm: profile.heightCm, sex: profile.sex } : null), [profile]);
  const screenOn = st.meta.setUp && st.availability !== 'unsupported';
  const limit = st.rules.dailyLimitMin;
  const stats = useMemo(() => periodStats(rows, range, body, st.days, now, limit), [rows, range, body, st.days, now, limit]);
  const last = useMemo(() => periodStats(rows, before, body, st.days, now, limit), [rows, before, body, st.days, now, limit]);
  // Yesterday, for the screen time section (rows reach back to the period before, so it's loaded).
  const yesterday = useMemo(() => {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    return periodStats(rows, dayRange(d), body, st.days, now, limit);
  }, [rows, body, st.days, now, limit]);

  const metrics = (Object.keys(METRICS) as Metric[]).filter((m) => (m === 'kcal' ? body !== null : m === 'screen' ? screenOn : true));
  const m = METRICS[metrics.includes(metric) ? metric : 'reps'];
  const total = m.total(stats);
  const delta = offset === 0 && period === 'week' && stats.daysSoFar < 7 ? null : change(total, m.total(last));
  const word = period === 'week' ? 'week' : 'month';
  const better = delta !== null && (m.lessIsBetter ? delta < 0 : delta > 0);
  const pick = (p: Period) => {
    setPeriod(p);
    setOffset(0);
  };
  const when = range.title.toLowerCase().startsWith('this') || range.title.toLowerCase().startsWith('last') ? range.title.toLowerCase() : range.title;
  // The day shown in full under the chart: the one tapped, else today, else the period's last day.
  const pickedIndex = stats.byDay.findIndex((d) => d.day.toDateString() === picked);
  const shownDay =
    pickedIndex >= 0 && !stats.byDay[pickedIndex].future
      ? pickedIndex
      : Math.max(
          0,
          stats.byDay.findIndex((d) => d.today),
          stats.byDay.reduce((lastDay, d, i) => (d.future ? lastDay : i), 0),
        );
  const dayStat = stats.byDay[shownDay];
  const daySets = useMemo(() => (dayStat ? setsOn(rows, dayStat.day) : []), [rows, dayStat]);
  const dayNames = useMemo(() => stats.byDay.map((d) => d.day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })), [stats.byDay]);

  return (
    <View style={{ flex: 1, backgroundColor: LIVING ? orb.bg : c.ground }}>
      {LIVING && <LightField active={focused} spot={0.74} />}
      <DotTime active={LIVING && focused}>
      <TabScrollMarker>
        <ScrollView
          style={{ flex: 1 }}
          scrollEventThrottle={32}
          onScroll={onRaise}
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ top: room }}
          contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: TAB_BAR_ROOM }]}
        >
          {!LIVING && <Glow />}
          <Stagger>
            {/* Week or month, and which one. */}
            <View style={{ gap: space.md }}>
              {LIVING ? (
                <PeriodSwitch
                  value={period}
                  onChange={(p) => {
                    if (period !== p) haptic.select();
                    pick(p);
                  }}
                />
              ) : (
              <View style={[styles.segment, { backgroundColor: c.glass, borderColor: c.glassLine }]} accessibilityRole="radiogroup">
                {(['week', 'month'] as const).map((p) => (
                  <Pressable
                    key={p}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: period === p }}
                    onPress={() => {
                      if (period !== p) haptic.select();
                      pick(p);
                    }}
                    style={[styles.segBtn, period === p && { backgroundColor: c.vial }]}
                  >
                    {period === p && <AccentFill />}
                    <Text style={[styles.segText, { color: period === p ? c.vialInk : c.chalk }]} maxFontSizeMultiplier={1.4}>
                      {p === 'week' ? 'Week' : 'Month'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              )}
              <View style={styles.nav}>
                <Step
                  label="‹"
                  hint={`Previous ${word}`}
                  onPress={() => setOffset((o) => o + 1)}
                  disabled={offset >= (period === 'week' ? 52 : 24)}
                />
                <Strong size={type.callout} style={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">
                  {range.title}
                </Strong>
                <Step label="›" hint={`Next ${word}`} onPress={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} />
              </View>
            </View>

            {/* What to chart. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
              {metrics.map((k) => (
                <Chip key={k} label={METRICS[k].label} selected={m === METRICS[k]} onPress={() => setMetric(k)} />
              ))}
            </ScrollView>

            <HeroCard>
              <View style={styles.hero} accessible accessibilityLabel={`${m.show(total)} ${m.unit}, ${when}`}>
                <Text style={[styles.heroNum, { color: c.chalk }, LIVING && styles.heroThin]} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>
                  {m.show(total)}
                </Text>
                <View style={styles.heroSide}>
                  <Text style={[styles.heroUnit, { color: c.chalk }]} maxFontSizeMultiplier={1.4}>
                    {m.unit}
                  </Text>
                  <Text style={[styles.heroWhen, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
                    {when}
                  </Text>
                </View>
              </View>
              {delta !== null && delta !== 0 && (
                <View style={{ alignItems: 'flex-start' }}>
                  <Pill label={`${Math.abs(delta)}% ${delta > 0 ? 'more' : 'less'} than the ${word} before`} accent={better} />
                </View>
              )}
              {LIVING ? (
                <Days
                  days={barsFor(stats.byDay, m.day)}
                  playKey={`${period}${offset}${metric}`}
                  format={m.show}
                  selected={shownDay}
                  names={dayNames}
                  firstWeekday={stats.byDay.length ? (stats.byDay[0].day.getDay() + 6) % 7 : 0}
                  onSelect={(i) => setPicked(stats.byDay[i].day.toDateString())}
                />
              ) : (
                <StatBars
                  bars={barsFor(stats.byDay, m.day)}
                  playKey={`${period}${offset}${metric}`}
                  format={m.show}
                  selected={shownDay}
                  names={dayNames}
                  onSelect={(i) => setPicked(stats.byDay[i].day.toDateString())}
                />
              )}
              <Text style={[styles.tapHint, { color: c.muted }]} maxFontSizeMultiplier={1.4} accessible={false}>
                Tap a day to see it in full.
              </Text>
              {m === METRICS.screen && stats.screen && (
                <Text style={[styles.cardSub, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
                  {`${formatMin(stats.screen.avgUsedMin)} a day on average, ${formatMin(stats.screen.earnedMin)} earned with exercise`}
                </Text>
              )}
            </HeroCard>

            {dayStat && <DayDetail stat={dayStat} sets={daySets} guard={guard} showKcal={body !== null} now={now} />}

            {stats.sets === 0 ? (
              <Glass style={{ gap: space.sm }}>
                <Strong>{offset === 0 ? `No sets this ${word} yet` : `No sets that ${word}`}</Strong>
                <Body tone="muted" size={type.note}>
                  {offset === 0 ? 'Your first set fills in the bars, tiles and exercises here.' : 'Step back or forward to another one.'}
                </Body>
                {offset === 0 && (
                  <Button
                    label={`Start ${EXERCISES[settings.exercise].label.toLowerCase()}`}
                    variant="ghost"
                    onPress={guard(() => router.push({ pathname: '/exercise/[id]', params: { id: settings.exercise } }))}
                  />
                )}
              </Glass>
            ) : (
              <>
                <View style={styles.tiles}>
                  <Tile label="Active days" value={`${stats.activeDays}/${stats.daysSoFar}`} note="with a set" />
                  {back && back.days > 0 ? (
                    // The promise from setup, measured: phone time someone started with, less time in blocked apps.
                    <Tile
                      label="Hours back"
                      value={back.backMin >= 120 ? `${Math.round(back.backMin / 60)} h` : formatMin(Math.round(back.backMin))}
                      note={`estimate, vs ${profile?.phoneHours} h a day before`}
                    />
                  ) : (
                    <Tile label="Best run" value={String(stats.bestRun)} note={stats.bestRun === 1 ? 'day in a row' : 'days in a row'} />
                  )}
                  <Tile
                    label="Sets"
                    value={String(stats.sets)}
                    note={`${Math.round((stats.sets / Math.max(1, stats.activeDays)) * 10) / 10} a day you trained`}
                  />
                  {body ? (
                    <Tile label="Calories" value={`≈${stats.kcal}`} note="kcal above resting" />
                  ) : (
                    <Tile label="Plank" value={formatDuration(stats.holdMs)} note="in good form" />
                  )}
                </View>

                <View style={{ gap: space.md }}>
                  <Label>By exercise</Label>
                  <Glass style={{ gap: space.lg }}>
                    {stats.byExercise.map((e) => {
                      const timed = isTimed(e.exercise);
                      const share = e.sets / Math.max(1, stats.sets);
                      return (
                        <View
                          key={e.exercise}
                          style={styles.exRow}
                          accessible
                          accessibilityLabel={`${EXERCISES[e.exercise].label}: ${timed ? formatDuration(e.amount) : `${e.amount} reps`}, ${e.sets} ${e.sets === 1 ? 'set' : 'sets'}, best ${timed ? formatDuration(e.best) : e.best}`}
                        >
                          {LIVING ? (
                            <View style={styles.figBox}>
                              <DotFigure exercise={e.exercise} main={false} width={46} height={38} />
                            </View>
                          ) : (
                            <ExerciseGlyph exercise={e.exercise} size={34} />
                          )}
                          <View style={{ flex: 1, gap: 4 }}>
                            <View style={styles.exHead}>
                              <Strong size={type.detail}>{EXERCISES[e.exercise].label}</Strong>
                              <Strong size={type.detail}>{timed ? formatDuration(e.amount) : `${e.amount} reps`}</Strong>
                            </View>
                            {LIVING ? (
                              <ShareRow share={share} />
                            ) : (
                              <View style={[styles.track, { backgroundColor: c.line }]}>
                                <View style={[styles.fill, { backgroundColor: c.vial, width: `${Math.max(4, share * 100)}%` }]} />
                              </View>
                            )}
                            <Body tone="muted" size={type.caption}>
                              {`${e.sets} ${e.sets === 1 ? 'set' : 'sets'}, best ${timed ? formatDuration(e.best) : `${e.best} in one set`}`}
                            </Body>
                          </View>
                        </View>
                      );
                    })}
                  </Glass>
                </View>

                {stats.bestDay && (
                  <View style={{ gap: space.md }}>
                    <Label>Highlights</Label>
                    <Glass style={{ gap: space.sm }}>
                      <Body size={type.note}>
                        {`Best day: ${stats.bestDay.day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}, with ${
                          stats.bestDay.reps > 0 ? `${stats.bestDay.reps} reps` : `${formatDuration(stats.bestDay.holdMs)} of plank`
                        } in ${stats.bestDay.sets} ${stats.bestDay.sets === 1 ? 'set' : 'sets'}.`}
                      </Body>
                    </Glass>
                  </View>
                )}
              </>
            )}

            {screenOn && stats.screen && (
              <ScreenSection stats={stats} last={last} yesterday={offset === 0 ? yesterday : null} word={word} limit={limit} />
            )}
          </Stagger>
        </ScrollView>
      </TabScrollMarker>
      </DotTime>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={styles.header}>
          <Display size={type.pageHero} accessibilityRole="header" style={LIVING ? living.hello : undefined}>
            Stats
          </Display>
          <MenuButton onPress={guard(() => router.push('/settings'))} />
        </View>
      </FixedHeader>
    </View>
  );
}

/**
 * Screen time for the period, kept short: yesterday at a glance (this period only), four tiles
 * (used, earned, a day, days on plan) and the lightest and heaviest day.
 */
function ScreenSection({
  stats,
  last,
  yesterday,
  word,
  limit = null,
}: {
  stats: PeriodStats;
  last: PeriodStats;
  yesterday: PeriodStats | null;
  word: string;
  /** The daily limit in minutes, for the Living chart. */
  limit?: number | null;
}) {
  const sc = stats.screen!;
  // A day on average, against the period before: fair even while this one isn't over yet.
  const avgChange = last.screen ? change(sc.avgUsedMin, last.screen.avgUsedMin) : null;
  const avgNote =
    avgChange === null || avgChange === 0 ? 'on average' : `${Math.abs(avgChange)}% ${avgChange < 0 ? 'less' : 'more'} than last ${word}`;
  const y = yesterday?.screen ? yesterday : null;
  const dayName = (d: Date) => d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const exercised = (p: PeriodStats) => {
    if (p.sets === 0) return 'No sets';
    const parts = [p.reps > 0 && `${p.reps} reps`, p.holdMs > 0 && `${formatDuration(p.holdMs)} of plank`].filter(Boolean);
    return `${parts.join(' and ')} in ${p.sets} ${p.sets === 1 ? 'set' : 'sets'}`;
  };

  return (
    <View style={{ gap: space.md }}>
      <Label>Screen time</Label>

      {y && (
        <Glass style={{ gap: space.sm }}>
          <Strong>Yesterday</Strong>
          <Line k="In blocked apps" v={formatMin(y.screen!.usedMin)} />
          <Line k="Earned with exercise" v={formatMin(y.screen!.earnedMin)} />
          <Line k="Exercise" v={exercised(y)} />
        </Glass>
      )}

      <View style={styles.tiles}>
        <Tile label="Used" value={formatMin(sc.usedMin)} note="in blocked apps" />
        <Tile label="Earned" value={formatMin(sc.earnedMin)} note="with exercise" />
        <Tile label="A day" value={formatMin(sc.avgUsedMin)} note={avgNote} />
        {sc.onPlanDays !== null && sc.finishedDays > 0 ? (
          <Tile label="On plan" value={`${sc.onPlanDays}/${sc.finishedDays}`} note="days within your time" />
        ) : (
          <Tile label="Days" value={String(sc.days)} note="with screen time" />
        )}
      </View>

      {LIVING && limit !== null && (
        <Glass style={{ gap: space.sm }}>
          <Strong>{`By day, this ${word}`}</Strong>
          <ScreenChart days={stats.byDay.map((d) => ({ used: d.usedMin, earned: d.earnedMin, future: d.future }))} limit={limit} />
          <Body tone="muted" size={type.caption}>
            {`Grey is time within your ${formatMin(limit)} limit, teal is time you earned, amber is past both. The amber dots are the limit.`}
          </Body>
        </Glass>
      )}

      {sc.lightest && sc.heaviest && (
        <Glass style={{ gap: space.sm }}>
          <Line k="Lightest day" v={`${dayName(sc.lightest.day)}, ${formatMin(sc.lightest.usedMin)}`} />
          <Line k="Heaviest day" v={`${dayName(sc.heaviest.day)}, ${formatMin(sc.heaviest.usedMin)}`} />
        </Glass>
      )}
    </View>
  );
}

/** A label on the left and its value on the right. */
function Line({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.line} accessible accessibilityLabel={`${k}: ${v}`}>
      <Body tone="muted" size={type.detail} style={{ flexShrink: 0 }}>
        {k}
      </Body>
      <Strong size={type.detail} style={{ flexShrink: 1, textAlign: 'right' }}>
        {v}
      </Strong>
    </View>
  );
}

function Step({ label, hint, onPress, disabled }: { label: string; hint: string; onPress: () => void; disabled: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.step,
        { backgroundColor: c.glass, borderColor: c.glassLine, opacity: disabled ? 0.35 : 1 },
        pressed && { transform: [{ scale: 0.94 }] },
      ]}
    >
      <Text style={[styles.stepText, { color: c.chalk }]} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </Pressable>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  if (LIVING)
    return (
      <View style={styles.tile}>
        <LivingStat label={label} value={value} note={note} accent={label === 'Hours back'} />
      </View>
    );
  return (
    <Glass style={styles.tile}>
      <Label>{label}</Label>
      <Display size={type.stat} fit>
        {value}
      </Display>
      <Body tone="muted" size={type.caption} numberOfLines={2}>
        {note}
      </Body>
    </Glass>
  );
}

/** The hero card: dark glass in Living light, the raised card otherwise. */
function HeroCard({ children }: { children: React.ReactNode }) {
  if (LIVING) return <LivingCard style={{ gap: space.lg }}>{children}</LivingCard>;
  return (
    <Card raised style={{ gap: space.lg }}>
      {children}
    </Card>
  );
}

/** Week or month as a glass track with a pale thumb that slides to the picked one. */
function PeriodSwitch({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const half = Math.max(0, (w - 8) / 2);
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: reduce ? (value === 'week' ? 0 : half) : withTiming(value === 'week' ? 0 : half, { duration: 260 }) }],
  }));
  return (
    <View style={styles.lTrack} accessibilityRole="radiogroup" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && <Animated.View style={[styles.lThumb, { width: half }, thumb]} />}
      {(['week', 'month'] as const).map((p) => (
        <Pressable key={p} accessibilityRole="radio" accessibilityState={{ checked: value === p }} onPress={() => onChange(p)} style={styles.segBtn}>
          <Text style={[styles.lSegText, { color: value === p ? orb.bg : orb.ink }]} maxFontSizeMultiplier={1.4}>
            {p === 'week' ? 'Week' : 'Month'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The period's days in dots, as wide as the card. */
function Days(props: Omit<Parameters<typeof DotDays>[0], 'width'>) {
  const [w, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout}>
      <DotDays width={w} {...props} />
    </View>
  );
}

/** An exercise's share of the sets as a row of dots. */
function ShareRow({ share }: { share: number }) {
  const [w, setW] = useState(0);
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: 10 }} accessible={false}>
      {w > 0 && <DotShare width={w} share={share} />}
    </View>
  );
}

/** Screen time by day in dot columns, as wide as the card. */
function ScreenChart({ days, limit }: { days: Parameters<typeof ScreenColumns>[0]['days']; limit: number }) {
  const [w, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout} accessible={false} style={{ marginTop: space.sm }}>
      <ScreenColumns width={w} days={days} limit={limit} />
    </View>
  );
}

const styles = StyleSheet.create({
  lTrack: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, padding: 4, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.5)' },
  lThumb: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: 999, backgroundColor: '#E6F0F2' },
  lSegText: { fontFamily: geist.medium, fontSize: type.detail },
  heroThin: { fontFamily: geist.extraLight, letterSpacing: -2.5 },
  figBox: { width: 46, height: 38, alignItems: 'center', justifyContent: 'center' },
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  segment: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, padding: 4 },
  segBtn: { flex: 1, borderRadius: 999, overflow: 'hidden', minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  segText: { fontFamily: font.bodySemi, fontSize: type.detail },
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  step: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: font.bodySemi, fontSize: 24, lineHeight: 28, marginTop: -2 },
  // The chips scroll edge to edge, past the page's side margins, starting in line with the page.
  chipRow: { marginHorizontal: -space.xl },
  chips: { gap: space.sm, paddingHorizontal: space.xl },
  hero: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  heroNum: { fontFamily: font.displayBlack, fontSize: 64, lineHeight: 70, letterSpacing: -1, flexShrink: 1 },
  heroSide: { alignItems: 'flex-end', paddingBottom: 8, gap: 2 },
  heroUnit: { fontFamily: font.bodySemi, fontSize: type.emphasis, textAlign: 'right' },
  heroWhen: { fontFamily: font.body, fontSize: type.note, textAlign: 'right' },
  tapHint: { fontFamily: font.body, fontSize: type.caption, marginTop: -space.sm },
  cardSub: { fontFamily: font.body, fontSize: type.note },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  tile: { width: '47%', flexGrow: 1, gap: 4 },
  exRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  exHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
