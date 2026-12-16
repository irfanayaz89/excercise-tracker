import { newPace, paceFrame } from '../pace';

/** Runs a clock over `seconds` of frames, each `frameMs(i)` long, and counts its ticks a second. */
function run(fps: number, seconds: number, frameMs: (i: number) => number, pace = newPace(fps)) {
  let ts = 1000;
  let ticks = 0;
  let elapsed = 0;
  for (let i = 0; elapsed < seconds * 1000; i++) {
    const ms = frameMs(i);
    ts += ms;
    elapsed += ms;
    if (paceFrame(pace, ms, ts, fps)) ticks++;
  }
  return { perSecond: ticks / seconds, pace };
}

const at = (hz: number) => () => 1000 / hz;

describe('paceFrame', () => {
  it('ticks on every frame of a 120 Hz screen at 120', () => {
    expect(run(120, 10, at(120)).perSecond).toBeCloseTo(120, 0);
  });

  it('ticks on every frame of a 60 Hz screen at 120', () => {
    expect(run(120, 10, at(60)).perSecond).toBeCloseTo(60, 0);
  });

  it('keeps 60 and 30 on their beats on a 120 Hz screen', () => {
    expect(run(60, 10, at(120)).perSecond).toBeCloseTo(60, 0);
    expect(run(30, 10, at(120)).perSecond).toBeCloseTo(30, 0);
  });

  it('steps down from 120 to 60 when a 120 Hz screen keeps missing frames', () => {
    // Every fifth frame takes two refreshes.
    const { pace } = run(120, 5, (i) => (i % 5 === 0 ? 2000 / 120 : 1000 / 120));
    expect(pace.rate).toBe(60);
  });

  it('steps down to 30 when frames are slow even at 60', () => {
    const { pace } = run(120, 20, (i) => (i % 3 === 0 ? 34 : 1000 / 60));
    expect(pace.rate).toBe(30);
  });

  it('goes back up to 120 once frames are on time again', () => {
    const { pace } = run(120, 5, (i) => (i % 5 === 0 ? 2000 / 120 : 1000 / 120));
    expect(pace.rate).toBe(60);
    run(120, 30, at(120), pace);
    expect(pace.rate).toBe(120);
  });

  it('never goes above the rate asked for', () => {
    const { pace } = run(60, 30, at(120));
    expect(pace.rate).toBe(60);
  });
});
