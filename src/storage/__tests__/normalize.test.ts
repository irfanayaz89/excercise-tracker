/// <reference types="jest" />
/** Stored settings and profiles from older builds, or damaged ones, load sensibly. */
import { aimFor, normalizeProfile } from '../profile';
import { BACKFLIP_SAFETY_VERSION, normalizeSettings, targetFor } from '../settings';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

describe('intro answers in the profile', () => {
  test('older profiles get empty answers and the Steady plan', () => {
    const p = normalizeProfile({ aim: 'lose-fat', weightKg: 80 })!;
    expect(p).toMatchObject({ phoneHours: null, feel: [], bodyNow: null, bodyTarget: null, tier: 'steady' });
  });

  test('bad or out-of-range answers are dropped or bounded', () => {
    const p = normalizeProfile({ phoneHours: 40, feel: ['foggy', 'nope', 'foggy'], bodyNow: 'huge', bodyTarget: 'leaner', tier: 'x' })!;
    expect(p.phoneHours).toBe(16);
    expect(p.feel).toEqual(['foggy']);
    expect(p.bodyNow).toBeNull();
    expect(p.bodyTarget).toBe('leaner');
    expect(p.tier).toBe('steady');
  });

  test('a body direction picks the goal; none keeps it about screen time', () => {
    expect([aimFor('leaner'), aimFor('stronger'), aimFor('fitter'), aimFor('move'), aimFor(null)]).toEqual([
      'lose-fat',
      'get-stronger',
      'stay-active',
      'less-screen',
      'less-screen',
    ]);
  });
});

describe('targets per exercise', () => {
  test('older settings (one shared target) still give every exercise that target', () => {
    const s = normalizeSettings({ targetReps: 20, targetHoldSec: 60 });
    expect(targetFor(s, 'pushup')).toBe(20);
    expect(targetFor(s, 'crunch')).toBe(20);
    expect(targetFor(s, 'plank')).toBe(60);
  });

  test('each exercise keeps its own target, and bad values are dropped', () => {
    const s = normalizeSettings({ targetReps: 20, targets: { crunch: 50, pullup: 7.5, plank: 90, sidePlank: 'x' } });
    expect(targetFor(s, 'crunch')).toBe(50);
    // 7.5 isn't a whole number (dropped), and the shared 20 isn't a pull-up chip: pull-ups fall back to Open.
    expect(targetFor(s, 'pullup')).toBe(0);
    expect(targetFor(normalizeSettings({ targetReps: 10 }), 'pullup')).toBe(10);
    expect(targetFor(normalizeSettings({ targets: { pullup: 8 } }), 'pullup')).toBe(8);
    expect(targetFor(s, 'plank')).toBe(90);
    expect(s.targets).toEqual({ crunch: 50, plank: 90 });
  });

  test('a target can be any whole number up to the limit (a next step or a program sets them), holds in 5 s steps', () => {
    const s = normalizeSettings({ targets: { pushup: 12, pullup: 7, crunch: 999, plank: 50, sidePlank: 37, backflip: 11 } });
    expect(s.targets).toEqual({ pushup: 12, pullup: 7, plank: 50 });
    expect(normalizeSettings({ targets: { pushup: -3, plank: 5 } }).targets).toEqual({});
  });
});

describe('profile start date', () => {
  test('a damaged start date falls back to the first weigh-in, the same on every load', () => {
    const raw = { aim: 'lose-fat', weightKg: 90, startedAt: 'oops', log: [{ at: 1_700_000_000_000, kg: 92 }] };
    expect(normalizeProfile(raw)?.startedAt).toBe(1_700_000_000_000);
    expect(normalizeProfile(raw)?.startedAt).toBe(normalizeProfile(raw)?.startedAt);
  });
});

describe('backflip settings', () => {
  const on = { enabled: true, safetyAcceptedAt: 1_700_000_000_000, safetyVersion: BACKFLIP_SAFETY_VERSION, screenTest: false };

  test('off by default, and off without a confirmed safety check', () => {
    expect(normalizeSettings({}).backflip).toEqual({ enabled: false, safetyAcceptedAt: null, safetyVersion: 0, screenTest: false });
    expect(normalizeSettings({ backflip: { enabled: true } }).backflip.enabled).toBe(false);
    expect(normalizeSettings({ backflip: on }).backflip.enabled).toBe(true);
  });

  test('a safety check confirmed before the 18+ line has to be confirmed again', () => {
    const old = normalizeSettings({ backflip: { enabled: true, safetyAcceptedAt: 1_700_000_000_000, screenTest: false } }).backflip;
    expect(old.enabled).toBe(false);
    expect(old.safetyAcceptedAt).toBeNull();
  });

  test('a health answer that rules backflips out turns them off; a sore wrist does not', () => {
    expect(normalizeSettings({ backflip: on, safety: ['neck'] }).backflip.enabled).toBe(false);
    expect(normalizeSettings({ backflip: on, safety: ['back'] }).backflip.enabled).toBe(false);
    expect(normalizeSettings({ backflip: on, safety: ['wrist'] }).backflip.enabled).toBe(true);
  });

  test('backflips picked but turned off fall back to push-ups', () => {
    expect(normalizeSettings({ exercise: 'backflip' }).exercise).toBe('pushup');
    expect(normalizeSettings({ exercise: 'backflip', backflip: on }).exercise).toBe('backflip');
    expect(normalizeSettings({ exercise: 'backflip', backflip: on, safety: ['heart'] }).exercise).toBe('pushup');
  });

  test('backflip targets are their own small steps', () => {
    expect(targetFor(normalizeSettings({ targets: { backflip: 3 } }), 'backflip')).toBe(3);
    expect(targetFor(normalizeSettings({ targets: { backflip: 30 } }), 'backflip')).toBe(0);
  });
});
