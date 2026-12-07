/// <reference types="jest" />
/**
 * Backflips through the whole session, from synthetic side-on flips (testing/flipSynth): what
 * counts, what is turned away and why, and the edge cases of real use and of testing from a video
 * on a TV. Thresholds are starting values (reports/Backflip exercise build plan.md); these tests pin
 * the behaviour, real recordings will tune the numbers.
 */
import { wrap180 } from '../backflip';
import { difficultyOverrides, type Difficulty } from '../difficulty';
import type { MissReason } from '../repCounter';
import { FLIP_FRAME, flipFrames, shifted, standFrames, withDuplicates, type FlipOptions } from '../testing/flipSynth';
import type { PoseSample } from '../types';
import { harness } from './helpers';

const STAND = 3500;

function run(o: FlipOptions = {}, level: Difficulty = 'medium', extra: Record<string, unknown> = {}) {
  const base = difficultyOverrides(level, { exercise: 'backflip' });
  const config = { ...base, ...extra, backflip: { ...base.backflip, ...(extra.backflip as object) } };
  const h = harness({ exercise: 'backflip', config });
  h.play(flipFrames({ startT: 1000, standMs: STAND, ...o }));
  return h;
}

const reps = (h: ReturnType<typeof harness>) => h.events.flatMap((e) => (e.type === 'rep' ? [e.rep] : []));
const missReasons = (h: ReturnType<typeof harness>) => h.events.flatMap((e) => (e.type === 'miss' ? [e.miss.reason] : []));

describe('wrap180', () => {
  it('folds any angle difference into (-180, 180]', () => {
    expect(wrap180(0)).toBe(0);
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-190)).toBe(170);
    expect(wrap180(540)).toBe(180);
    expect(wrap180(-180)).toBe(180);
  });
});

describe('landed backflips count', () => {
  it('a clean tuck, facing right or left (a mirrored video gives the same answer)', () => {
    for (const facing of [1, -1] as const) {
      const h = run({ facing });
      expect(h.session.snapshot().phase).toBe('counting');
      const r = reps(h);
      expect(r).toHaveLength(1);
      expect(r[0].clean).toBe(true);
      expect(r[0].rotationDeg).toBeGreaterThanOrEqual(340);
      expect(r[0].flightMs).toBeGreaterThan(400);
      expect(r[0].jumpHeight).toBeGreaterThan(0.15);
      expect(missReasons(h)).toEqual([]);
    }
  });

  it('a layout (straight body) and a 60 fps camera', () => {
    expect(reps(run({ tuck: 0 }))).toHaveLength(1);
    expect(reps(run({ fps: 60 }))).toHaveLength(1);
  });

  it('the body lost while upside down: the turn is filled in across the gap', () => {
    const r = reps(run({ dropInverted: true }));
    expect(r).toHaveLength(1);
    expect(r[0].rotationDeg).toBeGreaterThanOrEqual(330);
  });

  it('a deep landing is counted but flagged; so is stepping out', () => {
    const deep = reps(run({ landing: 'deep' }));
    expect(deep).toHaveLength(1);
    expect(deep[0].faults).toContain('deep-landing');
    expect(deep[0].clean).toBe(false);
    const step = reps(run({ landing: 'step' }));
    expect(step).toHaveLength(1);
    expect(step[0].faults).toContain('step-out');
  });

  it('several flips in one set, each counted once', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }) });
    let t = 1000;
    for (let i = 0; i < 3; i++) {
      const f = flipFrames({ startT: t, standMs: i === 0 ? STAND : 1200 });
      h.play(f);
      t = f[f.length - 1].t + 33;
    }
    expect(reps(h).map((r) => r.index)).toEqual([1, 2, 3]);
    expect(h.session.snapshot().reps).toBe(3);
  });

  it('ends the set at the target', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }), targetReps: 1 });
    h.play(flipFrames({ startT: 1000, standMs: STAND }));
    expect(h.session.snapshot().phase).toBe('ended');
  });
});

describe('attempts that are not landed backflips', () => {
  const cases: [string, FlipOptions, MissReason][] = [
    ['a front flip', { turn: 360 }, 'front-flip'],
    ['a little short, landing bent over', { turn: -280 }, 'under-rotated'],
    ['far short, down on the back', { turn: -200 }, 'fell'],
    ['landing on the knees', { landing: 'knees' }, 'knees-down'],
    ['hands down on landing', { landing: 'hands' }, 'hands-down'],
    ['sitting down after landing', { landing: 'sit' }, 'fell'],
    ['hands on the floor mid-flip (a back handspring)', { handsMidFlip: true }, 'handspring'],
    ['turned sideways (a side flip or twist)', { sideways: true }, 'side-flip'],
    ['far too long in the air (a trampoline: a hard take-off, high up)', { flightMs: 1500, rise: 1 }, 'too-high'],
  ];
  it.each(cases)('%s → miss', (_, o, reason) => {
    const h = run(o);
    expect(reps(h)).toHaveLength(0);
    expect(missReasons(h)).toEqual([reason]);
  });

  it('a tuck jump (no turn) is nothing at all', () => {
    const h = run({ turn: 0 });
    expect(reps(h)).toHaveLength(0);
    expect(missReasons(h)).toEqual([]);
  });

  it('standing still never counts, and never pauses the set as "left position"', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }) });
    h.play(standFrames(1000, 12_000));
    const s = h.session.snapshot();
    expect(s.phase).toBe('counting');
    expect(s.reps).toBe(0);
  });

  it('an upside-down picture never starts the set, and says why; the right way up, it starts', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }) });
    const flip = (s: PoseSample): PoseSample => ({ ...s, landmarks: s.landmarks.map((l) => ({ ...l, x: 1 - l.x, y: 1 - l.y })) });
    h.play(standFrames(1000, 4000).map(flip));
    expect(h.session.snapshot().phase).toBe('body-check');
    expect(h.session.snapshot().framing.issue).toBe('upside-down');
    h.play(standFrames(h.t + 33, 4000));
    expect(h.session.snapshot().phase).toBe('counting');
  });

  it('a flip video that stays upside down for a while (slow motion) is never called an upside-down picture', () => {
    // A clip looping on a TV before the set has started: the body check is still waiting for a
    // still stand when the flip comes round (a long start hold keeps it waiting here).
    const base = difficultyOverrides('medium', { exercise: 'backflip' });
    const h = harness({ exercise: 'backflip', config: { ...base, plank: { ...base.plank, holdMs: 60_000 } } });
    // Watch every frame's framing (spoken cues are rate-limited, so they'd hide it).
    const issues = new Set<string | null>();
    for (const f of flipFrames({ startT: 1000, standMs: 200, slow: 12 })) {
      h.play([f]);
      issues.add(h.session.snapshot().framing.issue);
    }
    expect(h.session.snapshot().phase).toBe('body-check');
    expect(issues.has('upside-down')).toBe(false);
  });

  it('nothing is said about framing while the body is in the air', () => {
    const h = run();
    const framing = h.cues('framing').map((e) => (e.type === 'cue' && 'issue' in e.cue ? e.cue.issue : null));
    expect(framing).toEqual([]);
  });
});

describe('real clips (found replaying recorded flips)', () => {
  it('back in view elsewhere after a gap, then straight into a flip with no still stand: counted', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }) });
    h.play(standFrames(1000, STAND));
    // Nearer the phone now (lower in the picture), and only a moment upright before the crouch.
    const back = 1000 + STAND + 800;
    const nearer = (s: PoseSample): PoseSample => ({ ...s, landmarks: s.landmarks.map((l) => ({ ...l, y: l.y + 0.1 })) });
    h.play(shifted(flipFrames({ startT: back, standMs: 150 }), -150).map(nearer));
    expect(reps(h)).toHaveLength(1);
    expect(missReasons(h)).toEqual([]);
  });

  it('bent over, out of view, then standing again is not a turn (a video looping back to its start)', () => {
    const base = difficultyOverrides('medium', { exercise: 'backflip' });
    const h = harness({
      exercise: 'backflip',
      config: { ...base, backflip: { ...base.backflip, screenTest: true }, reality: { enabled: false } },
    });
    h.play(standFrames(1000, STAND));
    // Fold the upper body forward about the hips, 85° over 300 ms, and hold.
    const bend = (s: PoseSample, deg: number): PoseSample => {
      const hip = { x: (s.landmarks[23].x + s.landmarks[24].x) / 2, y: (s.landmarks[23].y + s.landmarks[24].y) / 2 };
      const a = (deg * Math.PI) / 180;
      return {
        ...s,
        landmarks: s.landmarks.map((l, i) => {
          if (i > 22) return l;
          const dx = (l.x - hip.x) * FLIP_FRAME.W;
          const dy = (l.y - hip.y) * FLIP_FRAME.H;
          return {
            ...l,
            x: hip.x + (dx * Math.cos(a) - dy * Math.sin(a)) / FLIP_FRAME.W,
            y: hip.y + (dx * Math.sin(a) + dy * Math.cos(a)) / FLIP_FRAME.H,
          };
        }),
      };
    };
    const t0 = 1000 + STAND;
    h.play(standFrames(t0, 1200).map((s) => bend(s, -85 * Math.min(1, (s.t - t0) / 300))));
    // Back upright, feet out of view at first (coming back into the picture).
    const back = t0 + 1200 + 700;
    const feetHidden = (s: PoseSample): PoseSample => ({
      ...s,
      landmarks: s.landmarks.map((l, i) => (i >= 25 ? { ...l, visibility: 0.05 } : l)),
    });
    h.play(standFrames(back, 4000).map((s) => (s.t < back + 400 ? feetHidden(s) : s)));
    expect(reps(h)).toHaveLength(0);
    expect(missReasons(h)).toEqual([]);
  });
});

describe('levels', () => {
  it('Easy counts a landing still bent over a little; Hard wants it upright', () => {
    // 45° short: lands on the feet, bent forward that far.
    expect(reps(run({ turn: -315 }, 'easy'))).toHaveLength(1);
    expect(missReasons(run({ turn: -315 }, 'hard'))).toEqual(['under-rotated']);
  });

  it('every level counts a clean flip', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) expect(reps(run({}, level))).toHaveLength(1);
  });
});

describe('testing from a video on a TV (screen test)', () => {
  const screen = { backflip: { screenTest: true }, reality: { enabled: false } };

  it('slow motion counts in screen test, and never counts otherwise (nobody moves that slowly)', () => {
    expect(reps(run({ slow: 4 }, 'medium', screen))).toHaveLength(1);
    expect(reps(run({ slow: 4 }))).toHaveLength(0);
  });

  it('walking away from the phone (drifting up the picture) is never a take-off', () => {
    const h = harness({ exercise: 'backflip', config: difficultyOverrides('medium', { exercise: 'backflip' }) });
    const stand = standFrames(1000, STAND);
    // Then the body shrinks towards a farther floor line over 2 s, as someone walking off does.
    const walk = standFrames(1000 + STAND, 2000).map((s, i, all) => {
      const k = i / all.length;
      return {
        ...s,
        landmarks: s.landmarks.map((l) => ({ ...l, x: 0.5 + (l.x - 0.5) * (1 - 0.4 * k), y: 0.3 + (l.y - 0.3) * (1 - 0.4 * k) })),
      };
    });
    h.play([...stand, ...walk, ...standFrames(1000 + STAND + 2000, 4000)]);
    expect(reps(h)).toHaveLength(0);
    expect(missReasons(h)).toEqual([]);
  });

  it('a 24 fps source filmed at 30 fps (repeated frames) still counts', () => {
    const h = harness({ exercise: 'backflip', config: { ...difficultyOverrides('medium', { exercise: 'backflip' }), ...screen } });
    h.play(withDuplicates(flipFrames({ startT: 1000, standMs: STAND })));
    expect(reps(h)).toHaveLength(1);
  });

  it('a cut mid-air to the landing of another clip resets the attempt instead of joining the two', () => {
    const h = harness({ exercise: 'backflip', config: { ...difficultyOverrides('medium', { exercise: 'backflip' }), ...screen } });
    const airborne = 1000 + STAND + 350 + 120;
    const a = flipFrames({ startT: 1000, standMs: STAND });
    const cut = airborne + 250;
    const join = (dx: number) => {
      // The second clip runs 100 ms ahead and, after a cut, sits elsewhere in the picture.
      const b = shifted(flipFrames({ startT: 900, standMs: STAND }), dx);
      return [...a.filter((s) => s.t < cut), ...b.filter((s) => s.t >= cut)];
    };
    h.play(join(-330));
    expect(reps(h)).toHaveLength(0);
    // Control: the same join in the same spot reads as one flip, so it's the cut that stopped it.
    const same = harness({ exercise: 'backflip', config: { ...difficultyOverrides('medium', { exercise: 'backflip' }), ...screen } });
    same.play(join(0));
    expect(reps(same)).toHaveLength(1);
  });
});
