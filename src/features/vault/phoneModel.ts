/**
 * The phone the Vault draws, in dots: the newest model of the platform it runs on, in its real
 * proportions. Plain geometry (no Skia), made once, so it can be tested. Points are flat [x, y, …]
 * lists around the phone's centre, in points at scale 1; y grows downwards.
 *
 *  - iPhone 18 Pro Max: rounded corners, a small Dynamic Island, the full-width camera plateau with
 *    three lenses in a triangle, Action button and volume on the left, side button and Camera Control
 *    on the right.
 *  - Pixel 11 Pro XL: the camera bar across the back, a centred punch-hole camera.
 *  - Galaxy S26 Ultra: squarer corners, separate lenses down the left, a punch-hole camera.
 */

export type PhoneKind = 'iphone' | 'pixel' | 'galaxy';

export interface PhoneModel {
  kind: PhoneKind;
  W: number;
  H: number;
  /** The outline, clockwise from the top middle, so the timer fills like a clock. */
  rim: number[];
  /** The screen's edge, just inside the rim. */
  screen: number[];
  /** The camera cut-out at the top of the screen, and its centre. */
  cut: number[];
  island: [number, number];
  /** Lock-screen marks: the torch and camera buttons (iPhone) and the home bar. */
  lock: number[];
  /** Side buttons as seen from the front (x > 0 is the right side). */
  buttons: number[];
  /** The back, seen from behind with the top up. */
  plate: number[];
  plateFill: number[];
  pill: number[];
  /** Each lens's outer and inner ring, and their centres. */
  lensOuter: number[];
  lensInner: number[];
  lensCentres: number[];
  /** Flash, LiDAR and microphone. */
  small: number[];
}

const STEP = 6.2;

export function rrect(w: number, h: number, r: number, step: number, x0 = 0, y0 = 0): number[] {
  const pts: number[] = [];
  const hw = w / 2;
  const hh = h / 2;
  const edge = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0; i < n; i++) pts.push(x0 + ax + ((bx - ax) * i) / n, y0 + ay + ((by - ay) * i) / n);
  };
  const arc = (cx: number, cy: number, a0: number) => {
    const n = Math.max(2, Math.round((r * Math.PI) / 2 / step));
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push(x0 + cx + Math.cos(a) * r, y0 + cy + Math.sin(a) * r);
    }
  };
  edge(0, -hh, hw - r, -hh);
  arc(hw - r, -hh + r, -Math.PI / 2);
  edge(hw, -hh + r, hw, hh - r);
  arc(hw - r, hh - r, 0);
  edge(hw - r, hh, -hw + r, hh);
  arc(-hw + r, hh - r, Math.PI / 2);
  edge(-hw, hh - r, -hw, -hh + r);
  arc(-hw + r, -hh + r, Math.PI);
  edge(-hw + r, -hh, 0, -hh);
  return pts;
}

export function ring(x: number, y: number, r: number, step: number): number[] {
  const n = Math.max(6, Math.round((2 * Math.PI * r) / step));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(x + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r);
  return out;
}

function fill(x0: number, y0: number, x1: number, y1: number, step: number, keep?: (x: number, y: number) => boolean): number[] {
  const out: number[] = [];
  for (let y = y0; y <= y1 + 1e-6; y += step) for (let x = x0; x <= x1 + 1e-6; x += step) if (!keep || keep(x, y)) out.push(x, y);
  return out;
}

const inRR = (x: number, y: number, cx: number, cy: number, w: number, h: number, r: number) => {
  const dx = Math.max(Math.abs(x - cx) - (w / 2 - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (h / 2 - r), 0);
  return dx * dx + dy * dy <= r * r;
};

export function phoneModel(kind: PhoneKind): PhoneModel {
  const [W, H, R] = kind === 'iphone' ? [150, 314, 36] : kind === 'pixel' ? [148, 316, 30] : [150, 314, 15];
  const top = -H / 2;
  const iy = kind === 'iphone' ? top + 17 : top + 15;
  const lock: number[] = [];
  if (kind === 'iphone') for (const sx of [-1, 1]) lock.push(...ring(sx * (W / 2 - 25), H / 2 - 32, 9, 2.8));
  for (let x = -22; x <= 22; x += 3.4) lock.push(x, H / 2 - 9);
  const side = (x: number, y0: number, y1: number) => fill(x, y0, x, y1, 3.2);
  const buttons =
    kind === 'iphone'
      ? [
          ...side(-W / 2 - 2.4, top + 62, top + 74),
          ...side(-W / 2 - 2.4, top + 88, top + 108),
          ...side(-W / 2 - 2.4, top + 116, top + 136),
          ...side(W / 2 + 2.4, top + 92, top + 128),
          ...side(W / 2 + 2.4, top + 188, top + 210),
        ]
      : [...side(W / 2 + 2.4, top + 70, top + 106), ...side(W / 2 + 2.4, top + 118, top + 136)];

  let plate: number[] = [];
  let plateFill: number[] = [];
  let pill: number[] = [];
  let lenses: [number, number, number][];
  let small: [number, number, number][];
  if (kind === 'iphone') {
    const ph = 86;
    const py = top + 6 + ph / 2;
    plate = rrect(W - 12, ph, R - 6, 4.6, 0, py);
    plateFill = fill(-W / 2 + 10, top + 10, W / 2 - 10, top + 6 + ph - 4, 6.5, (x, y) => inRR(x, y, 0, py, W - 16, ph - 4, R - 8));
    lenses = [
      [-46, top + 28, 14],
      [-46, top + 66, 14],
      [-16, top + 47, 14],
    ];
    small = [
      [40, top + 28, 4.5],
      [40, top + 64, 5.5],
      [18, top + 22, 1.6],
    ];
  } else if (kind === 'pixel') {
    const by = top + 70;
    plate = rrect(W - 18, 34, 17, 4.4, 0, by);
    plateFill = fill(-W / 2 + 12, by - 14, W / 2 - 12, by + 14, 6, (x, y) => inRR(x, y, 0, by, W - 22, 30, 15));
    pill = rrect(78, 26, 13, 3.6, -16, by);
    lenses = [
      [-42, by, 9],
      [-17, by, 9],
      [8, by, 9],
    ];
    small = [
      [38, by - 5, 3.2],
      [38, by + 6, 2.4],
    ];
  } else {
    const x0 = -W / 2 + 30;
    lenses = [
      [x0, top + 30, 12.5],
      [x0, top + 62, 12.5],
      [x0, top + 94, 12.5],
      [x0 + 30, top + 30, 9],
    ];
    small = [
      [x0 + 30, top + 56, 3.4],
      [x0 + 30, top + 68, 2.6],
    ];
  }

  return {
    kind,
    W,
    H,
    rim: rrect(W, H, R, STEP),
    screen: rrect(W - 9, H - 9, Math.max(4, R - 5), 5),
    cut: kind === 'iphone' ? rrect(34, 11, 5.5, 2.6, 0, iy) : ring(0, iy, 4.2, 2.4),
    island: [0, iy],
    lock,
    buttons,
    plate,
    plateFill,
    pill,
    lensOuter: lenses.flatMap(([x, y, r]) => ring(x, y, r, 3.2)),
    lensInner: lenses.flatMap(([x, y, r]) => ring(x, y, r * 0.55, 2.8)),
    lensCentres: lenses.flatMap(([x, y]) => [x, y]),
    small: small.flatMap(([x, y, r]) => ring(x, y, r, 2.4)),
  };
}

/** Which phone to draw: the platform's newest, a Galaxy when the maker is Samsung. */
export function kindFor(os: string, maker?: string | null): PhoneKind {
  if (os !== 'android') return 'iphone';
  return /samsung/i.test(maker ?? '') ? 'galaxy' : 'pixel';
}

/** A 5×7 dot font for the lock screen's clock. */
const FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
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

/** The dots of a clock reading `text` ("09:41"), centred on x = 0 with its middle row at `cy`. */
export function clockDots(text: string, cy: number, step: number): number[] {
  const chars = [...text].filter((c) => FONT[c]);
  const cols = chars.map((c) => FONT[c][0].length);
  const gap = step * 1.1;
  const w = cols.reduce((a, b) => a + b * step, 0) + gap * (cols.length - 1);
  const out: number[] = [];
  let x = -w / 2;
  chars.forEach((c, k) => {
    FONT[c].forEach((row, r) => [...row].forEach((b, ci) => b === '1' && out.push(x + ci * step + step / 2, cy + (r - 3) * step)));
    x += cols[k] * step + gap;
  });
  return out;
}

/**
 * One notification card, around y = 0: its outline, the app's icon, two lines of text. Each entry is
 * [x, y, diameter, colour index, strength]; the colours are CARD_COLOURS. `app` picks the icon's
 * colour and the lines' lengths, so cards differ.
 */
export const CARD_COLOURS = ['207,230,242', '111,224,205', '242,180,90', '159,196,232', '214,250,243', '255,140,120'];
export function cardDots(W: number, app: number): number[] {
  const cw = W - 22;
  const out: number[] = [];
  const o = rrect(cw, 32, 11, 4.4);
  for (let i = 0; i < o.length; i += 2) out.push(o[i], o[i + 1], 2.1, 0, 0.38);
  const ix = -cw / 2 + 15;
  const icon = rrect(16, 16, 5, 2.9, ix, 0);
  const iconColour = [1, 2, 3, 4, 5][app % 5];
  for (let i = 0; i < icon.length; i += 2) out.push(icon[i], icon[i + 1], 2, iconColour, 0.85);
  out.push(ix + 7, -7, 4.2, 2, 0.95);
  for (let x = ix + 16; x <= ix + 16 + 46 + (app % 3) * 8; x += 3.3) out.push(x, -5, 1.9, 4, 0.6);
  for (let x = ix + 16; x <= ix + 16 + 70 - (app % 2) * 18; x += 3.3) out.push(x, 5, 1.7, 0, 0.3);
  return out;
}
