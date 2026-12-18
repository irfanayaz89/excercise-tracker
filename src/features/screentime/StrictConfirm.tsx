import { useEffect } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { phoneOffSwitch, STRICT_EARLY_TEXT } from '@/screentime/rules';
import { Glass } from '@/features/today/Surfaces';
import { usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';

/**
 * Asked when setup's Turn on would start Strict (the Committed plan, or Strict picked in setup):
 * Strict can't be undone with a tap, so it never starts without a yes. It says when it ends, what
 * it stops, that exercise still earns time, and the ways out. A first try can be 3 days instead of
 * the week (the Strictness pane offers more lengths later). "Without Strict" keeps the rest of
 * the plan at Standard; tapping the dim (or Android's back) goes back to Ready with nothing on.
 */
/** How long Strict runs when it's started from setup. */
export const STRICT_TRIALS = [3, 7] as const;
export type StrictTrial = (typeof STRICT_TRIALS)[number];

export function StrictConfirm({
  open,
  days,
  onDays,
  endsFor,
  onStart,
  onWithout,
  onClose,
}: {
  open: boolean;
  days: StrictTrial;
  onDays: (d: StrictTrial) => void;
  /** "Thu 24 Dec": when Strict would end for this many days. */
  endsFor: (days: number) => string;
  onStart: () => void;
  onWithout: () => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);
  const points: [string, string][] = [
    ['No unlocks, and apps can’t come off the list.', c.cue],
    ['Making things easier waits 24 hours.', c.cue],
    ['You can still earn time with exercise, as usual.', c.good],
  ];
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open && (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrimStrong }]}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Back, nothing turned on" onPress={onClose} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(260)}
            exiting={SlideOutDown.duration(180)}
            accessibilityViewIsModal
            style={[
              styles.sheet,
              { backgroundColor: c.raised, borderColor: c.line, maxHeight: height * 0.9, paddingBottom: Math.max(insets.bottom, space.lg) },
            ]}
          >
            <View style={[styles.grip, { backgroundColor: c.line }]} />
            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} bounces={false}>
              <Display size={type.displayS} accessibilityRole="header">{`Start Strict until ${endsFor(days)}?`}</Display>
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="How long Strict lasts">
                {STRICT_TRIALS.map((n) => (
                  <Chip key={n} label={n === 7 ? '7 days' : `${n} days to try`} selected={days === n} onPress={() => onDays(n)} />
                ))}
              </View>
              <View style={{ gap: space.sm }}>
                {points.map(([text, dot]) => (
                  <View key={text} style={styles.point}>
                    <View style={[styles.dot, { backgroundColor: dot }]} />
                    <Body tone="chalk2" size={type.detail} style={{ flex: 1 }}>
                      {text}
                    </Body>
                  </View>
                ))}
              </View>
              <Glass style={{ padding: space.md, gap: space.xs }}>
                <Strong size={type.note}>Ways out</Strong>
                <Body tone="chalk2" size={type.note}>
                  {`${STRICT_EARLY_TEXT} ${phoneOffSwitch(Platform.OS)}`}
                  {Platform.OS === 'ios' ? ' To make that harder, ask a friend to set a Screen Time passcode on this iPhone.' : ''}
                </Body>
              </Glass>
              <View style={{ gap: space.sm, marginTop: space.xs }}>
                <Button label="Start Strict" size="lg" onPress={onStart} buzz={false} />
                <Button label="Turn on without Strict" variant="ghost" onPress={onWithout} buzz={false} />
              </View>
            </ScrollView>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: space.sm },
  body: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.sm, gap: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: -space.xs },
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
});
