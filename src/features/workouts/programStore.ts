import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';
import { judgeStage, programById, PROGRAMS, type StageResult } from './programs';
import type { Workout } from './workout';

/** Where someone is in each program they follow. */
export interface ProgramProgress {
  /** The stage up next (0-based). */
  stage: number;
  startedAt: number;
  /** When the last stage workout finished; null before the first. */
  lastAt: number | null;
  /** When the goal was reached; null while it's still under way. */
  completedAt: number | null;
}

export type ProgramState = Record<string, ProgramProgress>;

const KEY = 'programs.v1';
const KNOWN = new Set(PROGRAMS.map((p) => p.id));

const time = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

export function normalizePrograms(raw: unknown): ProgramState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: ProgramState = {};
  for (const [id, v] of Object.entries(o)) {
    const p = programById(id);
    if (!KNOWN.has(id) || !p || !v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const startedAt = time(r.startedAt);
    const stage = typeof r.stage === 'number' && Number.isInteger(r.stage) ? Math.min(Math.max(0, r.stage), p.stages.length - 1) : null;
    if (startedAt === null || stage === null) continue;
    out[id] = { stage, startedAt, lastAt: time(r.lastAt), completedAt: time(r.completedAt) };
  }
  return out;
}

let state: ProgramState | null = null;
const listeners = new Set<() => void>();

export function getPrograms(): ProgramState {
  if (state) return state;
  try {
    const raw = Storage.getItemSync(KEY);
    state = raw ? normalizePrograms(JSON.parse(raw)) : {};
  } catch {
    state = {};
  }
  return state;
}

function save(next: ProgramState): void {
  state = next;
  try {
    Storage.setItemSync(KEY, JSON.stringify(next));
  } catch {
    // Non-fatal: progress just won't outlive this launch.
  }
  for (const l of listeners) l();
}

export function usePrograms(): ProgramState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getPrograms,
  );
}

/** Start a program at its first stage (or from the start again, after finishing it). */
export function startProgram(id: string, now = Date.now()): void {
  if (!programById(id)) return;
  save({ ...getPrograms(), [id]: { stage: 0, startedAt: now, lastAt: null, completedAt: null } });
}

export function leaveProgram(id: string): void {
  const { [id]: _gone, ...rest } = getPrograms();
  save(rest);
}

/**
 * A program workout whose sets are all in: judge the stage and move on (or not). The result is kept
 * on the workout for its summary. Anything else is left alone.
 */
export function settleStage(w: Workout, now = Date.now()): StageResult | null {
  const ref = w.plan.program;
  const program = ref ? programById(ref.id) : undefined;
  const progress = ref ? getPrograms()[ref.id] : undefined;
  if (!ref || !program || !progress || w.result) return w.result ?? null;
  const result = judgeStage(
    program,
    ref.stage,
    w.sets.map((s) => s.value),
  );
  // Only the stage that was up next moves the program (an old stage done again changes nothing).
  if (progress.stage === ref.stage && !progress.completedAt) {
    save({
      ...getPrograms(),
      [ref.id]: {
        ...progress,
        lastAt: now,
        stage: result.kind === 'passed' ? result.next : progress.stage,
        completedAt: result.kind === 'complete' ? now : null,
      },
    });
  }
  w.result = result;
  return result;
}

/**
 * A set of a finished program workout had its count fixed: judge the stage again. A stage to repeat
 * can pass now; one that already moved the program on stays as it was.
 */
export function rejudgeStage(w: Workout, now = Date.now()): StageResult | null {
  if (w.result?.kind !== 'repeat') return w.result ?? null;
  w.result = undefined;
  return settleStage(w, now);
}
