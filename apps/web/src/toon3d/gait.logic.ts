/**
 * Pure rules for the 3D cartoon presenter's walk (no three.js, unit-tested).
 *
 * The walk follows how people move: feet stay planted while they carry weight and are
 * placed by two-bone IK, one gait clock drives both feet (60% stance, 40% swing, half a
 * cycle apart), each step lands ahead of where the body will be, cadence rises with
 * speed, and the body only stops after a settling step brings the feet side by side.
 */

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sstep = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
/** Frame-rate independent exponential approach of `a` toward `b`. */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  lerp(a, b, 1 - Math.exp(-rate * dt));
/** Wraps an angle into (-PI, PI]. */
export function wrapA(a: number): number {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x <= -Math.PI) x += 2 * Math.PI;
  return x;
}
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapA(b - a) * t;

/** A damped spring state: position and velocity. */
export interface Spring {
  x: number;
  v: number;
}
/** Advances a damped spring toward `target` (natural frequency `w`, damping ratio `z`). */
export function spring(s: Spring, target: number, dt: number, w: number, z: number): number {
  const n = dt > 0.017 ? 2 : 1;
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    const a = w * w * (target - s.x) - 2 * z * w * s.v;
    s.v += a * h;
    s.x += s.v * h;
  }
  return s.x;
}

export type Key = readonly [number, number];
/** Catmull-Rom curve through [x, y] keys. */
export function crCurve(keys: readonly Key[], x: number): number {
  const n = keys.length;
  if (x <= keys[0]![0]) return keys[0]![1];
  if (x >= keys[n - 1]![0]) return keys[n - 1]![1];
  let i = 1;
  while (keys[i]![0] < x) i += 1;
  const p0 = keys[Math.max(i - 2, 0)]!;
  const p1 = keys[i - 1]!;
  const p2 = keys[i]!;
  const p3 = keys[Math.min(i + 1, n - 1)]!;
  const h = p2[0] - p1[0];
  const t = (x - p1[0]) / h;
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * h;
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p1[1] +
    (t3 - 2 * t2 + t) * m1 +
    (-2 * t3 + 3 * t2) * p2[1] +
    (t3 - t2) * m2
  );
}
/** Smoothstep between keys (flat holds at each key). */
export function keyCurve(keys: readonly Key[], x: number): number {
  if (x <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i += 1) {
    const [x1, y1] = keys[i]!;
    if (x <= x1) {
      const [x0, y0] = keys[i - 1]!;
      return lerp(y0, y1, sstep((x - x0) / (x1 - x0)));
    }
  }
  return keys[keys.length - 1]![1];
}

/**
 * Body dimensions and walking speeds (metres, seconds). Adult proportions (spec v1.12): legs
 * about half the figure's height; speed and cadence scaled for the longer legs.
 */
export const GAIT = {
  thigh: 0.36,
  shin: 0.36,
  hipHalf: 0.085,
  hipDrop: 0.06,
  ankleY: 0.085,
  ankleZ: -0.04,
  heelZ: -0.112,
  ballZ: 0.07,
  footHalf: 0.092,
  toeOut: 0.09,
  /** Share of each foot's cycle spent on the ground. */
  duty: 0.6,
  /** Side-steps close up instead of crossing the feet. */
  minGap: 0.135,
  maxReach: 0.55,
  /** Walking speed forward, metres per second. */
  speed: 0.95,
  turnRate: 2.1,
} as const;
export const LEG_REACH = (GAIT.thigh + GAIT.shin) * 0.998;
/** Pelvis height when standing tall. */
export const STAND_H = GAIT.ankleY + (GAIT.thigh + GAIT.shin) * 0.993 + GAIT.hipDrop;

/** Foot pitch through stance and swing (radians, toe up positive): heel strike, flat, heel rise, toe-off. */
export const STANCE_PITCH: readonly Key[] = [
  [0, 0.3],
  [0.13, 0],
  [0.6, 0],
  [0.8, -0.2],
  [1, -0.62],
];
export const SWING_PITCH: readonly Key[] = [
  [0, -0.62],
  [0.25, -0.46],
  [0.55, -0.04],
  [0.8, 0.2],
  [1, 0.3],
];

/** Steps per second: rises with speed and while turning, like a person. */
export function cadenceFor(speed: number, turnRate: number): number {
  return 0.72 + 0.38 * clamp(speed / GAIT.speed, 0, 1.7) + 0.1 * Math.min(Math.abs(turnRate), 2);
}

export interface XZ {
  x: number;
  z: number;
}
export const fwdOf = (yaw: number): XZ => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
/** The body's own left (+x when facing +z). */
export const leftOf = (yaw: number): XZ => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });

/**
 * Where a swinging foot should land: ahead of the body by its velocity times the time
 * left in the swing plus half a stance, at its own side, never crossing the other foot
 * and never further than the leg reaches.
 */
export function stepTarget(args: {
  pos: XZ;
  vel: XZ;
  yaw: number;
  turn: number;
  cadence: number;
  /** This foot's phase (0 to 1); swing runs from `duty` to 1. */
  phase: number;
  /** +1 for the left foot, -1 for the right. */
  side: number;
  otherPlant: XZ;
  /** Distance of each foot's line from the body's centre line (narrower on a woman). */
  track?: number;
}): { x: number; z: number; yaw: number } {
  const { pos, vel, yaw, turn, cadence, phase, side, otherPlant } = args;
  const track = args.track ?? GAIT.footHalf;
  const remaining = (1 - phase) / cadence;
  const ahead = remaining + (GAIT.duty / cadence) * 0.5;
  const predYaw = yaw + turn * ahead * 0.6;
  const l = leftOf(predYaw);
  let x = pos.x + vel.x * ahead + l.x * side * track;
  let z = pos.z + vel.z * ahead + l.z * side * track;
  const gap = ((x - otherPlant.x) * l.x + (z - otherPlant.z) * l.z) * side;
  if (gap < GAIT.minGap) {
    x += l.x * side * (GAIT.minGap - gap);
    z += l.z * side * (GAIT.minGap - gap);
  }
  const dx = x - pos.x;
  const dz = z - pos.z;
  const d = Math.hypot(dx, dz);
  if (d > GAIT.maxReach) {
    x = pos.x + (dx / d) * GAIT.maxReach;
    z = pos.z + (dz / d) * GAIT.maxReach;
  }
  return { x, z, yaw: predYaw + side * GAIT.toeOut };
}

/**
 * Two-bone IK in the leg's plane: given the hip-to-ankle distance, returns the
 * (clamped) distance and the knee's offset along the hip-ankle line and toward the pole.
 */
export function kneeIk(dist: number, upper = GAIT.thigh, lower = GAIT.shin) {
  const d = clamp(dist, Math.abs(upper - lower) + 0.01, upper + lower - 0.0005);
  const ca = clamp((upper * upper + d * d - lower * lower) / (2 * upper * d), -1, 1);
  return { dist: d, along: upper * ca, out: upper * Math.sqrt(1 - ca * ca) };
}

/** Walking to a point and stopping there. */
export interface Approach {
  /** Target speed along the facing direction. */
  speed: number;
  /** Target turning rate (radians per second). */
  turn: number;
  arrived: boolean;
}
/**
 * Steers toward `target`: turns to face it (slowing down while badly aimed), eases off
 * near it, and once there turns on the spot to `faceYaw` (if given).
 */
export function approach(
  pos: XZ,
  yaw: number,
  target: XZ,
  faceYaw: number | null,
  pace: number = GAIT.speed,
): Approach {
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.06) {
    const delta = wrapA(Math.atan2(dx, dz) - yaw);
    const align = Math.max(0, Math.cos(delta));
    const ease = clamp(dist / 0.55, 0.25, 1);
    return {
      speed: pace * ease * align * align,
      turn: clamp(delta * 6, -5, 5),
      arrived: false,
    };
  }
  if (faceYaw === null) return { speed: 0, turn: 0, arrived: true };
  const delta = wrapA(faceYaw - yaw);
  if (Math.abs(delta) < 0.03) return { speed: 0, turn: 0, arrived: true };
  return { speed: 0, turn: clamp(delta * 4, -GAIT.turnRate, GAIT.turnRate), arrived: false };
}

/**
 * How strongly a one-shot gesture is applied `t` seconds in: eases in over `fadeIn`,
 * holds, and eases out over the last `fadeOut` seconds.
 */
export function envelope(t: number, duration: number, fadeIn = 0.35, fadeOut = 0.45): number {
  if (t <= 0 || t >= duration) return 0;
  return sstep(t / fadeIn) * sstep((duration - t) / fadeOut);
}
