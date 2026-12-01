import { confirmRotationOff, rotationRecentlyConfirmed } from '../rotationCheck';

describe('rotation lock confirmation', () => {
  it('is not confirmed until the user says so', () => {
    expect(rotationRecentlyConfirmed(1_000)).toBe(false);
  });

  it('skips the reminder for 15 minutes after a confirmation, then asks again', () => {
    const t = 10_000_000;
    confirmRotationOff(t);
    expect(rotationRecentlyConfirmed(t + 60_000)).toBe(true);
    expect(rotationRecentlyConfirmed(t + 14 * 60_000)).toBe(true);
    expect(rotationRecentlyConfirmed(t + 15 * 60_000)).toBe(false);
  });
});
