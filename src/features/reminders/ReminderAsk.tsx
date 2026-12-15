import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { DotTime, useTime } from '@/features/living/dots';
import { LightField } from '@/features/living/LightField';
import { DotLock, LOCK_CARD_Y, LOCK_CLOCK_Y, lockPhase } from '@/features/living/remindDots';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { Glow } from '@/features/today/Surfaces';
import { useSettings } from '@/storage/settings';
import { haptic } from '@/ui/haptics';
import { usePalette } from '@/ui/palette';
import { Button } from '@/ui/primitives';
import { useBottomPad, useTopPad } from '@/ui/StepChrome';
import { font, space, themeName, type } from '@/ui/theme';
import { allowReminders, reminderAccess, syncReminders } from './reminders';
import { hourText, REMINDER_HOURS } from './useReminders';

const LIVING = themeName === 'living';

type Step = 'ask' | 'on' | 'off';

/** Where the light sits for each time on offer: warm in the morning, high at noon, cool at night. */
const MOOD: Record<number, { spot: number; low: number; tint: { dawn?: number; cool?: number; glow?: number } }> = {
  7: { spot: 0.62, low: 0, tint: { dawn: 0.6, glow: 0.08 } },
  12: { spot: 0.9, low: 0, tint: { dawn: 0.1, glow: 0.2 } },
  18: { spot: 0.76, low: 0, tint: { dawn: 0.28 } },
  20: { spot: 0.8, low: 0.25, tint: { cool: 0.4 } },
};

/** The time as the lock screen's clock shows it: "6:00", or "18:00" where the phone uses a 24-hour clock. */
function clockText(hour: number): string {
  const twentyFour = !/[^\d\s:.]/.test(hourText(13));
  return `${twentyFour ? hour : hour % 12 || 12}:00`;
}

/**
 * Reminders, asked properly: what they are and when they come, a time to pick, then the phone's own
 * prompt. If the phone has blocked notifications already (the prompt can't appear again), the screen
 * says so and opens the phone's Settings instead. Opened from Today once a few sets are saved, and
 * from Settings the first time reminders are switched on.
 */
export function ReminderAsk() {
  const [settings, update] = useSettings();
  const [hour, setHour] = useState(REMINDER_HOURS.includes(settings.reminders.hour) ? settings.reminders.hour : 18);
  const [step, setStep] = useState<Step>('ask');
  const [busy, setBusy] = useState(false);
  const reduce = useReducedMotion();
  const hold = useSharedValue(0);
  const dim = useSharedValue(0);
  const warm = useSharedValue(0);

  // Opening it is the offer: Today won't bring it up again, whatever the answer.
  useEffect(() => {
    if (!settings.reminderOffered) update({ reminderOffered: true });
    void reminderAccess().then((a) => a === 'blocked' && setStep('off'));
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    hold.set(withTiming(step === 'ask' ? 0 : 1, { duration: reduce ? 0 : 500 }));
    dim.set(withTiming(step === 'off' ? 1 : 0, { duration: reduce ? 0 : 500 }));
  }, [step, reduce, hold, dim]);

  const turnOn = () => {
    update({ reminders: { ...settings.reminders, on: true, hour, minute: 0 }, reminderOffered: true });
    void syncReminders();
    haptic.success();
    if (!reduce) warm.set(withSequence(withTiming(0.8, { duration: 400 }), withTiming(0, { duration: 2200, easing: Easing.out(Easing.quad) })));
    setStep('on');
  };

  // Back from the phone's Settings with notifications allowed: they're on, no second tap needed.
  useEffect(() => {
    if (step !== 'off') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reminderAccess().then((a) => a === 'granted' && turnOn());
    });
    return () => sub.remove();
  });

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const go = async () => {
    if (step === 'on') return close();
    if (step === 'off') return void Linking.openSettings();
    setBusy(true);
    const ok = await allowReminders();
    setBusy(false);
    if (ok) turnOn();
    else {
      haptic.warning();
      setStep('off');
    }
  };

  const when = hourText(hour);
  const copy: Record<Step, { title: string; body: string; go: string; later?: string }> = {
    ask: {
      title: 'One reminder, only on days you skip',
      body: "If you haven't done a set by the time you pick, you get one nudge. Trained already? Nothing comes.",
      go: 'Turn on reminders',
      later: 'Not now',
    },
    on: { title: 'Reminders are on', body: `Next one at ${when}, on a day you haven't trained. You can change the time in Settings.`, go: 'Done' },
    off: {
      title: 'Notifications are off for Trueline',
      body: "Your phone is set to block them, so Trueline can't ask again. Turn them on in Settings, under Notifications.",
      go: 'Open Settings',
      later: 'Not now',
    },
  };
  const c = copy[step];
  const mood = MOOD[hour] ?? MOOD[18];

  const body = (
    <Page
      step={step}
      hour={hour}
      onHour={(h) => {
        if (h === hour) return;
        haptic.select();
        setHour(h);
      }}
      title={c.title}
      text={c.body}
      goLabel={c.go}
      laterLabel={c.later}
      busy={busy}
      onGo={() => void go()}
      onClose={close}
      hold={hold}
      dim={dim}
    />
  );

  if (!LIVING) return body;
  return (
    <View style={{ flex: 1, backgroundColor: orb.bg }}>
      <LightField active spot={mood.spot} low={step === 'off' ? 0.6 : mood.low} tint={mood.tint} warm={warm} />
      <DotTime active>{body}</DotTime>
    </View>
  );
}

function Page({
  step,
  hour,
  onHour,
  title,
  text,
  goLabel,
  laterLabel,
  busy,
  onGo,
  onClose,
  hold,
  dim,
}: {
  step: Step;
  hour: number;
  onHour: (h: number) => void;
  title: string;
  text: string;
  goLabel: string;
  laterLabel?: string;
  busy: boolean;
  onGo: () => void;
  onClose: () => void;
  hold: SharedValue<number>;
  dim: SharedValue<number>;
}) {
  const p = usePalette();
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 520);
  const cardW = Math.min(268, w - 48);
  const [cardH, setCardH] = useState(96);
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={[styles.fill, !LIVING && { backgroundColor: p.ground }]}>
      {!LIVING && <Glow />}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: topPad, paddingBottom: bottomPad + space.sm }]} bounces={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not now"
          onPress={onClose}
          hitSlop={8}
          style={[styles.close, LIVING ? styles.closeLiving : { backgroundColor: p.glass, borderColor: p.glassLine }]}
        >
          <View style={[styles.cross, { backgroundColor: LIVING ? orb.ink : p.chalk, transform: [{ rotate: '45deg' }] }]} />
          <View style={[styles.cross, { backgroundColor: LIVING ? orb.ink : p.chalk, transform: [{ rotate: '-45deg' }] }]} />
        </Pressable>

        <View style={[styles.hero, { width: w }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {LIVING ? (
            <DotLock width={w} height={HERO_H} clock={clockText(hour)} cardW={cardW} cardH={cardH} hold={hold} dim={dim} />
          ) : (
            <Text style={[styles.gClock, { color: p.chalk }]}>{clockText(hour)}</Text>
          )}
          <Text style={[styles.date, { color: LIVING ? 'rgba(207,230,242,0.62)' : p.muted }]}>{date}</Text>
          <Notice width={cardW} when={step === 'on' ? hourText(hour) : 'now'} hold={hold} dim={dim} onHeight={setCardH} left={(w - cardW) / 2} />
        </View>

        <Animated.View key={step} entering={FadeIn.duration(320)} style={styles.copy}>
          <Text style={[styles.title, !LIVING && { color: p.chalk, fontFamily: font.bodySemi, fontSize: type.displayM }]} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
            {title}
          </Text>
          <Text style={[styles.body, !LIVING && { color: p.chalk2 }]} maxFontSizeMultiplier={1.5}>
            {text}
          </Text>
          {step === 'ask' && (
            <>
              <Text style={[styles.label, !LIVING && { color: p.muted }]}>Remind me at</Text>
              <TimeSwitch value={hour} onChange={onHour} />
            </>
          )}
          {LIVING ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy }}
              disabled={busy}
              onPress={() => {
                haptic.tap();
                onGo();
              }}
              style={({ pressed }) => [styles.pale, pressed && { transform: [{ scale: 0.985 }], opacity: 0.9 }]}
            >
              <Text style={styles.paleText} maxFontSizeMultiplier={1.3}>
                {goLabel}
              </Text>
            </Pressable>
          ) : (
            <Button label={goLabel} size="lg" disabled={busy} onPress={onGo} buzz />
          )}
          {laterLabel && (
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.later} hitSlop={4}>
              <Text style={[styles.laterText, !LIVING && { color: p.chalk2 }]}>{laterLabel}</Text>
            </Pressable>
          )}
          {step === 'ask' && <Text style={[styles.fine, !LIVING && { color: p.muted }]}>Planned on your phone. Nothing is sent to us.</Text>}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const HERO_H = 268;

/** The reminder as it shows on a lock screen, over the dots that gather into it (Living) or simply there (Graphite). */
function Notice({
  width,
  left,
  when,
  hold,
  dim,
  onHeight,
}: {
  width: number;
  left: number;
  when: string;
  hold: SharedValue<number>;
  dim: SharedValue<number>;
  onHeight: (h: number) => void;
}) {
  const p = usePalette();
  const t = useTime();
  const reduce = useReducedMotion();
  const look = useAnimatedStyle(() => {
    const { card } = reduce ? { card: 1 } : lockPhase(t.value, hold.value);
    return { opacity: (LIVING ? card : 1) * (1 - 0.5 * dim.value), transform: [{ translateY: LIVING ? (1 - card) * -6 : 0 }, { scale: LIVING ? 0.97 + 0.03 * card : 1 }] };
  });
  return (
    <Animated.View
      entering={LIVING ? undefined : FadeInDown.duration(500)}
      onLayout={(e: LayoutChangeEvent) => onHeight(Math.round(e.nativeEvent.layout.height))}
      style={[styles.card, { width, left }, LIVING ? styles.cardLiving : { backgroundColor: p.raised, borderColor: p.glassLine }, look]}
    >
      <View style={[styles.icon, { borderColor: LIVING ? orb.accA(0.35) : p.glassLine }]}>
        <View style={[styles.iconBar, { backgroundColor: LIVING ? orb.acc : p.vial }]} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.cardHead}>
          <Text style={[styles.app, !LIVING && { color: p.chalk }]}>Trueline</Text>
          <Text style={[styles.when, !LIVING && { color: p.muted }]}>{when}</Text>
        </View>
        <Text style={[styles.cardTitle, !LIVING && { color: p.chalk }]}>Time for a set</Text>
        <Text style={[styles.cardBody, !LIVING && { color: p.chalk2 }]}>A set earns your apps back. A few minutes of reps is all it takes.</Text>
      </View>
    </Animated.View>
  );
}

/** The four times on offer, with a thumb that slides to the chosen one. */
function TimeSwitch({ value, onChange }: { value: number; onChange: (h: number) => void }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const cell = Math.max(0, (w - 8) / REMINDER_HOURS.length);
  const i = Math.max(0, REMINDER_HOURS.indexOf(value));
  const x = useSharedValue(0);
  useEffect(() => {
    x.set(reduce || x.get() === 0 ? i * cell : withTiming(i * cell, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [i, cell, reduce, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      style={[styles.track, LIVING ? styles.trackLiving : { backgroundColor: p.glass, borderColor: p.glassLine, borderRadius: 16 }]}
      accessibilityRole="radiogroup"
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
    >
      {w > 0 && <Animated.View style={[styles.thumb, { width: cell }, LIVING ? styles.thumbLiving : { backgroundColor: p.vial, borderRadius: 12 }, thumb]} />}
      {REMINDER_HOURS.map((h) => (
        <Pressable key={h} accessibilityRole="radio" accessibilityState={{ checked: h === value }} onPress={() => onChange(h)} style={styles.seg}>
          <Text style={[styles.segText, { color: h === value ? (LIVING ? orb.bg : p.vialInk) : LIVING ? orb.ink : p.chalk }]} maxFontSizeMultiplier={1.3}>
            {hourText(h)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: space.lg, alignItems: 'center' },
  close: { alignSelf: 'flex-end', width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  closeLiving: { borderColor: 'rgba(207,230,242,0.16)', backgroundColor: 'rgba(10,16,24,0.5)' },
  cross: { position: 'absolute', width: 16, height: 1.6, borderRadius: 1 },
  hero: { height: HERO_H, marginTop: space.xs },
  gClock: { position: 'absolute', top: LOCK_CLOCK_Y - 6, left: 0, right: 0, textAlign: 'center', fontFamily: font.bodySemi, fontSize: 64, lineHeight: 72, letterSpacing: -1 },
  date: { position: 'absolute', top: LOCK_CLOCK_Y + 70, left: 0, right: 0, textAlign: 'center', fontFamily: geist.regular, fontSize: type.note },
  card: { position: 'absolute', top: LOCK_CARD_Y, flexDirection: 'row', gap: 10, padding: 12, borderRadius: 20, borderWidth: 1 },
  cardLiving: { backgroundColor: 'rgba(22,30,40,0.86)', borderColor: 'rgba(207,230,242,0.14)' },
  icon: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, backgroundColor: '#05070E', alignItems: 'center', justifyContent: 'center' },
  iconBar: { width: 14, height: 3, borderRadius: 2 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  app: { fontFamily: geist.medium, fontSize: type.caption, color: orb.ink },
  when: { fontFamily: geist.regular, fontSize: type.small, color: orb.muted },
  cardTitle: { fontFamily: geist.medium, fontSize: type.caption, color: orb.ink, marginTop: 2 },
  cardBody: { fontFamily: geist.regular, fontSize: type.caption, lineHeight: 18, color: orb.ink2 },
  copy: { marginTop: 'auto', alignSelf: 'stretch', maxWidth: 520, paddingTop: space.lg },
  title: { fontFamily: geist.light, fontSize: 34, lineHeight: 38, letterSpacing: -0.6, color: orb.ink, marginBottom: space.sm },
  body: { fontFamily: geist.regular, fontSize: type.body, lineHeight: 23, color: orb.ink2, marginBottom: space.lg, maxWidth: 360 },
  label: { fontFamily: geist.regular, fontSize: type.note, color: orb.muted, marginBottom: space.sm },
  track: { flexDirection: 'row', borderWidth: 1, padding: 4, marginBottom: space.lg },
  trackLiving: { borderRadius: 999, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.5)' },
  thumb: { position: 'absolute', left: 4, top: 4, bottom: 4 },
  thumbLiving: { borderRadius: 999, backgroundColor: '#E6F0F2' },
  seg: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  segText: { fontFamily: geist.medium, fontSize: type.detail },
  pale: {
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: '#E6F0F2',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: orb.acc,
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  paleText: { fontFamily: geist.medium, fontSize: type.body, color: orb.bg },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: space.xs },
  laterText: { fontFamily: geist.regular, fontSize: type.detail, color: orb.ink2 },
  fine: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted, textAlign: 'center', marginTop: space.xs },
});
