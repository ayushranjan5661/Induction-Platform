import {
  AGENT_IDS,
  AGENT_INFO,
  AgentControlUpdateSchema,
  AgentIdSchema,
  AgentRunQuerySchema,
  DraftDecisionSchema,
  ExperienceDraftRequestSchema,
  type AgentControlDto,
  type AgentControlUpdateInput,
  type AgentId,
  type AgentRunQuery,
  type AgentRunsDto,
  type DraftDecisionInput,
  type ExperienceDraftDto,
  type ExperienceDraftRequest,
  type GovernanceDto,
  type HandoverDto,
  type InsightsDto,
  type ValidationReportDto,
  type LearnerContextDto,
  type RunOutcome,
  type TopicRouteDto,
} from '@induction/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { ExperienceAgent } from './experience.agent';
import { FinalizeAgent } from './finalize.agent';
import { GovernanceAgent } from './governance.agent';
import { OnboardingAgent } from './onboarding.agent';
import { fullName } from './content-snapshot';
import { countOutcomes } from './orchestration.logic';
import { unwrap } from './orchestrator.service';

/** Agent controls (kill switch, rate breaker), STS telemetry and SP1 learner contexts. */
@Roles('ADMIN')
@Controller('agents')
export class AgentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly onboarding: OnboardingAgent,
    private readonly experience: ExperienceAgent,
    private readonly governance: GovernanceAgent,
    private readonly finalizer: FinalizeAgent,
  ) {}

  @Get('controls')
  async controls(): Promise<AgentControlDto[]> {
    const since = new Date(Date.now() - 86_400_000);
    const [rows, counts] = await Promise.all([
      this.prisma.agentControl.findMany(),
      this.prisma.agentRun.groupBy({
        by: ['agentId', 'outcome'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
    ]);
    return AGENT_IDS.map((agentId) => {
      const row = rows.find((r) => r.agentId === agentId);
      return {
        agentId,
        ...AGENT_INFO[agentId],
        enabled: row?.enabled ?? true,
        maxRunsPerMinute: row?.maxRunsPerMinute ?? AGENT_INFO[agentId].defaultMaxRunsPerMinute,
        updatedAt: row?.updatedAt.toISOString() ?? null,
        last24h: countOutcomes(
          counts
            .filter((c) => c.agentId === agentId)
            .map((c) => ({ outcome: c.outcome as RunOutcome, count: c._count._all })),
        ),
      };
    });
  }

  @Put('controls/:agentId')
  async updateControl(
    @CurrentUser() actor: AuthUser,
    @Param('agentId') rawId: string,
    @Body(new ZodPipe(AgentControlUpdateSchema)) body: AgentControlUpdateInput,
  ): Promise<{ ok: true }> {
    const parsed = AgentIdSchema.safeParse(rawId);
    if (!parsed.success) throw new BadRequestException('Unknown agent');
    const agentId: AgentId = parsed.data;
    await this.prisma.$transaction([
      this.prisma.agentControl.upsert({
        where: { agentId },
        create: { agentId, ...body, updatedById: actor.id },
        update: { ...body, updatedById: actor.id },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'agent.control',
          entityType: 'agent',
          entityId: agentId,
          details: { enabled: body.enabled, maxRunsPerMinute: body.maxRunsPerMinute },
        },
      }),
    ]);
    return { ok: true };
  }

  @Get('runs')
  async runs(@Query(new ZodPipe(AgentRunQuerySchema)) query: AgentRunQuery): Promise<AgentRunsDto> {
    const where = {
      ...(query.agentId ? { agentId: query.agentId } : {}),
      ...(query.outcome ? { outcome: query.outcome } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.agentRun.count({ where }),
      this.prisma.agentRun.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      total,
      rows: rows.map((r) => ({
        stsVersion: r.stsVersion,
        runId: r.id,
        process: r.process,
        agentId: r.agentId,
        platform: r.platform,
        telemetryClass: r.telemetryClass,
        dataClassification: r.dataClassification,
        eventType: r.eventType,
        timestamp: r.createdAt.toISOString(),
        durationMs: r.durationMs,
        outcome: r.outcome,
        hitlRequired: r.hitlRequired,
        hitlTier: r.hitlTier,
        policyIds: r.policyIds,
        errorCode: r.errorCode,
        correlationId: r.correlationId,
        details: (r.details ?? {}) as Record<string, unknown>,
      })),
    };
  }

  @Roles('ADMIN', 'HR_ADMIN')
  @Get('contexts')
  async contexts(): Promise<LearnerContextDto[]> {
    const rows = await this.prisma.learnerContext.findMany({
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            employeeId: true,
            businessUnit: { select: { name: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      // Most recent first, capped like the handover list: the tab is a monitor, not a report.
      take: 500,
    });
    return rows.map((r) => ({
      userId: r.userId,
      name: fullName(r.user),
      employeeId: r.user.employeeId ?? '',
      enrollmentEventId: r.enrollmentEventId,
      eligibility: r.eligibility,
      reasons: r.reasons,
      businessUnit: r.user.businessUnit?.name ?? null,
      moduleIds: r.moduleIds,
      routes: r.routes as unknown as TopicRouteDto[],
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  /** Re-runs SP1 for one candidate (e.g. after HR fixed their record). */
  @Roles('ADMIN', 'HR_ADMIN')
  @Post('onboarding/:userId')
  @HttpCode(200)
  async rerun(@CurrentUser() actor: AuthUser, @Param('userId') userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.role !== 'LEARNER') throw new NotFoundException('Candidate not found');
    const result = await this.onboarding.initiate(userId, 'enrollment.reevaluate');
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'agent.onboarding-run',
        entityType: 'user',
        entityId: userId,
        details: { outcome: result.outcome },
      },
    });
    unwrap(result, 'SP1 Onboarding agent');
    return { ok: true as const, outcome: result.outcome };
  }

  /** Re-runs SP1 for every candidate, e.g. after content was published. */
  @Post('onboarding')
  @HttpCode(200)
  async rerunAll(@CurrentUser() actor: AuthUser) {
    const rows = await this.prisma.user.findMany({
      where: { role: 'LEARNER' },
      select: { id: true, learnerContext: { select: { userId: true } } },
      orderBy: { createdAt: 'asc' },
    });
    // Candidates without a learner context first, so a batch cut short by the rate breaker
    // still reaches them on the next run.
    const users = [
      ...rows.filter((u) => !u.learnerContext),
      ...rows.filter((u) => u.learnerContext),
    ];
    const tally = countOutcomes([]);
    for (const [i, u] of users.entries()) {
      const result = await this.onboarding.initiate(u.id, 'enrollment.reevaluate');
      tally[result.outcome] += 1;
      // A tripped switch or breaker stops the batch rather than recording a run per learner;
      // every candidate it did not reach counts as blocked.
      if (result.outcome === 'BLOCKED') {
        tally.BLOCKED += users.length - i - 1;
        break;
      }
    }
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'agent.onboarding-run-all',
        entityType: 'agent',
        entityId: 'sp1-onboarding',
        details: tally,
      },
    });
    return tally;
  }

  /* SP2: experience agent ------------------------------------------- */

  @Get('experience/drafts')
  drafts(): Promise<ExperienceDraftDto[]> {
    return this.experience.list();
  }

  /** Drafts a multi-presenter conversation with AI; it waits for human approval. */
  @Post('experience/drafts')
  createDraft(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(ExperienceDraftRequestSchema)) body: ExperienceDraftRequest,
  ): Promise<ExperienceDraftDto> {
    return this.experience.draft(actor, body);
  }

  @Post('experience/drafts/:id/approve')
  @HttpCode(200)
  approveDraft(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(DraftDecisionSchema)) body: DraftDecisionInput,
  ) {
    return this.experience.approve(actor, id, body.comment);
  }

  @Post('experience/drafts/:id/reject')
  @HttpCode(200)
  rejectDraft(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body(new ZodPipe(DraftDecisionSchema)) body: DraftDecisionInput,
  ) {
    return this.experience.reject(actor, id, body.comment);
  }

  /** The validation suite and remediation package for a module as it is now. */
  @Roles('ADMIN', 'LEGAL_REVIEWER')
  @Get('experience/validate/:moduleId')
  validate(@Param('moduleId') moduleId: string): Promise<ValidationReportDto> {
    return this.experience.validateOnRequest(moduleId);
  }

  /* SP3: governance agent ------------------------------------------- */

  @Roles('ADMIN', 'LEGAL_REVIEWER')
  @Get('governance')
  governanceOverview(): Promise<GovernanceDto> {
    return this.governance.overview();
  }

  /** Independent verifier for a high-risk version (anyone but its approver). */
  @Roles('ADMIN', 'LEGAL_REVIEWER')
  @Post('governance/reviews/:id/verify')
  @HttpCode(200)
  verify(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.governance.verify(actor, id);
  }

  /* SP5: finalize agent and continuous improvement ------------------ */

  @Roles('ADMIN', 'HR_ADMIN')
  @Get('handovers')
  handovers(): Promise<HandoverDto[]> {
    return this.finalizer.handovers();
  }

  @Roles('ADMIN', 'HR_ADMIN')
  @Post('finalize/:userId')
  @HttpCode(200)
  async finalize(@CurrentUser() actor: AuthUser, @Param('userId') userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { enrollment: true },
    });
    if (!user || user.role !== 'LEARNER') throw new NotFoundException('Candidate not found');
    if (user.enrollment?.status !== 'COMPLETED') {
      throw new BadRequestException('This candidate has not finished the induction yet');
    }
    const result = await this.finalizer.finalize(userId, 'handover.reevaluate');
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'agent.finalize-run',
        entityType: 'user',
        entityId: userId,
        details: { outcome: result.outcome },
      },
    });
    unwrap(result, 'SP5 Finalize agent');
    return { ok: true as const, outcome: result.outcome };
  }

  @Get('insights')
  insights(): Promise<InsightsDto> {
    return this.finalizer.insights();
  }
}
