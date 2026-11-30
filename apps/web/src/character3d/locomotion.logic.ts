/**
 * Locomotion rules, free of Three.js so they can be tested.
 *
 * Movement direction and facing are separate: the avatar can face the camera
 * while stepping sideways, or walk while turning. Speed changes are limited
 * by acceleration, so starts, stops and walk-to-run changes are gradual.
 *
 * World axes: x right, z towards the camera, y up. Yaw 0 faces +z; positive
 * yaw turns to the avatar's left (counter-clockwise seen from above).
 */
import { DEFAULT_CLIP_SPEED, LOCOMOTION_ANIMS, MOVE, type LocomotionAnim } from './config';
import { clamp, smoothstep } from '../lib/math';

export { clamp, smoothstep };

export interface Vec2 {
  x: number;
  z: number;
}

export interface MoveState {
  position: Vec2;
  /** World velocity, m/s. */
  velocity: Vec2;
  yaw: number;
  /** Turning speed this frame, rad/s (positive = to the left). */
  yawRate: number;
}

export interface MoveInput {
  /**
   * Wanted movement relative to facing: `forward` +1 ahead, -1 back;
   * `right` +1 to the avatar's right. Length above 1 is clamped.
   */
  forward: number;
  right: number;
  run: boolean;
  /** Manual turning, -1 (right) to +1 (left). */
  turn: number;
  /** Turn to face this yaw (overrides `turn`). */
  faceYaw?: number | null;
  /** Walk to this point (overrides `forward`/`right`). */
  goTo?: Vec2 | null;
  /** Keep facing `faceYaw` while walking to `goTo` (otherwise face the way of travel). */
  strafeToGoal?: boolean;
}

export const STILL: MoveInput = { forward: 0, right: 0, run: false, turn: 0 };

export function initialMove(position: Vec2 = { x: 0, z: 0 }, yaw = 0): MoveState {
  return { position: { ...position }, velocity: { x: 0, z: 0 }, yaw, yawRate: 0 };
}

const TAU = Math.PI * 2;

/** Shortest signed angle from a to b, in (-π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

/** Facing direction for a yaw (world). */
export function forwardOf(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}
/** The avatar's right-hand side for a yaw (world). */
export function rightOf(yaw: number): Vec2 {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

/** World vector → (forward, right) in the avatar's frame. */
export function toLocal(v: Vec2, yaw: number): { forward: number; right: number } {
  const f = forwardOf(yaw);
  const r = rightOf(yaw);
  return { forward: v.x * f.x + v.z * f.z, right: v.x * r.x + v.z * r.z };
}

/** Yaw that faces along a world direction. */
export function yawOf(dir: Vec2): number {
  return Math.atan2(dir.x, dir.z);
}

/**
 * Top speed in a local direction: an ellipse that is fastest ahead, slower
 * backwards and sideways, like people.
 */
export function maxSpeedFor(forward: number, right: number, run: boolean): number {
  const len = Math.hypot(forward, right);
  if (len < 1e-6) return 0;
  const f = forward / len;
  const r = right / len;
  const ahead = run && f > 0.3 ? MOVE.runSpeed : MOVE.walkSpeed;
  const along = f >= 0 ? ahead : MOVE.backSpeed;
  // Ellipse radius in direction (f, r) with semi-axes `along` and `strafeSpeed`.
  return 1 / Math.hypot(f / along, r / MOVE.strafeSpeed);
}

function approach(current: Vec2, target: Vec2, maxStep: number): Vec2 {
  const dx = target.x - current.x;
  const dz = target.z - current.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxStep || d < 1e-9) return { ...target };
  return { x: current.x + (dx / d) * maxStep, z: current.z + (dz / d) * maxStep };
}

/** One movement step. */
export function stepMove(state: MoveState, input: MoveInput, dt: number): MoveState {
  if (dt <= 0) return state;
  let { forward, right } = input;
  let faceYaw = input.faceYaw ?? null;
  const speed = Math.hypot(state.velocity.x, state.velocity.z);

  // Walking to a point: steer, and slow down on arrival.
  let arriveScale = 1;
  if (input.goTo) {
    const dx = input.goTo.x - state.position.x;
    const dz = input.goTo.z - state.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > MOVE.arriveRadius) {
      const travelYaw = yawOf({ x: dx, z: dz });
      if (!input.strafeToGoal) faceYaw = travelYaw;
      const local = toLocal({ x: dx / dist, z: dz / dist }, state.yaw);
      // While facing far from the travel direction, turn first and step only a little.
      const alignment = input.strafeToGoal ? 1 : clamp((local.forward + 0.2) / 1.2, 0, 1);
      forward = local.forward * alignment;
      right = input.strafeToGoal ? local.right : local.right * alignment * 0.3;
      // Slow down in time to stop: v = sqrt(2·decel·dist), capped by the slow radius.
      arriveScale = Math.min(
        1,
        dist / MOVE.slowRadius,
        Math.sqrt(2 * MOVE.decel * dist) / MOVE.walkSpeed,
      );
    } else {
      forward = 0;
      right = 0;
    }
  }

  // Facing.
  let yawRate = 0;
  const turnRate = speed > MOVE.standingSpeed ? MOVE.turnRateMoving : MOVE.turnRateStill;
  if (faceYaw !== null) {
    const d = angleDelta(state.yaw, faceYaw);
    // Ease into the final angle instead of snapping at full rate.
    const wanted = clamp(d * 4, -turnRate, turnRate);
    yawRate = Math.abs(d) < 0.002 ? 0 : wanted;
  } else {
    yawRate = clamp(input.turn, -1, 1) * turnRate;
  }
  const smoothedRate = state.yawRate + (yawRate - state.yawRate) * follow(dt, 0.12);
  const yaw = state.yaw + smoothedRate * dt;

  // Velocity: desired speed in the local direction, rotated to world.
  const len = Math.hypot(forward, right);
  const dirF = len > 1 ? forward / len : forward;
  const dirR = len > 1 ? right / len : right;
  const top = maxSpeedFor(dirF, dirR, input.run) * Math.min(1, len) * arriveScale;
  const unitLen = Math.hypot(dirF, dirR) || 1;
  const f = forwardOf(yaw);
  const r = rightOf(yaw);
  const target: Vec2 = {
    x: ((f.x * dirF + r.x * dirR) / unitLen) * top,
    z: ((f.z * dirF + r.z * dirR) / unitLen) * top,
  };
  const targetSpeed = Math.hypot(target.x, target.z);
  const rate = targetSpeed >= speed ? MOVE.accel : MOVE.decel;
  const velocity = approach(state.velocity, target, rate * dt);

  return {
    position: { x: state.position.x + velocity.x * dt, z: state.position.z + velocity.z * dt },
    velocity,
    yaw,
    yawRate: smoothedRate,
  };
}

/* ------------------------------------------------------------------ */
/* Blend space                                                         */
/* ------------------------------------------------------------------ */

export interface LocomotionBlend {
  /** Weight of standing (idle or turning on the spot). */
  stand: number;
  /** Weights of the locomotion clips; with `stand` they sum to 1. */
  clips: Record<LocomotionAnim, number>;
  /** Shared walk phase speed, cycles per second. */
  phaseRate: number;
  /** Turning on the spot, -1 (right) to +1 (left), scaled by how much it shows. */
  turn: number;
}

export interface ClipInfo {
  /** Natural travel speed, m/s. */
  speed: number;
  /** Clip length, seconds. */
  duration: number;
}

/**
 * Directional blend: the local velocity's angle picks the two nearest of the
 * four walk directions, speed fades between standing, walking and running.
 * Each clip's own speed sets how fast the shared phase moves, so the feet keep
 * pace with the ground (no sliding).
 */
export function locomotionBlend(
  localForward: number,
  localRight: number,
  yawRate: number,
  info: Partial<Record<LocomotionAnim, ClipInfo>>,
): LocomotionBlend {
  const clips = Object.fromEntries(LOCOMOTION_ANIMS.map((n) => [n, 0])) as Record<
    LocomotionAnim,
    number
  >;
  const speed = Math.hypot(localForward, localRight);
  const move = smoothstep(MOVE.standingSpeed * 0.5, MOVE.walkSpeed * 0.45, speed);
  const stand = 1 - move;

  if (move > 0) {
    const angle = Math.atan2(localRight, localForward); // 0 ahead, +π/2 right
    const cardinal: [LocomotionAnim, number][] = [
      ['walkForward', 0],
      ['walkRight', Math.PI / 2],
      ['walkBackward', Math.PI],
      ['walkLeft', -Math.PI / 2],
    ];
    for (const [name, a] of cardinal) {
      const d = Math.abs(angleDelta(angle, a));
      clips[name] = Math.max(0, 1 - d / (Math.PI / 2)) * move;
    }
    // Forward share turns into running between walk and run speed.
    const run = smoothstep(MOVE.walkSpeed * 1.15, MOVE.runSpeed * 0.85, speed);
    clips.runForward = clips.walkForward * run;
    clips.walkForward *= 1 - run;
  }

  // Phase: average of each clip's cycles per second at this speed.
  let phaseRate = 0;
  let total = 0;
  for (const name of LOCOMOTION_ANIMS) {
    const w = clips[name];
    if (w <= 0) continue;
    const ci = info[name] ?? { speed: DEFAULT_CLIP_SPEED[name], duration: 1 };
    const clipSpeed = ci.speed > 0.05 ? ci.speed : DEFAULT_CLIP_SPEED[name];
    // Playback rate matching the ground speed, kept in a believable range.
    const playback = clamp(speed / clipSpeed, 0.55, 1.6);
    phaseRate += (w * playback) / Math.max(ci.duration, 0.1);
    total += w;
  }
  phaseRate = total > 0 ? phaseRate / total : 0;

  const turn = stand * clamp(yawRate / MOVE.turnRateStill, -1, 1);
  return { stand, clips, phaseRate, turn };
}

/** Exponential approach factor for a time constant (frame-rate independent). */
export function follow(dt: number, tau: number): number {
  return tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);
}
