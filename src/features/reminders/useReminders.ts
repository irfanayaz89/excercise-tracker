import { Alert, Linking } from 'react-native';
import { useSettings, type Settings } from '@/storage/settings';
import { allowReminders, syncReminders } from './reminders';

/** Reminder times offered (hour of the day, local). */
export const REMINDER_HOURS = [7, 12, 18, 20];

/** "6 pm", in the phone's own clock style. */
export function hourText(hour: number): string {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: d.getMinutes() ? '2-digit' : undefined });
}

/**
 * Reminders on or off, and their time. Turning them on asks the phone first; if it says no, the
 * way to its settings is offered instead of a switch that does nothing.
 */
export function useReminderSettings(): {
  reminders: Settings['reminders'];
  setOn: (on: boolean) => Promise<boolean>;
  setHour: (hour: number) => void;
} {
  const [settings, update] = useSettings();
  const reminders = settings.reminders;
  const setOn = async (on: boolean): Promise<boolean> => {
    if (on && !(await allowReminders())) {
      Alert.alert('Notifications are off for Trueline', 'Turn them on in your phone’s settings to get reminders.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => void Linking.openSettings() },
      ]);
      return false;
    }
    update({ reminders: { ...reminders, on }, reminderOffered: true });
    void syncReminders();
    return true;
  };
  const setHour = (hour: number) => {
    update({ reminders: { ...reminders, hour, minute: 0 } });
    void syncReminders();
  };
  return { reminders, setOn, setHour };
}
