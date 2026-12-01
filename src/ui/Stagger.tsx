import { Children, Fragment, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInUp } from 'react-native-reanimated';
import { space } from './theme';

/**
 * The app's one entrance: a soft fade with a short drift down from above, no bounce. Reduced
 * motion turns it off (Reanimated follows the system setting).
 */
export const riseIn = (delay = 0) =>
  FadeInUp.withInitialValues({ opacity: 0, transform: [{ translateY: -10 }] })
    .delay(delay)
    .duration(450)
    .easing(Easing.out(Easing.cubic));

/** A plain fade, for things that change in place (a number, a tick). */
export const fadeIn = (delay = 0) => FadeIn.delay(delay).duration(260);

interface Item {
  child: ReactNode;
  key: string;
}

/** Flattens fragments so each real piece of a screen gets its own entrance, with stable keys. */
function flatten(children: ReactNode, prefix = ''): Item[] {
  return Children.toArray(children).flatMap((child): Item[] =>
    isValidElement(child) && child.type === Fragment
      ? flatten((child as ReactElement<{ children?: ReactNode }>).props.children, `${prefix}${String(child.key)}/`)
      : [{ child, key: `${prefix}${isValidElement(child) ? String(child.key) : ''}` }],
  );
}

/**
 * A screen's pieces appear top to bottom, one after another (one entrance per screen, not per
 * scroll). Pieces that show up later come in straight away, without the stagger. Reduced motion turns it all off (Reanimated follows the
 * system setting).
 */
export function Stagger({
  children,
  step = 70,
  start = 0,
  gap = 0,
}: {
  children: ReactNode;
  step?: number;
  start?: number;
  /** Space between pieces. The parent's `gap` doesn't reach views with entering animations, so it's set here. */
  gap?: number;
}) {
  // Only the first pass is staggered; afterwards new pieces shouldn't wait their turn.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(t);
  }, []);
  const items = flatten(children);
  return (
    <>
      {items.map(({ child, key }, i) => (
        <Piece
          key={key}
          delay={settled ? 0 : start + i * step}
          spaced={i > 0 && gap > 0 ? gap : 0}
          bottom={isValidElement(child) && child.type === Actions}
        >
          {child}
        </Piece>
      ))}
    </>
  );
}

/**
 * A step's buttons (and any small print that goes with them), as the last piece of a Stagger. When
 * the screen has room to spare they sit at the bottom, by the thumb; when the content is long they
 * simply follow it. The screen's content container needs `flexGrow: 1` for the room to exist.
 */
export function Actions({ children, gap = space.md }: { children: ReactNode; gap?: number }) {
  return <View style={{ gap }}>{children}</View>;
}

/**
 * One piece. A piece that renders nothing (a note with nothing to say) is lifted out of the flow,
 * so it adds no gap; it comes back as soon as it has something to show. `bottom` pushes it to the
 * end of the screen (see Actions), keeping at least the usual gap above it.
 */
function Piece({ delay, spaced, bottom, children }: { delay: number; spaced: number; bottom: boolean; children: ReactNode }) {
  const [empty, setEmpty] = useState(false);
  return (
    <Animated.View
      onLayout={(e) => setEmpty(e.nativeEvent.layout.height === 0)}
      style={[
        bottom ? { marginTop: 'auto', paddingTop: spaced } : spaced > 0 && !empty ? { marginTop: spaced } : null,
        empty && styles.empty,
      ]}
      entering={riseIn(delay)}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  empty: { position: 'absolute', left: 0, right: 0 },
});
