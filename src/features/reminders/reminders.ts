import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';
import { weekStanding } from '@/features/progress/weekly';
import { getScreenTime } from '@/screentime/store';
import { activeDays, listSessions } from '@/storage/history';
import { loadProfile } from '@/storage/profile';
import { loadSettings } from '@/storage/settings';
import { planReminders } from './plan';

/**
 * Local reminders (nothing leaves the phone, no push service). Turned on in Settings or from the
 * offer on Today; planned again whenever the app comes to the front or a set is saved.
 */

const CHANNEL = 'reminders';

/** While Trueline is open a reminder isn't needed on screen; it still goes to the list. */
export function installReminderHandler(): void {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
  } catch {
    // No notifications on this build: reminders just stay off.
  }
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  // Android 13 only asks for permission once a channel exists.
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Reminders',
    description: 'One reminder a day, on days without a set.',
    importance: AndroidImportance.DEFAULT,
  });
}

/** Ask for permission to remind (once the user has turned reminders on). True when allowed. */
export async function allowReminders(): Promise<boolean> {
  try {
    await ensureChannel();
    const now = await Notifications.getPermissionsAsync();
    if (now.granted || now.ios?.status === IosAuthorizationStatus.PROVISIONAL) return true;
    if (!now.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    return asked.granted || asked.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  } catch {
    return false;
  }
}

/**
 * Whether reminders can be shown: already allowed, not asked yet (the phone's prompt can still
 * appear), or blocked (the prompt can't appear again; only the phone's Settings can change it).
 */
export async function reminderAccess(): Promise<'granted' | 'ask' | 'blocked'> {
  try {
    const now = await Notifications.getPermissionsAsync();
    if (now.granted || now.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
    return now.canAskAgain ? 'ask' : 'blocked';
  } catch {
    return 'blocked';
  }
}

let running: Promise<void> | null = null;
let again = false;

/**
 * Plan the next reminders from settings and history (or clear them when off). Safe to call often:
 * a call while planning plans once more afterwards, with whatever changed meanwhile.
 */
export function syncReminders(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await plan();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function plan(): Promise<void> {
  try {
    const settings = loadSettings();
    // Trueline schedules nothing else, so clearing everything clears only its reminders.
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!settings.reminders.on || settings.experience === null) return;
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.ios?.status !== IosAuthorizationStatus.PROVISIONAL) return;
    await ensureChannel();
    const target = Math.min(loadProfile()?.daysPerWeek ?? 2, 3);
    const st = getScreenTime();
    const reminders = planReminders({
      hour: settings.reminders.hour,
      minute: settings.reminders.minute,
      lastSetAt: listSessions(1)[0]?.startedAt ?? null,
      standing: weekStanding(activeDays(), target),
      earns: st.meta.setUp && st.availability !== 'unsupported' && st.rules.earning.enabled,
    });
    for (const r of reminders) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.body, data: { kind: 'reminder' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  } catch {
    // Reminders must never get in the way of the app.
  }
}

/** Development builds: what is scheduled now, for checking on a simulator. */
export async function scheduledReminders(): Promise<{ title: string; body: string; at: number | null }[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const now = Date.now();
  return all
    .map((n) => {
      // Android reports a date trigger as { value }; iOS keeps it as a time interval counted from
      // when it was scheduled, which is close to now because reminders are re-planned on each open.
      const tr = n.trigger as { value?: number; seconds?: number } | null;
      const at = typeof tr?.value === 'number' ? tr.value : typeof tr?.seconds === 'number' ? now + tr.seconds * 1000 : null;
      return { title: n.content.title ?? '', body: n.content.body ?? '', at };
    })
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
}

/** Development builds: the next planned reminder's text, delivered in a few seconds. */
export async function sendTestReminder(): Promise<void> {
  const next = (await scheduledReminders())[0];
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title: next?.title ?? 'Time for a set', body: next?.body ?? 'Test reminder.', data: { kind: 'reminder-test' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
}
