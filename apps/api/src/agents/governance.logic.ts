import type {
  GovernanceDecision,
  RiskLevel,
  ScriptSegment,
  ValidationReportDto,
} from '@induction/shared';
import { inputHash } from './onboarding.logic';

/**
 * SP3 governance rules, as pure functions: risk classification, the decision, the independent
 * verifier for high-risk modules, the publish gate, and the manifest that the version registry
 * stores and hashes.
 */

export function classifyRisk(input: {
  needsLegal: boolean;
  report: ValidationReportDto;
  aiDrafted: boolean;
}): RiskLevel {
  const { findings } = input.report;
  if (input.needsLegal || findings.some((f) => f.check === 'CONFIDENTIALITY')) return 'HIGH';
  if (input.aiDrafted || findings.some((f) => f.check === 'EVIDENCE')) return 'MEDIUM';
  return 'LOW';
}

export function decide(report: ValidationReportDto): GovernanceDecision {
  if (report.errors > 0) return 'REJECTED';
  return report.warnings > 0 ? 'APPROVED_WITH_REMEDIATION' : 'APPROVED';
}

export interface ReviewState {
  risk: RiskLevel;
  decision: GovernanceDecision;
  approvedById: string | null;
  verifiedById: string | null;
}

export const awaitingVerification = (review: ReviewState): boolean =>
  review.risk === 'HIGH' && review.decision !== 'REJECTED' && !review.verifiedById;

/** The independent verifier is anyone but the person who approved this version. */
export function verifyDecision(
  review: ReviewState | null,
  actorId: string,
): { ok: true } | { ok: false; reason: string } {
  if (!review) return { ok: false, reason: 'This version has not been through governance yet.' };
  if (review.risk !== 'HIGH')
    return { ok: false, reason: 'Only high-risk versions need a verifier.' };
  if (review.decision === 'REJECTED') return { ok: false, reason: 'This version was rejected.' };
  if (review.verifiedById) return { ok: false, reason: 'This version is already verified.' };
  if (review.approvedById === actorId) {
    return { ok: false, reason: 'The verifier must be someone other than the approver.' };
  }
  return { ok: true };
}

/** Publishing needs an approved governance review and, for high risk, an independent check. */
export function publishGate(
  review: ReviewState | null,
): { ok: true } | { ok: false; reason: string } {
  if (!review) {
    return { ok: false, reason: 'This version has no governance review. Approve it again.' };
  }
  if (review.decision === 'REJECTED') {
    return { ok: false, reason: 'Governance rejected this version. Fix the issues and resubmit.' };
  }
  if (awaitingVerification(review)) {
    return {
      ok: false,
      reason:
        'This is a high-risk module: an independent verifier must check it on the Agents page before it is published.',
    };
  }
  return { ok: true };
}

export interface ManifestModule {
  id: string;
  slug: string;
  title: string;
  description: string;
  avatarId: string;
  requiresAcknowledgment: boolean;
  version: number;
}

export interface ManifestStep {
  id: string;
  order: number;
  type: string;
  title: string;
  topic: string;
  avatarId: string | null;
  emotion: string;
  segments: ScriptSegment[];
  ackText: string | null;
  questionPoolTopic: string | null;
}

export interface Manifest {
  module: ManifestModule;
  steps: ManifestStep[];
}

/** The module and its steps exactly as approved, in a canonical shape. */
export function buildManifest(module: ManifestModule, steps: readonly ManifestStep[]): Manifest {
  return {
    module: {
      id: module.id,
      slug: module.slug,
      title: module.title,
      description: module.description,
      avatarId: module.avatarId,
      requiresAcknowledgment: module.requiresAcknowledgment,
      version: module.version,
    },
    steps: [...steps]
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        id: s.id,
        order: s.order,
        type: s.type,
        title: s.title,
        topic: s.topic,
        avatarId: s.avatarId,
        emotion: s.emotion,
        segments: s.segments.map((seg) => ({
          text: seg.text,
          emotion: seg.emotion,
          gesture: seg.gesture,
          speakerId: seg.speakerId ?? null,
          action: seg.action ?? 'NONE',
        })),
        ackText: s.ackText,
        questionPoolTopic: s.questionPoolTopic,
      })),
  };
}

export const manifestHash = (manifest: Manifest): string => inputHash(manifest);
