import type { ClipName } from '../character/controller';
import type { ScriptSegment, SegmentAction } from '@induction/shared';

/** A run of consecutive segments spoken by the same presenter. Null means the step presenter. */
export interface SpeakerRun {
  speakerId: string | null;
  segments: ScriptSegment[];
}

/** Splits a step's script into speaker turns, so a conversation can swap presenters on stage. */
export function splitBySpeaker(segments: readonly ScriptSegment[]): SpeakerRun[] {
  const runs: SpeakerRun[] = [];
  for (const segment of segments) {
    const speakerId = segment.speakerId ?? null;
    const last = runs.at(-1);
    if (last && last.speakerId === speakerId) last.segments.push(segment);
    else runs.push({ speakerId, segments: [segment] });
  }
  return runs;
}

/** Character clips played for each segment action tag. */
export const ACTION_TO_CLIPS: Record<Exclude<SegmentAction, 'NONE'>, ClipName[]> = {
  WALK_IN: ['walkIn'],
  GREET: ['greet'],
  JUMP: ['jump'],
  CHEER: ['jump', 'cheer'],
  LAUGH: ['laugh'],
  LISTEN: ['listen'],
  SCRATCH_HEAD: ['scratchHead'],
};
