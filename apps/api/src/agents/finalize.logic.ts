import type { EvidenceIntegrity, HandoverStatus } from '@induction/shared';
import { createHash } from 'node:crypto';

/**
 * SP5 finalize rules, as pure functions: completion from the terminal checkpoint, evidence
 * integrity, handover status, the evidence digest and the certificate serial.
 */

export interface EvidenceRow {
  id: string;
  moduleId: string;
  stepId: string;
  stepType: string;
  manifestHash: string;
  /** Attempts recorded for a checkpoint, if any. */
  checkpointAttempts: number | null;
}

export interface RegisteredVersion {
  moduleId: string;
  manifestHash: string;
  stepIds: string[];
}

export interface IntegrityInput {
  enrollmentCompleted: boolean;
  /** Modules the learner had to finish (published when they finished). */
  requiredModuleIds: string[];
  completedModuleIds: ReadonlySet<string>;
  evidence: readonly EvidenceRow[];
  /** Every registered (approved, published) version, keyed by manifest hash. */
  registry: ReadonlyMap<string, RegisteredVersion>;
  /** ACKNOWLEDGMENT steps the learner actually acknowledged. */
  acknowledgedStepIds: ReadonlySet<string>;
  /**
   * Modules finished, or partly played, before evidence capture began: missing evidence (whole
   * module or early steps) is expected. Evidence that is present is still checked.
   */
  legacyModuleIds?: ReadonlySet<string>;
}

export function evaluateIntegrity(input: IntegrityInput): {
  integrity: EvidenceIntegrity;
  reasons: string[];
  /** The registered version the learner completed, per module. */
  versions: Map<string, string>;
} {
  const invalid: string[] = [];
  const incomplete: string[] = [];
  const versions = new Map<string, string>();

  if (
    !input.enrollmentCompleted ||
    input.requiredModuleIds.some((id) => !input.completedModuleIds.has(id))
  ) {
    incomplete.push('NOT_COMPLETED');
  }

  for (const row of input.evidence) {
    const version = input.registry.get(row.manifestHash);
    if (!version || version.moduleId !== row.moduleId) invalid.push('UNREGISTERED_MANIFEST');
    if (row.checkpointAttempts !== null && row.checkpointAttempts > 2) {
      invalid.push('CHECKPOINT_TAMPERED');
    }
    if (row.stepType === 'ACKNOWLEDGMENT' && !input.acknowledgedStepIds.has(row.stepId)) {
      invalid.push('ACK_MISSING');
    }
  }

  for (const moduleId of input.requiredModuleIds) {
    const rows = input.evidence.filter((e) => e.moduleId === moduleId);
    if (rows.length === 0) {
      if (!input.legacyModuleIds?.has(moduleId)) incomplete.push('NO_EVIDENCE');
      continue;
    }
    // The version the learner played most of; every one of its steps needs evidence. A step seen
    // under an earlier registered version of the same module counts (republished mid-module).
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.manifestHash, (counts.get(r.manifestHash) ?? 0) + 1);
    const [hash] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [''];
    versions.set(moduleId, hash);
    const version = input.registry.get(hash);
    const seen = new Set(rows.map((r) => r.stepId));
    const partlyLegacy = input.legacyModuleIds?.has(moduleId) ?? false;
    if (version && !partlyLegacy && version.stepIds.some((id) => !seen.has(id))) {
      incomplete.push('MISSING_STEP_EVIDENCE');
    }
  }

  const reasons = [...new Set([...invalid, ...incomplete])];
  const integrity: EvidenceIntegrity =
    invalid.length > 0 ? 'INVALID' : incomplete.length > 0 ? 'INCOMPLETE' : 'VALID';
  return { integrity, reasons, versions };
}

/** Escalate only invalid evidence; incomplete evidence simply gets no certificate. */
export const handoverStatus = (integrity: EvidenceIntegrity): HandoverStatus =>
  integrity === 'VALID' ? 'READY' : integrity === 'INVALID' ? 'EXCEPTION' : 'INCOMPLETE';

export function evidenceDigest(
  evidence: readonly Pick<EvidenceRow, 'id' | 'manifestHash'>[],
): string {
  const lines = evidence.map((e) => `${e.id}:${e.manifestHash}`).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

/** Deterministic, so re-running SP5 never issues a second certificate. */
export function certificateSerial(issuedOn: Date, digest: string): string {
  const day = issuedOn.toISOString().slice(0, 10).replace(/-/g, '');
  return `LS-IND-${day}-${digest.slice(0, 10).toUpperCase()}`;
}

export function average(values: readonly number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

/** Seconds between consecutive steps of one learner in one module (gaps over an hour are breaks). */
export function stepGaps(timestamps: readonly Date[]): number[] {
  const sorted = [...timestamps].map((t) => t.getTime()).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const gap = ((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)) / 1000;
    if (gap <= 3600) gaps.push(gap);
  }
  return gaps;
}
