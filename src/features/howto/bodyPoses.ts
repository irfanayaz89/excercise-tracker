import type { Exercise } from '@/engine/types';

/**
 * The set-up scene's body, two poses per exercise that it eases between (the rest or start, then
 * the hardest point). Joints sit in the body's side-on plane in 0.045 m units, u along the floor and
 * v down from the top, as [u, v, w?, f?]: w is how far a left or right limb sits from the middle, m,
 * and f, for a stacked body (side plank), how far it reaches forward, m.
 *
 * he head, sh shoulders, el elbow, ha hand, hi hips, kn knee, ft ankle, to toes; el2 and ha2 are the
 * far arm when it does something else (the side plank's top hand rests on the hip).
 */
export type BodyJoint = 'he' | 'sh' | 'el' | 'ha' | 'hi' | 'kn' | 'ft' | 'to' | 'el2' | 'ha2';
export type BodyPose = Partial<Record<BodyJoint, number[]>>;

export const BODY: Record<Exercise, [BodyPose, BodyPose]> = {
  // Facing low u. Straight from head to heels; elbows go back at about 45° on the way down.
  pushup: [
    {
      he: [10.5, 25.5],
      sh: [16, 28.5],
      el: [16, 35.4, 0.2],
      ha: [16, 42.3, 0.2],
      hi: [37, 35],
      kn: [47.5, 38.2],
      ft: [58, 41.5, 0.09],
      to: [59, 42.9, 0.09],
    },
    {
      he: [10.5, 37.3],
      sh: [16.5, 38.6],
      el: [21, 36.2, 0.28],
      ha: [16, 42.3, 0.2],
      hi: [37, 40],
      kn: [47.5, 40.8],
      ft: [58, 41.5, 0.09],
      to: [59, 42.9, 0.09],
    },
  ],
  // Facing high u, arms out in front. Hips go back and down, knees forward over the toes.
  squat: [
    {
      he: [32, 5.5],
      sh: [32, 12],
      el: [38.5, 12.5, 0.2],
      ha: [45, 13, 0.17],
      hi: [32, 26],
      kn: [32.5, 34.5],
      ft: [32, 42.2, 0.11],
      to: [36.5, 42.8, 0.12],
    },
    {
      he: [38, 16.5],
      sh: [36, 23],
      el: [42.5, 23.5, 0.2],
      ha: [49, 24, 0.17],
      hi: [29, 35],
      kn: [37.5, 36.5, 0.14],
      ft: [32, 42.2, 0.11],
      to: [36.5, 42.8, 0.12],
    },
  ],
  // Facing low u, the bar at v 7 in front of the face. A straight-arm hang, knees bent so the feet
  // stay off the floor; at the top the chin is over the bar and the elbows down and out.
  pullup: [
    {
      he: [32.5, 17],
      sh: [32.5, 21],
      el: [32.3, 14, 0.27],
      ha: [32, 7, 0.3],
      hi: [32.8, 34],
      kn: [31.8, 41.5],
      ft: [35.5, 47],
      to: [36.5, 48.8],
    },
    {
      he: [35.5, 3.6],
      sh: [32.8, 12],
      el: [29.5, 14, 0.42],
      ha: [32, 7, 0.3],
      hi: [33, 25],
      kn: [31.8, 32.5],
      ft: [35.5, 38],
      to: [36.5, 39.8],
    },
  ],
  // On the back, knees up, feet flat, hands behind the head and elbows wide; the shoulders curl up.
  crunch: [
    {
      he: [15, 40.4],
      sh: [21, 40.6],
      el: [18.5, 37.6, 0.32],
      ha: [15.5, 40.9, 0.12],
      hi: [34, 40.5],
      kn: [41, 33.5],
      ft: [47.5, 40.8, 0.12],
      to: [52, 42.6, 0.12],
    },
    {
      he: [17.9, 30.5],
      sh: [22.5, 34.4],
      el: [20.5, 29, 0.32],
      ha: [18.4, 31, 0.12],
      hi: [34, 40.5],
      kn: [41, 33.5],
      ft: [47.5, 40.8, 0.12],
      to: [52, 42.6, 0.12],
    },
  ],
  // On the forearms, facing low u: elbows under the shoulders, hands ahead, one line to the heels.
  plank: [
    {
      he: [10.5, 32.8],
      sh: [16, 35.3],
      el: [16.5, 41.9, 0.17],
      ha: [8, 42.2, 0.1],
      hi: [37, 38.6],
      kn: [47.5, 40.3],
      ft: [58, 41.8, 0.09],
      to: [59.2, 43, 0.09],
    },
    {
      he: [10.5, 33],
      sh: [16, 35.5],
      el: [16.5, 41.9, 0.17],
      ha: [8, 42.2, 0.1],
      hi: [37, 39.3],
      kn: [47.5, 40.7],
      ft: [58, 41.8, 0.09],
      to: [59.2, 43, 0.09],
    },
  ],
  // Stacked, chest to the phone: shoulders, hips and legs one above the other (w is up here). The
  // bottom forearm lies on the floor pointing at the phone, the top arm reaches up to the ceiling.
  sidePlank: [
    {
      he: [12, 29.4],
      sh: [18, 31.2],
      el: [18, 37.9, 0.18],
      ha: [18, 37.9, 0.18, -0.26],
      el2: [18.2, 31.2, 0.44, 0],
      ha2: [18.4, 31.2, 0.68, 0],
      hi: [29, 34.1],
      kn: [39, 36.9, 0.075],
      ft: [49, 39.4, 0.055],
      to: [50, 39.4, 0.055, -0.2],
    },
    {
      he: [12, 29.6],
      sh: [18, 31.3],
      el: [18, 37.9, 0.18],
      ha: [18, 37.9, 0.18, -0.26],
      el2: [18.2, 31.3, 0.44, 0],
      ha2: [18.4, 31.3, 0.68, 0],
      hi: [29, 35],
      kn: [39, 37.6, 0.075],
      ft: [49, 39.4, 0.055],
      to: [50, 39.4, 0.055, -0.2],
    },
  ],
  // Facing low u: arms up to set, then tucked, hands on the shins (the scene adds the lift and spin).
  backflip: [
    {
      he: [31.5, 6],
      sh: [32, 12.5],
      el: [28, 7, 0.2],
      ha: [26.5, 1.5, 0.18],
      hi: [32, 26.5],
      kn: [32.5, 34.8],
      ft: [32, 42.2, 0.11],
      to: [28, 42.8, 0.12],
    },
    {
      he: [28.5, 14],
      sh: [31, 19.5],
      el: [36.5, 22, 0.26],
      ha: [38.5, 28.5, 0.2],
      hi: [35, 30],
      kn: [41, 24],
      ft: [37, 33, 0.11],
      to: [33.5, 34.5, 0.12],
    },
  ],
};

/** Bodies whose left and right are stacked one above the other rather than side by side. */
export const STACKED: Partial<Record<Exercise, boolean>> = { sidePlank: true };
