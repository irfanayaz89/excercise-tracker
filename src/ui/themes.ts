import type { Palette } from './theme';

/**
 * The colour themes (Settings › Look). Graphite has a light and a dark version, so "Match phone",
 * Light and Dark work with it; Living light is dark only. Each adds a few changes for the Still
 * atmosphere (Focus, locks and the blocked screen), which is always on its darker ground. Every pair
 * of text and ground is checked for contrast in src/ui/__tests__/themes.test.ts.
 *
 * There are two: Living light (the intro's light and dots on every screen, always dark) and Graphite
 * (grey and blue, the earlier design, with its own intro). Picking one replays the intro in it.
 */
export type ThemeName = 'living' | 'graphite';
export const THEME_NAMES: ThemeName[] = ['living', 'graphite'];
/** What a new install starts on (with dark). Existing users keep their own: see src/ui/theme.ts. */
export const DEFAULT_THEME: ThemeName = 'living';

/** Themes that were removed, and the closest one now (so a saved choice still means something). */
const RENAMED: Record<string, ThemeName> = { classic: 'living', charge: 'living', sage: 'living', amber: 'living', dusk: 'graphite', lavender: 'graphite' };

export interface Theme {
  title: string;
  /** One line for the picker. */
  detail: string;
  light: Palette;
  dark: Palette;
  /** What Still changes on top of `dark`. */
  still: Partial<Palette>;
  /** Always dark, whatever Light, Dark or "Match phone" says (Living light: its light needs a dark sky). */
  darkOnly?: boolean;
}

/**
 * Living light: the intro's look carried through the app. A near-black ground, pale ink and one
 * teal that only shows up as light; Geist type (see `font` in src/ui/theme.ts).
 */
const LIVING_DARK: Palette = {
  ground: '#05070E',
  ground2: 'rgba(207, 230, 242, 0.03)',
  surface: '#0B1018',
  raised: '#121924',
  line: '#26313C',
  lineSoft: '#19212B',
  chalk: '#EEF5F7',
  chalk2: '#B3C3CB',
  muted: '#81949E',
  faint: '#5F707A',
  vial: '#4FD8C2',
  vialGradient: ['#86E9D9', '#3FC4AE'],
  vialInk: '#03130F',
  vialText: '#6FE0CD',
  good: '#7ED98F',
  goodSoft: '#7ED98F22',
  cue: '#F2B45A',
  cueSoft: '#F2B45A22',
  fault: '#FF6B5B',
  faultSoft: '#FF6B5B22',
  scrim: 'rgba(3, 5, 10, 0.55)',
  scrimStrong: 'rgba(3, 5, 10, 0.82)',
  glow: ['rgba(79, 216, 194, 0.20)', 'rgba(52, 118, 168, 0.22)', 'rgba(32, 96, 110, 0.30)'],
  glass: 'rgba(207, 230, 242, 0.055)',
  glassLine: 'rgba(207, 230, 242, 0.11)',
  feature: ['#0C2426', '#11584F'],
  onFeature: '#F2FAF9',
  onFeatureMuted: 'rgba(242, 250, 249, 0.74)',
  dusk: '#9FC4E8',
};

/** Graphite: a neutral dark grey with one clear blue. Quiet, like a pro tool. */
const GRAPHITE_DARK: Palette = {
  ground: '#111317',
  ground2: 'rgba(236, 239, 244, 0.03)',
  surface: '#181B21',
  raised: '#21252C',
  line: '#30363F',
  lineSoft: '#262B33',
  chalk: '#ECEFF4',
  chalk2: '#C6CCD6',
  muted: '#8E97A6',
  faint: '#626B79',
  vial: '#5B9BFF',
  vialGradient: ['#7DB2FF', '#4A86F5'],
  vialInk: '#06101F',
  vialText: '#7FB2FF',
  good: '#4FD69C',
  goodSoft: '#4FD69C22',
  cue: '#F5A83B',
  cueSoft: '#F5A83B22',
  fault: '#FF6B5B',
  faultSoft: '#FF6B5B22',
  scrim: 'rgba(9, 11, 14, 0.55)',
  scrimStrong: 'rgba(9, 11, 14, 0.82)',
  glow: ['rgba(91, 155, 255, 0.26)', 'rgba(140, 155, 180, 0.18)', 'rgba(64, 104, 200, 0.28)'],
  glass: 'rgba(236, 239, 244, 0.06)',
  glassLine: 'rgba(236, 239, 244, 0.10)',
  feature: ['#1D2532', '#2B4A86'],
  onFeature: '#F4F6FA',
  onFeatureMuted: 'rgba(244, 246, 250, 0.72)',
  dusk: '#9FB8E8',
};

const GRAPHITE_LIGHT: Palette = {
  ground: '#EEF0F3',
  ground2: 'rgba(17, 19, 23, 0.04)',
  surface: '#E3E6EB',
  raised: '#D7DBE2',
  line: '#B3BAC5',
  lineSoft: '#C9CED6',
  chalk: '#111317',
  chalk2: '#2A3039',
  muted: '#4D5664',
  faint: '#68717F',
  vial: '#2F6FE0',
  vialGradient: ['#2E6BDC', '#1E4DB4'],
  vialInk: '#FFFFFF',
  vialText: '#2459B8',
  good: '#1C7A52',
  goodSoft: '#1C7A5222',
  cue: '#9A5600',
  cueSoft: '#9A560022',
  fault: '#B93224',
  faultSoft: '#B9322422',
  scrim: 'rgba(17, 19, 23, 0.35)',
  scrimStrong: 'rgba(17, 19, 23, 0.72)',
  glow: ['rgba(120, 165, 255, 0.45)', 'rgba(170, 185, 210, 0.45)', 'rgba(110, 140, 230, 0.40)'],
  glass: 'rgba(255, 255, 255, 0.72)',
  glassLine: 'rgba(255, 255, 255, 0.95)',
  feature: ['#2C3A52', '#2F5FB0'],
  onFeature: '#FFFFFF',
  onFeatureMuted: 'rgba(255, 255, 255, 0.82)',
  dusk: '#4B6FB8',
};

export const THEMES: Record<ThemeName, Theme> = {
  living: {
    title: 'Living light',
    detail: 'Moving light and dots, always dark',
    light: LIVING_DARK,
    dark: LIVING_DARK,
    darkOnly: true,
    still: {
      ground: '#03050A',
      surface: '#090D14',
      raised: '#0F151E',
      line: '#202A34',
      lineSoft: '#151C25',
      glow: ['rgba(79, 216, 194, 0.14)', 'rgba(52, 118, 168, 0.16)', 'rgba(32, 96, 110, 0.22)'],
    },
  },
  graphite: {
    title: 'Graphite',
    detail: 'Grey and blue, the classic look',
    light: GRAPHITE_LIGHT,
    dark: GRAPHITE_DARK,
    still: {
      ground: '#0B0D10',
      surface: '#13161B',
      raised: '#1B1F25',
      line: '#2A3038',
      lineSoft: '#20252C',
      glow: ['rgba(64, 104, 200, 0.24)', 'rgba(120, 140, 170, 0.14)', 'rgba(91, 155, 255, 0.14)'],
    },
  },
};

export const isThemeName = (v: unknown): v is ThemeName => typeof v === 'string' && (THEME_NAMES as string[]).includes(v);

/** A saved theme name, read safely: a removed theme maps to its closest one, anything else to the default. */
export function toThemeName(v: unknown): ThemeName {
  if (isThemeName(v)) return v;
  if (typeof v === 'string' && v in RENAMED) return RENAMED[v];
  return DEFAULT_THEME;
}
