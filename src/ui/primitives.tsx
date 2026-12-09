import { type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { usePalette } from './palette';
import { font, radius, space, type, type Palette } from './theme';
import { AccentFill } from './AccentFill';
import { haptic } from './haptics';

type Tone = 'chalk' | 'chalk2' | 'muted' | 'faint' | 'vial' | 'good' | 'cue' | 'fault' | 'ink';

const tones = (c: Palette): Record<Tone, string> => ({
  chalk: c.chalk,
  chalk2: c.chalk2,
  muted: c.muted,
  faint: c.faint,
  vial: c.vialText,
  good: c.good,
  cue: c.cue,
  fault: c.fault,
  ink: c.vialInk,
});

interface TProps extends TextProps {
  tone?: Tone;
  size?: number;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}

/**
 * Anybody for numbers and headlines. `fit` is for figures that can grow ("100", "12:30",
 * "1 h 30 min"): they stay on one line and shrink to the room they have instead of wrapping or
 * being cut off. The wide face makes even three digits wider than a phone at hero sizes.
 */
export function Display({ tone = 'chalk', size = type.headline, style, fit = false, ...rest }: TProps & { fit?: boolean }) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      // Headlines follow the phone's text size (up to 1.3×); big numerals are already as large as fits.
      maxFontSizeMultiplier={size >= 60 ? 1 : 1.3}
      {...(fit ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.35 } : null)}
      style={[
        { fontFamily: font.display, fontSize: size, lineHeight: Math.round(size * 1.06), color: toneColor[tone] },
        fit && { flexShrink: 1 },
        style,
      ]}
      {...rest}
    />
  );
}

/**
 * How far text follows the phone's text size. Body copy grows up to 2× (the largest accessibility
 * sizes stay readable without one word per line); small letter-spaced labels up to 1.5×, past
 * which they no longer fit beside what they label.
 */
const BODY_SCALE = 2;
/** Links once ended in "›"; the design drops the arrow, so it's taken off where copy still has it. */
const plain = (children: ReactNode): ReactNode =>
  typeof children === 'string' && children.endsWith('›') ? children.slice(0, -1).trimEnd() : children;
const LABEL_SCALE = 1.5;

export function Body({ tone = 'chalk', size = type.body, style, children, ...rest }: TProps) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      maxFontSizeMultiplier={BODY_SCALE}
      style={[{ fontFamily: font.body, fontSize: size, lineHeight: size * 1.45, color: toneColor[tone] }, style]}
      {...rest}
    >
      {plain(children)}
    </Text>
  );
}

export function Strong({ tone = 'chalk', size = type.body, style, children, ...rest }: TProps) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      maxFontSizeMultiplier={BODY_SCALE}
      style={[{ fontFamily: font.bodySemi, fontSize: size, lineHeight: size * 1.35, color: toneColor[tone] }, style]}
      {...rest}
    >
      {plain(children)}
    </Text>
  );
}

/** A small label in sentence case: names what follows, quietly. */
export function Label({ tone = 'muted', size = type.micro, style, children, ...rest }: TProps) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      maxFontSizeMultiplier={LABEL_SCALE}
      style={[{ fontFamily: font.bodySemi, fontSize: size + 1, letterSpacing: 0.1, color: toneColor[tone] }, style]}
      {...rest}
    >
      {plain(children)}
    </Text>
  );
}

/**
 * A tappable text link in the accent, underlined so it reads as an action without an arrow.
 * Goes inside a Pressable that carries the role.
 */
export function LinkText({ tone = 'vial', size = type.detail, style, children, ...rest }: TProps) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      maxFontSizeMultiplier={BODY_SCALE}
      style={[
        {
          fontFamily: font.bodySemi,
          fontSize: size,
          lineHeight: size * 1.35,
          color: toneColor[tone],
          textDecorationLine: 'underline',
          textDecorationColor: toneColor[tone],
        },
        style,
      ]}
      {...rest}
    >
      {plain(children)}
    </Text>
  );
}

export function Mono({ tone = 'chalk', size = type.caption, style, ...rest }: TProps) {
  const c = usePalette();
  const toneColor = tones(c);
  return (
    <Text
      maxFontSizeMultiplier={LABEL_SCALE}
      style={[{ fontFamily: font.mono, fontSize: size, color: toneColor[tone], fontVariant: ['tabular-nums'] }, style]}
      {...rest}
    />
  );
}

interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: 'vial' | 'ghost' | 'quiet' | 'danger';
  size?: 'lg' | 'md' | 'sm';
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Most the label may grow with the phone's text size (narrow places, like the live set's side bar). */
  maxScale?: number;
  /** Off when onPress gives its own, stronger buzz (a win, a warning), so one press never buzzes twice. */
  buzz?: boolean;
}

export function Button({ label, variant = 'vial', size = 'md', icon, style, disabled, maxScale, onPress, buzz = true, ...rest }: ButtonProps) {
  const c = usePalette();
  // Minimum heights, so larger text grows the button instead of clipping; never under 44 pt to tap.
  const h = size === 'lg' ? 64 : size === 'md' ? 52 : 44;
  const bg = variant === 'vial' ? c.vial : variant === 'danger' ? c.faultSoft : variant === 'ghost' ? 'transparent' : c.raised;
  const fg = variant === 'vial' ? c.vialInk : variant === 'danger' ? c.fault : c.chalk;
  const border = variant === 'ghost' ? c.line : 'transparent';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      // Buzzes on the press itself, not on touch down, so a scroll that starts on a button stays quiet.
      onPress={
        onPress
          ? (e) => {
              if (buzz) haptic.tap();
              onPress(e);
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.btn,
        {
          minHeight: h,
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.4 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        style,
      ]}
      {...rest}
    >
      {variant === 'vial' && !disabled && <AccentFill />}
      {icon}
      <Text
        // Button text is the plain reading face: big buttons follow headlines (1.3×) so they don't fill the screen.
        maxFontSizeMultiplier={maxScale ?? (size === 'lg' ? 1.3 : BODY_SCALE)}
        style={{
          fontFamily: font.bodySemi,
          fontSize: size === 'lg' ? 18 : size === 'md' ? 16 : 14,
          color: fg,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A choice. One of a set ("radio button, selected") unless `multi`, where several can be on
 * ("checkbox, checked").
 */
export function Chip({
  label,
  selected,
  onPress,
  multi = false,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
  /** When the chip's short text needs a fuller name for screen readers. */
  accessibilityLabel?: string;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        // A pick that changes nothing (the chosen one of a set, tapped again) stays quiet.
        if (multi || !selected) haptic.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: c.glassLine, backgroundColor: c.glass },
        selected && { backgroundColor: c.vial, borderColor: c.vialText },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      {selected && <AccentFill />}
      <Text
        maxFontSizeMultiplier={LABEL_SCALE}
        style={{ fontFamily: font.bodySemi, fontSize: type.note, color: selected ? c.vialInk : c.chalk2 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A labelled number. "sm": a quiet figure in a card (Earned left, Used today). "lg": a headline
 * figure (Best set, Avg rep).
 */
export function Stat({
  label,
  value,
  size = 'sm',
  tone = 'chalk',
  style,
}: {
  label: string;
  value: string;
  size?: 'sm' | 'lg';
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flex: 1, gap: size === 'lg' ? 4 : 2 }, style]} accessible accessibilityLabel={`${label}: ${value}`}>
      {size === 'lg' ? (
        <Label>{label}</Label>
      ) : (
        <Mono size={type.micro} tone="muted">
          {label}
        </Mono>
      )}
      {size === 'lg' ? (
        <Display size={type.stat} tone={tone} fit>
          {value}
        </Display>
      ) : (
        <Strong size={type.callout} tone={tone}>
          {value}
        </Strong>
      )}
    </View>
  );
}

export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }, style]} />;
}

const styles = StyleSheet.create({
  // Pills, like the references: rounding is for things you press.
  btn: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: 1,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  chip: {
    overflow: 'hidden',
    minWidth: 52,
    minHeight: 44,
    paddingVertical: space.xs,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
