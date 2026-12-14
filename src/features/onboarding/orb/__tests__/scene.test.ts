/// <reference types="jest" />
import { createBody, BUILD0, referenceBody, statBuild, type Pose } from '../body';
import { createHeld } from '../held';
import { createLoopHook } from '../hook';
import { createScene, N, TILE_FIELDS, type Hero } from '../scene';

const finite = (a: ArrayLike<number>) => Array.from(a).every(Number.isFinite);
const stats = { heightCm: 175, weightKg: 80, sex: 'male', muscular: false };

describe('orb intro scene', () => {
  test('every step gives finite dots, apps and light', () => {
    const heroes: Hero[] = [
      { kind: 'hook' },
      { kind: 'phone', days: null },
      { kind: 'phone', days: 61 },
      { kind: 'body', now: 'larger', target: 'stronger' },
      { kind: 'body', now: null, target: 'move' },
      { kind: 'tier', tier: 'committed', free: 30, reps: 20 },
      { kind: 'you', stats },
      { kind: 'goal', mode: 'stop' },
      { kind: 'goal', mode: 'days', days: 4 },
      { kind: 'goal', mode: 'weight', from: 90, to: 82 },
      ...(['pushup', 'pullup', 'squat', 'crunch', 'plank', 'sidePlank'] as const).map((exercise): Hero => ({ kind: 'goal', mode: 'reps', exercise, stats })),
      { kind: 'plan', aim: 'less-screen' },
      { kind: 'access' },
      { kind: 'rotation' },
    ];
    const s = createScene();
    s.setLayout(390, 1);
    for (const h of heroes) {
      s.aim(h, 5);
      for (let i = 0; i < 40; i++) s.tick(1 / 30);
      const b = s.r.body;
      expect([b.O, b.X, b.Y, b.Z, b.coef, b.meta].every(finite)).toBe(true);
      expect(finite(s.r.hook.phone) && finite(s.r.hook.clock) && s.r.hook.u.every(Number.isFinite)).toBe(true);
      expect(s.r.tiles.every(Number.isFinite)).toBe(true);
      expect(Object.values(s.r.x).every(Number.isFinite)).toBe(true);
      expect(Object.values(s.r.light).every(Number.isFinite)).toBe(true);
    }
  });

  test('the apps orbit only on the first screen, with threads into the shape', () => {
    const s = createScene();
    s.setLayout(390, 1);
    s.aim({ kind: 'hook' }, null);
    for (let i = 0; i < 60; i++) s.tick(1 / 30);
    const shown = (k: number) => s.r.tiles[k * TILE_FIELDS + 3];
    expect([0, 1, 2, 3, 4, 5, 6].some((k) => shown(k) > 0.3)).toBe(true);
    expect(s.r.spriteCount).toBeGreaterThan(0);
    s.aim({ kind: 'access' }, null);
    for (let i = 0; i < 90; i++) s.tick(1 / 30);
    expect([0, 1, 2, 3, 4, 5, 6].every((k) => shown(k) < 0.01)).toBe(true);
    expect(s.r.spriteCount).toBe(0);
  });

  test('the first screen loops: phone, the push-up, the clock filling, back to the phone', () => {
    const s = createScene();
    s.setLayout(390, 1);
    s.aim({ kind: 'hook' }, null);
    const seen: number[] = [];
    // The body takes the dots during the push-up, and gives them back for the clock.
    for (let i = 0; i < 30 * 13; i++) {
      s.tick(1 / 30);
      seen.push(s.r.x.wB);
    }
    expect(Math.max(...seen)).toBeGreaterThan(0.95);
    expect(seen[seen.length - 1]).toBeLessThan(0.05);
  });

  test('the loop shape walks through its phases in order and holds still when paused', () => {
    const h = createLoopHook(N);
    const order: string[] = [];
    for (let i = 0; i < 30 * 13; i++) {
      h.frame(1 / 30, 0.6, true);
      if (order[order.length - 1] !== h.st.phase) order.push(h.st.phase);
    }
    expect(order).toEqual(['phone', 'body', 'clock', 'back', 'phone']);
    const before = [...h.gpu.u, h.gpu.yaw];
    h.frame(0, 0.6, true);
    expect([...h.gpu.u, h.gpu.yaw]).toEqual(before);
  });

  test('the GPU placement of the loop shape matches the original, all the way round', () => {
    const h = createLoopHook(N);
    const a = new Float32Array(N * 4);
    const b = new Float32Array(N * 4);
    let checked = 0;
    for (let i = 0; i < 30 * 13; i++) {
      h.frame(1 / 30, 0.6 + i * 0.01, i < 150);
      if (i % 7) continue;
      h.evaluate(a);
      h.reference(b);
      let worst = 0;
      for (let n = 0; n < N * 4; n++) worst = Math.max(worst, Math.abs(a[n] - b[n]));
      expect(worst).toBeLessThan(1e-5);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  });

  const POSES: Pose[] = ['stand', 'walk', 'pushup', 'squat', 'pullup', 'crunch', 'plank', 'sidePlank'];
  const BUILDS = [BUILD0, statBuild({ heightCm: 150, weightKg: 120, sex: 'female', muscular: false }), statBuild({ ...stats, muscular: true })];

  test('the GPU placement of the body matches the original, for every pose and build', () => {
    const b = createBody(N);
    const out = new Float32Array(N * 4);
    for (const pose of POSES)
      for (const build of BUILDS)
        for (const time of [0.3, 1.3, 2.9]) {
          b.set(pose, 'none', false, true);
          b.update(1 / 60, time, build, false);
          b.evaluate(out);
          const ref = referenceBody(N, pose, time, build);
          let worst = 0;
          for (let i = 0; i < N; i++)
            for (let a = 0; a < 3; a++) worst = Math.max(worst, Math.abs(out[i * 4 + a] - ref[i * 4 + a]));
          expect(worst).toBeLessThan(1e-4);
        }
  });

  test('a change of pose blends smoothly from one to the other', () => {
    const b = createBody(N);
    const out = new Float32Array(N * 4);
    b.set('stand', 'none', false, true);
    b.update(1 / 60, 1, BUILD0, false);
    b.set('pullup', 'pullup', false, false);
    // Halfway through the 0.9 s blend, every dot sits close to halfway between the two poses (within
    // a few centimetres: the rounded ends of limbs swinging a long way take the shorter path).
    b.update(0.45, 1, BUILD0, false);
    b.evaluate(out);
    const A = referenceBody(N, 'stand', 1, BUILD0);
    const B = referenceBody(N, 'pullup', 1, BUILD0);
    let worst = 0;
    for (let i = 0; i < N; i++)
      for (let a = 0; a < 3; a++) worst = Math.max(worst, Math.abs(out[i * 4 + a] - (A[i * 4 + a] + B[i * 4 + a]) / 2));
    expect(worst).toBeLessThan(0.04);
    for (let i = 0; i < 40; i++) b.update(1 / 30, 1 + i / 30, BUILD0, false);
    b.evaluate(out);
    expect(Math.max(...Array.from(out).filter((_, n) => n % 4 === 3))).toBeGreaterThan(0.5);
  });

  test('how tough: the clock lights the free time, then one bead per push-up, counted in turn', () => {
    const s = createScene();
    s.setLayout(390, 1);
    s.aim({ kind: 'tier', tier: 'steady', free: 60, reps: 10 }, 5);
    for (let i = 0; i < 120; i++) s.tick(1 / 60);
    const h = s.r.hook;
    expect(h.u[3]).toBe(1);
    expect(h.u[1]).toBeGreaterThan(0.45);
    expect(h.u[1]).toBeLessThanOrEqual(0.5);
    expect(h.beads[0]).toBe(10);
    expect(h.beads[3]).toBe(1);
    for (let i = 0; i < 60; i++) s.tick(1 / 60);
    expect(h.beads[2]).toBeGreaterThan(0);
    // Committed: less free time, more beads.
    s.aim({ kind: 'tier', tier: 'committed', free: 30, reps: 20 }, 5);
    for (let i = 0; i < 180; i++) s.tick(1 / 60);
    expect(h.u[1]).toBeLessThan(0.27);
    expect(h.beads[0]).toBe(20);
    // Back on the first screen the loop runs again, beads gone.
    s.aim({ kind: 'hook' }, 5);
    s.tick(1 / 60);
    expect(h.beads[3]).toBe(0);
  });

  test('the phone-time step holds the phone in a hand whose thumb scrolls the feed', () => {
    const hook = createLoopHook(N);
    const held = createHeld(N, hook.gpu.phone);
    const sh = held.gpu.shape;
    expect(finite(sh)).toBe(true);
    let feed = 0;
    let thumb = 0;
    let hand = 0;
    for (let i = 0; i < N; i++) {
      const l = sh[i * 4 + 3];
      if (l > 35) continue;
      if (l > 25) thumb++;
      else if (l > 5) feed++;
      else hand++;
    }
    expect(feed).toBeGreaterThan(900);
    expect(thumb).toBeGreaterThan(150);
    expect(hand).toBeGreaterThan(400);
    // Mid-flick the thumb has moved up and the feed has moved on.
    const a = new Float32Array(N * 4);
    const b = new Float32Array(N * 4);
    held.frame(0, 0);
    held.evaluate(a);
    held.frame(0.25, 0);
    held.evaluate(b);
    expect(held.gpu.u[1]).toBeGreaterThan(0.5);
    let up = 0;
    for (let i = 0; i < N; i++) if (sh[i * 4 + 3] > 25 && sh[i * 4 + 3] < 35) up += b[i * 4 + 1] - a[i * 4 + 1];
    expect(up / thumb).toBeGreaterThan(0.02);
    expect(finite(b)).toBe(true);
    // Everything stays inside the picture.
    for (let i = 0; i < N; i++) {
      expect(Math.abs(b[i * 4])).toBeLessThan(1.2);
      expect(Math.abs(b[i * 4 + 1])).toBeLessThan(1.2);
    }
  });

  test('every pose stays finite and roughly person-sized, at any build', () => {
    const b = createBody(N);
    const out = new Float32Array(N * 4);
    for (const pose of POSES) {
      for (const build of BUILDS) {
        b.set(pose, 'none', false, true);
        b.update(1 / 30, 1.3, build, false);
        b.evaluate(out);
        expect(finite(out)).toBe(true);
        let max = 0;
        for (let i = 0; i < N; i++) max = Math.max(max, Math.abs(out[i * 4]), Math.abs(out[i * 4 + 1]), Math.abs(out[i * 4 + 2]));
        expect(max).toBeLessThan(2.5);
      }
    }
  });
});
