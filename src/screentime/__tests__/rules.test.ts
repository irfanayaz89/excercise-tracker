/// <reference types="jest" />
/**
 * Rules: loading safely, validating lock times, telling tightening from
 * loosening, and how each strictness level treats a change (plan §2, §3).
 */
import {
  applyPending,
  cancelPending,
  clearOldSkips,
  coreOf,
  DEFAULT_RULES,
  describeLock,
  endStrictEarly,
  effectiveStrictness,
  lockProblem,
  loosens,
  MAX_APPS,
  MAX_LOCK_TIMES,
  normalizeRules,
  phoneOffSwitch,
  requestChange,
  skipNext,
  startStrict,
  STRICT_EARLY_TEXT,
  strictOffPe,
  STRICT_OFF_PUSHUPS,
  STRICT_WAIT_MS,
  strictActive,
  turnOnRules,
} from '../rules';
import { formatDate } from '../summary';
import type { RulesCore, ScreenTimeRules } from '../types';
import { HOUR, lock, london, MIN, rules, show, T } from './helpers';

const NOW = T(london, '2026-11-18 12:00'); // a Wednesday
const DAY = 24 * HOUR;
const change = (r: ScreenTimeRules, f: (c: RulesCore) => RulesCore) => f(coreOf(r));

describe('loading rules', () => {
  it('nothing saved, garbage or a different type: safe defaults (Standard, never off)', () => {
    for (const raw of [undefined, null, 'x', 42, [], { strictness: 'chaos' }]) {
      const r = normalizeRules(raw);
      expect(r.strictness).toBe('standard');
      expect(r.version).toBe(1);
      expect(r.pending).toBeNull();
    }
    expect(normalizeRules(undefined)).toEqual(DEFAULT_RULES);
  });

  it('keeps valid parts and drops broken ones', () => {
    const r = normalizeRules({
      blocked: { apps: ['a', 'a', '', 7, 'b'], categories: 'social', domains: ['x.com'] },
      dailyLimitMin: -5,
      lockTimes: [
        lock({ id: 'ok' }),
        { id: 'bad-time', days: [1], start: '25:00', end: '07:00' },
        { id: 'no-days', days: [], start: '22:00', end: '07:00' },
        { id: 'short', days: [1], start: '10:00', end: '10:10' },
        { days: [1], start: '10:00', end: '12:00' },
        { id: 'weird-days', days: [1, 1, 9, -1, 3], start: '10:00', end: '12:00', name: '  ' },
      ],
      earning: { dailyCapMin: 9999, rates: { pushup: { perCleanRep: -1 } } },
      strictness: 'strict',
      strictUntil: 'soon',
    });
    expect(r.blocked).toEqual({ apps: ['a', 'b'], categories: [], domains: ['x.com'] });
    expect(r.dailyLimitMin).toBe(DEFAULT_RULES.dailyLimitMin);
    expect(r.lockTimes.map((l) => l.id)).toEqual(['ok', 'weird-days']);
    expect(r.lockTimes[1].days).toEqual([1, 3]);
    expect(r.lockTimes[1].name).toBe('Lock time');
    expect(r.earning.dailyCapMin).toBe(DEFAULT_RULES.earning.dailyCapMin);
    expect(r.earning.rates.pushup.perCleanRep).toBe(1);
    expect(r.strictUntil).toBeNull();
  });

  it('earning saved before the ladder starts on the ladder (15 push-ups for 30 min, 1 h 30 min most)', () => {
    const r = normalizeRules({ earning: { dailyCapMin: 60, fullRateMin: 30, milestoneMin: 5 } });
    expect(r.earning).toMatchObject({ dailyCapMin: 90, firstStepPe: 15, stepMin: 30 });
  });

  it('a step is 15 or 30 min; steps of an hour from older builds become 30 min', () => {
    expect(normalizeRules({ earning: { firstStepPe: 15, stepMin: 15 } }).earning.stepMin).toBe(15);
    expect(normalizeRules({ earning: { firstStepPe: 15, stepMin: 30 } }).earning.stepMin).toBe(30);
    expect(normalizeRules({ earning: { firstStepPe: 10, stepMin: 60 } }).earning.stepMin).toBe(30);
    expect(normalizeRules({ earning: { firstStepPe: 10, stepMin: 45 } }).earning.stepMin).toBe(30);
    expect(normalizeRules({ earning: { firstStepPe: 10 } }).earning.stepMin).toBe(30);
  });

  it('the day’s most is kept in whole steps, between one step and 2 h', () => {
    expect(normalizeRules({ earning: { firstStepPe: 15, dailyCapMin: 120 } }).earning.dailyCapMin).toBe(120);
    expect(normalizeRules({ earning: { firstStepPe: 15, dailyCapMin: 100 } }).earning.dailyCapMin).toBe(90);
    expect(normalizeRules({ earning: { firstStepPe: 15, dailyCapMin: 30 } }).earning.dailyCapMin).toBe(30);
    // Out of range (less than a step, or more than 2 h, like an older 4 h most): the default 1 h 30 min.
    expect(normalizeRules({ earning: { firstStepPe: 15, dailyCapMin: 20 } }).earning.dailyCapMin).toBe(90);
    expect(normalizeRules({ earning: { firstStepPe: 10, dailyCapMin: 240 } }).earning.dailyCapMin).toBe(90);
    expect(normalizeRules({ earning: { firstStepPe: 15, dailyCapMin: 999 } }).earning.dailyCapMin).toBe(90);
    // With 15 min steps the most rounds to whole quarter hours.
    expect(normalizeRules({ earning: { firstStepPe: 15, stepMin: 15, dailyCapMin: 50 } }).earning.dailyCapMin).toBe(45);
    expect(normalizeRules({ earning: { firstStepPe: 15, stepMin: 15, dailyCapMin: 15 } }).earning.dailyCapMin).toBe(15);
    expect(normalizeRules({ earning: { firstStepPe: 0 } }).earning.firstStepPe).toBe(15);
  });

  it('caps lock times and apps at the platform limits', () => {
    const r = normalizeRules({
      blocked: { apps: Array.from({ length: 80 }, (_, i) => `app${i}`) },
      lockTimes: Array.from({ length: 12 }, (_, i) => lock({ id: `l${i}` })),
    });
    // Apple's 50-app limit is enforced by the iPhone pickers (selectionProblem), not by storage:
    // Android has no such limit.
    expect(r.blocked.apps).toHaveLength(80);
    expect(MAX_APPS).toBe(50);
    expect(r.lockTimes).toHaveLength(MAX_LOCK_TIMES);
  });

  it('"no daily limit" survives a save and load; a missing one gets the default', () => {
    expect(normalizeRules({ dailyLimitMin: null }).dailyLimitMin).toBeNull();
    expect(normalizeRules({}).dailyLimitMin).toBe(60);
  });

  it('a waiting change survives a save and load', () => {
    const r = normalizeRules({ pending: { effectiveAt: NOW + HOUR, next: { dailyLimitMin: 90 } } });
    expect(r.pending?.effectiveAt).toBe(NOW + HOUR);
    expect(r.pending?.next.dailyLimitMin).toBe(90);
  });
});

describe('lock-time validation and wording', () => {
  it('needs days, valid times and at least 15 minutes', () => {
    expect(lockProblem(lock())).toBeNull();
    expect(lockProblem(lock({ days: [] }))).toBe('no-days');
    expect(lockProblem(lock({ start: '9am' }))).toBe('bad-time');
    expect(lockProblem(lock({ start: '09:00', end: '09:00' }))).toBe('bad-time');
    expect(lockProblem(lock({ start: '09:00', end: '09:14' }))).toBe('too-short');
    expect(lockProblem(lock({ start: '23:50', end: '00:05' }))).toBeNull();
  });

  it('describes lock times plainly', () => {
    expect(describeLock(lock())).toBe('Every night 22:00–07:00');
    expect(describeLock(lock({ start: '06:00', end: '09:00' }))).toBe('Every day 06:00–09:00');
    expect(describeLock(lock({ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }))).toBe('Mon–Fri 09:00–17:00');
    expect(describeLock(lock({ days: [6, 0], start: '10:00', end: '12:00' }))).toBe('Weekends 10:00–12:00');
    expect(describeLock(lock({ days: [1, 3], start: '18:00', end: '20:00' }))).toBe('Mon, Wed 18:00–20:00');
  });
});

describe('tightening or loosening?', () => {
  const base = coreOf(rules({ lockTimes: [lock({ id: 's', start: '22:00', end: '07:00' })] }));
  const withLock = (f: (l: RulesCore['lockTimes'][number]) => RulesCore['lockTimes'][number]) => ({
    ...base,
    lockTimes: base.lockTimes.map(f),
  });

  it.each([
    ['adding a blocked app', { ...base, blocked: { ...base.blocked, apps: [...base.blocked.apps, 'x'] } }],
    ['a lower daily limit', { ...base, dailyLimitMin: 30 }],
    ['a longer lock time', withLock((l) => ({ ...l, start: '21:00' }))],
    ['a new lock time', { ...base, lockTimes: [...base.lockTimes, lock({ id: 'w', start: '09:00', end: '17:00', days: [1] })] }],
    ['turning earning off during a lock (earnable → not)', withLock((l) => ({ ...l, earnable: false }))],
    ['a stricter level', { ...base, strictness: 'strict' as const }],
    ['a lower earning cap', { ...base, earning: { ...base.earning, dailyCapMin: 60 } }],
    ['shorter steps (30 min to 15)', { ...base, earning: { ...base.earning, stepMin: 15 } }],
    ['no change at all', base],
  ])('%s tightens', (_n, next) => expect(loosens(base, next as RulesCore)).toBe(false));

  it.each([
    ['removing a blocked app', { ...base, blocked: { ...base.blocked, apps: ['insta'] } }],
    ['allowing an app', { ...base, allowed: { apps: ['insta'], categories: [], domains: [] } }],
    ['a higher daily limit', { ...base, dailyLimitMin: 90 }],
    ['no daily limit', { ...base, dailyLimitMin: null }],
    ['a shorter lock time', withLock((l) => ({ ...l, end: '06:00' }))],
    ['moving a lock time', withLock((l) => ({ ...l, start: '23:00', end: '08:00' }))],
    ['fewer days', withLock((l) => ({ ...l, days: [1, 2, 3, 4, 5] }))],
    ['switching a lock off', withLock((l) => ({ ...l, enabled: false }))],
    ['deleting a lock time', { ...base, lockTimes: [] }],
    ['allowing earning during a lock', withLock((l) => ({ ...l, earnable: true }))],
    ['a weaker level', { ...base, strictness: 'nudge' as const }],
    [
      'a higher earning rate',
      { ...base, earning: { ...base.earning, rates: { ...base.earning.rates, pushup: { perCleanRep: 2, perFlaggedRep: 1 } } } },
    ],
    ['a cheaper first step', { ...base, earning: { ...base.earning, firstStepPe: 5 } }],
    ['a higher earning cap', { ...base, earning: { ...base.earning, dailyCapMin: base.earning.dailyCapMin + 30 } }],
    ['a mixed change (lower limit but shorter lock)', { ...withLock((l) => ({ ...l, end: '06:00' })), dailyLimitMin: 30 }],
  ])('%s loosens', (_n, next) => expect(loosens(base, next as RulesCore)).toBe(true));

  it('own-app lock times: removing one of its apps loosens, adding one tightens', () => {
    const own = coreOf(rules({ lockTimes: [lock({ id: 'o', apps: { apps: ['yt'], categories: [], domains: [] } })] }));
    const add = { ...own, lockTimes: own.lockTimes.map((l) => ({ ...l, apps: { apps: ['yt', 'netflix'], categories: [], domains: [] } })) };
    const drop = { ...own, lockTimes: own.lockTimes.map((l) => ({ ...l, apps: { apps: [], categories: [], domains: [] } })) };
    expect(loosens(own, add)).toBe(false);
    expect(loosens(own, drop)).toBe(true);
  });
});

describe('changes by strictness', () => {
  it('Nudge: everything applies at once', () => {
    const r = rules({ strictness: 'nudge' });
    const res = requestChange(
      london,
      r,
      change(r, (c) => ({ ...c, dailyLimitMin: 180 })),
      NOW,
    );
    expect(res.result).toBe('applied');
    expect(res.rules.dailyLimitMin).toBe(180);
  });

  it('Standard: tightening applies now, loosening waits for midnight', () => {
    const r = rules({ strictness: 'standard', dailyLimitMin: 60 });
    expect(
      requestChange(
        london,
        r,
        change(r, (c) => ({ ...c, dailyLimitMin: 30 })),
        NOW,
      ),
    ).toMatchObject({ result: 'applied' });
    const res = requestChange(
      london,
      r,
      change(r, (c) => ({ ...c, dailyLimitMin: 120 })),
      NOW,
    );
    expect(res.result).toBe('scheduled');
    if (res.result !== 'scheduled') return;
    expect(show(london, res.effectiveAt)).toBe('2026-11-19 00:00');
    expect(res.rules.dailyLimitMin).toBe(60);
    expect(applyPending(res.rules, res.effectiveAt - 1).dailyLimitMin).toBe(60);
    const later = applyPending(res.rules, res.effectiveAt);
    expect(later.dailyLimitMin).toBe(120);
    expect(later.pending).toBeNull();
  });

  it('a tightening change cancels a waiting loosening (it could otherwise undo it)', () => {
    const r = rules({ strictness: 'standard', dailyLimitMin: 60 });
    const waiting = requestChange(
      london,
      r,
      change(r, (c) => ({ ...c, dailyLimitMin: 120 })),
      NOW,
    ).rules;
    const res = requestChange(
      london,
      waiting,
      change(waiting, (c) => ({ ...c, lockTimes: [lock({ id: 'new' })] })),
      NOW,
    );
    expect(res).toMatchObject({ result: 'applied', cancelledPending: true });
    expect(res.rules.pending).toBeNull();
    expect(applyPending(res.rules, NOW + 2 * DAY).dailyLimitMin).toBe(60);
  });

  it('cancelling a waiting change is always allowed', () => {
    const r = rules({ pending: { effectiveAt: NOW + HOUR, next: coreOf(rules({ dailyLimitMin: 200 })) } });
    expect(cancelPending(r).pending).toBeNull();
  });

  describe('Strict', () => {
    const sleep = lock({ id: 'sleep', start: '22:00', end: '07:00' });
    const strict = startStrict(rules({ lockTimes: [sleep] }), NOW, 7);

    it('runs for the days chosen, then behaves as Standard', () => {
      expect(strictActive(strict, NOW)).toBe(true);
      expect(strict.strictUntil).toBe(NOW + 7 * DAY);
      expect(effectiveStrictness(strict, NOW + 7 * DAY)).toBe('standard');
      // The period is clamped to 1–30 days, and restarting never shortens it.
      expect(startStrict(rules(), NOW, 0).strictUntil).toBe(NOW + DAY);
      expect(startStrict(rules(), NOW, 99).strictUntil).toBe(NOW + 30 * DAY);
      expect(startStrict(strict, NOW, 1).strictUntil).toBe(NOW + 7 * DAY);
    });

    it('switching to Strict as an ordinary change gets a one-week period', () => {
      const r = rules();
      const res = requestChange(
        london,
        r,
        change(r, (c) => ({ ...c, strictness: 'strict' })),
        NOW,
      );
      expect(res.result).toBe('applied');
      expect(res.rules.strictUntil).toBe(NOW + 7 * DAY);
    });

    it('blocked apps can only be added', () => {
      expect(
        requestChange(
          london,
          strict,
          change(strict, (c) => ({ ...c, blocked: { ...c.blocked, apps: ['insta'] } })),
          NOW,
        ),
      ).toMatchObject({
        result: 'refused',
        reason: 'strict-remove-apps',
      });
      expect(
        requestChange(
          london,
          strict,
          change(strict, (c) => ({ ...c, blocked: { ...c.blocked, apps: [...c.blocked.apps, 'yt'] } })),
          NOW,
        ).result,
      ).toBe('applied');
    });

    it('a running lock time cannot be shortened, switched off, deleted, skipped or made earnable', () => {
      const night = T(london, '2026-11-18 23:00');
      const edits: [string, (c: RulesCore) => RulesCore][] = [
        ['shortened', (c) => ({ ...c, lockTimes: c.lockTimes.map((l) => ({ ...l, end: '05:00' })) })],
        ['switched off', (c) => ({ ...c, lockTimes: c.lockTimes.map((l) => ({ ...l, enabled: false })) })],
        ['deleted', (c) => ({ ...c, lockTimes: [] })],
        ['made earnable', (c) => ({ ...c, lockTimes: c.lockTimes.map((l) => ({ ...l, earnable: true })) })],
      ];
      for (const [, f] of edits)
        expect(requestChange(london, strict, change(strict, f), night)).toMatchObject({ result: 'refused', reason: 'strict-running-lock' });
      // "Skip next" leaves the running lock alone: it skips the first one after the 24-hour wait (Friday's).
      const skip = skipNext(london, strict, 'sleep', night);
      expect(skip.result).toBe('scheduled');
      if (skip.result === 'scheduled') expect(skip.rules.pending?.next.lockTimes[0].skipDate).toBe('2026-11-20');
    });

    it('outside the lock time, loosening it waits 24 hours', () => {
      const res = requestChange(
        london,
        strict,
        change(strict, (c) => ({ ...c, lockTimes: c.lockTimes.map((l) => ({ ...l, end: '05:00' })) })),
        NOW,
      );
      expect(res.result).toBe('scheduled');
      if (res.result === 'scheduled') expect(res.effectiveAt).toBe(NOW + DAY);
    });

    it('turning Strict off early: refused as a change; costs 100 verified push-ups, or waits 24 h', () => {
      expect(
        requestChange(
          london,
          strict,
          change(strict, (c) => ({ ...c, strictness: 'standard' })),
          NOW,
        ),
      ).toMatchObject({
        result: 'refused',
        reason: 'strict-off-early',
      });
      const waiting = endStrictEarly(strict, NOW, STRICT_OFF_PUSHUPS - 1);
      expect(waiting.result).toBe('scheduled');
      expect(strictActive(waiting.rules, NOW + DAY - 1)).toBe(true);
      expect(applyPending(waiting.rules, NOW + DAY).strictness).toBe('standard');
      const earned = endStrictEarly(strict, NOW, STRICT_OFF_PUSHUPS);
      expect(earned.result).toBe('applied');
      expect(earned.rules.strictness).toBe('standard');
      expect(earned.rules.strictUntil).toBeNull();
    });

    it('after the period ends, changes follow Standard', () => {
      const after = NOW + 8 * DAY;
      const res = requestChange(
        london,
        strict,
        change(strict, (c) => ({ ...c, strictness: 'nudge' })),
        after,
      );
      expect(res.result).toBe('scheduled');
    });
  });

  it('invalid lock times are refused, not saved', () => {
    const r = rules();
    expect(
      requestChange(
        london,
        r,
        change(r, (c) => ({ ...c, lockTimes: [lock({ start: '10:00', end: '10:05' })] })),
        NOW,
      ),
    ).toMatchObject({
      result: 'refused',
      reason: 'invalid',
    });
    expect(
      requestChange(
        london,
        r,
        change(r, (c) => ({ ...c, lockTimes: Array.from({ length: 9 }, (_, i) => lock({ id: `x${i}` })) })),
        NOW,
      ).result,
    ).toBe('refused');
  });
});

describe('skipping a lock time', () => {
  const sleep = lock({ id: 'sleep' });

  it('Nudge skips at once; Standard skips from tomorrow (the skip itself is loosening)', () => {
    const nudge = rules({ strictness: 'nudge', lockTimes: [sleep] });
    const n = skipNext(london, nudge, 'sleep', NOW);
    expect(n.result).toBe('applied');
    expect(n.rules.lockTimes[0].skipDate).toBe('2026-11-18');
    const std = skipNext(london, rules({ lockTimes: [sleep] }), 'sleep', NOW);
    expect(std.result).toBe('scheduled');
    // Standard: tonight's starts before the skip applies (midnight), so it's tomorrow night's that's skipped.
    if (std.result === 'scheduled') expect(std.rules.pending?.next.lockTimes[0].skipDate).toBe('2026-11-19');
  });

  it('Strict skips the first occurrence after its 24-hour wait', () => {
    const strict = rules({ strictness: 'strict', strictUntil: NOW + 7 * 86_400_000, lockTimes: [sleep] });
    const res = skipNext(london, strict, 'sleep', NOW);
    expect(res.result).toBe('scheduled');
    if (res.result === 'scheduled') expect(res.rules.pending?.next.lockTimes[0].skipDate).toBe('2026-11-19');
  });

  it('skipping while running skips the running one (started yesterday)', () => {
    const n = skipNext(london, rules({ strictness: 'nudge', lockTimes: [sleep] }), 'sleep', T(london, '2026-11-18 05:00'));
    expect(n.rules.lockTimes[0].skipDate).toBe('2026-11-17');
  });

  it('old skips are cleared', () => {
    const r = rules({
      lockTimes: [
        { ...sleep, skipDate: '2026-11-10' },
        { ...sleep, id: 'b', skipDate: '2026-11-17' },
      ],
    });
    const c = clearOldSkips(london, r, NOW);
    expect(c.lockTimes[0].skipDate).toBeNull();
    expect(c.lockTimes[1].skipDate).toBe('2026-11-17');
    expect(clearOldSkips(london, c, NOW)).toBe(c);
  });

  it('an unknown lock id is refused', () => {
    expect(skipNext(london, rules(), 'nope', NOW).result).toBe('refused');
  });
});

it('one minute is one minute', () => expect(MIN).toBe(60_000));

describe('telling people how Strict ends', () => {
  it('names both ways out, matching the real rule', () => {
    expect(STRICT_EARLY_TEXT).toContain(`worth ${STRICT_OFF_PUSHUPS} push-ups (any exercise counts)`);
    expect(STRICT_WAIT_MS).toBe(24 * HOUR);
    expect(STRICT_EARLY_TEXT).toContain('24-hour wait');
  });

  it("points to the phone's own off switch on each platform", () => {
    expect(phoneOffSwitch('ios')).toMatch(/Screen Time access in Settings/);
    expect(phoneOffSwitch('ios')).toMatch(/delete the app/);
    expect(phoneOffSwitch('android')).toMatch(/Usage access in Settings/);
    expect(phoneOffSwitch('android')).toMatch(/uninstall/);
  });

  it('the wait really ends Strict without any push-ups', () => {
    const r = startStrict(rules(), NOW, 7);
    const asked = endStrictEarly(r, NOW + HOUR, 0);
    expect(asked.result).toBe('scheduled');
    const later = applyPending(asked.rules, NOW + HOUR + STRICT_WAIT_MS);
    expect(effectiveStrictness(later, NOW + HOUR + STRICT_WAIT_MS)).not.toBe('strict');
  });
});

describe('turning on from setup', () => {
  it('starts Strict for 7 days only after a yes on the confirm sheet', () => {
    const r = turnOnRules(rules({ strictness: 'strict' }), NOW, true);
    expect(strictActive(r, NOW)).toBe(true);
    expect(r.strictUntil).toBe(NOW + 7 * DAY);
  });

  it('a 3-day try ends after 3 days', () => {
    expect(turnOnRules(rules({ strictness: 'strict' }), NOW, true, 3).strictUntil).toBe(NOW + 3 * DAY);
  });

  it('without Strict keeps the plan but steps down to Standard', () => {
    const plan = rules({ strictness: 'strict', dailyLimitMin: 30 });
    const r = turnOnRules(plan, NOW, false);
    expect(r.strictness).toBe('standard');
    expect(r.strictUntil).toBeNull();
    expect(strictActive(r, NOW)).toBe(false);
    expect(r.dailyLimitMin).toBe(30);
    expect(r.blocked).toEqual(plan.blocked);
  });

  it('leaves Nudge and Standard as they are, whatever the answer', () => {
    for (const s of ['nudge', 'standard'] as const) {
      expect(turnOnRules(rules({ strictness: s }), NOW, true).strictness).toBe(s);
      expect(turnOnRules(rules({ strictness: s }), NOW, false).strictness).toBe(s);
    }
  });

  it('names the end day the sheet shows', () => {
    const r = turnOnRules(rules({ strictness: 'strict' }), NOW, true);
    expect(formatDate(london, r.strictUntil!)).toBe('Wed 25 Nov');
    expect(formatDate(london, T(london, '2026-12-24 09:00'))).toBe('Thu 24 Dec');
  });
});

describe('ending Strict early with any exercise', () => {
  const set = (exercise: Parameters<typeof strictOffPe>[0][number]['exercise'], cleanReps: number, holdMs = 0) => ({ exercise, cleanReps, holdMs });

  it('counts clean reps and good-form seconds at the standard rates', () => {
    expect(strictOffPe([set('pushup', 40)])).toBe(40);
    // 50 squats are 30 push-ups, 10 pull-ups 25, a 1-minute plank 10.
    expect(strictOffPe([set('squat', 50), set('pullup', 10), set('plank', 0, 60_000)])).toBe(65);
    expect(strictOffPe([set('sidePlank', 0, 30_000), set('crunch', 25)])).toBe(15);
  });

  it('a wrist-friendly route reaches 100: squats and a plank', () => {
    expect(strictOffPe([set('squat', 100), set('plank', 0, 4 * 60_000)])).toBeGreaterThanOrEqual(STRICT_OFF_PUSHUPS);
  });

  it('backflips and nonsense count for nothing', () => {
    expect(strictOffPe([set('backflip', 20), set('pushup', -5), set('plank', 0, -1000)])).toBe(0);
  });
});
