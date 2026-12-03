import type { ViewStyle } from 'react-native';
import type { Palette } from '../theme';

/** Is this palette on a dark ground (dark theme, the workout, Focus)? */
export function isDarkPalette(c: Pick<Palette, 'ground'>): boolean {
  const n = (i: number) => parseInt(c.ground.slice(i, i + 2), 16);
  return 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5) < 128;
}

/** '#RRGGBB' at an opacity. */
export function withAlpha(hex: string, a: number): string {
  if (!hex.startsWith('#') || hex.length < 7) return hex;
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${n(1)}, ${n(3)}, ${n(5)}, ${a})`;
}

/**
 * A soft card: on light grounds near-white with a wide, faint shadow (it floats); on dark grounds
 * the theme's surface with a hairline edge (shadows don't read on black). `raised` floats higher,
 * for the one card that matters most in a row.
 */
export function cardSurface(c: Palette, raised = false): ViewStyle {
  if (isDarkPalette(c)) {
    return { backgroundColor: c.surface, borderWidth: 1, borderColor: raised ? c.line : c.lineSoft };
  }
  return {
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    shadowColor: c.chalk,
    shadowOpacity: raised ? 0.14 : 0.07,
    shadowRadius: raised ? 22 : 16,
    shadowOffset: { width: 0, height: raised ? 14 : 8 },
    elevation: raised ? 6 : 2,
  };
}

/** The dark pill (light grounds) or the accent pill (dark grounds): the one main action. */
export function actionColors(c: Palette): { bg: string; fg: string } {
  return isDarkPalette(c) ? { bg: c.vial, fg: c.vialInk } : { bg: c.chalk, fg: c.ground };
}
