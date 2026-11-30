import { describe, expect, it } from 'vitest';
import { splitBySpeaker } from './conversation';

const seg = (text: string, speakerId?: string | null) => ({
  text,
  emotion: 'FRIENDLY' as const,
  gesture: 'NONE' as const,
  speakerId,
});

describe('splitBySpeaker', () => {
  it('groups consecutive segments of the same speaker into turns', () => {
    const runs = splitBySpeaker([
      seg('a'),
      seg('b', null),
      seg('c', 'p2'),
      seg('d', 'p2'),
      seg('e'),
    ]);
    expect(runs.map((r) => [r.speakerId, r.segments.map((s) => s.text).join('')])).toEqual([
      [null, 'ab'],
      ['p2', 'cd'],
      [null, 'e'],
    ]);
  });
  it('returns no turns for an empty script', () => {
    expect(splitBySpeaker([])).toEqual([]);
  });
});
