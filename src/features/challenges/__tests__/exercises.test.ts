/// <reference types="jest" />
/**
 * Cards for every exercise: which exercises each card is dealt with, how the dealt exercise is
 * picked, the rule as worded for it, and judging squats, crunches, pull-ups and side planks.
 */
import type { SessionSummary } from '@/engine/session';
import type { RepRecord } from '@/engine/repCounter';
import type { Exercise } from '@/engine/types';
import {
  beatWord,
  cardName,
  cardPlays,
  cardRule,
  CARDS,
  CARD_IDS,
  clockSeconds,
  DEEP_KNEE_DEG,
  defaultExercise,
  judge,
  perSide,
  slowRule,
} from '../cards';
import { cardExercise, drawable, drawHand } from '../draw';

const base: SessionSummary = {
  exercise: 'pushup',
  startedAt: 0,
  endedAt: 60_000,
  activeMs: 60_000,
  endReason: 'user',
  reps: [],
  misses: [],
  totalReps: 0,
  cleanReps: 0,
  faultCounts: {},
  missCounts: {},
  avgRepMs: null,
  avgScore: null,
  bestCleanStreak: 0,
  pauses: 0,
};

function rep(i: number, start: number, slow: number, extra: Partial<RepRecord> = {}): RepRecord {
  return {
    index: i,
    startT: start,
    bottomT: start + slow,
    endT: start + slow + 800,
    durationMs: slow + 800,
    minElbowDeg: null,
    maxElbowDeg: null,
    minBodyLineDeg: null,
    maxSag: 0,
    maxPike: 0,
    faults: [],
    score: 100,
    clean: true,
    ...extra,
  };
}
const set = (exercise: Exercise, reps: RepRecord[]): SessionSummary => ({
  ...base,
  exercise,
  reps,
  totalReps: reps.length,
  cleanReps: reps.filter((r) => r.clean).length,
});
const reps = (n: number, every: number, slow: number, extra: Partial<RepRecord> = {}) =>
  Array.from({ length: n }, (_, i) => rep(i + 1, i * every, slow, extra));

const ALL: Exercise[] = ['pushup', 'squat', 'crunch', 'pullup', 'plank', 'sidePlank'];

describe('which exercises a card is dealt with', () => {
  it('every exercise you can earn with has cards, and backflips have none', () => {
    for (const ex of ALL) expect(CARD_IDS.filter((id) => id !== 'basic' && cardPlays(id, ex)).length).toBeGreaterThan(0);
    expect(CARD_IDS.filter((id) => id !== 'basic' && cardPlays(id, 'backflip'))).toEqual([]);
  });

  it('rep cards never go to a hold, nor hold cards to reps', () => {
    for (const id of ['slow', 'perfect', 'deep', 'clock', 'beat'] as const) {
      expect(cardPlays(id, 'plank')).toBe(false);
      expect(cardPlays(id, 'sidePlank')).toBe(false);
    }
    for (const id of ['plank', 'night'] as const)
      for (const ex of ['pushup', 'squat', 'crunch', 'pullup'] as const) expect(cardPlays(id, ex)).toBe(false);
  });

  it('Deep is only for exercises with a depth the camera measures', () => {
    expect(CARDS.deep.exercises).toEqual(['pushup', 'squat']);
  });

  it('someone who only does squats still gets a hand', () => {
    const hand = drawHand({
      day: '2026-12-09',
      step: 0,
      swaps: 0,
      owned: ['basic', 'slow', 'perfect', 'clock', 'plank', 'night'],
      minOfDay: 12 * 60,
      offered: ['squat'],
    });
    expect(hand.length).toBe(3);
    for (const id of hand.slice(1)) expect(cardExercise(id, { day: '2026-12-09', step: 0, offered: ['squat'] }, 'squat')).toBe('squat');
  });

  it('someone who only does side planks gets the hold cards', () => {
    expect(drawable({ owned: ['basic', 'slow', 'plank', 'night'], minOfDay: 12 * 60, offered: ['sidePlank'] })).toEqual(['plank']);
  });
});

describe('the exercise a card is dealt with', () => {
  const input = { day: '2026-12-09', step: 1, offered: ['pushup', 'squat', 'crunch', 'pullup', 'plank', 'sidePlank'] as Exercise[] };

  it('is the same for the same day and hour, so reopening cannot fish for another', () => {
    for (const id of CARD_IDS) expect(cardExercise(id, input, 'pushup')).toBe(cardExercise(id, input, 'pushup'));
  });

  it('is always one the card can be played with and the user does', () => {
    for (let d = 1; d <= 28; d++)
      for (let step = 0; step < 4; step++)
        for (const id of CARD_IDS) {
          const offered: Exercise[] = d % 2 ? ['crunch', 'plank'] : ['pushup', 'squat', 'pullup', 'sidePlank'];
          const ex = cardExercise(id, { day: `2026-12-${String(d).padStart(2, '0')}`, step, offered }, offered[0]);
          if (ex === null) expect(drawable({ owned: [id], minOfDay: 12 * 60, offered })).toEqual([]);
          else {
            expect(offered).toContain(ex);
            expect(cardPlays(id, ex)).toBe(true);
          }
        }
  });

  it('varies over days: rep cards come up as each rep exercise', () => {
    const seen = new Set<Exercise | null>();
    for (let d = 1; d <= 28; d++) seen.add(cardExercise('slow', { ...input, day: `2026-12-${String(d).padStart(2, '0')}` }, 'pushup'));
    expect([...seen].sort()).toEqual(['crunch', 'pullup', 'pushup', 'squat']);
  });

  it('basic is the usual price, and none is given when the user does none of the card’s exercises', () => {
    expect(cardExercise('basic', input, 'crunch')).toBe('crunch');
    expect(cardExercise('beat', { ...input, offered: ['pullup', 'plank'] }, 'pullup')).toBeNull();
  });
});

describe('the rule, worded for its exercise', () => {
  it('names the exercise and never says push-ups for another one', () => {
    for (const id of CARD_IDS) {
      const e = CARDS[id].exercises;
      for (const ex of e === 'any' ? [] : e) {
        const text = [cardName(id, 8, ex), ...cardRule(id, 8, '', ex)].join(' ');
        if (ex !== 'pushup') expect(text).not.toMatch(/push-up/);
      }
    }
    expect(cardRule('slow', 5, '', 'squat')[0]).toBe('Do 5 squats.');
    expect(cardRule('perfect', 6, '', 'crunch')[0]).toBe('Do 6 crunches.');
    expect(cardRule('clock', 4, '', 'pullup')).toEqual(['Do 4 pull-ups', `in ${clockSeconds(4, 'pullup')} seconds.`]);
    expect(cardRule('deep', 5, '', 'squat')[1]).toMatch(/thighs/);
  });

  it('one rep is said in the singular', () => {
    expect(cardRule('slow', 1, '', 'crunch')[0]).toBe('Do 1 crunch.');
    expect(cardRule('slow', 1, '', 'pullup')[0]).toBe('Do 1 pull-up.');
  });

  it('a side plank card splits its seconds over both sides', () => {
    expect(cardName('plank', 40, 'sidePlank')).toBe('Side plank 40');
    expect(cardRule('plank', 40, '', 'sidePlank')[1]).toMatch(/^20 s on each side/);
    expect(perSide(41)).toBe(21);
  });

  it('keeps the push-up wording when no exercise is given (older saved cards)', () => {
    expect(defaultExercise('slow')).toBe('pushup');
    expect(defaultExercise('night')).toBe('plank');
    expect(cardRule('slow', 5)).toEqual(['Do 5 push-ups.', 'Take 3 seconds to go down each time.']);
  });

  it('pull-ups get more time per rep on the clock, crunches less', () => {
    expect(clockSeconds(10, 'pullup')).toBeGreaterThan(clockSeconds(10, 'pushup'));
    expect(clockSeconds(10, 'crunch')).toBeLessThan(clockSeconds(10, 'pushup'));
    expect(beatWord('crunch')).toBe('Up');
    expect(beatWord('squat')).toBe('Down');
  });
});

describe('judging other exercises', () => {
  it('Slow squats: 3 s down wins, quicker ones say so', () => {
    expect(judge('slow', 4, set('squat', reps(4, 5000, 3200))).won).toBe(true);
    const v = judge('slow', 4, set('squat', reps(4, 5000, 1500)));
    expect(v.won).toBe(false);
    expect(v.why).toMatch(/^Going down/);
  });

  it('Slow crunches and pull-ups time the way up, 2 s', () => {
    expect(slowRule('crunch').ms).toBe(2000);
    expect(judge('slow', 3, set('crunch', reps(3, 4000, 2100))).won).toBe(true);
    const v = judge('slow', 3, set('pullup', reps(3, 4000, 1200)));
    expect(v.won).toBe(false);
    expect(v.why).toMatch(/^Pulling up/);
  });

  it('Deep squats need the knees bent past the line', () => {
    expect(judge('deep', 3, set('squat', reps(3, 4000, 1500, { minKneeDeg: DEEP_KNEE_DEG }))).won).toBe(true);
    const shallow = judge('deep', 3, set('squat', reps(3, 4000, 1500, { minKneeDeg: 92 })));
    expect(shallow.won).toBe(false);
    expect(shallow.why).toMatch(/below level/);
    expect(judge('deep', 3, set('squat', reps(3, 4000, 1500))).why).toMatch(/knees/);
  });

  it('Perfect works from each exercise’s own form faults', () => {
    expect(judge('perfect', 3, set('pullup', reps(3, 4000, 1000))).won).toBe(true);
    const r = reps(3, 4000, 1000);
    r[1] = { ...r[1], clean: false, faults: ['swinging'] };
    expect(judge('perfect', 3, set('pullup', r)).won).toBe(false);
  });

  it('Beat the clock gives pull-ups their own time', () => {
    // 4 pull-ups at one every 3.5 s: too slow for push-up time, inside pull-up time.
    const s = set('pullup', reps(4, 3500, 1000));
    expect(judge('clock', 4, s).won).toBe(true);
  });

  it('a card dealt for one exercise is not won by a set of another', () => {
    expect(judge('deep', 3, set('crunch', reps(3, 4000, 1500))).won).toBe(false);
    expect(judge('plank', 10, set('squat', reps(3, 4000, 1500))).why).toMatch(/different exercise/);
  });

  it('a side plank card counts both sides together', () => {
    const hold = (goodMs: number) => ({
      variant: 'forearm' as const,
      goodMs,
      totalMs: goodMs,
      longestMs: goodMs,
      breaks: 0,
      faultMs: {},
      headDownMs: 0,
      formPct: 1,
    });
    const s: SessionSummary = {
      ...base,
      exercise: 'sidePlank',
      hold: hold(40_000),
      holdSides: { left: hold(20_000), right: hold(20_000) },
    };
    expect(judge('plank', 40, s).won).toBe(true);
    expect(judge('plank', 41, s).won).toBe(false);
  });
});
