/// <reference types="jest" />
import { clockDots, kindFor, phoneModel, rrect } from '../phoneModel';
import { parsePrefs, parseRun, timesText } from '../runs';

describe('the phone in dots', () => {
  it('draws the newest phone of the platform, a Galaxy when the maker is Samsung', () => {
    expect(kindFor('ios')).toBe('iphone');
    expect(kindFor('android', 'Google')).toBe('pixel');
    expect(kindFor('android', 'samsung')).toBe('galaxy');
    expect(kindFor('android', null)).toBe('pixel');
  });

  it('its rim starts at the top middle and runs clockwise, so the timer fills like a clock', () => {
    const r = rrect(150, 314, 36, 6.2);
    expect(r[0]).toBeCloseTo(0);
    expect(r[1]).toBeCloseTo(-157);
    // The next dots go right along the top edge.
    expect(r[2]).toBeGreaterThan(0);
    expect(r[3]).toBeCloseTo(-157);
  });

  it('each phone has its own camera and cut-out', () => {
    const [ip, px, gx] = (['iphone', 'pixel', 'galaxy'] as const).map(phoneModel);
    expect(ip.lensCentres.length / 2).toBe(3);
    expect(px.pill.length).toBeGreaterThan(0);
    expect(gx.lensCentres.length / 2).toBe(4);
    expect(gx.plate.length).toBe(0);
    for (const m of [ip, px, gx]) {
      expect(m.rim.length % 2).toBe(0);
      expect(m.rim.length / 2).toBeGreaterThan(100);
    }
  });

  it('the clock is centred and skips letters (AM/PM never reach it)', () => {
    const d = clockDots('10:00', 0, 3.5);
    const xs = d.filter((_, i) => i % 2 === 0);
    // "1" leaves its first column empty, so the lit dots sit one step right of the centred box.
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(3.5, 5);
    expect(clockDots('9:41 PM', 0, 3.5)).toEqual(clockDots('9:41', 0, 3.5));
  });
});

describe('a saved vault', () => {
  const at = 1_800_000_000_000;

  it('is read back as it was saved', () => {
    const run = { startedAt: at, until: at + 25 * 60_000, minutes: 25, pickups: 2, locked: true, faceUp: false };
    expect(parseRun(run)).toEqual(run);
  });

  it('a damaged or overlong one is dropped', () => {
    expect(parseRun(null)).toBeNull();
    expect(parseRun({ startedAt: at, until: at })).toBeNull();
    expect(parseRun({ startedAt: at, until: at + 5 * 60 * 60_000 })).toBeNull();
  });

  it('choices fall back to 25 min of Stream', () => {
    expect(parsePrefs({ minutes: 40, sound: 'whale', volume: 3 })).toEqual({ minutes: 25, sound: 'stream', volume: 0.6 });
    expect(parsePrefs({ minutes: 90, sound: 'bowls', volume: 0.2 })).toEqual({ minutes: 90, sound: 'bowls', volume: 0.2 });
  });

  it('says how often it was picked up in words', () => {
    expect([1, 2, 3].map(timesText)).toEqual(['once', 'twice', '3 times']);
  });
});
