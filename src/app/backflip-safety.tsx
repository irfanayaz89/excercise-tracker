import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BACKFLIP_BLOCKERS, SAFETY_LABELS } from '@/features/onboarding/safety';
import { GlowScroll } from '@/features/today/Surfaces';
import { FLIPS_EARNING_PER_DAY } from '@/screentime/earn';
import { FLIP_PUSHUPS } from '@/screentime/rules';
import { BACKFLIP_SAFETY_VERSION, useSettings } from '@/storage/settings';
import { OptionRow } from '@/ui/OptionRow';
import { Body, Button, Display, Label } from '@/ui/primitives';
import { BackPill, useTopPad } from '@/ui/StepChrome';
import { space, type } from '@/ui/theme';

/** What the user confirms before backflips are offered. Each one must be ticked. */
const CHECKS = [
  { key: 'adult', title: 'I’m 18 or older', detail: 'Backflips aren’t offered to anyone younger.' },
  {
    key: 'can',
    title: 'I can already land a standing backflip',
    detail: 'Trueline counts flips you can already do. It doesn’t teach them, so don’t learn one here.',
  },
  { key: 'soft', title: 'On a soft mat or grass, with a spotter', detail: 'Never on concrete, a hard floor or alone.' },
  { key: 'fresh', title: 'I’ll stop when I’m tired or it hurts', detail: 'Sloppy landings come first; they are the time to stop.' },
  {
    key: 'risk',
    title: 'I flip at my own risk',
    detail: 'Trueline can’t see the floor or stop a fall. Screen time is never a reason to try a flip.',
  },
] as const;

/**
 * The safety check before backflips are turned on (from Settings). A missed backflip can land on the
 * head and neck, so it's never on by default, never offered to anyone whose health answers rule it
 * out, and only on once every line here is ticked.
 */
export default function BackflipSafety() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const [s, update] = useSettings();
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const blockers = s.safety.filter((f) => BACKFLIP_BLOCKERS.includes(f));
  const all = CHECKS.every((c) => ticked.has(c.key));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: insets.bottom + space.huge }]}
      header={
        <View style={styles.header}>
          <BackPill label="‹ Back" onPress={close} />
        </View>
      }
    >
      <Display size={type.headline}>Before you turn on backflips</Display>
      <Body tone="muted">
        A missed backflip can land you on your head or neck. This is for experienced athletes only. A clean landing earns as much as{' '}
        {FLIP_PUSHUPS} push-ups, and only {FLIPS_EARNING_PER_DAY} flips a day earn screen time. Never try a flip you can’t already do.
      </Body>

      {blockers.length > 0 ? (
        <View style={styles.block}>
          <Label>Not for you right now</Label>
          <Body>
            {`You told Trueline about: ${blockers.map((f) => SAFETY_LABELS[f].toLowerCase()).join('; ')}. Backflips stay off. You can change your health answers under Your goal and plan.`}
          </Body>
          <Button label="Back to Settings" variant="ghost" onPress={close} />
        </View>
      ) : (
        <>
          <View style={styles.list}>
            {CHECKS.map((c) => (
              <OptionRow
                key={c.key}
                multi
                title={c.title}
                detail={c.detail}
                selected={ticked.has(c.key)}
                onPress={() =>
                  setTicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(c.key)) next.delete(c.key);
                    else next.add(c.key);
                    return next;
                  })
                }
              />
            ))}
          </View>
          <Button
            label="Turn on backflips"
            size="lg"
            disabled={!all}
            onPress={() => {
              update({ backflip: { ...s.backflip, enabled: true, safetyAcceptedAt: Date.now(), safetyVersion: BACKFLIP_SAFETY_VERSION } });
              close();
            }}
          />
        </>
      )}
    </GlowScroll>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  list: { gap: space.md },
  block: { gap: space.md },
});
