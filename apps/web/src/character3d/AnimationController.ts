/**
 * Plays the prepared clips through Three.js `AnimationMixer` in two layers:
 *
 *  - Base layer (whole body): idle, the locomotion blend space, turning on the
 *    spot, and full-body moves (greet, turn around, sit down, stand up). Every
 *    clip's weight eases towards a target each frame, so all changes are
 *    crossfades. Locomotion clips share one walk phase, set from the real
 *    movement speed, so footfalls stay in step while blending and the feet do
 *    not slide.
 *  - Overlay layer (upper body only): talking and gestures, laid over whatever
 *    the legs are doing (wave while walking, talk while turning).
 *
 * Every clip is split into upper and lower halves; the overlay takes the upper
 * half's share from the base layer.
 */
import {
  AnimationMixer,
  LoopOnce,
  LoopRepeat,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three';
import type { PreparedClip } from './assets';
import {
  FADE,
  FALLBACKS,
  LOCOMOTION_ANIMS,
  TALK_WHILE_WALKING,
  type AnimName,
  type LocomotionAnim,
} from './config';
import { clamp, follow, type ClipInfo, type LocomotionBlend } from './locomotion.logic';
import { baseClip, type BodyState } from './posture.logic';

/** Clips that play once (and report when they end). */
const ONE_SHOT = new Set<AnimName>([
  'greet',
  'wave',
  'turnAround',
  'sitDown',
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
  'scratchHead',
]);

interface Track {
  /** Key: the real clip, plus ":rev" for a reversed fallback. */
  key: string;
  prepared: PreparedClip;
  reverse: boolean;
  upper: AnimationAction;
  lower: AnimationAction;
  weight: number;
  target: number;
}

interface Overlay {
  track: Track;
  name: AnimName;
  weight: number;
  target: number;
  once: boolean;
}

export interface AnimDebug {
  base: { name: string; weight: number }[];
  overlay: { name: string; weight: number }[];
  phase: number;
}

export class AnimationController {
  readonly mixer: AnimationMixer;
  private readonly tracks = new Map<string, Track>();
  /** Logical name → track (the real clip or its fallback). */
  private readonly resolved = new Map<AnimName, Track | null>();
  private readonly overlays: Overlay[] = [];
  private phase = 0;
  private idleName: AnimName = 'idle';
  private finished: AnimName[] = [];
  private activeFull: AnimName | null = null;
  /** The first frame takes its weights directly, so the avatar never fades in from its rest pose. */
  private first = true;
  private locoInfo: Partial<Record<LocomotionAnim, ClipInfo>> | null = null;
  private locoTracks: ReadonlySet<Track> | null = null;
  /** Overlay weight per track, refilled each frame. */
  private readonly overlayWeights = new Map<Track, number>();

  constructor(
    root: Object3D,
    private readonly clips: Map<AnimName, PreparedClip>,
  ) {
    this.mixer = new AnimationMixer(root);
  }

  /** Whether the animation is really available (not counting fallbacks). */
  hasOwn(name: AnimName): boolean {
    return this.clips.has(name);
  }

  /** Whether something can play for this animation (its own clip or a fallback). */
  has(name: AnimName): boolean {
    return this.resolve(name) !== null;
  }

  /** The fallback in use for a missing animation, for the report. */
  fallbackOf(name: AnimName): string | null {
    if (this.clips.has(name)) return null;
    const t = this.resolve(name);
    return t ? `${t.prepared.name}${t.reverse ? ' (reversed)' : ''}` : null;
  }

  setIdle(name: 'idle' | 'breathe'): void {
    this.idleName = name;
  }

  info(name: LocomotionAnim): ClipInfo | undefined {
    const t = this.resolve(name);
    if (!t) return undefined;
    return { speed: t.prepared.motion.speed, duration: t.prepared.clip.duration };
  }

  /** Constant per avatar (the clips never change), so built once; read every frame. */
  locomotionInfo(): Partial<Record<LocomotionAnim, ClipInfo>> {
    if (!this.locoInfo) {
      const out: Partial<Record<LocomotionAnim, ClipInfo>> = {};
      for (const n of LOCOMOTION_ANIMS) {
        const i = this.info(n);
        if (i) out[n] = i;
      }
      this.locoInfo = out;
    }
    return this.locoInfo;
  }

  /** The tracks that follow the shared walk phase; constant per avatar. */
  private locomotionTracks(): ReadonlySet<Track> {
    this.locoTracks ??= new Set(
      LOCOMOTION_ANIMS.map((n) => this.resolve(n)).filter((t): t is Track => t !== null),
    );
    return this.locoTracks;
  }

  prepared(name: AnimName): PreparedClip | null {
    return this.resolve(name)?.prepared ?? null;
  }

  private makeTrack(prepared: PreparedClip, reverse: boolean): Track {
    const key = `${prepared.name}${reverse ? ':rev' : ''}`;
    const existing = this.tracks.get(key);
    if (existing) return existing;
    const make = (clip: AnimationClip) => {
      const action = this.mixer.clipAction(reverse ? clip.clone() : clip);
      action.setEffectiveWeight(0);
      action.enabled = true;
      if (ONE_SHOT.has(prepared.name)) {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(LoopRepeat, Infinity);
      }
      action.play();
      return action;
    };
    const track: Track = {
      key,
      prepared,
      reverse,
      upper: make(prepared.upper),
      lower: make(prepared.lower),
      weight: 0,
      target: 0,
    };
    this.tracks.set(key, track);
    return track;
  }

  private resolve(name: AnimName): Track | null {
    if (this.resolved.has(name)) return this.resolved.get(name)!;
    let track: Track | null = null;
    const own = this.clips.get(name);
    if (own) track = this.makeTrack(own, false);
    else
      for (const fb of FALLBACKS[name] ?? []) {
        const p = this.clips.get(fb.use);
        if (p) {
          track = this.makeTrack(p, fb.reverse ?? false);
          break;
        }
      }
    this.resolved.set(name, track);
    return track;
  }

  /** Starts a one-shot track from the beginning. */
  private restart(track: Track): void {
    for (const a of [track.upper, track.lower]) {
      a.reset();
      a.timeScale = 1;
      a.play();
    }
  }

  /**
   * Plays a gesture or talk loop on the upper body. Returns false when the
   * animation is not available.
   */
  playOverlay(name: AnimName): boolean {
    const track = this.resolve(name);
    if (!track) return false;
    const once = ONE_SHOT.has(name);
    let o = this.overlays.find((x) => x.track === track);
    if (!o) {
      o = { track, name, weight: 0, target: 1, once };
      this.overlays.push(o);
    }
    o.target = 1;
    if (once) this.restart(track);
    return true;
  }

  stopOverlay(name: AnimName): void {
    for (const o of this.overlays) if (o.name === name) o.target = 0;
  }

  /** Animations that ended since the last call. */
  takeFinished(): AnimName[] {
    const out = this.finished;
    this.finished = [];
    return out;
  }

  update(
    dt: number,
    body: BodyState,
    blend: LocomotionBlend,
    talking: boolean,
    turnRate: number,
  ): void {
    // 1. Base-layer targets.
    for (const t of this.tracks.values()) t.target = 0;
    const full = baseClip(body);
    const fullTrack = full ? this.resolve(full) : null;
    if (full !== this.activeFull) {
      this.activeFull = full;
      if (fullTrack && ONE_SHOT.has(full!)) this.restart(fullTrack);
    }
    if (fullTrack) {
      fullTrack.target = 1;
    } else {
      const idle = this.resolve(this.idleName) ?? this.resolve('idle');
      const turnShare = Math.abs(blend.turn);
      const turnTrack =
        turnShare > 0.02 ? this.resolve(blend.turn > 0 ? 'turnLeft' : 'turnRight') : null;
      if (turnTrack) {
        turnTrack.target += blend.stand * Math.min(1, turnShare * 2.5);
        // Step at the pace of the real turning speed.
        const rate = clamp(Math.abs(turnRate) / turnTrack.prepared.turnRate, 0.5, 1.8);
        turnTrack.upper.timeScale = turnTrack.lower.timeScale = rate;
      }
      const standLeft = blend.stand - (turnTrack?.target ?? 0);
      if (idle) idle.target += Math.max(0, standLeft);
      for (const n of LOCOMOTION_ANIMS) {
        const w = blend.clips[n];
        if (w <= 0) continue;
        const t = this.resolve(n);
        if (t) t.target += w;
        else if (idle) idle.target += w; // nothing to walk with: stand (the avatar still glides)
      }
    }

    // 2. Shared walk phase for locomotion clips.
    this.phase = (this.phase + blend.phaseRate * dt) % 1;
    const locomotion = this.locomotionTracks();

    // 3. Overlay targets: a gesture pushes talking aside; talking is lighter while walking.
    const moving = 1 - blend.stand;
    const talk = this.resolve('talk');
    if (talk) {
      let o = this.overlays.find((x) => x.name === 'talk');
      if (!o && talking) {
        o = { track: talk, name: 'talk', weight: 0, target: 0, once: false };
        this.overlays.push(o);
      }
      if (o) o.target = talking ? 1 - moving * (1 - TALK_WHILE_WALKING) : 0;
    }
    let gestureWeight = 0;
    for (const o of this.overlays)
      if (o.name !== 'talk') gestureWeight = Math.max(gestureWeight, o.weight);

    // 4. Ease weights.
    const kBase = this.first ? 1 : follow(dt, FADE.base);
    for (const t of this.tracks.values()) {
      t.weight +=
        (t.target - t.weight) * (this.first ? 1 : full ? follow(dt, FADE.oneShot) : kBase);
      if (t.weight < 1e-3 && t.target === 0) t.weight = 0;
    }
    for (const o of this.overlays) {
      let target = o.target;
      if (o.once) {
        const a = o.track.upper;
        const left = o.track.prepared.clip.duration - a.time;
        if (left < FADE.overlayOut || !a.isRunning()) target = 0;
      }
      if (o.name === 'talk') target = Math.min(target, 1 - gestureWeight);
      const tau = target > o.weight ? FADE.overlayIn : FADE.overlayOut;
      o.weight += (target - o.weight) * follow(dt, tau);
      o.target = o.once && target === 0 ? 0 : o.target;
    }
    for (let i = this.overlays.length - 1; i >= 0; i -= 1) {
      const o = this.overlays[i]!;
      if (o.target === 0 && o.weight < 0.01) {
        this.overlays.splice(i, 1);
        if (o.once) this.finished.push(o.name);
      }
    }
    const overlayTotal = Math.min(
      1,
      this.overlays.reduce((s, o) => s + o.weight, 0),
    );

    // 5. Apply weights, phase and overlay share.
    const overlayTracks = this.overlayWeights;
    overlayTracks.clear();
    for (const o of this.overlays) overlayTracks.set(o.track, o.weight);
    for (const t of this.tracks.values()) {
      const ow = overlayTracks.get(t) ?? 0;
      t.lower.setEffectiveWeight(t.weight);
      t.upper.setEffectiveWeight(t.weight * (1 - overlayTotal) + ow);
      if (locomotion.has(t)) {
        const d = t.prepared.clip.duration;
        const time = (t.reverse ? 1 - this.phase : this.phase) * d;
        t.lower.time = t.upper.time = Math.min(time, d - 1e-4);
        t.lower.timeScale = t.upper.timeScale = 0;
      }
    }

    // 6. Full-body one-shots: report the end so the posture can move on.
    if (full && fullTrack && ONE_SHOT.has(full)) {
      const a = fullTrack.lower;
      if (!a.isRunning() || a.time >= fullTrack.prepared.clip.duration - 1e-3)
        this.finished.push(full);
    }

    this.first = false;
    this.mixer.update(dt);
  }

  debug(): AnimDebug {
    return {
      base: [...this.tracks.values()]
        .filter((t) => t.weight > 0.01)
        .map((t) => ({ name: t.key, weight: t.weight })),
      overlay: this.overlays.map((o) => ({ name: o.name, weight: o.weight })),
      phase: this.phase,
    };
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
