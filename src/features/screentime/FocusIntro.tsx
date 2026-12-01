import { Platform, StyleSheet, View } from 'react-native';
import { EXERCISES } from '@/engine/exercises';
import { Glass } from '@/features/today/Surfaces';
import { MILESTONES_PE } from '@/screentime/rules';
import { tierText } from '@/screentime/summary';
import type { ScreenTimeRules } from '@/screentime/types';
import { Body, Display, Strong } from '@/ui/primitives';
import { space, type } from '@/ui/theme';

/** The three things setup asks for, in the order it asks: what it blocks, when, and how you earn. */
export function FocusSteps({ rules }: { rules: ScreenTimeRules }) {
  const e = rules.earning;
  // "10 push-ups earn 15 min", from the same rates the Earn screen shows ("10 push-ups: 15 min").
  const first = tierText(e.rates.pushup, e.milestoneMin, EXERCISES.pushup.unit, MILESTONES_PE).split(' · ')[0].replace(': ', ' earn ');
  const steps: [string, string][] = [
    ['Pick your apps', 'Social, video, games: the ones that pull you in. Calls, Maps and Messages can stay open.'],
    ['Set your limits', 'A daily allowance for those apps, and lock times such as bedtime.'],
    ['Move to unlock', `When they lock, a set opens them again: ${first}. Earned time ends at midnight.`],
  ];
  return (
    <Glass style={styles.card}>
      {steps.map(([title, text], i) => (
        <View key={title} style={styles.row}>
          <Display size={type.headline} tone="vial" style={styles.num}>
            {i + 1}
          </Display>
          <View style={{ flex: 1, gap: 2 }}>
            <Strong size={type.callout}>{title}</Strong>
            <Body tone="muted" size={type.note}>
              {text}
            </Body>
          </View>
        </View>
      ))}
    </Glass>
  );
}

/** What setup takes and what Trueline can see, so the passcode prompt is no surprise. */
export function FocusPrivacy() {
  return (
    <View style={{ gap: space.xs }}>
      <Strong size={type.note}>About two minutes</Strong>
      <Body tone="muted" size={type.note}>
        {Platform.OS === 'ios'
          ? "iPhone asks for Face ID or your passcode to let Trueline use Screen Time. Apple only gives Trueline tokens for the apps you pick, never their names or what you do in them. Nothing leaves your phone."
          : 'Android asks you to turn on Usage access and Display over other apps for Trueline, so it can see which app is open and cover a blocked one. Nothing leaves your phone.'}
      </Body>
    </View>
  );
}

/** Shown instead of the button when this phone or build can't block apps. */
export const UNSUPPORTED_TEXT =
  Platform.OS === 'ios'
    ? 'This build of Trueline was made without Screen Time (it needs iOS 17.4 or later and a build with the Family Controls capability).'
    : "This phone can't run Trueline's screen time yet.";

const styles = StyleSheet.create({
  card: { gap: space.lg },
  row: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  num: { width: 22, textAlign: 'center' },
});
