import { Canvas, createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { AMBER, type Batch, blurOf, DARK, flush, GREY, INK, onScreen, put, rgba, seeded, stillPicture, TAU, TEAL, useGlide, useTime, WHITE } from './dots';

/**
 * Focus's hero in Living light: the intro's phone drawn in dots, holding the apps you block. Its
 * screen is lit from the bottom with the time left today and drains as it's used; the pale layer
 * at the bottom is earned time, and dots pour in from below after an earn. During a lock or a
 * workout focus the apps dim and an amber lock sits in the middle.
 */

const PW = 150;
const PH = 290;
const PRAD = 30;
const IW = PW - 22;
const IH = PH - 22;
const GS = 6.4;
const TILE = 30;
const TG = 11;

type Pt = [number, number];

/** The dots around a rounded rectangle centred on 0,0, a dot every `step`. */
function outline(w: number, h: number, r: number, step: number): Pt[] {
  const pts: Pt[] = [];
  const hw = w / 2;
  const hh = h / 2;
  const edge = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0; i < n; i++) pts.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
  };
  const arc = (cx: number, cy: number, a0: number) => {
    const n = Math.max(2, Math.round((r * Math.PI) / 2 / step));
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  edge(-hw + r, -hh, hw - r, -hh);
  arc(hw - r, -hh + r, -Math.PI / 2);
  edge(hw, -hh + r, hw, hh - r);
  arc(hw - r, hh - r, 0);
  edge(hw - r, hh, -hw + r, hh);
  arc(-hw + r, hh - r, Math.PI / 2);
  edge(-hw, hh - r, -hw, -hh + r);
  arc(-hw + r, -hh + r, Math.PI);
  return pts;
}

/** Simple marks for the app tiles: play, a camera ring, a heart, a chat bubble. */
function marks(): Pt[][] {
  const play: Pt[] = [];
  const tri: Pt[] = [
    [-4, -6],
    [-4, 6],
    [6, 0],
  ];
  for (let s = 0; s < 3; s++) {
    const p = tri[s];
    const q = tri[(s + 1) % 3];
    for (let k = 0; k < 4; k++) play.push([p[0] + ((q[0] - p[0]) * k) / 4, p[1] + ((q[1] - p[1]) * k) / 4]);
  }
  const ring: Pt[] = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * TAU) * 6, Math.sin((i / 12) * TAU) * 6]);
  const heart: Pt[] = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * TAU;
    const x = 16 * Math.sin(a) ** 3;
    const y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
    return [x * 0.42, y * 0.42 - 1];
  });
  const chat: Pt[] = [
    ...Array.from({ length: 10 }, (_, i): Pt => {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.6;
      return [Math.cos(a) * 6.5, Math.sin(a) * 5];
    }),
    [-4, 5],
    [-6, 7],
  ];
  return [play, ring, heart, chat];
}

type Geo = { tiles: { x: number; y: number; pts: Pt[] }[]; rim: Pt[]; rim2: Pt[] };

/** The phone's still parts in its own coordinates, for the lit apps (`lit`, one bit each) and lock `L`. */
function phoneStill(geo: Geo, lit: number, L: number) {
  'worklet';
  return stillPicture('phone|' + lit + '|' + L, (canvas) => {
    const b: Batch = {};
    // The apps: bright where the screen is lit, dark above the line, amber while locked.
    for (let i = 0; i < geo.tiles.length; i++) {
      const tl = geo.tiles[i];
      const on = (lit >> i) & 1;
      const rgb = L > 0.5 ? AMBER : on ? '238,245,247' : INK;
      const al = L > 0.5 ? 0.35 * L : on ? 0.92 : 0.38;
      for (const [ox, oy] of tl.pts) put(b, rgb, al, 1.9, tl.x + ox, tl.y + oy);
    }
    // The frame, the island and the home bar.
    const fr = `${Math.round(207 + 35 * L)},${Math.round(230 - 50 * L)},${Math.round(242 - 152 * L)}`;
    for (const [ox, oy] of geo.rim) put(b, fr, 0.85, 2.3, ox, oy);
    for (const [ox, oy] of geo.rim2) put(b, fr, 0.25, 1.4, ox, oy);
    for (let i = 0; i < 9; i++) put(b, DARK, 1, 4.2, -12 + i * 3, -IH / 2 + 8);
    for (let i = 0; i < 12; i++) put(b, fr, 0.6, 1.8, -18 + i * 3.2, IH / 2 - 6);
    flush(canvas, b);
  });
}

function DotPhoneDots({
  width,
  leftF,
  earnedF,
  locked,
  burst,
}: {
  width: number;
  /** Share of today's time still left (0–1). */
  leftF: number;
  /** Share of today's time that is earned time still left (0–1, at most leftF). */
  earnedF: number;
  locked: boolean;
  /** Seconds since an earn, 0 to 2 (2 when idle). */
  burst: SharedValue<number>;
}) {
  const t = useTime();
  const reduce = useReducedMotion();
  const lv = useGlide(Math.min(1, Math.max(0, leftF)), 900);
  const ev = useGlide(Math.min(1, Math.max(0, Math.min(leftF, earnedF))), 900);
  const lk = useGlide(locked ? 1 : 0, 600);
  const height = Math.round(PH + 40);

  const geo = useMemo(() => {
    const R = seeded(41);
    const grid: number[][] = [];
    for (let gy = -IH / 2 + GS / 2; gy < IH / 2; gy += GS)
      for (let gx = -IW / 2 + GS / 2; gx < IW / 2; gx += GS) {
        const cr = PRAD - 10;
        const qx = Math.max(0, Math.abs(gx) - (IW / 2 - cr));
        const qy = Math.max(0, Math.abs(gy) - (IH / 2 - cr));
        if (qx * qx + qy * qy <= cr * cr) {
          const ph = R() * TAU;
          // Position, column, and the cosine and sine of the dot's phase (kept, so frames need no trig per dot).
          grid.push([gx, gy, Math.round((gx + IW / 2) / GS), Math.cos(ph), Math.sin(ph)]);
        }
      }
    const ms = marks();
    const tileTop = -IH / 2 + 34;
    const tiles: { x: number; y: number; pts: Pt[] }[] = [];
    const tileRim = outline(TILE, TILE, 9, 3);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const x = -TILE - TG + c * (TILE + TG);
        const y = tileTop + r * (TILE + TG) + TILE / 2;
        tiles.push({ x, y, pts: [...tileRim, ...ms[(r * 3 + c) % 4]] });
      }
    const fly = Array.from({ length: 70 }, (_, i) => [i * 0.01, (R() - 0.5) * 220, R() * 2 - 1, R()]);
    const cols = 1 + grid.reduce((m, g) => Math.max(m, g[2]), 0);
    return { grid, cols, tiles, rim: outline(PW, PH, PRAD, 3.2), rim2: outline(PW - 10, PH - 10, PRAD - 5, 5.5), fly };
  }, []);

  const picture = useDerivedValue(() => {
    const time = t.value;
    const L = lk.value;
    const left = lv.value;
    const earned = ev.value;
    const since = burst.value;
    const cx = width / 2;
    const cy = height / 2;
    // Held in a hand: the phone turns a little, as in the intro.
    const a = reduce ? 0.12 : Math.sin(time * 0.45) * 0.2 + 0.08;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = (x: number) => cx + x * ca;
    const py = (x: number, y: number) => cy + y * (1 + x * sa * 0.0022);
    // The same turn as a canvas transform (a slight perspective), so the phone is drawn in its own
    // coordinates and its still parts can be one cached picture.
    const kp = sa * 0.0022;
    const lvY = IH / 2 - IH * left;
    const evY = IH / 2 - IH * earned;
    // What the still parts depend on: which rows of apps are lit, and the lock (in 20 steps).
    const Lq = Math.round(L * 20) / 20;
    let lit = 0;
    for (let i = 0; i < geo.tiles.length; i++) if (geo.tiles[i].y > lvY) lit |= 1 << i;
    return createPicture((canvas) => {
      // A soft glow behind the phone: teal with time left, amber while locked.
      const glow = Skia.Paint();
      glow.setAntiAlias(true);
      glow.setColor(L > 0.5 ? rgba(AMBER, 0.1) : rgba(TEAL, Math.round((0.07 + 0.13 * left) * 100) / 100));
      glow.setMaskFilter(blurOf(24));
      canvas.drawCircle(cx, cy, Math.min(60, width / 2 - 70), glow);

      canvas.save();
      canvas.concat(Skia.Matrix([ca - cx * kp, 0, cx, -cy * kp, 1, cy, -kp, 0, 1]));
      // The apps, the frame, the island and the home bar: still, so drawn once per state.
      canvas.drawPicture(phoneStill(geo, lit, Lq));
      const b: Batch = {};
      // The screen, lit from the bottom up to the time left; pale at the bottom for earned time.
      // The wave along the lit line, once per column; each dot's breathing from the frame's sin and
      // cos of time and its own kept sin and cos of phase.
      const waves = new Array<number>(geo.cols);
      for (let c = 0; c < geo.cols; c++) waves[c] = reduce ? 0 : Math.sin(c * 0.7 + time * 2) * 2.2;
      const s2 = Math.sin(time * 2);
      const c2 = Math.cos(time * 2);
      const s15 = Math.sin(time * 1.5);
      const c15 = Math.cos(time * 1.5);
      const dimE = 1 - L * 0.6;
      const dimT = 1 - L * 0.55;
      for (let i = 0; i < geo.grid.length; i++) {
        const g = geo.grid[i];
        const x = g[0];
        const y = g[1];
        const wave = waves[g[2]];
        if (y > evY + wave * 0.5) put(b, '214,250,243', (0.55 + 0.3 * (s2 * g[3] + c2 * g[4])) * dimE, 2.1, x, y);
        else if (y > lvY + wave) {
          if (Math.abs(y - (lvY + wave)) < GS * 0.6) put(b, '200,255,245', 1 - L * 0.5, 3, x, y);
          else put(b, TEAL, (0.42 + 0.25 * (s15 * g[3] + c15 * g[4])) * dimT, 2.1, x, y);
        } else put(b, GREY, 0.1 - L * 0.04, 2.1, x, y);
      }
      // The lock.
      if (L > 0.02) {
        const ly = 26;
        for (let i = 0; i <= 14; i++) {
          const an = Math.PI + (i / 14) * Math.PI;
          const x = Math.cos(an) * 11;
          put(b, AMBER, 0.95 * L, 2.8, x, ly - 4 + Math.sin(an) * 12);
        }
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++) {
            const x = -12.5 + i * 5;
            put(b, AMBER, 0.95 * L, 3, x, ly - 2 + j * 5);
          }
      }
      flush(canvas, b);
      canvas.restore();
      // Earned time pouring in from below, as reps do in the intro: bright dots with a soft glow.
      const fl: Batch = {};
      if (since >= 0 && since < 2) {
        for (const [d0, x0, tx, ty] of geo.fly) {
          const k = Math.min(1, (since - d0) / 1);
          if (k <= 0) continue;
          const e = 1 - Math.pow(1 - k, 3);
          const sx = cx + x0;
          const sy = height + 40;
          const gx = tx * IW * 0.45;
          const ex = px(gx);
          const ey = py(gx, IH / 2 - 8 - ty * IH * 0.35);
          const u = 1 - e;
          const mx = (sx + ex) / 2 + x0 * 0.3;
          const my = (sy + ey) / 2 + 30;
          put(fl, WHITE, 0.95 * (1 - Math.max(0, k - 0.8) / 0.2), 4.4, u * u * sx + 2 * u * e * mx + e * e * ex, u * u * sy + 2 * u * e * my + e * e * ey);
        }
        flush(canvas, fl, 3);
        flush(canvas, fl);
      }
    });
  });

  return (
    <Canvas style={{ width, height }} accessible={false}>
      <Picture picture={picture} />
    </Canvas>
  );
}

/** Earned time left as a half circle of dots, lit from the left for what's still there. */
function DotGaugeDots({ width, left }: { width: number; left: number }) {
  const t = useTime();
  const f = useGlide(Math.min(1, Math.max(0, left)), 900);
  const h = Math.round(width / 2 + 12);
  const picture = useDerivedValue(() => {
    const time = t.value;
    const share = f.value;
    return createPicture((canvas) => {
      const b: Batch = {};
      const cx = width / 2;
      const cy = h - 6;
      const n = 46;
      for (let ring = 0; ring < 3; ring++) {
        const r = width / 2 - 8 - ring * 8;
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const a = Math.PI + u * Math.PI;
          const on = share > 0 && u <= share;
          put(b, on ? TEAL : INK, on ? 0.55 + 0.35 * Math.sin(time * 1.6 + i * 0.3 + ring) : 0.12, ring === 0 ? 3.4 : 2.6, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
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

// Each picture moves only while it is on screen.
export const DotPhone = onScreen(DotPhoneDots);
export const DotGauge = onScreen(DotGaugeDots);
