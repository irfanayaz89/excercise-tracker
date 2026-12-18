import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import { DEFAULT_PREFS, parsePrefs, parseRun, type VaultPrefs, type VaultRun } from './runs';

export { timesText, type VaultPrefs, type VaultRun } from './runs';

/**
 * A running vault, kept on the phone so leaving the screen (or the app) doesn't lose it: when it
 * started and ends, and how often the phone was picked up. The blocked apps' lock itself is the
 * screen-time focus (see startVaultNow); this is the Vault's own side of it.
 */

const RUN_KEY = 'vault.run.v1';
const PREFS_KEY = 'vault.prefs.v1';
const NOTE_ID = 'vault-end';
const CHANNEL = 'vault';

function read<T>(key: string, parse: (raw: unknown) => T, fallback: T): T {
  try {
    const raw = Storage.getItemSync(key);
    return raw ? parse(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
}

export const loadRun = () => read(RUN_KEY, parseRun, null);
export const loadPrefs = () => read(PREFS_KEY, parsePrefs, DEFAULT_PREFS);

export function saveRun(run: VaultRun | null) {
  try {
    if (run) Storage.setItemSync(RUN_KEY, JSON.stringify(run));
    else Storage.removeItemSync(RUN_KEY);
  } catch {
    // The vault still runs on screen.
  }
}

export function savePrefs(p: VaultPrefs) {
  try {
    Storage.setItemSync(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Defaults next time.
  }
}

/**
 * A note on the lock screen when the vault ends, if notifications are already allowed (the Vault
 * never asks for them itself). Silent while a sound plays, since the Vault rings its own bowl then.
 */
export async function planEndNote(until: number, minutes: number, locked: boolean, silent: boolean): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(NOTE_ID);
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.ios?.status !== IosAuthorizationStatus.PROVISIONAL) return;
    if (Platform.OS === 'android')
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Vault',
        description: 'When a vault ends.',
        importance: AndroidImportance.DEFAULT,
      });
    await Notifications.scheduleNotificationAsync({
      identifier: NOTE_ID,
      content: {
        title: 'Vault done',
        body: locked ? `${minutes} min, all yours. Your apps are open again.` : `${minutes} min, all yours.`,
        sound: silent ? false : 'default',
        data: { kind: 'vault' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: until, channelId: CHANNEL },
    });
  } catch {
    // The vault ends on screen either way.
  }
}

export async function cancelEndNote(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(NOTE_ID);
  } catch {
    // Nothing planned.
  }
}
