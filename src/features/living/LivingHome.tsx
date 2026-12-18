import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeInUp, FadeOut, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { EXERCISES } from '@/engine/exercises';
import type { WeekPoint, Share } from '@/features/today/todayStats';
import { geist, orb } from '@/features/onboarding/orb/theme';
import type { DayBudget } from '@/screentime/summary';
import type { DayDial } from '@/features/today/dayDial';
import { formatMin } from '@/screentime/summary';
import { haptic } from '@/ui/haptics';
import { space, type } from '@/ui/theme';
import { DotDial, DotFlow, dialLabelR, DotMatrix, DotRing, RING_COLORS } from './dots';

/**
 * Living light's pieces of Today. The data and wording are Today's own (src/app/(tabs)/index.tsx);
 * these only draw it the Living way: dark glass over the moving light, thin numbers, and dots.
 */

/** A pane of dark glass the light shows through. */
export function LivingCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** The inner width of a card, measured, for pictures that need a size in points. */
export function useInnerWidth(): [number, (e: LayoutChangeEvent) => void] {
  const { width } = useWindowDimensions();
  const [w, setW] = useState(Math.min(512, width - 2 * space.xl) - 2 * CARD_PAD);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

// ─── the hero ────────────────────────────────────────────────────────────────────────────────────

/** "2h 14m" with small units, for the clock's number. */
function hm(min: number): { n: string; u: string }[] {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return [{ n: String(m), u: 'min' }];
  const h = Math.floor(m / 60);
  return m % 60 ? [{ n: String(h), u: 'h' }, { n: String(m % 60), u: 'm' }] : [{ n: String(h), u: 'h' }];
}

/** The hours written round the dial, at midnight, 06, noon and 18. */
const HOURS = [
  { t: '00', a: 0 },
  { t: '06', a: 0.25 },
  { t: '12', a: 0.5 },
  { t: '18', a: 0.75 },
];

/**
 * Today's screen time on a 24-hour dial: lock times amber round it, a hand at now, the minutes
 * left in the middle, a key under it, and a line on when the apps open or lock next.
 */
export function ClockHero({ budget, dial, burst }: { budget: DayBudget; dial: DayDial; burst: SharedValue<number> }) {
  const { width } = useWindowDimensions();
  const size = Math.min(300, width - 2 * space.xl);
  const lr = dialLabelR(size);
  const inner = size * 0.52;
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: size, height: size }}>
        <DotDial size={size} nowF={dial.nowF} locks={dial.locks} burst={burst} />
        {HOURS.map((h) => {
          const a = -Math.PI / 2 + h.a * Math.PI * 2;
          return (
            <Text
              key={h.t}
              style={[styles.hour, { left: size / 2 + Math.cos(a) * lr - 14, top: size / 2 + Math.sin(a) * lr - 8 }]}
              maxFontSizeMultiplier={1}
            >
              {h.t}
            </Text>
          );
        })}
        <View style={[styles.mid, { left: (size - inner) / 2, top: (size - inner) / 2, width: inner, height: inner }]} pointerEvents="none">
          <Text style={styles.big} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>
            {hm(budget.left).map((p, i) => (
              <Text key={i}>
                {i > 0 ? ' ' : ''}
                {p.n}
                <Text style={styles.unit}>{p.u}</Text>
              </Text>
            ))}
          </Text>
          <Text style={styles.midSub} maxFontSizeMultiplier={1.2} numberOfLines={2}>
            {dial.sub}
          </Text>
        </View>
      </View>
      <View style={styles.key}>
        <KeyChip color={orb.acc} label="Open" />
        {dial.names.length > 0 && <KeyChip color={orb.warn} label={`Locked: ${dial.names.join(', ')}`} />}
        <KeyChip color={orb.ink} label="Now" />
      </View>
      <Text style={styles.dialLine} maxFontSizeMultiplier={1.3}>
        {dial.line}
      </Text>
    </View>
  );
}

/** One entry of the dial's key: a coloured dot and what it means. */
function KeyChip({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.chip}>
      <View style={[styles.chipDot, { backgroundColor: color }]} />
      <Text style={styles.chipText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * The earn moment: when time earned today has gone up since Today was last on screen (a set was
 * just done), the light warms, dots fly into the clock and a note says how much. Returns the
 * values the light and the clock read, and the note.
 */
export function useEarnMoment(earnedMin: number, day: number | string, focused: boolean) {
  const reduce = useReducedMotion();
  const warm = useSharedValue(0);
  const burst = useSharedValue(2);
  const seen = useRef<{ day: number | string; earned: number } | null>(null);
  const [note, setNote] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    if (!focused) return;
    const s = seen.current;
    seen.current = { day, earned: earnedMin };
    if (!s || s.day !== day || earnedMin < s.earned + 0.5) return;
    const gained = earnedMin - s.earned;
    haptic.success();
    setNote({ id: Date.now(), text: `+${formatMin(gained)} earned` });
    if (reduce) return;
    warm.value = 1;
    warm.value = withTiming(0, { duration: 2400, easing: Easing.out(Easing.quad) });
    burst.value = 0;
    burst.value = withTiming(2, { duration: 2000, easing: Easing.linear });
  }, [earnedMin, day, focused, reduce, warm, burst]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 1800);
    return () => clearTimeout(t);
  }, [note]);
  return { warm, burst, note };
}

/** A small pill that drops in under the header with what was just earned. */
export function EarnNote({ note, top }: { note: { id: number; text: string } | null; top: number }) {
  if (!note) return null;
  return (
    <Animated.View key={note.id} entering={FadeInUp.duration(300)} exiting={FadeOut.duration(300)} pointerEvents="none" style={[styles.toast, { top }]} accessibilityLiveRegion="polite">
      <Text style={styles.toastText} maxFontSizeMultiplier={1.3}>
        {note.text}
      </Text>
    </Animated.View>
  );
}

// ─── tiles ───────────────────────────────────────────────────────────────────────────────────────

/** A tall action tile: the pale lit one (Start) or dark glass, a mark at the top, title and line at the bottom. */
export function LivingTile({
  title,
  sub,
  label,
  badge,
  mark,
  onPress,
  main,
}: {
  title: string;
  sub: string;
  label: string;
  badge?: string;
  mark: ReactNode;
  onPress: () => void;
  main?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.tile, main ? styles.tileMain : styles.card, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={styles.tileTop}>
        {mark}
        {badge && (
          <View style={[styles.badge, main && { backgroundColor: 'rgba(5,7,14,0.08)' }]}>
            <Text style={[styles.badgeText, main && { color: orb.bg }]} maxFontSizeMultiplier={1.3}>
              {badge}
            </Text>
          </View>
        )}
      </View>
      <View>
        <Text style={[styles.tileTitle, main && { color: orb.bg }]} maxFontSizeMultiplier={1.3} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.tileSub, main && { color: 'rgba(5,7,14,0.62)' }]} maxFontSizeMultiplier={1.3} numberOfLines={2}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
}

/** A stat card: what it is, a thin number, and a small note. */
export function LivingStat({ label, value, unit, note, accent }: { label: string; value: string; unit?: string; note: string; accent?: boolean }) {
  return (
    <View style={[styles.card, styles.stat]} accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}, ${note}`}>
      <Text style={styles.statLabel} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.statValue, accent && { color: orb.acc }]} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {unit ? <Text style={styles.statUnit}>{` ${unit}`}</Text> : null}
      </Text>
      <Text style={styles.statNote} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {note}
      </Text>
    </View>
  );
}

// ─── cards ───────────────────────────────────────────────────────────────────────────────────────

/** A small two-way switch on a card ("Screen" or "Reps"). */
export function MiniSwitch<K extends string>({ value, options, onChange, label }: { value: K; options: [K, string][]; onChange: (k: K) => void; label: string }) {
  return (
    <View style={styles.mini} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([k, text]) => (
        <Pressable
          key={k}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === k }}
          onPress={() => {
            if (value !== k) haptic.select();
            onChange(k);
          }}
          style={[styles.miniBtn, value === k && { backgroundColor: orb.ink }]}
        >
          <Text style={[styles.miniText, value === k && { color: orb.bg }]} maxFontSizeMultiplier={1.3}>
            {text}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The last seven days as dot-matrix columns, the day letters under them. */
export function WeekMatrix({ points, label }: { points: WeekPoint[]; label: string }) {
  const [w, onLayout] = useInnerWidth();
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label} style={{ marginTop: space.md }}>
      <DotMatrix width={w} height={130} values={points.map((p) => p.value)} />
      <View style={styles.days}>
        {points.map((p, i) => (
          <Text key={i} style={[styles.dayText, p.today && { color: orb.ink }]} maxFontSizeMultiplier={1.3}>
            {p.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The day as a dotted line with the hours under it. */
export function DayLine({ dayStart, dayEnd, now, sets, locks, label }: { dayStart: number; dayEnd: number; now: number; sets: number[]; locks: [number, number][]; label: string }) {
  const [w, onLayout] = useInnerWidth();
  const hours = [0, 0.25, 0.5, 0.75, 1].map((f) => String(new Date(dayStart + (dayEnd - dayStart) * f).getHours()).padStart(2, '0'));
  if (dayEnd - dayStart >= 86_000_000 && hours[4] === '00') hours[4] = '24';
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label} style={{ marginTop: space.lg }}>
      <DotFlow width={w} dayStart={dayStart} dayEnd={dayEnd} now={now} sets={sets} locks={locks} />
      <View style={styles.hours}>
        {hours.map((h, i) => (
          <Text key={i} style={styles.hourText} maxFontSizeMultiplier={1.3}>
            {h}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Sets by exercise: the turning ring beside a legend with each exercise's sets. */
export function SetsRing({ shares }: { shares: Share[] }) {
  return (
    <View style={styles.ringWrap}>
      <View accessible accessibilityRole="image" accessibilityLabel={shares.length ? `Sets this week: ${shares.map((s) => `${EXERCISES[s.exercise].label} ${s.sets}`).join(', ')}` : 'No sets this week yet'}>
        <DotRing size={132} parts={shares.map((s) => s.sets)} />
      </View>
      <View style={styles.leg}>
        {shares.length ? (
          shares.map((s, i) => (
            <View key={s.exercise} style={styles.legRow}>
              <View style={[styles.legDot, { backgroundColor: RING_COLORS[i % RING_COLORS.length] }]} />
              <Text style={styles.legText} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                {EXERCISES[s.exercise].label}
              </Text>
              <Text style={styles.legCount} maxFontSizeMultiplier={1.3}>
                {s.sets}
              </Text>
            </View>
          ))
        ) : (
          <Text style={styles.sub} maxFontSizeMultiplier={1.3}>
            No sets this week yet. Your first one lights the ring.
          </Text>
        )}
      </View>
    </View>
  );
}

const CARD_PAD = 18;

export const living = StyleSheet.create({
  title: { fontFamily: geist.medium, fontSize: 17, color: orb.ink },
  bigNum: { fontFamily: geist.extraLight, fontSize: 46, lineHeight: 52, letterSpacing: -1.5, color: orb.ink, marginTop: space.sm },
  sub: { fontFamily: geist.regular, fontSize: 14, lineHeight: 20, color: orb.muted },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: geist.regular, fontSize: 14, color: orb.ink, textDecorationLine: 'underline' },
  date: { fontFamily: geist.regular, fontSize: 14, color: orb.muted },
  hello: { fontFamily: geist.light, fontSize: 36, lineHeight: 42, letterSpacing: -0.6, color: orb.ink },
});

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: orb.line2, backgroundColor: 'rgba(10,16,24,0.42)', borderRadius: 28, padding: CARD_PAD },
  mid: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  big: { fontFamily: geist.extraLight, fontSize: 60, lineHeight: 66, letterSpacing: -2, color: orb.ink, fontVariant: ['tabular-nums'], maxWidth: '100%' },
  unit: { fontFamily: geist.light, fontSize: 22, letterSpacing: -0.5 },
  midSub: { fontFamily: geist.regular, fontSize: 14, lineHeight: 18, color: orb.ink2, textAlign: 'center', marginTop: 2 },
  hour: { position: 'absolute', width: 28, textAlign: 'center', fontFamily: geist.medium, fontSize: 11, lineHeight: 16, color: orb.muted, fontVariant: ['tabular-nums'] },
  key: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30, paddingHorizontal: 11, borderRadius: 15, borderWidth: 1, borderColor: orb.line, backgroundColor: orb.surf, maxWidth: '100%' },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontFamily: geist.regular, fontSize: 13, color: orb.ink2, flexShrink: 1 },
  dialLine: { fontFamily: geist.regular, fontSize: 14, lineHeight: 20, color: orb.muted, textAlign: 'center', marginTop: space.sm, maxWidth: 320 },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(14,20,28,0.88)',
    borderWidth: 1,
    borderColor: orb.accA(0.5),
  },
  toastText: { fontFamily: geist.medium, fontSize: 13, color: '#CFF7EF' },
  tile: { flex: 1, minHeight: 156, borderRadius: 26, padding: 16, justifyContent: 'space-between', overflow: 'hidden' },
  tileMain: { backgroundColor: '#E6F0F2', shadowColor: orb.acc, shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  tileTitle: { fontFamily: geist.regular, fontSize: 22, lineHeight: 26, letterSpacing: -0.3, color: orb.ink },
  tileSub: { fontFamily: geist.regular, fontSize: 13, lineHeight: 18, color: orb.muted, marginTop: 2 },
  badge: { minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(207,230,242,0.1)' },
  badgeText: { fontFamily: geist.medium, fontSize: type.small, color: orb.ink },
  stat: { borderRadius: 24, padding: 16, minHeight: 150, justifyContent: 'space-between' },
  statLabel: { fontFamily: geist.regular, fontSize: 13, color: orb.ink2 },
  statValue: { fontFamily: geist.extraLight, fontSize: 44, lineHeight: 50, letterSpacing: -1.5, color: orb.ink, marginTop: 10, fontVariant: ['tabular-nums'] },
  statUnit: { fontFamily: geist.regular, fontSize: 15, letterSpacing: 0, color: orb.ink2 },
  statNote: { fontFamily: geist.regular, fontSize: 12, color: orb.muted },
  mini: { flexDirection: 'row', borderWidth: 1, borderColor: orb.line2, borderRadius: 999, padding: 3 },
  miniBtn: { borderRadius: 999, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  miniText: { fontFamily: geist.regular, fontSize: 13, color: orb.ink },
  days: { flexDirection: 'row', marginTop: 4 },
  dayText: { flex: 1, textAlign: 'center', fontFamily: geist.regular, fontSize: 13, color: orb.muted },
  hours: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  hourText: { fontFamily: geist.regular, fontSize: 12, color: orb.muted, fontVariant: ['tabular-nums'] },
  ringWrap: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: space.sm },
  leg: { flex: 1, gap: 8 },
  legRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legDot: { width: 8, height: 8, borderRadius: 4 },
  legText: { flex: 1, fontFamily: geist.regular, fontSize: 14, color: orb.ink },
  legCount: { fontFamily: geist.regular, fontSize: 14, color: orb.muted },
  sub: { fontFamily: geist.regular, fontSize: 14, lineHeight: 20, color: orb.muted },
});
