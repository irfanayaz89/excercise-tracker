import { VAULT_MINUTES } from '@/screentime/focus';

/**
 * The Vault's saved shapes, read back with care (plain code, no React Native, so it can be tested):
 * a running vault and the last choices.
 */

export type SoundName = 'stream' | 'rain' | 'soft' | 'deep' | 'drone' | 'bowls' | 'silence';

export interface VaultRun {
  startedAt: number;
  until: number;
  minutes: number;
  pickups: number;
  /** It also locked the blocked apps (screen time is set up). */
  locked: boolean;
  /** Started face up on purpose, so the screen shows the timer. */
  faceUp: boolean;
}

export interface VaultPrefs {
  minutes: number;
  sound: SoundName;
  volume: number;
}

const SOUNDS: SoundName[] = ['stream', 'rain', 'soft', 'deep', 'drone', 'bowls', 'silence'];

export const DEFAULT_PREFS: VaultPrefs = { minutes: 25, sound: 'stream', volume: 0.6 };

export function parseRun(raw: unknown): VaultRun | null {
  const o = raw as Partial<VaultRun> | null;
  if (!o || typeof o.startedAt !== 'number' || typeof o.until !== 'number' || !(o.until > o.startedAt)) return null;
  // Never trust a stored run longer than the longest vault.
  if (o.until - o.startedAt > Math.max(...VAULT_MINUTES) * 60_000 + 60_000) return null;
  return {
    startedAt: o.startedAt,
    until: o.until,
    minutes: typeof o.minutes === 'number' ? o.minutes : Math.round((o.until - o.startedAt) / 60_000),
    pickups: typeof o.pickups === 'number' && o.pickups >= 0 ? Math.floor(o.pickups) : 0,
    locked: o.locked === true,
    faceUp: o.faceUp === true,
  };
}

export function parsePrefs(raw: unknown): VaultPrefs {
  const o = (raw ?? {}) as Partial<VaultPrefs>;
  return {
    minutes: VAULT_MINUTES.includes(o.minutes as 25) ? (o.minutes as number) : DEFAULT_PREFS.minutes,
    sound: SOUNDS.includes(o.sound as SoundName) ? (o.sound as SoundName) : DEFAULT_PREFS.sound,
    volume: typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1 ? o.volume : DEFAULT_PREFS.volume,
  };
}

/** How often it was picked up, in words: "once", "twice", "3 times". */
export function timesText(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}
