/**
 * Mouth shape for the 3D cartoon presenter, as pure numbers (tested). The mouth is laid on
 * the head surface by yaw (across) and pitch (up/down), so `build.ts` only has to turn these
 * rows into meshes: the dark opening between the lips, the upper teeth, the tongue and the
 * ink lines of the lips.
 */
import { clamp, lerp } from './gait.logic';

export interface MouthState {
  /** 0 closed to 1 wide open. */
  open: number;
  /** -1 narrow to 1 spread (E, S). */
  wide: number;
  /** 0 to 1 rounded lips (O, U, W). */
  round: number;
  /** -1 frown to 1 big smile. */
  smile: number;
  /** How much of the upper teeth shows, 0 to 1. */
  teeth: number;
  /** How much tongue shows, 0 to 1. */
  tongue: number;
  /** Lower lip tucked under the teeth (F, V), 0 to 1. */
  tuck: number;
}

export interface MouthRow {
  yaw: number;
  upper: number;
  lower: number;
  /** Bottom edge of the upper teeth (between `lower` and `upper`). */
  teethBottom: number;
  /** Top edge of the tongue (between `lower` and `upper`). */
  tongueTop: number;
}

/** Pitch on the head of the closed mouth's centre. */
export const MOUTH_PITCH = -0.55;
export const CLOSED_MOUTH: MouthState = {
  open: 0,
  wide: 0,
  round: 0,
  smile: 0.6,
  teeth: 0,
  tongue: 0,
  tuck: 0,
};

export function mouthRows(s: MouthState, n = 16): { half: number; rows: MouthRow[] } {
  const open = clamp(s.open, 0, 1);
  const round = clamp(s.round, 0, 1);
  const smile = clamp(s.smile, -1, 1);
  const half = 0.25 * (1 + 0.22 * clamp(s.wide, -1, 1) - 0.4 * round + 0.06 * Math.max(0, smile));
  // rounder lips make a fuller, more circular opening
  const k = lerp(0.85, 0.45, round);
  const tuck = 1 - 0.6 * clamp(s.tuck, 0, 1);
  const rows: MouthRow[] = [];
  for (let i = 0; i <= n; i += 1) {
    const x = -1 + (2 * i) / n;
    const prof = Math.pow(Math.max(0, 1 - x * x), k);
    const base = MOUTH_PITCH + 0.1 * smile * (1 - 0.6 * open) * x * x;
    const up = (0.035 * open + 0.03 * round * Math.min(1, open * 4)) * prof;
    const dn = (0.2 * open + 0.05 * round * Math.min(1, open * 4)) * prof * tuck;
    const upper = base + up;
    const lower = base - dn;
    const gap = upper - lower;
    const teethBottom = upper - Math.min(gap, 0.065 * clamp(s.teeth, 0, 1) * (1 - 0.4 * x * x));
    const tongueTop = lower + Math.min(gap * 0.55, 0.05 * clamp(s.tongue, 0, 1) * (1 - x * x));
    rows.push({ yaw: x * half, upper, lower, teethBottom, tongueTop });
  }
  return { half, rows };
}

/**
 * Resting lid angles (radians about the eye's x axis). `open`: the upper lid just covers the
 * top of the iris, as in a relaxed adult eye; `shut`: a blink; `low`: the lower lid touching
 * the bottom of the iris.
 */
export const LIDS = { open: -0.5, shut: 1.42, low: -0.08 } as const;

/**
 * Height of the lips' coloured part (pitch) at `x` across the mouth (-1 to 1 between the
 * corners). The upper lip has a cupid's bow: two peaks either side of a dip in the middle; the
 * lower lip is fuller, one soft curve. Both taper to nothing at the corners, thin as the mouth
 * opens or spreads (lips stretch) and thicken when rounded (lips push forward).
 */
export function lipHeights(
  x: number,
  s: Pick<MouthState, 'open' | 'wide' | 'round'>,
  fullness = 1,
): { upper: number; lower: number } {
  const ax = Math.min(1, Math.abs(x));
  const body = Math.pow(1 - ax * ax, 0.85);
  const bow = 1 - 0.2 * Math.exp(-((ax / 0.13) ** 2)) + 0.1 * Math.exp(-(((ax - 0.3) / 0.2) ** 2));
  const stretch =
    1 - 0.3 * clamp(s.open, 0, 1) - 0.14 * clamp(s.wide, 0, 1) + 0.25 * clamp(s.round, 0, 1);
  return {
    upper: 0.04 * fullness * stretch * body * bow,
    lower: 0.058 * fullness * stretch * body,
  };
}

/** How far the chin drops (head units) for an opening. */
export const jawDrop = (open: number): number => 0.02 * clamp(open, 0, 1);

/** Lower-lid lift (radians) for a smile: cheeks push the lower lids up on a real smile. */
export const cheekLift = (smile: number): number => 0.38 * clamp((smile - 0.75) / 0.25, 0, 1);
