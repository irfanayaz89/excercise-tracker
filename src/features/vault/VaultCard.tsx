import { formatClock } from '@/screentime/summary';
import { deviceZone } from '@/screentime/time';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LivingCard, living } from '@/features/living/LivingHome';
import { orb } from '@/features/onboarding/orb/theme';
import { Button } from '@/ui/primitives';
import { useTapGuard } from '@/ui/useTapGuard';
import { loadRun, type VaultRun } from './session';

/**
 * The Vault on the Focus tab (Living light): what it is, and once one is running, when it ends and
 * the way back to it. `locks` says whether it can lock the blocked apps (screen time is set up).
 */
export function VaultCard({ locks }: { locks: boolean }) {
  const guard = useTapGuard();
  const [run, setRun] = useState<VaultRun | null>(loadRun);
  const [now, setNow] = useState(() => Date.now());

  // Read again each time the tab shows, and keep the minutes left current while it does.
  useFocusEffect(
    useCallback(() => {
      setRun(loadRun());
      setNow(Date.now());
      const id = setInterval(() => {
        setRun(loadRun());
        setNow(Date.now());
      }, 15_000);
      return () => clearInterval(id);
    }, []),
  );

  const running = run && run.until > now ? run : null;
  const left = running ? Math.max(1, Math.ceil((running.until - now) / 60_000)) : 0;
  const until = running ? formatClock(deviceZone, running.until, now) : '';
  const lit = running ? Math.round(((now - running.startedAt) / (running.until - running.startedAt)) * DOTS) : 0;

  return (
    <LivingCard style={styles.card}>
      <View style={styles.head}>
        <Text style={living.title} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
          Vault
        </Text>
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: DOTS }, (_, i) => (
            <View key={i} style={[styles.dot, i < lit ? styles.dotLit : null]} />
          ))}
        </View>
      </View>
      <Text style={living.sub} maxFontSizeMultiplier={1.6}>
        {running
          ? `Running until ${until}, ${left} min left.${running.locked ? ' Your blocked apps stay locked till then.' : ''}`
          : locks
            ? 'Lay your phone face down for 25, 50 or 90 minutes of work, with a sound to settle into. Your blocked apps stay locked.'
            : 'Lay your phone face down for 25, 50 or 90 minutes of work, with a sound to settle into.'}
      </Text>
      <Button
        label={running ? 'Back to the vault' : 'Open the vault'}
        variant={running ? 'vial' : 'ghost'}
        onPress={guard(() => router.push('/vault'))}
      />
    </LivingCard>
  );
}

const DOTS = 12;

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(207,230,242,0.22)' },
  dotLit: { backgroundColor: orb.acc },
});
