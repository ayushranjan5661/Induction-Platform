/**
 * Realistic 3D presenter: asset locations, logical animation names and tuning.
 *
 * No artwork ships with the app. Rigged GLB characters and motion-capture clips
 * (for example Mixamo) are dropped into `apps/web/public/avatars3d/` and listed
 * in `manifest.json` there (see the README in that folder). Anything missing is
 * reported and replaced by a fallback; nothing here assumes a file exists.
 */
import type { Emotion, Gesture } from '@induction/shared';

export type Body3D = 'male' | 'female';

/** Where the assets are served from (Vite serves `public/` at the root). */
export const AVATAR3D_BASE = '/avatars3d';
export const MANIFEST_URL = `${AVATAR3D_BASE}/manifest.json`;

/** Every animation the system knows. Each one may be missing; see FALLBACKS. */
export const ANIM_NAMES = [
  'idle',
  'breathe',
  'walkForward',
  'walkBackward',
  'walkLeft',
  'walkRight',
  'runForward',
  'turnLeft',
  'turnRight',
  'turnAround',
  'talk',
  'greet',
  'wave',
  'sitDown',
  'sitIdle',
  'standUp',
  'nod',
  'thumbsUp',
  'clap',
  'openArms',
  'pointLeft',
  'pointRight',
  'present',
  'think',
  'handOnHeart',
  'caution',
  'cheer',
  'laugh',
  'listen',
  'scratchHead',
] as const;
export type AnimName = (typeof ANIM_NAMES)[number];

/** Locomotion clips that share one synchronised walk phase. */
export const LOCOMOTION_ANIMS = [
  'walkForward',
  'walkBackward',
  'walkLeft',
  'walkRight',
  'runForward',
] as const satisfies readonly AnimName[];
export type LocomotionAnim = (typeof LOCOMOTION_ANIMS)[number];

/**
 * Clip names commonly found inside GLB files, matched case-insensitively after
 * dropping separators and prefixes such as `Armature|`. Used only when the
 * manifest does not name a file for the animation. Mixamo exports name every clip
 * "mixamo.com", so Mixamo clips must be listed by file in the manifest.
 */
export const CLIP_ALIASES: Record<AnimName, string[]> = {
  idle: ['idle', 'standingidle', 'happyidle', 'idle01'],
  breathe: ['breathingidle', 'breathe', 'breathing'],
  walkForward: ['walk', 'walking', 'walkforward', 'walkfwd'],
  walkBackward: ['walkback', 'walkbackward', 'walkingbackward', 'walkingbackwards'],
  walkLeft: ['leftstrafewalking', 'strafeleft', 'walkleft', 'walkingleft'],
  walkRight: ['rightstrafewalking', 'straferight', 'walkright', 'walkingright'],
  runForward: ['run', 'running', 'runforward', 'runfwd'],
  turnLeft: ['leftturn', 'turnleft'],
  turnRight: ['rightturn', 'turnright'],
  turnAround: ['turnaround', 'turn180', 'standingturn180'],
  talk: ['talk', 'talking'],
  greet: ['greet', 'greeting', 'standinggreeting'],
  wave: ['wave', 'waving'],
  sitDown: ['sitdown', 'standtosit', 'standingtosit'],
  sitIdle: ['sit', 'sitting', 'sittingidle', 'sitidle'],
  standUp: ['standup', 'sittostand', 'sittingtostanding'],
  nod: ['nod', 'headnod', 'yes', 'agree', 'agreeing'],
  thumbsUp: ['thumbsup', 'thumbup'],
  clap: ['clap', 'clapping', 'applaud'],
  openArms: ['openarms', 'welcome'],
  pointLeft: ['pointleft', 'pointingleft'],
  pointRight: ['pointright', 'pointing', 'pointingright'],
  present: ['present', 'presenting', 'explain', 'explaining'],
  think: ['think', 'thinking', 'thoughtful'],
  handOnHeart: ['handonheart', 'heart'],
  caution: ['caution', 'stop', 'warning'],
  cheer: ['cheer', 'cheering', 'victory'],
  laugh: ['laugh', 'laughing'],
  listen: ['listen', 'listening'],
  scratchHead: ['scratchhead', 'headscratch', 'confused'],
};

/**
 * What plays when an animation is missing. `reverse` plays the fallback
 * backwards (a reversed forward walk is a fair backward walk).
 */
export const FALLBACKS: Partial<Record<AnimName, { use: AnimName; reverse?: boolean }[]>> = {
  breathe: [{ use: 'idle' }],
  idle: [{ use: 'breathe' }],
  walkBackward: [{ use: 'walkForward', reverse: true }],
  walkLeft: [{ use: 'walkForward' }],
  walkRight: [{ use: 'walkForward' }],
  runForward: [{ use: 'walkForward' }],
  sitIdle: [{ use: 'idle' }],
  pointLeft: [{ use: 'present' }],
  pointRight: [{ use: 'present' }],
  laugh: [{ use: 'cheer' }],
};

/** Gestures from script segments, played on the upper body. */
export const GESTURE_TO_ANIM: Record<Gesture, AnimName | null> = {
  NONE: null,
  WAVE: 'wave',
  NOD: 'nod',
  THUMBS_UP: 'thumbsUp',
  APPLAUD: 'clap',
  OPEN_ARMS: 'openArms',
  POINT_LEFT: 'pointLeft',
  POINT_RIGHT: 'pointRight',
  SHOW_FRONT: 'present',
  COUNT_ONE: 'present',
  COUNT_TWO: 'present',
  COUNT_THREE: 'present',
  THINK: 'think',
  HAND_ON_HEART: 'handOnHeart',
  CAUTION: 'caution',
};

/** Movement tuning, metres and seconds. */
export const MOVE = {
  walkSpeed: 1.35,
  runSpeed: 3.6,
  backSpeed: 1.0,
  strafeSpeed: 1.1,
  /** Speeding up and slowing down, m/s². Slowing down is quicker, as in people. */
  accel: 2.6,
  decel: 4.2,
  /** Turning rate standing still and at walking speed, rad/s. */
  turnRateStill: 2.4,
  turnRateMoving: 2.0,
  /** Below this speed the avatar counts as standing. */
  standingSpeed: 0.08,
  /** Arrival radius when walking to a point. */
  arriveRadius: 0.06,
  /** Distance over which the avatar slows down before a point. */
  slowRadius: 0.9,
} as const;

/**
 * Speeds used when a clip is authored in place (no root motion to measure):
 * the speed the clip looks right at.
 */
export const DEFAULT_CLIP_SPEED: Record<LocomotionAnim, number> = {
  walkForward: 1.35,
  walkBackward: 1.0,
  walkLeft: 1.1,
  walkRight: 1.1,
  runForward: 3.6,
};

/** Turn rate a turn-in-place clip looks right at, when it has no root rotation to measure. */
export const DEFAULT_TURN_RATE = 1.6;

/** Crossfade time constants, seconds. */
export const FADE = {
  base: 0.22,
  overlayIn: 0.25,
  overlayOut: 0.4,
  oneShot: 0.3,
} as const;

/** How much of the upper body a talk clip takes while walking (arms keep swinging). */
export const TALK_WHILE_WALKING = 0.45;

/**
 * Facial expressions as ARKit blendshape weights (Apple's 52-shape set, also
 * used by most realistic character exporters). Unknown shapes are skipped.
 */
export const EXPRESSION_SHAPES: Record<Emotion, Record<string, number>> = {
  NEUTRAL: {},
  FRIENDLY: { mouthSmile: 0.32, cheekSquint: 0.12 },
  CHEERFUL: { mouthSmile: 0.6, cheekSquint: 0.3, browInnerUp: 0.12 },
  EXCITED: {
    mouthSmile: 0.7,
    cheekSquint: 0.3,
    eyeWide: 0.3,
    browOuterUp: 0.35,
    browInnerUp: 0.25,
  },
  PROUD: { mouthSmile: 0.4, cheekSquint: 0.15, browOuterUp: 0.1 },
  HOPEFUL: { mouthSmile: 0.28, browInnerUp: 0.35 },
  EMPATHETIC: { browInnerUp: 0.5, mouthFrown: 0.12, mouthSmile: 0.08 },
  SERIOUS: { browDown: 0.28, mouthPress: 0.22 },
  ENCOURAGING: { mouthSmile: 0.45, browOuterUp: 0.2, cheekSquint: 0.15 },
};

/** Camera framings. Heights are fractions of the character's height. */
export type Framing = 'full' | 'medium' | 'closeup';
export const FRAMING: Record<Framing, { lookAt: number; span: number }> = {
  full: { lookAt: 0.5, span: 1.3 },
  medium: { lookAt: 0.72, span: 0.62 },
  closeup: { lookAt: 0.9, span: 0.3 },
};

/** Expected size of a person; models far outside it are rescaled (centimetre exports). */
export const HUMAN_HEIGHT = 1.75;
