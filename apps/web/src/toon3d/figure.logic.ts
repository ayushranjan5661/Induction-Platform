/**
 * Pure rules for how a 3D presenter's body and movement differ between a masculine and a
 * feminine figure (no three.js, unit-tested). `build.ts` reads the body measurements and
 * `ToonPresenter.ts` the movement style.
 *
 * Masculine: broad shoulders over narrow hips (a V-taper), a flat chest plane, thicker neck,
 * arms and wrists, larger hands and feet, a wider stance and a walk led by the shoulders.
 * Feminine: narrower, softer shoulders, a defined waist over wider hips, a bust, slimmer
 * limbs with shaped calves, smaller hands and feet, a narrow stance with the weight resting
 * on one leg, and a walk with more hip sway and roll and arms carried closer to the body.
 */

export type Figure = 'masculine' | 'feminine';

/** The figure for a presenter: its own setting, else the gender of its voice. */
export function figureOf(figure: Figure | undefined, voiceGender?: 'female' | 'male'): Figure {
  if (figure) return figure;
  return voiceGender === 'female' ? 'feminine' : 'masculine';
}

/** A soft swelling on the front of the torso: a bust, or a chest plane. */
export interface ChestShape {
  /** Radius added at the peak, in torso profile units. */
  depth: number;
  /** Height of the peak in torso profile units. */
  y: number;
  /** Angle of each peak from the front centre (radians). */
  a: number;
  /** Spread toward the side (radians) and across the centre (bridged by the cloth). */
  spread: number;
  inner: number;
  /** Vertical spread above and below the peak. */
  up: number;
  down: number;
}

export interface FigureBody {
  /** The top's profile, [radius, height] in torso units, from the hem up to the neck. */
  torso: readonly (readonly [number, number])[];
  chest: ChestShape;
  /** Seat (hips) half-width and depth, metres. */
  seat: readonly [number, number];
  /** Shoulder joint from the centre line (before the build factor). */
  shoulderX: number;
  deltoid: number;
  /** Capsule radii [top, bottom]. */
  upperArm: readonly [number, number];
  forearm: readonly [number, number];
  bareForearm: readonly [number, number];
  neck: readonly [number, number];
  thigh: readonly [number, number];
  knee: number;
  shin: readonly [number, number];
  bareThigh: readonly [number, number];
  bareKnee: number;
  calf: readonly [number, number];
  ankle: number;
  /** Scale of the hand, and of finger thickness on top of it. */
  hand: number;
  finger: number;
  /** Scale of the shoe's width and length. */
  foot: number;
  /** Scale of the eyes, lip fullness and head. */
  eye: number;
  lips: number;
  head: number;
}

export const FIGURE_BODY: Record<Figure, FigureBody> = {
  masculine: {
    torso: [
      [0.175, -0.09],
      [0.181, -0.05],
      [0.184, 0.05],
      [0.198, 0.16],
      [0.204, 0.25],
      [0.2, 0.3],
      [0.188, 0.326],
      [0.154, 0.344],
      [0.112, 0.352],
      [0.076, 0.356],
      [0.05, 0.358],
    ],
    chest: { depth: 0.012, y: 0.21, a: 0.5, spread: 0.38, inner: 0.6, up: 0.08, down: 0.035 },
    seat: [0.148, 0.098],
    shoulderX: 0.194,
    deltoid: 0.058,
    upperArm: [0.054, 0.045],
    forearm: [0.046, 0.036],
    bareForearm: [0.046, 0.037],
    neck: [0.06, 0.066],
    thigh: [0.08, 0.064],
    knee: 0.062,
    shin: [0.062, 0.056],
    bareThigh: [0.066, 0.054],
    bareKnee: 0.052,
    calf: [0.056, 0.037],
    ankle: 0.038,
    hand: 1.04,
    finger: 1.06,
    foot: 1.03,
    eye: 1.06,
    lips: 0.9,
    head: 1,
  },
  feminine: {
    torso: [
      // the hem lies over the hips, so it is wider than the seat beneath it
      [0.198, -0.09],
      [0.196, -0.05],
      [0.17, 0],
      [0.148, 0.05],
      [0.158, 0.12],
      [0.172, 0.2],
      [0.178, 0.27],
      [0.174, 0.3],
      [0.164, 0.326],
      [0.134, 0.344],
      [0.098, 0.352],
      [0.067, 0.356],
      [0.046, 0.358],
    ],
    // the bust projects forward and returns cleanly underneath; it does not wrap round toward
    // the arm (a wide side spread reads as a barrel chest in profile)
    chest: { depth: 0.066, y: 0.19, a: 0.4, spread: 0.24, inner: 0.5, up: 0.085, down: 0.046 },
    seat: [0.172, 0.11],
    shoulderX: 0.17,
    deltoid: 0.049,
    upperArm: [0.045, 0.037],
    forearm: [0.04, 0.031],
    bareForearm: [0.04, 0.031],
    neck: [0.052, 0.057],
    thigh: [0.084, 0.058],
    knee: 0.058,
    shin: [0.058, 0.05],
    bareThigh: [0.068, 0.052],
    bareKnee: 0.047,
    calf: [0.052, 0.031],
    ankle: 0.033,
    hand: 0.9,
    finger: 0.88,
    foot: 0.9,
    eye: 1.15,
    lips: 1.3,
    head: 0.97,
  },
};

/** How a figure stands and walks. Distances in metres, angles in radians. */
export interface FigureMotion {
  /** Half the gap between the feet: standing, and walking (feminine steps land near a line). */
  stand: number;
  track: number;
  /** Sideways shift and roll of the hips with each step. */
  hipSway: number;
  hipRoll: number;
  /** Hip turn per metre the feet are apart, and its limit. */
  hipTwist: number;
  hipTwistMax: number;
  /** Idle weight shift: slow sway and roll, plus a resting lean onto one leg. */
  idleSway: number;
  idleRoll: number;
  restShift: number;
  restRoll: number;
  /** Shoulders turning against the hips (multiple of the hip turn). */
  shoulderTwist: number;
  /** Arm swing per metre of step, how far the arms hang from the body, and elbow bend. */
  armSwing: number;
  armAbd: number;
  elbow: number;
  /** Resting head tilt. */
  headTilt: number;
}

export const FIGURE_MOTION: Record<Figure, FigureMotion> = {
  masculine: {
    stand: 0.1,
    track: 0.095,
    hipSway: 0.022,
    hipRoll: 0.04,
    hipTwist: 0.32,
    hipTwistMax: 0.12,
    idleSway: 0.01,
    idleRoll: 0.015,
    restShift: 0.004,
    restRoll: 0.01,
    shoulderTwist: 1.7,
    armSwing: 1.45,
    armAbd: 0.15,
    elbow: 0.2,
    headTilt: 0,
  },
  feminine: {
    stand: 0.066,
    track: 0.07,
    hipSway: 0.03,
    hipRoll: 0.075,
    hipTwist: 0.44,
    hipTwistMax: 0.17,
    idleSway: 0.014,
    idleRoll: 0.03,
    restShift: 0.012,
    restRoll: 0.035,
    shoulderTwist: 1.15,
    armSwing: 1.15,
    armAbd: 0.1,
    elbow: 0.3,
    headTilt: 0.035,
  },
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Radius added to the torso at an angle (0 = front centre) and height: two soft peaks either
 * side of the front, bridged across the centre as cloth would be, rounder underneath than
 * above, and nothing at the sides, back, waist or hem.
 */
export function chestAt(c: ChestShape, a: number, y: number): number {
  const off = Math.abs(wrap(a)) - c.a;
  const sa = off < 0 ? c.inner : c.spread;
  const dy = y - c.y;
  const sy = dy > 0 ? c.up : c.down;
  return c.depth * Math.exp(-0.5 * (off / sa) ** 2) * Math.exp(-0.5 * (dy / sy) ** 2);
}

/** Torso radius at a height, from a profile (clamped at its ends). */
export function profileAt(prof: FigureBody['torso'], y: number): number {
  if (y <= prof[0]![1]) return prof[0]![0];
  for (let i = 1; i < prof.length; i += 1) {
    const [r1, y1] = prof[i]!;
    const [r0, y0] = prof[i - 1]!;
    if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return prof[prof.length - 1]![0];
}

/** Narrowest torso radius between the hem and the ribs (the waist). */
export function waistOf(b: FigureBody): number {
  let w = Infinity;
  for (let y = -0.05; y <= 0.12; y += 0.005) w = Math.min(w, profileAt(b.torso, y));
  return w;
}
