import { describe, expect, it } from 'vitest';
import { estimateWordMs } from '../character/visemes';
import { PaceModel, pauseAfter, planWords, wordWeight } from './lipTiming';

describe('lip-sync word timing', () => {
  it('plans every word with its place in the text', () => {
    const text = 'Hello there, welcome aboard.';
    const words = planWords(text);
    expect(words.map((w) => w.text)).toEqual(['Hello', 'there,', 'welcome', 'aboard.']);
    for (const w of words) expect(text.slice(w.start, w.end)).toBe(w.text);
  });

  it('adds a pause after punctuation', () => {
    expect(pauseAfter('aboard.')).toBeGreaterThan(pauseAfter('there,'));
    expect(pauseAfter('there,')).toBeGreaterThan(0);
    expect(pauseAfter('hello')).toBe(0);
    expect(wordWeight('done.')).toBe(estimateWordMs('done.', 1) + pauseAfter('done.'));
  });

  it('starts from the estimate and speeds up with the rate', () => {
    const m = new PaceModel();
    expect(m.wordMs('v', 'welcome', 1)).toBeCloseTo(estimateWordMs('welcome', 1));
    expect(m.wordMs('v', 'welcome', 2)).toBeCloseTo(m.wordMs('v', 'welcome', 1) / 2);
  });

  it('learns a slower voice from how long a sentence really took', () => {
    const m = new PaceModel();
    const weight = planWords('one two three four').reduce((a, w) => a + w.weight, 0);
    for (let i = 0; i < 8; i += 1) m.observe('slow', weight, weight * 1.4, 1, 0.5);
    expect(m.get('slow')).toBeCloseTo(1.4, 1);
    expect(m.get('other')).toBe(1);
    expect(m.wordMs('slow', 'four', 1)).toBeGreaterThan(m.wordMs('other', 'four', 1));
  });

  it('measures at the spoken rate, so a fast voice is not mistaken for a quick talker', () => {
    const m = new PaceModel();
    m.observe('v', 1000, 500, 2, 1);
    expect(m.get('v')).toBeCloseTo(1);
  });

  it('ignores absurd measurements (a stall or a dropped event)', () => {
    const m = new PaceModel();
    m.observe('v', 1000, 10_000, 1, 1);
    m.observe('v', 1000, 50, 1, 1);
    expect(m.get('v')).toBe(1);
  });
});
