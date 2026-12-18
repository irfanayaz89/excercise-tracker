/// <reference types="jest" />
import { downness, nextPose, POSE_HOLD_MS, POSE_START, type PoseState } from '../pose';

const feed = (zs: number[], stepMs = 100, start: PoseState = POSE_START) => {
  let s = start;
  zs.forEach((z, i) => (s = nextPose(s, downness(z), i * stepMs)));
  return s;
};

describe('face down', () => {
  // expo-sensors reports face down as +9.81 on iOS and on Android alike (checked on the Android
  // emulator with its accelerometer set face down, and in expo-sensors' native code for both).
  it('reads the screen axis the right way round', () => {
    expect(downness(9.81)).toBeCloseTo(1);
    expect(downness(-9.81)).toBeCloseTo(-1);
    expect(downness(30)).toBe(1);
    expect(downness(Number.NaN)).toBe(0);
  });

  it('counts face down only after it has held a moment', () => {
    const n = POSE_HOLD_MS / 100;
    expect(feed(Array(n).fill(9.8)).pose).not.toBe('down');
    expect(feed(Array(n + 2).fill(9.8)).pose).toBe('down');
  });

  it('a phone in the hand is face up', () => {
    expect(feed(Array(12).fill(-4)).pose).toBe('up');
  });

  it("a wobble on the desk doesn't pick it up", () => {
    const down = feed(Array(10).fill(9.8));
    const after = feed([9.8, 7.5, 9.8, 7.8, 9.8, 8, 9.8, 9.8], 100, down);
    expect(after.pose).toBe('down');
  });

  it('picking it up turns it face up again', () => {
    const down = feed(Array(10).fill(9.8));
    expect(feed(Array(10).fill(2), 100, down).pose).toBe('up');
  });
});
