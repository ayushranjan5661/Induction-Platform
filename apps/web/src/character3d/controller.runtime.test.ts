/**
 * Runs the real controllers (Three.js AnimationMixer included) on a small
 * synthetic skeleton and face, without a browser.
 */
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  Group,
  Mesh,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { describe, expect, it } from 'vitest';
import { prepareClip, type PreparedClip } from './assets';
import { AvatarController } from './AvatarController';
import type { AnimName } from './config';
import { FacialController } from './facial';
import { findRig } from './rig';

function character() {
  const bone = (name: string, y: number) => Object.assign(new Bone(), { name }).translateY(y);
  const hips = bone('Hips', 1);
  const spine = bone('Spine', 0.1);
  const neck = bone('Neck', 0.5);
  const head = bone('Head', 0.1);
  const lUp = bone('LeftUpLeg', 0).translateX(0.1);
  const lLeg = bone('LeftLeg', -0.45);
  const lFoot = bone('LeftFoot', -0.45);
  const rUp = bone('RightUpLeg', 0).translateX(-0.1);
  const rLeg = bone('RightLeg', -0.45);
  const rFoot = bone('RightFoot', -0.45);
  hips.add(spine, lUp, rUp);
  spine.add(neck);
  neck.add(head);
  lUp.add(lLeg);
  lLeg.add(lFoot);
  rUp.add(rLeg);
  rLeg.add(rFoot);
  const model = new Object3D();
  model.add(hips);
  const holder = new Group();
  holder.add(model);
  holder.updateMatrixWorld(true);
  return { holder, model, hips, spine };
}

const still = (name: string, d = 1) =>
  new AnimationClip(name, d, [
    new QuaternionKeyframeTrack('Spine.quaternion', [0, d], [0, 0, 0, 1, 0, 0, 0, 1]),
    new VectorKeyframeTrack('Hips.position', [0, d], [0, 1, 0, 0, 1, 0]),
  ]);

function setup(names: AnimName[], extra: Partial<Record<AnimName, AnimationClip>> = {}) {
  const c = character();
  const rig = findRig(c.model);
  const clips = new Map<AnimName, PreparedClip>();
  for (const n of names) clips.set(n, prepareClip(n, 'test', extra[n] ?? still(n), rig)!);
  const ctl = new AvatarController(c.holder, rig, clips, c.model);
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) ctl.update(1 / 60, null);
  };
  return { ...c, ctl, run };
}

describe('AvatarController with AnimationMixer', () => {
  it('sits down, stays seated, and stands up through the posture clips', () => {
    const { ctl, run } = setup(['idle', 'sitDown', 'sitIdle', 'standUp']);
    ctl.sit();
    expect(ctl.posture).toBe('sittingDown');
    run(1.2);
    expect(ctl.posture).toBe('seated');
    ctl.setInput({ forward: 1 }); // legs are busy: no walking while seated
    run(0.5);
    expect(ctl.snapshot().speed).toBe(0);
    ctl.stop();
    ctl.stand();
    expect(ctl.posture).toBe('standingUp');
    run(1.2);
    expect(ctl.posture).toBe('standing');
  });

  it('plays a gesture on the upper body and fades it out when it ends', () => {
    const { ctl, run } = setup(['idle', 'walkForward', 'wave']);
    ctl.setInput({ forward: 1 });
    run(1);
    expect(ctl.play('wave')).toBe(true);
    run(0.4);
    const during = ctl.snapshot();
    expect(during.anim.overlay.find((o) => o.name === 'wave')!.weight).toBeGreaterThan(0.5);
    expect(during.speed).toBeGreaterThan(1); // still walking while waving
    run(2);
    expect(ctl.snapshot().anim.overlay).toHaveLength(0);
  });

  it('talks on the upper body, lighter while walking', () => {
    const { ctl, run } = setup(['idle', 'walkForward', 'talk']);
    ctl.setTalking(true);
    run(1.5);
    const standing = ctl.snapshot().anim.overlay.find((o) => o.name === 'talk')!.weight;
    ctl.setInput({ forward: 1 });
    run(2);
    const walking = ctl.snapshot().anim.overlay.find((o) => o.name === 'talk')!.weight;
    expect(standing).toBeGreaterThan(0.9);
    expect(walking).toBeLessThan(0.6);
    ctl.setTalking(false);
    run(2);
    expect(ctl.snapshot().anim.overlay).toHaveLength(0);
  });

  it('turns around with a turn clip, applying its rotation as root motion', () => {
    const d = 1.2;
    const q = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a).toArray();
    const turn = new AnimationClip('turn', d, [
      new QuaternionKeyframeTrack(
        'Hips.quaternion',
        [0, d / 2, d],
        [...q(0), ...q(Math.PI / 2), ...q(Math.PI)],
      ),
    ]);
    const { ctl, run } = setup(['idle', 'turnAround'], { turnAround: turn });
    ctl.turnAround();
    expect(ctl.snapshot().state).toBe('turnAround');
    run(1.5);
    expect(Math.abs(ctl.pose.yaw)).toBeCloseTo(Math.PI, 1);
    expect(ctl.snapshot().state).toBe('idle');
  });

  it('crossfades idle to walking instead of switching instantly', () => {
    const { ctl, run } = setup(['idle', 'walkForward']);
    run(0.5);
    ctl.setInput({ forward: 1 });
    run(1 / 60);
    const first = ctl.snapshot().anim.base.find((b) => b.name === 'walkForward')?.weight ?? 0;
    expect(first).toBeLessThan(0.2);
    run(1.5);
    expect(ctl.snapshot().anim.base.find((b) => b.name === 'walkForward')!.weight).toBeGreaterThan(
      0.95,
    );
  });

  it('keeps feet out of the floor with IK', () => {
    // An idle whose hips sit 1.5 cm low: the feet (ankles 10 cm up at rest) would sink.
    const sink = new AnimationClip('sink', 1, [
      new VectorKeyframeTrack('Hips.position', [0, 1], [0, 0.985, 0, 0, 0.985, 0]),
    ]);
    const footY = (ik: boolean) => {
      const { ctl, hips, run } = setup(['idle'], { idle: sink });
      ctl.ikEnabled = ik;
      run(0.5);
      return hips.getObjectByName('LeftFoot')!.getWorldPosition(new Vector3()).y;
    };
    expect(footY(false)).toBeCloseTo(0.085, 3);
    expect(footY(true)).toBeCloseTo(0.1, 3);
  });
});

describe('FacialController', () => {
  function face() {
    const names = [
      'jawOpen',
      'mouthFunnel',
      'mouthSmileLeft',
      'mouthSmileRight',
      'eyeBlinkLeft',
      'eyeBlinkRight',
      'browInnerUp',
    ];
    const mesh = new Mesh(new BufferGeometry());
    mesh.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
    mesh.morphTargetInfluences = names.map(() => 0);
    const root = new Object3D();
    root.add(mesh);
    const w = (n: string) => mesh.morphTargetInfluences![mesh.morphTargetDictionary![n]!]!;
    return { root, w };
  }

  it('uses ARKit shapes for expressions, lip-sync and blinking', () => {
    const { root, w } = face();
    const f = new FacialController(root, undefined, () => 0);
    expect(f.mode).toBe('arkit');
    expect(f.canBlink).toBe(true);
    f.setEmotion('CHEERFUL');
    for (let i = 0; i < 30; i += 1) f.update(1 / 60);
    expect(w('mouthSmileLeft')).toBeGreaterThan(0.4);
    expect(w('mouthSmileRight')).toBeCloseTo(w('mouthSmileLeft'));

    f.setSpeaking(true);
    f.speakWord('aah', 600);
    for (let i = 0; i < 12; i += 1) f.update(1 / 60);
    expect(w('jawOpen')).toBeGreaterThan(0.2);

    // A blink happens within a few seconds and closes the eyes fully.
    let maxBlink = 0;
    for (let i = 0; i < 60 * 4; i += 1) {
      f.update(1 / 60);
      maxBlink = Math.max(maxBlink, w('eyeBlinkLeft'));
    }
    expect(maxBlink).toBeGreaterThan(0.8);
  });
});
