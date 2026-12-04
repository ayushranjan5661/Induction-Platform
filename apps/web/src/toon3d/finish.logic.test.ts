import { describe, expect, it } from 'vitest';
import { BRASS, finishFor, isShadeOf } from './finish.logic';
import { CHARACTER_LOOKS } from './looks';

/** A darker shade worked out the way `build.ts` does it (multiplied in linear light). */
const linShade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toS = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  let out = 0;
  for (const sh of [16, 8, 0])
    out |= Math.round(toS(toLin(((n >> sh) & 255) / 255) * k) * 255) << sh;
  return out;
};

describe('presenter surface finishes', () => {
  it('recognises a colour and its darker shades, not other colours', () => {
    expect(isShadeOf('#24305E', '#24305E')).toBe(true);
    expect(isShadeOf(linShade('#24305E', 0.8), '#24305E')).toBe(true);
    expect(isShadeOf(linShade('#C9B48A', 0.6), '#C9B48A')).toBe(true);
    expect(isShadeOf('#8A5A33', '#C9B48A')).toBe(false);
    expect(isShadeOf(0xffffff, '#24305E')).toBe(false);
  });

  it('dark hair does not claim every dark colour', () => {
    expect(isShadeOf('#14100E', '#1E1612')).toBe(false);
    expect(isShadeOf(0x101010, '#1C1311')).toBe(false);
  });

  it('gives each part of a look the right finish', () => {
    const arjun = CHARACTER_LOOKS['02-arjun'];
    expect(finishFor(arjun, arjun.hair)).toBe('hair');
    expect(finishFor(arjun, arjun.tie!)).toBe('silk');
    expect(finishFor(arjun, arjun.pants)).toBe('weave');
    expect(finishFor(arjun, arjun.shoes)).toBe('leather');
    expect(finishFor(arjun, linShade(arjun.shoes, 0.5))).toBe('leather');
    expect(finishFor(arjun, arjun.outfit)).toBe('cloth');
    expect(finishFor(arjun, BRASS)).toBe('metal');
    const omar = CHARACTER_LOOKS['14-omar'];
    expect(finishFor(omar, omar.outfit)).toBe('weave');
    expect(finishFor(omar, linShade(omar.outfit, 0.9))).toBe('weave');
    const priya = CHARACTER_LOOKS['11-priya'];
    expect(finishFor(priya, priya.outfit)).toBe('knit');
    expect(finishFor(priya, priya.trim)).toBe('knit');
  });

  it('white trainers that share the shirt white stay matte cloth', () => {
    const maya = CHARACTER_LOOKS['01-maya'];
    expect(maya.shoes).toBe(maya.inner);
    expect(finishFor(maya, maya.inner)).toBe('cloth');
  });

  it('grey trousers are not metal, even next to silver earrings', () => {
    const mia = CHARACTER_LOOKS['17-mia'];
    expect(finishFor(mia, mia.pants)).toBe('weave');
    expect(finishFor(mia, mia.earrings!)).toBe('metal');
  });

  it('a hoodie is soft cloth, not a knit or a suiting weave', () => {
    const hana = CHARACTER_LOOKS['05-hana'];
    expect(finishFor(hana, hana.outfit)).toBe('cloth');
    const noah = CHARACTER_LOOKS['12-noah'];
    expect(finishFor(noah, noah.outfit)).toBe('cloth');
  });
});
