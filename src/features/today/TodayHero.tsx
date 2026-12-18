import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useScreenTimeTick } from '@/screentime/store';
import { dayBudget, formatClock, formatMin, formatShort, nextLock, type DayBudget } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { ActionButton, Card, IconDisc, useMark, withAlpha } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { Body, Strong } from '@/ui/primitives';
import { font, space, themeName, type } from '@/ui/theme';
import type { SharedValue } from 'react-native-reanimated';
import { ClockHero } from '@/features/living/LivingHome';
import { dayDial } from './dayDial';

type Guard = (fn: () => void) => () => void;

const TICKS = 45;

/**
 * The top of Today: time left as one huge number with what it means beside it, and the day's
 * minutes as a barcode strip (used, free, earned). In Living light, a 24-hour dial of the day
 * with lock times on it and the minutes left in the middle (`burst` is its earn moment). Not set up: an invitation. Access lost: a
 * warning, since nothing is blocked until it's fixed. Null where the phone can't block apps.
 */
export function TodayHero({ guard, burst }: { guard: Guard; burst?: SharedValue<number> }) {
  const st = useScreenTimeTick();
  const c = usePalette();
  if (st.availability === 'unsupported' && !st.meta.setUp) return null;

  if (!st.meta.setUp) {
    return (
      <Card raised style={{ gap: space.lg }}>
        <View style={styles.inviteHead}>
          <IconDisc icon="lock" tone="dark" />
          <Text style={[styles.inviteTitle, { color: c.chalk }]} maxFontSizeMultiplier={1.3} accessibilityRole="header">
            Earn your scroll
          </Text>
        </View>
        <Body tone="muted">Lock the apps that eat your day; push-ups, squats, crunches and planks open them again.</Body>
        <ActionButton label="Set up screen time" icon="lock" onPress={guard(() => router.push('/screen-time/setup'))} />
      </Card>
    );
  }

  const d = st.decision;
  const now = st.now;
  // A build that can't block (no Screen Time in it) is as good as access being off.
  const lost = st.meta.permissionLost || st.availability === 'needs-permission' || st.availability === 'unsupported';
  if (lost) {
    return (
      <Card
        onPress={guard(() => router.push('/screen-time/setup'))}
        accessibilityLabel="Screen time is off. Screen Time access was switched off, so nothing is blocked. Tap to turn it back on."
        style={{ borderWidth: 1.5, borderColor: c.fault, backgroundColor: c.faultSoft }}
      >
        <Strong tone="fault">Screen time is off</Strong>
        <Body size={type.note}>Screen Time access was switched off, so nothing is blocked. Tap to turn it back on.</Body>
      </Card>
    );
  }

  const budget = dayBudget(st.rules, st.today);
  const next = nextLock(deviceZone, st.rules, now);
  // Why the apps are shut right now, as a pill above the number (not in place of it).
  const locked =
    d.blocked && d.reason === 'focus' && d.focus
      ? `Focus · until ${formatClock(deviceZone, d.focus.until, now)}`
      : d.blocked && d.reason === 'lock' && d.lock
        ? `Locked · ${d.lock.name} until ${formatClock(deviceZone, d.lock.until, now)}`
        : d.blocked
          ? "Locked · today's time is used up"
          : null;
  const nextLine = next && !next.running ? `${next.name} lock at ${formatClock(deviceZone, next.start, now)}` : null;
  const big = budget ? formatShort(budget.left) : formatShort(st.today.usedMin);
  const side = budget ? 'left today' : 'used today';
  const under = [d.usingEarned ? 'On earned time now' : null, locked ? null : nextLine, budget ? null : 'No daily limit']
    .filter(Boolean)
    .join('. ');
  const label =
    `Screen time: ${locked ? `${locked}. ` : ''}${budget ? formatMin(budget.left) : formatMin(st.today.usedMin)} ${side}.` +
    (under ? ` ${under}.` : '') +
    (budget
      ? ` ${formatMin(budget.used)} used, ${formatMin(budget.total - budget.used)} free${budget.earned > 0 ? `, ${formatMin(budget.earned)} earned today` : ''}.`
      : '');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens Focus"
      onPress={guard(() => router.navigate('/screen-time'))}
      style={({ pressed }) => [styles.hero, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.topRow}>
        <Text style={[styles.kicker, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
          Screen time
        </Text>
        {locked && (
          <View style={[styles.lockPill, { backgroundColor: withAlpha(c.vialText, 0.12), borderColor: c.vialText }]}>
            <View style={[styles.lockDot, { backgroundColor: c.vialText }]} />
            <Text style={[styles.lockText, { color: c.vialText }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              {locked}
            </Text>
          </View>
        )}
      </View>
      {themeName === 'living' && burst && budget && budget.total > 0 ? (
        <ClockHero budget={budget} dial={dayDial(deviceZone, st.rules, d, budget, now)} burst={burst} />
      ) : (
        <>
          <View style={styles.numberRow}>
            <Text style={[styles.big, { color: c.chalk }]} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>
              {big}
            </Text>
            <View style={styles.side}>
              <Text style={[styles.sideMain, { color: c.chalk }]} maxFontSizeMultiplier={1.3}>
                {side}
              </Text>
              {under ? (
                <Text style={[styles.sideSub, { color: c.muted }]} maxFontSizeMultiplier={1.3}>
                  {under}
                </Text>
              ) : null}
            </View>
          </View>
          {budget && budget.total > 0 && <MinuteStrip budget={budget} />}
        </>
      )}
    </Pressable>
  );
}

/**
 * Today's minutes as a barcode: a tick per couple of minutes, used ones in the accent, free ones
 * plain, earned ones still to use in a soft accent at the end.
 */
function MinuteStrip({ budget }: { budget: DayBudget }) {
  const c = usePalette();
  const m = useMark();
  const used = Math.min(TICKS, Math.round((budget.used / budget.total) * TICKS));
  const earnedLeft = Math.min(TICKS - used, Math.round(((budget.earned - budget.earnedUsed) / budget.total) * TICKS));
  const freeEnd = TICKS - earnedLeft;
  const free = Math.max(0, budget.total - budget.used - (budget.earned - budget.earnedUsed));
  return (
    <View style={{ gap: space.sm }} accessible={false}>
      <View style={styles.strip}>
        {Array.from({ length: TICKS }, (_, i) => (
          <View
            key={i}
            style={[
              styles.tick,
              i < used
                ? { backgroundColor: m.mark, opacity: 1 - (i / TICKS) * 0.4 }
                : i >= freeEnd
                  ? { backgroundColor: m.soft }
                  : { backgroundColor: m.track },
            ]}
          />
        ))}
      </View>
      <View style={styles.legend}>
        <Text style={[styles.legendText, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
          {`${formatMin(budget.used)} used`}
        </Text>
        <Text style={[styles.legendText, { color: c.muted }]} maxFontSizeMultiplier={1.4}>
          {budget.earned - budget.earnedUsed > 0
            ? `${formatMin(free)} free, ${formatMin(budget.earned - budget.earnedUsed)} earned`
            : `${formatMin(free)} free`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: space.md, paddingTop: space.sm },
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  inviteTitle: { fontFamily: font.display, fontSize: type.displayS, flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 30 },
  kicker: { fontFamily: font.bodySemi, fontSize: type.caption },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 1,
  },
  lockDot: { width: 6, height: 6, borderRadius: 3 },
  lockText: { fontFamily: font.bodySemi, fontSize: type.small, flexShrink: 1 },
  numberRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  big: { fontFamily: font.displayBlack, fontSize: 88, lineHeight: 92, letterSpacing: -2, flexShrink: 1 },
  side: { alignItems: 'flex-end', paddingBottom: 10, maxWidth: 150, gap: 2 },
  sideMain: { fontFamily: font.bodySemi, fontSize: type.emphasis, textAlign: 'right' },
  sideSub: { fontFamily: font.body, fontSize: type.caption, textAlign: 'right', lineHeight: 17 },
  strip: { flexDirection: 'row', height: 46, gap: 3, alignItems: 'stretch' },
  tick: { flex: 1, borderRadius: 2 },
  legend: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  legendText: { fontFamily: font.body, fontSize: type.caption },
});
