import type { SessionSummary } from '@/engine/session';
import type { Exercise } from '@/engine/types';

/**
 * The skill tree: milestones the camera itself checks (clean reps in a row, a set's size, the Hard
 * level, a plank held unbroken), grouped into paths. Each skill in a path makes that path's
 * exercises earn a little more screen time; backflip skills are badges only (app stores turn away
 * apps that reward risky moves, see docs/BACKFLIP_STORE_REVIEW.md).
 */

export type PathId = 'push' | 'pull' | 'legs' | 'core' | 'flip';

export interface Skill {
  id: string;
  path: PathId;
  /** The exercise a set must be of to unlock it (where "Go for it" leads). */
  exercise: Exercise;
  title: string;
  /** What it takes, in a line. */
  detail: string;
  /** Whether a saved set shows it (the set is already known to be real: see `countsForSkills`). */
  met: (s: SessionSummary) => boolean;
}

export interface SkillPath {
  id: PathId;
  title: string;
  /** The exercises whose sets can unlock this path's skills, and earn its boost. */
  exercises: Exercise[];
  /** Screen time per rep goes up with each skill unlocked here (0 for badge-only paths). */
  boostPerSkill: number;
  /** Opt-in paths are shown only once their exercise is turned on (or a skill there is unlocked). */
  optIn?: boolean;
  skills: Skill[];
}

/** Each skill adds this much to the path's earning (5%), up to `MAX_BOOST`. */
export const BOOST_PER_SKILL = 0.05;
export const MAX_BOOST = 0.2;

/**
 * The reps the camera saw, not more: a count fixed by hand afterwards (`counted` is what the camera
 * said) never unlocks a skill on its own.
 */
function seen(s: SessionSummary): { total: number; clean: number; streak: number } {
  const total = Math.min(s.totalReps, s.counted?.total ?? Infinity);
  const clean = Math.min(s.cleanReps, s.counted?.clean ?? Infinity, total);
  return { total, clean, streak: Math.min(s.bestCleanStreak, clean) };
}

const hard = (s: SessionSummary) => s.difficulty === 'hard';
const is = (e: Exercise) => (s: SessionSummary) => (s.exercise ?? 'pushup') === e;
/** Unbroken good form (ms). Head-on, the camera can't see the hips sag, so those holds don't count. */
const unbroken = (s: SessionSummary) => (s.view === 'front' ? 0 : (s.hold?.longestMs ?? 0));
const eachSide = (s: SessionSummary) => Math.min(s.holdSides?.left?.longestMs ?? 0, s.holdSides?.right?.longestMs ?? 0);

export const PATHS: SkillPath[] = [
  {
    id: 'push',
    title: 'Push',
    exercises: ['pushup'],
    boostPerSkill: BOOST_PER_SKILL,
    skills: [
      {
        id: 'push-first',
        path: 'push',
        exercise: 'pushup',
        title: 'First push-up',
        detail: 'One clean push-up.',
        met: (s) => is('pushup')(s) && seen(s).clean >= 1,
      },
      {
        id: 'push-10-row',
        path: 'push',
        exercise: 'pushup',
        title: '10 in a row',
        detail: '10 clean push-ups without a flagged one.',
        met: (s) => is('pushup')(s) && seen(s).streak >= 10,
      },
      {
        id: 'push-25-set',
        path: 'push',
        exercise: 'pushup',
        title: '25 in one set',
        detail: '25 clean push-ups in one set.',
        met: (s) => is('pushup')(s) && seen(s).clean >= 25,
      },
      {
        id: 'push-hard-20',
        path: 'push',
        exercise: 'pushup',
        title: 'Hard 20',
        detail: '20 clean in a row on Hard: full depth, every rep.',
        met: (s) => is('pushup')(s) && hard(s) && seen(s).streak >= 20,
      },
      {
        id: 'push-50-set',
        path: 'push',
        exercise: 'pushup',
        title: '50 in one set',
        detail: '50 clean push-ups in one set.',
        met: (s) => is('pushup')(s) && seen(s).clean >= 50,
      },
    ],
  },
  {
    id: 'pull',
    title: 'Pull',
    exercises: ['pullup'],
    boostPerSkill: BOOST_PER_SKILL,
    skills: [
      {
        id: 'pull-first',
        path: 'pull',
        exercise: 'pullup',
        title: 'First pull-up',
        detail: 'One clean pull-up, chin over the bar.',
        met: (s) => is('pullup')(s) && seen(s).clean >= 1,
      },
      {
        id: 'pull-5-set',
        path: 'pull',
        exercise: 'pullup',
        title: '5 in one set',
        detail: '5 clean pull-ups in one set.',
        met: (s) => is('pullup')(s) && seen(s).clean >= 5,
      },
      {
        id: 'pull-10-row',
        path: 'pull',
        exercise: 'pullup',
        title: '10 in a row',
        detail: '10 clean pull-ups without a flagged one.',
        met: (s) => is('pullup')(s) && seen(s).streak >= 10,
      },
      {
        id: 'pull-hard-10',
        path: 'pull',
        exercise: 'pullup',
        title: 'Hard 10',
        detail: '10 clean in a row on Hard: dead hang to chin over, every rep.',
        met: (s) => is('pullup')(s) && hard(s) && seen(s).streak >= 10,
      },
    ],
  },
  {
    id: 'legs',
    title: 'Legs',
    exercises: ['squat'],
    boostPerSkill: BOOST_PER_SKILL,
    skills: [
      {
        id: 'legs-first',
        path: 'legs',
        exercise: 'squat',
        title: 'First 10',
        detail: '10 clean squats in one set, thighs near level each time.',
        met: (s) => is('squat')(s) && seen(s).clean >= 10,
      },
      {
        id: 'legs-streak-20',
        path: 'legs',
        exercise: 'squat',
        title: '20 in a row',
        detail: '20 clean squats in a row, no misses in between.',
        met: (s) => is('squat')(s) && seen(s).streak >= 20,
      },
      {
        id: 'legs-50',
        path: 'legs',
        exercise: 'squat',
        title: '50 in one set',
        detail: '50 clean squats in a single set.',
        met: (s) => is('squat')(s) && seen(s).clean >= 50,
      },
      {
        id: 'legs-hard-25',
        path: 'legs',
        exercise: 'squat',
        title: 'Hard 25',
        detail: '25 clean in a row on Hard: below level, chest up.',
        met: (s) => is('squat')(s) && hard(s) && seen(s).streak >= 25,
      },
    ],
  },
  {
    id: 'core',
    title: 'Core',
    exercises: ['plank', 'sidePlank', 'crunch'],
    boostPerSkill: BOOST_PER_SKILL,
    skills: [
      {
        id: 'core-plank-60',
        path: 'core',
        exercise: 'plank',
        title: '1-minute plank',
        detail: 'A minute in good form without a break, filmed side-on.',
        met: (s) => is('plank')(s) && unbroken(s) >= 60_000,
      },
      {
        id: 'core-crunch-30',
        path: 'core',
        exercise: 'crunch',
        title: '30 crunches',
        detail: '30 clean crunches in one set.',
        met: (s) => is('crunch')(s) && seen(s).clean >= 30,
      },
      {
        id: 'core-side-45',
        path: 'core',
        exercise: 'sidePlank',
        title: 'Side plank, both sides',
        detail: '45 seconds each side in good form, without a break.',
        met: (s) => is('sidePlank')(s) && eachSide(s) >= 45_000,
      },
      {
        id: 'core-plank-hard-120',
        path: 'core',
        exercise: 'plank',
        title: 'Hard 2-minute plank',
        detail: 'Two minutes unbroken on Hard, filmed side-on.',
        met: (s) => is('plank')(s) && hard(s) && unbroken(s) >= 120_000,
      },
    ],
  },
  {
    id: 'flip',
    title: 'Flip',
    exercises: ['backflip'],
    // Badges only: no extra screen time for a risky move.
    boostPerSkill: 0,
    optIn: true,
    skills: [
      {
        id: 'flip-first',
        path: 'flip',
        exercise: 'backflip',
        title: 'First landing',
        detail: 'A landed backflip.',
        met: (s) => is('backflip')(s) && seen(s).total >= 1,
      },
      {
        id: 'flip-clean',
        path: 'flip',
        exercise: 'backflip',
        title: 'Clean landing',
        detail: 'Upright, feet together, nothing else touching down.',
        met: (s) => is('backflip')(s) && seen(s).clean >= 1,
      },
      {
        id: 'flip-3-set',
        path: 'flip',
        exercise: 'backflip',
        title: 'Three clean',
        detail: '3 clean landings in one set.',
        met: (s) => is('backflip')(s) && seen(s).clean >= 3,
      },
      {
        id: 'flip-hard',
        path: 'flip',
        exercise: 'backflip',
        title: 'Hard landing',
        detail: 'A clean landing on Hard: fully round and upright.',
        met: (s) => is('backflip')(s) && hard(s) && seen(s).clean >= 1,
      },
    ],
  },
];

export const SKILLS: Skill[] = PATHS.flatMap((p) => p.skills);
const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export const skillById = (id: string): Skill | undefined => BY_ID.get(id);

export function pathOf(exercise: Exercise): SkillPath | undefined {
  return PATHS.find((p) => p.exercises.includes(exercise));
}

/** Exercises where a knee version exists (knee push-ups, knee planks). */
const KNEE_VERSIONS: Exercise[] = ['pushup', 'plank', 'sidePlank'];

/**
 * A set that may unlock skills: a real, saved set whose form the camera checked. Never a
 * screen-test set (a video on a TV). Outside backflips, never Easy (it doesn't check form, so
 * every rep is "clean"), and for push-ups and planks never with knees allowed.
 */
export function countsForSkills(s: SessionSummary): boolean {
  if (s.screenTest) return false;
  const ex = s.exercise ?? 'pushup';
  if (ex === 'backflip') return true;
  if (s.difficulty === 'easy') return false;
  return !(s.kneesAllowed && KNEE_VERSIONS.includes(ex));
}

/** The skills a set meets (whether or not they're already unlocked). */
export function skillsMetBy(s: SessionSummary): Skill[] {
  if (!countsForSkills(s)) return [];
  return SKILLS.filter((k) => k.met(s));
}

/**
 * How much more a set of this exercise earns, from the skills unlocked in its path: 1 + 5% per
 * skill, at most 1.2. Exercises without a path, or on a badge-only path (backflips), earn as usual.
 */
export function earnBoost(exercise: Exercise, unlocked: ReadonlySet<string>): number {
  const path = pathOf(exercise);
  if (!path || path.boostPerSkill <= 0) return 1;
  const n = path.skills.filter((k) => unlocked.has(k.id)).length;
  return 1 + Math.min(MAX_BOOST, n * path.boostPerSkill);
}

/** The paths to show: opt-in ones only when turned on or already started. */
export function visiblePaths(unlocked: ReadonlySet<string>, backflipOn: boolean): SkillPath[] {
  return PATHS.filter((p) => !p.optIn || backflipOn || p.skills.some((k) => unlocked.has(k.id)));
}

/** The first skill not yet unlocked in each path, in order: what to aim for next. */
export function nextSkill(path: SkillPath, unlocked: ReadonlySet<string>): Skill | null {
  return path.skills.find((k) => !unlocked.has(k.id)) ?? null;
}
