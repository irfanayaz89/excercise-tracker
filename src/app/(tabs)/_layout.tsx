import { useSegments } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { color, still } from '@/ui/theme';

/**
 * Four tabs on the system tab bar (Liquid Glass on iOS 26 and later): Today, Train, Stats and Focus.
 * Live sets, summaries, the intro, Screen Time setup and Settings open above the tabs.
 */
export default function TabLayout() {
  // Focus is always on the night ground: its selected tab uses the bright accent, the others the theme's.
  const inFocus = (useSegments() as string[]).includes('screen-time');
  return (
    <NativeTabs tintColor={inFocus ? still.vialText : color.vialText} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="today" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="train">
        <NativeTabs.Trigger.Label>Train</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="figure.strengthtraining.functional" md="fitness_center" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Label>Stats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} md="insights" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="screen-time">
        <NativeTabs.Trigger.Label>Focus</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'moon', selected: 'moon.fill' }} md="bedtime" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
