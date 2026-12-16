import { EXERCISE_IDS, EXERCISES } from '@/engine/exercises';
import type { CameraView, Exercise, PhoneOrientation } from '@/engine/types';
import { PLACEMENT } from '@/session/copy';
import {
  captionsFor,
  canTurn,
  CYCLE,
  DUR,
  newSceneState,
  orientationFor,
  sceneFrame,
  setupFor,
  SMALL_COUNT,
  stepOfLoop,
  type Frame,
  type Setup,
} from '../scene';

/** Every set-up the app can ask for: each exercise, each orientation it can stand in, each view. */
function allSetups(): { name: string; s: Setup }[] {
  const out: { name: string; s: Setup }[] = [];
  for (const e of EXERCISE_IDS) {
    const orients: PhoneOrientation[] = canTurn(e) ? ['landscape', 'portrait'] : ['portrait'];
    const views: CameraView[] = EXERCISES[e].frontView ? ['side', 'front'] : ['side'];
    for (const o of orients) for (const v of views) out.push({ name: `${e} ${o} ${v}`, s: setupFor(e, o, v) });
  }
  return out;
}

/**
 * The guide's clear band on a phone this size, a little tighter than measured: under the top bar
 * (safe area and 44 pt buttons) and above the words, which take two lines for the title on narrow phones.
 */
function band(W: number, H: number) {
  return { top: (H < 700 ? 20 : 59) + 52, clear: H - (W < 380 ? 330 : 300) };
}

/** Runs a picture for `secs` at 20 fps on one step and returns the last frame. */
function settle(s: Setup, W: number, H: number, guide: boolean, step: number, secs = 4, reduce = false): Frame {
  const st = newSceneState();
  let f: Frame | null = null;
  const b = guide ? band(W, H) : {};
  for (let t = 0; t <= secs; t += 1 / 20) {
    f = sceneFrame(st, { setup: s, W, H, guide, reduce, t, step, loop: false, jumpStep: 0, jumpN: 0, ...b });
  }
  return f!;
}

function eachDot(f: Frame, fn: (x: number, y: number, a: number, d: number) => void) {
  for (const rgb in f.batch)
    for (const key in f.batch[rgb]) {
      const xy = f.batch[rgb][key];
      const k = Number(key);
      for (let i = 0; i < xy.length; i += 2) fn(xy[i], xy[i + 1], Math.floor(k / 1024) / 32, (k % 1024) / 8);
    }
}

// The card on phones from an iPhone SE up to a large Android, the guide full screen.
const CARDS = [
  [272, 240],
  [330, 300],
  [354, 340],
  [512, 360],
];
const SCREENS = [
  [320, 568],
  [375, 667],
  [402, 874],
  [440, 956],
  [412, 915],
];

describe('set-up scene', () => {
  it('stands the phone the way a set really runs', () => {
    expect(orientationFor('pullup', 'landscape')).toBe('portrait');
    expect(orientationFor('squat', 'landscape')).toBe('portrait');
    expect(orientationFor('backflip', 'landscape')).toBe('portrait');
    expect(orientationFor('pushup', 'landscape')).toBe('landscape');
    expect(canTurn('pullup')).toBe(false);
    expect(canTurn('plank')).toBe(true);
  });

  it('uses the same distances as the rest of the app', () => {
    expect(setupFor('pushup', 'landscape', 'side').dist).toBe(PLACEMENT.landscape.distance);
    expect(setupFor('crunch', 'portrait', 'side').dist).toBe(PLACEMENT.portrait.distance);
    expect(setupFor('pushup', 'portrait', 'front').dist).toBe('1.2–2 m');
    expect(setupFor('squat', 'portrait', 'side').dist).toBe('2–3 m');
    expect(setupFor('pullup', 'portrait', 'side').dist).toBe('2–2.5 m');
    expect(setupFor('backflip', 'portrait', 'side').dist).toBe('3–5 m');
    // A front view that isn't offered (crunches) stays side-on.
    expect(setupFor('crunch', 'portrait', 'front').mode).toBe('side');
  });

  it('has four steps of words for every set-up', () => {
    for (const { name, s } of allSetups()) {
      for (const opts of [{}, { easy: true, backCamera: true, aloud: true }]) {
        const c = captionsFor(s, opts);
        expect(c).toHaveLength(4);
        for (const [title, sub] of c) {
          expect(title.length).toBeGreaterThan(3);
          expect(sub.length).toBeGreaterThan(3);
          // Short enough to read at a glance on a small phone.
          expect(title.length).toBeLessThanOrEqual(34);
          expect(sub.length).toBeLessThanOrEqual(90);
        }
      }
      expect(captionsFor(s)[1][0]).toContain(s.dist);
      void name;
    }
    expect(captionsFor(setupFor('pushup', 'landscape', 'side'))[0][1]).toMatch(/^Landscape/);
    expect(captionsFor(setupFor('pushup', 'landscape', 'side'), { backCamera: true })[0][1]).toContain('back camera');
    expect(captionsFor(setupFor('squat', 'portrait', 'side'), { easy: true })[2][1]).toContain('Hips, knees and feet');
  });

  it('loops through the steps on the card', () => {
    expect(stepOfLoop(0)).toEqual([0, 0]);
    expect(stepOfLoop(DUR[0] + 0.1)[0]).toBe(1);
    expect(stepOfLoop(DUR[0] + DUR[1] + DUR[2] + 1)[0]).toBe(3);
    expect(stepOfLoop(CYCLE + 0.5)[0]).toBe(0);
    expect(stepOfLoop(-0.5)[0]).toBe(3);
  });

  it('keeps the person whole inside the picture once a step has settled', () => {
    for (const { name, s } of allSetups()) {
      for (const [W, H] of CARDS)
        for (const step of [2, 3]) {
          const f = settle(s, W, H, false, step);
          if (f.lost > 0) throw new Error(`${name} card ${W}x${H} step ${step + 1}: ${f.lost} body dots outside`);
        }
      for (const [W, H] of SCREENS)
        for (const step of [2, 3]) {
          const f = settle(s, W, H, true, step);
          if (f.lost > 0) throw new Error(`${name} guide ${W}x${H} step ${step + 1}: ${f.lost} body dots outside`);
        }
    }
  });

  it('draws real numbers only, inside the picture, in every step', () => {
    for (const { name, s } of allSetups())
      for (const [W, H] of [CARDS[0], CARDS[3], SCREENS[0], SCREENS[2]])
        for (let step = 0; step < 4; step++) {
          const f = settle(s, W, H, H > 500, step, 1.5);
          let n = 0;
          eachDot(f, (x, y, a, d) => {
            n++;
            const ok = Number.isFinite(x) && Number.isFinite(y) && x >= -6 && x <= W + 6 && y >= -6 && y <= H + 6 && a > 0 && d > 0;
            if (!ok) throw new Error(`${name} ${W}x${H} step ${step + 1}: bad dot ${x},${y} a${a} d${d}`);
          });
          expect(n).toBe(f.dots);
          // The room is always there; the person from step 3 adds hundreds of dots.
          expect(n).toBeGreaterThan(step >= 2 ? 900 : 250);
          // And never more than a phone can redraw comfortably each frame.
          expect(n).toBeLessThan(6000);
          for (const l of f.labels) {
            expect(Number.isFinite(l.x) && Number.isFinite(l.y)).toBe(true);
            expect(l.text.length).toBeGreaterThan(0);
          }
        }
  });

  it('shows the distance on step 2, the frame on step 3, and the count on step 4', () => {
    const s = setupFor('pushup', 'landscape', 'side');
    expect(settle(s, 354, 340, false, 1).labels.map((l) => l.text)).toContain('1.5–2 m');
    expect(settle(s, 354, 340, false, 2).labels.map((l) => l.text)).toContain('All of you in view');
    const go = settle(s, 354, 340, false, 3, 5);
    const count = go.labels.find((l) => l.size >= 2);
    expect(count).toBeDefined();
    expect(Number(count!.text)).toBeGreaterThanOrEqual(1);
    // Inside the picture, under the top edge.
    expect(count!.y).toBeGreaterThanOrEqual(56);
    expect(count!.y).toBeLessThan(340);
    expect(go.labels.some((l) => l.text === 'push-ups')).toBe(true);
  });

  it('never puts the count over the person', () => {
    for (const { name, s } of allSetups())
      for (const [W, H] of [CARDS[0], CARDS[2], SCREENS[0], SCREENS[2]]) {
        const guide = H > 500;
        const st = newSceneState();
        for (let t = 0; t <= 5; t += 1 / 15) {
          const b = guide ? band(W, H) : { top: 0, clear: H };
          const f = sceneFrame(st, { setup: s, W, H, guide, reduce: false, t, step: 3, loop: false, jumpStep: 0, jumpN: 0, ...(guide ? b : {}) });
          if (t < 1) continue;
          const c = f.labels.find((l) => l.size >= 2);
          if (!c) throw new Error(`${name} ${W}x${H}: no count`);
          const size = c.size === 3 ? SMALL_COUNT : guide ? 60 : 48;
          const shown = f.labels.some((l) => l.text === s.unit) ? s.unit : '';
          const w = Math.max(c.text.length * size * 0.56, shown.length * 7.2);
          const [x0, y0, x1, y1] = st.box;
          const over = c.x + w / 2 > x0 + 2 && c.x - w / 2 < x1 - 2 && c.y + 22 > y0 + 2 && c.y - size * 0.72 < y1 - 2;
          if (over) throw new Error(`${name} ${W}x${H} t${t.toFixed(1)}: count at ${c.x | 0},${c.y | 0} over the person ${x0 | 0},${y0 | 0}–${x1 | 0},${y1 | 0}`);
          if (c.y - size * 0.72 < b.top || c.y + 22 > b.clear) throw new Error(`${name} ${W}x${H}: count outside the clear band at ${c.y | 0}`);
        }
      }
  });

  it('counts a hold as a clock, never as 60 seconds or more', () => {
    for (const e of ['plank', 'sidePlank'] as Exercise[]) {
      const s = setupFor(e, 'portrait', 'side');
      const st = newSceneState();
      for (let t = 0; t < 60; t += 0.25) {
        const f = sceneFrame(st, { setup: s, W: 402, H: 874, guide: true, reduce: false, t, step: 3, loop: false, jumpStep: 0, jumpN: 0 });
        const c = f.labels.find((l) => l.size >= 2);
        if (c) expect(c.text).toMatch(/^0:[0-5]\d$/);
      }
    }
  });

  it('jumps to a tapped step and carries on looping from there', () => {
    const s = setupFor('squat', 'portrait', 'side');
    const st = newSceneState();
    const run = (t: number, jumpStep: number, jumpN: number) =>
      sceneFrame(st, { setup: s, W: 354, H: 340, guide: false, reduce: false, t, step: 0, loop: true, jumpStep, jumpN });
    expect(run(0, 0, 0).step).toBe(0);
    expect(run(1, 0, 0).step).toBe(0);
    expect(run(1.1, 2, 1).step).toBe(2);
    expect(run(1.1 + DUR[2] + 0.1, 2, 1).step).toBe(3);
    // A change of set-up starts again from step 1.
    const other = setupFor('pushup', 'landscape', 'side');
    expect(sceneFrame(st, { setup: other, W: 354, H: 340, guide: false, reduce: false, t: 9, step: 0, loop: true, jumpStep: 2, jumpN: 1 }).step).toBe(0);
  });

  it('draws each step complete and still with reduced motion', () => {
    for (const { s } of allSetups())
      for (let step = 0; step < 4; step++) {
        const st = newSceneState();
        const f = sceneFrame(st, { setup: s, W: 354, H: 340, guide: false, reduce: true, t: 0, step, loop: false, jumpStep: 0, jumpN: 0 });
        expect(f.step).toBe(step);
        if (step >= 2) expect(f.lost).toBe(0);
        // The same picture the next frame: nothing moves.
        const g = sceneFrame(st, { setup: s, W: 354, H: 340, guide: false, reduce: true, t: 0.5, step, loop: false, jumpStep: 0, jumpN: 0 });
        expect(g.dots).toBe(f.dots);
      }
  });

  it('survives a picture with no size yet', () => {
    const s = setupFor('pushup', 'portrait', 'front');
    const f = sceneFrame(newSceneState(), { setup: s, W: 0, H: 0, guide: false, reduce: false, t: 0, step: 0, loop: true, jumpStep: 0, jumpN: 0 });
    expect(f.dots).toBeGreaterThanOrEqual(0);
  });
});
