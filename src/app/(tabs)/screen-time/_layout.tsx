import { Stack } from 'expo-router';
import { still } from '@/ui/theme';

/** The Focus tab: Screen time and its parts (rules, earning, strictness, editors), on the Still ground. */
export default function FocusStack() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: still.ground },
        animation: 'slide_from_right',
      }}
    >
      {/* In the order Expo Router reads the files, so the navigator's route list never changes under it. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="apps" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="category/[id]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="limit/[id]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="lock/[id]" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
  );
}
