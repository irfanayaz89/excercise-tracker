/// <reference types="jest" />
/**
 * The in-app demo scenarios, played through the real engine as the app plays
 * them, so each one shows what it says it shows.
 */
import { difficultyConfig, DIFFICULTIES, type Difficulty } from '@/engine/difficulty';
import { EXERCISE_IDS } from '@/engine/exercises';
import { PushupSession, type SessionEvent, type SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';
import { DEMO_SCENARIOS, demoFrames, demoProbe, type DemoScenario } from '../useDemoFeed';

function play(exercise: Exercise, scenario: DemoScenario, level: Difficulty, portrait = false, view: 'side' | 'front' = 'side') {
  const session = new PushupSession({ config: difficultyConfig(level, { exercise, view }), exercise });
  const events: SessionEvent[] = [];
  const pauses: string[] = [];
  const framing: string[] = [];
  session.subscribe((e) => {
    events.push(e);
    if (e.type === 'cue' && e.cue.kind === 'paused' && !pauses.includes(e.cue.reason)) pauses.push(e.cue.reason);
    if (e.type === 'cue' && e.cue.kind === 'framing') framing.push(e.cue.issue);
  });
  const { frames } = demoFrames(exercise, scenario, portrait, view);
  let n = 0;
  for (const f of frames) {
    const t = f.sample.t + 1000;
    session.pushAttitude({ t, rollDeg: f.roll + 0.6 * Math.sin(t / 900), pitchDeg: 3, motionDegPerSec: 0.5 });
    session.pushPose({ ...f.sample, t });
    if (f.depth && n++ % 3 === 0) session.pushDepth(demoProbe(t, f.depth));
    session.tick(t);
  }
  const summary: SessionSummary = session.end();
  const reps = events.filter((e): e is Extract<SessionEvent, { type: 'rep' }> => e.type === 'rep').map((e) => e.rep);
  const misses = events.filter((e): e is Extract<SessionEvent, { type: 'miss' }> => e.type === 'miss').map((e) => e.miss.reason);
  return { summary, reps, misses, pauses, framing };
}

/** What each scenario must show, for every exercise. */
const PAUSE_FOR: Partial<Record<DemoScenario, string>> = {
  standup: 'left-position',
  lost: 'lost-tracking',
  swap: 'other-person',
  knocked: 'phone-moved',
  shake: 'not-real',
  tv: 'not-real',
};

describe.each(EXERCISE_IDS)('%s: every demo scenario at every level', (exercise) => {
  it.each(DIFFICULTIES.flatMap((l) => DEMO_SCENARIOS.map((s) => [s, l] as const)))('%s at %s', (scenario, level) => {
    const { summary, reps, pauses, framing } = play(exercise, scenario, level);
    const work = summary.hold ? summary.hold.goodMs : reps.length;
    expect(summary.exercise).toBe(exercise);
    // An upright demo body is never taken for an upside-down picture.
    expect(framing).not.toContain('upside-down');
    // Pull-ups don't need the feet in view (only the hands, head and hips); backflips always do
    // (the landing is on them), and squats too (the knee angle needs the ankle), at every level.
    const feetAlways = exercise === 'backflip' || exercise === 'squat';
    if (scenario === 'nofeet' && (level !== 'easy' || feetAlways) && exercise !== 'pullup') {
      // Medium and Hard need the feet: the set never starts, and says why.
      expect(summary.activeMs).toBe(0);
      expect(framing).toContain('show-feet');
      return;
    }
    expect(work).toBeGreaterThan(0);
    // Backflips and squats: resting on your feet is the start position, never "left position".
    const pause = feetAlways && scenario === 'standup' ? undefined : PAUSE_FOR[scenario];
    if (pause) expect(pauses).toContain(pause);
    else if (!(exercise === 'sidePlank' && scenario === 'basic')) expect(pauses).toEqual([]);
    if (scenario === 'shake' || scenario === 'tv') expect(summary.realityFlags).toBeGreaterThan(0);
    else expect(summary.realityFlags).toBe(0);
  });
});

describe.each(DIFFICULTIES)('crunch demos at %s', (level) => {
  const formOn = level !== 'easy';

  it.each([false, true])('basic (portrait %s): six crunches, one half crunch, feet lifting flagged', (portrait) => {
    const { reps, misses } = play('crunch', 'basic', level, portrait);
    expect(reps).toHaveLength(6);
    expect(misses).toEqual(['not-high-enough']);
    expect(reps.filter((r) => r.faults.includes('feet-lifting'))).toHaveLength(formOn ? 1 : 0);
  });

  it('faults: each fault shows as described', () => {
    const { reps, misses } = play('crunch', 'faults', level);
    expect(reps).toHaveLength(8);
    const has = (f: string) => reps.filter((r) => r.faults.includes(f as never)).length;
    expect(has('sat-up')).toBe(formOn ? 1 : 0);
    expect(has('feet-lifting')).toBe(formOn ? 1 : 0);
    expect(has('rushed')).toBe(formOn ? 2 : 0);
    expect(has('neck-pulling')).toBe(formOn ? 1 : 0);
    expect(misses).toEqual(['not-high-enough', 'not-back-down']);
  });

  it('standup: sitting up pauses the set, lying back carries on with the count kept', () => {
    const { reps, pauses } = play('crunch', 'standup', level);
    expect(pauses).toContain('left-position');
    expect(reps).toHaveLength(9);
  });

  it('lost: walking out of view pauses, coming back carries on', () => {
    const { reps, pauses } = play('crunch', 'lost', level);
    expect(pauses).toContain('lost-tracking');
    expect(reps).toHaveLength(9);
  });

  it('a video of crunches on a screen is caught (handheld and TV)', () => {
    expect(play('crunch', 'shake', level).summary.realityFlags).toBeGreaterThan(0);
    expect(play('crunch', 'tv', level).summary.realityFlags).toBeGreaterThan(0);
  });

  it('knocked: the phone falling over pauses the set', () => {
    expect(play('crunch', 'knocked', level).pauses).toContain('phone-moved');
  });
});

describe.each(['pushup', 'plank'] as const)('%s demo seen head-on', (exercise) => {
  it.each(DIFFICULTIES)('basic at %s counts or times, with no pauses', (level) => {
    const { summary, reps, pauses, framing } = play(exercise, 'basic', level, true, 'front');
    expect(summary.hold ? summary.hold.goodMs : reps.length).toBeGreaterThan(0);
    expect(pauses).toEqual([]);
    expect(framing).not.toContain('upside-down');
  });
});

describe.each(DIFFICULTIES)('pull-up demos at %s', (level) => {
  const formOn = level !== 'easy';

  it('basic: six pull-ups, one half rep, one swing flagged', () => {
    const { reps, misses } = play('pullup', 'basic', level);
    expect(reps).toHaveLength(6);
    expect(misses).toEqual(['not-high-enough']);
    expect(reps.filter((r) => r.faults.includes('swinging'))).toHaveLength(formOn ? 1 : 0);
  });

  it('faults: each fault shows as described', () => {
    const { reps, misses } = play('pullup', 'faults', level);
    const has = (f: string) => reps.filter((r) => r.faults.includes(f as never)).length;
    expect(has('swinging')).toBe(formOn ? 1 : 0);
    expect(has('uneven')).toBe(formOn ? 1 : 0);
    expect(has('dropping')).toBe(formOn ? 1 : 0);
    // Easy just counts: a kip counts there; Medium and Hard want strict pull-ups.
    expect(misses).toEqual(formOn ? ['not-high-enough', 'not-back-down', 'kipped'] : ['not-high-enough', 'not-back-down']);
    expect(reps).toHaveLength(formOn ? 6 : 7);
  });

  it('nofeet: counts without the legs in view', () => {
    expect(play('pullup', 'nofeet', level).reps).toHaveLength(6);
  });
});

describe.each(DIFFICULTIES)('backflip demos at %s', (level) => {
  it('basic: four landed (one deep), a front flip and a knees-down landing turned away', () => {
    const { reps, misses } = play('backflip', 'basic', level, true);
    expect(reps).toHaveLength(4);
    expect(misses).toEqual(['front-flip', 'knees-down']);
    expect(reps.filter((r) => r.faults.includes('deep-landing'))).toHaveLength(level === 'easy' ? 0 : 1);
  });

  it('faults: each one is named', () => {
    const { reps, misses } = play('backflip', 'faults', level, true);
    expect(misses).toEqual(['hands-down', 'fell', 'handspring', 'side-flip', 'under-rotated']);
    expect(reps).toHaveLength(2);
    expect(reps[0].faults).toEqual(level === 'easy' ? [] : ['step-out']);
  });
});

describe.each(DIFFICULTIES)('squat demos at %s', (level) => {
  it('basic: six counted (one folded forward), a half squat turned away', () => {
    const { reps, misses } = play('squat', 'basic', level, true);
    expect(reps).toHaveLength(6);
    expect(misses).toEqual(['not-deep-enough']);
    // Easy checks no form.
    expect(reps.filter((r) => r.faults.includes('leaning-forward'))).toHaveLength(level === 'easy' ? 0 : 1);
  });

  it('faults: each one is named', () => {
    const { reps, misses } = play('squat', 'faults', level, true);
    expect(misses).toEqual(['not-deep-enough', 'too-slow']);
    expect(reps.map((r) => r.faults)).toEqual(level === 'easy' ? [[], [], [], []] : [[], ['leaning-forward'], ['rushed'], []]);
  });
});
