import { useSyncExternalStore } from 'react';

/**
 * Whether the Android glass tab bar is shrunk to a single circle. The tab screens set it from
 * their scrolling (see TabScrollMarker.android), the bar reads it. iPhone's system bar does the
 * same thing by itself.
 */
let minimized = false;
const listeners = new Set<() => void>();

export function setTabBarMinimized(next: boolean): void {
  if (next === minimized) return;
  minimized = next;
  listeners.forEach((l) => l());
}

export function useTabBarMinimized(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => minimized,
  );
}

/** How far a drag has to go before the bar reacts, and how near the top counts as the top. */
const NUDGE = 12;
const TOP = 24;
/** Where the current drag started. Only one tab scrolls at a time, so one value is enough. */
let dragFrom = 0;

/** A tab's scroll view started a drag at `y`. */
export function tabDragStart(y: number): void {
  dragFrom = y;
}

/** The drag ended at `y`: down shrinks the bar, up or near the top brings it back. */
export function tabDragEnd(y: number): void {
  if (y < TOP || y < dragFrom - NUDGE) setTabBarMinimized(false);
  else if (y > dragFrom + NUDGE) setTabBarMinimized(true);
}

/** Scrolling came to rest at `y`: back at the top, the bar opens. */
export function tabScrollSettled(y: number): void {
  if (y < TOP) setTabBarMinimized(false);
}
