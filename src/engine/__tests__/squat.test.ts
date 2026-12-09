/// <reference types="jest" />
/**
 * Squats through the whole session, from synthetic side-on squats (testing/flipSynth): standing
 * still starts the count, deep enough reps count when standing back up, half squats are turned
 * away, and folding forward or bouncing is flagged. Thresholds are starting values for real use
 * to tune.
 */
import { difficultyOverrides, type Difficulty } from '../difficulty';
import { squatFrames, type SquatOptions } from '../testing/flipSynth';
import type { PoseSample } from '../types';
import { harness } from './helpers';

function run(o: SquatOptions = {}, level: Difficulty = 'medium') {
  const h = harness({ exercise: 'squat', config: difficultyOverrides(level, { exercise: 'squat' }) });
  h.play(squatFrames({ startT: 1000, ...o }));
  return h;
}

const reps = (h: ReturnType<typeof harness>) => h.events.flatMap((e) => (e.type === 'rep' ? [e.rep] : []));
const misses = (h: ReturnType<typeof harness>) => h.events.flatMap((e) => (e.type === 'miss' ? [e.miss.reason] : []));

describe('squats', () => {
  it('standing still starts the count; deep squats count when standing back up', () => {
    for (const facing of [1, -1] as const) {
      const h = run({ reps: 5, facing });
      expect(h.session.snapshot().phase).toBe('counting');
      const r = reps(h);
      expect(r).toHaveLength(5);
      expect(r.every((x) => x.clean)).toBe(true);
      expect(r[0].minKneeDeg).toBeLessThan(95);
      expect(misses(h)).toEqual([]);
    }
  });

  it('a half squat is turned away on Medium and counted on Easy', () => {
    const half = { reps: 3, thigh: 40, shin: 20 };
    expect(reps(run(half, 'medium'))).toHaveLength(0);
    expect(misses(run(half, 'medium'))).toEqual(['not-deep-enough', 'not-deep-enough', 'not-deep-enough']);
    expect(reps(run({ reps: 3, thigh: 48, shin: 25 }, 'easy'))).toHaveLength(3);
  });

  it('a knee bend too small to be an attempt is ignored', () => {
    const h = run({ reps: 3, thigh: 12, shin: 6 });
    expect(reps(h)).toHaveLength(0);
    expect(misses(h)).toEqual([]);
  });

  it('folding far forward is flagged, bouncing too; Easy flags nothing', () => {
    const fold = reps(run({ reps: 2, lean: 75 }));
    expect(fold).toHaveLength(2);
    expect(fold[0].faults).toContain('leaning-forward');
    const fast = reps(run({ reps: 2, downMs: 450, upMs: 400, bottomMs: 0 }));
    expect(fast).toHaveLength(2);
    expect(fast[0].faults).toContain('rushed');
    expect(reps(run({ reps: 2, lean: 75 }, 'easy')).every((x) => x.clean)).toBe(true);
  });

  it('staying down too long resets, and the next squat still counts', () => {
    const h = harness({ exercise: 'squat', config: difficultyOverrides('medium', { exercise: 'squat' }) });
    h.play(squatFrames({ startT: 1000, reps: 1, bottomMs: 12_000 }));
    expect(misses(h)).toContain('too-slow');
    h.play(squatFrames({ startT: 30_000, standMs: 1000, reps: 2 }));
    expect(reps(h)).toHaveLength(2);
  });

  it('an upside-down picture never starts the set, and says why; the right way up, it starts', () => {
    const h = harness({ exercise: 'squat', config: difficultyOverrides('medium', { exercise: 'squat' }) });
    const flip = (x: PoseSample): PoseSample => ({ ...x, landmarks: x.landmarks.map((l) => ({ ...l, x: 1 - l.x, y: 1 - l.y })) });
    h.play(squatFrames({ startT: 1000, standMs: 4000, reps: 0 }).map(flip));
    expect(h.session.snapshot().phase).toBe('body-check');
    expect(h.session.snapshot().framing.issue).toBe('upside-down');
    h.play(squatFrames({ startT: h.t + 33, standMs: 4000, reps: 1 }));
    expect(h.session.snapshot().phase).toBe('counting');
    expect(reps(h)).toHaveLength(1);
  });
});
