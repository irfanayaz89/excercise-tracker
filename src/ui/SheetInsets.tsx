import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import { useNavigationState } from 'expo-router/react-navigation';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

/** Root routes that open as an iOS sheet. Anything pushed on top of one opens in the sheet too. */
const SHEETS = new Set(['settings']);

/**
 * On iPhone a sheet starts below the status bar, but the phone's safe area still reports the
 * full status bar height, so a screen in a sheet would leave a big empty band above its Back
 * button. Inside a sheet this hands the screen a top inset of 0, like the system's own headers.
 * Used as the root stack's screen layout, so `route` is the screen it wraps.
 */
export function SheetInsets({ route, children }: { route: { key: string; name: string }; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const inSheet = useNavigationState((s) => {
    // On a screen's first render it may not be in the state yet: then it's going on top of all of them.
    const at = s.routes.findIndex((r) => r.key === route.key);
    const below = at >= 0 ? s.routes.slice(0, at) : s.routes;
    // The first screen of the stack is shown as a page, never a sheet, whatever it is.
    if (below.length === 0) return false;
    return SHEETS.has(route.name) || below.some((r) => SHEETS.has(r.name));
  });
  if (Platform.OS !== 'ios' || !inSheet) return children;
  return <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>{children}</SafeAreaInsetsContext.Provider>;
}
