import { Geist_200ExtraLight, Geist_300Light, Geist_400Regular, Geist_500Medium } from '@expo-google-fonts/geist';
import { useFonts } from 'expo-font';
import { router, Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { installReminderHandler, syncReminders } from '@/features/reminders/reminders';
import { AppState, Appearance, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplash } from '@/features/splash/AnimatedSplash';
import { SheetInsets } from '@/ui/SheetInsets';
import { useScreenTimeSync } from '@/screentime/useScreenTimeSync';
import { color, darkOnly, introReplay, phoneScheme, restartForTheme, savedThemePref, scheme, still, themeName, themeRestart } from '@/ui/theme';
import { setNativeTheme, setPriceSource } from '@/screentime/store';
import { priceSource } from '@/features/screentime/price';
import { prunePhotos } from '@/features/proof/photoStore';
import { keepOffBackups } from '../../modules/local-data/src';

// The phone's blocked screen is drawn natively: it gets the same Still colours as the app's own.
setNativeTheme({
  ground: still.ground,
  surface: still.surface,
  raised: still.raised,
  line: still.line,
  chalk: still.chalk,
  chalk2: still.chalk2,
  muted: still.muted,
  vial: still.vial,
  vialInk: still.vialInk,
  vialText: still.vialText,
});

// The blocked screen states its price ("10 push-ups for 1 h") in the exercise picked on Home.
setPriceSource(priceSource);

// Proof photos are kept a day: delete any past it.
prunePhotos();

// History, body details and photos stay on this phone: out of iCloud and computer backups (Android: allowBackup).
keepOffBackups();

void SplashScreen.preventAutoHideAsync().catch(() => {});

/** Last line of defence: a render error shows a way out instead of closing the app. */
export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

/**
 * The tabs are always the bottom of the stack, even when a link opens a screen straight away
 * (trueline://settings, trueline://earn): Back then lands on Today, and Settings opens as a sheet
 * over it instead of as the only screen.
 */
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // The live rep count: Anybody at fixed widths, made from its variable font (assets/fonts/Anybody-OFL.txt),
    // stepping through them on each rep (src/ui/StretchNumber.tsx).
    AnybodyWideBlack: require('../../assets/fonts/AnybodyWideBlack.ttf'),
    AnybodyBlack55: require('../../assets/fonts/AnybodyBlack55.ttf'),
    AnybodyBlack80: require('../../assets/fonts/AnybodyBlack80.ttf'),
    AnybodyBlack105: require('../../assets/fonts/AnybodyBlack105.ttf'),
    AnybodyBlack130: require('../../assets/fonts/AnybodyBlack130.ttf'),
    // Everything else, in both themes (`font` in src/ui/theme.ts).
    Geist_200ExtraLight,
    Geist_300Light,
    Geist_400Regular,
    Geist_500Medium,
  });

  useScreenTimeSync();
  useReminders();
  // The opening animation plays once per launch, over the first screen, after the phone's own splash.
  // A restart for light or dark skips it (a quick refresh); switching theme plays it, like a first launch.
  const [intro, setIntro] = useState(themeRestart === null || introReplay);
  const endIntro = useCallback(() => setIntro(false), []);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(color.ground).catch(() => {});
    // Every screen except the live set is portrait; the set screen locks its own orientation while focused.
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, []);

  useEffect(() => {
    // Fonts failing to load must not block the app: fall back to system fonts.
    if (loaded || error) void SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: color.ground }} />;

  return <AppShell intro={intro} endIntro={endIntro} />;
}

/** Reminders: planned again at launch and each time the app comes to the front. */
function useReminders() {
  useEffect(() => {
    installReminderHandler();
    void syncReminders();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void syncReminders());
    return () => sub.remove();
  }, []);
}

/**
 * The clock is light on the night screens (Focus and its parts, the Android app list, the live set) and over sheets
 * (Settings and what opens from it, over a dimmed screen, on iPhone) and on the intro, which is always dark;
 * otherwise it follows the phone.
 */
function useClockStyle(): 'light' | 'dark' {
  const path = usePathname();
  const night = (path.startsWith('/screen-time') && path !== '/screen-time/setup') || path === '/pick-apps' || path === '/session';
  // Only iPhone shows these as a sheet over a dimmed screen; Android opens them full screen, where a
  // light clock vanished on the light themes.
  const { redo } = useGlobalSearchParams<{ redo?: string }>();
  const sheet = Platform.OS === 'ios' && (path === '/settings' || (path === '/welcome' && !!redo));
  // Living light's intro is always on its own dark ground, sheet or not. Graphite's follows the theme.
  if (night || sheet || (path === '/welcome' && themeName === 'living')) return 'light';
  return scheme === 'light' ? 'dark' : 'light';
}

/**
 * After a restart for light or dark, reopen the screen it was changed on; after a theme switch, open
 * the intro. With "Match phone", follow
 * the phone when it switches between light and dark: checked when Trueline is in front, never
 * during a live set (it waits until the set is over).
 */
function useLiveTheme() {
  const path = usePathname();
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  useEffect(() => {
    // A theme switch starts over in the new theme's intro, whatever screen a link reopened.
    if (introReplay) {
      const t = setTimeout(() => {
        if (router.canDismiss()) router.dismissAll();
        if (pathRef.current !== '/welcome') router.replace('/welcome');
      }, 0);
      return () => clearTimeout(t);
    }
    if (!themeRestart || themeRestart === '/') return;
    // A frame later, so the navigator is ready to take it. A link that opened the app is opened
    // again on a restart, so the screen may already be there: don't stack a second copy.
    const t = setTimeout(() => {
      if (pathRef.current !== themeRestart) router.push(themeRestart as never);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const check = () => {
      // Read each time: "Match phone" may have been picked since launch, without a restart.
      // Living light is always dark, so the phone's setting never changes it.
      if (darkOnly || savedThemePref() !== 'system') return;
      if (AppState.currentState !== 'active' || path === '/session') return;
      if (phoneScheme() !== scheme) void restartForTheme(path);
    };
    const look = Appearance.addChangeListener(check);
    const front = AppState.addEventListener('change', (s) => s === 'active' && check());
    // Leaving a set: catch up on a switch that happened during it.
    if (path !== '/session') check();
    return () => {
      look.remove();
      front.remove();
    };
  }, [path]);
}

function AppShell({ intro, endIntro }: { intro: boolean; endIntro: () => void }) {
  const clock = useClockStyle();
  useLiveTheme();

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.ground }}>
      <SafeAreaProvider>
        <StatusBar style={clock} animated />
        <Stack
          screenLayout={({ route, children }) => <SheetInsets route={route}>{children}</SheetInsets>}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.ground },
            animation: 'fade',
          }}
        >
          {/* Today, Train and Focus; everything else opens above the tab bar. */}
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
          <Stack.Screen name="exercise/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="guide" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="session" options={{ gestureEnabled: false, animation: 'fade_from_bottom' }} />
          <Stack.Screen name="summary/[id]" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="settings" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="screen-time/setup" options={{ animation: 'slide_from_right', gestureEnabled: false }} />
          <Stack.Screen name="pick-apps" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="earn" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="vault" options={{ animation: 'fade_from_bottom', gestureEnabled: false }} />
          <Stack.Screen name="calories" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="skills" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="cards" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="proof/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="replay" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="backflip-safety" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="reminders" options={{ presentation: 'fullScreenModal', animation: 'fade_from_bottom', gestureEnabled: false }} />
        </Stack>
        {intro && <AnimatedSplash onDone={endIntro} />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
