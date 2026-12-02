/**
 * Word timing for lip-sync, so the mouth matches the voice (tested).
 *
 * Browser voices differ: some report each word as it is spoken (`boundary` events), many
 * report nothing. Either way the mouth needs to know how long each word lasts. This module
 * gives every word a weight (letters plus any pause after punctuation) and learns, per voice,
 * how many milliseconds one unit of weight really takes: from the gaps between reported words,
 * or from how long a whole sentence took. Predictions then follow that voice's real pace.
 */
import { estimateWordMs } from '../character/visemes';

export interface PlannedWord {
  start: number;
  end: number;
  text: string;
  /** Relative length: what the word takes at 1 ms per unit, pause included. */
  weight: number;
}

/** Pause after a word, by its punctuation (same units as `estimateWordMs` at rate 1). */
export function pauseAfter(word: string): number {
  return /[.!?…]["')\]]*$/.test(word) ? 260 : /[,;:]["')\]]*$/.test(word) ? 140 : 0;
}

export function wordWeight(word: string): number {
  return estimateWordMs(word, 1) + pauseAfter(word);
}

/** The words of `text` in order, with character ranges relative to `text`. */
export function planWords(text: string): PlannedWord[] {
  const out: PlannedWord[] = [];
  const pattern = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null)
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0], weight: wordWeight(m[0]) });
  return out;
}

/** Learned pace per voice: milliseconds per unit of weight at rate 1. */
export class PaceModel {
  private readonly scale = new Map<string, number>();

  /** 1 means the voice speaks exactly as estimated. */
  get(voice: string): number {
    return this.scale.get(voice) ?? 1;
  }

  /** How long `word` should take with this voice at `rate`, in ms, without its trailing pause. */
  wordMs(voice: string, word: string, rate: number): number {
    return (estimateWordMs(word, 1) * this.get(voice)) / Math.max(0.3, rate);
  }

  /** How long until the next word starts (word plus pause), in ms. */
  slotMs(voice: string, word: string, rate: number): number {
    return (wordWeight(word) * this.get(voice)) / Math.max(0.3, rate);
  }

  /**
   * Learns from a measurement: `weight` units took `ms` at `rate`. `trust` (0 to 1) is how much
   * one measurement moves the estimate; a whole sentence is worth more than one word gap.
   */
  observe(voice: string, weight: number, ms: number, rate: number, trust: number): void {
    if (weight <= 0 || ms <= 0) return;
    const measured = (ms * Math.max(0.3, rate)) / weight;
    // ignore absurd readings (a stall, a dropped event) rather than learn from them
    if (measured < 0.35 || measured > 3) return;
    const prev = this.get(voice);
    this.scale.set(voice, prev + (measured - prev) * Math.min(1, Math.max(0, trust)));
  }
}
