/// <reference types="jest" />
/**
 * Ghost race: recording a set as a ghost, racing it, keeping the best one per exercise and level,
 * and a real set from the engine recorded the way the live controller records it.
 */
import { difficultyConfig } from '@/engine/difficulty';
import { PushupSession, type SessionSummary } from '@/engine/session';
import { frames, setFor, type Case } from '@/engine/testing/edgeScenarios';
import { levelPhone } from '@/engine/testing/synth';
import {
  beats,
  FRAME_MS,
  GhostRecorder,
  ghostAt,
  ghostNote,
  keyFrame,
  MAX_FRAMES,
  parseTrack,
  NEW_CUES,
  raceCue,
  raceInsights,
  spokenTime,
  raceLine,
  raceState,
  type GhostTrack,
} from '../ghost';

const mockKv = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockKv.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockKv.set(k, v),
    removeItemSync: (k: string) => void mockKv.delete(k),
  },
}));
// eslint-disable-next-line import/first -- after the mock, as Jest hoists it anyway
import { clearGhosts, getGhost, hasGhosts, offerGhost } from '../store';

beforeEach(() => mockKv.clear());

const summary = (o: Partial<SessionSummary> = {}): SessionSummary =>
  ({
    exercise: 'pushup',
    difficulty: 'medium',
    startedAt: 0,
    endedAt: 40_000,
    activeMs: 30_000,
    endReason: 'user',
    reps: [],
    misses: [],
    totalReps: 10,
    cleanReps: 10,
    faultCounts: {},
    missCounts: {},
    avgRepMs: 2000,
    avgScore: 90,
    bestCleanStreak: 10,
    pauses: 0,
    ...o,
  }) as SessionSummary;

const track = (o: Partial<GhostTrack> = {}): GhostTrack => ({
  v: 1,
  exercise: 'pushup',
  level: 'medium',
  sessionId: 's1',
  savedAt: 0,
  activeMs: 20_000,
  reps: [2000, 4000, 6000, 8000, 10_000, 12_000, 14_000, 16_000, 18_000, 20_000],
  hold: [],
  totalReps: 10,
  heldMs: 0,
  chain: 'side',
  aspect: 16 / 9,
  frames: Array.from({ length: 200 }, (_, i) => [0.2, 0.3 + (i % 20) / 100, 0.3, 0.5, 0.25, 0.6, 0.5, 0.5, 0.6, 0.5, 0.7, 0.5, 0.15, 0.3]),
  ...o,
});
const pts = (x: number) => [x, 0.5, 0.3, 0.5, 0.4, 0.5, 0.5, 0.5, 0.6, 0.5, 0.7, 0.5, 0.15, 0.45];

describe('recording a set', () => {
  it('keeps one frame per 100 ms of active time, holding the last figure over a gap', () => {
    const r = new GhostRecorder();
    r.pose(0, pts(0.1), 'side', 1280, 720);
    r.pose(40, pts(0.9), 'side', 1280, 720); // same 100 ms slot: the first one stays
    r.pose(350, pts(0.3), 'side', 1280, 720); // slots 1 and 2 had no frame
    const t = r.finish(summary({ totalReps: 1, activeMs: 400 }), 'a')!;
    expect(t.frames.map((f) => f[0])).toEqual([0.1, 0.1, 0.1, 0.3]);
    expect(t.aspect).toBeCloseTo(1280 / 720);
  });

  it('stores unseen joints as -1, nobody as an empty frame, and drops the empty end', () => {
    const r = new GhostRecorder();
    r.pose(0, [NaN, 0.5, ...pts(0.2).slice(2)], 'side', 1280, 720);
    r.pose(100, null, 'side', 0, 0);
    r.pose(200, pts(0.2), 'side', 1280, 720);
    r.pose(300, null, 'side', 0, 0); // walked off to stop the set
    const t = r.finish(summary({ totalReps: 1 }), 'a')!;
    expect(t.frames[0][0]).toBe(-1);
    expect(t.frames[1]).toEqual([]);
    expect(t.frames).toHaveLength(3);
  });

  it('stops the figure after three minutes, but not the count', () => {
    const r = new GhostRecorder();
    for (let ms = 0; ms < (MAX_FRAMES + 50) * FRAME_MS; ms += FRAME_MS) r.pose(ms, pts(0.5), 'side', 1280, 720);
    r.rep(MAX_FRAMES * FRAME_MS + 1000);
    const t = r.finish(summary({ totalReps: 1, activeMs: (MAX_FRAMES + 50) * FRAME_MS }), 'a')!;
    expect(t.frames).toHaveLength(MAX_FRAMES);
    expect(t.reps).toEqual([MAX_FRAMES * FRAME_MS + 1000]);
  });

  it('reps the engine took back never happened; never more rep times than the summary counted', () => {
    const r = new GhostRecorder();
    [1000, 2000, 3000, 4000].forEach((ms) => r.rep(ms));
    r.revoke(2);
    r.rep(5000);
    expect(r.finish(summary({ totalReps: 3 }), 'a')!.reps).toEqual([1000, 2000, 5000]);
    expect(r.finish(summary({ totalReps: 2 }), 'a')!.reps).toEqual([1000, 2000]);
  });

  it('no ghost from backflips, a set with no level, nothing counted, or a plank under 5 s', () => {
    const r = new GhostRecorder();
    r.rep(1000);
    expect(r.finish(summary({ exercise: 'backflip', totalReps: 1 }), 'a')).toBeNull();
    expect(r.finish(summary({ difficulty: undefined }), 'a')).toBeNull();
    expect(r.finish(summary({ totalReps: 0 }), 'a')).toBeNull();
    const plank = (goodMs: number) => summary({ exercise: 'plank', totalReps: 0, hold: { goodMs } as NonNullable<SessionSummary['hold']> });
    expect(r.finish(plank(4000), 'a')).toBeNull();
    const t = r.finish(plank(8000), 'a')!;
    expect(t.heldMs).toBe(8000);
    // The hold's last point is the summary's own, so the ghost ends exactly where the set did.
    expect(t.hold[t.hold.length - 1]).toEqual([30_000, 8000]);
  });

  it('samples a hold at most twice a second', () => {
    const r = new GhostRecorder();
    for (let ms = 0; ms <= 2000; ms += 100) r.holdAt(ms, ms);
    const t = r.finish(summary({ exercise: 'plank', totalReps: 0, activeMs: 2000, hold: { goodMs: 6000 } as never }), 'a')!;
    expect(t.hold.map(([at]) => at)).toEqual([0, 500, 1000, 1500, 2000, 2000]);
  });
});

describe('racing', () => {
  it('the ghost counts its reps as they landed, then stops at its final count', () => {
    const t = track();
    expect(ghostAt(t, 0).reps).toBe(0);
    expect(ghostAt(t, 4000).reps).toBe(2);
    expect(ghostAt(t, 4999).reps).toBe(2);
    expect(ghostAt(t, 19_999).done).toBe(false);
    const end = ghostAt(t, 60_000);
    expect(end).toMatchObject({ reps: 10, done: true, frame: null });
  });

  it('no figure where the ghost had nobody in view, or past its last frame', () => {
    const t = track({ frames: [[], pts(0.5)] });
    expect(ghostAt(t, 0).frame).toBeNull();
    expect(ghostAt(t, 150).frame).toEqual(pts(0.5));
    expect(ghostAt(t, 5000).frame).toBeNull();
  });

  it('ahead, behind, level, and a new best once past its final count', () => {
    const t = track();
    const at = (ms: number, reps: number) => raceState(t, ghostAt(t, ms), { reps, heldMs: 0 });
    expect(at(6000, 3)).toEqual({ state: 'level', gap: 0 });
    expect(at(6000, 5)).toEqual({ state: 'ahead', gap: 2 });
    expect(at(6000, 1)).toEqual({ state: 'behind', gap: 2 });
    // Equal to its final count isn't a new best yet.
    expect(at(60_000, 10).state).toBe('level');
    expect(at(10_000, 11)).toEqual({ state: 'beaten', gap: 1 });
  });

  it('once the ghost has stopped, says what a new best still takes', () => {
    const t = track();
    const line = (reps: number) => raceLine(t, ghostAt(t, 60_000), { reps, heldMs: 0 }).text;
    expect(line(10)).toBe('1 more for a new best');
    expect(line(7)).toBe('4 to a new best');
    expect(line(12)).toBe('New best, +2');
    expect(raceLine(t, ghostAt(t, 6000), { reps: 5, heldMs: 0 })).toEqual({ text: '2 ahead', tone: 'good' });
    expect(raceLine(t, ghostAt(t, 6000), { reps: 1, heldMs: 0 })).toEqual({ text: '2 behind', tone: 'cue' });
  });

  it('holds: a second either way is level, and the gap reads in seconds', () => {
    const t = track({
      exercise: 'plank',
      reps: [],
      totalReps: 0,
      heldMs: 60_000,
      activeMs: 65_000,
      hold: [
        [0, 0],
        [10_000, 9000],
        [20_000, 19_000],
      ],
    });
    const now = ghostAt(t, 20_000);
    expect(now.heldMs).toBe(19_000);
    expect(raceState(t, now, { reps: 0, heldMs: 19_600 }).state).toBe('level');
    expect(raceLine(t, now, { reps: 0, heldMs: 24_000 }).text).toBe('5 s ahead');
    expect(raceLine(t, ghostAt(t, 70_000), { reps: 0, heldMs: 58_200 }).text).toBe('2 s to a new best');
    expect(raceLine(t, ghostAt(t, 70_000), { reps: 0, heldMs: 61_000 }).text).toBe('New best, +1 s');
  });

  it('a new best: more reps, or as many in less time; a longer hold', () => {
    const g = track();
    expect(beats({ exercise: 'pushup', totalReps: 11, heldMs: 0, activeMs: 99_000 }, g)).toBe(true);
    expect(beats({ exercise: 'pushup', totalReps: 10, heldMs: 0, activeMs: 19_000 }, g)).toBe(true);
    expect(beats({ exercise: 'pushup', totalReps: 10, heldMs: 0, activeMs: 20_000 }, g)).toBe(false);
    expect(beats({ exercise: 'pushup', totalReps: 9, heldMs: 0, activeMs: 1000 }, g)).toBe(false);
    expect(beats({ exercise: 'pushup', totalReps: 1, heldMs: 0, activeMs: 1000 }, null)).toBe(true);
    const p = track({ exercise: 'plank', heldMs: 60_000 });
    expect(beats({ exercise: 'plank', totalReps: 0, heldMs: 61_000, activeMs: 0 }, p)).toBe(true);
    expect(beats({ exercise: 'plank', totalReps: 0, heldMs: 60_000, activeMs: 0 }, p)).toBe(false);
  });
});

describe('keeping the best one', () => {
  it('first set, a better one replaces it, a worse one leaves it', () => {
    expect(offerGhost(track({ sessionId: 'a' }))).toEqual({ kind: 'first' });
    const worse = offerGhost(track({ sessionId: 'b', totalReps: 8 }));
    expect(worse?.kind).toBe('kept');
    expect(getGhost('pushup', 'medium')?.sessionId).toBe('a');
    const better = offerGhost(track({ sessionId: 'c', totalReps: 12 }));
    expect(better).toMatchObject({ kind: 'new-best', before: { sessionId: 'a' } });
    expect(getGhost('pushup', 'medium')?.sessionId).toBe('c');
  });

  it('one ghost per level: an Easy set never replaces the Hard ghost', () => {
    offerGhost(track({ level: 'hard', sessionId: 'h', totalReps: 5 }));
    expect(offerGhost(track({ level: 'easy', sessionId: 'e', totalReps: 30 }))).toEqual({ kind: 'first' });
    expect(getGhost('pushup', 'hard')?.sessionId).toBe('h');
    expect(getGhost('pushup', 'easy')?.sessionId).toBe('e');
  });

  it('backflips are never raced, and a broken or misplaced entry is ignored', () => {
    expect(getGhost('backflip', 'medium')).toBeNull();
    mockKv.set('ghost.v1.pushup.medium', '{not json');
    expect(getGhost('pushup', 'medium')).toBeNull();
    mockKv.set('ghost.v1.pushup.medium', JSON.stringify(track({ level: 'hard' })));
    expect(getGhost('pushup', 'medium')).toBeNull();
    // A broken entry is replaced by the next set rather than blocking it.
    expect(offerGhost(track())?.kind).toBe('first');
  });

  it('forgetting them all', () => {
    offerGhost(track());
    expect(hasGhosts()).toBe(true);
    clearGhosts();
    expect(hasGhosts()).toBe(false);
  });

  it('a stored track is checked field by field', () => {
    expect(parseTrack(track())).not.toBeNull();
    expect(parseTrack({ ...track(), v: 2 })).toBeNull();
    expect(parseTrack({ ...track(), reps: ['1'] })).toBeNull();
    expect(parseTrack({ ...track(), frames: [[0.1, null]] })).toBeNull();
    expect(parseTrack({ ...track(), chain: 'back' })).toBeNull();
    expect(parseTrack(null)).toBeNull();
  });
});

describe('the summary line', () => {
  const mine = (o: Partial<GhostTrack>) => track(o);
  it('says what happened, on which level', () => {
    expect(ghostNote({ kind: 'first' }, mine({}))).toBe('Your first Medium set to race: next time, its ghost runs beside you.');
    expect(ghostNote({ kind: 'new-best', before: track({ totalReps: 8 }) }, mine({ totalReps: 10 }))).toBe(
      'You beat your Medium ghost, 10 to 8. Next time, you race this set.',
    );
    expect(ghostNote({ kind: 'kept', ghost: track({ totalReps: 12 }) }, mine({ totalReps: 9 }))).toBe(
      'Your ghost did 12 on Medium. You were 3 short.',
    );
    expect(ghostNote({ kind: 'kept', ghost: track() }, mine({}))).toBe(
      'Level with your ghost on Medium, 10 each. It was a little quicker.',
    );
    const plank = { exercise: 'plank' as const, level: 'hard' as const };
    expect(ghostNote({ kind: 'kept', ghost: track({ ...plank, heldMs: 72_000 }) }, mine({ ...plank, heldMs: 64_000 }))).toBe(
      'Your ghost held 1:12 on Hard. You were 0:08 short.',
    );
    // Under a second apart is a tie, said as one (not "0:00 short").
    expect(ghostNote({ kind: 'kept', ghost: track({ ...plank, heldMs: 30_733 }) }, mine({ ...plank, heldMs: 30_700 }))).toBe(
      'Level with your ghost on Hard: both held 0:31.',
    );
  });
});

describe('the still on a proof card', () => {
  it('the bottom of the middle rep, or the nearest frame with most of the body seen', () => {
    const frames = Array.from({ length: 200 }, (_, i) => pts(i / 1000));
    const t = track({ frames, reps: [2000, 4000, 6000], totalReps: 3 });
    // Middle rep ends at 4000 ms; half a 2 s rep earlier is 3000 ms: frame 30.
    expect(keyFrame(t, 2000)![0]).toBeCloseTo(0.03);
    const holes = frames.map((f, i) => (i >= 25 && i <= 35 ? [] : f));
    expect(keyFrame({ ...t, frames: holes }, 2000)![0]).toBeCloseTo(0.024);
    expect(keyFrame({ ...t, frames: [] }, 2000)).toBeNull();
  });
});

describe('a real set through the engine, recorded as the live controller does', () => {
  it('rep times rise with the reps, inside the set, and the ghost replays the count', () => {
    const c: Case = {
      exercise: 'pushup',
      view: 'side',
      level: 'medium',
      portrait: false,
      facing: 'left',
      allowKneeling: false,
      realPersonCheck: true,
      plankTestMode: false,
    };
    const session = new PushupSession({ config: difficultyConfig('medium', { exercise: 'pushup', view: 'side' }), exercise: 'pushup' });
    const rec = new GhostRecorder();
    session.subscribe((e) => {
      if (e.type === 'rep') rec.rep(session.activeAt(e.rep.endT));
      if (e.type === 'revoke') rec.revoke(e.reps);
    });
    for (const s of frames(c, setFor('pushup', 8).segs, {}, { seed: 3 })) {
      session.pushAttitude(levelPhone(s.t));
      session.pushPose(s);
      session.tick(s.t);
      if (session.currentPhase === 'counting') rec.pose(session.activeAt(s.t), pts(0.5), 'side', s.width, s.height);
    }
    const s = { ...session.end('user'), difficulty: 'medium' };
    const t = rec.finish(s, 'real')!;
    expect(s.totalReps).toBe(8);
    expect(t.reps).toHaveLength(8);
    expect([...t.reps].sort((a, b) => a - b)).toEqual(t.reps);
    expect(t.reps[0]).toBeGreaterThan(0);
    expect(t.reps[7]).toBeLessThanOrEqual(t.activeMs);
    expect(t.frames.length).toBeGreaterThan(t.activeMs / FRAME_MS - 20);
    expect(ghostAt(t, t.reps[3]).reps).toBe(4);
    expect(ghostAt(t, t.activeMs).reps).toBe(8);
  });
});

describe('the race, spoken', () => {
  /** Runs the cue logic over a set: you do a rep every `pace` ms, for `ms`; returns what was said, with times. */
  function speak(t: GhostTrack, pace: number, ms: number, unit = 'push-ups'): [number, string][] {
    let st = NEW_CUES;
    const said: [number, string][] = [];
    for (let at = 0; at <= ms; at += 250) {
      const reps = Math.floor(at / pace);
      const res = raceCue(t, ghostAt(t, at), { reps, heldMs: 0 }, st, at, unit);
      st = res.st;
      if (res.text) said.push([at, res.text]);
    }
    return said;
  }

  it('says the target at the start, and nothing more while level', () => {
    expect(speak(track(), 2000, 15_000)).toEqual([[0, 'Racing your best: 10 push-ups.']]);
  });

  it('falling 2 behind is said once, catching up is said once', () => {
    // A ghost rep every 2 s; you every 3 s: 2 behind by 12 s.
    const said = speak(
      track({ activeMs: 60_000, reps: Array.from({ length: 30 }, (_, i) => (i + 1) * 2000), totalReps: 30 }),
      3000,
      20_000,
    );
    expect(said.map(([, s]) => s)).toEqual(['Racing your best: 30 push-ups.', 'Your ghost is 2 ahead.']);
  });

  it('when the ghost stops, how many it takes to beat it', () => {
    const said = speak(track(), 3000, 25_000);
    expect(said.map(([, s]) => s)).toContain('Your ghost stopped at 10. 5 to beat.');
  });

  it('race lines are at least a few seconds apart, and never once you are past it', () => {
    const said = speak(track(), 1000, 30_000);
    // You lead all the way and pass the final 10 at 11 s: only the start line (the banner says "New best").
    expect(said.map(([, s]) => s)).toEqual(['Racing your best: 10 push-ups.']);
  });

  it('every exercise in its own words: crunches, pull-ups, and planks in time', () => {
    expect(speak(track({ exercise: 'crunch' }), 2000, 0, 'crunches')[0][1]).toBe('Racing your best: 10 crunches.');
    expect(speak(track({ exercise: 'pullup', totalReps: 1, reps: [2000] }), 2000, 0, 'pull-ups')[0][1]).toBe(
      'Racing your best: 1 pull-up.',
    );
    const plank = track({
      exercise: 'plank',
      reps: [],
      totalReps: 0,
      heldMs: 72_000,
      activeMs: 80_000,
      hold: [
        [0, 0],
        [80_000, 72_000],
      ],
    });
    expect(raceCue(plank, ghostAt(plank, 0), { reps: 0, heldMs: 0 }, NEW_CUES, 0, 'plank').text).toBe(
      'Racing your best: 1 minute 12 seconds.',
    );
    const done = raceCue(plank, ghostAt(plank, 90_000), { reps: 0, heldMs: 64_000 }, { ...NEW_CUES, started: true }, 90_000, 'plank');
    expect(done.text).toBe('Your ghost held 1 minute 12 seconds. 9 seconds to beat.');
  });

  it('times the way they are said', () => {
    expect(spokenTime(45_000)).toBe('45 seconds');
    expect(spokenTime(60_000)).toBe('1 minute');
    expect(spokenTime(61_000)).toBe('1 minute 1 second');
    expect(spokenTime(125_000)).toBe('2 minutes 5 seconds');
  });
});

describe('the replay', () => {
  it('a set records which reps were clean, and drops them with taken-back reps', () => {
    const r = new GhostRecorder();
    r.rep(1000, true);
    r.rep(2000, false);
    r.rep(3000, true);
    r.revoke(1);
    expect(r.finish(summary({ totalReps: 2 }), 'a')!.clean).toEqual([true, false]);
    // Ghosts saved before this have no list: still read.
    const { clean: _c, ...old } = track();
    expect(parseTrack(old)).not.toBeNull();
    expect(parseTrack({ ...track(), clean: [1] })).toBeNull();
  });

  it('where the race was lost, rep by rep', () => {
    const ghost = track({ reps: [2000, 4000, 6000, 8000, 10_000], totalReps: 5 });
    const you = track({ reps: [2000, 4000, 7500, 9500, 11_500], totalReps: 5, clean: [true, true, false, true, true] });
    expect(raceInsights(you, ghost)).toEqual([
      'You fell behind at rep 3.',
      'Rep 3 cost the most: 3.5 s, the ghost’s 2.0 s.',
      'Your reps took 2.4 s on average, the ghost’s 2.0 s.',
      '1 of your reps were flagged: they show in amber.',
    ]);
  });

  it('keeping pace all the way says so', () => {
    const g = track();
    expect(raceInsights(track(), g)[0]).toBe('You kept pace with your ghost from the first rep.');
  });

  it('a hold: when you fell behind, and the 10 seconds that cost the most', () => {
    const ghost = track({
      exercise: 'plank',
      reps: [],
      totalReps: 0,
      heldMs: 60_000,
      activeMs: 60_000,
      hold: [
        [0, 0],
        [60_000, 60_000],
      ],
    });
    const you = track({
      exercise: 'plank',
      reps: [],
      totalReps: 0,
      heldMs: 52_000,
      activeMs: 60_000,
      hold: [
        [0, 0],
        [30_000, 30_000],
        [40_000, 32_000],
        [60_000, 52_000],
      ],
    });
    expect(raceInsights(you, ghost)).toEqual([
      'You fell behind your ghost around 0:30.',
      'Most time went between 0:30 and 0:40: 8.0 s less in good form than the ghost.',
    ]);
  });
});
