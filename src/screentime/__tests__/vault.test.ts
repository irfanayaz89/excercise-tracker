/// <reference types="jest" />
/**
 * The Vault: a timed focus for work. It locks like any focus, keeps Strict, and its history
 * remembers it was a vault.
 */
import { endFocus, FOCUS_MAX_MIN, settleFocus, startFocus, startVault, VAULT_MINUTES } from '../focus';
import { HOUR, london, MIN, rules, T } from './helpers';

const NOON = T(london, '2026-11-18 12:00');
const standard = rules({ dailyLimitMin: 60 });
const strict = rules({ dailyLimitMin: 60, strictness: 'strict', strictUntil: NOON + 7 * 24 * HOUR });

describe('starting a vault', () => {
  it('is a timed focus of the chosen length, marked as a vault', () => {
    for (const m of VAULT_MINUTES) {
      expect(startVault(standard, null, m, NOON)).toEqual({
        kind: 'timed',
        startedAt: NOON,
        until: NOON + m * MIN,
        strict: false,
        blockAll: false,
        vault: true,
      });
    }
  });

  it('is never longer than any focus may be', () => {
    expect(startVault(standard, null, 9999, NOON).until).toBe(NOON + FOCUS_MAX_MIN * MIN);
  });

  it('keeps Strict', () => {
    expect(startVault(strict, null, 25, NOON).strict).toBe(true);
  });

  it('only ever extends a focus that is already running, and marks it a vault', () => {
    const workout = startFocus(standard, null, 60, NOON);
    const v = startVault(standard, workout, 25, NOON + 10 * MIN);
    expect(v).toMatchObject({ startedAt: NOON, until: NOON + 60 * MIN, vault: true });
    expect(startVault(standard, startVault(standard, null, 25, NOON), 50, NOON + 20 * MIN).until).toBe(NOON + 70 * MIN);
  });
});

describe('ending a vault', () => {
  const v = startVault(standard, null, 25, NOON);

  it('can be ended by hand outside Strict, and the record says it was a vault', () => {
    const res = endFocus(v, 'manual', NOON + 10 * MIN);
    expect(res).toEqual({ ended: true, focus: null, record: { from: NOON, to: NOON + 10 * MIN, outcome: 'ended', vault: true } });
  });

  it("can't be ended early in Strict", () => {
    expect(endFocus(startVault(strict, null, 25, NOON), 'manual', NOON + 5 * MIN)).toMatchObject({ ended: false, why: 'strict' });
  });

  it('a finished vault goes into history as a vault', () => {
    expect(settleFocus(v, NOON + 25 * MIN).record).toEqual({ from: NOON, to: NOON + 25 * MIN, outcome: 'expired', vault: true });
  });

  it('a workout focus stays unmarked', () => {
    expect(settleFocus(startFocus(standard, null, 30, NOON), NOON + 30 * MIN).record).toEqual({
      from: NOON,
      to: NOON + 30 * MIN,
      outcome: 'expired',
    });
  });
});
