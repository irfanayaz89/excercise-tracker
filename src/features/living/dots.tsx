import { BlurStyle, Canvas, createPicture, PaintStyle, Picture, PointMode, Skia, StrokeCap, type SkCanvas, type SkColor, type SkMaskFilter, type SkPaint, type SkPicture } from '@shopify/react-native-skia';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import Animated, { measure, runOnUI, useAnimatedRef, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type AnimatedRef, type SharedValue } from 'react-native-reanimated';

/**
 * Living light's dotted pictures, drawn on the UI thread with Skia: each one is a single picture
 * rebuilt every frame from one shared clock, so the dots breathe at 60 fps without touching React.
 * Colours follow the intro: teal light, pale ink, amber for locks.
 */

export const TEAL = '79,216,194';
export const MINT = '111,224,205';
export const PALE = '214,250,243';
export const WHITE = '233,255,251';
export const INK = '207,230,242';
export const GREY = '160,180,190';
export const AMBER = '242,180,90';
export const DARK = '5,7,14';
/** Sets-by-exercise ring colours, in order of size. */
export const RING_COLORS = ['#4FD8C2', '#9FC4E8', '#F2B45A', '#EEF5F7', '#7ED98F', '#81949E'];
const RING_RGB = RING_COLORS.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(','));

// ─── the shared clock ────────────────────────────────────────────────────────────────────────────

const Time = createContext<SharedValue<number> | null>(null);
/** The DotTime a picture belongs to, so it can be handed the clock only while it is on screen. */
const Clock = createContext<number | null>(null);

/** How far outside the screen (pt) a picture keeps moving, so it is already alive as it scrolls in. */
const NEAR = 120;
/** How often (s of clock time) the pictures are checked for where they are on screen. */
const LOOK = 0.2;

/** A picture that moves only while on screen: its own clock, where it is, and whether it was last seen. */
type View = { live: SharedValue<number>; ref: AnimatedRef<Animated.View>; seen: boolean };
declare global {
  var __dotViews: Record<number, Record<number, View>> | undefined;
}
let nextId = 1;

/**
 * Hands a clock's new time to the pictures that are on or near the screen; the rest keep their last
 * drawing and are not rebuilt or redrawn. It runs in the clock's own frame callback, so the pictures
 * still update on the same frame as the clock (a reaction would land them a frame later).
 */
function handOut(clock: number, now: number, look: boolean, height: number) {
  'worklet';
  const views = globalThis.__dotViews?.[clock];
  if (!views) return;
  for (const key in views) {
    const v = views[key];
    if (look) {
      const m = measure(v.ref);
      // Where it is can't be told yet (not laid out): count it as seen.
      v.seen = m == null || (m.pageY + m.height > -NEAR && m.pageY < height + NEAR);
    }
    if (v.seen) v.live.value = now;
  }
}

/**
 * The beat a frame falls on, for clocks that tick `perSecond` times a second: frames are grouped
 * by their own timestamp, so every clock on the same beat (the light, the dots) ticks on the same
 * frames and the screen is put together once per beat rather than once per clock.
 */
export function beatOf(timestamp: number, perSecond: number): number {
  'worklet';
  return Math.floor((timestamp * perSecond) / 1000);
}

/**
 * One clock for every dotted picture on a screen; it only runs while `active` (and motion is on).
 * The pictures are rebuilt when it ticks: `fps` 60 for screens whose dots move quickly, 30 for big
 * slow-breathing pictures (each rebuild is JS on the UI thread, shared with touches and scrolling).
 * Ticks fall on the shared beat, so on 90 and 120 Hz screens it still ticks at most 60 times a
 * second, and at 30 it ticks on the frames the light redraws on. Bursts and glides run on their own
 * timing, so they stay at full rate either way. At 60, a phone that can't keep up (frames arriving
 * late) ticks 30 times a second instead, and tries 60 again once frames have been on time a while.
 */
export function DotTime({ active, fps = 60, children }: { active: boolean; fps?: 30 | 60; children: ReactNode }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  const [clock] = useState(() => nextId++);
  const { height } = useWindowDimensions();
  // When the pictures were last checked; the first check waits a little, until they have been laid out.
  const looked = useSharedValue(0);
  // Pacing, on the UI thread: time not yet handed out, the rate in use, the last beat, and how frames have gone.
  const pending = useSharedValue(0);
  const rate = useSharedValue<number>(fps);
  const last = useSharedValue(-1);
  const frames = useSharedValue(0);
  const late = useSharedValue(0);
  const calm = useSharedValue(0);
  const patience = useSharedValue(2);
  const frame = useFrameCallback((info) => {
    'worklet';
    const ms = info.timeSincePreviousFrame ?? 16.7;
    pending.value += Math.min(0.05, ms / 1000);
    frames.value++;
    if (ms > 24) late.value++;
    if (frames.value >= 90) {
      if (late.value > 12 && rate.value === 60) {
        // Each time it has to slow down again, it waits longer before trying 60 once more.
        rate.value = 30;
        calm.value = 0;
        patience.value = Math.min(patience.value * 2, 32);
      } else if (late.value < 3 && rate.value < fps && ++calm.value >= patience.value) rate.value = fps;
      frames.value = 0;
      late.value = 0;
    }
    // At 60 on a 60 Hz screen every frame is a tick; otherwise only the first frame of each beat.
    if (!(rate.value === 60 && ms > 12)) {
      const beat = beatOf(info.timestamp, rate.value);
      if (beat === last.value) return;
      last.value = beat;
    }
    t.value += Math.min(0.05, pending.value);
    pending.value = 0;
    const look = t.value - looked.value >= LOOK;
    if (look) looked.value = t.value;
    handOut(clock, t.value, look, height);
  }, false);
  useEffect(() => {
    rate.set(fps);
  }, [fps, rate]);
  useEffect(() => {
    frame.setActive(active && !reduce);
  }, [active, reduce, frame]);
  return (
    <Clock.Provider value={clock}>
      <Time.Provider value={t}>{children}</Time.Provider>
    </Clock.Provider>
  );
}

export function useTime(): SharedValue<number> {
  const fallback = useSharedValue(0);
  return useContext(Time) ?? fallback;
}

/**
 * Hands the screen's clock on to its children only while they are on or near the screen (see
 * handOut). A picture scrolled out of view keeps its last drawing and is not rebuilt or redrawn until
 * it comes back, so long screens cost what their visible part costs.
 */
function OnScreen({ children }: { children: ReactNode }) {
  const t = useTime();
  const clock = useContext(Clock);
  const ref = useAnimatedRef<Animated.View>();
  const live = useSharedValue(t.get());
  const [key] = useState(() => nextId++);
  useEffect(() => {
    if (clock == null) return;
    runOnUI((c: number, k: number) => {
      'worklet';
      const all = (globalThis.__dotViews ??= {});
      (all[c] ??= {})[k] = { live, ref, seen: true };
    })(clock, key);
    return () => {
      runOnUI((c: number, k: number) => {
        'worklet';
        const views = globalThis.__dotViews?.[c];
        if (!views) return;
        delete views[k];
        if (Object.keys(views).length === 0) delete globalThis.__dotViews![c];
      })(clock, key);
    };
  }, [clock, key, live, ref]);
  // Without a clock to hand it on, the picture runs on whatever time it is given.
  if (clock == null) return children;
  return (
    <Animated.View ref={ref} collapsable={false}>
      <Time.Provider value={live}>{children}</Time.Provider>
    </Animated.View>
  );
}

/** A dotted picture that only moves while it is on screen (see OnScreen). */
export function onScreen<P extends object>(Picture: (props: P) => ReactNode): (props: P) => ReactNode {
  function Seen(props: P) {
    return (
      <OnScreen>
        <Picture {...props} />
      </OnScreen>
    );
  }
  Seen.displayName = `OnScreen(${Picture.name})`;
  return Seen;
}

// ─── drawing helpers ─────────────────────────────────────────────────────────────────────────────

/**
 * Dots sorted by colour, then by strength and size, so a frame is a few dozen draw calls, not
 * thousands. Keys are numbers (no strings built per dot) and strength has 32 steps, fine enough that
 * a breathing dot glides instead of ticking from one step to the next.
 */
export type Batch = Record<string, Record<number, number[]>>;

const STEPS = 32;

export function put(b: Batch, rgb: string, a: number, d: number, x: number, y: number) {
  'worklet';
  const q = Math.round(Math.min(1, Math.max(0, a)) * STEPS);
  if (q <= 0) return;
  const key = q * 1024 + Math.min(1023, Math.round(d * 8));
  let byColor = b[rgb];
  if (!byColor) byColor = b[rgb] = {};
  const list = byColor[key];
  if (list) list.push(x, y);
  else byColor[key] = [x, y];
}

/**
 * What every picture reuses on the UI thread instead of making it again each frame: paints, blur
 * filters, parsed colours, and the point objects handed to Skia (it copies them while drawing).
 */
interface Kit {
  paints: Record<string, SkPaint>;
  /** Still drawings, made once and replayed each frame. */
  pictures: Record<string, SkPicture>;
  blurs: Record<number, SkMaskFilter>;
  colors: Record<string, SkColor>;
  pts: { x: number; y: number }[];
}
declare global {
  var __trueDots: Kit | undefined;
}

function kit(): Kit {
  'worklet';
  let k = globalThis.__trueDots;
  if (!k) k = globalThis.__trueDots = { paints: {}, pictures: {}, blurs: {}, colors: {}, pts: [] };
  // A kit from before a reload may lack newer parts.
  if (!k.pictures) k.pictures = {};
  return k;
}

/** A soft-edged blur, made once per radius. */
export function blurOf(r: number): SkMaskFilter {
  'worklet';
  const k = kit();
  let f = k.blurs[r];
  if (!f) f = k.blurs[r] = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, r, true);
  return f;
}

/** A colour from "r,g,b" and a strength, parsed once and kept. */
export function rgba(rgb: string, a: number): SkColor {
  'worklet';
  const k = kit();
  const id = rgb + '|' + a;
  let c = k.colors[id];
  if (!c) c = k.colors[id] = Skia.Color('rgba(' + rgb + ',' + a + ')');
  return c;
}

export function flush(canvas: SkCanvas, b: Batch, blur = 0) {
  'worklet';
  const k = kit();
  const pool = k.pts;
  for (const rgb in b) {
    const byColor = b[rgb];
    for (const id in byColor) {
      const key = Number(id);
      // One ready paint per colour, strength, size and blur, so a batch is a single call to Skia.
      const pid = rgb + '|' + id + '|' + blur;
      let paint = k.paints[pid];
      if (!paint) {
        paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setStyle(PaintStyle.Stroke);
        paint.setStrokeCap(StrokeCap.Round);
        paint.setColor(rgba(rgb, Math.floor(key / 1024) / STEPS));
        paint.setStrokeWidth((key % 1024) / 8);
        if (blur > 0) paint.setMaskFilter(blurOf(blur));
        k.paints[pid] = paint;
      }
      const xy = byColor[key];
      const n = xy.length / 2;
      const pts = new Array(n);
      for (let i = 0; i < n; i++) {
        let p = pool[i];
        if (!p) p = pool[i] = { x: 0, y: 0 };
        p.x = xy[2 * i];
        p.y = xy[2 * i + 1];
        pts[i] = p;
      }
      canvas.drawPoints(PointMode.Points, pts, paint);
    }
  }
}

/** A seeded random stream, so the dots sit in the same places every launch. */
export function seeded(seed: number) {
  let a = seed;
  return () => (a = (a * 16807) % 2147483647) / 2147483647;
}

export const TAU = Math.PI * 2;

/** A number that glides to each new value (what a picture reads, so changes never jump). */
export function useGlide(v: number, ms = 700) {
  const reduce = useReducedMotion();
  const sv = useSharedValue(v);
  useEffect(() => {
    sv.value = reduce ? v : withTiming(v, { duration: ms });
  }, [v, ms, reduce, sv]);
  return sv;
}

// ─── the clock ───────────────────────────────────────────────────────────────────────────────────

/** A drawing that never changes for a given key, made once on the UI thread and replayed each frame. */
export function stillPicture(key: string, draw: (canvas: SkCanvas) => void): SkPicture {
  'worklet';
  const k = kit();
  let pic = k.pictures[key];
  if (!pic) pic = k.pictures[key] = createPicture(draw);
  return pic;
}

/** The clock's still parts (60 ticks, every fifth longer, and a fine ring of dots outside them), made once per size. */
function clockFace(size: number) {
  'worklet';
  const k = size / 300;
  const cx = size / 2;
  const cy = size / 2;
  return stillPicture('face' + size, (canvas) => {
    const tick = Skia.Paint();
    tick.setAntiAlias(true);
    tick.setStyle(PaintStyle.Stroke);
    for (let i = 0; i < 60; i++) {
      const a = -Math.PI / 2 + (i / 60) * TAU;
      const big = i % 5 === 0;
      const r1 = 124 * k;
      const r2 = (big ? 112 : 117) * k;
      tick.setColor(rgba(INK, big ? 0.34 : 0.16));
      tick.setStrokeWidth(big ? 1.4 : 1);
      canvas.drawLine(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, tick);
    }
    const b: Batch = {};
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * TAU;
      put(b, INK, 0.18, 1.3, cx + Math.cos(a) * 129 * k, cy + Math.sin(a) * 129 * k);
    }
    flush(canvas, b);
  });
}

const CLOCK_DOTS = 760;
const FLYERS = 70;

/**
 * Today's screen time as a ring of dots: grey for time used, teal for free time left, bright for
 * earned time left, with a hand at where the day has got to and the intro clock's ticks around it.
 * `burst` is the seconds since an earn (0 to 2; 2 when idle): dots fly up from below into the ring's end.
 */
function DotClockDots({ size, usedF, freeF, burst }: { size: number; usedF: number; freeF: number; burst: SharedValue<number> }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const used = useGlide(usedF);
  const free = useGlide(freeF);
  const { dots, fly } = useMemo(() => {
    const R = seeded(7);
    const gauss = () => (R() + R() + R() - 1.5) / 1.5;
    return {
      // Each dot: where it sits round the ring (0–1), its distance off the ring, its phase and size,
      // then the cosine and sine of its angle and of its phase, worked out once instead of every frame.
      dots: Array.from({ length: CLOCK_DOTS }, (_, i) => {
        const f = (i + R() * 0.9) / CLOCK_DOTS;
        const dr = gauss() * 9;
        const ph = R() * TAU;
        const s = 0.7 + R() * 0.9;
        const a = -Math.PI / 2 + f * TAU;
        return [f, dr, ph, s, Math.cos(a), Math.sin(a), Math.cos(ph), Math.sin(ph)];
      }),
      fly: Array.from({ length: FLYERS }, (_, i) => [i * 0.012, (R() - 0.5) * 160, 200 + R() * 80, 0.86 + R() * 0.14, gauss() * 8]),
    };
  }, []);

  const picture = useDerivedValue(() => {
    const time = t.value;
    const k = size / 300;
    const cx = size / 2;
    const cy = size / 2;
    const R0 = 96 * k;
    const uF = used.value;
    const fF = Math.max(uF, free.value);
    return createPicture((canvas) => {
      const b: Batch = {};
      // The ticks and the fine outer ring never move: drawn once into a picture and replayed.
      canvas.drawPicture(clockFace(size));
      // Each dot breathes on sin(time·w + phase), worked out from the frame's sin and cos of time·w
      // and the dot's own (kept) sin and cos of its phase, so a frame needs no trig per dot.
      const s1 = Math.sin(time * 0.9);
      const c1 = Math.cos(time * 0.9);
      const s2 = Math.sin(time);
      const c2 = Math.cos(time);
      const s3 = Math.sin(time * 1.6);
      const c3 = Math.cos(time * 1.6);
      const s4 = Math.sin(time * 2.2);
      const c4 = Math.cos(time * 2.2);
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const f = d[0];
        const cp = d[6];
        const sp = d[7];
        const r = R0 + d[1] * k + (reduce ? 0 : (s1 * cp + c1 * sp) * 2.2);
        const x = cx + d[4] * r;
        const y = cy + d[5] * r;
        if (f < uF) put(b, GREY, 0.13 + 0.05 * (s2 * cp + c2 * sp), 2.1 * d[3], x, y);
        else if (f < fF) put(b, TEAL, 0.55 + 0.4 * (0.5 + 0.5 * (s3 * cp + c3 * sp)), 2.1 * d[3], x, y);
        else put(b, PALE, 0.7 + 0.3 * (s4 * cp + c4 * sp), 2.8 * d[3], x, y);
      }
      // Earned dots flying in from the Start tile below.
      const since = burst.value;
      if (since >= 0 && since < 2) {
        for (let i = 0; i < fly.length; i++) {
          const [d0, x0, y0, f, j] = fly[i];
          const kk = Math.min(1, (since - d0) / 0.95);
          if (kk <= 0) continue;
          const e = 1 - Math.pow(1 - kk, 3);
          const a = -Math.PI / 2 + f * TAU;
          const tx = cx + Math.cos(a) * (R0 + j * k);
          const ty = cy + Math.sin(a) * (R0 + j * k);
          const sx = cx + x0 * k;
          const sy = cy + y0 * k;
          const mx = (sx + tx) / 2 + x0 * 0.4 * k;
          const my = Math.min(sy, ty) - 60 * k;
          const u = 1 - e;
          put(b, WHITE, 0.9 * (1 - Math.max(0, kk - 0.85) / 0.15), 3.6, u * u * sx + 2 * u * e * mx + e * e * tx, u * u * sy + 2 * u * e * my + e * e * ty);
        }
      }
      flush(canvas, b);
      // The hand, with a soft glow, from the centre to where the day has got to.
      const ha = -Math.PI / 2 + uF * TAU;
      const hand = Skia.Paint();
      hand.setAntiAlias(true);
      hand.setStyle(PaintStyle.Stroke);
      hand.setStrokeCap(StrokeCap.Round);
      hand.setColor(rgba(TEAL, 0.55));
      hand.setStrokeWidth(4);
      hand.setMaskFilter(blurOf(5));
      canvas.drawLine(cx, cy, cx + Math.cos(ha) * 80 * k, cy + Math.sin(ha) * 80 * k, hand);
      hand.setMaskFilter(null);
      hand.setColor(rgba(MINT, 1));
      hand.setStrokeWidth(1.6);
      canvas.drawLine(cx, cy, cx + Math.cos(ha) * 80 * k, cy + Math.sin(ha) * 80 * k, hand);
      canvas.drawCircle(cx, cy, 4, hand);
      const tip = Skia.Paint();
      tip.setAntiAlias(true);
      tip.setColor(rgba(WHITE, 1));
      canvas.drawCircle(cx + Math.cos(ha) * R0, cy + Math.sin(ha) * R0, 3.4, tip);
    });
  });

  return (
    <Canvas style={{ width: size, height: size }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// ─── the week ────────────────────────────────────────────────────────────────────────────────────

/** This week as seven dotted rings, Monday first: filled with light on days trained; today pulses. */
function DotWeekDots({ width, flags, today }: { width: number; flags: boolean[]; today: number }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const h = 48;
  const fills = useMemo(() => {
    const R = seeded(11);
    return Array.from({ length: 7 }, () => Array.from({ length: 26 }, () => [R() * TAU, Math.sqrt(R()) * 8, R() * 6]));
  }, []);
  const key = flags.map((f) => (f ? 1 : 0)).join('');
  const picture = useDerivedValue(() => {
    const time = t.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      for (let d = 0; d < 7; d++) {
        const on = key[d] === '1';
        const isT = d === today;
        const cx = (width / 7) * (d + 0.5);
        const cy = h / 2;
        const pulse = isT && !reduce ? 1 + 0.08 * Math.sin(time * 2.4) : 1;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU + (reduce ? 0 : time * 0.15);
          put(b, on ? TEAL : isT ? MINT : INK, on ? 0.9 : isT ? 0.75 : 0.28, 2.4, cx + Math.cos(a) * 12 * pulse, cy + Math.sin(a) * 12 * pulse);
        }
        if (on) for (const [a, r, ph] of fills[d]) put(b, '150,240,225', 0.5 + 0.4 * Math.sin(time * 2 + ph), 2, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width, height: h }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// ─── the week chart ──────────────────────────────────────────────────────────────────────────────

const ROWS = 14;

/** A dot-matrix column per day (three dots wide), rising to each day's value; the last day in teal. */
function DotMatrixDots({ width, height, values }: { width: number; height: number; values: number[] }) {
  const t = useTime();
  const max = Math.max(1, ...values);
  const levels = values.map((v) => (v / max) * ROWS);
  // The columns rise from zero each time the numbers change.
  const grow = useSharedValue(0);
  const reduce = useReducedMotion();
  const key = levels.map((l) => l.toFixed(2)).join(',');
  useEffect(() => {
    grow.value = 0;
    grow.value = reduce ? 1 : withTiming(1, { duration: 900 });
  }, [key, reduce, grow]);
  const picture = useDerivedValue(() => {
    const time = t.value;
    const g = grow.value;
    const lv = key.split(',').map(Number);
    return createPicture((canvas) => {
      const b: Batch = {};
      const gy = height / ROWS;
      const cw = width / lv.length;
      for (let d = 0; d < lv.length; d++) {
        const level = lv[d] * (1 - Math.pow(1 - g, 3));
        const x0 = cw * d + cw / 2 - 9;
        const last = d === lv.length - 1;
        for (let c = 0; c < 3; c++)
          for (let r = 0; r < ROWS; r++) {
            const on = r < level - 0.2;
            const top = on && Math.abs(r - (level - 1)) < 1;
            const x = x0 + c * 9;
            const y = height - gy * (r + 0.5);
            if (!on) put(b, INK, 0.07, 3.2, x, y);
            else if (last) put(b, TEAL, top ? 1 : 0.85, top ? 4.2 : 3.2, x, y);
            else put(b, INK, 0.45 + 0.1 * Math.sin(time * 1.2 + r * 0.5 + d), 3.2, x, y);
          }
      }
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width, height }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// ─── the day ─────────────────────────────────────────────────────────────────────────────────────

/** The day as 96 dots, one per quarter hour: amber in lock times, brighter where the day has passed,
 * a glowing bead for each set and a pulse at now. Times are ms; `locks` are [start, end] pairs. */
function DotFlowDots({ width, dayStart, dayEnd, now, sets, locks }: { width: number; dayStart: number; dayEnd: number; now: number; sets: number[]; locks: [number, number][] }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const h = 30;
  const span = Math.max(1, dayEnd - dayStart);
  const at = (ms: number) => Math.min(1, Math.max(0, (ms - dayStart) / span));
  const setF = sets.map(at);
  const lockF = locks.map(([s, e]) => [at(s), at(e)]);
  const nowF = at(now);
  const picture = useDerivedValue(() => {
    const time = t.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      const n = 96;
      const cy = h / 2;
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        const x = (width / n) * (i + 0.5);
        let lock = false;
        for (const [s, e] of lockF) if (f >= s && f < e) lock = true;
        const past = f < nowF;
        put(b, lock ? AMBER : INK, lock ? (past ? 0.5 : 0.3) : past ? 0.36 : 0.14, 2.6, x, cy);
      }
      flush(canvas, b);
      const glow: Batch = {};
      const bead: Batch = {};
      for (const f of setF) {
        put(glow, TEAL, 0.9, 14, f * width, cy);
        put(bead, '127,240,221', 1, 8, f * width, cy);
      }
      flush(canvas, glow, 5);
      flush(canvas, bead);
      const p = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3);
      const ring = Skia.Paint();
      ring.setAntiAlias(true);
      ring.setStyle(PaintStyle.Stroke);
      ring.setStrokeWidth(1.2);
      ring.setColor(Skia.Color(`rgba(${WHITE},${0.25 + 0.5 * (1 - p)})`));
      canvas.drawCircle(nowF * width, cy, 5 + p * 7, ring);
      const dot = Skia.Paint();
      dot.setAntiAlias(true);
      dot.setColor(rgba(WHITE, 1));
      canvas.drawCircle(nowF * width, cy, 3, dot);
    });
  });
  return (
    <Canvas style={{ width, height: h }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// ─── sets by exercise ────────────────────────────────────────────────────────────────────────────

const RING_DOTS = 420;

/** A slowly turning ring of dots, one arc per exercise in proportion to its sets, a gap between. */
function DotRingDots({ size, parts }: { size: number; parts: number[] }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const dots = useMemo(() => {
    const R = seeded(5);
    const gauss = () => (R() + R() + R() - 1.5) / 1.5;
    return Array.from({ length: RING_DOTS }, (_, i) => [i / RING_DOTS, gauss() * 6, R() * TAU]);
  }, []);
  const total = parts.reduce((a, p) => a + p, 0);
  const ends: number[] = [];
  let acc = 0;
  for (const p of parts) ends.push((acc += total > 0 ? p / total : 0));
  const picture = useDerivedValue(() => {
    const time = t.value;
    const k = size / 132;
    const rot = reduce ? 0 : time * 0.08;
    return createPicture((canvas) => {
      const b: Batch = {};
      for (const [f, dr, ph] of dots) {
        let col = -1;
        for (let i = 0; i < ends.length; i++)
          if (f < ends[i]) {
            col = i;
            break;
          }
        let gap = false;
        if (ends.length > 1) for (const e of ends) if (Math.abs(f - e) < 0.012 || Math.abs(f - e + 1) < 0.012) gap = true;
        if (gap) continue;
        const a = -Math.PI / 2 + f * TAU + rot;
        const r = 50 * k + dr * k + (reduce ? 0 : Math.sin(time + ph) * 1.5);
        const x = size / 2 + Math.cos(a) * r;
        const y = size / 2 + Math.sin(a) * r;
        if (col < 0) put(b, INK, 0.16, 2.2, x, y);
        else put(b, RING_RGB[col % RING_RGB.length], 0.55 + 0.4 * Math.sin(time * 1.5 + ph), 2.2, x, y);
      }
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width: size, height: size }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// ─── tile marks ──────────────────────────────────────────────────────────────────────────────────

/** The Start tile's mark: a turning dotted ring around a play triangle made of dots (dark, on the pale tile). */
function StartMarkDots({ size = 52 }: { size?: number }) {
  const t = useTime();
  const reduce = useReducedMotion();
  const picture = useDerivedValue(() => {
    const time = t.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      const c = size / 2;
      const br = reduce ? 1 : 1 + 0.06 * Math.sin(time * 2);
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + (reduce ? 0 : time * 0.4);
        put(b, DARK, 0.35 + 0.5 * ((i / 22 + time * 0.15) % 1), 2.8, c + Math.cos(a) * 20 * br, c + Math.sin(a) * 20 * br);
      }
      const tri = [
        [-5, -8],
        [-5, 8],
        [9, 0],
      ];
      for (let s = 0; s < 3; s++) {
        const p = tri[s];
        const q = tri[(s + 1) % 3];
        for (let j = 0; j < 5; j++) put(b, DARK, 0.9, 2.6, c + 1 + p[0] + ((q[0] - p[0]) * j) / 5, c + p[1] + ((q[1] - p[1]) * j) / 5);
      }
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width: size, height: size }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

/** A three-by-three grid of dots with `on` of them lit (the exercises on offer, or any count). */
function GridMarkDots({ on, size = 52 }: { on: number; size?: number }) {
  const t = useTime();
  const picture = useDerivedValue(() => {
    const time = t.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      const step = (size - 20) / 2;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) {
          const i = r * 3 + c;
          const lit = i < on;
          put(b, INK, lit ? 0.55 + 0.35 * Math.sin(time * 1.5 + i) : 0.15, lit ? 6 : 4.4, 10 + c * step, 10 + r * step);
        }
      flush(canvas, b);
    });
  });
  return (
    <Canvas style={{ width: size, height: size }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

// Each picture moves only while it is on screen.
export const DotClock = onScreen(DotClockDots);
export const DotWeek = onScreen(DotWeekDots);
export const DotMatrix = onScreen(DotMatrixDots);
export const DotFlow = onScreen(DotFlowDots);
export const DotRing = onScreen(DotRingDots);
export const StartMark = onScreen(StartMarkDots);
export const GridMark = onScreen(GridMarkDots);
