/** Living light: the intro's own look. Near-black ground, pale ink, one accent that only appears as light. */
export const orb = {
  bg: '#03050A',
  ground: '#05070E',
  ink: '#EEF5F7',
  ink2: '#B3C3CB',
  muted: '#81949E',
  acc: '#4FD8C2',
  accInk: '#03130F',
  line: 'rgba(207,230,242,0.09)',
  line2: 'rgba(207,230,242,0.16)',
  surf: 'rgba(207,230,242,0.045)',
  surf2: 'rgba(207,230,242,0.085)',
  spec: 'rgba(207,230,242,0.13)',
  frost: 'rgba(6,10,18,0.5)',
  warn: '#F2B45A',
  /** The accent at a given strength, for washes and glows. */
  accA: (a: number) => `rgba(79,216,194,${a})`,
  warnA: (a: number) => `rgba(242,180,90,${a})`,
} as const;

/** Geist, light for large titles and numbers, regular and medium for text. */
export const geist = {
  extraLight: 'Geist_200ExtraLight',
  light: 'Geist_300Light',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
} as const;
