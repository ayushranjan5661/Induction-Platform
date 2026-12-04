import { describe, expect, it } from 'vitest';
import {
  chestAt,
  FIGURE_BODY,
  FIGURE_MOTION,
  figureOf,
  profileAt,
  waistOf,
  type Figure,
} from './figure.logic';
import { GAIT, stepTarget } from './gait.logic';

const M = FIGURE_BODY.masculine;
const W = FIGURE_BODY.feminine;
/** Outer shoulder width: the joint plus the deltoid. */
const shoulders = (f: Figure) => FIGURE_BODY[f].shoulderX + FIGURE_BODY[f].deltoid;

describe('figure', () => {
  it('follows the voice when no figure is set', () => {
    expect(figureOf(undefined, 'female')).toBe('feminine');
    expect(figureOf(undefined, 'male')).toBe('masculine');
    expect(figureOf(undefined)).toBe('masculine');
    expect(figureOf('feminine', 'male')).toBe('feminine');
  });

  it('a man has a V-taper: shoulders much wider than hips, chest wider than waist', () => {
    expect(shoulders('masculine') / M.seat[0]).toBeGreaterThan(1.5);
    expect(profileAt(M.torso, 0.25)).toBeGreaterThan(waistOf(M) * 1.08);
  });

  it('a woman has a defined waist over wider hips and narrower shoulders', () => {
    expect(waistOf(W) / W.seat[0]).toBeLessThan(waistOf(M) / M.seat[0]);
    expect(W.seat[0]).toBeGreaterThan(M.seat[0]);
    expect(shoulders('feminine')).toBeLessThan(shoulders('masculine'));
    expect(shoulders('feminine') / W.seat[0]).toBeLessThan(shoulders('masculine') / M.seat[0]);
  });

  it('a woman has slimmer limbs, smaller hands and feet, fuller lips', () => {
    expect(W.upperArm[0]).toBeLessThan(M.upperArm[0]);
    expect(W.bareForearm[1]).toBeLessThan(M.bareForearm[1]);
    expect(W.neck[0]).toBeLessThan(M.neck[0]);
    expect(W.calf[1]).toBeLessThan(M.calf[1]);
    expect(W.hand).toBeLessThan(M.hand);
    expect(W.foot).toBeLessThan(M.foot);
    expect(W.lips).toBeGreaterThan(M.lips);
  });

  it('torso profiles rise from hem to neck', () => {
    for (const b of [M, W])
      for (let i = 1; i < b.torso.length; i += 1)
        expect(b.torso[i]![1]).toBeGreaterThan(b.torso[i - 1]![1]);
  });

  it('the chest swells at the front only, and the bust far more than the chest plane', () => {
    for (const b of [M, W]) {
      const peak = chestAt(b.chest, b.chest.a, b.chest.y);
      expect(peak).toBeCloseTo(b.chest.depth);
      // bridged across the centre, nothing at the back, the waist or the hem
      expect(chestAt(b.chest, 0, b.chest.y)).toBeGreaterThan(peak * 0.5);
      expect(chestAt(b.chest, Math.PI, b.chest.y)).toBeLessThan(peak * 0.001);
      expect(chestAt(b.chest, b.chest.a, -0.09)).toBeLessThan(peak * 0.01);
      // symmetric left and right
      expect(chestAt(b.chest, -0.3, 0.2)).toBeCloseTo(chestAt(b.chest, 0.3, 0.2));
    }
    expect(W.chest.depth).toBeGreaterThan(M.chest.depth * 3);
  });

  it('the bust does not wrap round toward the arm (no barrel chest in profile)', () => {
    const peak = chestAt(W.chest, W.chest.a, W.chest.y);
    expect(chestAt(W.chest, 1.0, W.chest.y)).toBeLessThan(peak * 0.1);
    // and it returns under the bust before the waist
    expect(chestAt(W.chest, W.chest.a, W.chest.y - 0.09)).toBeLessThan(peak * 0.25);
  });
});

describe('figure motion', () => {
  const m = FIGURE_MOTION.masculine;
  const w = FIGURE_MOTION.feminine;

  it('a woman stands and walks with her feet closer and her hips moving more', () => {
    expect(w.stand).toBeLessThan(m.stand);
    expect(w.track).toBeLessThan(m.track);
    expect(w.hipRoll).toBeGreaterThan(m.hipRoll);
    expect(w.hipSway).toBeGreaterThan(m.hipSway);
    expect(w.restRoll).toBeGreaterThan(m.restRoll);
  });

  it('a man swings his arms wider and turns his shoulders more', () => {
    expect(m.armSwing).toBeGreaterThan(w.armSwing);
    expect(m.armAbd).toBeGreaterThan(w.armAbd);
    expect(m.shoulderTwist).toBeGreaterThan(w.shoulderTwist);
  });

  it('feet never cross even on the narrow track', () => {
    for (const s of [m, w]) expect(2 * s.track).toBeGreaterThanOrEqual(GAIT.minGap);
  });

  it('steps land on the figure track', () => {
    const at = (track: number) =>
      stepTarget({
        pos: { x: 0, z: 0 },
        vel: { x: 0, z: 0 },
        yaw: 0,
        turn: 0,
        cadence: 1,
        phase: 1,
        side: 1,
        otherPlant: { x: -1, z: 0 },
        track,
      }).x;
    expect(at(w.track)).toBeCloseTo(w.track);
    expect(at(m.track)).toBeCloseTo(m.track);
  });
});
