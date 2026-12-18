import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import type { SoundName } from './runs';

/**
 * The Vault's sound: one loop at a time (made by scripts/vault-sounds.mjs), faded in and out, and a
 * few short tones. While a vault runs the sound keeps playing with the screen off and the phone face
 * down; on Android that needs the media notification, so the loop shows there as "Vault".
 */

export type { SoundName } from './runs';
export type Tone = 'seal' | 'down' | 'leave' | 'done';

export const FOCUS_SOUNDS: { key: SoundName; label: string }[] = [
  { key: 'stream', label: 'Stream' },
  { key: 'rain', label: 'Rain' },
  { key: 'soft', label: 'Soft noise' },
  { key: 'deep', label: 'Deep noise' },
];
export const CALM_SOUNDS: { key: SoundName; label: string }[] = [
  { key: 'drone', label: 'Drone' },
  { key: 'bowls', label: 'Bowls' },
  { key: 'silence', label: 'Silence' },
];
export const SOUND_LABEL = Object.fromEntries([...FOCUS_SOUNDS, ...CALM_SOUNDS].map((s) => [s.key, s.label])) as Record<SoundName, string>;

const LOOPS: Record<Exclude<SoundName, 'silence'>, number> = {
  stream: require('../../../assets/sounds/vault/stream.m4a'),
  rain: require('../../../assets/sounds/vault/rain.m4a'),
  soft: require('../../../assets/sounds/vault/soft.m4a'),
  deep: require('../../../assets/sounds/vault/deep.m4a'),
  drone: require('../../../assets/sounds/vault/drone.m4a'),
  bowls: require('../../../assets/sounds/vault/bowls.m4a'),
};
const TONES: Record<Tone, { src: number; sec: number }> = {
  seal: { src: require('../../../assets/sounds/vault/seal.m4a'), sec: 3 },
  down: { src: require('../../../assets/sounds/vault/down.m4a'), sec: 7 },
  leave: { src: require('../../../assets/sounds/vault/leave.m4a'), sec: 2.5 },
  done: { src: require('../../../assets/sounds/vault/done.m4a'), sec: 12 },
};

/** The loudest the loop gets at full volume: just above the room. */
const BED = 0.8;
const STEP_MS = 50;

interface Bed {
  name: SoundName;
  player: AudioPlayer;
  level: number;
  target: number;
  rate: number;
  timer: ReturnType<typeof setInterval> | null;
  /** Called once it has faded to nothing. */
  then?: () => void;
}

let bed: Bed | null = null;
let preview: Bed | null = null;
let previewTimer: ReturnType<typeof setTimeout> | null = null;
let volume = 0.6;
let session: 'vault' | 'idle' = 'idle';

function release(b: Bed) {
  if (b.timer) clearInterval(b.timer);
  b.timer = null;
  try {
    if (Platform.OS === 'android' && b === bed) b.player.clearLockScreenControls();
    b.player.pause();
    b.player.remove();
  } catch {
    // Already gone.
  }
}

/** Glides a bed's level to `target` over `sec`; at nothing it is released. */
function fade(b: Bed, target: number, sec: number, then?: () => void) {
  b.target = target;
  b.then = then;
  b.rate = sec <= 0 ? 1 : Math.abs(target - b.level) / ((sec * 1000) / STEP_MS) || 1;
  if (b.timer) return;
  b.timer = setInterval(() => {
    const d = b.target - b.level;
    b.level = Math.abs(d) <= b.rate ? b.target : b.level + Math.sign(d) * b.rate;
    try {
      b.player.volume = b.level * volume * BED;
    } catch {
      // Released meanwhile.
    }
    if (b.level !== b.target) return;
    if (b.timer) clearInterval(b.timer);
    b.timer = null;
    if (b.target === 0) release(b);
    b.then?.();
  }, STEP_MS);
}

function startLoop(name: SoundName, fadeSec: number): Bed | null {
  if (name === 'silence') return null;
  try {
    const player = createAudioPlayer(LOOPS[name]);
    player.loop = true;
    player.volume = 0;
    player.play();
    const b: Bed = { name, player, level: 0, target: 0, rate: 0, timer: null };
    fade(b, 1, fadeSec);
    return b;
  } catch {
    return null;
  }
}

/** Gets the phone ready to play through a vault: on with the ringer silent, on with the screen off. */
export async function beginSession(): Promise<void> {
  session = 'vault';
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  } catch {
    // Sound must never get in the way of the vault.
  }
}

/** Back to the app's usual audio: no background play, other apps' audio left alone. */
export async function endSession(): Promise<void> {
  session = 'idle';
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' });
  } catch {
    // As above.
  }
}

/** Plays `name` as the vault's loop, fading over `fadeSec` (the last one fades out meanwhile). */
export function play(name: SoundName, fadeSec = 3) {
  stopPreview(0.3);
  if (bed?.name === name && bed.target > 0) return;
  const old = bed;
  if (old) fade(old, 0, 1.5);
  bed = startLoop(name, fadeSec);
  // Android stops background sound after a few minutes unless it is shown as playing media.
  if (bed && Platform.OS === 'android' && session === 'vault') {
    try {
      bed.player.setActiveForLockScreen(true, { title: 'Vault', artist: `Trueline · ${SOUND_LABEL[name]}` });
    } catch {
      // Plays on regardless.
    }
  }
}

/** Fades the vault's loop out over `sec`. */
export function stop(sec = 3) {
  stopPreview(0.3);
  const b = bed;
  bed = null;
  if (b) fade(b, 0, sec);
}

/** A taste of `name` before starting: a few seconds, then it fades away. */
export function hear(name: SoundName) {
  stopPreview(0.3);
  if (name === 'silence') return;
  const p = startLoop(name, 0.4);
  preview = p;
  previewTimer = setTimeout(() => {
    if (preview === p && p) fade(p, 0, 0.8);
    if (preview === p) preview = null;
  }, 3200);
}

function stopPreview(sec: number) {
  if (previewTimer) clearTimeout(previewTimer);
  previewTimer = null;
  const p = preview;
  preview = null;
  if (p) fade(p, 0, sec);
}

/** The listener's volume (0–1); `duck` (0–1) lowers the loop for a moment, as when asked whether to end. */
export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  for (const b of [bed, preview]) if (b) b.player.volume = b.level * volume * BED;
}
export function duck(on: boolean) {
  if (bed) fade(bed, on ? 0.3 : 1, on ? 0.8 : 1);
}

/** A short tone, played once and let go. */
export function tone(name: Tone, gain = 1) {
  try {
    const t = TONES[name];
    const p = createAudioPlayer(t.src);
    p.volume = Math.min(1, gain * Math.max(0.35, volume));
    p.play();
    setTimeout(
      () => {
        try {
          p.remove();
        } catch {
          // Gone.
        }
      },
      t.sec * 1000 + 300,
    );
  } catch {
    // Quiet is fine.
  }
}
