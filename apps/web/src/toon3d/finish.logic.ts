/**
 * Which surface finish a presenter part gets (spec v1.21): worked out from which of the look's
 * colours the part is in, or a darker shade of one (lapels, soles, seams are drawn in shades).
 */
import type { ToonLook } from './looks';

export type Finish = 'cloth' | 'weave' | 'knit' | 'silk' | 'hair' | 'leather' | 'metal' | 'gloss';

/** Buckles, eyelets and zip pulls. */
export const BRASS = '#C9A43A';

const KNIT_TOPS = new Set(['pullover', 'sweater', 'turtleneck', 'vest', 'cardigan']);

const hexOf = (c: string | number) => (typeof c === 'number' ? c : parseInt(c.slice(1), 16));

/**
 * Whether `color` is `base` itself or a darker shade of it: every channel scaled by about the
 * same factor (0.4 to 1). Near-black channels are ignored, as their ratio means nothing.
 */
export function isShadeOf(color: string | number, base: string | undefined): boolean {
  if (!base) return false;
  const b = hexOf(base);
  const t = hexOf(color);
  if (b === t) return true;
  const ks: number[] = [];
  for (const sh of [16, 8, 0]) {
    const bc = (b >> sh) & 255;
    if (bc >= 24) ks.push(((t >> sh) & 255) / bc);
  }
  // one usable channel says too little (dark hair would match every dark colour)
  if (ks.length < 2) return false;
  const lo = Math.min(...ks);
  const hi = Math.max(...ks);
  return hi - lo < 0.04 && lo >= 0.4 && hi < 1;
}

/** The finish for a part in `color`; parts in none of the look's colours are plain cloth. */
export function finishFor(look: ToonLook, color: string | number): Finish {
  const is = (c: string | undefined) => isShadeOf(color, c);
  const knit = KNIT_TOPS.has(look.top) && !(look.hood && look.top === 'pullover');
  // metal only for its exact colour: grey trousers are not a shade of silver earrings
  const exact = (c: string | undefined) => !!c && hexOf(c) === hexOf(color);
  if (exact(BRASS) || exact(look.earrings)) return 'metal';
  if (is(look.hair)) return 'hair';
  if (is(look.tie)) return 'silk';
  // clothes before shoes: white trainers often share the shirt's white, which stays cloth
  if (is(look.outfit) || (knit && is(look.trim)))
    return knit ? 'knit' : look.top === 'jacket' && !look.hood ? 'weave' : 'cloth';
  if (is(look.inner) || is(look.trim) || is(look.sleeves) || is(look.socks)) return 'cloth';
  if (is(look.pants)) return 'weave';
  if (is(look.shoes)) return 'leather';
  return 'cloth';
}
