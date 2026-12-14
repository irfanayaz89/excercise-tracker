import { BlurView } from 'expo-blur';
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { haptic } from '@/ui/haptics';
import { geist, orb } from './theme';

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

// ─── type ─────────────────────────────────────────────────────────────────────────────────────

/** Text in the intro's face. Large type is capped so a big system text size can't break the layout. */
export function T({ style, maxFontSizeMultiplier = 1.4, ...rest }: TextProps & { style?: StyleProp<TextStyle> }) {
  return <Text maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.text, style]} {...rest} />;
}

export function Title({ title, detail, hook }: { title: string; detail?: string; hook?: boolean }) {
  return (
    <View>
      <T accessibilityRole="header" maxFontSizeMultiplier={1.25} style={hook ? styles.hookTitle : styles.title}>
        {title}
      </T>
      {detail ? <T style={styles.detail}>{detail}</T> : null}
    </View>
  );
}

/** A field: a small label above whatever it labels. */
export function Field({ label, hint, children, style }: { label?: string; hint?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.field, style]}>
      {label ? <T style={styles.fLabel}>{label}</T> : null}
      {children}
      {hint ? <T style={styles.fHint}>{hint}</T> : null}
    </View>
  );
}

export const Muted = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <T style={[styles.muted, style]}>{children}</T>;
export const Plain = ({ children }: { children: ReactNode }) => <T style={styles.plain}>{children}</T>;

// ─── choices ──────────────────────────────────────────────────────────────────────────────────

/** An accent wash that fades in when a choice is on: light, not paint. */
function Wash({ on, style }: { on: boolean; style: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    o.value = reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 380, easing: EASE });
  }, [on, o, reduce]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style, a]} />;
}

/** Shrinks a little under the finger. */
function Press({
  onPress,
  style,
  children,
  scale = 0.97,
  ...a11y
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  scale?: number;
  accessibilityRole?: 'button' | 'radio' | 'checkbox' | 'link';
  accessibilityState?: { selected?: boolean; checked?: boolean; disabled?: boolean };
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={a11y.disabled}
      accessibilityRole={a11y.accessibilityRole}
      accessibilityState={a11y.accessibilityState}
      accessibilityLabel={a11y.accessibilityLabel}
      style={({ pressed }) => [style, pressed && { transform: [{ scale }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Chips<V extends string | number | null>({
  options,
  value,
  onChange,
  multi,
  label,
}: {
  options: { v: V; label: string; a11y?: string }[];
  /** One value (undefined: none picked yet), or for `multi` the values that are on. */
  value: V | V[] | undefined;
  onChange: (v: V) => void;
  multi?: boolean;
  label?: string;
}) {
  return (
    <View style={styles.chips} accessibilityRole={multi ? undefined : 'radiogroup'} accessibilityLabel={label}>
      {options.map((o) => {
        const on = multi ? (value as V[]).includes(o.v) : value !== undefined && value === o.v;
        return (
          <Press
            key={String(o.v) + o.label}
            onPress={() => {
              haptic.select();
              onChange(o.v);
            }}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.a11y}
            style={styles.chip}
          >
            <Wash on={on} style={styles.chipOn} />
            <T style={[styles.chipT, on && { color: orb.ink }]} maxFontSizeMultiplier={1.3}>
              {o.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
}

/** Choices with a line of detail each, and a radio dot that lights up. */
export function Options<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { v: V; title: string; detail: string }[];
  value: V | null;
  onChange: (v: V) => void;
  label?: string;
}) {
  return (
    <View style={styles.opts} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = value === o.v;
        return (
          <Press
            key={o.v}
            scale={0.985}
            onPress={() => {
              haptic.select();
              onChange(o.v);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={styles.opt}
          >
            <Wash on={on} style={styles.optOn} />
            <View style={styles.radio}>
              <Wash on={on} style={styles.radioOn} />
            </View>
            <T style={styles.optT}>{o.title}</T>
            <T style={styles.optD}>{o.detail}</T>
          </Press>
        );
      })}
    </View>
  );
}

/** A segmented control whose thumb slides to the choice. */
export function Seg<V extends string>({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string;
  options: [V, string][];
  value: V;
  onChange: (v: V) => void;
  hint?: string;
}) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const i = Math.max(0, options.findIndex(([v]) => v === value));
  const seg = (w - 8) / options.length;
  const x = useSharedValue(0);
  const ready = useRef(false);
  useEffect(() => {
    if (!w) return;
    x.value = !ready.current || reduce ? i * seg : withTiming(i * seg, { duration: 550, easing: EASE });
    ready.current = true;
  }, [i, seg, w, x, reduce]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Field label={label} hint={hint}>
      <View style={styles.seg} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {w > 0 && <Animated.View style={[styles.thumb, { width: seg }, thumb]} />}
        {options.map(([v, l]) => (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: v === value }}
            onPress={() => {
              if (v !== value) haptic.select();
              onChange(v);
            }}
            style={styles.segB}
          >
            <T style={[styles.segT, v === value && { color: orb.ink }]} maxFontSizeMultiplier={1.25} numberOfLines={2}>
              {l}
            </T>
          </Pressable>
        ))}
      </View>
    </Field>
  );
}

/**
 * A number nudged with − and +, or typed. The typed text is kept while editing and only checked (and
 * kept within range) when the field is left.
 */
export function NumRow({
  label,
  a11yName,
  value,
  onChange,
  unit,
  step = 1,
  min,
  max,
  decimals = 0,
}: {
  label: string;
  a11yName?: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  step?: number;
  min: number;
  max: number;
  decimals?: number;
}) {
  const show = (v: number) => (decimals ? v.toFixed(decimals).replace(/\.0+$/, '') : String(Math.round(v)));
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? show(value);
  const round = (v: number) => Math.round(v * 10 ** Math.max(decimals, 2)) / 10 ** Math.max(decimals, 2);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10 ** decimals) / 10 ** decimals));
  const name = a11yName ?? label;
  const commit = () => {
    const unchanged = text === show(value);
    const v = Number(text.replace(',', '.'));
    setDraft(null);
    if (!unchanged) onChange(Number.isFinite(v) && text.trim() !== '' ? clamp(v) : value);
  };
  const type = (t: string) => {
    setDraft(t);
    const v = Number(t.replace(',', '.'));
    if (t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(clamp(v));
  };
  const nudge = (d: number) => {
    setDraft(null);
    haptic.select();
    onChange(clamp(round(value + d)));
  };
  return (
    <Field label={label} style={{ flex: 1 }}>
      <View style={styles.numRow}>
        <Press
          onPress={() => nudge(-step)}
          disabled={value <= min}
          scale={0.92}
          accessibilityRole="button"
          accessibilityLabel={`Less ${name}`}
          style={[styles.nb, value <= min && { opacity: 0.28 }]}
        >
          <T style={styles.nbT}>−</T>
        </Press>
        <View style={styles.nvBox}>
          <TextInput
            value={text}
            onChangeText={type}
            onBlur={commit}
            onSubmitEditing={commit}
            keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
            returnKeyType="done"
            selectTextOnFocus
            accessibilityLabel={unit ? `${name}, ${unit}` : name}
            maxFontSizeMultiplier={1.3}
            style={styles.nv}
          />
          {unit ? (
            <T style={styles.nvUnit} maxFontSizeMultiplier={1.3}>
              {unit}
            </T>
          ) : null}
        </View>
        <Press
          onPress={() => nudge(step)}
          disabled={value >= max}
          scale={0.92}
          accessibilityRole="button"
          accessibilityLabel={`More ${name}`}
          style={[styles.nb, value >= max && { opacity: 0.28 }]}
        >
          <T style={styles.nbT}>+</T>
        </Press>
      </View>
    </Field>
  );
}

export const Pair = ({ children }: { children: ReactNode }) => <View style={styles.pair}>{children}</View>;

// ─── numbers ──────────────────────────────────────────────────────────────────────────────────

const easeOut4 = (x: number) => 1 - Math.pow(1 - x, 4);

/** A number that counts to its value (from 0 the first time, then from where it was), tabular figures. */
export function useCountUp(to: number, dur: number, half = false, restart?: unknown) {
  const reduce = useReducedMotion();
  const fmt = (x: number) => (half ? Math.round(x * 2) / 2 : Math.round(x));
  const [shown, setShown] = useState(() => (reduce ? fmt(to) : 0));
  const cur = useRef(reduce ? to : 0);
  const restartRef = useRef(restart);
  useEffect(() => {
    let from = cur.current;
    if (restartRef.current !== restart) {
      restartRef.current = restart;
      from = 0;
    }
    if (reduce || from === to) {
      cur.current = to;
      setShown(fmt(to));
      return;
    }
    let raf = 0;
    const t0 = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / dur);
      const v = from + (to - from) * easeOut4(k);
      cur.current = v;
      setShown(fmt(v));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, dur, half, reduce, restart]);
  return shown;
}

/** The step's key number: large, light, lit by the accent. A feature one sits on its own card. */
export function Big({
  label,
  value,
  format = String,
  unit,
  sub,
  feature,
  a11y,
}: {
  label?: string;
  value: number;
  format?: (n: number) => string;
  unit?: string;
  sub?: string;
  feature?: boolean;
  a11y: string;
}) {
  const shown = useCountUp(value, feature ? 1700 : 1000, !Number.isInteger(value));
  return (
    <View style={[styles.big, feature && styles.bigFeature]} accessible accessibilityLabel={a11y}>
      {feature && <View pointerEvents="none" style={styles.bigGlow} />}
      {label ? <T style={styles.fLabel}>{label}</T> : null}
      <View style={styles.bigV}>
        <T style={[styles.bv, feature && { fontSize: 66, lineHeight: 70 }]} maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit>
          {format(shown)}
        </T>
        {unit ? <T style={styles.bu}>{unit}</T> : null}
      </View>
      {sub ? <T style={styles.bigS}>{sub}</T> : null}
    </View>
  );
}

// ─── lists and notes ──────────────────────────────────────────────────────────────────────────

/** Plain rows: a name on the left, its value on the right. Parts joined by " · " go on their own lines. */
export function Rows({ label, rows }: { label?: string; rows: [string, string][] }) {
  return (
    <View style={styles.rows}>
      {label ? <T style={[styles.fLabel, { marginTop: 14, marginBottom: 2 }]}>{label}</T> : null}
      {rows.map(([k, v], i) => {
        const lines = v.split(' · ');
        return (
          <View key={k} style={[styles.row, i < rows.length - 1 && styles.rowLine]} accessible accessibilityLabel={`${k}: ${lines.join(', ')}`}>
            <T style={styles.rowK}>{k}</T>
            <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>
              {lines.map((l) => (
                <T key={l} style={styles.rowV}>
                  {l}
                </T>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Something to take care with: a warm note with a small glowing dot. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <View style={styles.note} accessible accessibilityLabel={`Take care. ${typeof children === 'string' ? children : ''}`}>
      <View style={styles.noteDot} />
      <T style={styles.noteT}>{children}</T>
    </View>
  );
}

export function Points({ items }: { items: string[] }) {
  return (
    <View style={styles.points}>
      {items.map((t) => (
        <View key={t} style={styles.point}>
          <View style={styles.pointDot} />
          <T style={styles.pointT}>{t}</T>
        </View>
      ))}
    </View>
  );
}

export function Link({ label, onPress, muted }: { label: string; onPress: () => void; muted?: boolean }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onPress} style={styles.link}>
      <T style={[styles.linkT, muted && { color: orb.ink2 }]}>{label}</T>
    </Pressable>
  );
}

/** Optional extras, closed until asked for. */
export function More({ label, open: startOpen, children }: { label: string; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return open ? <View>{children}</View> : <Link label={label} onPress={() => setOpen(true)} />;
}

// ─── actions ──────────────────────────────────────────────────────────────────────────────────

export function Cta({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Press
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      scale={0.985}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.cta, disabled && { opacity: 0.32 }]}
    >
      <T style={styles.ctaT} maxFontSizeMultiplier={1.3}>
        {label}
      </T>
    </Press>
  );
}

export function Cta2({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} accessibilityRole="button" style={styles.cta2}>
      <T style={styles.cta2T} maxFontSizeMultiplier={1.3}>
        {label}
      </T>
    </Press>
  );
}

export const Foot = ({ children }: { children: ReactNode }) => <T style={styles.foot}>{children}</T>;

// ─── page ─────────────────────────────────────────────────────────────────────────────────────

/** The step's pieces rise into place one after another; going back, they come down. */
const rise =
  (i: number, dir: number): EntryExitAnimationFunction =>
  () => {
    'worklet';
    const d = 700;
    const delay = 150 + Math.min(i, 7) * 45;
    return {
      initialValues: { opacity: 0, transform: [{ translateY: dir * 16 }] },
      animations: {
        opacity: withDelayTiming(1, delay, d),
        transform: [{ translateY: withDelayTiming(0, delay, d) }],
      },
    };
  };
function withDelayTiming(to: number, delay: number, duration: number) {
  'worklet';
  return withDelay(delay, withTiming(to, { duration, easing: EASE }));
}

/**
 * One step: its words in a scroll sheet, its buttons in a frosted bar at the bottom. Steps swap by
 * fading the old one out while the new one's pieces rise in.
 */
export function Page({
  children,
  acts,
  dir,
  bottomInset,
  maxWidth = 560,
}: {
  children: ReactNode;
  acts: ReactNode;
  dir: number;
  bottomInset: number;
  maxWidth?: number;
}) {
  const reduce = useReducedMotion();
  const [barH, setBarH] = useState(120);
  const kids = Children.toArray(children).filter(isValidElement);
  const actKids = Children.toArray(acts).filter(isValidElement);
  return (
    <Animated.View style={StyleSheet.absoluteFill} exiting={reduce ? undefined : FadeOut.duration(180)}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.sheet, { paddingBottom: barH + 18, maxWidth }]}
      >
        {kids.map((k, i) => (
          // Reduced motion: no entrance at all (a zero-length custom one can leave Android at opacity 0).
          <Animated.View key={k.key ?? i} entering={reduce ? undefined : rise(i, dir)}>
            {k}
          </Animated.View>
        ))}
      </ScrollView>
      <View style={[styles.acts, { paddingBottom: Math.max(24, bottomInset + 10) }]} onLayout={(e) => setBarH(e.nativeEvent.layout.height)}>
        {Platform.OS === 'ios' ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? orb.frost : 'rgba(6,10,18,0.86)' }]} />
        <View style={[styles.actsIn, { maxWidth }]}>
          {actKids.map((k, i) => (
            <Animated.View key={k.key ?? i} entering={reduce ? undefined : FadeIn.delay(170 + i * 50).duration(600)}>
              {k}
            </Animated.View>
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

// ─── top bar and readout ──────────────────────────────────────────────────────────────────────

function Fade({ show, children, style }: { show: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(show ? 1 : 0);
  useEffect(() => {
    o.value = reduce ? (show ? 1 : 0) : withTiming(show ? 1 : 0, { duration: 400, easing: EASE });
  }, [show, o, reduce]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * -4 }] }));
  return (
    <Animated.View style={[styles.lead, style, a]} pointerEvents={show ? 'auto' : 'none'}>
      {children}
    </Animated.View>
  );
}

/** The wordmark on the first screen; afterwards a back button and "n of 6", which is the only progress shown. */
export function TopBar({ back, onBack, count }: { back: boolean; onBack: () => void; count: string | null }) {
  return (
    <View style={styles.bar}>
      <View style={{ flex: 1, height: 44 }}>
        <Fade show={!back}>
          <View style={styles.wordDot} />
          <T style={styles.word} maxFontSizeMultiplier={1.2} accessibilityRole="header">
            Trueline
          </T>
        </Fade>
        <Fade show={back} style={{ gap: 12 }}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
            style={({ pressed }) => [styles.back, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
              <Path d="M15 18l-6-6 6-6" stroke={orb.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
          {count ? (
            <T style={styles.count} maxFontSizeMultiplier={1.3}>
              {count}
            </T>
          ) : null}
        </Fade>
      </View>
    </View>
  );
}

export interface ReadoutValue {
  v: number;
  l1: string;
  l2: string;
  half?: boolean;
}

/** The number that matters, counting up under the picture, with two short lines beside it. */
export function Readout({ r }: { r: ReadoutValue | null }) {
  const reduce = useReducedMotion();
  // What is on screen. The same kind of number just updates (and counts from where it was); a
  // different one waits for the old one to sink away, then counts up from 0.
  const [cur, setCur] = useState<ReadoutValue | null>(r);
  const o = useSharedValue(r ? 1 : 0);
  const key = r ? r.l1 : null;
  const same = key === (cur ? cur.l1 : null);
  const show = same ? r : cur;
  useEffect(() => {
    if (same) return;
    const wait = reduce || !cur ? 0 : 260;
    if (wait) o.value = withTiming(0, { duration: wait, easing: EASE });
    const t = setTimeout(() => {
      setCur(r);
      o.value = reduce || !r ? (r ? 1 : 0) : withTiming(1, { duration: 320, easing: EASE });
    }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [same, key]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * 8 }] }));
  const shown = useCountUp(show?.v ?? 0, 1000, !!show?.half, show?.l1);
  if (!show) return null;
  const cur2 = show;
  return (
    <Animated.View style={[styles.ro, a]} accessible accessibilityLabel={`${cur2.v} ${cur2.l1}, ${cur2.l2}`}>
      <T style={styles.roV} maxFontSizeMultiplier={1.1}>
        {String(shown)}
      </T>
      <View style={styles.roL}>
        <T style={styles.roL1} maxFontSizeMultiplier={1.2}>
          {cur2.l1}
        </T>
        <T style={styles.roL2} maxFontSizeMultiplier={1.2}>
          {cur2.l2}
        </T>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: geist.regular, color: orb.ink, fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
  title: { fontFamily: geist.light, fontSize: 30, lineHeight: 33, letterSpacing: -0.9 },
  hookTitle: { fontFamily: geist.light, fontSize: 44, lineHeight: 45, letterSpacing: -2 },
  detail: { color: orb.ink2, fontSize: 15, lineHeight: 22.5, marginTop: 10 },
  field: { marginTop: 22 },
  fLabel: { fontSize: 13, lineHeight: 19, color: orb.muted, marginBottom: 9 },
  fHint: { fontSize: 13, lineHeight: 19, color: orb.muted, marginTop: 8 },
  muted: { color: orb.muted, fontSize: 13, lineHeight: 19.5, marginTop: 12 },
  plain: { fontSize: 15, lineHeight: 22.5, marginTop: 16 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    justifyContent: 'center',
    backgroundColor: orb.surf,
    borderWidth: 1,
    borderColor: orb.line,
  },
  chipOn: {
    margin: -1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: orb.accA(0.65),
    backgroundImage: `linear-gradient(180deg, ${orb.accA(0.22)}, ${orb.accA(0.06)})`,
    boxShadow: `0 0 18px -4px ${orb.accA(0.55)}`,
  },
  chipT: { fontFamily: geist.medium, fontSize: 14, lineHeight: 18, color: orb.ink2, paddingVertical: 12 },

  opts: { gap: 8 },
  opt: {
    paddingVertical: 14,
    paddingRight: 16,
    paddingLeft: 48,
    borderRadius: 20,
    backgroundColor: orb.surf,
    borderWidth: 1,
    borderColor: orb.line,
    gap: 3,
  },
  optOn: {
    margin: -1,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: orb.accA(0.55),
    backgroundImage: `linear-gradient(135deg, ${orb.accA(0.14)}, rgba(79,216,194,0) 70%)`,
    boxShadow: `0 0 24px -8px ${orb.accA(0.6)}`,
  },
  radio: { position: 'absolute', left: 16, top: 16, width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: orb.line2 },
  radioOn: {
    margin: 2.5,
    borderRadius: 4,
    backgroundColor: orb.acc,
    boxShadow: `0 0 8px 2px ${orb.accA(0.5)}`,
  },
  optT: { fontFamily: geist.medium, fontSize: 15, lineHeight: 21 },
  optD: { fontSize: 13, lineHeight: 19, color: orb.ink2 },

  seg: { flexDirection: 'row', padding: 4, borderRadius: 24, backgroundColor: orb.surf, borderWidth: 1, borderColor: orb.line },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 20,
    backgroundColor: orb.surf2,
    borderWidth: 1,
    borderColor: orb.line2,
    boxShadow: `inset 0 1px 0 ${orb.spec}, 0 0 20px -8px ${orb.accA(0.6)}`,
  },
  segB: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segT: { fontFamily: geist.medium, fontSize: 13, lineHeight: 16, color: orb.ink2, textAlign: 'center' },

  pair: { flexDirection: 'row', gap: 12 },
  numRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    borderRadius: 22,
    padding: 4,
    backgroundColor: orb.surf,
    borderWidth: 1,
    borderColor: orb.line,
  },
  nb: { width: 44, height: 44, borderRadius: 18, backgroundColor: orb.surf2, alignItems: 'center', justifyContent: 'center', boxShadow: `inset 0 1px 0 ${orb.spec}` },
  nbT: { fontFamily: geist.light, fontSize: 22, lineHeight: 26 },
  nvBox: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, minWidth: 0 },
  nv: { fontFamily: geist.regular, fontSize: 20, color: orb.ink, padding: 0, textAlign: 'center', minWidth: 24, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  nvUnit: { fontSize: 13, lineHeight: 18, color: orb.muted },

  big: { marginTop: 22 },
  bigFeature: {
    padding: 20,
    paddingBottom: 18,
    borderRadius: 24,
    backgroundColor: orb.surf,
    borderWidth: 1,
    borderColor: orb.line,
    boxShadow: `inset 0 1px 0 ${orb.spec}`,
    overflow: 'hidden',
  },
  bigGlow: {
    position: 'absolute',
    right: -40,
    top: -60,
    width: 220,
    height: 200,
    borderRadius: 110,
    backgroundImage: `radial-gradient(circle, ${orb.accA(0.26)}, rgba(79,216,194,0) 70%)`,
  },
  bigV: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bv: {
    fontFamily: geist.extraLight,
    fontSize: 58,
    lineHeight: 62,
    letterSpacing: -2.9,
    flexShrink: 1,
    textShadowColor: orb.accA(0.45),
    textShadowRadius: 28,
    textShadowOffset: { width: 0, height: 0 },
  },
  bu: { color: orb.ink2, fontSize: 15 },
  bigS: { color: orb.ink2, fontSize: 14, lineHeight: 21, marginTop: 6 },

  rows: { marginTop: 16, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 2, backgroundColor: orb.surf, borderWidth: 1, borderColor: orb.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 12 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: orb.line2 },
  rowK: { color: orb.muted, fontSize: 14, lineHeight: 20, flexShrink: 0 },
  rowV: { fontFamily: geist.medium, fontSize: 14, lineHeight: 20, textAlign: 'right' },

  note: {
    marginTop: 16,
    paddingVertical: 14,
    paddingRight: 16,
    paddingLeft: 36,
    borderRadius: 18,
    backgroundColor: orb.warnA(0.09),
    borderWidth: 1,
    borderColor: orb.warnA(0.22),
  },
  noteDot: { position: 'absolute', left: 16, top: 21, width: 7, height: 7, borderRadius: 3.5, backgroundColor: orb.warn, boxShadow: `0 0 10px ${orb.warn}` },
  noteT: { fontSize: 14, lineHeight: 21 },

  points: { marginTop: 24, gap: 16 },
  point: { flexDirection: 'row', gap: 17 },
  pointDot: { marginLeft: 3, marginTop: 9, width: 6, height: 6, borderRadius: 3, backgroundColor: orb.acc, boxShadow: `0 0 10px 1px ${orb.accA(0.7)}` },
  pointT: { flex: 1, color: orb.ink2, fontSize: 15, lineHeight: 22.5 },

  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 8 },
  linkT: {
    fontFamily: geist.medium,
    fontSize: 14,
    textDecorationLine: 'underline',
    textDecorationColor: orb.accA(0.7),
  },

  cta: {
    minHeight: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundImage: 'linear-gradient(180deg, #F4FAFB, #CFE0E6)',
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.7), 0 1px 2px rgba(0,0,0,0.3), 0 12px 34px -12px ${orb.accA(0.75)}`,
  },
  ctaT: { fontFamily: geist.medium, fontSize: 16, lineHeight: 20, letterSpacing: -0.16, color: '#05070E' },
  cta2: { minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  cta2T: { fontFamily: geist.medium, fontSize: 15, lineHeight: 20, color: orb.ink2 },
  foot: { fontSize: 12, lineHeight: 17.4, color: orb.muted, textAlign: 'center', marginTop: 6, marginHorizontal: 4 },

  sheet: { paddingHorizontal: 24, paddingTop: 6, width: '100%', alignSelf: 'center' },
  acts: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 14,
    paddingHorizontal: 22,
    overflow: 'hidden',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: orb.line2,
  },
  actsIn: { gap: 2, width: '100%', alignSelf: 'center' },

  bar: { height: 60, paddingTop: 14, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center' },
  lead: { position: 'absolute', left: 0, top: 0, height: 44, flexDirection: 'row', alignItems: 'center' },
  wordDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 6, marginRight: 10, backgroundColor: orb.acc, boxShadow: `0 0 10px 2px ${orb.accA(0.7)}` },
  word: { fontFamily: geist.medium, fontSize: 16, lineHeight: 20, letterSpacing: -0.16 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: orb.surf2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: orb.line,
    boxShadow: `inset 0 1px 0 ${orb.spec}`,
  },
  count: { fontSize: 13, color: orb.muted },

  ro: { position: 'absolute', left: 0, right: 0, bottom: 14, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12 },
  roV: { fontFamily: geist.extraLight, fontSize: 56, lineHeight: 60, letterSpacing: -2.5 },
  roL: { maxWidth: 170 },
  roL1: { fontFamily: geist.medium, fontSize: 13, lineHeight: 17 },
  roL2: { fontSize: 13, lineHeight: 17, color: orb.ink2 },
});
