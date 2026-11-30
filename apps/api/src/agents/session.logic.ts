import type { ScriptSegment, StepType } from '@induction/shared';
import type { Prisma } from '@prisma/client';
import { toSegments } from '../common/mappers';
import { BUSINESS_UNIT_TOPIC_PREFIX } from '../learner/progress.logic';

/**
 * SP4 session rules, as pure functions: route each topic to its presenter, enforce the
 * identity constraint on speakers, and build the evidence recorded for every finished step.
 */

/** A business-unit topic is presented by that unit's representative when one is set. */
export function presenterFor(
  step: { topic: string; avatarId: string | null },
  moduleAvatarId: string,
  representatives: ReadonlyMap<string, string | null>,
): string {
  if (step.topic.startsWith(BUSINESS_UNIT_TOPIC_PREFIX)) {
    const rep = representatives.get(step.topic.slice(BUSINESS_UNIT_TOPIC_PREFIX.length));
    if (rep) return rep;
  }
  return step.avatarId ?? moduleAvatarId;
}

/**
 * Identity constraint: a segment may only be voiced by a known presenter (a 2D character with a
 * voice profile). Unknown speakers fall back to the step's presenter; the step presenter itself
 * is written as null so the player keeps one presenter on stage.
 */
export function constrainSpeakers(
  segments: readonly ScriptSegment[],
  presenterId: string,
  known: ReadonlySet<string>,
): ScriptSegment[] {
  return segments.map((s) => ({
    ...s,
    speakerId:
      s.speakerId && s.speakerId !== presenterId && known.has(s.speakerId) ? s.speakerId : null,
  }));
}

/** Presenter routing for the session: unit representatives by slug, and every known presenter. */
export interface Routing {
  reps: ReadonlyMap<string, string | null>;
  known: ReadonlySet<string>;
}

/**
 * What the learner is shown for a step: its presenter and speaker-checked segments. The player
 * (getSteps) and the evidence (completeStep) both use this, so evidence matches what was shown.
 */
export function presentStep(
  step: { topic: string; avatarId: string | null; segments: Prisma.JsonValue },
  moduleAvatarId: string,
  routing: Routing,
): { presenterId: string; segments: ScriptSegment[] } {
  const presenterId = presenterFor(step, moduleAvatarId, routing.reps);
  return {
    presenterId,
    segments: constrainSpeakers(toSegments(step.segments), presenterId, routing.known),
  };
}

export type CheckpointResult = 'CORRECT_FIRST' | 'CORRECT_SECOND' | 'REVEALED' | 'SKIPPED';

export interface CheckpointEvidence {
  questionId: string | null;
  questionVersion: number | null;
  attempts: number;
  firstCorrect: boolean;
  result: CheckpointResult;
}

export function checkpointEvidence(
  question: { id: string; version: number } | null,
  attempts: readonly { attemptNo: number; isCorrect: boolean }[],
): CheckpointEvidence {
  const sorted = [...attempts].sort((a, b) => a.attemptNo - b.attemptNo);
  const first = sorted[0];
  const result: CheckpointResult =
    !question || !first
      ? 'SKIPPED'
      : first.isCorrect
        ? 'CORRECT_FIRST'
        : sorted[1]?.isCorrect
          ? 'CORRECT_SECOND'
          : 'REVEALED';
  return {
    questionId: question?.id ?? null,
    questionVersion: question?.version ?? null,
    attempts: sorted.length,
    firstCorrect: first?.isCorrect ?? false,
    result,
  };
}

export interface StepEvidence {
  stepType: StepType;
  transcript: string;
  expressions: { speakerId: string; emotion: string; gesture: string; action: string }[];
}

/** What the presenters said and did in a step, from the approved script (server-side). */
export function stepEvidence(
  step: { type: StepType; ackText: string | null },
  segments: readonly ScriptSegment[],
  presenterId: string,
): StepEvidence {
  const lines = segments.map((s) => s.text.trim());
  if (step.type === 'ACKNOWLEDGMENT' && step.ackText) lines.push(`[Acknowledged] ${step.ackText}`);
  return {
    stepType: step.type,
    transcript: lines.join('\n'),
    expressions: segments.map((s) => ({
      speakerId: s.speakerId ?? presenterId,
      emotion: s.emotion,
      gesture: s.gesture,
      action: s.action ?? 'NONE',
    })),
  };
}
