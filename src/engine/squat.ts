import type { EngineConfig } from './config';
import type { Calibration, PlankCheck } from './gates';
import { angleDeg } from './geometry';
import type { MissRecord, RepEvent, RepFault } from './repCounter';
import { percentile } from './smoothing';
import type { SideChain } from './types';

/**
 * Bodyweight squats, seen side-on with the phone standing in portrait 2–3 m away, the whole body in
 * view. Depth is the knee angle (hip–knee–ankle): about 175° standing, about 90° with the thighs
 * near level. A rep is standing → down to depth → standing again, and counts at the top.
 *
 * Form, on Medium and Hard: the chest folding far forward (the hip→shoulder line leaning well past
 * the usual 30–45° of a squat) and bouncing through a rep too fast.
 */

/** One frame's squat measurements. */
export interface SquatReading {
  t: number;
  /** Hip–knee–ankle angle (degrees, 180 = straight leg). */
  kneeDeg: number | null;
  /** Hip→shoulder line from vertical (degrees, 0 = upright). */
  leanDeg: number | null;
}

export function readSquat(chain: SideChain | null, t: number, cfg: EngineConfig): SquatReading | null {
  if (!chain) return null;
  const min = cfg.minVisibility;
  const v = chain.vis;
  const kneeDeg = v.hip >= min && v.knee >= min && v.ankle >= min ? angleDeg(chain.hip, chain.knee, chain.ankle) : null;
  let leanDeg: number | null = null;
  if (v.hip >= min && v.shoulder >= min) {
    const dx = chain.shoulder.x - chain.hip.x;
    const dy = chain.hip.y - chain.shoulder.y;
    if (Math.hypot(dx, dy) > 0) leanDeg = Math.abs((Math.atan2(Math.abs(dx), dy) * 180) / Math.PI);
  }
  return { t, kneeDeg, leanDeg };
}

/** Start: standing tall, legs straight, side-on. */
export function checkSquatStart(r: SquatReading | null, cfg: EngineConfig): PlankCheck {
  const s = cfg.squat;
  const standing = r !== null && r.kneeDeg !== null && r.kneeDeg >= s.standKneeDeg && r.leanDeg !== null && r.leanDeg <= s.standLeanDeg;
  return { ok: standing, issues: standing ? [] : ['stand-up'], variant: 'high' };
}

export type SquatPhase = 'top' | 'descending' | 'ascending' | 'resting';

interface Attempt {
  startT: number;
  bottomT: number | null;
  lowest: number;
  leans: number[];
}

/** As for push-ups: form is judged on how the rep mostly looked, not on one misread frame. */
const FORM_PCT = 0.15;

/**
 *   top ──(knees bend)──▶ descending ──(depth)──▶ ascending ──(standing)──▶ top  ⇒ rep
 *
 * - came back up before depth, after going a fair way down → miss "not-deep-enough"
 * - stayed down longer than `maxRepMs` → miss "too-slow", waits to stand up
 * - faster than `minRepMs` → noise; faster than `rushedRepMs` → counted, flagged "rushed"
 * - chest folded far forward at the bottom → counted, flagged "leaning-forward"
 *
 * "Standing" is measured from the user's own straight leg in the start hold, so a knee that never
 * quite locks out (or a slightly crooked phone) still finishes reps.
 */
export class SquatCounter {
  phase: SquatPhase = 'top';
  count = 0;
  private attempt: Attempt | null = null;
  private topDeg: number;

  constructor(
    private cfg: EngineConfig,
    cal: Pick<Calibration, 'kneeDeg'>,
  ) {
    this.topDeg = this.standFrom(cal);
  }

  restart(cal: Pick<Calibration, 'kneeDeg'>): void {
    this.phase = 'top';
    this.attempt = null;
    this.topDeg = this.standFrom(cal);
  }

  private standFrom(cal: Pick<Calibration, 'kneeDeg'>): number {
    const k = cal.kneeDeg;
    const s = this.cfg.squat;
    return k !== null && k !== undefined && Number.isFinite(k) ? Math.min(s.topDeg, k - s.topMarginDeg) : s.topDeg;
  }

  /** 0 standing, 1 at depth. Null when unknown. */
  depthProgress(r: SquatReading): number | null {
    if (r.kneeDeg === null) return null;
    const span = this.topDeg - this.cfg.squat.downDeg;
    return span > 0 ? Math.min(1, Math.max(0, (this.topDeg - r.kneeDeg) / span)) : null;
  }

  update(r: SquatReading): RepEvent | null {
    const s = this.cfg.squat;
    const k = r.kneeDeg;
    if (k === null) return null;
    const a = this.attempt;
    if (a) {
      a.lowest = Math.min(a.lowest, k);
      if (r.leanDeg !== null && k <= s.downDeg + 15) a.leans.push(r.leanDeg);
    }
    switch (this.phase) {
      case 'top':
        if (k < this.topDeg - s.leaveDeg) {
          this.phase = 'descending';
          this.attempt = { startT: r.t, bottomT: null, lowest: k, leans: [] };
        }
        return null;
      case 'descending': {
        if (r.t - a!.startT > s.maxRepMs) return this.abandon(r);
        if (k <= s.downDeg) {
          this.phase = 'ascending';
          a!.bottomT = r.t;
          return null;
        }
        if (k >= this.topDeg) {
          // Stood back up without reaching depth.
          this.phase = 'top';
          this.attempt = null;
          return a!.lowest <= s.partialDeg ? this.miss(r, 'not-deep-enough') : null;
        }
        return null;
      }
      case 'ascending':
        if (r.t - a!.startT > s.maxRepMs) return this.abandon(r);
        if (k >= this.topDeg) return this.complete(r);
        return null;
      case 'resting':
        if (k >= this.topDeg) {
          this.phase = 'top';
          this.attempt = null;
        }
        return null;
    }
  }

  private miss(r: SquatReading, reason: MissRecord['reason']): RepEvent {
    return { type: 'miss', miss: { t: r.t, reason, minElbowDeg: null } };
  }

  private abandon(r: SquatReading): RepEvent {
    this.phase = 'resting';
    this.attempt = null;
    return this.miss(r, 'too-slow');
  }

  private complete(r: SquatReading): RepEvent {
    const a = this.attempt!;
    const s = this.cfg.squat;
    this.phase = 'top';
    this.attempt = null;
    const durationMs = r.t - a.startT;
    if (durationMs < s.minRepMs) return { type: 'noise', t: r.t };
    const faults: RepFault[] = [];
    if (this.cfg.form.enabled) {
      const lean = percentile(a.leans, 1 - FORM_PCT);
      if (lean !== null && lean > s.leanFaultDeg) faults.push('leaning-forward');
      if (durationMs < s.rushedRepMs) faults.push('rushed');
    }
    this.count += 1;
    return {
      type: 'rep',
      rep: {
        index: this.count,
        startT: a.startT,
        bottomT: a.bottomT ?? r.t,
        endT: r.t,
        durationMs,
        minElbowDeg: null,
        maxElbowDeg: null,
        minBodyLineDeg: null,
        maxSag: 0,
        maxPike: 0,
        minKneeDeg: a.lowest,
        faults,
        score: Math.max(0, 100 - faults.length * 30),
        clean: faults.length === 0,
      },
    };
  }
}
