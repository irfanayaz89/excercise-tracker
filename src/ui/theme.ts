import { reloadAppAsync } from 'expo';
import Storage from 'expo-sqlite/kv-store';
import { themeChanges } from './themeChoice';
import { DEFAULT_THEME, THEMES, toThemeName, type ThemeName } from './themes';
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
  /** The accent as a gradient, for highlighted and selected fills (light end first). Text on it is `vialInk`. */
  vialGradient: [string, string];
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

const THEME_NAME_KEY = 'theme.palette.v1';
const THEME_KEY = 'theme.v1';

/**
 * A new install starts on Graphite, dark. Someone who used the app before these were the defaults
 * (anything else is saved, but no theme is) keeps what they had: Graphite, following the phone.
 */
const FIRST_THEME: ThemeName = DEFAULT_THEME;
const FIRST_PREF = 'dark';
const EARLIER_THEME: ThemeName = 'graphite';
const EARLIER_PREF = 'system';

/** Nothing saved yet: this is the app's first launch after installing. */
const freshInstall: boolean = (() => {
  try {
    return ['settings.v1', 'profile.v1', 'screentime.meta.v1', THEME_NAME_KEY, THEME_KEY].every((k) => Storage.getItemSync(k) === null);
  } catch {
    return false;
  }
})();

function readThemeName(): ThemeName {
  try {
    const v = Storage.getItemSync(THEME_NAME_KEY);
    if (v !== null) return toThemeName(v);
    if (!freshInstall) return EARLIER_THEME;
    // Saved straight away, so the next launch reads it back instead of guessing again.
    Storage.setItemSync(THEME_NAME_KEY, FIRST_THEME);
    return FIRST_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** The colour theme this launch uses (Settings › Look). Read once at start, like light or dark. */
export const themeName: ThemeName = readThemeName();
const theme = THEMES[themeName];

/** Move: the workout. Always the theme's dark version, whatever the phone's setting: it's read from the floor. */
export const move: Palette = theme.dark;

/** Still: focus, locks and the blocked screen. A quieter night ground in the theme's colours. */
export const still: Palette = { ...theme.dark, ...theme.still };

export type ThemePref = 'system' | 'light' | 'dark';

function readPref(): ThemePref {
  try {
    const v = Storage.getItemSync(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
    if (!freshInstall) return EARLIER_PREF;
    Storage.setItemSync(THEME_KEY, FIRST_PREF);
    return FIRST_PREF;
  } catch {
    return FIRST_PREF;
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
    // "Match phone" is saved too: no saved choice means a fresh install (Lavender, dark).
    Storage.setItemSync(THEME_KEY, p);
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

/** Saves a colour theme and, if it isn't the one on screen, restarts the app into it. */
export async function applyThemeName(name: ThemeName, returnTo: string): Promise<void> {
  try {
    Storage.setItemSync(THEME_NAME_KEY, name);
  } catch {
    return;
  }
  if (name !== themeName) await restartForTheme(returnTo);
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
export const color: Palette = scheme === 'light' ? theme.light : theme.dark;

const ANYBODY_FONTS = {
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
};

/**
 * Living light and Graphite set everything in Geist, like the intro: light for headlines and big numbers,
 * regular for text, medium where Lavender uses semibold.
 */
const GEIST_FONTS: typeof ANYBODY_FONTS = {
  wide: 'Geist_300Light',
  narrow: 'Geist_300Light',
  display: 'Geist_300Light',
  displayBlack: 'Geist_300Light',
  displayMed: 'Geist_400Regular',
  body: 'Geist_400Regular',
  bodyMed: 'Geist_400Regular',
  bodySemi: 'Geist_500Medium',
  bodyBold: 'Geist_500Medium',
  mono: 'Geist_400Regular',
  monoMed: 'Geist_500Medium',
};

export const font: Readonly<typeof ANYBODY_FONTS> = themeName === 'lavender' ? ANYBODY_FONTS : GEIST_FONTS;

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
