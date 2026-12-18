import { goToFocus } from '@/ui/goToFocus';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenTime } from '../../../modules/screen-time/src';
import { EXERCISE_IDS, EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { countLabel, pickApps, selectionProblem } from '@/screentime/edit';
import { describeLock, LOCK_PRESETS, phoneOffSwitch, STRICT_EARLY_TEXT, turnOnRules } from '@/screentime/rules';
import { availability, getScreenTime, markSetUp, saveRules, screenTimeNow, syncScreenTime } from '@/screentime/store';
import { formatDate, formatMin, ladderText } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { applyTier, FEELS, TIERS, type Feel, type Tier } from '@/screentime/tiers';
import type { LockTime, ScreenTimeRules, Strictness } from '@/screentime/types';
import { AccessArt } from '@/features/screentime/AccessArt';
import { StrictConfirm, type StrictTrial } from '@/features/screentime/StrictConfirm';
import { FixedHeader, Glass, Glow, useHeaderSpace, useRaised } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, Strong } from '@/ui/primitives';
import { Actions, Stagger } from '@/ui/Stagger';
import { OptionRow } from '@/ui/OptionRow';
import { BackPill, ProgressBar, useBottomPad } from '@/ui/StepChrome';
import { UNSUPPORTED_TEXT } from '@/features/screentime/FocusIntro';
import { space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { haptic } from '@/ui/haptics';

type Step = 'why' | 'access' | 'blocked' | 'allowed' | 'limit' | 'locks' | 'strictness' | 'done';
const ALL_STEPS: Step[] = ['why', 'access', 'blocked', 'allowed', 'limit', 'locks', 'strictness', 'done'];
/** Coming from the intro, its answers already set the why, the limit, the lock times and the strictness. */
const FROM_INTRO: Step[] = ['access', 'blocked', 'allowed', 'done'];

const LIMITS: [number | null, string][] = [
  [30, '30 min'],
  [60, '1 h'],
  [90, '1.5 h'],
  [120, '2 h'],
  [null, 'No limit'],
];

/**
 * First-time screen time setup (plan §6), about a minute: why access is
 * needed, the system permission, blocked and allowed apps, a daily limit,
 * lock times and strictness. Also reopened when access was switched off,
 * in which case only the access step is shown.
 */
export default function ScreenTimeSetup() {
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomPad();
  const [room, setRoom] = useHeaderSpace();
  const [raised, onRaise] = useRaised();
  const c = usePalette();
  const guard = useTapGuard();
  const st = getScreenTime();
  const reconnect = st.meta.setUp;
  // The intro's plan: how tough, what scrolling does to you, and the exercise its prices were shown
  // in. Opened from the intro, setup returns to Today.
  const params = useLocalSearchParams<{ tier?: string; feel?: string; ex?: string; intro?: string }>();
  const ex: Exercise = EXERCISE_IDS.includes(params.ex as Exercise) ? (params.ex as Exercise) : 'pushup';
  const tier = !reconnect && TIERS.includes(params.tier as Tier) ? (params.tier as Tier) : null;
  const feel = (params.feel ?? '').split(',').filter((f): f is Feel => FEELS.includes(f as Feel));
  const fromIntro = params.intro === '1';
  const STEPS = useMemo(() => (tier ? FROM_INTRO : ALL_STEPS), [tier]);
  const [step, setStep] = useState<Step>(reconnect ? 'access' : STEPS[0]);
  const [rules, setRules] = useState<ScreenTimeRules>(() =>
    tier
      ? applyTier(st.rules, tier, feel)
      : {
          ...st.rules,
          lockTimes: st.rules.lockTimes.length ? st.rules.lockTimes : [{ id: 'lock-sleep', ...LOCK_PRESETS[0] }],
        },
  );
  const [access, setAccess] = useState(availability());
  const [busy, setBusy] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  // The blocked apps were picked in this setup (not kept from before): that replaces an expired list.
  const [pickedBlocked, setPickedBlocked] = useState(false);
  const [finishing, setFinishing] = useState(false);
  // Turn on with Strict picked asks first (Strict can't be undone with a tap): the day it would end.
  // The Strict sheet, and how long Strict runs if it's started there (a first week, or a trial of 3 days).
  const [confirming, setConfirming] = useState(false);
  const [strictDays, setStrictDays] = useState<StrictTrial>(7);
  const closeConfirm = useCallback(() => setConfirming(false), []);
  const [batteryOk, setBatteryOk] = useState(() => ScreenTime?.batteryUnrestricted?.() ?? false);
  const [asked, setAsked] = useState(false);
  // Android grants access on two Settings screens, one at a time: see the effect after `next`.
  const [chain, setChain] = useState(false);
  const next = () => {
    setPickError(null);
    goStep();
  };
  const goStep = () => setStep(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(step) + 1)]);
  const back = () => (STEPS.indexOf(step) === 0 || reconnect ? router.back() : setStep(STEPS[STEPS.indexOf(step) - 1]));
  const set = (patch: Partial<ScreenTimeRules>) => setRules((r) => ({ ...r, ...patch }));

  // Coming back from the first Settings screen, the second opens by itself (once per tap, so backing
  // out without turning anything on doesn't loop); with both on, setup moves on as it does on iPhone.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      const now = availability();
      setAccess(now);
      setBatteryOk(ScreenTime?.batteryUnrestricted?.() ?? false);
      if (Platform.OS !== 'android' || !chain) return;
      setChain(false);
      if (now === 'ready') {
        if (reconnect) {
          syncScreenTime();
          router.back();
        } else if (step === 'access') next();
      } else if (now === 'needs-permission') void ScreenTime?.requestAuthorization();
    });
    return () => sub.remove();
  });

  const askAccess = async () => {
    if (!ScreenTime) return;
    setBusy(true);
    setAsked(true);
    setChain(true);
    try {
      const res = await ScreenTime.requestAuthorization();
      void ScreenTime.requestNotifications().catch(() => false);
      setAccess(res === 'approved' ? 'ready' : 'needs-permission');
      if (res === 'approved') {
        setChain(false);
        if (reconnect) {
          syncScreenTime();
          router.back();
        } else next();
      }
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () => {
    if (finishing) return;
    if (rules.strictness !== 'strict') return finish(false);
    setConfirming(true);
  };

  const finish = (withStrict: boolean) => {
    if (finishing) return;
    setConfirming(false);
    setFinishing(true);
    // Turning on sets up iPhone's schedules, which can take a few seconds and holds up the screen:
    // let "Turning on…" show first.
    requestAnimationFrame(() =>
      setTimeout(() => {
        const now = screenTimeNow();
        saveRules(turnOnRules(rules, now, withStrict, strictDays));
        markSetUp(pickedBlocked);
        // Screen time is on: the press buzzed when tapped, the win lands once it's set up.
        haptic.success();
        // From the intro, back to Today underneath (the intro put it there); otherwise on to Focus.
        if (fromIntro) {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        } else goToFocus();
      }, 0),
    );
  };

  const toggleLock = (preset: Omit<LockTime, 'id'>) => {
    const has = rules.lockTimes.find((l) => l.name === preset.name);
    set({
      lockTimes: has
        ? rules.lockTimes.filter((l) => l !== has)
        : [...rules.lockTimes, { id: `lock-${preset.name.toLowerCase()}`, ...preset }],
    });
  };

  // Left and right padding keeps clear of the notch, camera cutout or a side navigation bar in landscape.
  return (
    <View style={{ flex: 1, backgroundColor: c.ground, paddingLeft: insets.left, paddingRight: insets.right }}>
      <Glow />
      <ScrollView
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onScroll={onRaise}
        scrollIndicatorInsets={{ top: room }}
        contentContainerStyle={[styles.page, { paddingTop: room + space.lg, paddingBottom: bottomPad }]}
      >
        {step === 'why' && (
          <Block title="Earn your scroll">
            <Body tone="muted">
              Pick the apps that take more of your day than you&apos;d like. Trueline blocks them during lock times and once your daily
              limit is used up. Do a set (push-ups, crunches or a plank) and you earn minutes to open them again.
            </Body>
            <Body tone="muted">
              {Platform.OS === 'ios'
                ? "Trueline uses Apple's Screen Time. Apple only tells us tokens for the apps you pick, never their names or what you do in them. Nothing leaves your phone."
                : 'Trueline needs to see which app is open (usage access) and to show its blocked screen over other apps. Nothing leaves your phone.'}
            </Body>
            {access === 'unsupported' ? (
              <Body tone="cue">{UNSUPPORTED_TEXT}</Body>
            ) : (
              <Actions>
                <Button label="Next" onPress={next} />
              </Actions>
            )}
          </Block>
        )}

        {step === 'access' && (
          <Block title={reconnect ? 'Turn access back on' : 'Give access'}>
            <Body tone="muted">
              {Platform.OS === 'ios'
                ? 'iPhone will ask you to allow Screen Time access, using Face ID or your passcode. Then it asks to send notifications: tapping Earn time on a blocked app sends one that opens Trueline.'
                : 'Android will open two settings screens: turn on Usage access, then Display over other apps, for Trueline. Then it asks to send notifications: one shows the time you have left, another warns you if blocking stops.'}
            </Body>
            <AccessArt ready={access === 'ready'} />
            {access === 'needs-permission' && asked && !busy && (
              <Body tone="cue" size={type.note}>
                {Platform.OS === 'android'
                  ? 'One is still off. Tap Allow access again and turn on the next screen too (Usage access and Display over other apps).'
                  : 'Access isn\u2019t on yet. Without it Trueline can\u2019t block anything.'}
              </Body>
            )}
            {access === 'ready' && <Strong>Access is on.</Strong>}
            {access === 'ready' && Platform.OS === 'android' && (
              <>
                <Body tone="muted" size={type.note}>
                  {batteryOk
                    ? 'Background running is allowed: battery savers will leave blocking alone.'
                    : "Some phones stop apps in the background to save battery, which would stop blocking. In the list that opens, find Trueline and choose \u201cDon't optimise\u201d (or \u201cUnrestricted\u201d)."}
                </Body>
                {!batteryOk && (
                  <Button variant="ghost" size="sm" label="Open battery settings" onPress={() => ScreenTime?.openSettings?.('battery')} />
                )}
              </>
            )}
            <Actions>
              {access !== 'ready' ? (
                <Button label={busy ? 'Waiting…' : 'Allow access'} disabled={busy || access === 'unsupported'} onPress={guard(askAccess)} />
              ) : reconnect ? (
                <Button label="Done" onPress={() => router.back()} />
              ) : (
                <Button label="Next" onPress={next} />
              )}
            </Actions>
          </Block>
        )}

        {step === 'blocked' && (
          <Block title="Which apps eat your time?">
            <Body tone="muted">
              {Platform.OS === 'ios'
                ? 'Pick apps, whole categories (Social, Games, Entertainment…) or websites (Websites tab). You can change this later.'
                : 'Pick apps or whole categories (Social, Games, Entertainment…). You can change this later.'}
            </Body>
            <Strong>{countLabel(rules.blocked)}</Strong>
            <Button
              variant="ghost"
              label="Pick apps"
              onPress={guard(async () => {
                const picked = await pickApps('Blocked apps', rules.blocked);
                if (!picked) return;
                const bad = selectionProblem(picked);
                setPickError(bad);
                if (bad) return;
                set({ blocked: picked });
                setPickedBlocked(true);
              })}
            />
            {pickError && (
              <Body tone="cue" size={type.note}>
                {pickError}
              </Body>
            )}
            <Actions>
              <Button label="Next" disabled={countLabel(rules.blocked) === 'None picked'} onPress={next} />
            </Actions>
          </Block>
        )}

        {step === 'allowed' && (
          <Block title="Always allowed">
            <Body tone="muted">
              Apps that should never be blocked, even when their whole category is (Phone, Messages, Maps, your bank…). Optional.
            </Body>
            <Strong>{countLabel(rules.allowed)}</Strong>
            <Button
              variant="ghost"
              label="Pick apps"
              onPress={guard(async () => {
                const picked = await pickApps('Always allowed', rules.allowed);
                if (!picked) return;
                const bad = selectionProblem(picked);
                setPickError(bad);
                if (!bad) set({ allowed: picked });
              })}
            />
            {pickError && (
              <Body tone="cue" size={type.note}>
                {pickError}
              </Body>
            )}
            <Actions>
              <Button label="Next" onPress={next} />
            </Actions>
          </Block>
        )}

        {step === 'limit' && (
          <Block title="Daily limit">
            <Body tone="muted">How long a day can you use those apps outside lock times? After that, only earned time opens them.</Body>
            <View style={styles.chips}>
              {LIMITS.map(([v, l]) => (
                <Chip key={l} label={l} selected={rules.dailyLimitMin === v} onPress={() => set({ dailyLimitMin: v })} />
              ))}
            </View>
            <Actions>
              <Button label="Next" onPress={next} />
            </Actions>
          </Block>
        )}

        {step === 'locks' && (
          <Block title="Lock times">
            <Body tone="muted">
              Times when the apps don&apos;t open at all. Sleep is on to start with. You can add your own times later.
            </Body>
            {LOCK_PRESETS.map((p) => (
              <OptionRow
                key={p.name}
                multi
                title={p.name}
                detail={describeLock({ id: '', ...p })}
                selected={rules.lockTimes.some((l) => l.name === p.name)}
                onPress={() => toggleLock(p)}
              />
            ))}
            <Actions>
              <Button label="Next" onPress={next} />
            </Actions>
          </Block>
        )}

        {step === 'strictness' && (
          <Block title="How strict?">
            {(
              [
                ['nudge', 'Nudge', 'Changes apply at once. The blocked screen offers "1 more minute", three times a day.'],
                ['standard', 'Standard', 'Making things easier waits until midnight. One 10-minute emergency unlock a day.'],
                [
                  'strict',
                  'Strict (7 days)',
                  `No unlocks, apps can't come off the list, and any easing waits 24 hours. ${STRICT_EARLY_TEXT} ${phoneOffSwitch(Platform.OS)}`,
                ],
              ] as [Strictness, string, string][]
            ).map(([v, label, hint]) => (
              <OptionRow key={v} title={label} detail={hint} selected={rules.strictness === v} onPress={() => set({ strictness: v })} />
            ))}
            <Actions>
              <Button label="Next" onPress={next} />
            </Actions>
          </Block>
        )}

        {step === 'done' && (
          <Block title="Ready">
            <Glass style={{ gap: space.sm }}>
              <Summary label="Blocked" value={countLabel(rules.blocked)} />
              <Summary label="Always allowed" value={countLabel(rules.allowed)} />
              <Summary label="Daily limit" value={rules.dailyLimitMin === null ? 'None' : formatMin(rules.dailyLimitMin)} />
              <Summary label="Lock times" value={rules.lockTimes.length ? rules.lockTimes.map(describeLock).join('\n') : 'None'} />
              <Summary
                label="Earning"
                value={[...ladderText(rules, 3, ex, EXERCISES[ex].unit).split(' · '), `Up to ${formatMin(rules.earning.dailyCapMin)} a day`].join('\n')}
              />
              <Summary label="Strictness" value={rules.strictness[0].toUpperCase() + rules.strictness.slice(1)} />
            </Glass>
            <Actions>
              <Button label={finishing ? 'Turning on…' : 'Turn on'} size="lg" disabled={finishing} onPress={turnOn} />
            </Actions>
          </Block>
        )}
      </ScrollView>
      <FixedHeader onHeight={setRoom} raised={raised}>
        <View style={{ gap: space.sm }}>
          <View style={styles.header}>
            <BackPill label={STEPS.indexOf(step) === 0 || reconnect ? 'Close' : '‹ Back'} onPress={back} />
            {!reconnect && <Label tone="muted">{`${STEPS.indexOf(step) + 1} of ${STEPS.length}`}</Label>}
          </View>
          {!reconnect && <ProgressBar value={(STEPS.indexOf(step) + 1) / STEPS.length} />}
        </View>
      </FixedHeader>
      <StrictConfirm
        open={confirming}
        days={strictDays}
        onDays={setStrictDays}
        endsFor={(n) => formatDate(deviceZone, turnOnRules(rules, screenTimeNow(), true, n).strictUntil ?? screenTimeNow())}
        onStart={() => finish(true)}
        onWithout={() => finish(false)}
        onClose={closeConfirm}
      />
    </View>
  );
}

/** One step: its title and pieces appear top to bottom. */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ flexGrow: 1 }}>
      <Stagger key={title} gap={space.lg}>
        <Display size={type.headline}>{title}</Display>
        {children}
      </Stagger>
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summary}>
      <Body size={type.note} tone="muted" style={{ width: 110 }}>
        {label}
      </Body>
      <Body size={type.note} style={{ flex: 1 }}>
        {value}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  summary: { flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
});
