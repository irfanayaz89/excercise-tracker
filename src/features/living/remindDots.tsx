import { Canvas, createPicture, Picture } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { useDerivedValue, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { flush, GREY, INK, MINT, put, seeded, TAU, useTime, WHITE, type Batch } from './dots';

/**
 * The reminders screen's lock screen, in dots: the reminder's time as a dot-matrix clock, and a swarm
 * that gathers into the notification's outline (the card itself is a view laid over it, so its text
 * stays sharp). Changing the time moves the clock's dots into the new digits.
 */

/** 5×7 glyphs for the times on offer. */
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
};

const STEP = 8;
/** Where the clock's top sits, and where the card's top sits, in the picture. */
export const LOCK_CLOCK_Y = 26;
export const LOCK_CARD_Y = 142;

/** The dots of a clock reading `text` ("6:00"), centred in `width`. */
function clockDots(text: string, width: number): number[] {
  const chars = [...text].filter((c) => GLYPHS[c]);
  const widths = chars.map((c) => GLYPHS[c][0].length);
  const total = widths.reduce((a, w) => a + w, 0) + (chars.length - 1) * 1.6;
  let x = width / 2 - (total * STEP) / 2 + STEP / 2;
  const out: number[] = [];
  chars.forEach((c, i) => {
    GLYPHS[c].forEach((row, ry) => [...row].forEach((v, rx) => v === '1' && out.push(x + rx * STEP, LOCK_CLOCK_Y + ry * STEP)));
    x += (widths[i] + 1.6) * STEP;
  });
  return out;
}

/** Points around a rounded rectangle and a soft grid inside it, where the swarm lands. */
function cardDots(width: number, cardW: number, cardH: number): { x: number; y: number; edge: boolean }[] {
  const x0 = (width - cardW) / 2;
  const y0 = LOCK_CARD_Y;
  const r = 20;
  const out: { x: number; y: number; edge: boolean }[] = [];
  const straight = [cardW - 2 * r, cardH - 2 * r];
  const per = 2 * (straight[0] + straight[1]) + TAU * r;
  for (let i = 0; i < 150; i++) {
    let d = (i / 150) * per;
    const corner = (cx: number, cy: number, a0: number) => {
      const a = a0 + d / r;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    const segs: [number, () => number[]][] = [
      [straight[0], () => [x0 + r + d, y0]],
      [(Math.PI * r) / 2, () => corner(x0 + cardW - r, y0 + r, -Math.PI / 2)],
      [straight[1], () => [x0 + cardW, y0 + r + d]],
      [(Math.PI * r) / 2, () => corner(x0 + cardW - r, y0 + cardH - r, 0)],
      [straight[0], () => [x0 + cardW - r - d, y0 + cardH]],
      [(Math.PI * r) / 2, () => corner(x0 + r, y0 + cardH - r, Math.PI / 2)],
      [straight[1], () => [x0, y0 + cardH - r - d]],
      [(Math.PI * r) / 2, () => corner(x0 + r, y0 + r, Math.PI)],
    ];
    for (const [len, at] of segs) {
      if (d <= len) {
        const [x, y] = at();
        out.push({ x, y, edge: true });
        break;
      }
      d -= len;
    }
  }
  const cols = Math.floor((cardW - 30) / 11);
  for (let row = 0; row < 7; row++)
    for (let c = 0; c < cols; c++) out.push({ x: x0 + 18 + c * 11 + (row % 2) * 5, y: y0 + 14 + row * ((cardH - 28) / 6), edge: false });
  return out;
}

/** The card's cycle while asking (s): gather 1.3, show 3.6, let go 1.1, rest 1. */
const CYCLE = 7;

/**
 * How far the swarm has gathered (0–1) and how visible the card is (0–1) at `time`. `hold` (0–1)
 * keeps both there once reminders are on or blocked.
 */
export function lockPhase(time: number, hold: number): { gather: number; card: number } {
  'worklet';
  const c = time % CYCLE;
  let gather = 0;
  let card = 0;
  if (c < 1.3) gather = c / 1.3;
  else if (c < 4.9) gather = 1;
  else if (c < 6) gather = 1 - (c - 4.9) / 1.1;
  if (c >= 1.1 && c < 1.5) card = (c - 1.1) / 0.4;
  else if (c >= 1.5 && c < 4.9) card = 1;
  else if (c >= 4.9 && c < 5.3) card = 1 - (c - 4.9) / 0.4;
  return { gather: Math.max(gather, hold), card: Math.max(card, hold) };
}

export function DotLock({
  width,
  height,
  clock,
  cardW,
  cardH,
  hold,
  dim,
}: {
  width: number;
  height: number;
  /** The reminder's time as the clock shows it, "6:00". */
  clock: string;
  cardW: number;
  cardH: number;
  hold: SharedValue<number>;
  dim: SharedValue<number>;
}) {
  const t = useTime();
  const reduce = useReducedMotion();

  // The clock's dots glide from the last time's digits into the new one's.
  const to = useMemo(() => clockDots(clock, width), [clock, width]);
  const morph = useSharedValue(1);
  const [pair, setPair] = useState({ a: to, b: to });
  if (pair.b !== to) setPair({ a: pair.b, b: to });
  useEffect(() => {
    morph.set(0);
    morph.set(reduce ? 1 : withTiming(1, { duration: 650 }));
  }, [pair, reduce, morph]);

  const swarm = useMemo(() => {
    const R = seeded(29);
    return cardDots(width, cardW, cardH).map((p) => [p.x, p.y, p.edge ? 1 : 0, width / 2 + (R() - 0.5) * width * 1.1, 70 + R() * (height - 80), R() * 0.35, R() * TAU, 0.7 + R() * 0.6]);
  }, [width, height, cardW, cardH]);

  const picture = useDerivedValue(() => {
    const time = t.value;
    const k = 1 - Math.pow(1 - morph.value, 3);
    const off = dim.value;
    const { gather } = reduce ? { gather: 1 } : lockPhase(time, hold.value);
    const { a, b } = pair;
    return createPicture((canvas) => {
      const bt: Batch = {};
      // The clock, breathing, with a slow sheen passing over it.
      const n = Math.max(a.length, b.length) / 2;
      const sheen = reduce ? -1 : ((time * 0.18) % 1.6) - 0.3;
      for (let i = 0; i < n; i++) {
        const ia = (i % (a.length / 2)) * 2;
        const ib = (i % (b.length / 2)) * 2;
        const x = a[ia] + (b[ib] - a[ia]) * k;
        const y = a[ia + 1] + (b[ib + 1] - a[ia + 1]) * k;
        const u = (x - (width / 2 - 110)) / 220;
        const s = Math.exp(-(((u - sheen) / 0.12) ** 2));
        const lit = 0.72 + 0.12 * Math.sin(time * 1.3 + x * 0.05 + y * 0.03) + 0.2 * s;
        put(bt, WHITE, lit * (1 - 0.55 * off), 3.8, x, y);
      }
      // The swarm, gathering into the card's outline; the card itself takes over once it's there.
      const { card } = reduce ? { card: 1 } : lockPhase(time, hold.value);
      for (const [tx, ty, edge, sx, sy, d0, ph, sz] of swarm) {
        const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, (gather - d0) / (1 - d0 * 0.9))), 3);
        const dx = reduce ? 0 : Math.sin(time * 0.7 + ph) * 8;
        const dy = reduce ? 0 : Math.cos(time * 0.5 + ph) * 6;
        const x = sx + dx + (tx - sx - dx) * e;
        const y = sy + dy + (ty - sy - dy) * e;
        const al = (0.16 + 0.5 * e) * (edge ? 1 : 0.55) * (1 - 0.75 * card);
        const col = off > 0.5 ? GREY : edge ? MINT : INK;
        put(bt, col, al * (off > 0.5 ? 0.8 : 1), (edge ? 3 : 2.4) * sz, x, y);
      }
      flush(canvas, bt);
    });
  });

  return (
    <Canvas style={{ width, height }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}
