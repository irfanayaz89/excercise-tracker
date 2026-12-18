/// <reference types="jest" />
/**
 * "Fix my count", deleting sets and personal bests, against a real SQLite
 * database (Node's built-in one stands in for expo-sqlite).
 */
import type { SessionSummary } from '@/engine/session';
import {
  activeDays,
  bestBefore,
  bestFor,
  correctReps,
  countSessions,
  deleteAllSessions,
  firstSessionAt,
  getSession,
  saveSession,
  deleteSession,
} from '../history';
import { getGhost, offerGhost } from '@/features/ghost/store';
import type { GhostTrack } from '@/features/ghost/ghost';

const mockKv = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockKv.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockKv.set(k, v),
    removeItemSync: (k: string) => void mockKv.delete(k),
  },
}));

// Hoisted above the imports by Jest.
jest.mock(
  'expo-sqlite',
  () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite');
    return {
      openDatabaseSync: () => {
        const d = new DatabaseSync(':memory:');
        return {
          execSync: (s: string) => d.exec(s.replace(/PRAGMA journal_mode = WAL;/, '')),
          getAllSync: (s: string, ...p: unknown[]) => d.prepare(s).all(...p),
          getFirstSync: (s: string, ...p: unknown[]) => d.prepare(s).get(...p) ?? null,
          runSync: (s: string, ...p: unknown[]) => d.prepare(s).run(...p),
        };
      },
    };
  },
  { virtual: true },
);

const set = (reps: number, clean = reps): SessionSummary =>
  ({
    exercise: 'pushup',
    startedAt: 0,
    endedAt: 60_000,
    activeMs: 50_000,
    endReason: 'user',
    reps: Array.from({ length: reps }, (_, i) => ({ index: i + 1, clean: i < clean, durationMs: 1500, faults: [], score: 1 })),
    misses: [],
    totalReps: reps,
    cleanReps: clean,
    faultCounts: {},
    missCounts: {},
    avgRepMs: 1500,
    avgScore: 1,
    bestCleanStreak: clean,
    pauses: 0,
  }) as unknown as SessionSummary;

describe('fixing a count', () => {
  test('keeps what the camera counted, and never adds clean reps', () => {
    const id = saveSession(set(10, 8), 1000)!;
    expect(correctReps(id, 12)).toBe('saved');
    let g = getSession(id)!;
    expect(g.row).toMatchObject({ totalReps: 12, cleanReps: 8 });
    expect(g.summary.counted).toEqual({ total: 10, clean: 8 });
    // Down and back up: clean reps come back to what the camera counted, not the lowest fix.
    correctReps(id, 5);
    correctReps(id, 10);
    g = getSession(id)!;
    expect(g.row).toMatchObject({ totalReps: 10, cleanReps: 8 });
    expect(g.summary.counted).toEqual({ total: 10, clean: 8 });
  });

  test('fixing to 0 deletes the set (an empty set is never kept)', () => {
    const id = saveSession(set(6), 2000)!;
    expect(correctReps(id, 0)).toBe('deleted');
    expect(getSession(id)).toBeNull();
  });
});

describe('personal bests and deleting', () => {
  test('a set is compared only with the sets before it', () => {
    deleteAllSessions();
    const a = saveSession(set(10), 10_000)!;
    const b = saveSession(set(15), 20_000)!;
    expect(bestBefore('pushup', a)).toBeNull();
    expect(bestBefore('pushup', b)).toBe(10);
  });

  test('a best is at the same level, as the camera counted, and never a screen test', () => {
    deleteAllSessions();
    const at = (reps: number, difficulty: string, extra: object = {}) => ({ ...set(reps), difficulty, ...extra }) as SessionSummary;
    saveSession(at(30, 'easy'), 10_000);
    saveSession(at(40, 'medium', { screenTest: true }), 11_000);
    const fixed = saveSession(at(12, 'medium'), 12_000)!;
    // Fixed by hand from 12 to 25: the camera's 12 stay the best.
    expect(correctReps(fixed, 25)).toBe('saved');
    const last = saveSession(at(14, 'medium'), 13_000)!;
    expect(bestFor('pushup', 'medium')).toBe(14);
    expect(bestFor('pushup', 'easy')).toBe(30);
    expect(bestFor('pushup', 'hard')).toBeNull();
    // Easy's 30 doesn't stand in the way of a Medium best.
    expect(bestBefore('pushup', last)).toBe(12);
  });

  test('delete all clears every set', () => {
    saveSession(set(3), 30_000);
    expect(countSessions()).toBeGreaterThan(0);
    expect(deleteAllSessions()).toBe(true);
    expect(countSessions()).toBe(0);
  });
});

describe('streak days and first sets', () => {
  test('one entry per active day, oldest first, and the first set of an exercise', () => {
    deleteAllSessions();
    const day = (d: number, h: number) => new Date(2026, 9, d, h).getTime();
    saveSession(set(5), day(3, 9));
    saveSession(set(6), day(3, 18));
    saveSession(set(7), day(5, 7));
    expect(activeDays()).toEqual([day(3, 9), day(5, 7)]);
    expect(firstSessionAt('pushup')).toBe(day(3, 9));
    expect(firstSessionAt('pullup')).toBeNull();
  });
});

describe('the ghost made from a set', () => {
  const ghostOf = (sessionId: string, totalReps: number): GhostTrack => ({
    v: 1,
    exercise: 'pushup',
    level: 'medium',
    sessionId,
    savedAt: 0,
    activeMs: 30_000,
    reps: Array.from({ length: totalReps }, (_, i) => (i + 1) * 2000),
    hold: [],
    totalReps,
    heldMs: 0,
    chain: 'side',
    aspect: 16 / 9,
    frames: [],
  });

  test('goes when that set is fixed by hand: its rep times no longer match the count', () => {
    const id = saveSession(set(12), 1000)!;
    offerGhost(ghostOf(id, 12));
    expect(getGhost('pushup', 'medium')?.sessionId).toBe(id);
    correctReps(id, 11);
    expect(getGhost('pushup', 'medium')).toBeNull();
  });

  test('goes when that set is deleted, and stays when another set is', () => {
    const keep = saveSession(set(3), 1000)!;
    const id = saveSession(set(12), 2000)!;
    offerGhost(ghostOf(id, 12));
    deleteSession(keep);
    expect(getGhost('pushup', 'medium')?.sessionId).toBe(id);
    deleteSession(id);
    expect(getGhost('pushup', 'medium')).toBeNull();
  });

  test('all ghosts go with "Delete my workout data"', () => {
    const id = saveSession(set(12), 1000)!;
    offerGhost(ghostOf(id, 12));
    deleteAllSessions();
    expect(getGhost('pushup', 'medium')).toBeNull();
  });
});
