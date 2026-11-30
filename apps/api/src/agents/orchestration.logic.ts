import type { RunOutcome } from '@induction/shared';
import { HttpException } from '@nestjs/common';

/** STS Core schema version written on every telemetry record. */
export const STS_VERSION = '1.0';
export const PLATFORM = 'induction-api';

export interface ControlState {
  enabled: boolean;
  maxRunsPerMinute: number;
}

export type ControlDecision = { allowed: true } | { allowed: false; errorCode: string };

/**
 * Controls checked before any agent runs. The orchestrator's kill switch stops every agent;
 * an agent's own switch stops only that agent; the rate breaker trips when an agent has
 * already run its limit in the last minute.
 */
export function decideControls(input: {
  orchestrator: ControlState;
  agent: ControlState;
  runsLastMinute: number;
}): ControlDecision {
  if (!input.orchestrator.enabled) return { allowed: false, errorCode: 'KILL_SWITCH_GLOBAL' };
  if (!input.agent.enabled) return { allowed: false, errorCode: 'KILL_SWITCH' };
  if (input.runsLastMinute >= input.agent.maxRunsPerMinute) {
    return { allowed: false, errorCode: 'RATE_BREAKER' };
  }
  return { allowed: true };
}

/** A stable, non-identifying code for an error, for the telemetry record. */
export function errorCodeOf(error: unknown): string {
  if (error instanceof HttpException) return `HTTP_${error.getStatus()}`;
  if (error instanceof Error && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message)) return error.message;
  return 'UNEXPECTED';
}

/**
 * Telemetry details may hold codes, counts, ids and flags, never free text that could carry
 * names, emails, passwords or links. Strings are kept only when they look like a code or id.
 */
export function safeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    // Password and token hashes are caught by their names; content hashes (manifestHash) are kept.
    if (/password|token|secret|email|name|link|url/i.test(key)) continue;
    if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      out[key] = value;
    } else if (typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(value)) {
      out[key] = value;
    } else if (
      Array.isArray(value) &&
      value.every((v) => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(v))
    ) {
      out[key] = value.slice(0, 50);
    }
  }
  return out;
}

/** Counts per outcome, with every outcome present. */
export function countOutcomes(
  rows: readonly { outcome: RunOutcome; count: number }[],
): Record<RunOutcome, number> {
  const out: Record<RunOutcome, number> = { SUCCESS: 0, FAILURE: 0, BLOCKED: 0, SKIPPED: 0 };
  for (const row of rows) out[row.outcome] += row.count;
  return out;
}
