import {
  AnimationClip,
  Bone,
  Object3D,
  QuaternionKeyframeTrack,
  Quaternion,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { describe, expect, it } from 'vitest';
import { assetUrl, findAliased, normalizeClipName } from './assets';
import { MOVE } from './config';
import { arkitMouth, OCULUS_VISEMES } from './facial';
import { solveTwoBone } from './ik';
import {
  STILL,
  angleDelta,
  initialMove,
  locomotionBlend,
  maxSpeedFor,
  stepMove,
  toLocal,
  type MoveState,
} from './locomotion.logic';
import { INITIAL_BODY, baseClip, bodyReducer, canMove } from './posture.logic';
import { findRig, normalizeBoneName, retargetByName, splitClip } from './rig';
import { extractRootMotion } from './rootMotion';

const run = (s: MoveState, input: Parameters<typeof stepMove>[1], seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) s = stepMove(s, input, dt);
  return s;
};
const speedOf = (s: MoveState) => Math.hypot(s.velocity.x, s.velocity.z);

describe('locomotion', () => {
  it('accelerates gradually to walking speed and stops gradually', () => {
    let s = initialMove();
    s = stepMove(s, { ...STILL, forward: 1 }, 1 / 60);
    expect(speedOf(s)).toBeLessThan(0.1); // no instant start
    s = run(s, { ...STILL, forward: 1 }, 2);
    expect(speedOf(s)).toBeCloseTo(MOVE.walkSpeed, 2);
    const one = stepMove(s, STILL, 1 / 60);
    expect(speedOf(one)).toBeGreaterThan(MOVE.walkSpeed * 0.9); // no instant stop
    expect(speedOf(run(s, STILL, 1))).toBe(0);
  });

  it('moves sideways while keeping its facing', () => {
    const s = run(initialMove(), { ...STILL, right: 1 }, 2);
    expect(s.yaw).toBe(0);
    const local = toLocal(s.velocity, s.yaw);
    expect(local.right).toBeCloseTo(MOVE.strafeSpeed, 2);
    expect(Math.abs(local.forward)).toBeLessThan(1e-6);
    // Facing +z, the avatar's right is -x.
    expect(s.position.x).toBeLessThan(0);
  });

  it('walks backwards slower than forwards and runs faster', () => {
    expect(maxSpeedFor(-1, 0, false)).toBeCloseTo(MOVE.backSpeed);
    expect(maxSpeedFor(1, 0, true)).toBeCloseTo(MOVE.runSpeed);
    expect(maxSpeedFor(-1, 0, true)).toBeCloseTo(MOVE.backSpeed); // no running backwards
  });

  it('turns smoothly to a requested facing, by the shortest way', () => {
    let s = initialMove(undefined, 0.1);
    s = stepMove(s, { ...STILL, faceYaw: -0.1 + Math.PI * 2 }, 1 / 60);
    expect(s.yawRate).toBeLessThan(0); // shortest way is to the right
    s = run(s, { ...STILL, faceYaw: Math.PI }, 3);
    expect(Math.abs(angleDelta(s.yaw, Math.PI))).toBeLessThan(0.02);
  });

  it('walks to a point and stops on it', () => {
    const s = run(initialMove(), { ...STILL, goTo: { x: 2, z: 1 } }, 6);
    expect(Math.hypot(s.position.x - 2, s.position.z - 1)).toBeLessThan(MOVE.arriveRadius + 0.02);
    expect(speedOf(s)).toBeLessThan(0.15);
  });
});

describe('blend space', () => {
  it('stands when still, walks forward, then blends into running', () => {
    expect(locomotionBlend(0, 0, 0, {}).stand).toBe(1);
    const walk = locomotionBlend(MOVE.walkSpeed, 0, 0, {});
    expect(walk.stand).toBe(0);
    expect(walk.clips.walkForward).toBeCloseTo(1);
    const fast = locomotionBlend(MOVE.runSpeed, 0, 0, {});
    expect(fast.clips.runForward).toBeCloseTo(1);
  });

  it('mixes the two nearest directions on a diagonal, weights summing to one', () => {
    const b = locomotionBlend(1, 1, 0, {});
    expect(b.clips.walkForward).toBeCloseTo(0.5);
    expect(b.clips.walkRight).toBeCloseTo(0.5);
    const sum = b.stand + Object.values(b.clips).reduce((x, y) => x + y, 0);
    expect(sum).toBeCloseTo(1);
  });

  it('plays clips at the rate that matches ground speed', () => {
    const info = { walkForward: { speed: 1.4, duration: 1.2 } };
    const b = locomotionBlend(1.4, 0, 0, info);
    expect(b.phaseRate).toBeCloseTo(1 / 1.2);
    const slow = locomotionBlend(1.0, 0, 0, info);
    expect(slow.phaseRate).toBeCloseTo(1.0 / 1.4 / 1.2);
  });

  it('reports turning on the spot only when standing', () => {
    expect(locomotionBlend(0, 0, MOVE.turnRateStill, {}).turn).toBeCloseTo(1);
    expect(locomotionBlend(MOVE.walkSpeed, 0, MOVE.turnRateStill, {}).turn).toBe(0);
  });
});

describe('posture', () => {
  const all = { has: () => true };
  it('sits down, stays seated, stands up', () => {
    let s = bodyReducer(INITIAL_BODY, { type: 'sit' }, all);
    expect(s.posture).toBe('sittingDown');
    expect(canMove(s)).toBe(false);
    s = bodyReducer(s, { type: 'finished', name: 'sitDown' }, all);
    expect(s.posture).toBe('seated');
    expect(baseClip(s)).toBe('sitIdle');
    s = bodyReducer(s, { type: 'stand' }, all);
    expect(s.posture).toBe('standingUp');
    s = bodyReducer(s, { type: 'finished', name: 'standUp' }, all);
    expect(s).toEqual(INITIAL_BODY);
  });

  it('ignores moves whose clips are missing', () => {
    const none = { has: () => false };
    expect(bodyReducer(INITIAL_BODY, { type: 'sit' }, none)).toBe(INITIAL_BODY);
    expect(bodyReducer(INITIAL_BODY, { type: 'oneShot', name: 'greet' }, none)).toBe(INITIAL_BODY);
  });
});

describe('root motion', () => {
  const frame = { up: new Vector3(0, 1, 0), forward: new Vector3(0, 0, 1), scale: 1 };

  it('measures travel speed and removes only the steady travel', () => {
    // 1 s walk: 1.4 m forward with a 2 cm sideways sway.
    const times = [0, 0.5, 1];
    const values = new Float32Array([0, 1, 0, 0.02, 1, 0.7, 0, 1, 1.4]);
    const m = extractRootMotion({ times, values }, null, 1, frame);
    expect(m.speed).toBeCloseTo(1.4);
    expect(m.travelForward).toBeCloseTo(1.4);
    expect(values[8]).toBeCloseTo(0); // end back at the start
    expect(values[3]).toBeCloseTo(0.02); // sway kept
  });

  it('measures and removes turning', () => {
    const q = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a);
    const keys = [q(0), q(Math.PI / 4), q(Math.PI / 2)];
    const values = new Float32Array(keys.flatMap((k) => [k.x, k.y, k.z, k.w]));
    const m = extractRootMotion(null, { times: [0, 0.5, 1], values }, 1, frame);
    expect(m.yawDelta).toBeCloseTo(Math.PI / 2);
    const last = new Quaternion(values[8], values[9], values[10], values[11]);
    expect(Math.abs(last.angleTo(new Quaternion()))).toBeLessThan(1e-5);
  });
});

describe('rig', () => {
  it('normalises names from different exporters', () => {
    expect(normalizeBoneName('mixamorig:LeftUpLeg')).toBe('leftupleg');
    expect(normalizeBoneName('mixamorig1:RightLeg')).toBe('rightleg');
    expect(normalizeBoneName('mixamorigRightFoot')).toBe('rightfoot');
    expect(normalizeBoneName('CC_Base_Pelvis')).toBe('pelvis');
    expect(normalizeBoneName('DEF-thigh.L')).toBe('thighl');
  });

  function skeleton() {
    const names = ['mixamorigHips', 'mixamorigSpine', 'mixamorigHead', 'mixamorigLeftUpLeg'];
    const [hips, spine, head, leg] = names.map((n) => Object.assign(new Bone(), { name: n }));
    hips!.add(spine!, leg!);
    spine!.add(head!);
    const root = new Object3D();
    root.add(hips!);
    return root;
  }

  it('finds roles and the upper body', () => {
    const rig = findRig(skeleton());
    expect(rig.bones.hips?.name).toBe('mixamorigHips');
    expect(rig.bones.leftUpLeg?.name).toBe('mixamorigLeftUpLeg');
    expect([...rig.upperBody].sort()).toEqual(['mixamorigHead', 'mixamorigSpine']);
  });

  it('retargets tracks by bone name and splits upper from lower body', () => {
    const rig = findRig(skeleton());
    const clip = new AnimationClip('walk', 1, [
      new QuaternionKeyframeTrack('mixamorig1Spine.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
      new VectorKeyframeTrack('mixamorig1Hips.position', [0, 1], [0, 1, 0, 0, 1, 0]),
      new VectorKeyframeTrack('Unknown.position', [0, 1], [0, 0, 0, 0, 0, 0]),
    ]);
    const out = retargetByName(clip, rig)!;
    expect(out.tracks.map((t) => t.name).sort()).toEqual([
      'mixamorigHips.position',
      'mixamorigSpine.quaternion',
    ]);
    const { upper, lower } = splitClip(out, rig);
    expect(upper.tracks.map((t) => t.name)).toEqual(['mixamorigSpine.quaternion']);
    expect(lower.tracks.map((t) => t.name)).toEqual(['mixamorigHips.position']);
  });
});

describe('assets', () => {
  it('matches clip names by alias', () => {
    expect(normalizeClipName('Armature|Walking')).toBe('walking');
    const clips = [{ name: 'Idle' }, { name: 'Armature|Run' }, { name: 'Walk' }];
    expect(findAliased('runForward', clips)?.name).toBe('Armature|Run');
    expect(findAliased('walkForward', clips)?.name).toBe('Walk');
    expect(findAliased('wave', clips)).toBeNull();
  });

  it('keeps asset paths on this site', () => {
    expect(assetUrl('anim/Walking.glb')).toBe('/avatars3d/anim/Walking.glb');
    expect(assetUrl('/models/a.glb')).toBe('/models/a.glb');
    expect(assetUrl('https://example.com/a.glb')).toBeNull();
    expect(assetUrl('//cdn.example.com/a.glb')).toBeNull();
  });
});

describe('face', () => {
  it('maps every viseme to an Oculus shape and an ARKit mouth', () => {
    expect(Object.keys(OCULUS_VISEMES)).toHaveLength(14);
    expect(arkitMouth('aa').jawOpen).toBeGreaterThan(arkitMouth('mbp').jawOpen ?? 1);
    expect(arkitMouth('oo').mouthFunnel).toBeGreaterThan(0.3);
    expect(arkitMouth('mbp').mouthClose).toBeGreaterThan(0);
  });
});

describe('two-bone IK', () => {
  it('puts the foot on the target with the knee bending forward', () => {
    // Straight leg hanging down: hip at y=1, knee at 0.5, ankle at 0.
    const hip = new Bone();
    const knee = new Bone();
    const ankle = new Bone();
    hip.position.set(0, 1, 0);
    knee.position.set(0, -0.5, 0);
    ankle.position.set(0, -0.5, 0);
    hip.add(knee);
    knee.add(ankle);
    hip.updateMatrixWorld(true);
    const target = new Vector3(0, 0.2, 0.1);
    solveTwoBone(hip, knee, ankle, target, new Vector3(0, 0.5, 1));
    const end = ankle.getWorldPosition(new Vector3());
    expect(end.distanceTo(target)).toBeLessThan(1e-3);
    expect(knee.getWorldPosition(new Vector3()).z).toBeGreaterThan(0.1); // knee forward
  });
});
