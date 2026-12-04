/**
 * The 3D cartoon presenter at runtime: renderer, stage camera and lights, and the
 * procedural walk (planted feet, two-bone leg IK, heel-to-toe roll, hip sway and drop,
 * counter-rotating shoulders, arms swinging with the opposite leg, a settling step on
 * stopping), with gestures, talking beats, facial expressions, blinking, eye contact and
 * viseme lip-sync layered on top. Framework-free; `ToonAvatar.tsx` is the React wrapper.
 */
import type { Emotion } from '@induction/shared';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  estimateWordMs,
  isStressed,
  MOUTH_SHAPES,
  visemeAt,
  visemeTimeline,
  type MouthShape,
  type Viseme,
  type VisemeKey,
} from '../character/visemes';
import { buildToon, type ToonRig } from './build';
import { cheekLift, LIDS } from './face.logic';
import { FIGURE_MOTION, type FigureMotion } from './figure.logic';
import {
  approach,
  cadenceFor,
  clamp,
  crCurve,
  damp,
  envelope,
  GAIT,
  keyCurve,
  kneeIk,
  LEG_REACH,
  lerp,
  lerpAngle,
  spring,
  sstep,
  STAND_H,
  STANCE_PITCH,
  stepTarget,
  SWING_PITCH,
  wrapA,
  type Spring,
  type XZ,
} from './gait.logic';
import type { ToonLook } from './looks';
import {
  blendArm,
  EMOTION_FACE,
  gestureFor,
  REST,
  talkBeat,
  type ArmPose,
  type FaceSet,
  type GestureDef,
  type GesturePose,
} from './poses.logic';

const V3 = THREE.Vector3;
/**
 * Camera framing for presenting: the whole figure, with the floor `floor` (4%) of the box above
 * its bottom (the player's contact shadow sits there) and the top of the frame at `high` metres,
 * a little above the head. Narrow boxes fit `width` (a person with arms out) instead. The camera
 * is raised by `lift` and looks slightly down, a flattering near-eye-level view.
 */
const FRAME = { fov: 30, floor: 0.04, high: 1.68, width: 1.1, lift: 0.32 };
/**
 * Medium shot for presenting (the player): cropped at mid-thigh (`low`, metres), eyes `eyes`
 * of the box below its top, so the figure fills most of the box. Narrow boxes fit `width`.
 */
/** `eyeY`: eye height of the standing figure (hip 0.86 + spine to neck 0.46 + neck to eyes 0.15). */
const MEDIUM = { low: 0.6, eyes: 0.3, eyeY: 1.47, width: 0.95, lift: 0.12 };
export type ToonFraming = 'stage' | 'medium' | 'portrait';
/** Mouth shapes cycled when the voice gives no word timing. */
const BABBLE: Viseme[] = ['aa', 'ih', 'mbp', 'ee', 'oh', 'l', 'aa', 'sz', 'kg', 'r', 'ee', 'fv'];

interface Foot {
  sd: number;
  offset: number;
  stance: boolean;
  plant: THREE.Vector3;
  plantYaw: number;
  lift: THREE.Vector3;
  liftYaw: number;
  target: THREE.Vector3;
  targetYaw: number;
  G: THREE.Vector3;
  yaw: number;
  ankleW: THREE.Vector3;
  stepDist: number;
}
interface Playing {
  def: GestureDef;
  t: number;
  /** Talking beats give way to any real gesture. */
  beat?: { both: boolean; side: 'L' | 'R' };
}

export interface ToonPresenterOptions {
  reducedMotion?: boolean;
  /** Seeded random for tests and screenshots. */
  random?: () => number;
}

export class ToonPresenter {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FRAME.fov, 1, 0.05, 60);
  private readonly rig: ToonRig;
  private readonly sun: THREE.DirectionalLight;
  private readonly floor: THREE.Mesh;
  /** The studio reflected in hair, eyes, leather and metal (spec v1.21). */
  private readonly env: THREE.Texture;
  private readonly reduced: boolean;
  private readonly random: () => number;
  private raf = 0;
  private paused = false;
  private last = 0;
  private disposed = false;
  private halfW = 1;
  private framing: ToonFraming = 'stage';
  /** Which way the presenter faces when standing (0 = the audience). */
  private restYaw = 0;
  private size = { w: 400, h: 500 };

  // locomotion
  private readonly pos = new V3();
  private yaw = 0;
  private readonly vel = new V3();
  private turn = 0;
  private phase = 0.05;
  private cad = 0.85;
  private w = 0;
  private amp = 0;
  private pelvisY = STAND_H;
  private readonly pelvisYaw: Spring = { x: 0, v: 0 };
  private readonly lean: Spring = { x: 0, v: 0 };
  private readonly sideLean: Spring = { x: 0, v: 0 };
  private readonly feet: Foot[];
  private target: XZ | null = null;
  private faceYaw: number | null = null;
  private pace: number = GAIT.speed;
  private onArrive: (() => void) | null = null;
  private offstage = false;

  // upper body and face
  private readonly armSprings = [0, 1].map(() => ({
    flex: { x: 0, v: 0 },
    abd: { x: 0.12, v: 0 },
  }));
  private gestures: Playing[] = [];
  private nextBeat = 1.5;
  private beatSide: 'L' | 'R' = 'R';
  private face: FaceSet = { ...EMOTION_FACE.FRIENDLY! };
  private faceGoal: FaceSet = { ...EMOTION_FACE.FRIENDLY! };
  private talking = false;
  private word: { timeline: VisemeKey[]; start: number; ms: number } | null = null;
  private mouth = { open: 0, wide: 0, round: 0, teeth: 0, tongue: 0, tuck: 0 };
  private readonly nod: Spring = { x: 0, v: 0 };
  private look = 0;
  private glance = { x: 0, y: 0, until: 0, next: 3 };
  private micro = { x: 0, y: 0, next: 0.5 };
  private cheek = 0;
  private blinkAt = 1.5;
  private blinkT = -1;
  private time = 0;
  private readonly dangle = [] as { x: Spring; z: Spring }[];
  /** How this figure stands and walks (stance, hip sway, arm carriage). */
  private readonly ms: FigureMotion;

  constructor(host: HTMLElement, look: ToonLook, opts: ToonPresenterOptions = {}) {
    this.ms = FIGURE_MOTION[look.figure];
    this.reduced = opts.reducedMotion ?? false;
    this.random = opts.random ?? Math.random;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    // film-style tone curve: bright highlights roll off softly instead of clipping
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const el = this.renderer.domElement;
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.display = 'block';
    host.appendChild(el);

    // Studio lighting: a soft environment for reflections and ambient light, a warm key from the
    // front left (casting the floor shadow), a cool fill from the right and a rim from behind.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.env = pmrem.fromScene(room, 0.04).texture;
    room.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.5;
    this.scene.add(new THREE.HemisphereLight(0xeef2fa, 0x6c5e56, 0.4));
    this.sun = new THREE.DirectionalLight(0xfff1e2, 2.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -1.2,
      right: 1.2,
      top: 2,
      bottom: -0.6,
      near: 0.5,
      far: 12,
    });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.01;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55);
    fill.position.set(2.6, 1.8, 2.4);
    this.scene.add(fill);
    // a cool light from behind picks out the edges of hair and shoulders
    const rim = new THREE.DirectionalLight(0xe6eeff, 1.8);
    rim.position.set(2.2, 3, -3);
    const rim2 = new THREE.DirectionalLight(0xfff0e0, 1.0);
    rim2.position.set(-2.4, 2.4, -2.6);
    this.scene.add(rim, rim2);
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.ShadowMaterial({ color: 0x0b1020, opacity: 0.28 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.rig = buildToon(look);
    this.scene.add(this.rig.root, this.rig.legWorld);
    for (let i = 0; i < this.rig.danglers.length; i += 1)
      this.dangle.push({ x: { x: 0, v: 0 }, z: { x: 0, v: 0 } });
    this.feet = [1, -1].map((sd, i) => ({
      sd,
      offset: i === 0 ? 0 : 0.5,
      stance: true,
      plant: new V3(),
      plantYaw: 0,
      lift: new V3(),
      liftYaw: 0,
      target: new V3(),
      targetYaw: 0,
      G: new V3(),
      yaw: 0,
      ankleW: new V3(),
      stepDist: 0,
    }));
    this.teleport({ x: 0, z: 0 }, 0);
    this.resize(host.clientWidth || 400, host.clientHeight || 500);
    this.update(0.016);
    this.renderer.render(this.scene, this.camera);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------- commands ---------------- */

  /** Puts the presenter somewhere at once, standing with feet together. */
  teleport(p: XZ, yaw: number): void {
    this.pos.set(p.x, 0, p.z);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.turn = 0;
    this.target = null;
    for (const f of this.feet) {
      this.restPos(f, yaw, f.plant);
      f.plantYaw = yaw + f.sd * GAIT.toeOut;
      f.stance = true;
      f.G.copy(f.plant);
      f.yaw = f.plantYaw;
    }
    this.phase = 0.05;
  }

  /** Walks to a point, then (if `faceYaw` is given) turns on the spot to face that way. */
  goTo(
    p: XZ,
    faceYaw: number | null = null,
    pace: number = GAIT.speed,
    onArrive?: () => void,
  ): void {
    this.target = { x: p.x, z: p.z };
    this.faceYaw = faceYaw;
    this.pace = pace;
    this.onArrive = onArrive ?? null;
  }

  /** Walks in from the left edge of the stage to the centre and turns to the audience. */
  walkIn(): void {
    this.offstage = false;
    if (this.reduced) {
      this.teleport({ x: 0, z: 0 }, this.restYaw);
      return;
    }
    this.teleport({ x: -(this.halfW + 0.4), z: 0.05 }, Math.PI / 2);
    this.goTo({ x: 0, z: 0 }, this.restYaw, 0.95);
  }

  /**
   * Sets which way the presenter faces when standing (radians; positive turns toward the
   * viewer's right). A standing presenter turns on the spot; the eyes stay on the camera.
   */
  setRestYaw(yaw: number): void {
    if (Math.abs(yaw - this.restYaw) < 1e-3) return;
    this.restYaw = yaw;
    if (this.offstage || (this.target && !this.isTurningOnSpot())) return;
    if (this.reduced) this.teleport({ x: this.pos.x, z: this.pos.z }, yaw);
    else this.goTo({ x: this.pos.x, z: this.pos.z }, yaw);
  }

  private isTurningOnSpot(): boolean {
    return (
      !!this.target && Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z) < 0.06
    );
  }

  /** Turns and walks off to the right. */
  walkOut(): void {
    if (this.reduced) return;
    this.goTo({ x: this.halfW + 0.7, z: 0.1 }, null, 1.05, () => {
      this.offstage = true;
    });
  }

  /** Back on stage if a cue arrives while the presenter is off it. */
  private ensureOnStage(): void {
    if (this.offstage && !this.target) this.walkIn();
  }

  play(name: string): boolean {
    if (name === 'walkIn') {
      this.walkIn();
      return true;
    }
    if (name === 'walkOut') {
      this.walkOut();
      return true;
    }
    const def = gestureFor(name);
    if (!def) return false;
    if (this.reduced && name !== 'NOD' && name !== 'nod') return false;
    this.ensureOnStage();
    // A new arm gesture replaces the running one (and any talking beat); a hop or nod adds to it.
    const armless = name === 'jump' || name === 'NOD' || name === 'nod';
    if (!armless)
      this.gestures = this.gestures.filter(
        (g) => !g.beat && !g.def.pose(0.5).L && !g.def.pose(0.5).R,
      );
    this.gestures.push({ def, t: 0 });
    return true;
  }

  setEmotion(e: Emotion): void {
    this.faceGoal = { ...(EMOTION_FACE[e] ?? EMOTION_FACE.NEUTRAL!) };
  }

  setTalking(on: boolean): void {
    if (on) this.ensureOnStage();
    this.talking = on;
    this.word = null;
  }

  speakWord(text: string, ms?: number): void {
    const dur = ms && ms > 0 ? ms : estimateWordMs(text);
    this.word = { timeline: visemeTimeline(text), start: this.time, ms: dur };
    if (isStressed(text) && !this.reduced) this.nod.v += 1.3;
  }

  /** Full body (`stage`), a medium shot (`medium`, the player) or head and shoulders (thumbnails). */
  setFraming(mode: ToonFraming): void {
    if (mode === this.framing) return;
    this.framing = mode;
    this.resize(this.size.w, this.size.h);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const c = this.camera;
    c.aspect = w / h;
    const tan = Math.tan(((FRAME.fov / 2) * Math.PI) / 180);
    if (this.framing === 'portrait') {
      // head and shoulders: about 0.6 m of the figure, centred a little below the eyes
      const headY = this.rig.head.getWorldPosition(this.tA).y;
      const span = 0.6;
      const d = Math.max(span / (2 * tan), 0.46 / (2 * tan * c.aspect));
      const cy = headY - 0.1;
      c.position.set(this.pos.x, cy + 0.04, this.pos.z + d);
      c.lookAt(this.pos.x, cy, this.pos.z);
      c.updateProjectionMatrix();
      this.halfW = d * tan * c.aspect;
      if (this.paused) this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.framing === 'medium') {
      const eyeY = MEDIUM.eyeY;
      const span = (eyeY - MEDIUM.low) / (1 - MEDIUM.eyes);
      const d = Math.max(span / (2 * tan), MEDIUM.width / (2 * tan * c.aspect));
      const top = eyeY + MEDIUM.eyes * 2 * d * tan;
      const cy = top - d * tan;
      c.position.set(0, cy + MEDIUM.lift, d);
      c.lookAt(0, cy, 0);
      c.updateProjectionMatrix();
      this.halfW = d * tan * c.aspect;
      if (this.paused) this.renderer.render(this.scene, this.camera);
      return;
    }
    const span = FRAME.high / (1 - FRAME.floor);
    const d = Math.max(span / (2 * tan), FRAME.width / (2 * tan * c.aspect));
    // floor at the same place in every box; extra room (narrow boxes) goes above the head
    const cy = (0.5 - FRAME.floor) * 2 * d * tan;
    c.position.set(0, cy + FRAME.lift, d);
    c.lookAt(0, cy, 0);
    c.updateProjectionMatrix();
    this.halfW = d * tan * c.aspect;
    if (this.paused) this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.rig.dispose();
    this.env.dispose();
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Stops the clock; `step` then moves the animation on (screenshots). */
  pause(): void {
    cancelAnimationFrame(this.raf);
    this.paused = true;
  }

  /** Steps the animation without the clock (tests, screenshots). */
  step(dt: number): void {
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Live numbers for the dev lab. */
  snapshot() {
    return {
      x: this.pos.x,
      z: this.pos.z,
      yaw: this.yaw,
      speed: this.vel.length(),
      phase: this.phase,
      stance: this.feet.map((f) => f.stance),
      walking: !!this.target,
      offstage: this.offstage,
      gestures: this.gestures.length,
    };
  }

  /* ---------------- loop ---------------- */

  private readonly frame = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };

  private readonly tA = new V3();
  private readonly tE = new V3();
  private readonly tM = new THREE.Matrix4();

  private restPos(f: Foot, yaw: number, out: THREE.Vector3) {
    return out.set(
      this.pos.x + Math.cos(yaw) * f.sd * this.ms.stand,
      0,
      this.pos.z - Math.sin(yaw) * f.sd * this.ms.stand,
    );
  }

  private update(dt: number): void {
    this.time += dt;
    const { rig } = this;

    /* ---- steering ---- */
    let tgtSpeed = 0;
    let tgtTurn = 0;
    if (this.target) {
      const a = approach(this.pos, this.yaw, this.target, this.faceYaw, this.pace);
      tgtSpeed = a.speed;
      tgtTurn = a.turn;
      if (a.arrived) {
        this.target = null;
        const cb = this.onArrive;
        this.onArrive = null;
        cb?.();
      }
    }
    const fwd = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.lerp(fwd.multiplyScalar(tgtSpeed), 1 - Math.exp(-dt * 5.5));
    this.turn = damp(this.turn, tgtTurn, 9, dt);
    this.yaw += this.turn * dt;
    this.pos.addScaledVector(this.vel, dt);
    const F = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const L = new V3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const speed = this.vel.length();
    const vLF = this.vel.dot(F);
    const vLL = this.vel.dot(L);
    const moveDir = speed > 0.04 ? this.vel.clone().divideScalar(speed) : new V3();

    /* ---- gait clock ---- */
    this.cad = damp(this.cad, cadenceFor(speed, this.turn), 4, dt);
    this.w = damp(this.w, clamp(speed / 0.32, 0, 1), 5, dt);
    this.amp = damp(this.amp, clamp(speed / GAIT.speed, 0, 1.25), 5, dt);
    const moving = speed > 0.04 || Math.abs(this.turn) > 0.15;
    let settled = true;
    for (const f of this.feet) {
      this.restPos(f, this.yaw, this.tA);
      if (
        !f.stance ||
        f.plant.distanceTo(this.tA) > 0.035 ||
        Math.abs(wrapA(f.plantYaw - (this.yaw + f.sd * GAIT.toeOut))) > 0.15
      )
        settled = false;
    }
    if (moving || !settled) this.phase = (this.phase + this.cad * dt) % 1;

    // hops (cheer, jump)
    let hop = 0;
    let gp: GesturePose = {};
    const posesL: [ArmPose, number][] = [];
    const posesR: [ArmPose, number][] = [];
    const head = { pitch: 0, yaw: 0, roll: 0 };
    let leanG = 0;
    this.updateBeats(dt, moving);
    this.gestures = this.gestures.filter((g) => {
      g.t += dt;
      if (g.t >= g.def.duration) return false;
      const w = g.beat ? 1 : envelope(g.t, g.def.duration);
      gp = g.beat ? talkBeat(g.t, g.def.duration, g.beat.both, g.beat.side) : g.def.pose(g.t);
      if (gp.L) posesL.push([gp.L, w]);
      if (gp.R) posesR.push([gp.R, w]);
      if (gp.head) {
        head.pitch += gp.head.pitch * w;
        head.yaw += gp.head.yaw * w;
        head.roll += gp.head.roll * w;
      }
      leanG += (gp.lean ?? 0) * w;
      hop = Math.max(hop, gp.hop ?? 0);
      return true;
    });

    /* ---- feet ---- */
    for (let i = 0; i < 2; i += 1) {
      const f = this.feet[i]!;
      const other = this.feet[1 - i]!;
      const p = (this.phase + f.offset) % 1;
      const inStance = p < GAIT.duty;
      const computeTarget = (pp: number) => {
        const t = stepTarget({
          pos: this.pos,
          vel: this.vel,
          yaw: this.yaw,
          turn: this.turn,
          cadence: this.cad,
          phase: pp,
          side: f.sd,
          otherPlant: other.plant,
          track: this.ms.track,
        });
        f.target.set(t.x, 0, t.z);
        f.targetYaw = t.yaw;
      };
      if (f.stance && !inStance) {
        f.stance = false;
        f.lift.copy(f.plant);
        f.liftYaw = f.plantYaw;
      } else if (!f.stance && inStance) {
        computeTarget(1);
        f.stance = true;
        f.plant.copy(f.target);
        f.plantYaw = f.targetYaw;
      }
      const ffwd = new V3(
        Math.sin(f.stance ? f.plantYaw : f.yaw),
        0,
        Math.cos(f.stance ? f.plantYaw : f.yaw),
      );
      const d = clamp(moveDir.dot(ffwd), -1, 1);
      const fw = Math.max(d, 0);
      const bw = Math.max(-d, 0);
      let pitch: number;
      let arc = 0;
      if (f.stance) {
        const u = p / GAIT.duty;
        f.G.copy(f.plant);
        f.yaw = f.plantYaw;
        pitch = this.amp * (fw * keyCurve(STANCE_PITCH, u) + bw * keyCurve(STANCE_PITCH, 1 - u));
      } else {
        const s = (p - GAIT.duty) / (1 - GAIT.duty);
        computeTarget(p);
        const e = sstep(s);
        f.G.copy(f.lift).lerp(f.target, e);
        f.yaw = lerpAngle(f.liftYaw, f.targetYaw, e);
        f.stepDist = Math.hypot(f.target.x - f.lift.x, f.target.z - f.lift.z);
        const liftH = 0.062 * clamp(f.stepDist / 0.13, 0.35, 1.1);
        const hF = Math.sin(Math.PI * Math.pow(s, 0.8));
        const hB = Math.sin(Math.PI * Math.pow(1 - s, 0.8));
        const hS = Math.sin(Math.PI * s);
        arc = liftH * (fw * hF + bw * hB + (1 - fw - bw) * hS);
        pitch = this.amp * (fw * crCurve(SWING_PITCH, s) + bw * crCurve(SWING_PITCH, 1 - s));
      }
      pitch = clamp(pitch, -0.72, 0.36);
      // roll over the heel (toe up) or the ball of the foot (heel up)
      const piv = new V3(0, 0, pitch > 0 ? GAIT.heelZ : GAIT.ballZ);
      const foot = rig.legs[i]!.foot;
      foot.rotation.set(0, f.yaw, 0);
      foot.position.set(0, 0, 0);
      foot.updateMatrix();
      const pw = piv.clone().applyMatrix4(foot.matrix).add(f.G);
      pw.y += arc + hop;
      foot.rotation.set(-pitch, f.yaw, 0);
      foot.updateMatrix();
      const rp = piv.clone().applyMatrix4(foot.matrix);
      foot.position.copy(pw).sub(rp);
      foot.updateMatrixWorld(true);
      f.ankleW.set(0, GAIT.ankleY, GAIT.ankleZ).applyMatrix4(foot.matrixWorld);
    }

    /* ---- pelvis: weight shift, hip drop, rotation, bob; idle sway while standing ---- */
    const ph = this.phase;
    const w = this.w;
    const ms = this.ms;
    const idle = (1 - w) * (this.reduced ? 0 : 1);
    // standing, the weight rests a little more on one leg (more so on a woman)
    const rest = 1 - w;
    const sway =
      ms.hipSway * w * Math.sin(2 * Math.PI * (ph - 0.05)) +
      ms.idleSway * idle * Math.sin(this.time * 0.7) +
      ms.restShift * rest;
    const roll =
      ms.hipRoll * w * Math.sin(2 * Math.PI * (ph - 0.05)) +
      ms.idleRoll * idle * Math.sin(this.time * 0.7) +
      ms.restRoll * rest;
    const bob = -0.01 * w * (0.5 + 0.5 * Math.cos(4 * Math.PI * (ph - 0.05)));
    const fL = this.tA.copy(this.feet[0]!.G).sub(this.pos).dot(F);
    const fR = this.tA.copy(this.feet[1]!.G).sub(this.pos).dot(F);
    spring(
      this.pelvisYaw,
      clamp(-ms.hipTwist * (fL - fR), -ms.hipTwistMax, ms.hipTwistMax),
      dt,
      12,
      0.8,
    );
    this.pelvisY = damp(this.pelvisY, STAND_H + bob - 0.006 * idle, 12, dt);
    rig.root.position.copy(this.pos);
    rig.root.position.y = hop;
    rig.root.rotation.y = this.yaw;
    rig.pelvis.position.set(sway, this.pelvisY, 0);
    rig.pelvis.rotation.set(0.02 * w, this.pelvisYaw.x, roll, 'YXZ');
    rig.root.updateMatrixWorld(true);
    let drop = 0;
    for (let i = 0; i < 2; i += 1) {
      const f = this.feet[i]!;
      if (!f.stance) continue;
      rig.hips[i]!.getWorldPosition(this.tA);
      const dh = Math.hypot(this.tA.x - f.ankleW.x, this.tA.z - f.ankleW.z);
      const maxV = Math.sqrt(Math.max(LEG_REACH * LEG_REACH - dh * dh, 0.01));
      drop = Math.max(drop, this.tA.y - f.ankleW.y - maxV);
    }
    if (drop > 0) {
      this.pelvisY -= drop;
      rig.pelvis.position.y = this.pelvisY;
      rig.root.updateMatrixWorld(true);
    }

    /* ---- two-bone leg IK, knees track the feet ---- */
    const pFwd = new V3(
      Math.sin(this.yaw + this.pelvisYaw.x),
      0,
      Math.cos(this.yaw + this.pelvisYaw.x),
    );
    for (let i = 0; i < 2; i += 1) {
      const f = this.feet[i]!;
      const leg = rig.legs[i]!;
      const H = rig.hips[i]!.getWorldPosition(new V3());
      const pole = new V3(Math.sin(f.yaw), 0, Math.cos(f.yaw))
        .multiplyScalar(0.7)
        .addScaledVector(pFwd, 0.3)
        .normalize();
      const toA = f.ankleW.clone().sub(H);
      const u = toA.clone().divideScalar(toA.length() || 1);
      const k = kneeIk(toA.length());
      const pp = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
      const K = H.clone().addScaledVector(u, k.along).addScaledVector(pp, k.out);
      this.orientBone(leg.thigh, H, K, pole);
      this.orientBone(leg.shin, K, H.clone().addScaledVector(u, k.dist), pole);
    }

    /* ---- upper body ---- */
    spring(this.lean, 0.075 * clamp(vLF / GAIT.speed, -0.25, 1.4) + 0.02 * w + leanG, dt, 8, 0.9);
    spring(this.sideLean, -0.035 * clamp(vLL / 0.45, -1, 1), dt, 8, 0.9);
    const breath = Math.sin(this.time * 2.1);
    rig.spine.rotation.set(
      this.lean.x,
      -ms.shoulderTwist * this.pelvisYaw.x,
      -0.6 * roll + this.sideLean.x,
      'YXZ',
    );
    // turn about the hips rather than the waist, so the top's hem stays over the skirt/trousers
    const pv = this.tA.set(0, rig.spinePivot, 0).applyEuler(rig.spine.rotation);
    rig.spine.position.copy(rig.spineRest).add(this.tE.set(-pv.x, rig.spinePivot - pv.y, -pv.z));
    rig.torso.scale.set(1 + 0.006 * breath, 1 + 0.008 * breath, 1 + 0.012 * breath);
    const latL = this.tA.copy(this.feet[0]!.G).sub(this.pos).dot(L) - ms.stand;
    const latR = this.tA.copy(this.feet[1]!.G).sub(this.pos).dot(L) + ms.stand;
    for (let i = 0; i < 2; i += 1) {
      const a = rig.arms[i]!;
      const s = this.armSprings[i]!;
      const own = a.sd > 0 ? fL : fR;
      const opp = a.sd > 0 ? fR : fL;
      // the arm swings with the OPPOSITE leg
      // (a man's arms swing wider and hang a little out from the body; a woman's are
      // carried closer, with a softer bend at the elbow)
      const swing = clamp(ms.armSwing * (opp - own), -0.42, 0.42);
      const flex = spring(s.flex, swing + 0.04 * w, dt, 12, 0.82);
      const abd = spring(
        s.abd,
        ms.armAbd + 0.25 * (a.sd > 0 ? latL : -latR) - 0.07 * Math.max(flex, 0),
        dt,
        11,
        0.8,
      );
      let pose: ArmPose = {
        ...REST,
        flex,
        abd,
        elbow: ms.elbow + 0.4 * Math.max(flex, 0) + 0.08 * this.amp,
      };
      for (const [g, gw] of a.sd > 0 ? posesL : posesR) pose = blendArm(pose, g, gw);
      a.sh.position.y = rig.shoulderY + 0.003 * breath;
      a.sh.rotation.set(-pose.flex, a.sd * pose.twist, a.sd * pose.abd, 'ZXY');
      a.el.rotation.set(-pose.elbow, 0, 0);
      a.hand.rotation.set(-pose.wristX, a.sd * pose.wristY, 0);
      // a curl bends the knuckle and the middle joint together (more at the middle joint),
      // so the fingers fold in a soft arc; the pinky's middle joint follows the ring finger
      for (let j = 0; j < 4; j += 1) {
        // resting fingers are never frozen: each drifts a touch on its own slow rhythm
        const c =
          pose.curl[Math.min(j, 2)]! +
          (this.reduced ? 0 : 0.035 * Math.sin(this.time * (0.7 + 0.13 * j) + i * 2.1 + j));
        if (j < 3) a.fingers[j]!.rotation.set(0, 0, -a.sd * c * 0.55);
        a.tips[j]!.rotation.set(0, 0, -a.sd * c * 0.6);
      }
      a.thumb.rotation.set(lerp(-1.1, -0.2, pose.thumb), 0, -a.sd * 0.45 * pose.thumb);
      a.thumbTip.rotation.set(0, 0, -a.sd * (0.15 + 0.35 * pose.thumb));
    }

    /* ---- face and head ---- */
    const fg = this.faceGoal;
    const fc = this.face;
    for (const k of Object.keys(fg) as (keyof FaceSet)[]) fc[k] = damp(fc[k], fg[k], 6, dt);
    this.updateMouth(dt);
    rig.face.brows.forEach((b, i) => {
      const sd = i === 0 ? 1 : -1;
      const y0 = (b.userData.y0 ??= b.position.y) as number;
      b.position.y = y0 + 0.03 * fc.brow + 0.012 * Math.max(0, this.nod.x);
      b.rotation.z = -sd * 0.32 * (fc.tilt + 0.18);
    });
    spring(this.nod, 0, dt, 9, 0.45);
    // eye contact: look toward the camera, into the walking direction while walking
    const camAng = Math.atan2(
      this.camera.position.x - this.pos.x,
      this.camera.position.z - this.pos.z,
    );
    const toCam = wrapA(camAng - this.yaw);
    const lookT = this.target ? clamp(toCam * 0.35, -0.5, 0.5) : clamp(toCam * 0.6, -0.6, 0.6);
    this.look = damp(this.look, lookT + clamp(this.turn * 0.15, -0.3, 0.3), 5, dt);
    // a living head is never perfectly still: a slow drift, livelier while speaking
    const live = (this.reduced ? 0 : 1) * (this.talking ? 1 : 0.45);
    const t = this.time;
    const driftP = live * (0.012 * Math.sin(t * 0.83 + 1.3) + 0.008 * Math.sin(t * 1.9));
    const driftY = live * (0.02 * Math.sin(t * 0.61) + 0.012 * Math.sin(t * 1.37 + 2.1));
    const driftR = live * 0.01 * Math.sin(t * 0.47 + 0.6);
    rig.headPivot.rotation.set(
      -this.lean.x * 0.8 +
        0.02 * w * Math.sin(4 * Math.PI * (ph - 0.12)) +
        fc.headPitch +
        head.pitch +
        0.07 * this.nod.x +
        driftP,
      0.5 * this.pelvisYaw.x + this.look + head.yaw + driftY,
      -(0.4 * roll + this.sideLean.x) * 0.8 +
        fc.headRoll +
        head.roll +
        ms.headTilt * (1 - w) +
        driftR,
      'YXZ',
    );
    this.updateEyes(dt, toCam);

    /* ---- swinging parts (ponytail, braids, earrings, drawstrings) ---- */
    rig.danglers.forEach((g, i) => {
      const s = this.dangle[i]!;
      const accel = clamp(vLF, -1, 1);
      spring(
        s.x,
        0.25 * accel + 0.04 * w * Math.sin(4 * Math.PI * ph + 1) - 0.4 * this.lean.x,
        dt,
        10,
        0.35,
      );
      spring(s.z, 0.9 * roll - 0.3 * this.turn * 0.2, dt, 10, 0.35);
      g.rotation.set(s.x.x, 0, s.z.x);
    });

    /* ---- light follows ---- */
    this.sun.position.set(this.pos.x - 2.2, 3.4, this.pos.z + 2.2);
    this.sun.target.position.set(this.pos.x, 0.6, this.pos.z);
  }

  private updateBeats(dt: number, moving: boolean): void {
    if (this.reduced) return;
    const busy = this.gestures.some((g) => !g.beat && (g.def.pose(0.5).L || g.def.pose(0.5).R));
    if (!this.talking || moving || busy) {
      this.nextBeat = Math.max(this.nextBeat, this.time + 0.8);
      return;
    }
    if (this.time < this.nextBeat || this.gestures.some((g) => g.beat)) return;
    const duration = 1.1 + this.random() * 0.6;
    const both = this.random() < 0.3;
    this.beatSide = this.beatSide === 'R' ? 'L' : 'R';
    this.gestures.push({
      def: { duration, pose: () => ({}) },
      t: 0,
      beat: { both, side: this.beatSide },
    });
    this.nextBeat = this.time + duration + 0.7 + this.random() * 1.8;
  }

  private updateMouth(dt: number): void {
    let goal: MouthShape = MOUTH_SHAPES.rest;
    if (this.talking) {
      if (this.word) {
        // after the word the lips rest until the next one (a pause in the voice)
        const progress = ((this.time - this.word.start) * 1000) / this.word.ms;
        goal = MOUTH_SHAPES[visemeAt(this.word.timeline, progress)];
      } else {
        // no word timing from the voice: a run of plausible mouth shapes at speaking pace
        const k = Math.floor(this.time * 8.5);
        goal = MOUTH_SHAPES[BABBLE[(k * 7 + (k >> 2)) % BABBLE.length]!];
      }
    }
    const m = this.mouth;
    // lips close fast (M, B, P) and open a little slower, like a real jaw
    m.open = damp(m.open, goal.open, goal.open < m.open ? 30 : 20, dt);
    m.wide = damp(m.wide, goal.wide, 18, dt);
    m.round = damp(m.round, goal.round, 18, dt);
    m.teeth = damp(m.teeth, goal.teeth, 20, dt);
    m.tongue = damp(m.tongue, goal.tongue, 16, dt);
    m.tuck = damp(m.tuck, goal.tuck, 24, dt);
    const fc = this.face;
    const open = Math.max(m.open * 0.85, fc.open);
    this.rig.face.shapeMouth({
      open,
      wide: m.wide,
      round: m.round,
      smile: clamp(fc.smile * (1 - 0.7 * m.round), -1, 1),
      // a grin (cheerful, excited) shows the upper teeth even between words
      teeth: Math.max(m.teeth, clamp(fc.open * 3, 0, 0.8)),
      tongue: m.tongue,
      tuck: m.tuck,
    });
    // a real smile lifts the lower lids (applied with the blink in `updateEyes`)
    this.cheek = cheekLift(fc.smile);
  }

  private updateEyes(dt: number, toCam: number): void {
    const { lids, gaze } = this.rig.face;
    // glances away now and then, back to the audience
    if (!this.reduced && this.time > this.glance.next) {
      this.glance = {
        x: (this.random() - 0.5) * 1.4,
        y: (this.random() - 0.3) * 0.6,
        until: this.time + 0.5 + this.random() * 0.6,
        next: this.time + 3 + this.random() * 4,
      };
    }
    const away = this.time < this.glance.until;
    const gx = clamp(
      (away ? this.glance.x : clamp((toCam - this.look) * 1.2, -1, 1)) * 0.012,
      -0.013,
      0.013,
    );
    const gy = (away ? this.glance.y : 0) * 0.01;
    // eyes never hold perfectly still: tiny quick shifts round the point they look at
    if (!this.reduced && this.time > this.micro.next)
      this.micro = {
        x: (this.random() - 0.5) * 0.0022,
        y: (this.random() - 0.5) * 0.0014,
        next: this.time + 0.35 + this.random() * 0.9,
      };
    for (const g of gaze) {
      g.position.x = damp(g.position.x, gx + this.micro.x, 22, dt);
      g.position.y = damp(g.position.y, gy + this.micro.y, 22, dt);
    }
    if (this.blinkT < 0 && this.time > this.blinkAt) this.blinkT = 0;
    let b = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt / 0.2;
      // the lid drops fast and opens more slowly
      b =
        this.blinkT >= 1
          ? 0
          : this.blinkT < 0.32
            ? sstep(this.blinkT / 0.32)
            : 1 - sstep((this.blinkT - 0.32) / 0.68);
      if (this.blinkT >= 1) {
        this.blinkT = -1;
        this.blinkAt = this.time + (this.random() < 0.18 ? 0.25 : 2 + this.random() * 3.2);
      }
    }
    // the upper lid follows the eye: lower when looking down, higher when looking up
    const follow = clamp(-(gaze[0]?.position.y ?? 0) * 14, -0.08, 0.1);
    const open = LIDS.open + 0.55 * this.face.lid + follow;
    for (const l of lids) l.rotation.x = lerp(open, LIDS.shut, b);
    // the lower lid rises a little to meet it in a blink, and with the cheeks in a smile
    for (const l of this.rig.face.lowLids) l.rotation.x = LIDS.low - this.cheek - 0.12 * b;
  }

  private readonly bx = new V3();
  private readonly by = new V3();
  private readonly bz = new V3();
  private orientBone(
    obj: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    pole: THREE.Vector3,
  ) {
    this.by.copy(from).sub(to).normalize();
    this.bz.copy(pole).addScaledVector(this.by, -pole.dot(this.by)).normalize();
    this.bx.crossVectors(this.by, this.bz);
    this.tM.makeBasis(this.bx, this.by, this.bz);
    obj.quaternion.setFromRotationMatrix(this.tM);
    obj.position.copy(from);
  }
}
