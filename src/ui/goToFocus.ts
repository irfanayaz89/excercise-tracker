import { router } from 'expo-router';

/**
 * Open the Focus tab from a screen that sits above the tabs (Settings, Earn, Screen Time setup).
 * Pushing `/screen-time` from there would stack a second copy of the whole tab bar on top, with
 * no way back out of it. So the screens above the tabs are closed first, then the tab is switched.
 */
export function goToFocus() {
  if (router.canDismiss()) router.dismissAll();
  router.navigate('/screen-time');
}
