import { router } from 'expo-router';
import { useBottomPad } from '@/ui/StepChrome';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glow } from '@/features/today/Surfaces';
import { Body, Button, Display } from '@/ui/primitives';
import { color, space, type } from '@/ui/theme';
import { TrueLine } from '@/ui/TrueLine';

/** A link that leads nowhere (an old or mistyped link): say so, and offer the way home. */
export default function NotFound() {
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomPad();
  return (
    <View style={[styles.page, { paddingTop: insets.top + space.huge, paddingBottom: bottomPad }]}>
      <Glow />
      <View style={{ gap: space.lg }}>
        <Display size={type.pageHero}>This page isn’t here</Display>
        <TrueLine noise={0.6} liveMs={1500} />
        <Body tone="muted">The link may be old. Your sets and screen time are fine.</Body>
      </View>
      <Button label="Go to Today" size="lg" onPress={() => router.replace('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'space-between', paddingHorizontal: space.xl, backgroundColor: color.ground },
});
