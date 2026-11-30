/**
 * Body mechanics applied after the animation each frame:
 *  - two-bone IK for the legs (thigh, shin, foot), so feet rest on the ground
 *    and never sink into it, with the knee bending in its natural direction;
 *  - pelvis drop when one foot needs to reach lower ground;
 *  - helpers to rotate a bone in world space (lean, head stabilisation).
 *
 * The ground is a height function; the app uses a flat floor today, and
 * uneven ground (stairs, ramps) only needs a different function.
 */
import { Object3D, Quaternion, Vector3 } from 'three';

const _q = new Quaternion();
const _pq = new Quaternion();

/** Rotate a bone by a world-space rotation, keeping its parent unchanged. */
export function rotateBoneWorld(bone: Object3D, worldRotation: Quaternion): void {
  if (!bone.parent) {
    bone.quaternion.premultiply(worldRotation);
    return;
  }
  bone.parent.getWorldQuaternion(_pq);
  bone.getWorldQuaternion(_q);
  _q.premultiply(worldRotation); // new world rotation
  bone.quaternion.copy(_pq.invert().multiply(_q));
  bone.updateMatrixWorld(true);
}

const _axisQ = new Quaternion();
export function rotateBoneAxis(bone: Object3D, axisWorld: Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-6) return;
  rotateBoneWorld(bone, _axisQ.setFromAxisAngle(axisWorld, angle));
}

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const ab = new Vector3();
const ac = new Vector3();
const bc = new Vector3();
const at = new Vector3();
const axis0 = new Vector3();
const axis1 = new Vector3();
const ba = new Vector3();

function safeAcos(x: number) {
  return Math.acos(Math.min(1, Math.max(-1, x)));
}

/**
 * Analytic two-bone IK: rotates `upper` and `middle` so the `end` bone reaches
 * `target`. `pole` (world) is a point the middle joint bends towards when the
 * chain is straight. Lengths come from the current pose, so any rig works.
 */
export function solveTwoBone(
  upper: Object3D,
  middle: Object3D,
  end: Object3D,
  target: Vector3,
  pole: Vector3,
): void {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a);
  middle.getWorldPosition(b);
  end.getWorldPosition(c);
  const lab = ab.subVectors(b, a).length();
  const lcb = bc.subVectors(b, c).length();
  if (lab < 1e-6 || lcb < 1e-6) return;
  const eps = 1e-4;
  const lat = Math.min(Math.max(at.subVectors(target, a).length(), eps), lab + lcb - eps);

  ac.subVectors(c, a);
  ab.subVectors(b, a);
  ba.subVectors(a, b);
  bc.subVectors(c, b);
  const acLen = ac.length();
  if (acLen < 1e-6) return;

  const acab0 = safeAcos(ac.clone().normalize().dot(ab.clone().normalize()));
  const babc0 = safeAcos(ba.clone().normalize().dot(bc.clone().normalize()));
  const acab1 = safeAcos((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat));
  const babc1 = safeAcos((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));

  // Bend plane: from the current knee, or from the pole when the leg is straight.
  axis0.crossVectors(ac, ab);
  if (axis0.lengthSq() < 1e-10) axis0.crossVectors(ac, b.clone().copy(pole).sub(a));
  if (axis0.lengthSq() < 1e-10) return;
  axis0.normalize();

  rotateBoneAxis(upper, axis0, acab1 - acab0);
  rotateBoneAxis(middle, axis0, babc1 - babc0);

  // Swing the whole chain so the end points at the target.
  end.getWorldPosition(c);
  ac.subVectors(c, a);
  at.subVectors(target, a);
  axis1.crossVectors(ac, at);
  if (axis1.lengthSq() < 1e-12) return;
  axis1.normalize();
  const swing = safeAcos(ac.normalize().dot(at.normalize()));
  rotateBoneAxis(upper, axis1, swing);
}

export type GroundHeight = (x: number, z: number) => number;
export const FLAT_GROUND: GroundHeight = () => 0;

export interface Leg {
  upper: Object3D;
  middle: Object3D;
  end: Object3D;
  /** Ankle height above the sole, metres (from the bind pose). */
  ankleHeight: number;
}

const foot = new Vector3();
const knee = new Vector3();
const target = new Vector3();
const pole = new Vector3();

/**
 * Keeps both feet on (and never under) the ground. Returns how far the pelvis
 * was lowered, so callers can display it.
 */
export function groundFeet(
  hips: Object3D,
  legs: Leg[],
  ground: GroundHeight,
  forwardWorld: Vector3,
  rootY: number,
): number {
  hips.updateWorldMatrix(true, true);
  // How far below the root each foot's ground is; the pelvis drops for the lowest.
  let drop = 0;
  for (const leg of legs) {
    leg.end.getWorldPosition(foot);
    drop = Math.min(drop, ground(foot.x, foot.z) - rootY);
  }
  if (drop < 0) {
    hips.position.y += drop / Math.max(hips.parent?.getWorldScale(new Vector3()).y ?? 1, 1e-6);
    hips.updateWorldMatrix(true, true);
  }
  for (const leg of legs) {
    leg.end.getWorldPosition(foot);
    const floor = ground(foot.x, foot.z) + leg.ankleHeight;
    // Only correct feet that sink below the floor; lifted feet (steps) keep the animation.
    if (foot.y >= floor - 1e-4) continue;
    target.set(foot.x, floor, foot.z);
    leg.middle.getWorldPosition(knee);
    pole.copy(knee).addScaledVector(forwardWorld, 0.5);
    solveTwoBone(leg.upper, leg.middle, leg.end, target, pole);
  }
  return drop;
}
