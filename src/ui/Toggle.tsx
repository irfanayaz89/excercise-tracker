import { Platform, Switch, type SwitchProps } from 'react-native';
import { haptic } from './haptics';
import { usePalette } from './palette';

/**
 * The app's on/off switch: the accent track when on, and a white knob either way, like iPhone's own
 * switch. Android draws the knob in the colour given, so a dark knob on a bright track read as off.
 */
export function Toggle({ onValueChange, ...props }: Omit<SwitchProps, 'trackColor' | 'thumbColor' | 'ios_backgroundColor'>) {
  const c = usePalette();
  const off = withAlpha(c.chalk, 0.28);
  return (
    <Switch
      {...props}
      onValueChange={
        onValueChange
          ? (v) => {
              haptic.toggle(v);
              return onValueChange(v);
            }
          : undefined
      }
      // Off: the main text colour at low strength, so the track shows on any card, light or dark.
      trackColor={{ false: off, true: c.vial }}
      ios_backgroundColor={off}
      thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
    />
  );
}

/** `#RRGGBB` at the given strength, as rgba(). */
function withAlpha(hex: string, a: number): string {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${n(1)}, ${n(3)}, ${n(5)}, ${a})`;
}
