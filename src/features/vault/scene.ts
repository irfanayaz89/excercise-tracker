import { put, type Batch } from '@/features/living/batch';
import { CARD_COLOURS, type PhoneModel } from './phoneModel';

/**
 * One frame of the Vault's phone, as dots (plain code, run on the UI thread each frame, and in tests
 * to time it): where the phone is, how far it has turned, its lock screen pulled into the cut-out or
 * its back with the rim as the timer. The picture (VaultPhone) draws what this returns: the dots, the
 * soft glows, and the glass slab under them.
 */

/** Where the Vault is. The numbers are what the picture reads. */
export const PHASE = { idle: 0, seal: 1, run: 2, confirm: 3, done: 4, ended: 5 } as const;
export type Phase = keyof typeof PHASE;

export interface SceneIn {
  width: number;
  height: number;
  /** The picture's clock (s). */
  time: number;
  phase: number;
  /** Clock times: the phase began, the phone was last laid down, last picked up, a quarter's wave began. */
  since: number;
  downAt: number;
  pickAt: number;
  waveAt: number;
  /** How much of the time is used (0–1). */
  used: number;
  pickups: number;
  /** 1 while the phone is picked up during the vault. */
  up: number;
  /** 0–1: the phone tips back while you're asked whether to end. */
  tilt: number;
  /** Reduced motion: every change is shown at its end, nothing drifts. */
  still: boolean;
}

export interface SceneOut {
  b: Batch;
  /** Glows as [x, y, radius, strength, layer] (layer 0 under the slab, 1 over it). */
  glows: number[];
  /** The slab's outline, [x, y, …] on screen. */
  slab: number[];
}

// The app's dot colours (the same as src/features/living/dots.tsx, kept here so this stays plain code).
const TEAL = '79,216,194';
const MINT = '111,224,205';
const PALE = '214,250,243';
const INK = '207,230,242';
const AMBER = '242,180,90';

/** The scene's own size, which every size is relative to (it was designed at 390 × 844 pt). */
const BASE_W = 390;
const BASE_H = 844;

const clamp = (x: number) => {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
};
const ease = (x: number) => {
  'worklet';
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
};

/** One dot of radius `r`; bright ones get a soft halo. */
function dot(b: Batch, x: number, y: number, r: number, rgb: string, a: number, halo = false) {
  'worklet';
  if (a <= 0.01) return;
  if (halo) put(b, rgb, a * 0.16, r * 6.4, x, y);
  put(b, rgb, a, r * 2, x, y);
}

export function buildScene(M: PhoneModel, clockPts: number[], cards: number[][], s: SceneIn): SceneOut {
  'worklet';
  const still = s.still;
  const time = still ? 0 : s.time;
  const width = s.width;
  const height = s.height;
  const top = -M.H / 2;
  const phase = s.phase;
  const T = still ? 99 : time - s.since;
  const u = width / BASE_W;
  const vy = height / BASE_H;
  const idle = phase === PHASE.idle;
  const seal = phase === PHASE.seal;
  const live = phase === PHASE.run || phase === PHASE.confirm;
  const done = phase === PHASE.done;
  const ended = phase === PHASE.ended;
  const sealT = seal ? T : idle ? 0 : 99;
  const doneT = done ? T : 0;
  const endT = ended ? T : 0;
  const runT = still ? 99 : time - s.downAt;
  const pickT = still ? 99 : time - s.pickAt;
  const f = s.used;
  const pickups = s.pickups;
  const isUp = live && s.up > 0.5;
  const breath = still ? 0 : Math.sin(2 * Math.PI * 0.1 * time);

  // Where the phone is and how far it has turned (0 face up, PI face down).
  const k = idle ? 0 : seal ? ease(sealT / 3.4) : 1;
  const settle = done ? ease((doneT - 2.9) / 1.4) : 0;
  let cx = width / 2;
  // Waiting, it sits small and high above the choices; turning over, it comes down to the middle.
  const cy = (182 + 198 * k - 118 * settle) * vy;
  const sc = (0.7 + 0.4 * k - 0.2 * settle) * u;
  let th = 0;
  if (seal) th = Math.PI * ease((sealT - 1.15) / 1.4);
  else if (live) th = Math.PI - 0.3 * s.tilt - (isUp ? 0.22 * Math.sin(Math.PI * clamp(pickT / 1.2)) : 0);
  else if (done) th = Math.PI * (1 - ease((doneT - 1.5) / 1.5));
  else if (ended) th = Math.PI * (1 - ease(endT / 1.3));
  // The end: it buzzes twice before it turns over.
  if (done && doneT < 1.4 && !still) {
    const on = doneT < 0.5 || (doneT > 0.75 && doneT < 1.25) ? 1 : 0;
    cx += Math.sin(doneT * 90) * 2.2 * on * u;
  }
  let lift = seal ? Math.sin(Math.PI * clamp((sealT - 0.9) / 1.9)) * 26 : done ? Math.sin(Math.PI * clamp((doneT - 1.3) / 1.9)) * 22 : 0;
  if (isUp) lift += 14 * ease(pickT / 0.4);
  lift *= u;
  const ct = Math.cos(th);
  const stt = Math.sin(th);
  const D = 760 * u;
  const face = ct >= 0;
  // A point of the phone (x, y around its centre) on screen, and its perspective scale.
  const px = (x: number, y: number) => {
    'worklet';
    const p = D / (D - y * stt * sc);
    return cx + x * sc * p;
  };
  const py = (y: number) => {
    'worklet';
    const p = D / (D - y * stt * sc);
    return cy - lift + y * ct * sc * p;
  };
  const b: Batch = {};
  /** A dot of the phone at (x, y) around its centre, put where it shows, sized by its distance. */
  const pdot = (x: number, y: number, r: number, rgb: string, al: number, halo = false) => {
    'worklet';
    const p = D / (D - y * stt * sc);
    dot(b, cx + x * sc * p, cy - lift + y * ct * sc * p, r * p * sc, rgb, al, halo);
  };

  {
    const glows: number[] = [];
    const slab: number[] = [];
    // Soft light from under the phone while it lies face down: it breathes, and dims as the time is used.
    const downK = clamp(-ct);
    if (downK > 0.02) glows.push(cx, cy, 235 * sc, (0.15 + 0.04 * breath) * downK * (1 - 0.55 * f), 0);
    // Setting it down: one ring spreads from the phone and fades, like a ripple on still water.
    if (live && runT < 2.6) {
      const q = ease(runT / 2.6);
      for (let i = 0; i < M.rim.length; i += 2)
        dot(b, cx + M.rim[i] * sc * (1 + 0.55 * q), cy + M.rim[i + 1] * sc * (1 + 0.32 * q), 1.3 * u, MINT, 0.42 * (1 - q));
    }
    // Buzz marks beside it at the end.
    if (done && doneT < 1.3 && !still)
      for (const sg of [-1, 1])
        for (let j = 0; j < 3; j++)
          dot(
            b,
            cx + sg * ((M.W / 2) * sc + (14 + 4 * Math.sin(doneT * 20)) * u),
            cy + (-0.5 + j * 0.5) * 26 * u,
            1.5 * u,
            MINT,
            0.6 * (1 - doneT / 1.3),
          );

    // The body: a dark glass slab under the dots, so it reads as a solid thing on the light.
    for (let i = 0; i < M.rim.length; i += 2) {
      const x = M.rim[i];
      const y = face ? M.rim[i + 1] : -M.rim[i + 1];
      slab.push(px(x, y), py(y));
    }

    const buttons = (flip: boolean) => {
      'worklet';
      for (let i = 0; i < M.buttons.length; i += 2) {
        const x = flip ? -M.buttons[i] : M.buttons[i];
        const y = flip ? -M.buttons[i + 1] : M.buttons[i + 1];
        pdot(x, y, 1.2, INK, 0.5);
      }
    };

    if (face) {
      // The front is a lock screen. Starting pulls it all into the cut-out, the far dots last; at the end it pours back out.
      const ix = M.island[0];
      const iy = M.island[1];
      const far = Math.sqrt((M.W / 2) * (M.W / 2) + M.H * M.H);
      const pull = (x: number, y: number) => {
        'worklet';
        const dx = x - ix;
        const dy = y - iy;
        const dd = Math.sqrt(dx * dx + dy * dy) / far;
        if (seal) return ease((sealT - 0.15 - dd * 0.75) / 0.45);
        if (done) return 1 - ease((doneT - 3.05 - dd * 0.9) / 0.55);
        if (ended) return 1 - ease((endT - 1.35 - dd * 0.6) / 0.5);
        return idle ? 0 : 1;
      };
      const lockDot = (x: number, y: number, r: number, rgb: string, al: number, halo: boolean) => {
        'worklet';
        const q = pull(x, y);
        if (q > 0.985) return;
        const qq = q * q;
        const X = x + (ix - x) * qq;
        const Y = y + (iy - y) * qq;
        pdot(X, Y, r * (1 - 0.6 * q), q > 0.4 ? MINT : rgb, al * (1 - 0.7 * q), halo && q < 0.3);
      };
      for (let i = 0; i < clockPts.length; i += 2) lockDot(clockPts[i], clockPts[i + 1], 1.45, PALE, 0.92, false);
      for (let x = -24; x <= 24; x += 3.3) lockDot(x, top + 38, 0.95, INK, 0.45, false);
      // A new notification lands every 3.2 s and pushes the others down: the pull you're about to shut out.
      const P = 3.2;
      const n = still ? 0 : Math.floor(time / P);
      const kk = still ? 1 : ease(((time / P) % 1) * 2.6);
      for (let j = 0; j < 4; j++) {
        const y0 = top + 106 + (j - 1 + kk) * 40;
        const a = j === 0 ? kk : j === 3 ? 1 - kk : 1;
        if (a <= 0.02) continue;
        const buzz = j === 0 && kk < 1 ? Math.sin(time * 70) * 1.4 * (1 - kk) : 0;
        const c = cards[(((n - j + 9) % 5) + 5) % 5];
        for (let i = 0; i < c.length; i += 5)
          lockDot(c[i] + buzz, y0 + c[i + 1], c[i + 2] / 2, CARD_COLOURS[c[i + 3]], c[i + 4] * a, c[i + 2] > 4);
      }
      for (let i = 0; i < M.lock.length; i += 2) lockDot(M.lock[i], M.lock[i + 1], 1.05, INK, 0.5, false);
      // The cut-out glows while it swallows the screen, and again as it lets it go.
      const g = seal
        ? Math.sin(Math.PI * clamp((sealT - 0.15) / 1.15))
        : done
          ? Math.sin(Math.PI * clamp((doneT - 2.9) / 1.4))
          : ended
            ? Math.sin(Math.PI * clamp((endT - 1.2) / 1.1))
            : 0;
      if (g > 0.01) glows.push(px(ix, iy), py(iy), 34 * sc, 0.5 * g, 1);
      for (let i = 0; i < M.cut.length; i += 2) {
        const y = M.cut[i + 1];
        pdot(M.cut[i], y, 1.1 + 0.6 * g, g > 0.2 ? MINT : INK, 0.55 + 0.4 * g, g > 0.3);
      }
      for (let i = 0; i < M.screen.length; i += 2) {
        const y = M.screen[i + 1];
        pdot(M.screen[i], y, 0.8, INK, 0.14);
      }
      for (let i = 0; i < M.rim.length; i += 2) {
        const y = M.rim[i + 1];
        pdot(M.rim[i], y, 1.55, INK, 0.85);
      }
      buttons(false);
    } else {
      // The back, seen from behind with the top up.
      const back = (list: number[], r: number, rgb: string, a: number) => {
        'worklet';
        for (let i = 0; i < list.length; i += 2) {
          const y = -list[i + 1];
          pdot(list[i], y, r, rgb, a);
        }
      };
      back(M.plateFill, 0.9, INK, 0.1);
      back(M.plate, 1.15, INK, 0.5);
      back(M.pill, 1, INK, 0.32);
      back(M.lensOuter, 1.15, INK, 0.62);
      back(M.lensInner, 0.9, INK, 0.3);
      back(M.lensCentres, 1.6, '120,150,190', 0.5);
      back(M.small, 0.9, INK, 0.45);
      buttons(true);
      // The rim is the timer: lit dots are time you've stayed; the next one breathes. Each quarter, a wave runs round once.
      const count = M.rim.length / 2;
      const lit = seal ? 0 : done ? count : Math.floor(f * count + 1e-6);
      const qT = still ? 99 : time - s.waveAt;
      for (let i = 0; i < count; i++) {
        const y = -M.rim[2 * i + 1];
        const q = D / (D - y * stt * sc);
        const X = cx + M.rim[2 * i] * sc * q;
        const Y = cy - lift + y * ct * sc * q;
        const p = q * sc;
        const wave = qT < 2.4 && i < lit ? clamp(1 - Math.abs((qT * count) / 2.4 - i) / 8) : 0;
        if (i < lit) dot(b, X, Y, (1.9 + 1.1 * wave) * p, wave > 0.3 ? PALE : TEAL, 0.95, true);
        else if (i === lit && !seal) dot(b, X, Y, 2 * p, MINT, 0.35 + 0.35 * (0.5 + 0.5 * breath), true);
        else dot(b, X, Y, 1.45 * p, INK, 0.3);
      }
      // Each time it was picked up: a small amber tick under the phone, seen without any telling off.
      for (let i = 0; i < pickups; i++)
        dot(b, cx + (i - (pickups - 1) / 2) * 10 * u, cy - lift + (M.H / 2) * sc + 26 * u, 2 * u, AMBER, 0.85, true);
    }
    return { b, glows, slab };
  }
}
