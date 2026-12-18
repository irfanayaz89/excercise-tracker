/// <reference types="jest" />
import type { Batch } from '@/features/living/batch';
import { cardDots, clockDots, phoneModel, type PhoneKind } from '../phoneModel';
import { buildScene, PHASE, type SceneIn } from '../scene';

const KINDS: PhoneKind[] = ['iphone', 'pixel', 'galaxy'];

function setup(kind: PhoneKind) {
  const M = phoneModel(kind);
  return { M, clock: clockDots('9:41', -M.H / 2 + 62, 3.5), cards: [0, 1, 2, 3, 4].map((a) => cardDots(M.W, a)) };
}

const at = (phase: number, since: number, time: number, over: Partial<SceneIn> = {}): SceneIn => ({
  width: 402,
  height: 874,
  time,
  phase,
  since,
  downAt: -99,
  pickAt: -99,
  waveAt: -99,
  used: 0.4,
  pickups: 2,
  up: 0,
  tilt: 0,
  still: false,
  ...over,
});

const count = (b: Batch) => {
  let dots = 0;
  let calls = 0;
  for (const rgb in b)
    for (const k in b[rgb]) {
      calls++;
      dots += b[rgb][k].length / 2;
    }
  return { dots, calls };
};

/** Every moment the scene moves through: idle, turning over, lying down, picked up, asked to end, the end. */
const MOMENTS: [string, SceneIn][] = [];
for (let s = 0; s <= 4; s += 0.1) MOMENTS.push([`seal ${s.toFixed(1)}`, at(PHASE.seal, 10, 10 + s)]);
for (let s = 0; s <= 6; s += 0.1) MOMENTS.push([`done ${s.toFixed(1)}`, at(PHASE.done, 10, 10 + s)]);
for (let s = 0; s <= 3; s += 0.1) MOMENTS.push([`ended ${s.toFixed(1)}`, at(PHASE.ended, 10, 10 + s)]);
for (let s = 0; s <= 3; s += 0.2) MOMENTS.push([`down ${s.toFixed(1)}`, at(PHASE.run, 0, 50 + s, { downAt: 50, waveAt: 50 })]);
MOMENTS.push(
  ['picked up', at(PHASE.run, 0, 60, { up: 1, pickAt: 59.5 })],
  ['confirm', at(PHASE.confirm, 0, 60, { tilt: 1 })],
  ['idle', at(PHASE.idle, 0, 7.7)],
);

describe('the Vault phone', () => {
  it.each(KINDS)('%s: every frame stays small enough to redraw at full rate', (kind) => {
    const { M, clock, cards } = setup(kind);
    for (const [name, s] of MOMENTS) {
      const out = buildScene(M, clock, cards, s);
      const { dots, calls } = count(out.b);
      // Bounded work per frame: a few thousand points in a few dozen draw calls.
      expect({ name, ok: dots < 3000 && calls < 160 }).toEqual({ name, ok: true });
      expect(out.slab.length).toBe(M.rim.length);
      for (const v of [...out.glows, ...out.slab]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('face up shows the lock screen; face down shows the back with the rim as the timer', () => {
    const { M, clock, cards } = setup('iphone');
    const idle = count(buildScene(M, clock, cards, at(PHASE.idle, 0, 1)).b).dots;
    const down = buildScene(M, clock, cards, at(PHASE.run, 0, 60, { used: 0.5 }));
    // The lock screen is the busiest picture: clock, cards and the phone.
    expect(idle).toBeGreaterThan(400);
    // Half the time used lights about half the rim, in teal.
    const teal = Object.values(down.b['79,216,194'] ?? {}).reduce((n, l) => n + l.length / 2, 0);
    expect(teal / 2).toBeGreaterThan(M.rim.length / 2 / 2 - 4);
    expect(teal / 2).toBeLessThan(M.rim.length / 2 / 2 + 4);
  });

  it('with reduced motion it shows each change at its end and nothing drifts', () => {
    const { M, clock, cards } = setup('pixel');
    const a = buildScene(M, clock, cards, at(PHASE.seal, 10, 10.2, { still: true }));
    const b = buildScene(M, clock, cards, at(PHASE.seal, 10, 13, { still: true }));
    expect(a).toEqual(b);
  });

  it('builds a frame quickly', () => {
    const { M, clock, cards } = setup('iphone');
    const heavy = [at(PHASE.seal, 10, 10.6), at(PHASE.done, 10, 13.4), at(PHASE.run, 0, 60, { downAt: 59 })];
    for (let i = 0; i < 50; i++) heavy.forEach((s) => buildScene(M, clock, cards, s));
    const n = 300;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) heavy.forEach((s) => buildScene(M, clock, cards, { ...s, time: s.time + i / 120 }));
    const ms = (performance.now() - t0) / (n * heavy.length);
    // Node with a JIT; the phone's UI thread runs it slower, so this only guards against big regressions.
    expect(ms).toBeLessThan(2);
  });
});
