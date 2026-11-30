import { AGENT_INFO, type AgentId, type RunOutcome } from '@induction/shared';
import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PLATFORM,
  STS_VERSION,
  decideControls,
  errorCodeOf,
  safeDetails,
  type ControlState,
} from './orchestration.logic';

export interface RunSpec {
  agentId: AgentId;
  /** What happened, e.g. "enrollment.created". */
  eventType: string;
  /** What the run is about, e.g. the enrollment event id. */
  correlationId: string;
  subjectUserId?: string;
  /** Policies the run is checked against, e.g. "POL-ELIGIBILITY". */
  policyIds: string[];
  dataClassification: 'INTERNAL' | 'CONFIDENTIAL';
}

export interface WorkResult<T> {
  outcome: Extract<RunOutcome, 'SUCCESS' | 'SKIPPED'>;
  value: T;
  /** Codes and counts for telemetry; anything else is dropped. */
  details?: Record<string, unknown>;
  hitlRequired?: boolean;
  /** Replaces the spec's correlation id once the work knows it (e.g. a new draft's id). */
  correlationId?: string;
}

export type RunResult<T> =
  | { runId: string; outcome: 'SUCCESS' | 'SKIPPED'; value: T }
  | { runId: string; outcome: 'BLOCKED' | 'FAILURE'; errorCode: string; error?: unknown };

/**
 * The rule-based orchestration agent. Every subprocess agent runs through `run`, which checks
 * the kill switches and rate breaker, times the work and writes one STS Core telemetry record.
 * It never throws: a failed or blocked run is reported to the caller and recorded.
 */
@Injectable()
export class Orchestrator {
  private readonly logger = new Logger(Orchestrator.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Switch and limit for each agent, with the defaults for agents never configured. */
  async controlsOf<K extends AgentId>(agentIds: readonly K[]): Promise<Record<K, ControlState>> {
    const rows = await this.prisma.agentControl.findMany({
      where: { agentId: { in: [...agentIds] } },
    });
    const out = {} as Record<K, ControlState>;
    for (const id of agentIds) {
      const row = rows.find((r) => r.agentId === id);
      out[id] = {
        enabled: row?.enabled ?? true,
        maxRunsPerMinute: row?.maxRunsPerMinute ?? AGENT_INFO[id].defaultMaxRunsPerMinute,
      };
    }
    return out;
  }

  async run<T>(spec: RunSpec, work: () => Promise<WorkResult<T>>): Promise<RunResult<T>> {
    const started = Date.now();
    let decision: ReturnType<typeof decideControls>;
    try {
      const [controls, runsLastMinute] = await Promise.all([
        this.controlsOf(['orchestrator', spec.agentId] as const),
        // Refusals are not runs: counting them would keep the breaker tripped under steady load.
        this.prisma.agentRun.count({
          where: {
            agentId: spec.agentId,
            outcome: { not: 'BLOCKED' },
            createdAt: { gte: new Date(started - 60_000) },
          },
        }),
      ]);
      decision = decideControls({
        orchestrator: controls.orchestrator,
        agent: controls[spec.agentId],
        runsLastMinute,
      });
    } catch (error) {
      // Without the controls we cannot tell whether the agent may run, so it does not.
      this.logger.warn(`${spec.agentId} controls unavailable: ${errorCodeOf(error)}`);
      return { runId: '', outcome: 'FAILURE', errorCode: 'CONTROLS_UNAVAILABLE', error };
    }
    if (!decision.allowed) {
      const runId = await this.record(spec, started, {
        outcome: 'BLOCKED',
        errorCode: decision.errorCode,
      });
      return { runId, outcome: 'BLOCKED', errorCode: decision.errorCode };
    }
    try {
      const result = await work();
      const runId = await this.record(spec, started, {
        outcome: result.outcome,
        details: result.details,
        hitlRequired: result.hitlRequired,
        correlationId: result.correlationId,
      });
      return { runId, outcome: result.outcome, value: result.value };
    } catch (error) {
      // A refusal the caller explains to the user (e.g. a bad request) is still a failed run.
      const errorCode = errorCodeOf(error);
      this.logger.warn(`${spec.agentId} run failed: ${errorCode}`);
      const runId = await this.record(spec, started, { outcome: 'FAILURE', errorCode });
      return { runId, outcome: 'FAILURE', errorCode, error };
    }
  }

  /** Writes the STS telemetry row. Telemetry must never undo or hide committed work. */
  private async record(
    spec: RunSpec,
    started: number,
    run: {
      outcome: RunOutcome;
      errorCode?: string;
      details?: Record<string, unknown>;
      hitlRequired?: boolean;
      correlationId?: string;
    },
  ): Promise<string> {
    const info = AGENT_INFO[spec.agentId];
    try {
      const row = await this.prisma.agentRun.create({
        data: {
          stsVersion: STS_VERSION,
          process: info.process,
          agentId: spec.agentId,
          platform: PLATFORM,
          telemetryClass: 'OPERATIONAL',
          dataClassification: spec.dataClassification,
          eventType: spec.eventType,
          outcome: run.outcome,
          hitlRequired: run.hitlRequired ?? false,
          hitlTier: info.hitlTier || null,
          policyIds: spec.policyIds,
          errorCode: run.errorCode ?? null,
          durationMs: Date.now() - started,
          correlationId: run.correlationId ?? spec.correlationId,
          subjectUserId: spec.subjectUserId ?? null,
          details: safeDetails(run.details ?? {}) as Prisma.InputJsonObject,
        },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      this.logger.error(`${spec.agentId} telemetry not recorded: ${errorCodeOf(error)}`);
      return '';
    }
  }
}

/**
 * Turns a run that did not succeed into the error the caller should see: the work's own HTTP
 * error when it threw one, otherwise a 503 naming the switch or breaker that stopped it.
 */
export function unwrap<T>(result: RunResult<T>, agentName: string): T {
  if (!('errorCode' in result)) return result.value;
  if (result.outcome === 'FAILURE' && result.error instanceof HttpException) throw result.error;
  const why: Record<string, string> = {
    KILL_SWITCH_GLOBAL: 'the orchestrator is switched off',
    KILL_SWITCH: `the ${agentName} is switched off`,
    RATE_BREAKER: `the ${agentName} hit its rate limit; try again in a minute`,
  };
  throw new ServiceUnavailableException(
    `This could not be done because ${why[result.errorCode] ?? `the ${agentName} failed (${result.errorCode})`}.`,
  );
}
