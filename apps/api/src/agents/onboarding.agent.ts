import type { Eligibility } from '@induction/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  enrollmentEventIdFor,
  evaluateEligibility,
  inputHash,
  normalizeContext,
  routeTopics,
  selectModules,
  upsertDecision,
} from './onboarding.logic';
import { Orchestrator, type RunResult } from './orchestrator.service';

export interface OnboardingOutcome {
  eligibility: Eligibility;
  reasons: string[];
  decision: 'CREATE' | 'UPDATE' | 'UNCHANGED';
}

/**
 * SP1 agent: initiates onboarding and creates the learner context. Triggered by HR's
 * enrollment event (inviting a candidate) and re-run when the learner record changes.
 */
@Injectable()
export class OnboardingAgent {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: Orchestrator,
  ) {}

  async initiate(userId: string, eventType: string): Promise<RunResult<OnboardingOutcome>> {
    let existing;
    try {
      existing = await this.prisma.learnerContext.findUnique({
        where: { userId },
        select: {
          enrollmentEventId: true,
          inputHash: true,
          lockedAt: true,
          eligibility: true,
          reasons: true,
        },
      });
    } catch (error) {
      // Callers run this after their own change is committed: report, never throw.
      return { runId: '', outcome: 'FAILURE', errorCode: 'CONTEXT_UNAVAILABLE', error };
    }
    const enrollmentEventId = existing?.enrollmentEventId ?? enrollmentEventIdFor(userId);

    return this.orchestrator.run<OnboardingOutcome>(
      {
        agentId: 'sp1-onboarding',
        eventType,
        correlationId: enrollmentEventId,
        subjectUserId: userId,
        policyIds: ['POL-ELIGIBILITY', 'POL-IDEMPOTENCY'],
        dataClassification: 'CONFIDENTIAL',
      },
      async () => {
        // SP5 locked the context when the induction was finalized: it no longer changes.
        if (existing?.lockedAt) {
          return {
            outcome: 'SKIPPED',
            value: {
              eligibility: existing.eligibility,
              reasons: existing.reasons,
              decision: 'UNCHANGED',
            },
            details: { decision: 'LOCKED' },
          };
        }
        // Validate: the learner record must exist.
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          include: { businessUnit: { select: { id: true, slug: true, name: true } } },
        });
        if (!user) throw new Error('LEARNER_NOT_FOUND');

        // Normalize and enrich, then gather what selection and routing need.
        const context = normalizeContext(user);
        const [modules, units] = await Promise.all([
          this.prisma.module.findMany({
            where: { status: 'PUBLISHED' },
            select: {
              id: true,
              order: true,
              avatarId: true,
              steps: { select: { id: true, order: true, topic: true, avatarId: true } },
            },
          }),
          this.prisma.businessUnit.findMany({
            select: { slug: true, representativeAvatarId: true },
          }),
        ]);

        const { eligibility, reasons } = evaluateEligibility({
          context,
          role: user.role,
          isActive: user.isActive,
          publishedModules: modules.length,
        });
        const moduleIds = eligibility === 'ELIGIBLE' ? selectModules(modules) : [];
        const routes =
          eligibility === 'ELIGIBLE'
            ? routeTopics(modules, units, context.businessUnit?.slug ?? null)
            : [];
        const hash = inputHash({ context, eligibility, reasons, moduleIds, routes });
        const decision = upsertDecision(existing, { enrollmentEventId, inputHash: hash });
        const details = {
          decision,
          eligibility,
          reasons,
          modules: moduleIds.length,
          routes: routes.length,
        };
        if (decision === 'UNCHANGED') {
          return { outcome: 'SKIPPED', value: { eligibility, reasons, decision }, details };
        }

        const data = {
          enrollmentEventId,
          employeeId: context.employeeId ?? `pending-${userId}`,
          inputHash: hash,
          eligibility,
          reasons,
          context: context as unknown as Prisma.InputJsonObject,
          moduleIds,
          routes: routes as unknown as Prisma.InputJsonArray,
        };
        await this.prisma.learnerContext.upsert({
          where: { userId },
          create: { userId, ...data },
          update: data,
        });
        return { outcome: 'SUCCESS', value: { eligibility, reasons, decision }, details };
      },
    );
  }
}
