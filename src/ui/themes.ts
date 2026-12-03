import type { Palette } from './theme';

/**
 * The colour themes (Settings › Look). Each has a light and a dark version, so "Match phone",
 * Light and Dark work with any of them, plus a few changes for the Still atmosphere (Focus, locks
 * and the blocked screen), which is always on its darker ground. Every pair of text and ground
 * is checked for contrast in src/ui/__tests__/themes.test.ts.
 *
 * Sage, Lavender and Amber are built from one tonal scale each (50 to 900, all at the same
 * lightness and chroma at 300). The 300 step is the accent on dark grounds, with the 900 end as
 * the ink on it; light grounds use the 50 to 200 steps and a deeper accent for text.
 */
export type ThemeName = 'graphite' | 'sage' | 'lavender' | 'amber';
export const THEME_NAMES: ThemeName[] = ['lavender', 'graphite', 'sage', 'amber'];
/** What a new install starts on (with dark). Existing users keep their own: see src/ui/theme.ts. */
export const DEFAULT_THEME: ThemeName = 'lavender';

/** Themes that were removed, and the closest one now (so a saved choice still means something). */
const RENAMED: Record<string, ThemeName> = { classic: 'amber', charge: 'sage', dusk: 'lavender' };

export interface Theme {
  title: string;
  /** One line for the picker. */
  detail: string;
  light: Palette;
  dark: Palette;
  /** What Still changes on top of `dark`. */
  still: Partial<Palette>;
}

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

/** Sage: a soft green from the sage scale (300 #A8CBA0). Fresh air, a run in the park. */
const SAGE_DARK: Palette = {
  ground: '#0E1610',
  ground2: 'rgba(238, 245, 236, 0.03)',
  surface: '#142018',
  raised: '#1B2A1F',
  line: '#2B3F2F',
  lineSoft: '#213226',
  chalk: '#EEF5EC',
  chalk2: '#CAD8C7',
  muted: '#90A68D',
  faint: '#637761',
  vial: '#A8CBA0',
  vialGradient: ['#BCDBB4', '#86B97D'],
  vialInk: '#122612',
  vialText: '#A8CBA0',
  good: '#5FD3C0',
  goodSoft: '#5FD3C022',
  cue: '#F5B54B',
  cueSoft: '#F5B54B22',
  fault: '#FF7A6B',
  faultSoft: '#FF7A6B22',
  scrim: 'rgba(7, 12, 8, 0.55)',
  scrimStrong: 'rgba(7, 12, 8, 0.82)',
  glow: ['rgba(168, 203, 160, 0.26)', 'rgba(82, 146, 79, 0.24)', 'rgba(120, 190, 170, 0.20)'],
  glass: 'rgba(238, 245, 236, 0.06)',
  glassLine: 'rgba(238, 245, 236, 0.10)',
  feature: ['#1F3A23', '#3F6B3C'],
  onFeature: '#F4F9F2',
  onFeatureMuted: 'rgba(244, 249, 242, 0.74)',
  dusk: '#C6B3FF',
};

const SAGE_LIGHT: Palette = {
  ground: '#F4FBF2',
  ground2: 'rgba(20, 36, 20, 0.04)',
  surface: '#E7F4E1',
  raised: '#D2EAC9',
  line: '#A8C2A2',
  lineSoft: '#C6DDBE',
  chalk: '#132213',
  chalk2: '#2A3E2A',
  muted: '#4A604A',
  faint: '#667965',
  vial: '#86B97D',
  vialGradient: ['#A8CBA0', '#86B97D'],
  vialInk: '#0F200F',
  vialText: '#30612F',
  good: '#1A6E5E',
  goodSoft: '#1A6E5E22',
  cue: '#945300',
  cueSoft: '#94530022',
  fault: '#B93224',
  faultSoft: '#B9322422',
  scrim: 'rgba(19, 34, 19, 0.35)',
  scrimStrong: 'rgba(19, 34, 19, 0.72)',
  glow: ['rgba(168, 203, 160, 0.60)', 'rgba(210, 234, 201, 0.70)', 'rgba(150, 200, 190, 0.40)'],
  glass: 'rgba(255, 255, 255, 0.72)',
  glassLine: 'rgba(255, 255, 255, 0.95)',
  feature: ['#3F7A3D', '#214B21'],
  onFeature: '#FFFFFF',
  onFeatureMuted: 'rgba(255, 255, 255, 0.84)',
  dusk: '#623FCA',
};

/** Lavender: the lavender scale (300 #D8C9FF). Calm, for focus and winding down. */
const LAVENDER_DARK: Palette = {
  ground: '#120F1E',
  ground2: 'rgba(242, 238, 252, 0.03)',
  surface: '#1A1629',
  raised: '#231E36',
  line: '#352E50',
  lineSoft: '#2A2441',
  chalk: '#F2EEFC',
  chalk2: '#D2CAE6',
  muted: '#9C92B8',
  faint: '#6C6388',
  vial: '#D8C9FF',
  vialGradient: ['#E3D9FF', '#B49CFF'],
  vialInk: '#221346',
  vialText: '#D8C9FF',
  good: '#4FD69C',
  goodSoft: '#4FD69C22',
  cue: '#F5C24B',
  cueSoft: '#F5C24B22',
  fault: '#FF7A88',
  faultSoft: '#FF7A8822',
  scrim: 'rgba(10, 8, 20, 0.55)',
  scrimStrong: 'rgba(10, 8, 20, 0.82)',
  glow: ['rgba(216, 201, 255, 0.24)', 'rgba(125, 87, 227, 0.30)', 'rgba(150, 117, 244, 0.20)'],
  glass: 'rgba(242, 238, 252, 0.06)',
  glassLine: 'rgba(242, 238, 252, 0.10)',
  feature: ['#2A2152', '#5A42A8'],
  onFeature: '#F8F5FF',
  onFeatureMuted: 'rgba(248, 245, 255, 0.74)',
  dusk: '#FFD28A',
};

const LAVENDER_LIGHT: Palette = {
  ground: '#F6F4FF',
  ground2: 'rgba(30, 20, 70, 0.04)',
  surface: '#EEE8FF',
  raised: '#E3D9FF',
  line: '#BCB0E0',
  lineSoft: '#D6CCF5',
  chalk: '#1A1236',
  chalk2: '#33295A',
  muted: '#5A5080',
  faint: '#776E98',
  vial: '#C6B3FF',
  vialGradient: ['#D8C9FF', '#AE95FF'],
  vialInk: '#1E1048',
  vialText: '#623FCA',
  good: '#1C7A52',
  goodSoft: '#1C7A5222',
  cue: '#8E5A00',
  cueSoft: '#8E5A0022',
  fault: '#B93224',
  faultSoft: '#B9322422',
  scrim: 'rgba(26, 18, 54, 0.35)',
  scrimStrong: 'rgba(26, 18, 54, 0.72)',
  glow: ['rgba(216, 201, 255, 0.70)', 'rgba(174, 149, 255, 0.45)', 'rgba(238, 232, 255, 0.80)'],
  glass: 'rgba(255, 255, 255, 0.72)',
  glassLine: 'rgba(255, 255, 255, 0.95)',
  feature: ['#7D57E3', '#4C2E9E'],
  onFeature: '#FFFFFF',
  onFeatureMuted: 'rgba(255, 255, 255, 0.84)',
  dusk: '#9B5A0E',
};

/** Amber: the amber scale (300 #FFD28A). Warm and awake, morning light. */
const AMBER_DARK: Palette = {
  ground: '#17110A',
  ground2: 'rgba(250, 243, 232, 0.03)',
  surface: '#20180E',
  raised: '#2A2014',
  line: '#3F3120',
  lineSoft: '#322718',
  chalk: '#FAF3E8',
  chalk2: '#DDD0BC',
  muted: '#AA9A82',
  faint: '#7A6B56',
  vial: '#FFD28A',
  vialGradient: ['#FFE7B8', '#FFB340'],
  vialInk: '#2E1A04',
  vialText: '#FFD28A',
  good: '#6FD6A0',
  goodSoft: '#6FD6A022',
  cue: '#FF9E6B',
  cueSoft: '#FF9E6B22',
  fault: '#FF6E6E',
  faultSoft: '#FF6E6E22',
  scrim: 'rgba(14, 10, 5, 0.55)',
  scrimStrong: 'rgba(14, 10, 5, 0.82)',
  glow: ['rgba(255, 210, 138, 0.26)', 'rgba(230, 137, 29, 0.24)', 'rgba(255, 179, 64, 0.16)'],
  glass: 'rgba(250, 243, 232, 0.06)',
  glassLine: 'rgba(250, 243, 232, 0.10)',
  feature: ['#3A2611', '#8A5512'],
  onFeature: '#FFF8EE',
  onFeatureMuted: 'rgba(255, 248, 238, 0.74)',
  dusk: '#C6B3FF',
};

const AMBER_LIGHT: Palette = {
  ground: '#FFF9EB',
  ground2: 'rgba(46, 26, 4, 0.04)',
  surface: '#FFF1D6',
  raised: '#FFE7B8',
  line: '#E0C69A',
  lineSoft: '#F2DDB4',
  chalk: '#2A1A06',
  chalk2: '#45301A',
  muted: '#6E5636',
  faint: '#8A7150',
  vial: '#FFC464',
  vialGradient: ['#FFD28A', '#FFB340'],
  vialInk: '#2E1A04',
  vialText: '#8A4F0A',
  good: '#1C7A52',
  goodSoft: '#1C7A5222',
  cue: '#A4421A',
  cueSoft: '#A4421A22',
  fault: '#B32424',
  faultSoft: '#B3242422',
  scrim: 'rgba(42, 26, 6, 0.35)',
  scrimStrong: 'rgba(42, 26, 6, 0.72)',
  glow: ['rgba(255, 210, 138, 0.70)', 'rgba(255, 179, 64, 0.40)', 'rgba(255, 231, 184, 0.80)'],
  glass: 'rgba(255, 255, 255, 0.72)',
  glassLine: 'rgba(255, 255, 255, 0.95)',
  feature: ['#9B5A0E', '#6A3D08'],
  onFeature: '#FFFFFF',
  onFeatureMuted: 'rgba(255, 255, 255, 0.84)',
  dusk: '#623FCA',
};

export const THEMES: Record<ThemeName, Theme> = {
  graphite: {
    title: 'Graphite',
    detail: 'Dark grey and a clear blue',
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
  sage: {
    title: 'Sage',
    detail: 'Soft green, like a walk outside',
    light: SAGE_LIGHT,
    dark: SAGE_DARK,
    still: {
      ground: '#09100B',
      surface: '#101912',
      raised: '#162219',
      line: '#24352A',
      lineSoft: '#1A281F',
      glow: ['rgba(82, 146, 79, 0.20)', 'rgba(120, 190, 170, 0.14)', 'rgba(168, 203, 160, 0.10)'],
    },
  },
  lavender: {
    title: 'Lavender',
    detail: 'Calm violet for winding down',
    light: LAVENDER_LIGHT,
    dark: LAVENDER_DARK,
    still: {
      ground: '#0C0A16',
      surface: '#141121',
      raised: '#1C182D',
      line: '#2D2746',
      lineSoft: '#221E38',
      glow: ['rgba(125, 87, 227, 0.24)', 'rgba(150, 117, 244, 0.14)', 'rgba(216, 201, 255, 0.10)'],
    },
  },
  amber: {
    title: 'Amber',
    detail: 'Warm, like morning light',
    light: AMBER_LIGHT,
    dark: AMBER_DARK,
    still: {
      ground: '#100B06',
      surface: '#18120B',
      raised: '#201810',
      line: '#33281A',
      lineSoft: '#271E13',
      glow: ['rgba(230, 137, 29, 0.18)', 'rgba(255, 179, 64, 0.10)', 'rgba(125, 87, 227, 0.14)'],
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
