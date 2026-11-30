/**
 * Loads the character model and its animation clips, as listed in
 * `public/avatars3d/manifest.json`, and prepares the clips for this skeleton:
 * bone names matched, hips height matched, root motion measured and removed.
 *
 * Nothing is assumed to exist: a missing manifest, model or clip is reported
 * (`LoadReport`) and the avatar plays what it has.
 */
import { AnimationClip, Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { z } from 'zod';
import {
  ANIM_NAMES,
  AVATAR3D_BASE,
  CLIP_ALIASES,
  DEFAULT_TURN_RATE,
  MANIFEST_URL,
  type AnimName,
  type Body3D,
} from './config';
import { extractRootMotion, type RootMotion } from './rootMotion';
import { findRig, hipsTracks, retargetByName, splitClip, type Rig } from './rig';

const ClipRefSchema = z.union([
  z.string(),
  z.object({ file: z.string(), clip: z.string().optional() }),
]);
const ManifestSchema = z.object({
  models: z.object({ male: z.string().optional(), female: z.string().optional() }).optional(),
  clips: z.record(z.string(), ClipRefSchema).optional(),
});
export type Manifest = z.infer<typeof ManifestSchema>;

export interface PreparedClip {
  name: AnimName;
  /** Where it came from, for the report. */
  source: string;
  clip: AnimationClip;
  upper: AnimationClip;
  lower: AnimationClip;
  motion: RootMotion;
  /** Turning speed a turn clip looks right at, rad/s. */
  turnRate: number;
}

export interface LoadReport {
  modelUrl: string;
  found: { name: AnimName; source: string }[];
  missing: AnimName[];
  warnings: string[];
}

/** Matches clip names inside GLB files: lower case, no separators, no `Armature|` prefix. */
export function normalizeClipName(name: string): string {
  const last = name.split('|').pop() ?? name;
  return last.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Picks the clip for an animation from a list of named clips, using the aliases. */
export function findAliased<T extends { name: string }>(name: AnimName, clips: T[]): T | null {
  const wanted = CLIP_ALIASES[name];
  for (const alias of wanted) {
    const hit = clips.find((c) => normalizeClipName(c.name) === alias);
    if (hit) return hit;
  }
  return null;
}

/** Asset paths are local to the app: relative to /avatars3d, or absolute paths on this site. */
export function assetUrl(path: string): string | null {
  if (/^[a-z]+:/i.test(path) || path.startsWith('//')) return null;
  return path.startsWith('/') ? path : `${AVATAR3D_BASE}/${path.replace(/^\.\//, '')}`;
}

let manifestPromise: Promise<{ manifest: Manifest; warnings: string[] }> | null = null;

export function loadManifest(): Promise<{ manifest: Manifest; warnings: string[] }> {
  manifestPromise ??= (async () => {
    try {
      const res = await fetch(MANIFEST_URL, { headers: { Accept: 'application/json' } });
      if (!res.ok) return { manifest: {}, warnings: [`No ${MANIFEST_URL} (HTTP ${res.status}).`] };
      const parsed = ManifestSchema.safeParse(await res.json());
      if (!parsed.success)
        return {
          manifest: {},
          warnings: [`${MANIFEST_URL} is not valid: ${parsed.error.message}`],
        };
      const warnings: string[] = [];
      for (const key of Object.keys(parsed.data.clips ?? {}))
        if (!(ANIM_NAMES as readonly string[]).includes(key))
          warnings.push(`manifest.json names an unknown animation "${key}"; ignored.`);
      return { manifest: parsed.data, warnings };
    } catch {
      return { manifest: {}, warnings: [`${MANIFEST_URL} is missing or not JSON.`] };
    }
  })();
  return manifestPromise;
}

const gltfCache = new Map<string, Promise<GLTF>>();
let loader: GLTFLoader | null = null;

export function loadGltf(url: string): Promise<GLTF> {
  if (!loader) {
    loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  const l = loader;
  let p = gltfCache.get(url);
  if (!p) {
    p = l.loadAsync(url);
    // A failed load may be retried later (the file might be added while the app runs).
    p.catch(() => gltfCache.delete(url));
    gltfCache.set(url, p);
  }
  return p;
}

/**
 * Bodies whose model failed to load in this page session. Presenters swap often, and each try
 * costs a 404 plus a full WebGL setup and teardown, so later mounts show the 2D character
 * straight away. A page reload (as the dev lab asks for after adding files) tries again.
 */
const missingBodies = new Set<Body3D>();
export const markModelMissing = (body: Body3D): void => void missingBodies.add(body);
export const isModelMissing = (body: Body3D): boolean => missingBodies.has(body);

export function modelUrlFor(body: Body3D, manifest: Manifest): string {
  const custom = manifest.models?.[body];
  return (custom && assetUrl(custom)) || `${AVATAR3D_BASE}/${body}.glb`;
}

const WORLD_UP = new Vector3(0, 1, 0);
const WORLD_FORWARD = new Vector3(0, 0, 1);

/** Hips frame for root-motion maths, read from the model in its rest pose at the origin. */
function hipsFrame(rig: Rig) {
  const hips = rig.bones.hips;
  const parent = hips?.parent;
  if (!hips || !parent) return null;
  parent.updateWorldMatrix(true, false);
  const inv = parent.getWorldQuaternion(new Quaternion()).invert();
  const scale = parent.getWorldScale(new Vector3());
  return {
    up: WORLD_UP.clone().applyQuaternion(inv).normalize(),
    forward: WORLD_FORWARD.clone().applyQuaternion(inv).normalize(),
    scale: scale.y,
    restHeight: hips.position.dot(WORLD_UP.clone().applyQuaternion(inv).normalize()),
  };
}

/** Adapts one clip to the model. */
export function prepareClip(
  name: AnimName,
  source: string,
  raw: AnimationClip,
  rig: Rig,
): PreparedClip | null {
  const clip = retargetByName(raw, rig);
  if (!clip) return null;
  const frame = hipsFrame(rig);
  const { position, rotation } = hipsTracks(clip, rig);
  let motion: RootMotion = {
    speed: 0,
    travelForward: 0,
    travelRight: 0,
    yawDelta: 0,
    duration: clip.duration,
  };
  if (frame) {
    // Clips recorded on a taller or shorter skeleton: scale the hips height to this one.
    if (position && position.values.length >= 3 && frame.restHeight > 1e-4) {
      const v = position.values;
      const g = (i: number) => v[i] ?? 0;
      const clipHeight = g(0) * frame.up.x + g(1) * frame.up.y + g(2) * frame.up.z;
      const ratio = clipHeight > 1e-4 ? frame.restHeight / clipHeight : 1;
      if (ratio > 0.2 && ratio < 5 && Math.abs(ratio - 1) > 0.02)
        for (let i = 0; i < v.length; i += 1) v[i] = g(i) * ratio;
    }
    motion = extractRootMotion(
      position ? { times: position.times, values: position.values as Float32Array } : null,
      rotation ? { times: rotation.times, values: rotation.values as Float32Array } : null,
      clip.duration,
      frame,
    );
  }
  const { upper, lower } = splitClip(clip, rig);
  const turnRate =
    Math.abs(motion.yawDelta) > 0.3 ? Math.abs(motion.yawDelta) / clip.duration : DEFAULT_TURN_RATE;
  return { name, source, clip, upper, lower, motion, turnRate };
}

/**
 * Builds the clip library for a model: clips named in the manifest first,
 * then clips embedded in the model file, matched by alias.
 */
export async function loadClips(
  model: Object3D,
  embedded: AnimationClip[],
  manifest: Manifest,
): Promise<{ rig: Rig; clips: Map<AnimName, PreparedClip>; report: Omit<LoadReport, 'modelUrl'> }> {
  const rig = findRig(model);
  const clips = new Map<AnimName, PreparedClip>();
  const warnings: string[] = [];
  if (!rig.bones.hips) warnings.push('No hips bone found; this model may not be a humanoid rig.');

  const refs = Object.entries(manifest.clips ?? {}).filter(([k]) =>
    (ANIM_NAMES as readonly string[]).includes(k),
  ) as [AnimName, z.infer<typeof ClipRefSchema>][];

  await Promise.all(
    refs.map(async ([name, ref]) => {
      const file = typeof ref === 'string' ? ref : ref.file;
      const url = assetUrl(file);
      if (!url) {
        warnings.push(`${name}: "${file}" is not a local path; skipped.`);
        return;
      }
      try {
        const gltf = await loadGltf(url);
        const wanted = typeof ref === 'string' ? undefined : ref.clip;
        const raw = wanted
          ? gltf.animations.find((a) => a.name === wanted)
          : (gltf.animations[0] ?? undefined);
        if (!raw) {
          warnings.push(`${name}: ${file} has no clip${wanted ? ` named "${wanted}"` : ''}.`);
          return;
        }
        const prepared = prepareClip(name, file, raw, rig);
        if (prepared) clips.set(name, prepared);
        else warnings.push(`${name}: ${file} does not match this skeleton's bone names.`);
      } catch {
        warnings.push(`${name}: could not load ${file}.`);
      }
    }),
  );

  for (const name of ANIM_NAMES) {
    if (clips.has(name)) continue;
    const raw = findAliased(name, embedded);
    if (!raw) continue;
    const prepared = prepareClip(name, `model: ${raw.name}`, raw, rig);
    if (prepared) clips.set(name, prepared);
  }

  return {
    rig,
    clips,
    report: {
      found: [...clips.values()].map((c) => ({ name: c.name, source: c.source })),
      missing: ANIM_NAMES.filter((n) => !clips.has(n)),
      warnings,
    },
  };
}
