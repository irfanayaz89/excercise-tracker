import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { useScreenTimeTick } from '@/screentime/store';
import { dayBudget, formatClock, formatMin, formatShort, nextLock } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { usePalette } from '@/ui/palette';
import { Body, Button, Strong } from '@/ui/primitives';
import { TrueLine } from '@/ui/TrueLine';
import { font, space, type } from '@/ui/theme';

type Guard = (fn: () => void) => () => void;

/**
 * The top of Home when Screen Time is on: time left today as one big number, why it's locked
 * when it is, the next lock, and the day's minutes as dots. Not set up: an invitation. Access
 * lost: a warning that blocks nothing until fixed. Null where the phone can't block apps.
 */
export function ScreenTimeHero({ guard }: { guard: Guard }) {
  const st = useScreenTimeTick();
  const c = usePalette();
  if (st.availability === 'unsupported' && !st.meta.setUp) return null;

  if (!st.meta.setUp) {
    return (
      <View style={{ gap: space.md }}>
        <Text style={[styles.headline, { color: c.chalk }]} maxFontSizeMultiplier={1.3}>
          Earn your scroll
        </Text>
        <Body tone="muted">Lock the apps that eat your day; push-ups, crunches and planks open them again.</Body>
        <Button label="Set up screen time" variant="ghost" onPress={guard(() => router.push('/screen-time/setup'))} />
      </View>
    );
  }

  const d = st.decision;
  const now = st.now;
  // A build that can't block (no Screen Time in it) is as good as access being off.
  const lost = st.meta.permissionLost || st.availability === 'needs-permission' || st.availability === 'unsupported';
  if (lost) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={guard(() => router.push('/screen-time/setup'))}
        style={({ pressed }) => [styles.lost, { borderColor: c.fault, backgroundColor: c.faultSoft }, pressed && { opacity: 0.85 }]}
      >
        <Strong tone="fault">Screen time is off</Strong>
        <Body size={type.note}>Screen Time access was switched off, so nothing is blocked. Tap to turn it back on.</Body>
      </Pressable>
    );
  }

  const budget = dayBudget(st.rules, st.today);
  const next = nextLock(deviceZone, st.rules, now);
  // Why the apps are shut right now, as a small pill above the number (not in place of it).
  const locked =
    d.blocked && d.reason === 'focus' && d.focus
      ? `Focus · until ${formatClock(deviceZone, d.focus.until, now)}`
      : d.blocked && d.reason === 'lock' && d.lock
        ? `Locked · ${d.lock.name} until ${formatClock(deviceZone, d.lock.until, now)}`
        : d.blocked
          ? "Locked · today's time is used up"
          : null;
  const nextLine = next && !next.running ? ` ${next.name} lock at ${formatClock(deviceZone, next.start, now)}.` : '';
  // The big figure is always the time: what's left today (or what's used, with no limit).
  const big = budget ? formatShort(budget.left) : formatShort(st.today.usedMin);
  const line = budget
    ? `left today.${d.usingEarned ? ' On earned time now.' : ''}${locked ? '' : nextLine}`
    : `used today, no daily limit.${locked ? '' : nextLine}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Screen time: ${locked ? `${locked}. ` : ''}${budget ? formatMin(budget.left) : formatMin(st.today.usedMin)} ${line}`}
      onPress={guard(() => router.push('/screen-time'))}
      style={({ pressed }) => [{ gap: space.lg }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ gap: space.sm }}>
        {locked && (
          <View style={[styles.pill, { backgroundColor: c.vial }]}>
            <View style={[styles.pillDot, { backgroundColor: c.vialInk }]} />
            <Text style={[styles.pillText, { color: c.vialInk }]} maxFontSizeMultiplier={1.4}>
              {locked}
            </Text>
          </View>
        )}
        <Text style={[styles.hero, { color: c.chalk }]} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>
          {big}
        </Text>
        <Body>{line}</Body>
      </View>
      {/* Shakier the more of today's time is used; plucked straight each time a set earns more. */}
      <TrueLine
        bubble={!!locked}
        noise={locked || !budget ? 0 : Math.min(1, budget.used / Math.max(1, budget.total))}
        pluck={st.today.earnedMin}
      />
    </Pressable>
  );
}

/**
 * Full-width accent bar: what the next set earns, and a way into it. Shown when Screen Time is
 * on and earning is open today; otherwise a plain way into the exercise.
 */
export function EarnBar({ exercise, guard }: { exercise: Exercise; guard: Guard }) {
  const st = useScreenTimeTick();
  const c = usePalette();
  const e = st.rules.earning;
  const rate = e.rates[exercise];
  const capLeft = Math.max(0, e.dailyCapMin - st.today.earnedMin);
  const focus = st.decision.blocked && st.decision.reason === 'focus';
  const earning = st.meta.setUp && e.enabled && capLeft > 0 && !focus;
  // In a lock that earned time can't open (Work, Sleep), what's earned waits for it to end.
  const waits = st.decision.blocked && st.decision.reason === 'lock' && !st.decision.canEarn;
  // The first milestone (10 push-up equivalents) and its bonus: "+15 min for 10 push-ups".
  const timed = rate.per10s !== undefined;
  const amount = timed
    ? `a ${Math.ceil((10 / (rate.per10s ?? 1)) * 10)} s ${EXERCISES[exercise].label.toLowerCase()}`
    : `${Math.ceil(10 / (rate.perCleanRep ?? 1))} ${EXERCISES[exercise].unit}`;
  const minutes = Math.min(capLeft, 10 + e.milestoneMin);
  const open = guard(() => router.push({ pathname: '/exercise/[id]', params: { id: exercise } }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        earning ? `Earn ${minutes} minutes with ${amount}. Start ${EXERCISES[exercise].label}` : `Start ${EXERCISES[exercise].label}`
      }
      onPress={open}
      style={({ pressed }) => [styles.bar, { backgroundColor: c.vial }, pressed && { opacity: 0.88 }]}
    >
      <Text style={[styles.barBig, { color: c.vialInk }]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
        {earning ? `+${minutes} min` : EXERCISES[exercise].label}
      </Text>
      <Text style={[styles.barSmall, { color: c.vialInk }]} maxFontSizeMultiplier={1.6}>
        {earning
          ? waits
            ? `for ${amount}, to use after the lock`
            : `for ${amount}. Start now`
          : focus
            ? 'Focus is on: sets still count'
            : 'Start a set'}
      </Text>
    </Pressable>
  );
}

/**
 * Per-app limits on Home: each name narrows as its time runs down and is struck through once
 * it's used up, with the minutes beside it in plain figures.
 */
export function LimitLines({ guard }: { guard: Guard }) {
  const st = useScreenTimeTick();
  const c = usePalette();
  const limits = st.meta.setUp ? st.rules.appLimits.filter((l) => l.enabled && l.dailyMin !== null) : [];
  if (limits.length === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="App limits"
      onPress={guard(() => router.push({ pathname: '/screen-time', params: { show: 'rules' } }))}
      style={{ gap: space.xs }}
    >
      {limits.map((l) => {
        const used = Math.min(l.dailyMin!, st.today.appUsed?.[l.id] ?? 0);
        const left = l.dailyMin! - used;
        const done = st.decision.limitBlocks.some((b) => b.id === l.id) || left <= 0;
        // Wide while there's plenty left, narrower past half, narrow when it's almost gone.
        const family = done || left / l.dailyMin! < 0.25 ? font.narrow : left / l.dailyMin! < 0.5 ? font.display : font.wide;
        return (
          <View
            key={l.id}
            style={styles.limit}
            accessible
            accessibilityLabel={`${l.name}: ${done ? 'used up, locked for today' : `${formatMin(left)} left of ${formatMin(l.dailyMin!)}`}`}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={[
                styles.limitName,
                { fontFamily: family, color: done ? c.muted : c.chalk },
                done && { textDecorationLine: 'line-through', textDecorationColor: c.vialText },
              ]}
            >
              {l.name}
            </Text>
            <Body size={type.detail} tone={done ? 'muted' : 'chalk'}>
              {done ? 'Locked today' : `${formatMin(left)} left`}
            </Body>
          </View>
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  limit: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  limitName: { fontSize: 28, lineHeight: 34, flexShrink: 1 },
  hero: { fontFamily: font.wide, fontSize: 72, lineHeight: 78, letterSpacing: -1.5 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontFamily: font.bodySemi, fontSize: 14 },
  headline: { fontFamily: font.wide, fontSize: 34, lineHeight: 38 },
  lost: { gap: space.xs, padding: space.lg, borderWidth: 1.5, borderRadius: 4 },
  bar: { minHeight: 104, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.md, marginHorizontal: -space.xl },
  barBig: { fontFamily: font.display, fontSize: 36, lineHeight: 42 },
  barSmall: { fontFamily: font.bodySemi, fontSize: 15 },
});
