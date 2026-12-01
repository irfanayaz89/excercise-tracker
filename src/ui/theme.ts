import { reloadAppAsync } from 'expo';
import Storage from 'expo-sqlite/kv-store';
import { themeChanges } from './themeChoice';
import { Appearance } from 'react-native';

/**
 * Trueline design tokens: "Move and Still".
 *
 * Two atmospheres. Move is for effort: pool-tile teal, chalk and one spirit-level yellow, with
 * numbers in Anybody that are wide when you press and narrow when you lower, readable from the
 * floor two metres away. Still is for focus and locks: a night ground, thin wide type and slow
 * motion. Everywhere else follows the phone's light or dark setting.
 *
 * Token names are roles, kept from the first design: `chalk` is the main text colour (dark ink
 * in the light theme), `ground` the screen, `vial` the one accent.
 */
export interface Palette {
  ground: string;
  ground2: string;
  surface: string;
  raised: string;
  line: string;
  lineSoft: string;
  /** Main text. */
  chalk: string;
  chalk2: string;
  muted: string;
  faint: string;
  /** The accent, for fills and marks. */
  vial: string;
  /** Text on the accent. */
  vialInk: string;
  /** The accent as text or a thin line on the ground (darker in the light theme, for contrast). */
  vialText: string;
  good: string;
  goodSoft: string;
  cue: string;
  cueSoft: string;
  fault: string;
  faultSoft: string;
  scrim: string;
  scrimStrong: string;
  /** Today: the soft glow behind the greeting (three blurred blobs). */
  glow: [string, string, string];
  /** Today: glass tiles over the glow. */
  glass: string;
  glassLine: string;
  /** Today: the gradient feature cards, and the text on them. */
  feature: [string, string];
  onFeature: string;
  onFeatureMuted: string;
  /** A second chart colour beside the accent (dusk violet). */
  dusk: string;
}

const DARK: Palette = {
  ground: '#0C1A1D',
  ground2: '#10232714',
  surface: '#132A2F',
  raised: '#1A363C',
  line: '#24464D',
  lineSoft: '#1C3A40',
  chalk: '#EEF1EA',
  chalk2: '#C9D3CE',
  muted: '#8BA5A8',
  faint: '#5E7C80',
  vial: '#F3D64B',
  vialInk: '#1D1A05',
  vialText: '#F3D64B',
  good: '#4FD69C',
  goodSoft: '#4FD69C22',
  cue: '#F5A83B',
  cueSoft: '#F5A83B22',
  fault: '#FF6B5B',
  faultSoft: '#FF6B5B22',
  scrim: 'rgba(8, 20, 23, 0.55)',
  scrimStrong: 'rgba(8, 20, 23, 0.82)',
  glow: ['rgba(243, 214, 75, 0.30)', 'rgba(63, 184, 196, 0.30)', 'rgba(139, 134, 240, 0.32)'],
  glass: 'rgba(238, 241, 234, 0.06)',
  glassLine: 'rgba(238, 241, 234, 0.10)',
  feature: ['#1E4A52', '#4F4C9E'],
  onFeature: '#F4F6F1',
  onFeatureMuted: 'rgba(244, 246, 241, 0.72)',
  dusk: '#A9A6F5',
};

const LIGHT: Palette = {
  ground: '#EEF1EA',
  ground2: 'rgba(12, 26, 29, 0.04)',
  surface: '#E2E8E1',
  raised: '#D6DED7',
  line: '#AFBDB8',
  lineSoft: '#C8D2CD',
  chalk: '#0C1A1D',
  chalk2: '#253C41',
  muted: '#4A6166',
  faint: '#667B7F',
  vial: '#F0CC33',
  vialInk: '#1D1A05',
  vialText: '#755A00',
  good: '#1C7A52',
  goodSoft: '#1C7A5222',
  cue: '#9A5600',
  cueSoft: '#9A560022',
  fault: '#B93224',
  faultSoft: '#B9322422',
  scrim: 'rgba(12, 26, 29, 0.35)',
  scrimStrong: 'rgba(12, 26, 29, 0.72)',
  glow: ['rgba(255, 196, 120, 0.55)', 'rgba(120, 210, 205, 0.45)', 'rgba(150, 146, 240, 0.45)'],
  glass: 'rgba(255, 255, 255, 0.72)',
  glassLine: 'rgba(255, 255, 255, 0.95)',
  // Deep enough that white text on it reads clearly (5.8:1 and 6.3:1).
  feature: ['#2F6E77', '#5651C2'],
  onFeature: '#FFFFFF',
  onFeatureMuted: 'rgba(255, 255, 255, 0.82)',
  dusk: '#6A65D8',
};

/** Move: the workout. Always this, whatever the phone's theme: it's read from the floor. */
export const move: Palette = DARK;

/** Still: focus, locks and the blocked screen. A quieter night ground. */
export const still: Palette = {
  ...DARK,
  ground: '#081316',
  surface: '#0D1D21',
  raised: '#13282D',
  line: '#24403F',
  lineSoft: '#18302F',
  // Calmer than Move: violet and teal only, no yellow.
  glow: ['rgba(139, 134, 240, 0.26)', 'rgba(63, 184, 196, 0.20)', 'rgba(139, 134, 240, 0.16)'],
};

export type ThemePref = 'system' | 'light' | 'dark';
const THEME_KEY = 'theme.v1';

function readPref(): ThemePref {
  try {
    const v = Storage.getItemSync(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function systemScheme(): 'light' | 'dark' {
  try {
    return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/**
 * Native parts (the tab bar, alerts, the keyboard, pickers) follow the window's light or dark
 * style, not our colours: a fixed choice sets the window to match; "Match phone" clears it.
 */
function setWindowStyle(p: ThemePref): void {
  try {
    Appearance.setColorScheme(p === 'system' ? 'auto' : p);
  } catch {
    // Non-fatal: native parts keep the phone's style.
  }
}

/** The theme picked in Settings. */
export const themePref: ThemePref = readPref();
// Before reading the phone's style below: an earlier fixed choice may still be set on the window.
setWindowStyle(themePref);
/** The theme this launch uses. Read once at start: styles are built from it when screens load. */
export const scheme: 'light' | 'dark' = themePref === 'system' ? systemScheme() : themePref;

/** Saved for the next launch. `applyTheme` saves it and restarts the app so it shows at once. */
export function saveThemePref(p: ThemePref): void {
  try {
    if (p === 'system') Storage.removeItemSync(THEME_KEY);
    else Storage.setItemSync(THEME_KEY, p);
  } catch {
    // Non-fatal: the theme stays as it is.
  }
}

const RELOAD_KEY = 'theme.reload';

/**
 * Styles are built from the theme when screens load, so a new theme needs a fresh start of the
 * app's JavaScript (about a second; no data is lost). `returnTo` is the screen to reopen after it.
 */
let restarting = false;

export async function restartForTheme(returnTo: string): Promise<void> {
  if (restarting) return;
  restarting = true;
  try {
    Storage.setItemSync(RELOAD_KEY, returnTo || '/');
  } catch {
    // Without the note the app still restarts, just on Today with the opening animation.
  }
  await reloadAppAsync('Theme changed');
}

/** Saves the choice and, if it changes what's on screen, restarts into it. */
export async function applyTheme(p: ThemePref, returnTo: string): Promise<void> {
  saveThemePref(p);
  setWindowStyle(p);
  if (themeChanges(p, scheme, systemScheme())) await restartForTheme(returnTo);
}

/** The choice saved now (it can differ from `themePref`, which is what this launch started with). */
export function savedThemePref(): ThemePref {
  return readPref();
}

/** The phone's own setting right now (for "Match phone"). */
export function phoneScheme(): 'light' | 'dark' {
  return systemScheme();
}

function takeReload(): string | null {
  try {
    const v = Storage.getItemSync(RELOAD_KEY);
    if (v !== null) Storage.removeItemSync(RELOAD_KEY);
    return v;
  } catch {
    return null;
  }
}

/** Set when this launch is a restart for a new theme: the screen to go back to. Read once. */
export const themeRestart: string | null = takeReload();

/** The app's colours for this launch. */
export const color: Palette = scheme === 'light' ? LIGHT : DARK;

export const font = {
  /** Anybody at fixed widths (made from the variable font in assets/fonts). */
  wide: 'AnybodyWideBlack',
  narrow: 'AnybodyNarrowBold',
  /** Headlines. */
  display: 'AnybodyBold',
  displayBlack: 'AnybodyWideBlack',
  displayMed: 'AnybodyBold',
  body: 'Archivo_400Regular',
  // Medium and bold aren't loaded (unused, ~240 KB): they map to the weights that are.
  bodyMed: 'Archivo_400Regular',
  bodySemi: 'Archivo_600SemiBold',
  bodyBold: 'Archivo_600SemiBold',
  /** Figures that change (clocks, counts in rows): Archivo with tabular numbers, not a monospace face. */
  mono: 'Archivo_400Regular',
  monoMed: 'Archivo_600SemiBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, huge: 48 } as const;

/** Mostly square: rounding is for things you press, not for every box. */
export const radius = { sm: 3, md: 5, lg: 8, pill: 999 } as const;

/**
 * The type scale. Every size in the app comes from here, so screens agree.
 * Text: micro → lead. Display (Anybody, wider than the old condensed face): wordmark → hero.
 */
export const type = {
  micro: 12,
  small: 12,
  caption: 13,
  note: 14,
  detail: 15,
  body: 16,
  callout: 17,
  emphasis: 18,
  lead: 19,
  wordmark: 16,
  title: 22,
  /** Display sizes. */
  displayS: 24,
  displayM: 28,
  stat: 30,
  headline: 32,
  pageHero: 36,
  big: 48,
  hero: 64,
  liveCue: 38,
  liveCount: 150,
} as const;

/**
 * Motion. Move is quick and springy; Still is slow. Reduced motion shows end states at once.
 */
export const motion = {
  fast: 140,
  base: 220,
  slow: 420,
  /** A rep, a press, a number changing. */
  move: { damping: 14, stiffness: 220, mass: 0.6 },
  /** One breath in focus. */
  breath: 8000,
} as const;
