import { View } from 'react-native';
import { Glass } from '@/features/today/Surfaces';
import { useSettings } from '@/storage/settings';
import { Body, Button, Label } from '@/ui/primitives';
import { space, type } from '@/ui/theme';
import { hourText, useReminderSettings } from './useReminders';

/**
 * A one-time offer on Today, once someone has a few sets saved: a reminder on the days they haven't
 * trained. Asked here (not at first launch) so the phone's permission prompt comes when it means
 * something. Either answer puts it away; Settings can change it later.
 */
export function ReminderOffer() {
  const [, update] = useSettings();
  const { reminders, setOn } = useReminderSettings();
  return (
    <Glass style={{ gap: space.sm }}>
      <Label tone="vial">Reminders</Label>
      <Body size={type.detail}>{`Want a nudge on days you haven't trained? One reminder at ${hourText(reminders.hour)}, only on those days.`}</Body>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
        <Button label="Remind me" variant="quiet" size="sm" style={{ flex: 1 }} onPress={() => void setOn(true)} />
        <Button label="Not now" variant="ghost" size="sm" style={{ flex: 1 }} onPress={() => update({ reminderOffered: true })} />
      </View>
    </Glass>
  );
}
