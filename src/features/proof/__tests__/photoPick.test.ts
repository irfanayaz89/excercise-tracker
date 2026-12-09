/// <reference types="jest" />
/**
 * Proof photo: which moments are photographed, and which one photo is kept. Also where the photo
 * and the face blur land on the card.
 */
import { canPhoto, motionBetween, PEAK_FROM, PhotoPicker, seenShare } from '../photoPick';
import { photoLayout } from '../photoLayout';

/** One rep's depth curve, 0 → peak → 0, a frame every 33 ms; returns the photo ids asked for. */
function rep(p: PhotoPicker, start: number, peak: number, opts: { seen?: number; take?: boolean } = {}): number[] {
  const asked: number[] = [];
  const frames = 30;
  for (let i = 0; i <= frames; i++) {
    const d = peak * Math.sin((Math.PI * i) / frames);
    const id = p.repSample(start + i * 33, d, opts.seen ?? 1, 0.01);
    if (id !== null) {
      asked.push(id);
      // The camera answers on the next frame.
      if (opts.take !== false) p.photoTaken(id, true);
    }
  }
  return asked;
}

describe('which moments are photographed', () => {
  it('only near the peak of a rep, each a new deepest point, a few per rep at most', () => {
    const p = new PhotoPicker(false);
    const ids = rep(p, 0, 1);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(3);
  });

  it('never a shallow rep, or a frame with most of the body out of view', () => {
    expect(rep(new PhotoPicker(false), 0, PEAK_FROM - 0.05)).toEqual([]);
    expect(rep(new PhotoPicker(false), 0, 1, { seen: 0.5 })).toEqual([]);
  });

  it('one photo at a time: nothing new is asked while one is on its way', () => {
    const p = new PhotoPicker(false);
    const ids = rep(p, 0, 1, { take: false });
    expect(ids).toHaveLength(1);
  });

  it('a photo that never comes (nobody in view) stops blocking after a while', () => {
    const p = new PhotoPicker(false);
    expect(rep(p, 0, 1, { take: false })).toHaveLength(1);
    // The next rep, two seconds later: asked again.
    expect(rep(p, 3000, 1, { take: false })).toHaveLength(1);
  });

  it('a hold: only after a few seconds of good form, then now and then, and only straighter', () => {
    const p = new PhotoPicker(true);
    expect(p.holdSample(0, true, 0.9, 1, 0)).toBeNull();
    expect(p.holdSample(2000, true, 0.9, 1, 0)).toBeNull();
    const first = p.holdSample(3100, true, 0.9, 1, 0);
    expect(first).not.toBeNull();
    expect(p.photoTaken(first!, true)).toEqual([]);
    // Too soon, then not straighter than the one kept.
    expect(p.holdSample(4000, true, 0.95, 1, 0)).toBeNull();
    expect(p.holdSample(8000, true, 0.85, 1, 0)).toBeNull();
    const second = p.holdSample(8000, true, 0.97, 1, 0);
    expect(second).not.toBeNull();
    // The straighter one replaces the first: its file goes.
    expect(p.photoTaken(second!, true)).toEqual([first]);
    // Breaking form starts the settling over.
    expect(p.holdSample(13_000, false, 1, 1, 0)).toBeNull();
    expect(p.holdSample(14_000, true, 1, 1, 0)).toBeNull();
  });

  it('a rep exercise ignores hold readings and the other way round', () => {
    expect(new PhotoPicker(false).holdSample(9000, true, 1, 1, 0)).toBeNull();
    expect(new PhotoPicker(true).repSample(0, 1, 1, 0)).toBeNull();
  });

  it('backflips are never photographed for a card', () => {
    expect(canPhoto('backflip')).toBe(false);
    expect(canPhoto('pushup')).toBe(true);
    expect(canPhoto('plank')).toBe(true);
  });
});

describe('which photo is kept', () => {
  it('each rep keeps only its deepest photo; a clean rep beats a flagged one, then the higher score', () => {
    const p = new PhotoPicker(false);
    const a = rep(p, 0, 1);
    const dropA = p.repCounted(false, 90); // flagged
    // Only the deepest of rep A's photos stays (the last one asked: each was deeper).
    expect(dropA).toEqual(a.slice(0, -1));

    const b = rep(p, 2000, 0.9);
    const dropB = p.repCounted(true, 70); // clean beats flagged
    expect(dropB).toEqual([...b.slice(0, -1), a[a.length - 1]]);

    const c = rep(p, 4000, 1);
    const dropC = p.repCounted(true, 60); // clean but a lower score: not kept
    expect(dropC).toEqual(c);

    expect(p.finish()).toEqual({ keep: b[b.length - 1], drop: [] });
  });

  it('the engine taking reps back drops their photo; a set with no photo keeps nothing', () => {
    const p = new PhotoPicker(false);
    const a = rep(p, 0, 1);
    p.repCounted(true, 90);
    expect(p.revoked()).toContain(a[a.length - 1]);
    expect(p.finish().keep).toBeNull();
    expect(new PhotoPicker(false).finish()).toEqual({ keep: null, drop: [] });
  });

  it('photos of a rep never counted, and one still on its way, go at the end', () => {
    const p = new PhotoPicker(false);
    const a = rep(p, 0, 1);
    const end = p.finish();
    expect(end.keep).toBeNull();
    expect(end.drop).toEqual(a);
  });

  it('a photo the camera failed to save is simply forgotten; a late one is deleted', () => {
    const p = new PhotoPicker(false);
    const id = p.repSample(0, 0.9, 1, 0)!;
    expect(p.photoTaken(id, false)).toEqual([]);
    expect(p.repCounted(true, 99)).toEqual([]);
    expect(p.finish().keep).toBeNull();
    // A photo that arrives after it stopped being waited for.
    expect(p.photoTaken(999, true)).toEqual([999]);
  });
});

describe('frame readings', () => {
  it('share of points seen, and movement per 100 ms', () => {
    expect(seenShare([0.1, 0.2, NaN, NaN, 0.3, 0.4])).toBeCloseTo(2 / 3);
    expect(seenShare([])).toBe(0);
    expect(motionBetween([0, 0, 0.5, 0.5], [0.03, 0.04, 0.5, 0.5], 50)).toBeCloseTo(0.05);
    expect(motionBetween(null, [0, 0], 33)).toBe(1);
  });
});

describe('the photo on the card', () => {
  /** A person side-on in the middle of a 16:9 frame, head on the left. */
  const points = (headSeen = 1) => {
    const p = Array.from({ length: 33 }, () => [0, 0, 0]);
    const set = (i: number, x: number, y: number, v = 1) => (p[i] = [x, y, v]);
    set(0, 0.3, 0.5, headSeen);
    set(7, 0.32, 0.47, headSeen);
    set(11, 0.36, 0.55);
    set(12, 0.36, 0.55);
    set(23, 0.55, 0.6);
    set(24, 0.55, 0.6);
    set(27, 0.75, 0.65);
    set(28, 0.75, 0.65);
    set(15, 0.37, 0.7);
    return p.flat();
  };

  it('always covers the frame, zoomed in on the body', () => {
    const { img } = photoLayout({ aspect: 16 / 9, points: points() }, 300, 200);
    expect(img.left).toBeLessThanOrEqual(0);
    expect(img.top).toBeLessThanOrEqual(0);
    expect(img.left + img.width).toBeGreaterThanOrEqual(300 - 1e-6);
    expect(img.top + img.height).toBeGreaterThanOrEqual(200 - 1e-6);
    // Zoomed past just covering (356 wide).
    expect(img.width).toBeGreaterThan(356);
    expect(img.width / img.height).toBeCloseTo(16 / 9);
  });

  it('the face circle sits on the head and is big enough to hide it', () => {
    const { img, head } = photoLayout({ aspect: 16 / 9, points: points() }, 300, 200);
    const nose = { x: 0.3 * img.width + img.left, y: 0.5 * img.height + img.top };
    expect(head).not.toBeNull();
    expect(Math.hypot(head!.x - nose.x, head!.y - nose.y)).toBeLessThan(head!.r);
    const shoulder = { x: 0.36 * img.width + img.left, y: 0.55 * img.height + img.top };
    expect(head!.r).toBeGreaterThan(Math.hypot(shoulder.x - nose.x, shoulder.y - nose.y) * 0.4);
  });

  it('no head seen: no circle (the whole photo is blurred instead)', () => {
    expect(photoLayout({ aspect: 16 / 9, points: points(0) }, 300, 200).head).toBeNull();
  });

  it('too few points to frame the body: the whole photo, centred', () => {
    const { img } = photoLayout({ aspect: 16 / 9, points: Array(99).fill(0) }, 300, 200);
    expect(img.width).toBeCloseTo(356, 0);
    expect(img.left).toBeCloseTo(-28, 0);
  });
});

describe('a rep counted at its peak (pull-ups)', () => {
  it('a photo still on its way is judged with that rep, and none is taken until the next rep starts', () => {
    const p = new PhotoPicker(false);
    const id = p.repSample(0, 0.95, 1, 0)!;
    // Counted at the top before the photo lands.
    expect(p.repCounted(true, 80)).toEqual([]);
    expect(p.photoTaken(id, true)).toEqual([]);
    // Still at the top: no photo for the "next" rep yet.
    expect(p.repSample(400, 1, 1, 0)).toBeNull();
    // Down and back up: the next rep is photographed.
    expect(p.repSample(1500, 0.1, 1, 0)).toBeNull();
    const next = p.repSample(3000, 0.9, 1, 0);
    expect(next).not.toBeNull();
    p.photoTaken(next!, true);
    // A flagged rep doesn't replace the clean one.
    expect(p.repCounted(false, 99)).toEqual([next]);
    expect(p.finish().keep).toBe(id);
  });
});
