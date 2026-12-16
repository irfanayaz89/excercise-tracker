/// <reference types="jest" />
/**
 * Every colour theme, light and dark (and Still), keeps its text readable: WCAG contrast for the
 * pairs the app actually draws. 4.5:1 for body text, 3:1 for large text and marks.
 */
import { DEFAULT_THEME, THEME_NAMES, THEMES, toThemeName } from '../themes';
import type { Palette } from '../theme';

function rgb(c: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})/i.exec(c);
  if (!hex) throw new Error(`not a solid colour: ${c}`);
  const n = parseInt(hex[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(c: string): number {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const versions = THEME_NAMES.flatMap((name) => {
  const t = THEMES[name];
  return [
    [`${name} light`, t.light],
    [`${name} dark`, t.dark],
    [`${name} still`, { ...t.dark, ...t.still }],
  ] as [string, Palette][];
});

describe.each(versions)('%s', (_name, p) => {
  test('main and secondary text read on the ground and on cards', () => {
    expect(contrast(p.chalk, p.ground)).toBeGreaterThanOrEqual(7);
    expect(contrast(p.chalk, p.surface)).toBeGreaterThanOrEqual(7);
    expect(contrast(p.chalk2, p.ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.muted, p.ground)).toBeGreaterThanOrEqual(4.5);
  });

  test('the accent: text on it, and as text on the ground', () => {
    expect(contrast(p.vialInk, p.vial)).toBeGreaterThanOrEqual(4.5);
    // Highlighted fills are the accent as a gradient: its text reads at both ends.
    for (const stop of p.vialGradient) expect(contrast(p.vialInk, stop)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.vialText, p.ground)).toBeGreaterThanOrEqual(4.5);
  });

  test('status colours read as text', () => {
    for (const c of [p.good, p.cue, p.fault]) expect(contrast(c, p.ground)).toBeGreaterThanOrEqual(4.5);
  });

  test('white text reads on both ends of the gradient cards', () => {
    for (const stop of p.feature) expect(contrast(p.onFeature, stop)).toBeGreaterThanOrEqual(4.5);
  });

  test('buttons on the gradient cards: card-coloured text on white', () => {
    expect(contrast(p.feature[0], p.onFeature)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('saved theme names', () => {
  test('removed themes move to the closest one, anything unknown to the default', () => {
    expect(toThemeName('classic')).toBe('living');
    expect(toThemeName('charge')).toBe('living');
    expect(toThemeName('sage')).toBe('living');
    expect(toThemeName('amber')).toBe('living');
    expect(toThemeName('dusk')).toBe('graphite');
    expect(toThemeName('lavender')).toBe('graphite');
    expect(toThemeName('graphite')).toBe('graphite');
    expect(toThemeName(null)).toBe(DEFAULT_THEME);
    expect(toThemeName('nope')).toBe(DEFAULT_THEME);
    expect(DEFAULT_THEME).toBe('living');
  });

  test('two themes: Living light (dark only) and Graphite', () => {
    expect(THEME_NAMES).toEqual(['living', 'graphite']);
    expect(THEMES.living.darkOnly).toBe(true);
    expect(THEMES.graphite.darkOnly).toBeFalsy();
  });
});
