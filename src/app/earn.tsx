import { goToFocus } from '@/ui/goToFocus';
import { boostedRate, useSkills } from '@/features/skills/store';
import { router } from 'expo-router';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { GlowScroll } from '@/features/today/Surfaces';
import { Pressable, StyleSheet, View } from 'react-native';
import { EXERCISES, offeredExercises } from '@/engine/exercises';
import { currentLadder, useScreenTimeTick } from '@/screentime/store';
import { maxSteps, priceAt } from '@/screentime/earn';
import { earnWaitText, formatClock, formatMin, workText } from '@/screentime/summary';
import { earnWait } from '@/screentime/decide';
import { deviceZone } from '@/screentime/time';
import { useSettings } from '@/storage/settings';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Body, Button, Display, Label, LinkText, Mono, Stat, Strong } from '@/ui/primitives';
import { color, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { payExercise } from '@/features/screentime/price';
import type { Exercise } from '@/engine/types';
import { CardsSection } from '@/features/challenges/CardsSection';

/** "a 1 min plank" at the start of a line: "A 1 min plank". */
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Earn time": opened from a blocked app's screen or the Screen Time screen. Pick an exercise and do a set (plan §6). */
export default function EarnScreen() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const guard = useTapGuard();
  const st = useScreenTimeTick();
  const skills = useSkills();
  const [settings, updateSettings] = useSettings();
  const e = st.rules.earning;
  const ladder = currentLadder(st);
  const learned = st.meta.adapt?.day === st.today.day ? st.meta.adapt : null;
  const left = Math.max(0, ladder.pricePe - ladder.donePe);
  // The step after this one, for "then 40 push-ups for the hour after".
  const after = ladder.steps + 1 < maxSteps(st.rules) ? priceAt(st.rules, learned, ladder.steps + 1, st.now) : null;
  const hour = e.stepMin === 60 ? 'hour' : formatMin(e.stepMin);
  const offered = offeredExercises(settings.backflip);
  const order = [...settings.focus.filter((x) => offered.includes(x)), ...offered.filter((x) => !settings.focus.includes(x))];
  const off = !st.meta.setUp || !e.enabled;
  // In a lock earned time can't open (Sleep, Work): say so before anyone does a set for nothing.
  const wait = off || ladder.full ? null : earnWait(deviceZone, st.rules, st.now);
  // The price the blocked screen showed, in the same exercise: one tap to pay it.
  const pay = payExercise(settings);
  const start = (x: Exercise) => {
    // Straight towards a set: the short guide (phone placement) leads into it.
    updateSettings({ exercise: x });
    router.push({ pathname: '/guide', params: { ex: x } });
  };
  const price = upper(workText(boostedRate(e.rates[pay], pay, skills), left, EXERCISES[pay].unit));

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
      header={
        <View style={styles.header}>
          <Label tone="vial">Earn time</Label>
          <BackPill label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      }
    >
      <View style={{ gap: space.sm }}>
        <Display size={type.pageHero}>
          {off
            ? 'Earning is off'
            : ladder.full
              ? 'Done for today'
              : wait
                ? wait.today
                  ? 'Earn for later'
                  : `Locked until ${formatClock(deviceZone, wait.until, st.now)}`
                : 'Move to unlock'}
        </Display>
        <Body tone="muted">
          {off
            ? 'Turn on earning in Screen time to get minutes for your sets.'
            : ladder.full
              ? `You've earned today's ${formatMin(e.dailyCapMin)}. Sets still count for your history.`
              : wait
                ? earnWaitText(deviceZone, wait, st.now)
                : `Exercise opens ${formatMin(e.stepMin)} at a time, and each ${hour} takes twice the work of the one before. Work carries over from set to set. Earned time ends at midnight.`}
        </Body>
      </View>

      {!off && !ladder.full && learned && learned.reasons.length > 0 && (
        <View style={styles.why}>
          {learned.reasons.map((r) => (
            <Body key={r} size={type.note}>
              {r}
            </Body>
          ))}
        </View>
      )}

      {!off && !ladder.full && (
        <CardsSection
          rules={st.rules}
          skills={skills}
          leftPe={left}
          pay={pay}
          offered={offered}
          day={st.today.day}
          step={ladder.steps}
          now={st.now}
          start={start}
        />
      )}

      {!off && !ladder.full && (
        <View style={styles.bill} accessible={false}>
          <View accessible accessibilityLabel={`The next ${hour} costs ${price}.`} style={{ gap: space.xs }}>
            <Label>{`Next ${hour} costs`}</Label>
            <Display size={type.headline}>{price}</Display>
          </View>
          <Button label={`Start ${EXERCISES[pay].label.toLowerCase()}`} size="lg" onPress={guard(() => start(pay))} />
        </View>
      )}

      <View style={styles.stats}>
        <Stat label="Earned left" value={formatMin(st.decision.earnedLeftMin)} />
        {ladder.full && <Stat label="Earned today" value={formatMin(st.today.earnedMin)} />}
      </View>

      <View style={{ gap: space.md }}>
        {!off && !ladder.full && <Label>Or pay with another exercise</Label>}
        {order
          .filter((x) => off || ladder.full || x !== pay)
          .map((x) => (
            <Pressable
              key={x}
              accessibilityRole="button"
              accessibilityLabel={`${EXERCISES[x].label}: ${ladder.full ? 'no more time today' : `${workText(boostedRate(e.rates[x], x, skills), left, EXERCISES[x].unit)} for the next ${hour}`}`}
              onPress={guard(() => start(x))}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
            >
              <ExerciseGlyph exercise={x} active size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Strong size={type.callout}>{EXERCISES[x].label}</Strong>
                {!ladder.full && (
                  <Mono size={type.small} tone="vial">
                    {`${upper(workText(boostedRate(e.rates[x], x, skills), left, EXERCISES[x].unit))}: +${formatMin(e.stepMin)}`}
                  </Mono>
                )}
                {after !== null && !ladder.full && (
                  <Mono size={type.small} tone="muted">
                    {`then ${workText(boostedRate(e.rates[x], x, skills), after, EXERCISES[x].unit)} for the ${hour} after`}
                  </Mono>
                )}
              </View>
              <LinkText>Start ›</LinkText>
            </Pressable>
          ))}
      </View>

      <Body tone="muted" size={type.caption}>
        Only counted reps and time in good form count. Flagged reps count half. Demo sets count for nothing.
      </Body>
      {off && <Button variant="ghost" label="Screen time settings" onPress={goToFocus} />}
    </GlowScroll>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  stats: { flexDirection: 'row', gap: space.lg },
  bill: { gap: space.lg, padding: space.lg, borderRadius: 22, borderWidth: 1, borderColor: color.glassLine, backgroundColor: color.glass },
  why: { gap: space.xs, padding: space.lg, borderRadius: 22, borderWidth: 1, borderColor: color.glassLine, backgroundColor: color.glass },
  // One ruled row per exercise, like the Train list: not a card each.
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
});
