import { AvatarAppearanceSchema, CHARACTER_IDS, GESTURES } from '@induction/shared';
import { describe, expect, it } from 'vitest';
import {
  approach,
  cadenceFor,
  crCurve,
  envelope,
  GAIT,
  keyCurve,
  kneeIk,
  leftOf,
  spring,
  STANCE_PITCH,
  stepTarget,
  wrapA,
} from './gait.logic';
import { CHARACTER_LOOKS, customise, darken, lookFor } from './looks';
import { blendArm, EMOTION_FACE, gestureFor, REST, talkBeat } from './poses.logic';

describe('gait math', () => {
  it('wraps angles into (-PI, PI]', () => {
    expect(wrapA(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapA(-Math.PI / 2 - 2 * Math.PI)).toBeCloseTo(-Math.PI / 2);
  });

  it('curves pass through their end keys', () => {
    expect(keyCurve(STANCE_PITCH, 0)).toBeCloseTo(0.3);
    expect(keyCurve(STANCE_PITCH, 1)).toBeCloseTo(-0.62);
    expect(crCurve(STANCE_PITCH, 0.6)).toBeCloseTo(0);
    // flat foot through mid-stance
    expect(keyCurve(STANCE_PITCH, 0.4)).toBeCloseTo(0);
  });

  it('a spring settles on its target', () => {
    const s = { x: 0, v: 0 };
    for (let i = 0; i < 300; i += 1) spring(s, 1, 1 / 60, 10, 0.8);
    expect(s.x).toBeCloseTo(1, 3);
  });

  it('cadence rises with speed', () => {
    expect(cadenceFor(GAIT.speed, 0)).toBeGreaterThan(cadenceFor(0.2, 0));
  });

  it('knee IK keeps the bones their length', () => {
    for (const d of [0.2, 0.35, 0.49, 0.8]) {
      const k = kneeIk(d);
      expect(Math.hypot(k.along, k.out)).toBeCloseTo(GAIT.thigh);
      expect(Math.hypot(k.dist - k.along, k.out)).toBeCloseTo(GAIT.shin);
      expect(k.dist).toBeLessThan(GAIT.thigh + GAIT.shin);
    }
  });
});

describe('step placement', () => {
  const base = { yaw: 0, turn: 0, cadence: 1.3, phase: 0.6 };

  it('lands ahead of a body walking forward', () => {
    const t = stepTarget({
      ...base,
      pos: { x: 0, z: 0 },
      vel: { x: 0, z: 0.5 },
      side: 1,
      otherPlant: { x: -0.09, z: 0 },
    });
    expect(t.z).toBeGreaterThan(0.2);
    expect(t.x).toBeCloseTo(GAIT.footHalf, 2);
  });

  it('never crosses the other foot when side-stepping', () => {
    const l = leftOf(0);
    const other = { x: 0.3, z: 0 };
    const t = stepTarget({
      ...base,
      pos: { x: 0.2, z: 0 },
      vel: { x: 0.6, z: 0 },
      side: -1,
      otherPlant: other,
    });
    const gap = ((t.x - other.x) * l.x + (t.z - other.z) * l.z) * -1;
    expect(gap).toBeGreaterThanOrEqual(GAIT.minGap - 1e-9);
  });

  it('never reaches further than the leg', () => {
    const t = stepTarget({
      ...base,
      pos: { x: 0, z: 0 },
      vel: { x: 0, z: 5 },
      side: 1,
      otherPlant: { x: 0, z: 0 },
    });
    expect(Math.hypot(t.x, t.z)).toBeLessThanOrEqual(GAIT.maxReach + 1e-9);
  });
});

describe('walking to a point', () => {
  it('turns toward the target before walking fast', () => {
    const behind = approach({ x: 0, z: 0 }, 0, { x: 0, z: -2 }, null);
    expect(behind.speed).toBeCloseTo(0);
    expect(Math.abs(behind.turn)).toBeGreaterThan(1);
    const ahead = approach({ x: 0, z: 0 }, 0, { x: 0, z: 2 }, null);
    expect(ahead.speed).toBeCloseTo(GAIT.speed);
  });

  it('slows near the target and then turns to face the audience', () => {
    const near = approach({ x: 0, z: 0 }, Math.PI / 2, { x: 0.2, z: 0 }, 0);
    expect(near.speed).toBeLessThan(GAIT.speed * 0.5);
    const there = approach({ x: 0, z: 0 }, Math.PI / 2, { x: 0.01, z: 0 }, 0);
    expect(there.speed).toBe(0);
    expect(there.turn).toBeLessThan(0);
    expect(there.arrived).toBe(false);
    expect(approach({ x: 0, z: 0 }, 0, { x: 0, z: 0 }, 0).arrived).toBe(true);
  });
});

describe('gestures', () => {
  it('every script gesture except NONE has a pose', () => {
    for (const g of GESTURES) expect(!!gestureFor(g)).toBe(g !== 'NONE');
  });

  it('player actions have poses', () => {
    for (const a of [
      'greet',
      'cheer',
      'jump',
      'laugh',
      'listen',
      'scratchHead',
      'nod',
      'thumbsUp',
      'applaud',
      'think',
    ])
      expect(gestureFor(a)).not.toBeNull();
  });

  it('pointing right uses the arm on the right of the screen', () => {
    const p = gestureFor('POINT_RIGHT')!.pose(1);
    expect(p.L).toBeDefined();
    expect(p.R).toBeUndefined();
  });

  it('eases in and out and is still at both ends', () => {
    expect(envelope(0, 2)).toBe(0);
    expect(envelope(2, 2)).toBe(0);
    expect(envelope(1, 2)).toBeCloseTo(1);
    expect(talkBeat(0, 1.2, false, 'R').R).toEqual(REST);
  });

  it('blends arm poses', () => {
    const b = blendArm(REST, { ...REST, flex: 1 }, 0.5);
    expect(b.flex).toBeCloseTo((REST.flex + 1) / 2);
  });

  it('has a face for every emotion', () => {
    for (const e of [
      'NEUTRAL',
      'FRIENDLY',
      'CHEERFUL',
      'EXCITED',
      'PROUD',
      'HOPEFUL',
      'EMPATHETIC',
      'SERIOUS',
      'ENCOURAGING',
    ])
      expect(EMOTION_FACE[e]).toBeDefined();
  });
});

describe('looks', () => {
  it('every ready-drawn character has a 3D look', () => {
    for (const id of CHARACTER_IDS) expect(CHARACTER_LOOKS[id]).toBeDefined();
  });

  it('uses the character look when a character is set, else the appearance fields', () => {
    const drawn = AvatarAppearanceSchema.parse({ character: '15-aisha' });
    expect(lookFor(drawn).hairStyle).toBe('hijab');
    const built = AvatarAppearanceSchema.parse({
      top: 'jacket',
      outfit: '#112233',
      hairStyle: 'spiky',
    });
    const l = lookFor(built);
    expect(l.top).toBe('jacket');
    expect(l.outfit).toBe('#112233');
    expect(l.hairStyle).toBe('spikes');
  });

  it('applies a presenter own changes over the character look', () => {
    const a = AvatarAppearanceSchema.parse({
      character: '13-yuki',
      look: { skin: '#7A4A2C', hairStyle: 'long', top: 'jacket', outfit: '#112233' },
    });
    const base = CHARACTER_LOOKS['13-yuki'];
    const l = lookFor(a);
    expect(l.skin).toBe('#7A4A2C');
    expect(l.hairStyle).toBe('long');
    expect(l.top).toBe('jacket');
    expect(l.outfit).toBe('#112233');
    // untouched parts stay the character's
    expect(l.pants).toBe(base.pants);
    expect(l.glasses).toBe(base.glasses);
    // a jacket has no tie, and the shirt under it stays a different colour
    expect(l.tie).toBeUndefined();
    expect(l.inner).not.toBe(l.outfit);
    expect(l.trim).toBe(darken('#112233', 0.82));
    expect(lookFor(AvatarAppearanceSchema.parse({ character: '13-yuki' }))).toBe(base);
  });

  it('drops parts that no longer fit, and turns accessories on and off', () => {
    const omar = CHARACTER_LOOKS['14-omar'];
    expect(customise(omar, { figure: 'feminine' }).beard).toBe(false);
    expect(customise(omar, { hood: true }).hood).toBe(true);
    expect(customise(omar, { hood: true, top: 'polo' }).hood).toBe(false);
    expect(customise(omar, { glasses: true }).glasses).toBe('#2A2A2A');
    const arjun = CHARACTER_LOOKS['02-arjun'];
    expect(customise(arjun, { glasses: false }).glasses).toBeUndefined();
    expect(customise(arjun, { tie: false }).tie).toBeUndefined();
    expect(customise(arjun, { tieColor: '#AA0000' }).tie).toBe('#AA0000');
    // two-tone sleeves go when the jacket is recoloured
    expect(customise(CHARACTER_LOOKS['04-kofi'], { outfit: '#335577' }).sleeves).toBeUndefined();
  });
});
