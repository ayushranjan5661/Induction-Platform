/**
 * Face: blinking, expressions, lip-sync and eye/head gaze for a realistic
 * character. Works through morph targets (blendshapes) found on the model:
 *  - Oculus/Meta visemes (`viseme_aa`, `viseme_PP`…) when present, otherwise
 *  - ARKit shapes (`jawOpen`, `mouthFunnel`, `mouthSmileLeft`…), otherwise
 *  - a jaw bone, otherwise the mouth stays still and the report says so.
 * Runs after the body animation each frame, so face and body move together.
 */
import type { Emotion } from '@induction/shared';
import type { Mesh, Object3D } from 'three';
import {
  MOUTH_SHAPES,
  visemeAt,
  visemeTimeline,
  type Viseme,
  type VisemeKey,
} from '../character/visemes';
import { EXPRESSION_SHAPES } from './config';
import { follow } from './locomotion.logic';

/** Our visemes → Oculus viseme names. */
export const OCULUS_VISEMES: Record<Viseme, string> = {
  rest: 'viseme_sil',
  mbp: 'viseme_PP',
  aa: 'viseme_aa',
  ee: 'viseme_E',
  ih: 'viseme_I',
  oh: 'viseme_O',
  oo: 'viseme_U',
  fv: 'viseme_FF',
  th: 'viseme_TH',
  l: 'viseme_nn',
  sz: 'viseme_SS',
  ch: 'viseme_CH',
  r: 'viseme_RR',
  kg: 'viseme_kk',
};

/** A mouth shape as ARKit blendshape weights. */
export function arkitMouth(v: Viseme): Record<string, number> {
  const s = MOUTH_SHAPES[v];
  return {
    jawOpen: s.open * 0.55,
    mouthClose: v === 'mbp' ? 0.35 : 0,
    mouthPress: v === 'mbp' ? 0.3 : 0,
    mouthFunnel: s.round * 0.5,
    mouthPucker: Math.max(0, -s.wide) * s.round * 0.6,
    mouthStretch: Math.max(0, s.wide) * 0.3,
    mouthRollLower: s.tuck * 0.5,
    mouthUpperUp: s.teeth * 0.15,
  };
}

/** Other spellings of shape names some exporters use. */
const SHAPE_ALIASES: Record<string, string[]> = {
  eyeBlink: ['eyeBlink', 'eyesClosed', 'blink', 'Eye_Blink'],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

interface Target {
  mesh: Mesh;
  index: number;
}

export class MorphIndex {
  private readonly map = new Map<string, Target[]>();

  constructor(root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh;
      const dict = mesh.morphTargetDictionary;
      if (!dict || !mesh.morphTargetInfluences) return;
      for (const [name, index] of Object.entries(dict)) {
        const key = norm(name);
        const list = this.map.get(key) ?? [];
        list.push({ mesh, index });
        this.map.set(key, list);
      }
    });
  }

  get size(): number {
    return this.map.size;
  }

  /** Targets for a shape, including its left/right halves (`mouthSmileLeft`, `_L`). */
  resolve(name: string): Target[] {
    const out: Target[] = [];
    for (const spelling of SHAPE_ALIASES[name] ?? [name]) {
      const base = norm(spelling);
      for (const suffix of ['', 'left', 'right', 'l', 'r'])
        out.push(...(this.map.get(base + suffix) ?? []));
      if (out.length) break;
    }
    return out;
  }

  has(name: string): boolean {
    return this.resolve(name).length > 0;
  }
}

export type LipSyncMode = 'oculus' | 'arkit' | 'jaw' | 'none';

export class FacialController {
  readonly mode: LipSyncMode;
  readonly canBlink: boolean;
  readonly expressionShapes: number;
  private readonly morphs: MorphIndex;
  private readonly resolved = new Map<string, Target[]>();
  /** Smoothed weights by shape name. */
  private readonly weights = new Map<string, number>();
  /** This frame's target weights (reused every frame). */
  private readonly goal = new Map<string, number>();

  private emotion: Emotion = 'FRIENDLY';
  private speaking = false;
  private word: { timeline: VisemeKey[]; start: number; ms: number } | null = null;
  private clock = 0;
  private nextBlink = 2;
  private blinkStart = -1;
  private chatter = 0;

  constructor(
    root: Object3D,
    private readonly jaw: Object3D | undefined,
    private readonly random: () => number = Math.random,
  ) {
    this.morphs = new MorphIndex(root);
    this.mode = this.morphs.has('viseme_aa')
      ? 'oculus'
      : this.morphs.has('jawOpen')
        ? 'arkit'
        : jaw
          ? 'jaw'
          : 'none';
    this.canBlink = this.morphs.has('eyeBlink');
    const all = new Set(Object.values(EXPRESSION_SHAPES).flatMap((e) => Object.keys(e)));
    this.expressionShapes = [...all].filter((n) => this.morphs.has(n)).length;
    this.jawRest = jaw?.quaternion.clone() ?? null;
  }

  private readonly jawRest: Object3D['quaternion'] | null;

  setEmotion(emotion: Emotion): void {
    this.emotion = emotion;
  }

  setSpeaking(on: boolean): void {
    this.speaking = on;
    if (!on) this.word = null;
  }

  speakWord(text: string, ms: number): void {
    this.word = { timeline: visemeTimeline(text), start: this.clock, ms: Math.max(80, ms) };
  }

  private targets(name: string): Target[] {
    let t = this.resolved.get(name);
    if (!t) {
      t = this.morphs.resolve(name);
      this.resolved.set(name, t);
    }
    return t;
  }

  /** The mouth shape now. */
  private currentViseme(): Viseme {
    if (!this.speaking) return 'rest';
    if (this.word) {
      const progress = ((this.clock - this.word.start) * 1000) / this.word.ms;
      if (progress < 1) return visemeAt(this.word.timeline, progress);
      return 'rest';
    }
    // Speaking with no word timing: a gentle generic rhythm.
    const cycle = ['aa', 'ih', 'mbp', 'oh', 'ee', 'sz'] as const;
    return cycle[Math.floor(this.chatter * 9) % cycle.length]!;
  }

  update(dt: number): void {
    this.clock += dt;
    this.chatter += dt;
    const goal = this.goal;
    goal.clear();
    const add = (name: string, w: number) => goal.set(name, Math.min(1, (goal.get(name) ?? 0) + w));

    // Expression.
    for (const [name, w] of Object.entries(EXPRESSION_SHAPES[this.emotion])) add(name, w);

    // Lip-sync. Smiles are relaxed while speaking so the mouth shapes read clearly.
    const viseme = this.currentViseme();
    if (this.speaking && goal.has('mouthSmile'))
      goal.set('mouthSmile', goal.get('mouthSmile')! * 0.6);
    if (this.mode === 'oculus') {
      add(OCULUS_VISEMES[viseme], viseme === 'rest' ? 0.4 : 0.85);
    } else if (this.mode === 'arkit') {
      for (const [name, w] of Object.entries(arkitMouth(viseme))) if (w > 0) add(name, w);
    }

    // Blinking every 2-6 seconds, a little more often while talking.
    if (this.blinkStart < 0 && this.clock >= this.nextBlink) this.blinkStart = this.clock;
    let blink = 0;
    if (this.blinkStart >= 0) {
      const t = (this.clock - this.blinkStart) / 0.16;
      blink = t < 0.5 ? t * 2 : Math.max(0, 2 - t * 2);
      if (t >= 1) {
        this.blinkStart = -1;
        this.nextBlink = this.clock + (this.speaking ? 1.6 : 2) + this.random() * 4;
      }
    }

    // Apply, smoothing everything except the blink (which must be quick).
    // Shapes in this frame's goal first, then those easing out (same order as before).
    const k = follow(dt, 0.06);
    for (const [name, target] of goal) {
      const current = this.weights.get(name) ?? 0;
      const next = current + (target - current) * k;
      this.weights.set(name, next);
      for (const t of this.targets(name)) t.mesh.morphTargetInfluences![t.index] = next;
    }
    for (const [name, current] of this.weights) {
      if (goal.has(name)) continue;
      const next = current - current * k;
      if (next < 0.001) this.weights.delete(name);
      else this.weights.set(name, next);
      for (const t of this.targets(name)) t.mesh.morphTargetInfluences![t.index] = next;
    }
    if (this.canBlink)
      for (const t of this.targets('eyeBlink')) t.mesh.morphTargetInfluences![t.index] = blink;

    // Jaw bone fallback: rotate the jaw open.
    if (this.mode === 'jaw' && this.jaw && this.jawRest) {
      const open = MOUTH_SHAPES[viseme].open;
      const prev = this.weights.get('__jaw') ?? 0;
      const w = prev + (open - prev) * k;
      this.weights.set('__jaw', w);
      this.jaw.quaternion.copy(this.jawRest);
      this.jaw.rotateX(w * 0.25);
    }
  }
}
