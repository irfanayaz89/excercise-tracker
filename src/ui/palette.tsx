import { createContext, useContext, type ReactNode } from 'react';
import { color, type Palette } from './theme';

/**
 * The colours of the screen a component sits on. Most screens use the app theme (light or dark,
 * following the phone); the workout always uses Move and focus screens use Still, so shared
 * pieces (text, tallies, diagrams) read their colours from here instead of the theme directly.
 */
const PaletteContext = createContext<Palette>(color);

export function usePalette(): Palette {
  return useContext(PaletteContext);
}

/** Everything inside uses `palette` (move or still from the theme) instead of the app theme. */
export function Atmosphere({ palette, children }: { palette: Palette; children: ReactNode }) {
  return <PaletteContext.Provider value={palette}>{children}</PaletteContext.Provider>;
}
