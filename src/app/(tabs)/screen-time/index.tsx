import { TAB_BAR_ROOM, BackPill } from '@/ui/StepChrome';
import { useSettings } from '@/storage/settings';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import { Stagger } from '@/ui/Stagger';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Toggle } from '@/ui/Toggle';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXERCISES, offeredExercises } from '@/engine/exercises';
import { DayTimeline } from '@/features/screentime/DayTimeline';
import { FocusArt } from '@/features/onboarding/FocusArt';
import { FocusPrivacy, FocusSteps, UNSUPPORTED_TEXT } from '@/features/screentime/FocusIntro';
import { FocusRing, type RingPill, type RingStatus } from '@/features/screentime/FocusRing';
import { Chevron, Group } from '@/features/screentime/FocusKit';
import {
  AppLimitsSection,
  FriendPasscodeNote,
  KeyLockSection,
  NotificationsSection,
  PauseSection,
  UsageSection,
} from '@/features/screentime/ScreenTimeExtras';
import { ALLOWED_DRIFT_NOTE, allowedStillCountsNote, appCapProblem, MAX_CATEGORIES, usesOf } from '@/screentime/categories';
import { changeRules, countLabel, describeChange, editBase, pickApps, selectionProblem } from '@/screentime/edit';
import { focusActive } from '@/screentime/focus';
import {
  cancelPending,
  coreOf,
  describeLock,
  effectiveStrictness,
  EMPTY_SELECTION,
  LOCK_PRESETS,
  MAX_APPS,
  endStrictEarly,
  MAX_LOCK_TIMES,
  skipNext,
  startStrict,
  STRICT_OFF_PUSHUPS,
  strictOffPe,
  STRICT_WAIT_MS,
  phoneOffSwitch,
  STRICT_EARLY_TEXT,
  strictActive,
} from '@/screentime/rules';
import {
  endFocusNow,
  getScreenTime,
  hideSuggestion,
  markTurnOffPending,
  repairBlocked,
  saveRules,
  screenTimeNow,
  turnOff,
  unlockNow,
  useScreenTimeTick,
  type ScreenTimeState,
} from '@/screentime/store';
import { formatClock, formatMin, formatShort, nextLock, stepWord, summarizeDays, windowsToday, workText } from '@/screentime/summary';
import { maxSteps, priceAt, stepPrice } from '@/screentime/earn';
import type { Suggestion } from '@/screentime/adapt';
import { deviceZone } from '@/screentime/time';
import type { ChangeResult } from '@/screentime/rules';
import type { RulesCore, Strictness } from '@/screentime/types';
import { listSessionsSince } from '@/storage/history';
import { Body, Button, Chip, Display, LinkText, Mono, Rule, Strong } from '@/ui/primitives';
import { LinkRow, Section } from '@/ui/rows';
import { still as color, font, space, themeName, type } from '@/ui/theme';
import type { SharedValue } from 'react-native-reanimated';
import { LightField } from '@/features/living/LightField';
import { DotTime } from '@/features/living/dots';
import { DayLine, EarnNote, LivingCard, living, useEarnMoment, useInnerWidth } from '@/features/living/LivingHome';
import { DotGauge, DotPhone } from '@/features/living/focusDots';
import { VaultCard } from '@/features/vault/VaultCard';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { FeatureCard, FixedHeader, Glass, Glow, MenuButton, onFeaturePalette, useHeaderSpace, useRaised } from '@/features/today/Surfaces';
import { ArcGauge, Card, IconCard } from '@/ui/kit';
import { Atmosphere, usePalette } from '@/ui/palette';
import { useTapGuard } from '@/ui/useTapGuard';
import { TabScrollMarker } from '@/ui/TabScrollMarker';
import { haptic } from '@/ui/haptics';

const LIVING = themeName === 'living';

const LIMITS: [number | null, string][] = [
  [null, 'None'],
  [30, '30 min'],
  [60, '1 h'],
  [90, '1.5 h'],
  [120, '2 h'],
  [180, '3 h'],
];
/** The day's most, in whole steps of the ladder (15 or 30 min). */
const CAPS = [30, 60, 90, 120];

const STRICTNESS: Record<Strictness, { label: string; hint: string }> = {
  nudge: { label: 'Nudge', hint: 'Changes apply at once and the blocked screen offers "1 more minute" three times a day.' },
  standard: {
    label: 'Standard',
    hint: 'Making things easier waits until midnight. One 10-minute emergency unlock a day.',
  },
  strict: {
    label: 'Strict',
    hint: `For a set number of days: apps can't be taken off the list, a running lock time can't be shortened, and other easing waits 24 hours. No unlocks. ${STRICT_EARLY_TEXT}`,
  },
};

/**
 * The screen's parts. "main" is today (what's blocked, earned time, Earn) and one row per group;
 * each group opens as its own view of this screen, so the rule-change logic lives in one place.
 */
type Pane = 'main' | 'rules' | 'earning' | 'strictness' | 'history' | 'more';
const PANES: Pane[] = ['main', 'rules', 'earning', 'strictness', 'history', 'more'];
const TITLES: Record<Pane, string> = {
  main: 'Screen time',
  rules: 'Rules',
  earning: 'Earning',
  strictness: 'Strictness',
  history: 'History',
  more: 'More',
};
const open = (pane: Pane) => router.push({ pathname: '/screen-time', params: { show: pane } });

/** Screen time: today and Earn first; rules, earning, strictness, history and more each one tap away (plan §6). */
function ScreenTimeScreenBody() {
  const insets = useSafeAreaInsets();
  const guard = useTapGuard();
  const st = useScreenTimeTick();
  const [message, setMessage] = useState<string | null>(null);
  const { rules, decision: d, today, now } = st;
  const mode = effectiveStrictness(rules, now);
  const keyLockOn = st.focus?.kind === 'key' && focusActive(st.focus, now);
  const { show, preview } = useLocalSearchParams<{ show?: string; preview?: string }>();
  const pane: Pane = PANES.includes(show as Pane) ? (show as Pane) : 'main';
  // Living light: time just earned warms the light and pours into the phone.
  const focused = useIsFocused();
  const earn = useEarnMoment(today.earnedMin, today.day, focused && LIVING && pane === 'main');

  const apply = useCallback((res: ChangeResult) => {
    const m = describeChange(res);
    // A change that waits or is refused gets an alert (and a waiting one its own "Cancel the change" box),
    // so the note is only for what applied ("…the easier change that was waiting has been cancelled").
    setMessage(res.result === 'applied' ? m : null);
    if (res.result === 'refused') haptic.error();
    if (m && res.result !== 'applied') Alert.alert(res.result === 'refused' ? 'Can’t change that now' : 'Starts later', m);
    return res;
  }, []);
  const change = useCallback((patch: Partial<RulesCore>) => apply(changeRules({ ...editBase(), ...patch })), [apply]);

  // Clear the note when leaving, not when coming back: on Android the app picker is its own screen,
  // and the answer to a pick ("Strict mode: apps can't be taken off…") arrives as this one returns.
  useFocusEffect(useCallback(() => () => setMessage(null), []));

  // In development, trueline:///screen-time?preview=intro shows the before-setup intro on a set-up phone.
  if (!st.meta.setUp || (__DEV__ && preview === 'intro')) {
    return (
      <Page insets={insets} header={<Header />}>
        <FocusArt />
        <View style={{ gap: space.sm }}>
          <Display size={type.displayM}>{'Scroll less.\nEarn it back.'}</Display>
          <Body tone="muted">
            Lock the apps that take more of your day than you&apos;d like. They stay shut at the times you choose and once your daily
            allowance is used up. A set of push-ups, crunches or a plank opens them again.
          </Body>
        </View>
        <FocusSteps rules={rules} />
        <FocusPrivacy />
        {st.availability === 'unsupported' ? (
          <Body tone="cue">{UNSUPPORTED_TEXT}</Body>
        ) : (
          <Button label="Set up screen time" size="lg" onPress={guard(() => router.push('/screen-time/setup'))} />
        )}
        {LIVING && <VaultCard locks={false} />}
      </Page>
    );
  }

  const limit = rules.dailyLimitMin;
  const blockedCatNames = rules.categories.filter((c) => rules.blockedCats.includes(c.id)).map((c) => c.name);
  const capProblem = appCapProblem(rules, MAX_APPS, Platform.OS);
  const pendingAt = rules.pending?.effectiveAt ?? null;
  const lost = st.meta.permissionLost || st.availability === 'needs-permission';
  const unsupported = st.meta.setUp && st.availability === 'unsupported';

  return (
    <Page insets={insets} header={<Header pane={pane} />} warm={earn.warm} note={earn.note}>
      {pane === 'main' && unsupported && (
        <View style={styles.alert}>
          <Strong tone="fault">This version of Trueline can&apos;t block apps</Strong>
          <Body tone="fault" size={type.note}>
            Your rules are saved, but nothing is blocked on this phone until a version with Screen Time is installed.
          </Body>
        </View>
      )}
      {pane === 'main' && lost && (
        <Pressable accessibilityRole="button" onPress={guard(() => router.push('/screen-time/setup'))} style={styles.alert}>
          <Strong tone="fault">Screen Time access is off</Strong>
          <Body tone="fault" size={type.note}>
            Your apps aren&apos;t blocked. Tap to give Trueline access again.
          </Body>
        </Pressable>
      )}
      {(pane === 'main' || pane === 'rules') && st.meta.tokensExpired && (
        <View style={styles.alert}>
          <Strong tone="cue">Pick your apps again</Strong>
          <Body size={type.note}>iPhone reset the app lists Trueline uses. Until you pick them again, they may not be blocked.</Body>
          <Button
            size="sm"
            label="Pick blocked apps"
            onPress={guard(async () => {
              const picked = await pickApps('Blocked apps', getScreenTime().rules.blocked);
              if (!picked) return;
              const bad = selectionProblem(picked);
              // A repair: the expired codes block nothing, so the new list applies at once.
              if (bad) setMessage(bad);
              else repairBlocked(picked);
            })}
          />
        </View>
      )}
      {pane === 'main' && st.problems.length > 0 && (
        <View style={styles.alert}>
          {/* Native problems, a moved clock or a storage failure: one heading that fits them all. */}
          <Strong tone="cue">Check this</Strong>
          <Body size={type.caption} tone="chalk2">
            {st.problems.slice(0, 3).join('\n')}
          </Body>
        </View>
      )}
      {message && (
        <View style={styles.note} accessibilityLiveRegion="polite">
          <Body size={type.note}>{message}</Body>
        </View>
      )}

      {pane === 'main' && (
        <View style={{ gap: space.lg }}>
          <TodayRing st={st} burst={earn.burst} />
          {d.focus && (
            <View style={styles.note}>
              <Body size={type.note}>
                {d.focus.vault
                  ? 'A vault is running. Your apps stay closed until it ends.'
                  : d.focus.strict
                    ? 'Strict: the workout focus runs until its end.'
                    : d.focus.kind === 'timed'
                      ? 'A timed workout focus keeps your apps closed until it ends.'
                      : 'The workout focus ends when the set ends.'}
              </Body>
              {!d.focus.strict && !d.focus.vault && (
                <Button
                  size="sm"
                  variant="ghost"
                  label="End focus now"
                  buzz={false}
                  onPress={() => {
                    const res = endFocusNow('manual');
                    if (res.ended) haptic.success();
                    else {
                      haptic.error();
                      setMessage("This focus can't be ended early.");
                    }
                  }}
                />
              )}
            </View>
          )}
          {LIVING && <VaultCard locks={st.availability !== 'unsupported'} />}
          <EarnedBalance st={st} />
          {LIVING ? (
            <LivingCard>
              <Text style={living.title} maxFontSizeMultiplier={1.4} accessibilityRole="header">
                Lock times today
              </Text>
              <LockLine st={st} />
            </LivingCard>
          ) : (
          <FeatureCard>
            <Atmosphere palette={onFeaturePalette(color)}>
              <Body size={type.callout} style={{ fontFamily: font.bodySemi }}>
                Lock times today
              </Body>
              <DayTimeline rules={rules} now={now} />
            </Atmosphere>
          </FeatureCard>
          )}
          {rules.earning.enabled && (
            <Button
              label={
                today.earnedMin >= rules.earning.dailyCapMin ? `Today's ${formatMin(rules.earning.dailyCapMin)} is earned` : 'Earn time'
              }
              onPress={guard(() => router.push('/earn'))}
              disabled={today.earnedMin >= rules.earning.dailyCapMin}
            />
          )}
          <ThisWeek st={st} change={change} />
          {(d.blocked || d.ownLocks.length > 0 || d.limitBlocks.length > 0) && (d.emergency.available || d.oneMore.available) && (
            <Button
              variant="ghost"
              label={
                d.emergency.available ? `Emergency unlock: ${d.emergency.minutes} min` : `1 more minute (${d.oneMore.left} left today)`
              }
              // The unlock buzzes for itself: a win when the apps open, a no when none are left.
              buzz={false}
              onPress={() => {
                const take = () => {
                  const res = unlockNow(d.emergency.available ? 'emergency' : 'one-more');
                  if (res.ok) haptic.success();
                  else {
                    haptic.error();
                    setMessage('No unlocks left today.');
                  }
                };
                // The emergency unlock is the day's only one: ask before using it up.
                if (!d.emergency.available) take();
                else {
                  haptic.tap();
                  Alert.alert('Use today’s emergency unlock?', `Your apps open for ${d.emergency.minutes} minutes. There’s one a day.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Unlock', onPress: take },
                  ]);
                }
              }}
            />
          )}
          <Body tone="muted" size={type.small}>
            {Platform.OS === 'ios'
              ? 'iPhone reports usage in 15-minute steps, so "used" can lag a little behind.'
              : 'Usage is counted while the apps are on screen.'}
          </Body>
        </View>
      )}

      {pendingAt !== null && (
        <View style={styles.note}>
          <Body size={type.note}>{`A change you made starts ${formatClock(deviceZone, pendingAt, now)}.`}</Body>
          <Pressable accessibilityRole="button" onPress={() => saveRules(cancelPending(getScreenTime().rules))} hitSlop={8}>
            <LinkText>Cancel the change</LinkText>
          </Pressable>
        </View>
      )}

      {pane === 'main' && (
        <Group title="Settings">
          <IconCard
            icon="lock"
            title="Rules"
            sub={[
              limit === null ? 'no daily limit' : `${formatMin(limit)} a day`,
              rules.lockTimes.length === 1 ? '1 lock time' : `${rules.lockTimes.length} lock times`,
            ].join(' · ')}
            pill={countLabel(rules.blocked)}
            onPress={guard(() => open('rules'))}
          />
          <IconCard
            icon="bolt"
            title="Earning"
            sub={rules.earning.enabled ? `Up to ${formatMin(rules.earning.dailyCapMin)} a day from exercise` : 'Off'}
            pill={rules.earning.enabled ? 'On' : undefined}
            pillAccent
            trailing={rules.earning.enabled ? undefined : <Chevron />}
            onPress={guard(() => open('earning'))}
          />
          <IconCard
            icon="shield"
            title="Strictness"
            sub={
              mode === 'strict' && rules.strictUntil
                ? `Strict until ${formatClock(deviceZone, rules.strictUntil, now)}`
                : keyLockOn
                  ? 'Key lock on'
                  : 'How easy it is to undo'
            }
            pill={STRICTNESS[mode].label}
            onPress={guard(() => open('strictness'))}
          />
          <IconCard icon="history" title="History" sub="Usage and the last two weeks" trailing={<Chevron />} onPress={guard(() => open('history'))} />
          <IconCard
            icon="list"
            title="More"
            sub={Platform.OS === 'android' ? 'Pause before opening, notifications, turn off' : 'Pause before opening, turn off'}
            trailing={<Chevron />}
            onPress={guard(() => open('more'))}
          />
        </Group>
      )}

      {pane === 'rules' && (
        <>
          <Section title="Apps">
            <LinkRow
              label="Blocked apps"
              hint={
                blockedCatNames.length
                  ? `Blocked during lock times and once the daily limit is used up. Plus ${blockedCatNames.join(', ')}.`
                  : 'Blocked during lock times and once the daily limit is used up.'
              }
              value={countLabel(rules.blocked)}
              onPress={guard(async () => {
                const picked = await pickApps('Blocked apps', getScreenTime().rules.blocked);
                if (!picked) return;
                const bad = selectionProblem(picked);
                if (bad) setMessage(bad);
                else if (getScreenTime().meta.tokensExpired) repairBlocked(picked);
                else change({ blocked: picked });
              })}
            />
            <LinkRow
              label="Always allowed"
              hint={[
                'Never blocked, even inside a blocked category (Phone, Maps, Messages…).',
                Platform.OS === 'ios' && rules.allowed.apps.length > 0 ? ALLOWED_DRIFT_NOTE : null,
                allowedStillCountsNote(rules, Platform.OS),
              ]
                .filter(Boolean)
                .join(' ')}
              value={countLabel(rules.allowed)}
              onPress={guard(async () => {
                const picked = await pickApps('Always allowed', getScreenTime().rules.allowed);
                if (!picked) return;
                const bad = selectionProblem(picked);
                if (bad) setMessage(bad);
                else change({ allowed: picked });
              })}
            />
          </Section>

          <Section title="Your categories">
            <View style={styles.pad}>
              <Body tone="muted" size={type.caption}>
                Name a group of apps once, like Social or Chat, then block it, give it a limit or use it in a lock time. Edit it once and
                every rule that uses it follows.
              </Body>
            </View>
            {rules.categories.map((c) => {
              const uses = usesOf(rules, c.id);
              return (
                <LinkRow
                  key={c.id}
                  label={c.name}
                  hint={`${countLabel(c.apps)}${uses.length ? ` · ${uses.join(', ')}` : ' · not used yet'}`}
                  onPress={guard(() => router.push({ pathname: '/screen-time/category/[id]', params: { id: c.id } }))}
                />
              );
            })}
            {rules.categories.length < MAX_CATEGORIES && (
              <LinkRow
                label="Add a category"
                onPress={guard(() => router.push({ pathname: '/screen-time/category/[id]', params: { id: 'new' } }))}
              />
            )}
            {capProblem && (
              <View style={styles.pad}>
                <Body tone="cue" size={type.caption}>
                  {capProblem}
                </Body>
              </View>
            )}
          </Section>

          <Section title="Daily limit">
            <View style={styles.pad}>
              <Body tone="muted" size={type.caption}>
                Total time a day in your blocked apps outside lock times. After it, they open only with earned time.
              </Body>
              <View style={styles.chips}>
                {LIMITS.map(([v, l]) => (
                  <Chip key={l} label={l} selected={limit === v} onPress={() => change({ dailyLimitMin: v })} />
                ))}
              </View>
            </View>
          </Section>

          <Section title="Lock times">
            {rules.lockTimes.length === 0 && (
              <View style={styles.pad}>
                <Body tone="muted" size={type.caption}>
                  Times when your blocked apps can&apos;t be opened, like nights or work hours.
                </Body>
              </View>
            )}
            {rules.lockTimes.map((l) => (
              <View key={l.id} style={styles.lockRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${l.name}`}
                  style={{ flex: 1, gap: 2 }}
                  onPress={guard(() => router.push({ pathname: '/screen-time/lock/[id]', params: { id: l.id } }))}
                >
                  <Strong>{l.name}</Strong>
                  <Body tone="muted" size={type.caption}>
                    {describeLock(l)}
                    {l.earnable ? ' · earned time works' : ''}
                    {l.apps === 'all' ? ' · everything except always allowed' : l.apps !== 'main' ? ` · ${countLabel(l.apps)}` : ''}
                  </Body>
                  {l.skipDate && (
                    <Mono size={type.micro} tone="cue">
                      Skipping {l.skipDate}
                    </Mono>
                  )}
                </Pressable>
                {l.enabled && !l.skipDate && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Skip the next ${l.name}`}
                    hitSlop={8}
                    onPress={() => apply(skipNext(deviceZone, getScreenTime().rules, l.id, screenTimeNow(), getScreenTime().focus))}
                  >
                    <LinkText>Skip next</LinkText>
                  </Pressable>
                )}
                <Toggle
                  value={l.enabled}
                  onValueChange={(v) => {
                    change({ lockTimes: editBase().lockTimes.map((x) => (x.id === l.id ? { ...x, enabled: v } : x)) });
                  }}
                  accessibilityLabel={`${l.name} on`}
                />
              </View>
            ))}
            <LinkRow
              label="Add lock time"
              disabled={rules.lockTimes.length >= MAX_LOCK_TIMES}
              hint={rules.lockTimes.length >= MAX_LOCK_TIMES ? `Up to ${MAX_LOCK_TIMES} lock times.` : undefined}
              onPress={guard(() => router.push({ pathname: '/screen-time/lock/[id]', params: { id: 'new' } }))}
            />
          </Section>

          <AppLimitsSection st={st} guard={guard} />
        </>
      )}

      {pane === 'earning' && <EarningSection st={st} change={change} />}

      {pane === 'strictness' && (
        <>
          <StrictnessSection st={st} now={now} mode={mode} apply={apply} change={change} />
          <KeyLockSection st={st} guard={guard} onMessage={setMessage} />
        </>
      )}

      {pane === 'history' && (
        <>
          <UsageSection st={st} />
          <HistorySection st={st} />
        </>
      )}

      {pane === 'more' && (
        <>
          <PauseSection st={st} change={change} />

          <NotificationsSection st={st} change={change} />

          <Section title="Turn off">
            <View style={styles.pad}>
              <Body tone="muted" size={type.caption}>
                {mode === 'strict'
                  ? 'Strict mode is on: screen time can be turned off once its period ends.'
                  : mode === 'standard'
                    ? 'Takes effect at midnight, like any change that makes things easier.'
                    : 'Stops blocking straight away.'}
              </Body>
              <Button
                variant="danger"
                size="sm"
                label="Turn off screen time"
                disabled={mode === 'strict'}
                onPress={() =>
                  Alert.alert(
                    'Turn off screen time?',
                    'This removes your blocked apps, lock times and limits. Earned time and history stay. Depending on your strictness it may only start at midnight.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Turn off', style: 'destructive', onPress: turnOffNow },
                    ],
                  )
                }
              />
            </View>
          </Section>
        </>
      )}
    </Page>
  );

  function turnOffNow() {
    const cur = getScreenTime();
    // A key lock ends only with the key; a Strict focus only at its end.
    if (cur.focus && cur.focus.until > screenTimeNow() && (cur.focus.kind === 'key' || cur.focus.strict)) {
      haptic.error();
      // Shown as an alert: the page's message box is far above this button.
      Alert.alert(
        'Can’t turn off yet',
        cur.focus.kind === 'key'
          ? 'A key lock is running: scan your key first.'
          : 'A Strict focus is running: it ends at its planned time.',
      );
      return;
    }
    haptic.warning();
    // Everything off counts as making things easier, so it follows the strictness rules.
    const res = changeRules({
      ...coreOf(cur.rules),
      blocked: EMPTY_SELECTION,
      lockTimes: [],
      dailyLimitMin: null,
      appLimits: [],
      pause: { ...cur.rules.pause, enabled: false },
      silenceNotifications: false,
    });
    if (res.result === 'applied') {
      turnOff();
      // Opened from a link there may be nothing to go back to.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } else {
      if (res.result === 'scheduled') markTurnOffPending();
      Alert.alert('Turn off screen time', describeChange(res));
    }
  }
}

/**
 * Where the day stands, in the orb, with earned, used, unlocks and the next lock around it.
 */
function TodayRing({ st, burst }: { st: ScreenTimeState; burst: SharedValue<number> }) {
  const { rules, decision: d, today, now } = st;
  const limit = rules.dailyLimitMin;
  const clock = (t: number) => formatClock(deviceZone, t, now);
  // How much of today's time is used: the ring's accent, and how shaky the line in the orb is.
  const usedShare = limit ? Math.min(1, today.usedMin / Math.max(1, limit + today.earnedMin)) : 0;

  const status: RingStatus = d.blocked
    ? d.reason === 'focus' && d.focus
      ? {
          label: `${d.focus.vault ? 'Vault' : 'Workout focus'} until ${clock(d.focus.until)}`,
          over: d.focus.vault ? 'Vault until' : 'Workout focus until',
          figure: clock(d.focus.until),
        }
      : d.reason === 'lock' && d.lock
        ? { label: `${d.lock.name} until ${clock(d.lock.until)}`, over: `${d.lock.name} until`, figure: clock(d.lock.until) }
        : { label: 'Time is up for today', icon: 'lock', line: 'Time is up for today' }
    : d.usingEarned
      ? { label: `Earned time: ${formatMin(d.earnedLeftMin)} left`, over: 'Earned time', figure: formatShort(d.earnedLeftMin), line: 'left' }
      : d.unlockedUntil
        ? { label: `Unlocked until ${clock(d.unlockedUntil)}`, over: 'Unlocked until', figure: clock(d.unlockedUntil) }
        : limit !== null && d.limitLeftMin !== null
          ? {
              label: `${formatMin(d.limitLeftMin + d.earnedLeftMin)} left`,
              figure: formatShort(d.limitLeftMin + d.earnedLeftMin),
              line: 'left today',
            }
          : { label: 'Apps are open', icon: 'check', line: 'Apps are open' };

  const next = nextLock(deviceZone, rules, now);
  const pills: (RingPill | null)[] = [
    { key: 'earned', icon: 'plus', label: 'Earned', value: formatMin(today.earnedMin) },
    {
      key: 'used',
      icon: 'clock',
      label: limit === null ? 'Used, no daily limit' : `Used of ${formatMin(limit)} free`,
      value: formatMin(today.usedMin),
    },
    { key: 'unlocks', icon: 'history', label: 'Unlocks', value: `${today.unlocks.length} today` },
    next
      ? next.running
        ? { key: 'lock', icon: 'moon', label: 'Lock time', value: `${next.name} until ${clock(next.end)}` }
        : { key: 'lock', icon: 'moon', label: 'Next lock', value: `${next.name}, ${clock(next.start)}` }
      : null,
  ];

  if (LIVING) {
    const total = limit === null ? 0 : limit + today.earnedMin;
    const left = (d.limitLeftMin ?? 0) + d.earnedLeftMin;
    return (
      <PhoneHero
        status={status}
        pills={pills}
        leftF={total > 0 ? left / total : d.blocked ? 0 : 1}
        earnedF={total > 0 ? d.earnedLeftMin / total : 0}
        locked={d.blocked}
        burst={burst}
      />
    );
  }

  return (
    <FocusRing
      status={status}
      fill={usedShare}
      bubble={d.blocked && (d.reason === 'focus' || d.reason === 'lock')}
      noise={d.blocked ? 0 : usedShare}
      pills={pills}
    />
  );
}

/** Today's earned time: how much of it is spent, and what's left. */
function EarnedBalance({ st }: { st: ScreenTimeState }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const { decision: d, today } = st;
  const spent = Math.max(0, today.earnedMin - d.earnedLeftMin);
  const balance = `${formatMin(today.earnedMin)} earned today, ${formatMin(d.earnedLeftMin)} left`;
  if (LIVING)
    return (
      <LivingCard style={styles.balance}>
        <Gauge left={today.earnedMin > 0 ? d.earnedLeftMin / today.earnedMin : 0} label={`Earned balance: ${balance}`}>
          <Text style={styles.lGaugeNum} maxFontSizeMultiplier={1.1} numberOfLines={1}>
            {formatShort(d.earnedLeftMin)}
          </Text>
          <Text style={styles.lGaugeUnit} maxFontSizeMultiplier={1.3}>
            earned time left
          </Text>
        </Gauge>
        <Text style={[living.sub, { textAlign: 'center' }]} maxFontSizeMultiplier={1.6}>
          {balance}
        </Text>
      </LivingCard>
    );
  return (
    <Card style={styles.balance}>
      <ArcGauge
        value={today.earnedMin > 0 ? spent / today.earnedMin : 0}
        width={Math.min(260, Math.min(width, 560) - 48 - 40)}
        stroke={14}
        label={`Earned balance: ${balance}`}
      >
        <Text style={[styles.balanceFigure, { color: c.chalk }]} maxFontSizeMultiplier={1.1} numberOfLines={1}>
          {formatShort(d.earnedLeftMin)}
        </Text>
        <Text style={[styles.balanceUnit, { color: c.muted }]} maxFontSizeMultiplier={1.3}>
          left
        </Text>
      </ArcGauge>
      <Text style={[styles.balanceTitle, { color: c.chalk }]} maxFontSizeMultiplier={1.4}>
        Earned balance
      </Text>
      <Text style={[styles.balanceLine, { color: c.muted }]} maxFontSizeMultiplier={1.6}>
        {balance}
      </Text>
    </Card>
  );
}

function EarningSection({ st, change }: { st: ScreenTimeState; change: (p: Partial<RulesCore>) => void }) {
  const [settings] = useSettings();
  const e = st.rules.earning;
  const learned = st.meta.adapt?.day === st.today.day ? st.meta.adapt : null;
  // Today's price for the first hour, right now (learned offset, late-night step included).
  const firstNow = priceAt(st.rules, learned, 0, st.now);
  return (
    // The page is titled "Earning": no second heading saying the same.
    <Section>
      <View style={[styles.lockRow, { borderBottomWidth: StyleSheet.hairlineWidth }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Strong>Earn time with exercise</Strong>
          <Body tone="muted" size={type.caption}>
            Once your daily limit is used, exercise opens an hour at a time. Earned time ends at midnight.
          </Body>
        </View>
        <Toggle
          value={e.enabled}
          onValueChange={(v) => {
            change({ earning: { ...editBase().earning, enabled: v } });
          }}
          accessibilityLabel="Earn time with exercise"
        />
      </View>
      {e.enabled && (
        <View style={styles.pad}>
          <Strong size={type.note}>{`${firstNow === e.firstStepPe ? 'The first' : 'Today the first'} ${stepWord(e.stepMin)} takes`}</Strong>
          {offeredExercises(settings.backflip).map((x) => (
            <View key={x} style={styles.rateRow}>
              <Body size={type.note}>{EXERCISES[x].label}</Body>
              <Mono size={type.small} tone="muted">
                {workText(e.rates[x], firstNow, EXERCISES[x].unit)}
              </Mono>
            </View>
          ))}
          <Body size={type.caption} tone="muted">
            {`Each ${stepWord(e.stepMin)} after takes twice the work of the one before (${Array.from({ length: maxSteps(st.rules) }, (_, i) => workText(st.rules.earning.rates.pushup, stepPrice(st.rules, i), 'push-ups').replace(' push-ups', '')).join(', ')} push-ups), and work carries over from set to set. Flagged reps count half.`}
          </Body>
          <Rule style={{ marginVertical: space.sm }} />
          <View style={styles.adaptRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Strong size={type.note}>Adapt to my patterns</Strong>
              <Body tone="muted" size={type.caption}>
                Looks at your last two weeks on this phone. Heavy days or late nights make the first extra hour cost more (up to two steps);
                calm days bring it back down, and a week inside your free time makes it cheaper. Your free time never changes.
              </Body>
            </View>
            <Toggle
              value={e.adaptive}
              onValueChange={(v) => change({ earning: { ...editBase().earning, adaptive: v } })}
              accessibilityLabel="Adapt to my patterns"
            />
          </View>
          <Rule style={{ marginVertical: space.sm }} />
          <Strong size={type.note}>Most you can earn a day</Strong>
          <View style={styles.chips}>
            {CAPS.map((c) => (
              <Chip
                key={c}
                label={formatMin(c)}
                selected={e.dailyCapMin === c}
                onPress={() => change({ earning: { ...editBase().earning, dailyCapMin: c } })}
              />
            ))}
          </View>
        </View>
      )}
    </Section>
  );
}

function StrictnessSection({
  st,
  now,
  mode,
  apply,
  change,
}: {
  st: ScreenTimeState;
  now: number;
  mode: Strictness;
  apply: (r: ChangeResult) => void;
  change: (p: Partial<RulesCore>) => void;
}) {
  const r = st.rules;
  const [strictDays, setStrictDays] = useState(7);
  const strictOn = strictActive(r, now);
  // Ending Strict early: 100 push-ups' worth of verified exercise since the request (or wait 24 hours).
  const askedAt = r.pending?.next.strictness === 'standard' && strictOn ? r.pending.effectiveAt - STRICT_WAIT_MS : null;
  const pushups = useMemo(
    () => (askedAt === null ? 0 : strictOffPe(listSessionsSince(askedAt))),
    // Recounted as time passes and on return to this screen (sets are done on another one).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [askedAt, now],
  );
  // Strict can't be undone with a tap, so starting it is always a deliberate choice.
  const confirmStrict = () => {
    if (strictOn) return;
    const days = `${strictDays} day${strictDays === 1 ? '' : 's'}`;
    Alert.alert(
      `Turn on Strict for ${days}?`,
      `Until then you can't take apps off the list, shorten a running lock time, use unlocks or turn screen time off. Ending it early takes verified exercise worth ${STRICT_OFF_PUSHUPS} push-ups, in any exercise, or a 24-hour wait.` +
        `\n\n${phoneOffSwitch(Platform.OS)}` +
        (Platform.OS === 'ios' ? ' To make that harder, ask a friend to set a Screen Time passcode on this iPhone.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn on Strict',
          onPress: () => {
            // Strict locks things in: a solid landing, not a win.
            haptic.thud();
            saveRules(startStrict(getScreenTime().rules, screenTimeNow(), strictDays));
          },
        },
      ],
    );
  };
  return (
    <Section>
      <View style={styles.pad}>
        <View style={styles.chips}>
          {(['nudge', 'standard', 'strict'] as const).map((s) => (
            <Chip
              key={s}
              label={STRICTNESS[s].label}
              selected={mode === s}
              // The level already in force: nothing to change (an expired Strict still reads "strict" in the rules).
              onPress={() => (s === mode ? undefined : s === 'strict' ? confirmStrict() : change({ strictness: s }))}
            />
          ))}
        </View>
        <Body tone="muted" size={type.caption}>
          {STRICTNESS[mode].hint}
        </Body>
        {!strictOn && (
          <View style={{ gap: space.xs }}>
            <Body size={type.caption}>Strict lasts</Body>
            <View style={styles.chips}>
              {[1, 3, 7, 14, 30].map((n) => (
                <Chip key={n} label={n === 1 ? '1 day' : `${n} days`} selected={strictDays === n} onPress={() => setStrictDays(n)} />
              ))}
            </View>
          </View>
        )}
        {strictOn && (
          <View style={{ gap: space.sm }}>
            <Strong size={type.note}>{`Strict until ${formatClock(deviceZone, r.strictUntil!, now)}`}</Strong>
            <FriendPasscodeNote />
            {askedAt === null ? (
              <Button
                size="sm"
                variant="ghost"
                label="End Strict early"
                onPress={() => apply(endStrictEarly(getScreenTime().rules, screenTimeNow(), 0))}
              />
            ) : (
              <>
                <Body tone="muted" size={type.caption}>
                  {`Strict ends 24 hours after you asked, or now once you've done verified exercise worth ${STRICT_OFF_PUSHUPS} push-ups (any exercise counts): ${Math.min(pushups, STRICT_OFF_PUSHUPS)} / ${STRICT_OFF_PUSHUPS}.`}
                </Body>
                {pushups >= STRICT_OFF_PUSHUPS && (
                  <Button
                    size="sm"
                    label="End Strict now"
                    onPress={() => apply(endStrictEarly(getScreenTime().rules, screenTimeNow(), pushups))}
                  />
                )}
              </>
            )}
          </View>
        )}
      </View>
    </Section>
  );
}

/** "Today", "Yesterday", else "Mon 30 Nov": a day key ("2026-11-30") the way the rest of the app writes dates. */
function historyDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const ago = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

function HistorySection({ st }: { st: ScreenTimeState }) {
  const days = summarizeDays(st.rules, st.days);
  return (
    <Section title="Last two weeks">
      {days.map((d, i) => (
        <View key={d.day}>
          {i > 0 && <Rule />}
          <View style={styles.histRow}>
            <Mono size={type.small} style={{ width: 92 }}>
              {historyDay(d.day)}
            </Mono>
            {/* A busy day has up to five items: let them wrap onto a second line instead of squeezing each other. */}
            <View style={styles.histItems}>
              <Mono size={type.small} tone={d.overLimit ? 'cue' : 'chalk'}>
                {`${formatMin(d.usedMin)} used`}
              </Mono>
              <Mono size={type.small} tone="good">
                {` · +${formatMin(d.earnedMin)}`}
              </Mono>
              {d.unlocks > 0 && (
                <Mono size={type.small} tone="muted">
                  {` · ${d.unlocks} unlock${d.unlocks > 1 ? 's' : ''}`}
                </Mono>
              )}
              {d.focusMin > 0 && (
                <Mono size={type.small} tone="vial">
                  {` · focus ${formatMin(d.focusMin)}`}
                </Mono>
              )}
              {d.offMin > 0 && (
                <Mono size={type.small} tone="fault">
                  {` · off ${formatMin(d.offMin)}`}
                </Mono>
              )}
            </View>
          </View>
        </View>
      ))}
    </Section>
  );
}

/**
 * What the last two weeks changed, in a sentence each, and changes worth making (only ever on a
 * tap). Hidden when there's nothing to say.
 */
function ThisWeek({ st, change }: { st: ScreenTimeState; change: (p: Partial<RulesCore>) => void }) {
  const learned = st.meta.adapt?.day === st.today.day ? st.meta.adapt : null;
  if (!learned || (!learned.reasons.length && !learned.suggestions.length)) return null;
  const act = (s: Suggestion) => {
    if (s.kind === 'unlocks') return open('rules');
    if (s.kind === 'lower-limit' && s.minutes) return change({ dailyLimitMin: s.minutes });
    if (s.kind === 'morning-lock') {
      const preset = LOCK_PRESETS.find((l) => l.name === 'Morning');
      if (preset) change({ lockTimes: [...editBase().lockTimes, { ...preset, id: `lock-morning-${editBase().lockTimes.length + 1}` }] });
    }
  };
  return (
    <Glass style={styles.week}>
      <Strong>This week</Strong>
      {learned.reasons.map((r) => (
        <Body key={r} tone="muted" size={type.note}>
          {r}
        </Body>
      ))}
      {learned.suggestions.map((s) => (
        <View key={s.kind} style={{ gap: space.sm }}>
          <Rule />
          <Body size={type.note}>{s.text}</Body>
          <View style={styles.chips}>
            <Chip
              label={
                s.kind === 'unlocks' ? 'See lock times' : s.kind === 'lower-limit' ? `Set ${formatMin(s.minutes ?? 0)}` : 'Add Morning lock'
              }
              selected
              onPress={() => act(s)}
            />
            <Chip label="Not now" selected={false} onPress={() => hideSuggestion(s.kind)} />
          </View>
        </View>
      ))}
    </Glass>
  );
}

function Header({ pane = 'main' }: { pane?: Pane }) {
  // The main pane is the Focus tab itself: nothing to leave. A part goes back to it. Only a step
  // back inside the Focus tab will do: opened from Today (its app-limit lines) or a link, the step
  // before is another tab, so the part swaps itself for the main pane instead.
  const below = useNavigationState((s) => s.index > 0);
  const leave = () => (below ? router.back() : router.replace('/screen-time'));
  return (
    <View style={styles.header}>
      <Display size={type.stat} accessibilityRole="header" style={LIVING ? living.hello : undefined}>
        {pane === 'main' ? 'Focus' : TITLES[pane]}
      </Display>
      {pane !== 'main' ? <BackPill label="‹ Focus" onPress={leave} /> : <MenuButton onPress={() => router.push('/settings')} />}
    </View>
  );
}

/** The Focus page: its title row pinned at the top while the rest scrolls under it. */
function Page({
  children,
  header,
  warm,
  note = null,
}: {
  insets: { top: number; bottom: number };
  children: React.ReactNode;
  header: React.ReactNode;
  /** Living light: the earn moment's warmth for the light, and its note. */
  warm?: SharedValue<number>;
  note?: { id: number; text: string } | null;
}) {
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const focused = useIsFocused();
  return (
    <View style={{ flex: 1, backgroundColor: LIVING ? orb.bg : color.ground }}>
      {LIVING && <LightField active={focused} spot={0.62} warm={warm} />}
      <DotTime active={LIVING && focused} fps={30}>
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
          <Stagger>{children}</Stagger>
        </ScrollView>
      </TabScrollMarker>
      </DotTime>
      <FixedHeader onHeight={setRoom} raised={raised}>
        {header}
      </FixedHeader>
      {LIVING && <EarnNote note={note} top={room + space.sm} />}
    </View>
  );
}

/** Living light's top of Focus: the dotted phone, today's time left under it, and the pills. */
function PhoneHero({
  status,
  pills,
  leftF,
  earnedF,
  locked,
  burst,
}: {
  status: RingStatus;
  pills: (RingPill | null)[];
  leftF: number;
  earnedF: number;
  locked: boolean;
  burst: SharedValue<number>;
}) {
  const { width } = useWindowDimensions();
  const w = Math.min(340, Math.min(width, 560) - 48);
  const shown = pills.filter((p): p is RingPill => p !== null);
  return (
    <View style={{ alignItems: 'center' }}>
      <View accessible accessibilityRole="image" accessibilityLabel={status.label}>
        <DotPhone width={w} leftF={leftF} earnedF={earnedF} locked={locked} burst={burst} />
      </View>
      <View style={styles.lNumRow} accessible accessibilityLabel={status.label}>
        {status.figure !== undefined ? (
          <Text style={styles.lBig} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>
            {status.figure}
          </Text>
        ) : null}
        <View style={[styles.lSide, status.figure === undefined && { maxWidth: '100%', alignItems: 'center' }]}>
          {status.over ? (
            <Text style={styles.lSideSub} maxFontSizeMultiplier={1.3}>
              {status.over}
            </Text>
          ) : null}
          {status.line ? (
            <Text style={[styles.lSideMain, locked && { color: '#F2C88A' }]} maxFontSizeMultiplier={1.3}>
              {status.line}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.lPills}>
        {shown.map((p) => (
          <View key={p.key} style={styles.lPill} accessible accessibilityLabel={`${p.label}: ${p.value}`}>
            <View style={[styles.lPillDot, { backgroundColor: p.key === 'earned' ? '#D6FAF3' : p.key === 'lock' ? '#F2B45A' : p.key === 'used' ? '#81949E' : orb.acc }]} />
            <Text style={styles.lPillText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              <Text style={{ color: orb.muted }}>{`${p.label} `}</Text>
              {p.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The earned balance's half circle of dots, with what's in it. */
function Gauge({ left, label, children }: { left: number; label: string; children: React.ReactNode }) {
  const [w, onLayout] = useInnerWidth();
  const size = Math.min(260, w);
  return (
    <View onLayout={onLayout} style={{ alignSelf: 'stretch', alignItems: 'center' }} accessible accessibilityRole="image" accessibilityLabel={label}>
      <DotGauge width={size} left={left} />
      <View style={styles.lGaugeIn}>{children}</View>
    </View>
  );
}

/** Today's lock times as Home's dotted day line, with today's sets on it. */
function LockLine({ st }: { st: ScreenTimeState }) {
  const { dayStart, dayEnd, windows } = windowsToday(deviceZone, st.rules, st.now);
  const minute = Math.floor(st.now / 60000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sets = useMemo(() => listSessionsSince(dayStart).map((r) => r.startedAt), [dayStart, minute]);
  const names = [...new Set(windows.map((w) => w.name))];
  return (
    <>
      <DayLine
        dayStart={dayStart}
        dayEnd={dayEnd}
        now={st.now}
        sets={sets}
        locks={windows.map((w) => [w.start, w.end] as [number, number])}
        label={names.length ? `Lock times today: ${names.join(', ')}` : 'No lock times today'}
      />
      <Text style={[living.sub, { marginTop: space.sm }]} maxFontSizeMultiplier={1.4}>
        {windows.length
          ? windows.map((w) => `${w.name} ${formatClock(deviceZone, w.start, st.now)} to ${formatClock(deviceZone, w.end, st.now)}`).join(', ')
          : 'No lock times today.'}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  lNumRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 14, marginTop: 4, maxWidth: '100%' },
  lBig: { fontFamily: geist.extraLight, fontSize: 76, lineHeight: 80, letterSpacing: -3, color: orb.ink, flexShrink: 1, fontVariant: ['tabular-nums'] },
  lSide: { paddingBottom: 10, maxWidth: 170 },
  lSideMain: { fontFamily: geist.medium, fontSize: 15, color: orb.ink },
  lSideSub: { fontFamily: geist.regular, fontSize: 14, lineHeight: 19, color: orb.muted },
  lPills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: space.md },
  lPill: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 34, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.5)' },
  lPillDot: { width: 6, height: 6, borderRadius: 3 },
  lPillText: { fontFamily: geist.regular, fontSize: 13, color: orb.ink },
  lGaugeIn: { position: 'absolute', bottom: 4, alignItems: 'center' },
  lGaugeNum: { fontFamily: geist.extraLight, fontSize: 44, lineHeight: 48, letterSpacing: -1.5, color: orb.ink },
  lGaugeUnit: { fontFamily: geist.regular, fontSize: 13, color: orb.muted },
  page: { paddingHorizontal: space.xl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  balance: { alignItems: 'center', gap: space.xs },
  balanceFigure: { fontFamily: font.displayBlack, fontSize: type.headline, letterSpacing: -0.5 },
  balanceUnit: { fontFamily: font.body, fontSize: type.caption },
  balanceTitle: { fontFamily: font.bodySemi, fontSize: type.title, marginTop: space.sm },
  balanceLine: { fontFamily: font.body, fontSize: type.caption, textAlign: 'center' },
  pad: { paddingVertical: space.lg, gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  rateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: space.xs,
    alignItems: 'baseline',
    gap: space.md,
  },
  histRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: space.sm },
  histItems: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
  alert: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: 22,
    backgroundColor: color.faultSoft,
    borderWidth: 1,
    borderColor: color.fault,
  },
  week: { gap: space.sm },
  adaptRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  note: { gap: space.sm, padding: space.lg, borderRadius: 22, backgroundColor: color.glass, borderWidth: 1, borderColor: color.glassLine },
});

/** Screen time lives in the Still atmosphere: a night ground and quiet type, whatever the phone's theme. */
export default function ScreenTimeScreen() {
  return (
    <Atmosphere palette={color}>
      <ScreenTimeScreenBody />
    </Atmosphere>
  );
}
