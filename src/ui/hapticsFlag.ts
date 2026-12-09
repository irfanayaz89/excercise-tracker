/**
 * Whether the app buzzes (Settings.haptics). Kept apart from haptics.ts, which needs native
 * modules, so the settings store can set it without loading them (and tests run in plain Node).
 */
let on = true;

export function setHapticsOn(v: boolean): void {
  on = v;
}

export function hapticsOn(): boolean {
  return on;
}
