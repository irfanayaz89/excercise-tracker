/// <reference types="jest" />
/**
 * Proof cards say only what the camera can stand behind: which sets can be one, which facts each
 * shows, and when it may call itself verified.
 */
import type { SessionSummary } from '@/engine/session';
import { proofBlock, proofOf } from '../proof';

const set = (o: Partial<SessionSummary> = {}): SessionSummary =>
  ({
    exercise: 'pushup',
    difficulty: 'medium',
    startedAt: 0,
    endedAt: 40_000,
    activeMs: 30_000,
    endReason: 'user',
    reps: [],
    misses: [],
    totalReps: 12,
    cleanReps: 10,
    faultCounts: {},
    missCounts: {},
    avgRepMs: 2000,
    avgScore: 90,
    bestCleanStreak: 8,
    pauses: 0,
    realCheck: true,
    ...o,
  }) as SessionSummary;
const ok = { saved: true, demo: false };
const texts = (s: SessionSummary) => proofOf(s).facts.map((f) => `${f.ok ? '+' : '-'} ${f.text}`);

describe('which sets can be a proof card', () => {
  it('a saved, real set with something counted', () => {
    expect(proofBlock(set(), ok)).toEqual({ ok: true });
  });

  it('never a demo, an unsaved set, a screen test, a backflip, or an empty set', () => {
    expect(proofBlock(set(), { saved: true, demo: true }).ok).toBe(false);
    expect(proofBlock(set(), { saved: false, demo: false }).ok).toBe(false);
    expect(proofBlock(set({ screenTest: true }), ok).ok).toBe(false);
    expect(proofBlock(set({ exercise: 'backflip' }), ok)).toEqual({ ok: false, reason: 'Backflips aren’t shared as proof cards.' });
    expect(proofBlock(set({ totalReps: 0, cleanReps: 0 }), ok).ok).toBe(false);
    expect(proofBlock(set({ exercise: 'plank', totalReps: 0, hold: { goodMs: 800 } as never }), ok).ok).toBe(false);
    expect(proofBlock(set({ exercise: 'plank', totalReps: 0, hold: { goodMs: 30_000 } as never }), ok).ok).toBe(true);
  });
});

describe('what the card says', () => {
  it('verified: counted by the camera, form checked, real-person check on and never tripped', () => {
    const p = proofOf(set());
    expect(p.verified).toBe(true);
    expect(texts(set())).toEqual(['+ Counted by the camera, rep by rep', '+ Form checked on Medium', '+ Real-person check on']);
  });

  it('a count fixed by hand says so, with what the camera counted, and is not verified', () => {
    const s = set({ totalReps: 14, counted: { total: 12, clean: 10 } });
    expect(texts(s)[0]).toBe('- Count fixed by hand (the camera counted 12)');
    expect(proofOf(s).verified).toBe(false);
  });

  it('Easy is counted without form checks: said plainly, not verified', () => {
    const s = set({ difficulty: 'easy', kneesAllowed: true });
    expect(texts(s)).toContain('- Easy: counted without form checks');
    // Easy always allows knees: no second line about it.
    expect(texts(s).some((t) => t.includes('Knee'))).toBe(false);
    expect(proofOf(s).verified).toBe(false);
  });

  it('knee push-ups allowed on Medium: said, not verified', () => {
    const s = set({ kneesAllowed: true });
    expect(texts(s)).toContain('- Knee push-ups allowed');
    expect(proofOf(s).verified).toBe(false);
  });

  it('the real-person check: off, tripped, or unknown on an older set', () => {
    expect(texts(set({ realCheck: false }))).toContain('- Real-person check off');
    expect(texts(set({ realityFlags: 2 }))).toContain('- Paused 2 times: it looked like a screen');
    expect(texts(set({ realityFlags: 1 }))).toContain('- Paused once: it looked like a screen');
    const old = set({ realCheck: undefined });
    expect(texts(old).some((t) => t.includes('Real-person'))).toBe(false);
    expect(proofOf(old).verified).toBe(false);
    expect(proofOf(set({ realityFlags: 1 })).verified).toBe(false);
  });

  it('a plank is timed, not counted', () => {
    const s = set({ exercise: 'plank', difficulty: 'hard', totalReps: 0, hold: { goodMs: 60_000 } as never });
    expect(texts(s)).toEqual(['+ Timed by the camera, second by second', '+ Form checked on Hard', '+ Real-person check on']);
    expect(proofOf(s).verified).toBe(true);
  });
});

describe('the real-person check on Android', () => {
  it('says it is a motion test with no depth', () => {
    const s = { exercise: 'pushup', totalReps: 10, cleanReps: 10, difficulty: 'medium', realCheck: true } as unknown as Parameters<typeof proofOf>[0];
    expect(proofOf(s, 'android').facts.map((f) => f.text)).toContain('Real-person check on: motion test (no depth)');
    expect(proofOf(s, 'ios').facts.map((f) => f.text)).toContain('Real-person check on');
  });
});
