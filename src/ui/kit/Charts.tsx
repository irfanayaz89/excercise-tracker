import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import type { ReactNode } from 'react';
import { usePalette } from '../palette';
import { isDarkPalette, withAlpha } from './tone';

/** The accent for marks: deep on light grounds, light on dark ones. */
export function useMark() {
  const c = usePalette();
  const dark = isDarkPalette(c);
  return { mark: dark ? c.vial : c.vialText, soft: dark ? withAlpha(c.vial, 0.55) : withAlpha(c.vialText, 0.5), track: dark ? c.line : withAlpha(c.chalk, 0.13), dark };
}

/**
 * A strip of thin ticks, like a barcode: `filled` of `total` in the accent, then plain ones, and the
 * last `faded` ones fainter (what's left that you may not get to). One label for the whole strip.
 */
export function Barcode({ total, filled, faded = 0, height = 46, label }: { total: number; filled: number; faded?: number; height?: number; label: string }) {
  const m = useMark();
  return (
    <View style={[styles.strip, { height }]} accessible accessibilityRole="image" accessibilityLabel={label}>
      {Array.from({ length: total }, (_, i) => {
        const on = i < filled;
        const fade = !on && i >= total - faded;
        return (
          <View
            key={i}
            style={[styles.tick, { backgroundColor: on ? m.mark : m.track, opacity: on ? 1 - (i / Math.max(1, total)) * 0.35 : fade ? 0.45 : 1 }]}
          />
        );
      })}
    </View>
  );
}

/**
 * Thin bars of different heights (a spike chart). `hot` picks the bars drawn in the accent; the rest
 * are plain. Values are scaled to the tallest.
 */
export function Spikes({
  values,
  hot,
  height = 60,
  barWidth = 3,
  gap = 3,
  label,
}: {
  values: number[];
  hot?: (i: number, v: number) => boolean;
  height?: number;
  barWidth?: number;
  gap?: number;
  label: string;
}) {
  const m = useMark();
  const peak = Math.max(1, ...values);
  return (
    <View style={[styles.spikes, { height, gap }]} accessible accessibilityRole="image" accessibilityLabel={label}>
      {values.map((v, i) => (
        <View
          key={i}
          style={{
            width: barWidth,
            borderRadius: barWidth,
            height: v > 0 ? Math.max(4, (v / peak) * height) : 2,
            backgroundColor: (hot ? hot(i, v) : v > 0) ? m.mark : m.track,
          }}
        />
      ))}
    </View>
  );
}

/** A thin progress track with a rounded fill. */
export function Meter({ value, height = 6 }: { value: number; height?: number }) {
  const m = useMark();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: m.track, overflow: 'hidden' }}>
      <View style={{ width: `${v * 100}%`, height, borderRadius: height / 2, backgroundColor: m.mark }} />
    </View>
  );
}

/**
 * Rings of dots around a centre (an orb, a number). `fill` of the outer ring's dots are drawn in the
 * accent, so it can show progress too. Decorative: give the centre or the card the label.
 */
export function DottedRing({ size = 240, rings = 3, fill = 0, children }: { size?: number; rings?: number; fill?: number; children?: ReactNode }) {
  const m = useMark();
  const cx = size / 2;
  const dots: { x: number; y: number; r: number; on: boolean; o: number }[] = [];
  for (let k = 0; k < rings; k++) {
    const radius = cx - 6 - k * 18;
    const count = Math.max(12, Math.round((2 * Math.PI * radius) / 11));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      dots.push({ x: cx + Math.cos(a) * radius, y: cx + Math.sin(a) * radius, r: k === 0 ? 2.2 : 1.8, on: k === 0 && i / count < fill, o: 1 - k * 0.28 });
    }
  }
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} accessible={false}>
        {dots.map((d, i) => (
          <Circle key={i} cx={d.x} cy={d.y} r={d.on ? d.r + 0.8 : d.r} fill={d.on ? m.mark : m.soft} opacity={d.on ? 1 : d.o * 0.7} />
        ))}
      </Svg>
      {children}
    </View>
  );
}

/** The dark (or accent) orb in the middle of a DottedRing. */
export function Orb({ size = 132, children, accent = false }: { size?: number; children?: ReactNode; accent?: boolean }) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  const bg = accent ? (dark ? c.vial : c.vialText) : dark ? c.raised : c.chalk;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: dark && !accent ? 1 : 0,
        borderColor: c.line,
        shadowColor: dark ? '#000' : c.chalk,
        shadowOpacity: 0.25,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 14 },
        elevation: 8,
      }}
    >
      {children}
    </View>
  );
}

/** Text colours for on top of an Orb. */
export function useOrbInk(accent = false) {
  const c = usePalette();
  const dark = isDarkPalette(c);
  if (accent) return { ink: dark ? c.vialInk : '#FFFFFF', soft: dark ? withAlpha(c.vialInk, 0.7) : 'rgba(255,255,255,0.75)' };
  return { ink: dark ? c.chalk : c.ground, soft: dark ? c.muted : withAlpha(c.ground, 0.7) };
}

/**
 * A half-circle gauge: the track, the filled part in an accent gradient, and a knob at the end.
 * The centre (a number) goes in `children`, sitting in the bowl.
 */
export function ArcGauge({ value, width = 260, stroke = 18, label, children }: { value: number; width?: number; stroke?: number; label: string; children?: ReactNode }) {
  const c = usePalette();
  const m = useMark();
  const v = Math.max(0, Math.min(1, value));
  const r = (width - stroke) / 2 - 6;
  const cx = width / 2;
  const cy = r + stroke / 2 + 6;
  const h = cy + stroke / 2 + 6;
  const pt = (t: number) => {
    const a = Math.PI + t * Math.PI;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  };
  const start = pt(0);
  const end = pt(1);
  const at = pt(v);
  const track = `M ${start.x} ${start.y} A ${r} ${r} 0 0 1 ${end.x} ${end.y}`;
  const fillPath = `M ${start.x} ${start.y} A ${r} ${r} 0 0 1 ${at.x} ${at.y}`;
  return (
    <View style={{ width, height: h, alignItems: 'center', justifyContent: 'flex-end' }} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Svg width={width} height={h} style={StyleSheet.absoluteFill} accessible={false}>
        <Defs>
          <LinearGradient id="arc" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={m.soft} />
            <Stop offset="1" stopColor={m.mark} />
          </LinearGradient>
        </Defs>
        <Path d={track} stroke={m.track} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        {v > 0.005 && <Path d={fillPath} stroke="url(#arc)" strokeWidth={stroke} strokeLinecap="round" fill="none" />}
        <Circle cx={at.x} cy={at.y} r={stroke / 2 + 5} fill={isDarkPalette(c) ? c.chalk : '#FFFFFF'} stroke={m.mark} strokeWidth={3} />
      </Svg>
      <View style={{ paddingBottom: 4, alignItems: 'center' }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, overflow: 'hidden' },
  tick: { flex: 1, maxWidth: 5, minWidth: 2, height: '100%', borderRadius: 2 },
  spikes: { flexDirection: 'row', alignItems: 'flex-end' },
});
