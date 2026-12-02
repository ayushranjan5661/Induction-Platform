import {
  AGENT_IDS,
  type CertificateDto,
  type HandoverDto,
  type HandoverStatus,
  type InsightsDto,
} from '@induction/shared';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fullName, manifestOf } from './content-snapshot';
import {
  average,
  certificateSerial,
  evaluateIntegrity,
  evidenceDigest,
  handoverStatus,
  percentile,
  stepGaps,
  type RegisteredVersion,
} from './finalize.logic';
import type { Manifest } from './governance.logic';
import { OnboardingAgent } from './onboarding.agent';
import { Orchestrator, type RunResult } from './orchestrator.service';

interface Pointers {
  modules: { moduleId: string; title: string; version: number; manifestHash: string }[];
}

/**
 * SP5 agent: finalize, handover and continuous improvement. When a learner finishes, it checks
 * completion from the terminal checkpoint, locks eligibility, classifies the evidence, issues a
 * certificate with evidence pointers only when the evidence is valid, and escalates only invalid
 * evidence (HITL tier 1: notify). It also computes the improvement signals.
 */
@Injectable()
export class FinalizeAgent {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: Orchestrator,
    private readonly onboarding: OnboardingAgent,
  ) {}

  async finalize(
    userId: string,
    eventType: string,
  ): Promise<RunResult<{ status: HandoverStatus; reasons: string[] }>> {
    return this.orchestrator.run<{ status: HandoverStatus; reasons: string[] }>(
      {
        agentId: 'sp5-finalize',
        eventType,
        correlationId: userId,
        subjectUserId: userId,
        policyIds: ['POL-TERMINAL-CHECKPOINT', 'POL-EVIDENCE-INTEGRITY', 'POL-ELIGIBILITY-LOCK'],
        dataClassification: 'CONFIDENTIAL',
      },
      async () => {
        const enrollment = await this.prisma.enrollment.findUnique({ where: { userId } });
        if (!enrollment) throw new Error('ENROLLMENT_NOT_FOUND');
        const completedAt = enrollment.completedAt ?? new Date();

        // Evidence capture began with the version registry: modules finished before then have none.
        const [progress, evidence, acks, published, firstPublished, registryStart, existing] =
          await Promise.all([
            this.prisma.moduleProgress.findMany({ where: { userId, status: 'COMPLETED' } }),
            // Only what the checks need: transcripts and expressions are not read here.
            this.prisma.sessionEvidence.findMany({
              where: { userId },
              select: {
                id: true,
                moduleId: true,
                stepId: true,
                stepType: true,
                manifestHash: true,
                checkpoint: true,
              },
            }),
            this.prisma.acknowledgment.findMany({ where: { userId } }),
            this.prisma.module.findMany({
              where: { status: 'PUBLISHED', steps: { some: {} } },
              select: { id: true },
            }),
            // ModuleVersion has no relation to Module (append-only registry): filtered below.
            this.prisma.moduleVersion.groupBy({ by: ['moduleId'], _min: { publishedAt: true } }),
            this.prisma.moduleVersion.findFirst({
              orderBy: { publishedAt: 'asc' },
              select: { publishedAt: true },
            }),
            this.prisma.completion.findUnique({ where: { userId } }),
          ]);
        const completed = new Set(progress.map((p) => p.moduleId));
        const startMs = registryStart?.publishedAt.getTime();
        // A learner who started before then may have finished a module across the boundary: its
        // early steps have no evidence, so only the steps captured afterwards can be checked.
        const startedBefore =
          startMs !== undefined &&
          !!enrollment.startedAt &&
          enrollment.startedAt.getTime() < startMs;
        const withEvidence = new Set(evidence.map((e) => e.moduleId));
        const legacyModuleIds = new Set(
          progress
            .filter(
              (p) =>
                startMs !== undefined &&
                ((p.completedAt && p.completedAt.getTime() < startMs) ||
                  (startedBefore && withEvidence.has(p.moduleId))),
            )
            .map((p) => p.moduleId),
        );
        // Required: what they finished, plus anything published before they finished.
        const required = new Set(completed);
        const publishedIds = new Set(published.map((m) => m.id));
        for (const m of firstPublished) {
          if (!publishedIds.has(m.moduleId)) continue;
          if ((m._min.publishedAt?.getTime() ?? Infinity) <= completedAt.getTime()) {
            required.add(m.moduleId);
          }
        }

        // The registered versions behind the evidence.
        const versions = await this.prisma.moduleVersion.findMany({
          where: { manifestHash: { in: [...new Set(evidence.map((e) => e.manifestHash))] } },
          select: { moduleId: true, version: true, manifestHash: true, manifest: true },
        });
        const registry = new Map<string, RegisteredVersion>();
        const manifests = new Map<string, Manifest>();
        for (const v of versions) {
          const manifest = v.manifest as unknown as Manifest;
          manifests.set(v.manifestHash, manifest);
          registry.set(v.manifestHash, {
            moduleId: v.moduleId,
            manifestHash: v.manifestHash,
            stepIds: manifest.steps.map((s) => s.id),
          });
        }
        // An acknowledgment step counts only if acknowledged for that version.
        const acknowledgedStepIds = new Set<string>();
        for (const row of evidence.filter((e) => e.stepType === 'ACKNOWLEDGMENT')) {
          const manifest = manifests.get(row.manifestHash);
          const step = manifest?.steps.find((s) => s.id === row.stepId);
          if (
            manifest &&
            step &&
            acks.some(
              (a) =>
                a.moduleId === row.moduleId &&
                a.topic === step.topic &&
                a.contentVersion === manifest.module.version,
            )
          ) {
            acknowledgedStepIds.add(row.stepId);
          }
        }

        const {
          integrity,
          reasons,
          versions: learned,
        } = evaluateIntegrity({
          enrollmentCompleted: enrollment.status === 'COMPLETED',
          requiredModuleIds: [...required],
          completedModuleIds: completed,
          evidence: evidence.map((e) => ({
            id: e.id,
            moduleId: e.moduleId,
            stepId: e.stepId,
            stepType: e.stepType,
            manifestHash: e.manifestHash,
            checkpointAttempts:
              e.checkpoint && typeof e.checkpoint === 'object' && 'attempts' in e.checkpoint
                ? Number((e.checkpoint as { attempts: unknown }).attempts)
                : null,
          })),
          registry,
          acknowledgedStepIds,
          legacyModuleIds,
        });
        const status = handoverStatus(integrity);
        const digest = evidence.length ? evidenceDigest(evidence) : null;
        const pointers: Pointers = {
          modules: [...learned.entries()].map(([moduleId, hash]) => {
            const manifest = manifests.get(hash);
            return {
              moduleId,
              title: manifest?.module.title ?? '',
              version: manifest?.module.version ?? 0,
              manifestHash: hash,
            };
          }),
        };

        // Eligibility lock (idempotent): the learner context stops changing once finalized.
        if (enrollment.status === 'COMPLETED') {
          if (!(await this.prisma.learnerContext.findUnique({ where: { userId } }))) {
            await this.onboarding.initiate(userId, 'enrollment.finalize');
          }
          await this.prisma.learnerContext.updateMany({
            where: { userId, lockedAt: null },
            data: { lockedAt: new Date() },
          });
        }

        // A certificate, once issued, is kept; it is only ever issued for valid evidence.
        const serial =
          existing?.certificateSerial ??
          (status === 'READY' && digest ? certificateSerial(completedAt, digest) : null);
        const data = {
          integrity,
          status,
          reasons,
          certificateSerial: status === 'READY' ? serial : (existing?.certificateSerial ?? null),
          evidenceDigest: digest,
          pointers: pointers as unknown as Prisma.InputJsonObject,
          evidenceCount: evidence.length,
          // Issued only with a serial: READY with no evidence (legacy modules only) has none.
          issuedAt:
            status === 'READY' && serial
              ? (existing?.issuedAt ?? new Date())
              : (existing?.issuedAt ?? null),
        };
        await this.prisma.completion.upsert({
          where: { userId },
          create: { userId, ...data },
          update: data,
        });
        return {
          outcome: 'SUCCESS',
          value: { status, reasons },
          // Tier 1: an exception notifies people (Agents page) but needs no approval.
          hitlRequired: status === 'EXCEPTION',
          details: {
            integrity,
            status,
            reasons,
            evidence: evidence.length,
            event: status === 'READY' ? 'handover.ready' : `handover.${status.toLowerCase()}`,
          },
        };
      },
    );
  }

  async certificate(userId: string): Promise<CertificateDto | null> {
    const row = await this.prisma.completion.findUnique({
      where: { userId },
      include: { user: { select: { firstName: true, lastName: true } } },
    });
    if (!row || row.status !== 'READY' || !row.certificateSerial || !row.issuedAt) return null;
    const pointers = row.pointers as unknown as Pointers;
    return {
      serial: row.certificateSerial,
      name: fullName(row.user),
      issuedAt: row.issuedAt.toISOString(),
      modules: (pointers.modules ?? []).map((m) => ({
        title: m.title,
        version: m.version,
        manifestHash: m.manifestHash,
      })),
      evidenceDigest: row.evidenceDigest ?? '',
    };
  }

  async handovers(): Promise<HandoverDto[]> {
    const rows = await this.prisma.completion.findMany({
      // Candidates only: staff who take the induction for themselves are not handed over.
      where: { user: { role: 'LEARNER' } },
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            employeeId: true,
            learnerContext: { select: { lockedAt: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
    return rows.map((r) => ({
      userId: r.userId,
      name: fullName(r.user),
      employeeId: r.user.employeeId ?? '',
      integrity: r.integrity,
      status: r.status,
      reasons: r.reasons,
      certificateSerial: r.certificateSerial,
      evidenceCount: r.evidenceCount,
      issuedAt: r.issuedAt?.toISOString() ?? null,
      lockedAt: r.user.learnerContext?.lockedAt?.toISOString() ?? null,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  /** Continuous-improvement signals: drop-off, step latency, agent latency, handover, drift. */
  async insights(): Promise<InsightsDto> {
    const stalledBefore = new Date(Date.now() - 3 * 86_400_000);
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const [modules, inProgress, evidence, runs, completions] = await Promise.all([
      this.prisma.module.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { order: 'asc' },
        include: { steps: true },
      }),
      // Candidates only, here and below: staff runs are not part of these signals.
      this.prisma.enrollment.findMany({
        where: { status: 'IN_PROGRESS', user: { role: 'LEARNER' } },
        select: { userId: true, currentModuleId: true },
      }),
      this.prisma.sessionEvidence.findMany({
        where: {
          createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
          user: { role: 'LEARNER' },
        },
        select: { userId: true, moduleId: true, createdAt: true },
      }),
      this.prisma.agentRun.findMany({
        where: { createdAt: { gte: weekAgo } },
        select: { agentId: true, durationMs: true },
      }),
      this.prisma.completion.groupBy({
        by: ['status'],
        where: { user: { role: 'LEARNER' } },
        _count: { _all: true },
      }),
    ]);

    // One pass over the evidence: last activity per learner, and step times per module and learner.
    const lastActivity = new Map<string, number>();
    const timesByModule = new Map<string, Map<string, Date[]>>();
    for (const e of evidence) {
      lastActivity.set(e.userId, Math.max(lastActivity.get(e.userId) ?? 0, e.createdAt.getTime()));
      let byUser = timesByModule.get(e.moduleId);
      if (!byUser) timesByModule.set(e.moduleId, (byUser = new Map()));
      const times = byUser.get(e.userId);
      if (times) times.push(e.createdAt);
      else byUser.set(e.userId, [e.createdAt]);
    }
    const dropOff = modules.map((m) => {
      const here = inProgress.filter((p) => p.currentModuleId === m.id);
      return {
        moduleId: m.id,
        title: m.title,
        inProgress: here.length,
        stalled: here.filter((p) => (lastActivity.get(p.userId) ?? 0) < stalledBefore.getTime())
          .length,
      };
    });

    const stepLatency = modules.map((m) => {
      const gaps = [...(timesByModule.get(m.id)?.values() ?? [])].flatMap(stepGaps);
      return {
        moduleId: m.id,
        title: m.title,
        avgSeconds: gaps.length ? Math.round(average(gaps)) : null,
        samples: gaps.length,
      };
    });

    const durationsByAgent = new Map<string, number[]>();
    for (const r of runs) {
      const list = durationsByAgent.get(r.agentId);
      if (list) list.push(r.durationMs);
      else durationsByAgent.set(r.agentId, [r.durationMs]);
    }
    const agentLatency = AGENT_IDS.map((agentId) => {
      const durations = durationsByAgent.get(agentId) ?? [];
      return {
        agentId,
        runs: durations.length,
        avgMs: Math.round(average(durations)),
        p95Ms: percentile(durations, 95),
      };
    });

    const handover: Record<HandoverStatus, number> = { READY: 0, INCOMPLETE: 0, EXCEPTION: 0 };
    for (const c of completions) handover[c.status] = c._count._all;

    // Drift monitor: published content that no longer matches its registered manifest.
    const registered = await this.prisma.moduleVersion.findMany({
      where: { OR: modules.map((m) => ({ moduleId: m.id, version: m.version })) },
      select: { moduleId: true, manifestHash: true },
    });
    const drift = modules
      .filter((m) => {
        const entry = registered.find((r) => r.moduleId === m.id);
        return !entry || entry.manifestHash !== manifestOf(m).hash;
      })
      .map((m) => ({ moduleId: m.id, title: m.title, version: m.version }));

    return { dropOff, stepLatency, agentLatency, handover, drift };
  }
}
