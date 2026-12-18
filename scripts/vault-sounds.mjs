// Makes the Vault's sounds (assets/sounds/vault): loops for focus and calm, and the short tones.
// Everything is synthesised here, so there is nothing to license: dense water and rain made of
// thousands of tiny bubbles and drops (not filtered hiss), soft and deep noise, a tanpura-style drone
// and rubbed bowls with real inharmonic partials and slow beating. All tuned to D, and kept above
// ~110 Hz where it matters so it carries on a phone speaker. Loops wrap round their own end (events,
// reverb tails and the slow 10 s swell all continue across the seam), so they repeat with no join.
//
//   node scripts/vault-sounds.mjs        (macOS: uses afconvert to write AAC .m4a)

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SR = 44100;
const OUT = new URL('../assets/sounds/vault/', import.meta.url).pathname;
const TAU = Math.PI * 2;

// A seeded random stream, so the files come out the same each time.
let seed = 20261218;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const white = () => rnd() * 2 - 1;

const buf = (sec) => [new Float32Array(Math.round(sec * SR)), new Float32Array(Math.round(sec * SR))];

function pinkGen() {
  let p0 = 0,
    p1 = 0,
    p2 = 0;
  return () => {
    const w = white();
    p0 = 0.99765 * p0 + w * 0.099046;
    p1 = 0.963 * p1 + w * 0.2965164;
    p2 = 0.57 * p2 + w * 1.0526913;
    return (p0 + p1 + p2 + w * 0.1848) * 0.12;
  };
}

/** A biquad, run over a whole channel (RBJ cookbook). It runs the loop twice so its state wraps. */
function biquad(d, type, f, q = 0.707) {
  const w = (TAU * f) / SR,
    c = Math.cos(w),
    s = Math.sin(w),
    al = s / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
  else [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  const a0 = 1 + al,
    a1 = -2 * c,
    a2 = 1 - al;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  const n = d.length;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      const x = d[i];
      const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      if (pass === 1) d[i] = y;
    }
}

/** A soft room (Freeverb-style combs and all-passes). Run twice over the loop, so the tail wraps round. */
function reverb([L, R], wet, size = 0.86, damp = 0.32, loop = true) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const alls = [556, 441, 341, 225];
  const n = L.length;
  const outs = [new Float32Array(n), new Float32Array(n)];
  [L, R].forEach((src, ch) => {
    const spread = ch * 23;
    const cb = combs.map((c) => ({ b: new Float32Array(c + spread), i: 0, f: 0 }));
    const ab = alls.map((a) => ({ b: new Float32Array(a + spread), i: 0 }));
    for (let pass = 0; pass < (loop ? 2 : 1); pass++)
      for (let i = 0; i < n; i++) {
        const x = src[i] * 0.015;
        let y = 0;
        for (const c of cb) {
          const o = c.b[c.i];
          c.f = o * (1 - damp) + c.f * damp;
          c.b[c.i] = x + c.f * size;
          c.i = (c.i + 1) % c.b.length;
          y += o;
        }
        for (const a of ab) {
          const o = a.b[a.i];
          a.b[a.i] = y + o * 0.5;
          a.i = (a.i + 1) % a.b.length;
          y = o - y;
        }
        if (pass === (loop ? 1 : 0)) outs[ch][i] = y;
      }
  });
  for (let ch = 0; ch < 2; ch++) {
    const d = [L, R][ch];
    for (let i = 0; i < n; i++) d[i] += outs[ch][i] * wet;
  }
}

/** Adds `fn(t)` for `len` s starting at sample `at`, wrapping round the end of the loop. */
function addWrap(d, at, len, fn) {
  const n = d.length,
    m = Math.round(len * SR);
  for (let i = 0; i < m; i++) d[(at + i) % n] += fn(i / SR, i);
}

/** The slow swell every loop shares: ±6% at 0.1 Hz, the pace of a calm breath. */
function swell(ch) {
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= 1 + 0.06 * Math.sin((TAU * 0.1 * i) / SR);
}

function normalise(ch, peak) {
  let pk = 0;
  for (const d of ch) for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
  const g = peak / (pk || 1);
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= g;
}

/** Crossfades the start with the end of a channel made of steady noise, so it loops without a seam. */
function blendEnds(d, sec) {
  const L = Math.round(sec * SR),
    n = d.length;
  for (let i = 0; i < L; i++) {
    const k = i / L;
    d[i] = d[i] * Math.sqrt(k) + d[n - L + i] * Math.sqrt(1 - k);
  }
  return d.subarray(0, n - L);
}

// ─── the loops ──────────────────────────────────────────────────────────────────────────────────

/** A Minnaert bubble: a short rising sine, the sound of water. */
function bubble(d, f0, tau, amp, rise) {
  const at = Math.floor(rnd() * d.length),
    atk = SR * 0.0006;
  let ph = 0;
  addWrap(d, at, tau * 6, (t, i) => {
    ph += (TAU * f0 * (1 + (rise * t) / tau)) / SR;
    return amp * Math.sin(ph) * Math.exp(-t / tau) * (i < atk ? i / atk : 1);
  });
}

function water(kind) {
  const sec = kind === 'stream' ? 30 : 20;
  const ch = buf(sec + 1).map((d, c) => {
    const pink = pinkGen();
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      lp += (kind === 'stream' ? 0.25 : 0.12) * (pink() - lp);
      d[i] = lp * (kind === 'stream' ? 0.4 : 0.56);
    }
    return Float32Array.from(blendEnds(d, 1));
  });
  for (const d of ch) {
    if (kind === 'stream') {
      for (let k = 0; k < 230 * sec; k++) {
        const r = rnd(),
          f0 = 320 + 2400 * r * r;
        bubble(d, f0, 0.003 + (0.012 * rnd() * 700) / f0, 0.05 * Math.pow(0.25 + rnd(), 1.6), 0.1 + 0.25 * rnd());
      }
    } else {
      // Rain: thousands of tiny ticks on leaves, and now and then a drop into water.
      for (let k = 0; k < 1300 * sec; k++) {
        const at = Math.floor(rnd() * d.length),
          len = 0.0006 + 0.0025 * rnd(),
          amp = 0.12 * Math.pow(rnd(), 2.2);
        let prev = 0;
        addWrap(d, at, len, (t) => {
          const w = white(),
            hp = w - prev;
          prev = w;
          return amp * hp * Math.exp((-t / len) * 4);
        });
      }
      for (let k = 0; k < 40 * sec; k++) bubble(d, 900 + 1800 * rnd(), 0.004 + 0.004 * rnd(), 0.03 * rnd(), 0.2);
    }
    biquad(d, 'lp', 8000);
    biquad(d, 'hp', 110);
  }
  reverb(ch, 0.25);
  swell(ch);
  normalise(ch, kind === 'stream' ? 0.5 : 0.46);
  return ch;
}

function noiseBed(kind) {
  const sec = 20;
  const ch = buf(sec + 1).map((d) => {
    const pink = pinkGen();
    let lp = 0,
      br = 0;
    for (let i = 0; i < d.length; i++) {
      if (kind === 'soft') {
        lp += 0.42 * (pink() - lp);
        d[i] = lp * 1.4;
      } else {
        br = (br + 0.02 * white()) / 1.02;
        lp += 0.5 * (pink() - lp);
        d[i] = br * 2.2 + lp * 0.5;
      }
    }
    const out = Float32Array.from(blendEnds(d, 1));
    biquad(out, 'hp', kind === 'deep' ? 70 : 110);
    if (kind === 'deep') biquad(out, 'lp', 2200);
    return out;
  });
  swell(ch);
  normalise(ch, 0.42);
  return ch;
}

/** One cycle of the drone's tone: 25 harmonics, falling off gently, made once and read round. */
const TABLE = (() => {
  const n = 4096,
    t = new Float32Array(n);
  for (let h = 1; h < 26; h++) for (let i = 0; i < n; i++) t[i] += Math.sin((TAU * h * i) / n) / Math.pow(h, 0.85);
  let pk = 0;
  for (const v of t) pk = Math.max(pk, Math.abs(v));
  for (let i = 0; i < n; i++) t[i] /= pk;
  return t;
})();

/** Tanpura-style: four strings (A3, D4, D4, D3) plucked in turn, each with a sweeping overtone buzz. */
function drone() {
  const step = 1.25,
    sec = step * 4 * 10;
  const ch = buf(sec);
  const notes = [220, 293.66, 293.66, 146.83];
  for (let k = 0; k < 40; k++) {
    const f = notes[k % 4] * (1 + (rnd() - 0.5) * 0.0035);
    const at = Math.round(k * step * SR);
    const pan = k % 4 === 0 ? -0.35 : k % 4 === 3 ? 0.35 : k % 4 === 1 ? -0.12 : 0.12;
    // A resonant low-pass that opens over 1.6 s and closes again: the jivari buzz.
    let ph = rnd(),
      y1 = 0,
      y2 = 0,
      x1 = 0,
      x2 = 0,
      co = null;
    const m = Math.round(6.6 * SR);
    for (let i = 0; i < m; i++) {
      const t = i / SR;
      if (i % 32 === 0) {
        const fc = t < 1.6 ? f * (2.5 + (8.5 * t) / 1.6) : f * (11 - 8 * Math.min(1, (t - 1.6) / 3.4));
        const w = (TAU * Math.min(fc, 16000)) / SR,
          c = Math.cos(w),
          s = Math.sin(w),
          al = s / 14;
        co = [(1 - c) / 2 / (1 + al), (1 - c) / (1 + al), (1 - c) / 2 / (1 + al), (-2 * c) / (1 + al), (1 - al) / (1 + al)];
      }
      ph += f / SR;
      const x = TABLE[Math.floor((ph % 1) * 4096)];
      const y = co[0] * x + co[1] * x1 + co[2] * x2 - co[3] * y1 - co[4] * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      const env = (t < 0.02 ? t / 0.02 : 1) * Math.exp(-t / 1.05);
      const v = y * env * 0.11;
      const idx = (at + i) % ch[0].length;
      ch[0][idx] += v * (1 - pan);
      ch[1][idx] += v * (1 + pan);
    }
  }
  for (const d of ch) biquad(d, 'hp', 110);
  reverb(ch, 0.55);
  swell(ch);
  normalise(ch, 0.56);
  return ch;
}

/** A struck bowl: four inharmonic partials, each a detuned pair so it beats, a soft mallet and a long tail. */
function strike(ch, at, f0, gain, len, wrap = true) {
  const parts = [
    [1, 1, 1],
    [2.76, 0.5, 0.55],
    [5.4, 0.24, 0.32],
    [8.93, 0.1, 0.18],
  ];
  const n = ch[0].length;
  parts.forEach(([r, a, dk], j) => {
    [-1, 1].forEach((sg, s) => {
      const f = f0 * r + sg * (0.35 + j * 0.45),
        tau = (6 * len * dk) / 9.2,
        ph = rnd() * TAU;
      const m = Math.round(6 * len * dk * SR);
      for (let i = 0; i < m; i++) {
        const t = i / SR;
        const env = (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t / tau);
        const v = gain * a * 0.5 * env * Math.sin(TAU * f * t + ph);
        const idx = wrap ? (at + i) % n : at + i;
        if (idx < n) ch[s][idx] += v * 0.9;
        if (idx < n) ch[1 - s][idx] += v * 0.1;
      }
    });
  });
  // The mallet: a short soft knock.
  for (let s = 0; s < 2; s++) {
    let lp = 0;
    for (let i = 0; i < Math.round(0.012 * SR); i++) {
      lp += 0.2 * (white() - lp);
      const idx = wrap ? (at + i) % n : at + i;
      if (idx < n) ch[s][idx] += lp * gain * 0.25 * Math.exp(-i / (0.004 * SR));
    }
  }
}

/** A rubbed bowl: a held tone with slow beating, and one quiet strike as it goes round. */
function bowls() {
  const sec = 40;
  const ch = buf(sec);
  const snap = (f) => Math.round(f * sec) / sec; // whole cycles in the loop, so it joins up
  [
    [146.83, 0.05],
    [405.3, 0.09],
    [792.9, 0.045],
    [1311, 0.015],
  ].forEach(([f, v], j) => {
    [-0.35 - j * 0.2, 0.35 + j * 0.2].forEach((dt, s) => {
      const fo = snap(f + dt),
        lf = snap(0.05 + j * 0.025),
        ph = rnd() * TAU;
      const d = ch[s];
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        d[i] += v * (1 + 0.4 * Math.sin(TAU * lf * t + ph)) * Math.sin(TAU * fo * t);
      }
    });
  });
  strike(ch, Math.round(9 * SR), 293.66, 0.16, 1.1);
  for (const d of ch) biquad(d, 'hp', 110);
  reverb(ch, 0.5);
  swell(ch);
  normalise(ch, 0.32);
  return ch;
}

// ─── the tones ──────────────────────────────────────────────────────────────────────────────────

/** Turning over: a soft brush of air, sweeping down. */
function sealTone() {
  const ch = buf(3);
  for (let s = 0; s < 2; s++) {
    const d = ch[s],
      at = Math.round(0.6 * SR),
      len = 1.2;
    let y1 = 0,
      y2 = 0,
      x1 = 0,
      x2 = 0;
    for (let i = 0; i < len * SR; i++) {
      const t = i / SR,
        fc = 1400 * Math.pow(600 / 1400, t / len);
      const w = (TAU * fc) / SR,
        c = Math.cos(w),
        sn = Math.sin(w),
        al = sn / 2;
      const x = white();
      const y = ((sn / 2) * x - (sn / 2) * x2 - -2 * c * y1 - (1 - al) * y2) / (1 + al);
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      const env = Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 0.3) / 0.35);
      d[at + i] += y * env * 0.5;
    }
  }
  reverb(ch, 0.4, 0.8, 0.3, false);
  normalise(ch, 0.32);
  return ch;
}

/** Laid down: a low thump that still carries on a phone speaker (body near 180 Hz), then one bowl. */
function downTone() {
  const ch = buf(7);
  const at = Math.round(0.03 * SR);
  for (let s = 0; s < 2; s++) {
    let ph = 0,
      lp = 0;
    for (let i = 0; i < 0.4 * SR; i++) {
      const t = i / SR,
        f = 240 * Math.pow(150 / 240, Math.min(1, t / 0.18));
      ph += (TAU * f) / SR;
      const env = (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t / 0.06);
      lp += 0.12 * (white() - lp);
      ch[s][at + i] += 0.14 * env * Math.sin(ph) + (t < 0.08 ? lp * 0.07 * Math.exp(-t / 0.02) : 0);
    }
  }
  strike(ch, Math.round(0.3 * SR), 293.66, 0.38, 1, false);
  reverb(ch, 0.5, 0.86, 0.32, false);
  normalise(ch, 0.6);
  return ch;
}

/** Asked whether to end: one short, low bowl. */
function leaveTone() {
  const ch = buf(2.5);
  strike(ch, Math.round(0.02 * SR), 293.66, 0.28, 0.12, false);
  reverb(ch, 0.45, 0.8, 0.3, false);
  normalise(ch, 0.45);
  return ch;
}

/** The end: A, A again, then D above, each left to ring. */
function doneTone() {
  const ch = buf(12);
  strike(ch, Math.round(0.02 * SR), 440, 0.42, 1.3, false);
  strike(ch, Math.round(2.6 * SR), 440, 0.3, 1.2, false);
  strike(ch, Math.round(5.2 * SR), 587.33, 0.2, 1.1, false);
  reverb(ch, 0.5, 0.86, 0.32, false);
  normalise(ch, 0.6);
  return ch;
}

// ─── writing ────────────────────────────────────────────────────────────────────────────────────

function wav([L, R]) {
  const n = L.length,
    b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  return b;
}

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'vault-sounds-'));
const files = {
  stream: () => water('stream'),
  rain: () => water('rain'),
  soft: () => noiseBed('soft'),
  deep: () => noiseBed('deep'),
  drone,
  bowls,
  seal: sealTone,
  down: downTone,
  leave: leaveTone,
  done: doneTone,
};
for (const [name, make] of Object.entries(files)) {
  const w = join(tmp, name + '.wav');
  writeFileSync(w, wav(make()));
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '96000', '-q', '127', w, join(OUT, name + '.m4a')]);
  console.log('made', name);
}
rmSync(tmp, { recursive: true, force: true });
