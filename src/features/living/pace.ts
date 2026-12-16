/**
 * How the Living clocks pace themselves on the UI thread: which frames a clock ticks on, and when it
 * steps its rate down or back up. Plain worklets, so the tests can run them without Skia.
 */

/**
 * The beat a frame falls on, for clocks that tick `perSecond` times a second: frames are grouped
 * by their own timestamp, so every clock on the same beat (the light, the dots) ticks on the same
 * frames and the screen is put together once per beat rather than once per clock.
 */
export function beatOf(timestamp: number, perSecond: number): number {
  'worklet';
  return Math.floor((timestamp * perSecond) / 1000);
}

/** How a clock paces itself (see paceFrame). */
export type Pace = {
  /** Ticks a second now: 120 (every frame), 60 or 30. */
  rate: number;
  /** The beat of the last tick. */
  last: number;
  frames: number;
  late: number;
  calm: number;
  patience: number;
  /** The quickest frame (ms) this window, and the screen's own frame interval it gave last window. */
  fastest: number;
  iv: number;
};
declare global {
  var __dotPace: Record<number, Pace> | undefined;
}

export function newPace(fps: number): Pace {
  'worklet';
  return { rate: fps, last: -1, frames: 0, late: 0, calm: 0, patience: 2, fastest: 1e9, iv: 1000 / 60 };
}

/**
 * One frame of a clock that wants `fps` ticks a second, `ms` after the frame before: says whether
 * the clock ticks on it. Every 90 frames the rate steps down a level (120, 60, 30) when frames have
 * been arriving late, and back up once they have been on time a while; each time it has to slow
 * down again, it waits longer before trying the faster rate.
 */
export function paceFrame(p: Pace, ms: number, timestamp: number, fps: number): boolean {
  'worklet';
  p.frames++;
  if (ms < p.fastest) p.fastest = ms;
  // Late: at every frame, one that took half again the screen's own interval (a frame was missed);
  // at 60 or 30, one that took over 24 ms.
  if (p.rate > 60 ? ms > Math.max(10, p.iv * 1.5) : ms > 24) p.late++;
  if (p.frames >= 90) {
    p.iv = Math.min(40, Math.max(4, p.fastest));
    if (p.late > 12 && p.rate > 30) {
      p.rate = p.rate > 60 ? 60 : 30;
      p.calm = 0;
      p.patience = Math.min(p.patience * 2, 32);
    } else if (p.late < 3 && p.rate < fps && ++p.calm >= p.patience) {
      p.rate = p.rate < 60 ? Math.min(60, fps) : fps;
      p.calm = 0;
    }
    p.frames = 0;
    p.late = 0;
    p.fastest = 1e9;
  }
  // When the screen is no faster than the rate every frame is a tick; otherwise only the first
  // frame of each beat.
  if (p.rate >= 60 && ms * p.rate > 720) return true;
  const beat = beatOf(timestamp, p.rate);
  if (beat === p.last) return false;
  p.last = beat;
  return true;
}
