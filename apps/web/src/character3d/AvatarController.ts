/**
 * One realistic avatar: ties movement, the body state, the animation layers,
 * body mechanics (lean, breathing, head stabilisation, gaze, foot IK) and the
 * face together, and exposes simple commands (walk, turn, sit, talk, wave…).
 *
 * Frame order: movement → animation (mixer) → mechanics on top of the pose →
 * feet onto the ground → face. Everything after the mixer is re-applied every
 * frame, because the mixer rewrites the bones.
 */
import type { Emotion, Gesture } from '@induction/shared';
import { Object3D, Quaternion, Vector3, type Group } from 'three';
import { AnimationController, type AnimDebug } from './AnimationController';
import type { PreparedClip } from './assets';
import { GESTURE_TO_ANIM, LOCOMOTION_ANIMS, MOVE, type AnimName } from './config';
import { FacialController, type LipSyncMode } from './facial';
import {
  FLAT_GROUND,
  groundFeet,
  rotateBoneAxis,
  rotateBoneWorld,
  type GroundHeight,
  type Leg,
} from './ik';
import {
  STILL,
  angleDelta,
  clamp,
  follow,
  forwardOf,
  initialMove,
  locomotionBlend,
  rightOf,
  stepMove,
  toLocal,
  type LocomotionBlend,
  type MoveInput,
  type MoveState,
  type Vec2,
} from './locomotion.logic';
import {
  INITIAL_BODY,
  bodyReducer,
  canMove,
  describe,
  type BodyEvent,
  type BodyState,
} from './posture.logic';
import type { Rig } from './rig';

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);

// Per-frame scratch (one avatar updates at a time; the helpers keep no references).
const _fwd = new Vector3();
const _right = new Vector3();
const _feetFwd = new Vector3();
const _hq = new Quaternion();
const _rot = new Quaternion();
const _full = new Quaternion();
const _up = new Vector3();
const _level = new Vector3();
const _headPos = new Vector3();
const _dir = new Vector3();
const _desired = new Vector3();
const _current = new Vector3();
const _headFwd = new Vector3();
const _eyePos = new Vector3();
const _want = new Vector3();

export interface AvatarSnapshot {
  state: string;
  posture: BodyState['posture'];
  speed: number;
  localForward: number;
  localRight: number;
  yaw: number;
  yawRate: number;
  position: Vec2;
  anim: AnimDebug;
  lipSync: LipSyncMode;
  ik: boolean;
}

export class AvatarController {
  readonly anim: AnimationController;
  readonly face: FacialController;
  private move: MoveState;
  private input: MoveInput = { ...STILL };
  private body: BodyState = INITIAL_BODY;
  private faceTarget: number | null = null;
  private goal: { point: Vec2; faceAfter: number | null; strafe: boolean } | null = null;
  private blend: LocomotionBlend;
  private talking = false;
  private clock = 0;
  private nodStart = -1;
  private accel = 0;
  private lastVel: Vec2 = { x: 0, z: 0 };
  private lookYaw = 0;
  private lookPitch = 0;
  private rootMotionActive = false;
  ikEnabled = true;
  /** Animate movement without changing position (dev lab). */
  inPlace = false;
  ground: GroundHeight = FLAT_GROUND;

  // Bind-pose axes: which local direction of each bone points forward / up.
  private readonly headForward: Vector3 | null = null;
  private readonly headUp: Vector3 | null = null;
  private readonly eyes: { bone: Object3D; forward: Vector3 }[] = [];
  private readonly legs: Leg[] = [];

  constructor(
    /** The object moved and turned through the world; the model sits inside it, facing +z. */
    readonly holder: Group,
    private readonly rig: Rig,
    clips: Map<AnimName, PreparedClip>,
    model: Object3D,
  ) {
    this.move = initialMove({ x: holder.position.x, z: holder.position.z }, holder.rotation.y);
    this.anim = new AnimationController(model, clips);
    this.face = new FacialController(model, rig.bones.jaw);
    this.blend = locomotionBlend(0, 0, 0, {});

    // Read bind-pose axes with the holder unturned.
    const saved = holder.quaternion.clone();
    holder.quaternion.identity();
    holder.updateMatrixWorld(true);
    const local = (bone: Object3D, world: Vector3) =>
      world.clone().applyQuaternion(bone.getWorldQuaternion(new Quaternion()).invert()).normalize();
    const { head, leftEye, rightEye } = rig.bones;
    if (head) {
      this.headForward = local(head, FORWARD);
      this.headUp = local(head, UP);
    }
    for (const eye of [leftEye, rightEye])
      if (eye) this.eyes.push({ bone: eye, forward: local(eye, FORWARD) });
    const b = rig.bones;
    const legSets: [Object3D | undefined, Object3D | undefined, Object3D | undefined][] = [
      [b.leftUpLeg, b.leftLeg, b.leftFoot],
      [b.rightUpLeg, b.rightLeg, b.rightFoot],
    ];
    for (const [upper, middle, end] of legSets) {
      if (!upper || !middle || !end) continue;
      const p = end.getWorldPosition(new Vector3());
      this.legs.push({ upper, middle, end, ankleHeight: Math.max(0.02, p.y - holder.position.y) });
    }
    holder.quaternion.copy(saved);
    holder.updateMatrixWorld(true);
  }

  /* ---------------------------- commands ---------------------------- */

  /** Manual movement (keyboard, lab buttons). Cancels any walk-to target. */
  setInput(input: Partial<MoveInput>): void {
    this.input = { ...this.input, ...input };
    if (input.forward || input.right) this.goal = null;
    if (input.turn) this.faceTarget = null;
  }

  stop(): void {
    this.input = { ...STILL };
    this.goal = null;
    this.faceTarget = null;
  }

  /** Walk to a point; afterwards face `faceAfter` (yaw) if given. */
  goTo(point: Vec2, faceAfter: number | null = null, strafe = false): void {
    this.goal = { point, faceAfter, strafe };
  }

  faceYaw(yaw: number): void {
    this.faceTarget = yaw;
  }

  /** Turn 180°: the turn-around clip when standing still, otherwise a steady turn. */
  turnAround(): void {
    const speed = Math.hypot(this.move.velocity.x, this.move.velocity.z);
    if (speed < MOVE.standingSpeed && this.anim.hasOwn('turnAround') && canMove(this.body)) {
      this.dispatch({ type: 'oneShot', name: 'turnAround' });
    } else {
      this.faceTarget = (this.faceTarget ?? this.move.yaw) + Math.PI;
    }
  }

  sit(): void {
    this.stop();
    this.dispatch({ type: 'sit' });
  }

  stand(): void {
    this.dispatch({ type: 'stand' });
  }

  greet(): boolean {
    // A full-body greeting when standing still, otherwise on the upper body.
    const still = Math.hypot(this.move.velocity.x, this.move.velocity.z) < MOVE.standingSpeed;
    if (still && canMove(this.body) && this.anim.hasOwn('greet')) {
      this.dispatch({ type: 'oneShot', name: 'greet' });
      return true;
    }
    return this.anim.playOverlay('greet') || this.anim.playOverlay('wave');
  }

  /** Upper-body animation by name (wave, cheer, nod…). */
  play(name: AnimName): boolean {
    if (this.anim.playOverlay(name)) return true;
    if (name === 'nod') {
      this.nodStart = this.clock;
      return true;
    }
    return false;
  }

  gesture(g: Gesture): boolean {
    const name = GESTURE_TO_ANIM[g];
    return name ? this.play(name) : false;
  }

  setTalking(on: boolean): void {
    this.talking = on;
    this.face.setSpeaking(on);
  }

  speakWord(text: string, ms: number): void {
    this.face.speakWord(text, ms);
  }

  setEmotion(e: Emotion): void {
    this.face.setEmotion(e);
  }

  get posture(): BodyState['posture'] {
    return this.body.posture;
  }

  private dispatch(e: BodyEvent): void {
    // Postures and full-body moves need their own clips; a fallback (idle for sitting) would look wrong.
    this.body = bodyReducer(this.body, e, { has: (n) => this.anim.hasOwn(n) });
  }

  /* ----------------------------- frame ----------------------------- */

  update(rawDt: number, lookTarget: Vector3 | null): void {
    const dt = Math.min(rawDt, 1 / 20);
    if (dt <= 0) return;
    this.clock += dt;

    // 1. Movement, or root motion from a full-body clip.
    if (canMove(this.body)) {
      let faceYaw = this.faceTarget;
      // Keep steering until the turn has settled, so an overshoot is corrected.
      if (
        faceYaw !== null &&
        Math.abs(angleDelta(this.move.yaw, faceYaw)) < 0.01 &&
        Math.abs(this.move.yawRate) < 0.05
      ) {
        this.faceTarget = null;
        faceYaw = null;
      }
      const input: MoveInput = { ...this.input, faceYaw };
      if (this.goal) {
        input.goTo = this.goal.point;
        input.strafeToGoal = this.goal.strafe;
        const dist = Math.hypot(
          this.goal.point.x - this.move.position.x,
          this.goal.point.z - this.move.position.z,
        );
        if (dist <= MOVE.arriveRadius) {
          if (this.goal.faceAfter !== null) this.faceTarget = this.goal.faceAfter;
          this.goal = null;
          input.goTo = null;
        }
      }
      // Leaving a full-body clip: its root motion must not carry on as turning or drifting.
      if (this.rootMotionActive) this.move = { ...this.move, velocity: { x: 0, z: 0 }, yawRate: 0 };
      this.rootMotionActive = false;
      const before = this.move.position;
      this.move = stepMove(this.move, input, dt);
      // Treadmill: animate as if moving but stay on the spot (testing animation on its own).
      if (this.inPlace) this.move = { ...this.move, position: before };
    } else {
      this.rootMotionActive = true;
      this.applyRootMotion(dt);
    }
    this.holder.position.x = this.move.position.x;
    this.holder.position.z = this.move.position.z;
    this.holder.rotation.set(0, this.move.yaw, 0);

    // 2. Animation.
    const local = toLocal(this.move.velocity, this.move.yaw);
    this.blend = canMove(this.body)
      ? locomotionBlend(local.forward, local.right, this.move.yawRate, this.anim.locomotionInfo())
      : locomotionBlend(0, 0, 0, {});
    this.anim.update(dt, this.body, this.blend, this.talking, this.move.yawRate);
    for (const name of this.anim.takeFinished()) this.dispatch({ type: 'finished', name });
    this.holder.updateMatrixWorld(true);

    // 3. Body mechanics on top of the animation.
    const speed = Math.hypot(local.forward, local.right);
    const a = (local.forward - toLocal(this.lastVel, this.move.yaw).forward) / dt;
    this.accel += (clamp(a, -6, 6) - this.accel) * follow(dt, 0.15);
    this.lastVel = { ...this.move.velocity };
    this.mechanics(dt, speed, lookTarget);

    // 4. Feet on the ground.
    if (this.ikEnabled && this.rig.bones.hips && this.legs.length === 2) {
      const f = forwardOf(this.move.yaw);
      groundFeet(
        this.rig.bones.hips,
        this.legs,
        this.ground,
        _feetFwd.set(f.x, 0, f.z),
        this.holder.position.y,
      );
    }

    // 5. Face.
    this.face.update(dt);
  }

  private applyRootMotion(dt: number): void {
    const name =
      this.body.oneShot ??
      (this.body.posture === 'sittingDown'
        ? 'sitDown'
        : this.body.posture === 'standingUp'
          ? 'standUp'
          : null);
    const p = name ? this.anim.prepared(name) : null;
    this.move = { ...this.move, velocity: { x: 0, z: 0 }, yawRate: 0 };
    if (!p || p.clip.duration <= 0) return;
    const f = dt / p.clip.duration;
    const fw = forwardOf(this.move.yaw);
    const rt = rightOf(this.move.yaw);
    const dx = (fw.x * p.motion.travelForward + rt.x * p.motion.travelRight) * f;
    const dz = (fw.z * p.motion.travelForward + rt.z * p.motion.travelRight) * f;
    this.move = {
      position: { x: this.move.position.x + dx, z: this.move.position.z + dz },
      velocity: { x: dx / dt, z: dz / dt },
      yaw: this.move.yaw + p.motion.yawDelta * f,
      yawRate: p.motion.yawDelta / p.clip.duration,
    };
  }

  private mechanics(dt: number, speed: number, lookTarget: Vector3 | null): void {
    const { spine, chest, neck, head } = this.rig.bones;
    const fw = forwardOf(this.move.yaw);
    const forwardAxis = _fwd.set(fw.x, 0, fw.z);
    const rt = rightOf(this.move.yaw);
    const rightAxis = _right.set(rt.x, 0, rt.z);
    const standing = this.blend.stand;

    // Lean into turns while moving, and forward/back when speeding up/slowing down.
    const lean = spine ?? chest;
    if (lean) {
      const roll = clamp(this.move.yawRate * speed * 0.05, -0.12, 0.12);
      rotateBoneAxis(lean, forwardAxis, -roll);
      rotateBoneAxis(lean, rightAxis, -clamp(this.accel * 0.02, -0.08, 0.08));
    }

    // Breathing: a slow chest rise, strongest when standing.
    const breathTarget = chest ?? spine;
    if (breathTarget)
      rotateBoneAxis(
        breathTarget,
        rightAxis,
        Math.sin(this.clock * 1.6) * 0.012 * (0.4 + 0.6 * standing),
      );

    if (!head) return;
    const hq = _hq;

    // Head stabilisation: keep the head closer to level than the body.
    if (this.headUp) {
      head.getWorldQuaternion(hq);
      const up = _up.copy(this.headUp).applyQuaternion(hq);
      const level = _level.copy(up).lerp(UP, 0.35).normalize();
      rotateBoneWorld(head, _rot.setFromUnitVectors(up, level));
    }

    // Nod fallback (no nod clip): two small dips.
    if (this.nodStart >= 0) {
      const t = this.clock - this.nodStart;
      if (t > 0.8) this.nodStart = -1;
      else rotateBoneAxis(head, rightAxis, -Math.abs(Math.sin((t / 0.8) * Math.PI * 2)) * 0.16);
    }

    // Gaze: head and neck turn towards the target within human limits; eyes finish the job.
    if (lookTarget && this.headForward) {
      const headPos = head.getWorldPosition(_headPos);
      const dir = _dir.copy(lookTarget).sub(headPos).normalize();
      const yawRel = clamp(angleDelta(this.move.yaw, Math.atan2(dir.x, dir.z)), -1.0, 1.0);
      const pitch = clamp(Math.asin(clamp(dir.y, -1, 1)), -0.5, 0.4);
      const k = follow(dt, 0.18);
      this.lookYaw += (yawRel - this.lookYaw) * k;
      this.lookPitch += (pitch - this.lookPitch) * k;
      const weight = (this.body.posture === 'standing' ? 0.85 : 0.6) * (1 - 0.45 * (1 - standing));
      const y = this.move.yaw + this.lookYaw;
      const desired = _desired.set(
        Math.sin(y) * Math.cos(this.lookPitch),
        Math.sin(this.lookPitch),
        Math.cos(y) * Math.cos(this.lookPitch),
      );
      const turnToward = (bone: Object3D, share: number) => {
        const current = _current
          .copy(this.headForward!)
          .applyQuaternion(head.getWorldQuaternion(hq));
        const full = _full.setFromUnitVectors(current, desired);
        rotateBoneWorld(bone, _rot.identity().slerp(full, share));
      };
      if (neck) turnToward(neck, weight * 0.4);
      turnToward(head, weight);

      // Eyes: straight at the target, within about 25° of where the head points.
      const headFwd = _headFwd.copy(this.headForward).applyQuaternion(head.getWorldQuaternion(hq));
      for (const eye of this.eyes) {
        const pos = eye.bone.getWorldPosition(_eyePos);
        const want = _want.copy(lookTarget).sub(pos).normalize();
        const angle = want.angleTo(headFwd);
        const max = 0.45;
        // Same as headFwd.clone().lerp(want, max / angle): `want` is overwritten in place.
        if (angle > max) want.lerpVectors(headFwd, want, max / angle).normalize();
        const current = _current.copy(eye.forward).applyQuaternion(eye.bone.getWorldQuaternion(hq));
        rotateBoneWorld(eye.bone, _rot.setFromUnitVectors(current, want));
      }
    }
  }

  snapshot(): AvatarSnapshot {
    const local = toLocal(this.move.velocity, this.move.yaw);
    const speed = Math.hypot(local.forward, local.right);
    let loco = 'idle';
    if (this.blend.stand < 0.6) {
      let best = 0;
      for (const n of LOCOMOTION_ANIMS)
        if (this.blend.clips[n] > best) {
          best = this.blend.clips[n];
          loco = n;
        }
    } else if (Math.abs(this.blend.turn) > 0.05)
      loco = this.blend.turn > 0 ? 'turnLeft' : 'turnRight';
    const talk = this.talking ? ' + talking' : '';
    return {
      state: describe(this.body, loco) + talk,
      posture: this.body.posture,
      speed,
      localForward: local.forward,
      localRight: local.right,
      yaw: this.move.yaw,
      yawRate: this.move.yawRate,
      position: { ...this.move.position },
      anim: this.anim.debug(),
      lipSync: this.face.mode,
      ik: this.ikEnabled,
    };
  }

  /** Where the avatar is and which way it faces. */
  get pose(): { position: Vec2; yaw: number } {
    return { position: { ...this.move.position }, yaw: this.move.yaw };
  }

  /** Place the avatar instantly (no walking). */
  teleport(position: Vec2, yaw: number): void {
    this.move = initialMove(position, yaw);
    this.goal = null;
    this.faceTarget = null;
  }

  dispose(): void {
    this.anim.dispose();
  }
}
