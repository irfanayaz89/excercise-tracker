import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { barsFor, StatBars } from '@/features/stats/StatBars';
import { change, periodRange, periodStats, type DayStat, type Period, type PeriodStats } from '@/features/stats/stats';
import { FeatureCard, FixedHeader, Glass, Glow, MenuButton, useHeaderSpace, useRaised } from '@/features/today/Surfaces';
import { formatDuration } from '@/session/copy';
import { useScreenTimeTick } from '@/screentime/store';
import { formatMin } from '@/screentime/summary';
import { listSessionsSince, sameRows, type SessionRow } from '@/storage/history';
import { useProfile } from '@/storage/profile';
import { useSettings } from '@/storage/settings';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, Strong } from '@/ui/primitives';
import { Stagger } from '@/ui/Stagger';
import { TAB_BAR_ROOM } from '@/ui/StepChrome';
import { font, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { AccentFill } from '@/ui/AccentFill';
import { TabScrollMarker } from '@/ui/TabScrollMarker';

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
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const st = useScreenTimeTick();
  const [profile] = useProfile();
  const [settings] = useSettings();
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<Metric>('reps');
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const range = useMemo(() => periodRange(period, offset, now), [period, offset, now]);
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
  const stats = useMemo(() => periodStats(rows, range, body, st.days, now), [rows, range, body, st.days, now]);
  const last = useMemo(() => periodStats(rows, before, body, st.days, now), [rows, before, body, st.days, now]);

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

  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <TabScrollMarker>
        <ScrollView
          style={{ flex: 1 }}
          scrollEventThrottle={32}
          onScroll={onRaise}
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ top: room }}
          contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: TAB_BAR_ROOM }]}
        >
          <Glow />
          <Stagger>
            {/* Week or month, and which one. */}
            <View style={{ gap: space.md }}>
              <View style={[styles.segment, { backgroundColor: c.glass, borderColor: c.glassLine }]} accessibilityRole="radiogroup">
                {(['week', 'month'] as const).map((p) => (
                  <Pressable
                    key={p}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: period === p }}
                    onPress={() => pick(p)}
                    style={[styles.segBtn, period === p && { backgroundColor: c.vial }]}
                  >
                    {period === p && <AccentFill />}
                    <Text style={[styles.segText, { color: period === p ? c.vialInk : c.chalk }]} maxFontSizeMultiplier={1.4}>
                      {p === 'week' ? 'Week' : 'Month'}
                    </Text>
                  </Pressable>
                ))}
              </View>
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

            <FeatureCard>
              <View style={{ gap: 2 }}>
                <Text style={[styles.cardBig, { color: c.onFeature }]} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                  {m.show(total)}
                </Text>
                <Text style={[styles.cardSub, { color: c.onFeatureMuted }]} maxFontSizeMultiplier={1.4}>
                  {`${m.unit}, ${range.title.toLowerCase().startsWith('this') || range.title.toLowerCase().startsWith('last') ? range.title.toLowerCase() : range.title}`}
                </Text>
              </View>
              {delta !== null && delta !== 0 && (
                <View style={[styles.delta, { backgroundColor: better ? c.vial : 'rgba(255,255,255,0.18)' }]}>
                  {better && <AccentFill />}
                  <Text style={[styles.deltaText, { color: better ? c.vialInk : c.onFeature }]} maxFontSizeMultiplier={1.3}>
                    {`${Math.abs(delta)}% ${delta > 0 ? 'more' : 'less'} than the ${word} before`}
                  </Text>
                </View>
              )}
              <StatBars bars={barsFor(stats.byDay, m.day)} playKey={`${period}${offset}${metric}`} format={m.show} />
              {m === METRICS.screen && stats.screen && (
                <Text style={[styles.cardSub, { color: c.onFeatureMuted }]} maxFontSizeMultiplier={1.4}>
                  {`${formatMin(stats.screen.avgUsedMin)} a day on average, ${formatMin(stats.screen.earnedMin)} earned with exercise`}
                </Text>
              )}
            </FeatureCard>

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
                  <Tile label="Best run" value={String(stats.bestRun)} note={stats.bestRun === 1 ? 'day in a row' : 'days in a row'} />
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
                          <ExerciseGlyph exercise={e.exercise} size={34} />
                          <View style={{ flex: 1, gap: 4 }}>
                            <View style={styles.exHead}>
                              <Strong size={type.detail}>{EXERCISES[e.exercise].label}</Strong>
                              <Strong size={type.detail}>{timed ? formatDuration(e.amount) : `${e.amount} reps`}</Strong>
                            </View>
                            <View style={[styles.track, { backgroundColor: c.line }]}>
                              <View style={[styles.fill, { backgroundColor: c.vial, width: `${Math.max(4, share * 100)}%` }]} />
                            </View>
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
                      {stats.screen && screenOn && (
                        <Body size={type.note} tone="muted">
                          {`Screen time: ${formatMin(stats.screen.usedMin)} in blocked apps over ${stats.screen.days} ${stats.screen.days === 1 ? 'day' : 'days'}, ${formatMin(stats.screen.earnedMin)} of it earned with exercise.`}
                        </Body>
                      )}
                    </Glass>
                  </View>
                )}
              </>
            )}
          </Stagger>
        </ScrollView>
      </TabScrollMarker>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={styles.header}>
          <Display size={type.pageHero} accessibilityRole="header">
            Stats
          </Display>
          <MenuButton onPress={guard(() => router.push('/settings'))} />
        </View>
      </FixedHeader>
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
      onPress={onPress}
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

const styles = StyleSheet.create({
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
  cardBig: { fontFamily: font.display, fontSize: 44, lineHeight: 50 },
  cardSub: { fontFamily: font.body, fontSize: type.note },
  delta: { alignSelf: 'flex-start', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6 },
  deltaText: { fontFamily: font.bodySemi, fontSize: type.caption },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47%', flexGrow: 1, gap: 4 },
  exRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  exHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
