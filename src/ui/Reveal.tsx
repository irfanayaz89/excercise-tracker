import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useAnimatedReaction, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** The scroll position of the screen around a chart, so it can wait until it's in view to play. */
const ScrollY = createContext<SharedValue<number> | null>(null);
export const ScrollYProvider = ScrollY.Provider;

/**
 * Wraps a chart and hands it `play`: false until the chart is on screen (with room to be seen),
 * then true for good. Outside a scrolling screen, or with reduced motion, it's true at once.
 */
export function Reveal({ children }: { children: (play: boolean) => ReactNode }) {
  const scrollY = useContext(ScrollY);
  const reduce = useReducedMotion();
  const { height } = useWindowDimensions();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [seen, setSeen] = useState(scrollY === null || reduce);
  // Where the chart's top is, in the scroll content's terms (window position + scroll at measuring).
  const top = useSharedValue(-1);
  const fallback = useSharedValue(0);
  const y = scrollY ?? fallback;

  const measure = () =>
    ref.current?.measureInWindow((_x, wy) => {
      top.value = wy + y.value;
    });

  useAnimatedReaction(
    () => top.value >= 0 && top.value - y.value < height - 140,
    (inView, was) => {
      if (inView && !was) scheduleOnRN(setSeen, true);
    },
  );

  // Already measured as off screen and never scrolled: nothing else to do. Re-measure once after
  // the screen's own entrance has moved things into place.
  useEffect(() => {
    const t = setTimeout(measure, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={ref} onLayout={measure} collapsable={false}>
      {children(seen || reduce)}
    </View>
  );
}
