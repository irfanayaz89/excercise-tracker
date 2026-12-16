import { useEffect, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { haptic } from '@/ui/haptics';
import { space, type } from '@/ui/theme';

/**
 * Living light's small pieces for the exercise screen and its set-up guide: round glass buttons
 * with line icons, a segmented choice, the four step bars, and a sheet that rises from the bottom.
 */

/** Whether the app is in front: the animation stops in the background. */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

export type IconName = 'history' | 'options' | 'expand' | 'close';

function Icon({ name, color = orb.ink }: { name: IconName; color?: string }) {
  const p = { stroke: color, strokeWidth: 1.6, strokeLinecap: 'round' as const, fill: 'none' };
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20">
      {name === 'history' && (
        <>
          <Path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6" {...p} />
          <Path d="M3.2 3.6v2.6h2.6" {...p} strokeLinejoin="round" />
          <Path d="M10 6.5V10l2.4 1.6" {...p} strokeLinejoin="round" />
        </>
      )}
      {name === 'options' && (
        <>
          <Line x1={3} y1={6} x2={17} y2={6} {...p} />
          <Line x1={3} y1={14} x2={17} y2={14} {...p} />
          <Circle cx={7} cy={6} r={2} fill={orb.bg} stroke={color} strokeWidth={1.6} />
          <Circle cx={13} cy={14} r={2} fill={orb.bg} stroke={color} strokeWidth={1.6} />
        </>
      )}
      {name === 'expand' && (
        <>
          <Path d="M4 8V4h4M16 8V4h-4M4 12v4h4M16 12v4h-4" {...p} strokeLinejoin="round" />
        </>
      )}
      {name === 'close' && (
        <>
          <Line x1={5} y1={5} x2={15} y2={15} {...p} />
          <Line x1={15} y1={5} x2={5} y2={15} {...p} />
        </>
      )}
    </Svg>
  );
}

/** A round glass button with an icon: 44 pt, the smallest comfortable tap. */
export function IconButton({ icon, label, hint, onPress, style }: { icon: IconName; label: string; hint?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={4}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.round, pressed && { opacity: 0.7 }, style]}
    >
      <Icon name={icon} />
    </Pressable>
  );
}

/** A small phone drawn the way it stands, for the orientation choice. */
function PhoneGlyph({ land, on }: { land: boolean; on: boolean }) {
  const c = on ? orb.acc : orb.muted;
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18">
      {land ? <Rect x={1.5} y={5} width={15} height={8} rx={2} stroke={c} strokeWidth={1.4} fill="none" /> : <Rect x={5} y={1.5} width={8} height={15} rx={2} stroke={c} strokeWidth={1.4} fill="none" />}
    </Svg>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: string;
  /** What a screen reader says, when the label alone is too short. */
  a11y?: string;
  phone?: 'landscape' | 'portrait';
}

/** One choice of two or three, as a row of segments; the chosen one is lit. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: SegOption<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.a11y ?? o.label}
            onPress={() => {
              if (on) return;
              haptic.select();
              onChange(o.value);
            }}
            style={({ pressed }) => [styles.segItem, on && styles.segOn, pressed && !on && { opacity: 0.7 }]}
          >
            {o.phone && <PhoneGlyph land={o.phone === 'landscape'} on={on} />}
            <Text style={[styles.segText, on && { color: orb.acc }]} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A line of text where a choice would be, when there is only one way (pull-ups stand in portrait). */
export function OnlyWay({ text }: { text: string }) {
  return (
    <View style={[styles.seg, styles.only]} accessible accessibilityLabel={text}>
      <PhoneGlyph land={false} on />
      <Text style={[styles.segText, { color: orb.ink2 }]} maxFontSizeMultiplier={1.4}>
        {text}
      </Text>
    </View>
  );
}

/** The four steps as bars: done ones dim teal, the current one lit. Each is a 44 pt tap that jumps to it. */
export function StepBars({ count, step, titles, onPick }: { count: number; step: number; titles: string[]; onPick: (i: number) => void }) {
  return (
    <View style={styles.bars}>
      {Array.from({ length: count }, (_, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`Step ${i + 1} of ${count}: ${titles[i] ?? ''}`}
          accessibilityState={{ selected: i === step }}
          onPress={() => {
            if (i !== step) haptic.select();
            onPick(i);
          }}
          style={styles.barHit}
        >
          <View style={[styles.bar, { backgroundColor: i === step ? orb.acc : i < step ? '#2E6F68' : 'rgba(207,230,242,0.16)' }]} />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * A sheet that rises from the bottom over a dimmed screen. Tapping the dim, Done, or the Android
 * back button closes it. Its content scrolls when it is taller than most of the screen.
 */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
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
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open && (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, styles.dim]}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(260)}
            exiting={SlideOutDown.duration(180)}
            style={[styles.sheet, { maxHeight: height * 0.86, paddingBottom: Math.max(insets.bottom, space.lg) }]}
            accessibilityViewIsModal
          >
            <View style={styles.grip} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
                {title}
              </Text>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose} style={styles.done}>
                <Text style={styles.doneText} maxFontSizeMultiplier={1.3}>
                  Done
                </Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

/** A small heading inside a sheet or above a choice. */
export function Heading({ children }: { children: string }) {
  return (
    <Text style={styles.heading} maxFontSizeMultiplier={1.4}>
      {children}
    </Text>
  );
}

/** A tappable row: a title, a quieter line under it, and a chevron. */
export function Row({ title, sub, onPress, hint }: { title: string; sub?: string; onPress: () => void; hint?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}. ${sub}` : title}
      accessibilityHint={hint}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} maxFontSizeMultiplier={1.4}>
          {title}
        </Text>
        {sub ? (
          <Text style={styles.rowSub} maxFontSizeMultiplier={1.4}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Text style={styles.chev} importantForAccessibility="no">
        ›
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,16,24,0.6)',
    borderWidth: 1,
    borderColor: orb.line2,
  },
  seg: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundColor: 'rgba(10,16,24,0.5)',
  },
  only: { minHeight: 52, alignItems: 'center', paddingHorizontal: space.lg, gap: space.sm },
  segItem: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: space.sm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segOn: { backgroundColor: '#121924', borderColor: '#26313C' },
  segText: { fontFamily: geist.regular, fontSize: type.note, color: orb.muted, flexShrink: 1 },
  bars: { flexDirection: 'row', gap: 6 },
  barHit: { flex: 1, height: 44, justifyContent: 'center' },
  bar: { height: 4, borderRadius: 2 },
  dim: { backgroundColor: 'rgba(2,3,7,0.62)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxWidth: 560,
    alignSelf: 'center',
    width: '100%',
    backgroundColor: '#0B1018',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: orb.line2,
    borderBottomWidth: 0,
  },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(207,230,242,0.2)', marginTop: space.sm },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm, gap: space.md },
  sheetTitle: { fontFamily: geist.light, fontSize: type.title, color: orb.ink, flexShrink: 1 },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.xs },
  doneText: { fontFamily: geist.medium, fontSize: type.detail, color: orb.acc },
  sheetBody: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.xl },
  heading: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
  rowTitle: { fontFamily: geist.regular, fontSize: type.detail, color: orb.ink },
  rowSub: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  chev: { fontFamily: geist.light, fontSize: 24, color: orb.muted },
});
