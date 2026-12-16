import { EXERCISE_IDS, EXERCISES } from '@/engine/exercises';
import type { Batch } from '@/features/living/batch';
import type { CameraView, PhoneOrientation } from '@/engine/types';
import { canTurn, CYCLE, newSceneState, sceneFrame, setupFor, type Frame, type FrameInput, type Setup } from '../scene';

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

/** The dots of a batch as sorted strings (colour, strength, size, place), to compare two pictures. */
function dotsOf(...bs: (Batch | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const b of bs) {
    if (!b) continue;
    for (const rgb in b)
      for (const key in b[rgb]) {
        const xy = b[rgb][key];
        for (let i = 0; i < xy.length; i += 2) out.push(`${rgb}|${key}|${xy[i].toFixed(3)}|${xy[i + 1].toFixed(3)}`);
      }
  }
  return out.sort();
}

function allFinite(f: Frame) {
  for (const rgb in f.batch) for (const key in f.batch[rgb]) for (const v of f.batch[rgb][key]) if (!Number.isFinite(v)) return false;
  for (const l of f.labels) if (!Number.isFinite(l.x) || !Number.isFinite(l.y) || !Number.isFinite(l.a)) return false;
  return true;
}

const GUIDE = { W: 402, H: 874, top: 111, clear: 574 };
const CARD = { W: 354, H: 420 };

/** The inputs the guide and the card give a frame at time t. */
function input(s: Setup, guide: boolean, t: number, step: number, roomCache: boolean, reduce = false): FrameInput {
  return {
    setup: s,
    ...(guide ? GUIDE : CARD),
    guide,
    reduce,
    t,
    step,
    // As the scene asks: with reduced motion the card stays on its step rather than looping.
    loop: !guide && !reduce,
    jumpStep: 0,
    jumpN: 0,
    roomCache,
  };
}

describe('every exercise, every view', () => {
  for (const { name, s } of allSetups()) {
    it(`${name}: a kept room plus each frame is the same picture as drawing it all`, () => {
      for (const guide of [true, false]) {
        const a = newSceneState();
        const b = newSceneState();
        let kept: Batch | null = null;
        // The guide through each step and back (the camera moves, then rests); the card round its loop.
        const steps = guide ? [0, 1, 2, 3, 2, 0] : [0];
        let t = 0;
        for (const step of steps) {
          const until = t + (guide ? 4 : CYCLE + 1);
          for (; t < until; t += 1 / 15) {
            const full = sceneFrame(a, input(s, guide, t, step, false));
            const part = sceneFrame(b, input(s, guide, t, step, kept !== null));
            if (part.room) kept = part.room;
            if (kept === null && part.room === undefined) kept = {};
            expect(part.room === undefined || part.room === null || typeof part.room === 'object').toBe(true);
            const got = dotsOf(part.batch, part.room === undefined ? null : kept);
            const want = dotsOf(full.batch);
            if (got.length !== want.length || got.join() !== want.join())
              throw new Error(`${name} ${guide ? 'guide' : 'card'} step ${step + 1} t ${t.toFixed(2)}: ${got.length} dots kept, ${want.length} drawn`);
            expect(part.labels).toEqual(full.labels);
          }
        }
      }
    });

    it(`${name}: finite, under budget, and still with reduced motion`, () => {
      for (const guide of [true, false]) {
        const st = newSceneState();
        let most = 0;
        for (let t = 0; t < CYCLE * 1.5; t += 1 / 10) {
          const step = guide ? Math.min(3, Math.floor(t / 4)) : 0;
          const f = sceneFrame(st, input(s, guide, t, step, false));
          if (!allFinite(f)) throw new Error(`${name} ${guide ? 'guide' : 'card'} t ${t.toFixed(1)}: not a number`);
          most = Math.max(most, f.dots);
        }
        // What a frame can afford on a phone (the dots are most of its cost), even while the
        // camera moves and the room is drawn every frame.
        expect(most).toBeLessThan(3100);

        // Settled on a step, the room is kept: what is left to draw each frame stays well under.
        const k = newSceneState();
        let room: object | null = null;
        let still = 0;
        for (let t = 0; t < 12; t += 1 / 15) {
          const f = sceneFrame(k, input(s, guide, t, 3, room !== null));
          if (f.room) room = f.room;
          else if (f.room === undefined) room = {};
          if (t > 6 && (guide || f.step === 3) && f.room === null) still = Math.max(still, f.dots);
        }
        expect(still).toBeLessThan(2500);
        // (and it did settle, so the room really was kept)
        if (guide) expect(still).toBeGreaterThan(500);

        // Reduced motion: nothing moves from one moment to the next.
        for (const step of [0, 1, 2, 3]) {
          const r = newSceneState();
          sceneFrame(r, input(s, guide, 0, step, false, true));
          const f1 = sceneFrame(r, input(s, guide, 1.3, step, false, true));
          const f2 = sceneFrame(r, input(s, guide, 5.7, step, false, true));
          expect(dotsOf(f2.batch)).toEqual(dotsOf(f1.batch));
        }
      }
    });
  }
});
