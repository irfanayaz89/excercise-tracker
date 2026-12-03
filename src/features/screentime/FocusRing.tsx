import { memo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { DottedRing, Icon, Orb, useOrbInk, type IconName } from '@/ui/kit';
import { usePalette } from '@/ui/palette';
import { TrueLine } from '@/ui/TrueLine';
import { font, type } from '@/ui/theme';

/**
 * What the orb says: a big figure (with a line over and/or under it), or an icon with a line.
 * `label` is the whole sentence, for screen readers.
 */
export type RingStatus = { label: string; over?: string; line?: string } & ({ figure: string; icon?: never } | { icon: IconName; figure?: never });

export type RingPill = { key: string; label: string; value: string; icon: IconName };

/**
 * The top of Focus: rings of dots around a dark orb that says where today stands, with the
 * line inside it (level with its bubble while apps are locked, shakier as the day's time is used)
 * and up to four small pills floating around the ring.
 */
export const FocusRing = memo(function FocusRing({
  status,
  fill,
  bubble,
  noise,
  pills,
}: {
  status: RingStatus;
  /** Share of the outer ring drawn in the accent (today's time used). */
  fill: number;
  bubble: boolean;
  noise: number;
  /** In order: top, right, left, bottom. */
  pills: (RingPill | null)[];
}) {
  const c = usePalette();
  const ink = useOrbInk();
  const { width } = useWindowDimensions();
  // The page has 24 pt sides and is at most 560 wide.
  const box = Math.min(Math.min(width, 560) - 48, 360);
  const ring = box - 24;
  const orb = Math.round(ring * 0.54);
  const [top, right, left, bottom] = pills;
  return (
    <View style={[styles.box, { width: box, height: ring + 44 }]}>
      <View style={[styles.ring, { top: 22, left: 12 }]}>
        <DottedRing size={ring} rings={3} fill={fill}>
          <View accessible accessibilityLabel={status.label}>
            <Orb size={orb}>
              <View style={[styles.orbInner, { width: orb * 0.78 }]}>
                {status.over ? (
                  <Text style={[styles.line, { color: ink.soft }]} numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                    {status.over}
                  </Text>
                ) : null}
                {status.figure !== undefined ? (
                  <Text
                    style={[styles.figure, { color: ink.ink, fontSize: Math.round(orb * 0.24) }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.5}
                    maxFontSizeMultiplier={1}
                  >
                    {status.figure}
                  </Text>
                ) : (
                  <Icon name={status.icon} size={Math.round(orb * 0.2)} color={ink.ink} />
                )}
                {status.line ? (
                  <Text style={[styles.line, { color: ink.soft }]} numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                    {status.line}
                  </Text>
                ) : null}
                <View style={{ width: orb * 0.62, marginTop: 4 }}>
                  <TrueLine bubble={bubble} noise={noise} thickness={3} tint={c.vial} />
                </View>
              </View>
            </Orb>
          </View>
        </DottedRing>
      </View>
      {top && (
        <View style={[styles.across, { top: 0 }]} pointerEvents="none">
          <Floating pill={top} />
        </View>
      )}
      {right && (
        <View style={[styles.side, { right: -4, top: ring * 0.42 }]} pointerEvents="none">
          <Floating pill={right} />
        </View>
      )}
      {left && (
        <View style={[styles.side, { left: -4, top: ring * 0.62 }]} pointerEvents="none">
          <Floating pill={left} />
        </View>
      )}
      {bottom && (
        <View style={[styles.across, { bottom: 0 }]} pointerEvents="none">
          <Floating pill={bottom} />
        </View>
      )}
    </View>
  );
});

function Floating({ pill }: { pill: RingPill }) {
  const c = usePalette();
  return (
    <View style={[styles.pill, { backgroundColor: c.raised, borderColor: c.line }]} accessible accessibilityLabel={`${pill.label} ${pill.value}`}>
      <View style={[styles.pillIcon, { backgroundColor: c.surface }]}>
        <Icon name={pill.icon} size={14} color={c.vialText} />
      </View>
      <View>
        <Text style={[styles.pillLabel, { color: c.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {pill.label}
        </Text>
        <Text style={[styles.pillValue, { color: c.chalk }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {pill.value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'center' },
  ring: { position: 'absolute' },
  orbInner: { alignItems: 'center', gap: 2 },
  figure: { fontFamily: font.displayBlack, letterSpacing: -0.5 },
  line: { fontFamily: font.body, fontSize: type.caption, textAlign: 'center' },
  across: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  side: { position: 'absolute', maxWidth: '50%' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 6,
    paddingLeft: 7,
    paddingRight: 14,
  },
  pillIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pillLabel: { fontFamily: font.body, fontSize: 11 },
  pillValue: { fontFamily: font.bodySemi, fontSize: type.note },
});
