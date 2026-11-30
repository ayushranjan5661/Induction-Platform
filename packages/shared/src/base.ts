import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Enums (mirror apps/api/prisma/schema.prisma)                        */
/* ------------------------------------------------------------------ */

export const ROLES = ['LEARNER', 'ADMIN', 'HR_ADMIN', 'LEGAL_REVIEWER'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const STEP_TYPES = ['VIDEO', 'QUESTION', 'TRANSITION', 'ACKNOWLEDGMENT'] as const;
export const StepTypeSchema = z.enum(STEP_TYPES);
export type StepType = z.infer<typeof StepTypeSchema>;

export const CONTENT_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export const ContentStatusSchema = z.enum(CONTENT_STATUSES);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

export const ENROLLMENT_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const;
export const EnrollmentStatusSchema = z.enum(ENROLLMENT_STATUSES);
export type EnrollmentStatus = z.infer<typeof EnrollmentStatusSchema>;

export const MEDIA_KINDS = ['AVATAR_VIDEO', 'BACKGROUND', 'MUSIC', 'SFX', 'LOTTIE'] as const;
export const MediaKindSchema = z.enum(MEDIA_KINDS);
export type MediaKind = z.infer<typeof MediaKindSchema>;

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export const JobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatusSchema>;

/** SP1 eligibility decision for a learner (blueprint: eligible / ineligible / pending). */
export const ELIGIBILITIES = ['ELIGIBLE', 'INELIGIBLE', 'PENDING'] as const;
export const EligibilitySchema = z.enum(ELIGIBILITIES);
export type Eligibility = z.infer<typeof EligibilitySchema>;

/** Outcome of one agent run in the STS Core telemetry record. */
export const RUN_OUTCOMES = ['SUCCESS', 'FAILURE', 'BLOCKED', 'SKIPPED'] as const;
export const RunOutcomeSchema = z.enum(RUN_OUTCOMES);
export type RunOutcome = z.infer<typeof RunOutcomeSchema>;

/** SP3 risk classification of a module version. */
export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const RiskLevelSchema = z.enum(RISK_LEVELS);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

/** SP3 governance decision. */
export const GOVERNANCE_DECISIONS = ['APPROVED', 'APPROVED_WITH_REMEDIATION', 'REJECTED'] as const;
export const GovernanceDecisionSchema = z.enum(GOVERNANCE_DECISIONS);
export type GovernanceDecision = z.infer<typeof GovernanceDecisionSchema>;

/** SP2 drafts wait for a human (Tier 2: approve before commit). */
export const DRAFT_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export const DraftStatusSchema = z.enum(DRAFT_STATUSES);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

/** SP5 evidence integrity of a finished induction. */
export const EVIDENCE_INTEGRITIES = ['VALID', 'INVALID', 'INCOMPLETE'] as const;
export const EvidenceIntegritySchema = z.enum(EVIDENCE_INTEGRITIES);
export type EvidenceIntegrity = z.infer<typeof EvidenceIntegritySchema>;

/** SP5 handover outcome: ready (certificate issued), incomplete evidence, or an escalated exception. */
export const HANDOVER_STATUSES = ['READY', 'INCOMPLETE', 'EXCEPTION'] as const;
export const HandoverStatusSchema = z.enum(HANDOVER_STATUSES);
export type HandoverStatus = z.infer<typeof HandoverStatusSchema>;

export const ATTEMPT_RESULTS = ['CORRECT', 'HINT', 'REVEAL'] as const;
export const AttemptResultSchema = z.enum(ATTEMPT_RESULTS);
export type AttemptResult = z.infer<typeof AttemptResultSchema>;

/* ------------------------------------------------------------------ */
/* Avatar expression: emotions and motions                             */
/* ------------------------------------------------------------------ */

/**
 * How the avatar feels while speaking a segment. Drives the voice style in
 * the Azure pipeline (M6) and the facial/idle animation in placeholder mode.
 */
export const EMOTIONS = [
  'NEUTRAL',
  'FRIENDLY',
  'CHEERFUL',
  'EXCITED',
  'PROUD',
  'HOPEFUL',
  'EMPATHETIC',
  'SERIOUS',
  'ENCOURAGING',
] as const;
export const EmotionSchema = z.enum(EMOTIONS);
export type Emotion = z.infer<typeof EmotionSchema>;

/**
 * A body motion the avatar performs at the start of a segment. These are
 * abstract names; the avatar pipeline maps each one to whatever the chosen
 * avatar character supports and falls back to NONE when it has no match.
 */
export const GESTURES = [
  'NONE',
  'WAVE',
  'NOD',
  'THUMBS_UP',
  'APPLAUD',
  'OPEN_ARMS',
  'POINT_LEFT',
  'POINT_RIGHT',
  'SHOW_FRONT',
  'COUNT_ONE',
  'COUNT_TWO',
  'COUNT_THREE',
  'THINK',
  'HAND_ON_HEART',
  'CAUTION',
] as const;
export const GestureSchema = z.enum(GESTURES);
export type Gesture = z.infer<typeof GestureSchema>;

/**
 * A whole-body action tag on a segment (blueprint: emotion, expression, gesture and action).
 * Abstract names; the web app maps each to a character clip.
 */
export const SEGMENT_ACTIONS = [
  'NONE',
  'WALK_IN',
  'GREET',
  'JUMP',
  'CHEER',
  'LAUGH',
  'LISTEN',
  'SCRATCH_HEAD',
] as const;
export const SegmentActionSchema = z.enum(SEGMENT_ACTIONS);
export type SegmentAction = z.infer<typeof SegmentActionSchema>;

/**
 * One spoken chunk of a script with the emotion and motion that go with it.
 * `speakerId` makes a step a conversation: the presenter (a 2D character, or a realistic 3D model of a fictional person) who speaks
 * this segment. Null or missing means the step's own presenter.
 */
export const ScriptSegmentSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  emotion: EmotionSchema.default('NEUTRAL'),
  gesture: GestureSchema.default('NONE'),
  speakerId: z.string().min(1).max(64).nullish(),
  action: SegmentActionSchema.optional(),
});
export type ScriptSegment = z.infer<typeof ScriptSegmentSchema>;

export const ScriptSegmentsSchema = z.array(ScriptSegmentSchema).min(1).max(40);

/** Default expression for the three quiz feedback clips. */
export const FEEDBACK_EXPRESSION: Record<AttemptResult, { emotion: Emotion; gesture: Gesture }> = {
  CORRECT: { emotion: 'EXCITED', gesture: 'THUMBS_UP' },
  HINT: { emotion: 'ENCOURAGING', gesture: 'THINK' },
  REVEAL: { emotion: 'EMPATHETIC', gesture: 'SHOW_FRONT' },
};

/** Joins segments into the plain narration text (used for captions and hashing). */
export function segmentsToScript(segments: readonly Pick<ScriptSegment, 'text'>[]): string {
  return segments.map((s) => s.text.trim()).join(' ');
}

/* ------------------------------------------------------------------ */
/* Quiz rules                                                          */
/* ------------------------------------------------------------------ */

export const MAX_ATTEMPTS_PER_QUESTION = 2;
export const OPTIONS_PER_QUESTION = 4;
