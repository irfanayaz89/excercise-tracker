import { cloneElement, type ReactElement } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { tabDragEnd, tabDragStart, tabScrollSettled } from './tabBarState';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
type DragProps = {
  onScrollBeginDrag?: (e: ScrollEvent) => void;
  onScrollEndDrag?: (e: ScrollEvent) => void;
  onMomentumScrollEnd?: (e: ScrollEvent) => void;
};

/**
 * Android: the glass tab bar shrinks to a single circle when you scroll down and grows back when
 * you scroll up or reach the top, like iPhone's. The tab's main ScrollView reports its drags here.
 * Wrap the ScrollView directly: one child, the scroll view itself. Its own drag handlers still run.
 */
export function TabScrollMarker({ children }: { children: ReactElement<DragProps> }) {
  const own = children.props;
  return cloneElement(children, {
    onScrollBeginDrag: (e: ScrollEvent) => {
      tabDragStart(e.nativeEvent.contentOffset.y);
      own.onScrollBeginDrag?.(e);
    },
    onScrollEndDrag: (e: ScrollEvent) => {
      tabDragEnd(e.nativeEvent.contentOffset.y);
      own.onScrollEndDrag?.(e);
    },
    onMomentumScrollEnd: (e: ScrollEvent) => {
      tabScrollSettled(e.nativeEvent.contentOffset.y);
      own.onMomentumScrollEnd?.(e);
    },
  });
}
