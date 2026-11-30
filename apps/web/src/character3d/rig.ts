/**
 * Finds the humanoid bones in a loaded character, whatever the exporter called
 * them (Mixamo `mixamorig:Hips`, Character Creator `CC_Base_Pelvis`, Blender
 * `thigh.L`…), and adapts animation clips to that skeleton by bone name.
 */
import { AnimationClip, Bone, Object3D, PropertyBinding, type KeyframeTrack } from 'three';

/** Lower-case, no separators, no common rig prefixes. */
export function normalizeBoneName(name: string): string {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  // Mixamo also exports `mixamorig1:`, `mixamorig2:`… when several rigs share a scene.
  const stripped = n.replace(/^(mixamorig\d*|ccbase|armature|bip0*1|def)/, '');
  return stripped || n;
}

/** Normalised candidate names for each humanoid role, most likely first. */
const ROLES = {
  hips: ['hips', 'pelvis', 'hip'],
  spine: ['spine', 'spine01', 'waist'],
  chest: ['spine2', 'spine1', 'chest', 'spine02', 'spine03', 'upperchest'],
  neck: ['neck', 'neck1', 'neckt1'],
  head: ['head'],
  jaw: ['jaw', 'jawroot', 'lowerjaw'],
  leftEye: ['lefteye', 'eyel', 'leye', 'eyeleft'],
  rightEye: ['righteye', 'eyer', 'reye', 'eyeright'],
  leftUpLeg: ['leftupleg', 'lthigh', 'thighl', 'leftthigh', 'upperlegl', 'leftupperleg'],
  leftLeg: [
    'leftleg',
    'lcalf',
    'calfl',
    'shinl',
    'leftshin',
    'lowerlegl',
    'leftlowerleg',
    'leftknee',
  ],
  leftFoot: ['leftfoot', 'lfoot', 'footl'],
  rightUpLeg: ['rightupleg', 'rthigh', 'thighr', 'rightthigh', 'upperlegr', 'rightupperleg'],
  rightLeg: [
    'rightleg',
    'rcalf',
    'calfr',
    'shinr',
    'rightshin',
    'lowerlegr',
    'rightlowerleg',
    'rightknee',
  ],
  rightFoot: ['rightfoot', 'rfoot', 'footr'],
} as const;
export type BoneRole = keyof typeof ROLES;

export interface Rig {
  bones: Partial<Record<BoneRole, Object3D>>;
  /** Normalised bone name → the bone's real name in this model. */
  byName: Map<string, string>;
  /** Real names of bones from the spine up (arms, neck, head, face). */
  upperBody: Set<string>;
}

export function findRig(root: Object3D): Rig {
  const byNorm = new Map<string, Object3D>();
  const byName = new Map<string, string>();
  root.traverse((o) => {
    if (!(o as Bone).isBone && o.type !== 'Bone') return;
    const n = normalizeBoneName(o.name);
    if (!byNorm.has(n)) byNorm.set(n, o);
    byName.set(n, o.name);
  });
  // Some exports keep bones as plain nodes; fall back to every named node.
  if (byNorm.size === 0)
    root.traverse((o) => {
      if (!o.name) return;
      const n = normalizeBoneName(o.name);
      if (!byNorm.has(n)) byNorm.set(n, o);
      byName.set(n, o.name);
    });

  const bones: Partial<Record<BoneRole, Object3D>> = {};
  for (const role of Object.keys(ROLES) as BoneRole[]) {
    for (const candidate of ROLES[role]) {
      const bone = byNorm.get(candidate);
      if (bone) {
        bones[role] = bone;
        break;
      }
    }
  }

  const upperBody = new Set<string>();
  const spine = bones.spine ?? bones.chest;
  spine?.traverse((o) => {
    if (o.name) upperBody.add(o.name);
  });
  return { bones, byName, upperBody };
}

/**
 * Renames a clip's bone tracks to this model's bones (matching normalised names)
 * and drops tracks for bones the model does not have. Returns null when nothing
 * matched (a clip made for a different skeleton).
 */
export function retargetByName(clip: AnimationClip, rig: Rig): AnimationClip | null {
  const tracks: KeyframeTrack[] = [];
  let matched = 0;
  for (const track of clip.tracks) {
    const parsed = PropertyBinding.parseTrackName(track.name);
    const node = parsed.nodeName ?? '';
    // Morph-target tracks (face) are kept as they are.
    if (parsed.propertyName === 'morphTargetInfluences') {
      tracks.push(track.clone());
      continue;
    }
    const real = rig.byName.get(normalizeBoneName(node));
    if (!real) continue;
    // Scale tracks on bones fight facial and IK fixes; motion-capture rarely needs them.
    if (parsed.propertyName === 'scale') continue;
    const copy = track.clone();
    copy.name = `${PropertyBinding.sanitizeNodeName(real)}.${parsed.propertyName}`;
    tracks.push(copy);
    matched += 1;
  }
  if (matched === 0) return null;
  return new AnimationClip(clip.name, clip.duration, tracks);
}

/** Splits a clip into upper-body and lower-body halves (for layering). */
export function splitClip(
  clip: AnimationClip,
  rig: Rig,
): { upper: AnimationClip; lower: AnimationClip } {
  const upper: KeyframeTrack[] = [];
  const lower: KeyframeTrack[] = [];
  const upperSanitized = new Set(
    [...rig.upperBody].map((n) => PropertyBinding.sanitizeNodeName(n)),
  );
  for (const track of clip.tracks) {
    const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name);
    if (propertyName === 'morphTargetInfluences' || upperSanitized.has(nodeName ?? ''))
      upper.push(track);
    else lower.push(track);
  }
  return {
    upper: new AnimationClip(`${clip.name}:upper`, clip.duration, upper),
    lower: new AnimationClip(`${clip.name}:lower`, clip.duration, lower),
  };
}

/** Finds the hips position and rotation tracks of a (retargeted) clip. */
export function hipsTracks(
  clip: AnimationClip,
  rig: Rig,
): { position: KeyframeTrack | null; rotation: KeyframeTrack | null } {
  const hips = rig.bones.hips;
  if (!hips) return { position: null, rotation: null };
  const name = PropertyBinding.sanitizeNodeName(hips.name);
  let position: KeyframeTrack | null = null;
  let rotation: KeyframeTrack | null = null;
  for (const t of clip.tracks) {
    if (t.name === `${name}.position`) position = t;
    if (t.name === `${name}.quaternion`) rotation = t;
  }
  return { position, rotation };
}
