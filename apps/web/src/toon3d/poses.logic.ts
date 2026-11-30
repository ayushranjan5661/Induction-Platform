/**
 * Arm, hand and head poses for the 3D cartoon presenter's gestures (pure data and
 * blending, unit-tested). Angles are radians in the rig's joint space:
 *
 * - `flex` swings the upper arm forward, `abd` lifts it out to the side, `twist` turns it
 *   about its own length (at a quarter turn a raised arm's elbow bends upward);
 * - `elbow` bends the forearm, `wristX` tips the hand forward, `wristY` turns the palm;
 * - `curl` bends index, middle and ring fingers into the palm (0 straight), `thumb`
 *   folds the thumb in (0 sticks out along the palm's front edge).
 *
 * "Left" and "right" in gesture names are the viewer's, as in the 2D presenter: the
 * presenter faces the camera, so pointing right uses its own left arm (`L`).
 */
import type { Gesture } from '@induction/shared';
import { envelope, lerp } from './gait.logic';

export interface ArmPose {
  flex: number;
  abd: number;
  twist: number;
  elbow: number;
  wristX: number;
  wristY: number;
  curl: [number, number, number];
  thumb: number;
}
export interface HeadPose {
  pitch: number;
  yaw: number;
  roll: number;
}
export interface GesturePose {
  /** The presenter's own left arm (screen right). */
  L?: ArmPose;
  /** The presenter's own right arm (screen left). */
  R?: ArmPose;
  head?: HeadPose;
  /** Upper body lean back (-) or forward (+). */
  lean?: number;
  /** Height of a hop off the floor, metres. */
  hop?: number;
}
export interface GestureDef {
  /** Seconds. */
  duration: number;
  pose(t: number): GesturePose;
}

export const REST: ArmPose = {
  flex: 0.04,
  abd: 0.12,
  twist: 0,
  elbow: 0.25,
  wristX: 0,
  wristY: 0,
  curl: [0.9, 1.05, 1.2],
  thumb: 0.55,
};

const arm = (p: Partial<ArmPose>): ArmPose => ({ ...REST, ...p });
const FIST: [number, number, number] = [1.7, 1.7, 1.7];
const OPEN: [number, number, number] = [0.08, 0.1, 0.14];
const POINT: [number, number, number] = [0, 1.7, 1.7];
const osc = (t: number, hz: number) => Math.sin(t * hz * Math.PI * 2);

export function blendArm(a: ArmPose, b: ArmPose, w: number): ArmPose {
  return {
    flex: lerp(a.flex, b.flex, w),
    abd: lerp(a.abd, b.abd, w),
    twist: lerp(a.twist, b.twist, w),
    elbow: lerp(a.elbow, b.elbow, w),
    wristX: lerp(a.wristX, b.wristX, w),
    wristY: lerp(a.wristY, b.wristY, w),
    curl: [
      lerp(a.curl[0], b.curl[0], w),
      lerp(a.curl[1], b.curl[1], w),
      lerp(a.curl[2], b.curl[2], w),
    ],
    thumb: lerp(a.thumb, b.thumb, w),
  };
}

const wave = (dur: number): GestureDef => ({
  duration: dur,
  pose: (t) => ({
    R: arm({
      abd: 1.3,
      flex: 0.3,
      twist: 1.45,
      elbow: 1.45 + 0.32 * osc(t, 2.2),
      wristY: 0.3,
      curl: OPEN,
      thumb: 0,
    }),
    head: { pitch: 0.04, yaw: -0.06, roll: -0.06 },
  }),
});
const point = (side: 'L' | 'R'): GestureDef => ({
  duration: 2.2,
  pose: () => ({
    [side]: arm({ abd: 1.25, flex: 0.35, elbow: 0.12, wristY: 0.2, curl: POINT, thumb: 1.0 }),
    head: { pitch: 0, yaw: side === 'L' ? 0.32 : -0.32, roll: 0 },
  }),
});
const count = (n: 1 | 2 | 3): GestureDef => ({
  duration: 2.2,
  pose: () => ({
    R: arm({
      abd: 0.5,
      flex: 0.4,
      twist: 1.2,
      elbow: 1.9,
      wristY: 0.4,
      curl: [0, n >= 2 ? 0 : 1.7, n >= 3 ? 0 : 1.7],
      thumb: 1.1,
    }),
    head: { pitch: 0.03, yaw: 0, roll: 0.04 },
  }),
});

/** Script gestures (Section 7.1) and player actions, by name. */
export const GESTURES_3D: Record<string, GestureDef> = {
  WAVE: wave(2.2),
  NOD: {
    duration: 1.3,
    pose: (t) => ({ head: { pitch: 0.16 * Math.max(0, osc(t, 1.6)), yaw: 0, roll: 0 } }),
  },
  THUMBS_UP: {
    duration: 2.0,
    pose: () => ({
      R: arm({ flex: 0.55, abd: 0.25, elbow: 1.45, curl: FIST, thumb: 0 }),
      head: { pitch: 0.05, yaw: -0.05, roll: -0.05 },
    }),
  },
  APPLAUD: {
    duration: 2.2,
    pose: (t) => {
      const c = 0.12 * osc(t, 3.2);
      return {
        L: arm({
          flex: 0.72,
          abd: -0.12 + c,
          twist: -0.75,
          elbow: 1.55,
          wristY: -0.5,
          curl: OPEN,
          thumb: 0.2,
        }),
        R: arm({
          flex: 0.72,
          abd: -0.12 + c,
          twist: -0.75,
          elbow: 1.55,
          wristY: -0.5,
          curl: OPEN,
          thumb: 0.2,
        }),
      };
    },
  },
  OPEN_ARMS: {
    duration: 2.2,
    pose: () => {
      const a = arm({
        abd: 0.85,
        flex: 0.45,
        twist: -0.4,
        elbow: 0.35,
        wristY: -0.6,
        curl: OPEN,
        thumb: 0.1,
      });
      return { L: a, R: a, lean: -0.03, head: { pitch: -0.05, yaw: 0, roll: 0 } };
    },
  },
  POINT_LEFT: point('R'),
  POINT_RIGHT: point('L'),
  SHOW_FRONT: {
    duration: 2.2,
    pose: () => {
      const a = arm({ flex: 0.38, abd: 0.32, elbow: 1.1, wristY: -1.2, curl: OPEN, thumb: 0.15 });
      return { L: a, R: a, lean: 0.03 };
    },
  },
  COUNT_ONE: count(1),
  COUNT_TWO: count(2),
  COUNT_THREE: count(3),
  THINK: {
    duration: 2.8,
    pose: () => ({
      R: arm({
        flex: 1.35,
        abd: -0.1,
        twist: -0.6,
        elbow: 2.6,
        wristX: -0.4,
        curl: [1.2, 1.4, 1.5],
        thumb: 0.4,
      }),
      L: arm({ flex: 0.45, abd: -0.38, elbow: 1.55, curl: [0.7, 0.8, 0.9] }),
      head: { pitch: -0.08, yaw: 0.1, roll: 0.12 },
    }),
  },
  HAND_ON_HEART: {
    duration: 2.6,
    pose: () => ({
      R: arm({
        flex: 0.6,
        abd: -0.2,
        twist: -0.9,
        elbow: 2.05,
        wristY: -0.4,
        curl: OPEN,
        thumb: 0.3,
      }),
      head: { pitch: 0.06, yaw: 0, roll: 0.08 },
    }),
  },
  CAUTION: {
    duration: 2.2,
    pose: () => ({
      R: arm({
        flex: 0.7,
        abd: 0.25,
        twist: -0.3,
        elbow: 1.35,
        wristX: -0.9,
        curl: OPEN,
        thumb: 0.1,
      }),
      head: { pitch: 0.06, yaw: 0, roll: 0 },
      lean: -0.02,
    }),
  },
  // player actions
  greet: wave(2.4),
  cheer: {
    duration: 1.8,
    pose: () => {
      const a = arm({ abd: 2.55, flex: 0.2, elbow: 0.35, curl: FIST, thumb: 0.9 });
      return { L: a, R: a, head: { pitch: -0.12, yaw: 0, roll: 0 }, lean: -0.04 };
    },
  },
  jump: {
    duration: 0.9,
    pose: (t) => ({
      hop: t > 0.15 && t < 0.7 ? 0.16 * Math.sin((Math.PI * (t - 0.15)) / 0.55) : 0,
    }),
  },
  laugh: {
    duration: 2.0,
    pose: (t) => ({
      L: arm({ flex: 0.45, abd: -0.3, elbow: 1.5, curl: OPEN }),
      head: { pitch: -0.16 + 0.05 * osc(t, 4), yaw: 0, roll: 0.05 },
      lean: -0.05 + 0.02 * osc(t, 4),
    }),
  },
  listen: {
    duration: 4.0,
    pose: () => {
      const a = arm({
        flex: 0.3,
        abd: -0.1,
        twist: -0.7,
        elbow: 1.35,
        wristY: -0.3,
        curl: [0.4, 0.5, 0.6],
      });
      return { L: a, R: a, head: { pitch: 0.04, yaw: 0, roll: 0.12 } };
    },
  },
  scratchHead: {
    duration: 2.4,
    pose: (t) => ({
      R: arm({
        abd: 2.05,
        flex: 0.3,
        twist: 1.5,
        elbow: 2.55 + 0.12 * osc(t, 3),
        curl: [0.6, 0.6, 0.7],
        thumb: 0.6,
      }),
      head: { pitch: 0.06, yaw: -0.08, roll: -0.14 },
    }),
  },
};
GESTURES_3D.nod = GESTURES_3D.NOD!;
GESTURES_3D.wave = GESTURES_3D.WAVE!;
GESTURES_3D.thumbsUp = GESTURES_3D.THUMBS_UP!;
GESTURES_3D.applaud = GESTURES_3D.APPLAUD!;
GESTURES_3D.think = GESTURES_3D.THINK!;

/** Script gestures that have a 3D pose (all except NONE). */
export function gestureFor(name: Gesture | string): GestureDef | null {
  return name === 'NONE' ? null : (GESTURES_3D[name] ?? null);
}

/**
 * A small open-hand beat that goes with speech: one forearm (or both) lifts, opens and
 * settles, the way people move their hands while they explain something.
 */
export function talkBeat(t: number, duration: number, both: boolean, side: 'L' | 'R'): GesturePose {
  const w = envelope(t, duration, 0.3, 0.5);
  const a = blendArm(
    REST,
    arm({ flex: 0.3, abd: 0.22, elbow: 1.0, wristY: -0.8, curl: [0.15, 0.2, 0.3], thumb: 0.2 }),
    w,
  );
  return both ? { L: a, R: a } : { [side]: a };
}

/** Facial settings per emotion: smile (-1 to 1), brow lift, inner-brow tilt (+ worried, - stern), lid droop. */
export interface FaceSet {
  smile: number;
  brow: number;
  tilt: number;
  lid: number;
  open: number;
  headRoll: number;
  headPitch: number;
}
export const EMOTION_FACE: Record<string, FaceSet> = {
  NEUTRAL: { smile: 0.25, brow: 0, tilt: 0, lid: 0.05, open: 0, headRoll: 0, headPitch: 0 },
  FRIENDLY: { smile: 0.7, brow: 0.12, tilt: 0, lid: 0, open: 0, headRoll: 0.04, headPitch: 0 },
  CHEERFUL: { smile: 1, brow: 0.3, tilt: 0, lid: 0, open: 0.18, headRoll: 0.05, headPitch: -0.02 },
  EXCITED: { smile: 1, brow: 0.5, tilt: 0, lid: -0.1, open: 0.32, headRoll: 0, headPitch: -0.04 },
  PROUD: { smile: 0.6, brow: 0.08, tilt: -0.05, lid: 0.12, open: 0, headRoll: 0, headPitch: -0.08 },
  HOPEFUL: { smile: 0.5, brow: 0.3, tilt: 0.25, lid: 0, open: 0, headRoll: 0.07, headPitch: -0.03 },
  EMPATHETIC: {
    smile: 0.15,
    brow: 0.18,
    tilt: 0.5,
    lid: 0.12,
    open: 0,
    headRoll: 0.1,
    headPitch: 0.04,
  },
  SERIOUS: {
    smile: -0.08,
    brow: -0.12,
    tilt: -0.35,
    lid: 0.2,
    open: 0,
    headRoll: 0,
    headPitch: 0.03,
  },
  ENCOURAGING: {
    smile: 0.8,
    brow: 0.22,
    tilt: 0.1,
    lid: 0,
    open: 0.05,
    headRoll: 0.06,
    headPitch: 0,
  },
};
