import type { ReactElement } from 'react';
import { ScrollViewMarker } from 'react-native-screens/experimental';

/**
 * Tells the tab bar which scroll view is the tab's content, so on iOS 26 and later the bar
 * shrinks to a single circle as you scroll down (NativeTabs `minimizeBehavior="onScrollDown"`)
 * and grows back on the way up. Without it the tab guesses by walking each view's first child,
 * and that guess stopped finding our scroll views. Wrap the tab's main ScrollView directly: one
 * child, the scroll view itself.
 */
export function TabScrollMarker({ children }: { children: ReactElement }) {
  return <ScrollViewMarker style={{ flex: 1 }}>{children}</ScrollViewMarker>;
}
