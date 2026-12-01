/** Whether a theme choice would look different from what's on screen now ("system" follows the phone). */
export function themeChanges(pref: 'system' | 'light' | 'dark', current: 'light' | 'dark', system: 'light' | 'dark'): boolean {
  return (pref === 'system' ? system : pref) !== current;
}
