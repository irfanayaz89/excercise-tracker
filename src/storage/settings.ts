import { setHapticsOn } from '@/ui/hapticsFlag';
import Storage from 'expo-sqlite/kv-store';
import { useCallback, useEffect, useState } from 'react';
import type { Difficulty } from '@/engine/difficulty';
import type { CameraView, Exercise, PhoneOrientation } from '@/engine/types';
import { EXERCISE_IDS, EXERCISES } from '@/engine/exercises';

/** guided = step-by-step help for newcomers; quick = minimal screens for experienced users. */
export type Experience = 'guided' | 'quick';

/** Daily target ("Daily target" in the app, apart from the main goal); 'none' = not shown. */
export type DailyGoal = 'none' | 'light' | 'regular' | 'serious';

/** Health notes from the onboarding safety check (stored on the phone only). */
export type SafetyFlag = 'heart' | 'back' | 'neck' | 'wrist' | 'pregnancy' | 'injury';

export const SAFETY_FLAGS: SafetyFlag[] = ['heart', 'back', 'neck', 'wrist', 'pregnancy', 'injury'];

/** Health answers that rule backflips out entirely: with any of them, backflips stay off. */
export const BACKFLIP_BLOCKERS: SafetyFlag[] = ['heart', 'back', 'neck', 'pregnancy', 'injury'];

/** What each daily goal asks for: counted reps (push-ups, crunches) and time in good form (planks). */
export const GOAL_TARGETS: Record<Exclude<DailyGoal, 'none'>, { reps: number; holdMs: number }> = {
  light: { reps: 10, holdMs: 30_000 },
  regular: { reps: 25, holdMs: 60_000 },
  serious: { reps: 50, holdMs: 120_000 },
};

/** Default camera view per exercise: side-on. Push-ups and the plank can be switched to front (see EXERCISES.frontView). */
export const DEFAULT_VIEWS: Record<Exercise, CameraView> = {
  pullup: 'front',
  pushup: 'side',
  squat: 'side',
  crunch: 'side',
  plank: 'side',
  sidePlank: 'side',
  backflip: 'side',
};

/**
 * Backflips are off until the user turns them on and confirms the safety check (they can already
 * land one, on a soft surface, with a spotter). Screen test: counting a video of a flip played on a
 * TV, for trying the tracking out; those sets never earn screen time.
 */
export interface BackflipSettings {
  enabled: boolean;
  /** When the safety check was confirmed (ms); null until then. */
  safetyAcceptedAt: number | null;
  /** Which safety check was confirmed: an older one (before the 18+ line) has to be confirmed again. */
  safetyVersion: number;
  screenTest: boolean;
}

/** The current safety check (2: adds "I'm 18 or older"). */
export const BACKFLIP_SAFETY_VERSION = 2;

export const DEFAULT_BACKFLIP: BackflipSettings = { enabled: false, safetyAcceptedAt: null, safetyVersion: 0, screenTest: false };

export interface Settings {
  /** Push-ups (counted) or plank (timed). */
  exercise: Exercise;
  /** 0 = open set with no target. */
  targetReps: number;
  /** Plank target in seconds of good form; 0 = open. */
  targetHoldSec: number;
  /**
   * Target per exercise (reps, or seconds for planks), so 50 crunches doesn't also set 50 pull-ups.
   * An exercise not in here uses targetReps / targetHoldSec (what older builds saved).
   */
  targets: Partial<Record<Exercise, number>>;
  /** Sets in a row from the exercise screen: 1 is a single set, more is a workout with rests between. */
  sets: number;
  /** Rest between a workout's sets, in seconds. */
  restSec: number;
  /** One reminder a day at this time (local), only on days without a set. Off until turned on. */
  reminders: { on: boolean; hour: number; minute: number };
  /** The reminder offer on Today has been answered (either way). */
  reminderOffered: boolean;
  /** Plank test: the hold ends at the first real form break instead of pausing the clock. */
  plankTestMode: boolean;
  /** Pause when the camera seems to be watching a video on a screen instead of a person. */
  realPersonCheck: boolean;
  /** Race your best set at the same level: its count and stick figure run beside you. */
  ghostRace: boolean;
  /** Keep one photo of each set, at its best rep, for its proof card (stays on the phone, a day). */
  proofPhoto: boolean;
  camera: 'front' | 'back';
  voice: boolean;
  /** Taps and buzzes on buttons, picks and wins (the phone's own vibration setting still applies). */
  haptics: boolean;
  /** Speak the rep number on every rep. */
  countAloud: boolean;
  allowKneeling: boolean;
  model: 'auto' | 'full' | 'lite';
  showTracking: boolean;
  recordForTuning: boolean;
  /** How the phone stands during a set. */
  orientation: PhoneOrientation;
  /** null until the user answers the first-launch question. */
  experience: Experience | null;
  /** How strict counting and form checks are. */
  difficulty: Difficulty;
  /** Before a landscape set, remind the user to turn off Rotation Lock (Auto-rotate on, on Android). */
  rotationReminder: boolean;
  /** Camera view per exercise. */
  views: Record<Exercise, CameraView>;
  /** Exercises picked in onboarding, shown first on Home. Empty = all, in the usual order. */
  focus: Exercise[];
  dailyGoal: DailyGoal;
  safety: SafetyFlag[];
  backflip: BackflipSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  exercise: 'pushup',
  targetReps: 0,
  targetHoldSec: 0,
  targets: {},
  sets: 1,
  restSec: 90,
  reminders: { on: false, hour: 18, minute: 0 },
  reminderOffered: false,
  plankTestMode: false,
  realPersonCheck: true,
  ghostRace: true,
  proofPhoto: false,
  camera: 'front',
  voice: true,
  haptics: true,
  countAloud: true,
  allowKneeling: false,
  model: 'auto',
  showTracking: false,
  recordForTuning: false,
  orientation: 'landscape',
  experience: null,
  difficulty: 'easy',
  rotationReminder: true,
  views: DEFAULT_VIEWS,
  focus: [],
  dailyGoal: 'none',
  safety: [],
  backflip: DEFAULT_BACKFLIP,
};

const KEY = 'settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = Storage.getItemSync(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = normalizeSettings(JSON.parse(raw));
    setHapticsOn(s.haptics);
    return s;
  } catch {
    // Corrupt or unreadable storage must never block a workout.
    return DEFAULT_SETTINGS;
  }
}

/** The target chips offered on Home. */
export const TARGETS = [0, 10, 20, 30, 50];

/** Pull-ups are harder: smaller steps. */
export const PULLUP_TARGETS = [0, 5, 8, 10, 15];

/** Backflips: a few landed flips is a lot. */
export const BACKFLIP_TARGETS = [0, 1, 3, 5, 10];

/** The rep-target chips for an exercise (0 = open). */
export const repTargets = (e: Exercise): number[] => (e === 'pullup' ? PULLUP_TARGETS : e === 'backflip' ? BACKFLIP_TARGETS : TARGETS);

/** Plank target chips, in seconds. */
/** How many sets a workout can have, from the exercise screen. */
export const SET_CHOICES = [1, 2, 3, 4, 5];

/** Rest between a workout's sets, in seconds. */
export const REST_CHOICES = [45, 60, 90, 120, 180];

export const HOLD_TARGETS = [0, 30, 45, 60, 90, 120];

/**
 * Settings written by an older or newer build (or hand-edited) must not break
 * the app: every field is checked and falls back to its default.
 */
export function normalizeSettings(raw: unknown): Settings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  const oneOf = <T>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const safety = Array.isArray(o.safety)
    ? [...new Set(o.safety.filter((f): f is SafetyFlag => SAFETY_FLAGS.includes(f as SafetyFlag)))]
    : [];
  const backflip = normalizeBackflip(o.backflip, safety);
  const exercise = oneOf(o.exercise, EXERCISE_IDS, d.exercise);
  return {
    // Backflips turned off (or never confirmed): back to the default exercise.
    exercise: exercise === 'backflip' && !backflip.enabled ? d.exercise : exercise,
    targetReps: oneOf(o.targetReps, TARGETS, d.targetReps),
    targetHoldSec: oneOf(o.targetHoldSec, HOLD_TARGETS, d.targetHoldSec),
    targets: normalizeTargets(o.targets),
    sets: oneOf(o.sets, SET_CHOICES, d.sets),
    restSec: oneOf(o.restSec, REST_CHOICES, d.restSec),
    reminders: normalizeReminders(o.reminders),
    reminderOffered: bool(o.reminderOffered, d.reminderOffered),
    plankTestMode: bool(o.plankTestMode, d.plankTestMode),
    realPersonCheck: bool(o.realPersonCheck, d.realPersonCheck),
    ghostRace: bool(o.ghostRace, d.ghostRace),
    proofPhoto: bool(o.proofPhoto, d.proofPhoto),
    camera: oneOf(o.camera, ['front', 'back'] as const, d.camera),
    voice: bool(o.voice, d.voice),
    haptics: bool(o.haptics, d.haptics),
    countAloud: bool(o.countAloud, d.countAloud),
    allowKneeling: bool(o.allowKneeling, d.allowKneeling),
    model: oneOf(o.model, ['auto', 'full', 'lite'] as const, d.model),
    showTracking: bool(o.showTracking, d.showTracking),
    recordForTuning: bool(o.recordForTuning, d.recordForTuning),
    orientation: oneOf(o.orientation, ['landscape', 'portrait'] as const, d.orientation),
    experience: oneOf(o.experience, ['guided', 'quick', null] as const, null),
    difficulty: oneOf(o.difficulty, ['easy', 'medium', 'hard'] as const, d.difficulty),
    rotationReminder: bool(o.rotationReminder, d.rotationReminder),
    views: normalizeViews(o.views),
    focus: Array.isArray(o.focus) ? [...new Set(o.focus.filter((e): e is Exercise => EXERCISE_IDS.includes(e as Exercise)))] : [],
    dailyGoal: oneOf(o.dailyGoal, ['none', 'light', 'regular', 'serious'] as const, d.dailyGoal),
    safety,
    backflip,
  };
}

function normalizeReminders(v: unknown): Settings['reminders'] {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS.reminders;
  const whole = (x: unknown, max: number, fallback: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max ? x : fallback);
  return { on: o.on === true, hour: whole(o.hour, 23, d.hour), minute: whole(o.minute, 59, d.minute) };
}

function normalizeBackflip(v: unknown, safety: SafetyFlag[]): BackflipSettings {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const at = typeof o.safetyAcceptedAt === 'number' && Number.isFinite(o.safetyAcceptedAt) ? o.safetyAcceptedAt : null;
  // On only with the safety check confirmed, and never with a health answer that rules it out
  // (given later, it turns backflips off).
  const blocked = safety.some((f) => BACKFLIP_BLOCKERS.includes(f));
  const version = typeof o.safetyVersion === 'number' && Number.isFinite(o.safetyVersion) ? o.safetyVersion : 0;
  // Confirmed before the current check (no 18+ line): off until it's confirmed again.
  const current = at !== null && version >= BACKFLIP_SAFETY_VERSION;
  return {
    enabled: o.enabled === true && current && !blocked,
    safetyAcceptedAt: current ? at : null,
    safetyVersion: current ? version : 0,
    screenTest: o.screenTest === true,
  };
}

function normalizeTargets(v: unknown): Partial<Record<Exercise, number>> {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const out: Partial<Record<Exercise, number>> = {};
  for (const e of EXERCISE_IDS) if (isTarget(e, o[e])) out[e] = o[e];
  return out;
}

/** The largest target for an exercise: reps, or seconds for a hold (backflips stay small). */
export function maxTarget(e: Exercise): number {
  return EXERCISES[e].kind === 'hold' ? 600 : e === 'backflip' ? 10 : 200;
}

/**
 * A valid target: one of the chips, or any whole number up to the exercise's maximum (a next step or
 * a program sets numbers like 12 or 0:50). Holds go in 5-second steps.
 */
export function isTarget(e: Exercise, v: unknown): v is number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > maxTarget(e)) return false;
  const chips = EXERCISES[e].kind === 'hold' ? HOLD_TARGETS : repTargets(e);
  if (chips.includes(v)) return true;
  return EXERCISES[e].kind === 'hold' ? v >= 10 && v % 5 === 0 : v >= 1;
}

/** This exercise's target: reps, or seconds of good form for planks. 0 = open. */
export function targetFor(s: Pick<Settings, 'targets' | 'targetReps' | 'targetHoldSec'>, e: Exercise): number {
  if (s.targets[e] !== undefined) return s.targets[e];
  if (EXERCISES[e].kind === 'hold') return s.targetHoldSec;
  // The shared rep target only where it's one of this exercise's own chips (30 isn't one for pull-ups).
  return repTargets(e).includes(s.targetReps) ? s.targetReps : 0;
}

function normalizeViews(v: unknown): Record<Exercise, CameraView> {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_VIEWS };
  // Front view only where the exercise supports it (push-ups, plank); a saved "front" for anything else reads as side-on.
  for (const e of EXERCISE_IDS) if (o[e] === 'side' || (o[e] === 'front' && EXERCISES[e].frontView)) out[e] = o[e] as CameraView;
  return out;
}

export function saveSettings(s: Settings): void {
  setHapticsOn(s.haptics);
  try {
    Storage.setItemSync(KEY, JSON.stringify(s));
  } catch {
    // Non-fatal: the setting just will not persist.
  }
}

const listeners = new Set<(s: Settings) => void>();
let current: Settings | null = null;

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(() => (current ??= loadSettings()));
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    let next = { ...(current ?? loadSettings()), ...patch };
    // A health answer that rules backflips out turns them off at once (and off the current exercise).
    if (next.backflip.enabled && next.safety.some((f) => BACKFLIP_BLOCKERS.includes(f))) {
      next = { ...next, backflip: { ...next.backflip, enabled: false }, exercise: next.exercise === 'backflip' ? 'pushup' : next.exercise };
    }
    current = next;
    saveSettings(next);
    listeners.forEach((l) => l(next));
  }, []);
  return [s, update];
}
