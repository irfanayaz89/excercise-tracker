import type { Exercise } from '@/engine/types';

/**
 * How to do each exercise, step by step, shown before a set (the guide) and
 * on each exercise's screen. Plain, short sentences: read once, then done.
 *
 * Sources: ACE exercise library (crunch, push-up, plank, side plank, pull-up), ACSM
 * resistance training guidance (sets and reps), McGill's curl-up and
 * side-bridge work, Harvard Health and Mayo Clinic safety notes.
 */
export interface Technique {
  /** Numbered how-to steps, in order. */
  steps: { title: string; body: string }[];
  /** Common mistakes, one short line each. */
  avoid: string[];
  breathe: string;
  /** A sensible amount to start with. */
  dose: string;
  /** Who should take care, and when to stop. */
  safety: string;
}

export const TECHNIQUE: Record<Exercise, Technique> = {
  squat: {
    steps: [
      {
        title: 'Stand tall, side-on',
        body: 'Feet about shoulder-width apart, toes turned out a little, side-on to the phone with your whole body in the picture.',
      },
      { title: 'Sit back and down', body: 'Push your hips back and bend your knees, as if sitting on a low chair. Keep your heels down.' },
      { title: 'Thighs about level', body: 'Go down until your thighs are about level with the floor, chest up, knees following your toes.' },
      { title: 'Stand all the way up', body: 'Drive through your whole foot back to standing, legs straight. That is one rep.' },
    ],
    avoid: [
      'Folding your chest down towards your knees',
      'Heels lifting off the floor',
      'Knees caving in towards each other',
      'Bouncing out of the bottom',
    ],
    breathe: 'Breathe in on the way down, out as you stand up.',
    dose: 'Start with 3 sets of 10–15, resting about a minute. Add a few reps each week.',
    safety: 'Stop if your knees, hips or back hurt. Squat only as deep as you can with your heels down and your back straight.',
  },
  backflip: {
    steps: [
      {
        title: 'Only if you can already land one',
        body: 'This counts backflips you have already learned, on a soft mat or grass, with a spotter. It does not teach the skill.',
      },
      {
        title: 'Stand tall, side-on',
        body: 'Feet hip-width apart, side-on to the phone, your whole body in the picture with room above your head.',
      },
      {
        title: 'Swing, dip and drive up',
        body: 'Swing your arms back as you dip your knees, then drive your arms up and jump straight up, not back.',
      },
      { title: 'Tuck and turn', body: 'At the top, pull your knees to your chest and look back for the floor.' },
      {
        title: 'Land and stand',
        body: 'Open out, land on both feet with soft knees and stand up tall. Feet only: that is one backflip.',
      },
    ],
    avoid: [
      'Throwing your head back before you have jumped up',
      'Jumping backwards instead of up',
      'Landing on your knees, hands or bottom',
      'Trying it tired, on a hard floor or without a spotter',
    ],
    breathe: 'Breathe in as you swing and dip, hold it through the flip, breathe out as you land.',
    dose: 'A handful of good flips with a full rest between each. Stop as soon as your landings get sloppy.',
    safety:
      'A missed backflip can land you on your head or neck. Only do it if you can already land one safely, on a soft surface with a spotter, never on concrete. Stop at any neck, back, wrist or knee pain.',
  },
  pullup: {
    steps: [
      {
        title: 'Grip the bar',
        body: 'Hands a little wider than your shoulders, palms facing away (or towards you for chin-ups), thumbs wrapped around the bar.',
      },
      {
        title: 'Start from a dead hang',
        body: 'Hang with straight arms and still legs. Draw your shoulders down a little, away from your ears.',
      },
      { title: 'Pull', body: 'Drive your elbows down towards your ribs until your chin clears the bar. Keep your legs still.' },
      { title: 'Lower with control', body: 'Lower over a second or two, all the way to straight arms. That is one rep.' },
    ],
    avoid: [
      'Kicking or swinging your legs to get up (kipping)',
      'Half reps: chin short of the bar, or not straightening at the bottom',
      'Dropping fast from the top',
      'Shrugging your shoulders up to your ears',
    ],
    breathe: 'Breathe out as you pull up, in as you lower.',
    dose: 'Start with 3 sets of as many good reps as you can, resting 1–2 minutes. Can’t do one yet? Practise dead hangs and slow lowering from the top.',
    safety:
      'Make sure the bar is secure and holds your weight, and high enough that your feet clear the floor. Stop if your shoulders, elbows or wrists hurt.',
  },
  pushup: {
    steps: [
      { title: 'Hands under your shoulders', body: 'Hands on the floor a little wider than your shoulders, fingers pointing forward.' },
      {
        title: 'Make one straight line',
        body: 'Step your feet back. Squeeze your glutes and brace your stomach so you are straight from head to heels.',
      },
      {
        title: 'Lower with control',
        body: 'Bend your elbows, about 45° from your sides, until they reach about 90° and your chest is near the floor.',
      },
      { title: 'Push all the way up', body: 'Press the floor away until your arms are straight again. That is one rep.' },
    ],
    avoid: [
      'Hips sagging towards the floor, or piking up high',
      'Half reps: go down to about 90°, then all the way up',
      'Elbows flared straight out to the sides',
      'Letting your head drop',
    ],
    breathe: 'Breathe in on the way down, out as you push up.',
    dose: 'Start with 2–3 sets of as many good reps as you can, with a minute of rest between sets.',
    safety: 'Stop if your wrists, shoulders or lower back hurt. Knee push-ups (Easy) are a good way to build up.',
  },
  crunch: {
    steps: [
      {
        title: 'Lie on your back',
        body: 'On a mat, side-on to the phone. Knees bent, feet flat and hip-width apart, heels about a foot from your hips.',
      },
      {
        title: 'Set your arms',
        body: 'Cross them on your chest, or rest your fingertips lightly by your ears. Do not lace your fingers behind your head.',
      },
      {
        title: 'Curl up',
        body: 'Breathe out, tighten your stomach and lift your head and shoulders until your shoulder blades leave the floor. Lower back and feet stay down.',
      },
      { title: 'Pause at the top', body: 'Hold for a moment. Keep a fist of space between your chin and your chest.' },
      {
        title: 'Lower slowly',
        body: 'Breathe in and uncurl until your shoulders touch the floor, or just above it. That is one rep.',
      },
    ],
    avoid: [
      'Pulling on your head or neck with your hands',
      'Sitting all the way up: a small lift is enough',
      'Feet or hips leaving the floor',
      'Bouncing or rushing: about 2–3 seconds a rep',
      'Holding your breath',
    ],
    breathe: 'Breathe out as you curl up, in as you lower.',
    dose: 'Start with 1–3 sets of 10–15 slow reps.',
    safety:
      'Check with a doctor or physio first if you have low back or neck pain, osteoporosis, recent stomach surgery, or are past the first three months of pregnancy. Stop if anything hurts.',
  },
  plank: {
    steps: [
      {
        title: 'Forearms or hands down',
        body: 'Elbows under your shoulders with forearms flat, or hands under your shoulders with straight arms.',
      },
      { title: 'Legs back', body: 'Step your feet back, hip-width apart, up on your toes, legs straight.' },
      {
        title: 'Make one straight line',
        body: 'Squeeze your glutes and brace your stomach so your hips sit level with your shoulders and heels.',
      },
      { title: 'Hold and breathe', body: 'Look at the floor just ahead of your hands and keep breathing slowly.' },
    ],
    avoid: ['Hips sagging towards the floor', 'Hips piked up high', 'Holding your breath', 'Dropping your head or looking up'],
    breathe: 'Breathe slowly and steadily the whole time.',
    dose: 'Start with 2–3 holds of 20–60 seconds. Add 5–10 seconds when it feels steady.',
    safety: 'Stop if your lower back hurts. A knee plank (Easy) is a good place to start.',
  },
  sidePlank: {
    steps: [
      {
        title: 'Lie on your side, facing the phone',
        body: 'Legs straight, feet stacked (or one in front of the other), elbow under your shoulder, forearm flat.',
      },
      {
        title: 'Lift your hips',
        body: 'Press your forearm into the floor and lift until you are one straight line from head to feet.',
      },
      {
        title: 'Stack and hold',
        body: 'Shoulders and hips stacked, chest facing the phone, top hand on your hip or pointing up.',
      },
      {
        title: 'Switch sides',
        body: 'Lower with control, turn around so the other side is down, still facing the phone, and hold again.',
      },
    ],
    avoid: [
      'Hips dropping towards the floor',
      'Rolling forward or back',
      'Elbow drifting away from under your shoulder',
      'Shrugging your shoulder up to your ear',
    ],
    breathe: 'Breathe slowly and steadily the whole time.',
    dose: 'Start with 2–3 holds of 15–45 seconds on each side, and aim for both sides to match.',
    safety: 'Stop if your shoulder or lower back hurts. A side plank on your knees (Easy) is a good place to start.',
  },
};
