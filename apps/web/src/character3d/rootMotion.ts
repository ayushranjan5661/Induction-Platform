/**
 * Root motion: motion-capture clips often move the hips through space (a walk
 * travels forward, a turn rotates). The avatar's position and facing are owned
 * by the movement controller instead, so this module
 *  - measures how fast a clip travels and how far it turns, and
 *  - removes that travel and turning from the hips track,
 * keeping the hips' natural sway, bob and twist. Playback is then matched to
 * the real movement speed, so the feet do not slide.
 */
import { Quaternion, Vector3 } from 'three';

export interface RootFrame {
  /** World up, expressed in the hips' parent space. */
  up: Vector3;
  /** The character's forward, in the hips' parent space. */
  forward: Vector3;
  /** Metres per unit in the hips' parent space. */
  scale: number;
}

export interface RootMotion {
  /** Average travel speed, m/s. */
  speed: number;
  /** Net travel over the clip, metres, in the character's frame at the start. */
  travelForward: number;
  travelRight: number;
  /** Net heading change over the clip, radians (positive = left). */
  yawDelta: number;
  duration: number;
}

export interface TrackData {
  times: ArrayLike<number>;
  values: Float32Array | number[];
}

const NO_MOTION = (duration: number): RootMotion => ({
  speed: 0,
  travelForward: 0,
  travelRight: 0,
  yawDelta: 0,
  duration,
});

/** Signed heading of a direction about `up`, measured from `forward`. */
function heading(dir: Vector3, frame: RootFrame): number {
  const right = new Vector3().crossVectors(frame.forward, frame.up); // character's right
  const f = dir.dot(frame.forward);
  const r = dir.dot(right);
  // Positive = to the left, matching yaw in locomotion.logic.ts.
  return Math.atan2(-r, f);
}

/**
 * Measures and strips root motion in place. `position` and `rotation` are the
 * hips' position (vec3) and quaternion tracks; either may be missing.
 */
export function extractRootMotion(
  position: TrackData | null,
  rotation: TrackData | null,
  duration: number,
  frame: RootFrame,
  strip = { translation: true, yaw: true },
): RootMotion {
  if (duration <= 0) return NO_MOTION(duration);
  const motion = NO_MOTION(duration);
  const up = frame.up.clone().normalize();

  if (rotation && rotation.times.length > 1) {
    const v = rotation.values;
    const g = (i: number) => v[i] ?? 0;
    const q0 = new Quaternion(g(0), g(1), g(2), g(3));
    // The hips' local axis that points character-forward at the first key.
    const localForward = frame.forward.clone().applyQuaternion(q0.clone().invert());
    const q = new Quaternion();
    const dir = new Vector3();
    const fix = new Quaternion();
    let prev = 0;
    let unwrapped = 0;
    for (let k = 0; k < rotation.times.length; k += 1) {
      q.set(g(k * 4), g(k * 4 + 1), g(k * 4 + 2), g(k * 4 + 3));
      dir.copy(localForward).applyQuaternion(q);
      dir.addScaledVector(up, -dir.dot(up));
      const h = dir.lengthSq() > 1e-8 ? heading(dir.normalize(), frame) : prev;
      let d = h - prev;
      if (k > 0) {
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        unwrapped += d;
      } else {
        unwrapped = 0;
      }
      prev = h;
      if (strip.yaw && Math.abs(unwrapped) > 1e-6) {
        fix.setFromAxisAngle(up, -unwrapped).multiply(q);
        v[k * 4] = fix.x;
        v[k * 4 + 1] = fix.y;
        v[k * 4 + 2] = fix.z;
        v[k * 4 + 3] = fix.w;
      }
    }
    motion.yawDelta = unwrapped;
  }

  if (position && position.times.length > 1) {
    const v = position.values;
    const g = (i: number) => v[i] ?? 0;
    const times = position.times;
    const n = times.length;
    const start = new Vector3(g(0), g(1), g(2));
    const end = new Vector3(g((n - 1) * 3), g((n - 1) * 3 + 1), g((n - 1) * 3 + 2));
    const travel = end.sub(start);
    travel.addScaledVector(up, -travel.dot(up)); // horizontal only
    const right = new Vector3().crossVectors(frame.forward, up);
    motion.travelForward = travel.dot(frame.forward) * frame.scale;
    motion.travelRight = travel.dot(right) * frame.scale;
    const t0 = times[0] ?? 0;
    const span = (times[n - 1] ?? 0) - t0 || duration;
    motion.speed = (travel.length() * frame.scale) / span;
    if (strip.translation) {
      // Remove the steady travel only; the hips' own sway and bob stay.
      for (let k = 0; k < n; k += 1) {
        const s = ((times[k] ?? 0) - t0) / span;
        v[k * 3] = g(k * 3) - travel.x * s;
        v[k * 3 + 1] = g(k * 3 + 1) - travel.y * s;
        v[k * 3 + 2] = g(k * 3 + 2) - travel.z * s;
      }
    }
  }
  return motion;
}
