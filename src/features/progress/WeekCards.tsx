import Storage from 'expo-sqlite/kv-store';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDuration } from '@/session/copy';
import { formatMin } from '@/screentime/summary';
import { Glass } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body, Button, Label, Mono, Strong } from '@/ui/primitives';
import { space, themeName, type } from '@/ui/theme';
import { DotWeek } from '@/features/living/dots';
import { LivingCard, useInnerWidth } from '@/features/living/LivingHome';
import { standingText, type WeekReview, type WeekStanding, type WeekTotals } from './weekly';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Hours and minutes back, rounded to what's worth saying. */
const backText = (min: number) => (min >= 120 ? `${Math.round(min / 60)} h` : formatMin(Math.round(min)));

/**
 * The week near the top of Today: which week of the streak this is, a dot per day trained, what it
 * takes to keep going, and (with Screen Time on) the hours given back against the phone time someone
 * started with.
 */
export function WeekStrip({
  standing: w,
  back,
  phoneHours,
}: {
  standing: WeekStanding;
  back: { days: number; backMin: number } | null;
  phoneHours: number | null;
}) {
  const c = usePalette();
  const label = w.week > 1 ? `Week ${w.week} of your streak` : 'This week';
  const text = standingText(w);
  const backLine =
    back && back.days > 0 && phoneHours !== null && back.backMin >= 30
      ? `About ${backText(back.backMin)} back ${back.days >= 7 ? 'in the last 7 days' : `over ${back.days} ${back.days === 1 ? 'day' : 'days'}`}: an estimate, against the ${phoneHours} h a day you said you used.`
      : null;
  const trainedLabel = `Trained on ${w.dayFlags.map((on, i) => (on ? DAY_NAMES[i] : null)).filter(Boolean).join(', ') || 'no days yet'} this week`;
  const Box = themeName === 'living' ? LivingCard : Glass;
  return (
    <Box style={{ gap: space.sm }}>
      <View style={styles.head}>
        <Label tone={w.atRisk ? 'cue' : 'vial'}>{label}</Label>
        <Mono tone="muted">{`${w.days} of ${w.target} days`}</Mono>
      </View>
      {themeName === 'living' ? (
        <DottedDays flags={w.dayFlags} label={trainedLabel} />
      ) : (
        <View style={styles.dots} accessible accessibilityLabel={trainedLabel}>
          {w.dayFlags.map((on, i) => (
            <View key={i} style={styles.day}>
              <View style={[styles.dot, { backgroundColor: on ? c.vial : 'transparent', borderColor: on ? c.vial : c.line }]} />
              <Label>{DAY_LETTERS[i]}</Label>
            </View>
          ))}
        </View>
      )}
      <Body size={type.note} tone={w.atRisk ? 'chalk' : 'muted'}>
        {text}
      </Body>
      {backLine && (
        <Body size={type.note} tone="muted">
          {backLine}
        </Body>
      )}
    </Box>
  );
}

const SEEN_KEY = 'weekReview.seen.v1';

function seenWeek(): number | null {
  try {
    const v = Number(Storage.getItemSync(SEEN_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** What a week came to, in a line: "4 days · 132 reps · 3:20 planked". */
function weekLine(t: WeekTotals): string {
  return [
    `${t.days} ${t.days === 1 ? 'day' : 'days'}`,
    t.reps > 0 ? `${t.reps} reps` : null,
    t.holdMs >= 1000 ? `${formatDuration(t.holdMs)} planked` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** How last week compares with the one before, in a line. */
function compareLine(last: WeekTotals, before: WeekTotals): string | null {
  if (before.sets === 0) return 'Your first full week of sets.';
  if (last.reps > 0 && before.reps > 0 && last.reps !== before.reps)
    return `${last.reps > before.reps ? 'Up' : 'Down'} from ${before.reps} reps the week before.`;
  if (last.days !== before.days) return `${last.days > before.days ? 'More' : 'Fewer'} days than the week before (${before.days}).`;
  return 'About the same as the week before.';
}

/**
 * Monday's look back at last week: what it came to, against the week before, its best day, the
 * time given back, and one thing to change. Shown on Monday and Tuesday until dismissed.
 */
export function WeekReviewCard({ review: r, back }: { review: WeekReview; back: { days: number; backMin: number } | null }) {
  const [hidden, setHidden] = useState(() => seenWeek() === r.week);
  if (hidden) return null;
  const compare = compareLine(r.last, r.before);
  return (
    <Glass style={{ gap: space.sm }}>
      <Label tone="vial">Last week</Label>
      <Strong size={type.emphasis}>{weekLine(r.last)}</Strong>
      {compare && (
        <Body size={type.note} tone="muted">
          {compare}
        </Body>
      )}
      {r.last.bestDay !== null && (
        <Body size={type.note} tone="muted">
          {`Best day: ${DAY_NAMES[r.last.bestDay]}.${back && back.backMin >= 30 ? ` About ${backText(back.backMin)} back from your phone.` : ''}`}
        </Body>
      )}
      <Body size={type.note}>{r.tweak}</Body>
      <Button
        label="Got it"
        variant="quiet"
        size="sm"
        style={{ alignSelf: 'flex-start', marginTop: space.xs }}
        onPress={() => {
          try {
            Storage.setItemSync(SEEN_KEY, String(r.week));
          } catch {
            // Non-fatal: it shows again next launch, until Wednesday.
          }
          setHidden(true);
        }}
      />
    </Glass>
  );
}

/** Living light: the week as dotted rings, today's pulsing, the day letters under them. */
function DottedDays({ flags, label }: { flags: boolean[]; label: string }) {
  const [width, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout} accessible accessibilityLabel={label}>
      <DotWeek width={width} flags={flags} today={(new Date().getDay() + 6) % 7} />
      <View style={{ flexDirection: 'row' }}>
        {DAY_LETTERS.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <Label>{d}</Label>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  dots: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.xs },
  day: { alignItems: 'center', gap: 4, minWidth: 28 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5 },
});
