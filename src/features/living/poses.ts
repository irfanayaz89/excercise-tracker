import type { Exercise } from '@/engine/types';

/**
 * Each exercise's two poses as joints in a 64×52 box (x right, y down): Train's dotted figures ease
 * between them, and the set-up animation builds a body with volume on the same joints.
 * he head, sh shoulder, el elbow, ha hand, hi hip, kn knee, ft foot, tp top hand (side plank, backflip).
 */
export type Joint = 'he' | 'sh' | 'el' | 'ha' | 'hi' | 'kn' | 'ft' | 'tp';
export type Pose = Partial<Record<Joint, [number, number]>>;

export const POSE: Record<Exercise, [Pose, Pose]> = {
  pushup: [
    { he: [11, 21], sh: [16, 26], el: [16, 34], ha: [16, 43], hi: [37, 31], kn: [47, 36], ft: [58, 42] },
    { he: [11, 33], sh: [16, 36], el: [24, 39], ha: [16, 43], hi: [37, 38], kn: [47, 40], ft: [58, 42] },
  ],
  squat: [
    { he: [32, 6], sh: [32, 13], el: [38, 19], ha: [45, 21], hi: [32, 27], kn: [33, 35], ft: [32, 43] },
    { he: [38, 16.5], sh: [36, 23], el: [43, 24], ha: [50, 24.5], hi: [29, 35], kn: [37.5, 36.5], ft: [32, 43] },
  ],
  pullup: [
    { he: [35, 17], sh: [32, 21], el: [28, 14], ha: [32, 7], hi: [32, 33], kn: [33, 40], ft: [31, 47] },
    { he: [35, 7], sh: [32, 13], el: [24, 11], ha: [32, 7], hi: [32, 25], kn: [33, 32], ft: [31, 39] },
  ],
  crunch: [
    { he: [12, 37], sh: [18, 39], el: [12, 35], ha: [11, 39], hi: [35, 42], kn: [45, 31], ft: [55, 42] },
    { he: [19, 27], sh: [23, 31], el: [18, 27], ha: [17, 31], hi: [35, 42], kn: [45, 31], ft: [55, 42] },
  ],
  plank: [
    { he: [11, 29], sh: [16, 32], el: [16, 42], ha: [26, 42], hi: [37, 34], kn: [47, 38], ft: [58, 42] },
    { he: [11, 30], sh: [16, 33], el: [16, 42], ha: [26, 42], hi: [37, 36], kn: [47, 39], ft: [58, 42] },
  ],
  sidePlank: [
    { he: [13, 21], sh: [18, 26], el: [18, 43], ha: [18, 43], hi: [37, 35], kn: [47, 39], ft: [57, 43], tp: [19, 10] },
    { he: [13, 23], sh: [18, 28], el: [18, 43], ha: [18, 43], hi: [37, 37], kn: [47, 40], ft: [57, 43], tp: [19, 12] },
  ],
  backflip: [
    { he: [32, 8], sh: [32, 15], el: [27, 8], ha: [26, 2], hi: [32, 29], kn: [33, 36], ft: [32, 43], tp: [38, 9] },
    { he: [28, 14], sh: [31, 19], el: [36, 24], ha: [38, 29], hi: [35, 28], kn: [41, 23], ft: [36, 33], tp: [37, 26] },
  ],
};
