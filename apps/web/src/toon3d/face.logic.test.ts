import { describe, expect, it } from 'vitest';
import { MOUTH_SHAPES } from '../character/visemes';
import {
  cheekLift,
  CLOSED_MOUTH,
  jawDrop,
  LIDS,
  lipHeights,
  MOUTH_PITCH,
  mouthRows,
  type MouthState,
} from './face.logic';

const shape = (v: keyof typeof MOUTH_SHAPES, smile = 0.4): MouthState => ({
  ...MOUTH_SHAPES[v],
  smile,
});

describe('3D mouth shape', () => {
  it('a closed mouth is a single line through the mouth centre', () => {
    const { rows } = mouthRows(CLOSED_MOUTH);
    for (const r of rows) expect(r.upper).toBeCloseTo(r.lower);
    expect(rows[rows.length >> 1]!.upper).toBeCloseTo(MOUTH_PITCH);
  });

  it('M, B and P close the lips', () => {
    const { rows } = mouthRows(shape('mbp'));
    for (const r of rows) expect(r.upper - r.lower).toBeLessThan(1e-9);
  });

  it('an open mouth opens most in the middle and closes at the corners', () => {
    const { rows } = mouthRows(shape('aa'));
    const mid = rows[rows.length >> 1]!;
    expect(mid.upper - mid.lower).toBeGreaterThan(0.1);
    expect(rows[0]!.upper - rows[0]!.lower).toBeCloseTo(0);
  });

  it('teeth and tongue stay inside the opening', () => {
    for (const v of Object.keys(MOUTH_SHAPES) as (keyof typeof MOUTH_SHAPES)[])
      for (const r of mouthRows(shape(v)).rows) {
        expect(r.teethBottom).toBeLessThanOrEqual(r.upper + 1e-9);
        expect(r.teethBottom).toBeGreaterThanOrEqual(r.lower - 1e-9);
        expect(r.tongueTop).toBeGreaterThanOrEqual(r.lower - 1e-9);
        expect(r.tongueTop).toBeLessThanOrEqual(r.upper + 1e-9);
      }
  });

  it('O and U make a narrower, rounder mouth than E', () => {
    const oo = mouthRows(shape('oo'));
    const ee = mouthRows(shape('ee'));
    expect(oo.half).toBeLessThan(ee.half * 0.7);
    const gap = (m: typeof oo) => m.rows[m.rows.length >> 1]!;
    const o = gap(oo);
    const e = gap(ee);
    expect((o.upper - o.lower) / oo.half).toBeGreaterThan((e.upper - e.lower) / ee.half);
  });

  it('F and V show the upper teeth over the tucked lower lip', () => {
    const fv = mouthRows(shape('fv')).rows;
    const mid = fv[fv.length >> 1]!;
    expect(mid.teethBottom).toBeCloseTo(mid.lower);
  });

  it('a smile lifts the corners and a frown drops them', () => {
    const up = mouthRows({ ...CLOSED_MOUTH, smile: 1 }).rows[0]!;
    const down = mouthRows({ ...CLOSED_MOUTH, smile: -1 }).rows[0]!;
    expect(up.upper).toBeGreaterThan(MOUTH_PITCH);
    expect(down.upper).toBeLessThan(MOUTH_PITCH);
  });

  it('the jaw drops with the opening and cheeks lift only on a real smile', () => {
    expect(jawDrop(0)).toBe(0);
    expect(jawDrop(1)).toBeGreaterThan(jawDrop(0.4));
    expect(jawDrop(2)).toBe(jawDrop(1));
    expect(cheekLift(0.5)).toBe(0);
    expect(cheekLift(1)).toBeGreaterThan(0);
  });

  it('lips: a bow in the upper lip, a fuller lower lip, nothing at the corners', () => {
    const rest = { open: 0, wide: 0, round: 0 };
    const mid = lipHeights(0, rest);
    // the upper lip dips in the middle between two peaks
    expect(lipHeights(0.3, rest).upper).toBeGreaterThan(mid.upper);
    expect(lipHeights(-0.3, rest).upper).toBeCloseTo(lipHeights(0.3, rest).upper);
    expect(mid.lower).toBeGreaterThan(mid.upper);
    expect(lipHeights(1, rest).upper).toBe(0);
    expect(lipHeights(-1, rest).lower).toBe(0);
  });

  it('lips thin as the mouth opens or spreads, fill out when rounded or fuller', () => {
    const rest = lipHeights(0, { open: 0, wide: 0, round: 0 });
    expect(lipHeights(0, { open: 1, wide: 0, round: 0 }).lower).toBeLessThan(rest.lower);
    expect(lipHeights(0, { open: 0, wide: 1, round: 0 }).upper).toBeLessThan(rest.upper);
    expect(lipHeights(0, { open: 0, wide: 0, round: 1 }).lower).toBeGreaterThan(rest.lower);
    expect(lipHeights(0, { open: 0, wide: 0, round: 0 }, 1.3).upper).toBeCloseTo(rest.upper * 1.3);
  });

  it('resting lids leave the eye open; a blink turns the upper lid right down', () => {
    expect(LIDS.open).toBeLessThan(0);
    expect(LIDS.shut).toBeGreaterThan(1.2);
    expect(LIDS.low).toBeLessThan(0.1);
  });
});
