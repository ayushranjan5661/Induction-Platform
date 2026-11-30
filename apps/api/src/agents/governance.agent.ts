import type {
  GovernanceDto,
  GovernanceReviewDto,
  ModuleVersionDto,
  ValidationFindingDto,
} from '@induction/shared';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Prisma, type GovernanceReview } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  knownAvatarIds,
  loadModuleContent,
  manifestOf,
  namesById,
  needsLegal,
  titlesById,
  toValidationModule,
  type Db,
} from './content-snapshot';
import {
  awaitingVerification,
  classifyRisk,
  decide,
  publishGate,
  verifyDecision,
} from './governance.logic';
import { Orchestrator, unwrap } from './orchestrator.service';
import { validateModule } from './validation.logic';

const AGENT = 'governance agent';

/**
 * SP3 agent: governance, approval and publishing. On approval it runs the policy checks,
 * classifies risk and decides (approved, approved with remediation, rejected). High-risk versions
 * need an independent verifier before publishing. Publishing writes the version to the immutable
 * registry with its manifest hash and emits the publish event.
 */
@Injectable()
export class GovernanceAgent implements OnApplicationBootstrap {
  private readonly logger = new Logger(GovernanceAgent.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: Orchestrator,
  ) {}

  /** Content published before the registry existed (seed, reset) is registered as a baseline. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const { registered, failed } = await this.baseline();
      if (registered > 0)
        this.logger.log(`Registered ${registered} published module version(s) as baseline`);
      if (failed > 0) this.logger.warn(`${failed} published module version(s) are not registered`);
    } catch (error) {
      this.logger.warn(
        `Baseline registration skipped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  /** Registers unregistered published versions; `failed` counts those still unregistered. */
  async baseline(): Promise<{ registered: number; failed: number }> {
    const published = await this.prisma.module.findMany({
      where: { status: 'PUBLISHED' },
      select: { id: true, version: true },
    });
    const existing = await this.prisma.moduleVersion.findMany({
      where: { OR: published.map((m) => ({ moduleId: m.id, version: m.version })) },
      select: { moduleId: true, version: true },
    });
    const has = new Set(existing.map((e) => `${e.moduleId}:${e.version}`));
    let registered = 0;
    let failed = 0;
    for (const m of published) {
      if (has.has(`${m.id}:${m.version}`)) continue;
      if (await this.baselineOne(m.id, m.version)) registered += 1;
      else failed += 1;
    }
    return { registered, failed };
  }

  /**
   * Registers one published version that has no registry entry (seeded or reset content). Safe
   * to call repeatedly; returns whether the version is registered afterwards.
   */
  async baselineOne(moduleId: string, version: number): Promise<boolean> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp3-governance',
        eventType: 'registry.baseline',
        correlationId: moduleId,
        policyIds: ['POL-VERSION-REGISTRY'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        await this.prisma.$transaction(async (tx) => {
          const mod = await tx.module.findUnique({
            where: { id: moduleId },
            select: { status: true, version: true },
          });
          if (mod?.status !== 'PUBLISHED' || mod.version !== version) {
            throw new ConflictException('NOT_PUBLISHED');
          }
          const exists = await tx.moduleVersion.findUnique({
            where: { moduleId_version: { moduleId, version } },
            select: { id: true },
          });
          if (!exists) await this.register(tx, moduleId, null, null, true);
        });
        return { outcome: 'SUCCESS', value: true, details: { version } };
      },
    );
    if ('errorCode' in result) {
      this.logger.warn(
        `Baseline for module ${moduleId} v${version} not registered: ${result.errorCode}`,
      );
      return false;
    }
    return true;
  }

  private async assess(db: Db, moduleId: string) {
    const mod = await loadModuleContent(db, moduleId);
    if (!mod) throw new NotFoundException('Module not found');
    const report = validateModule(toValidationModule(mod), await knownAvatarIds(db));
    // AI drafted: an SP2 draft was committed to this module since its last published version.
    const lastPublished = await db.moduleVersion.findFirst({
      where: { moduleId },
      orderBy: { publishedAt: 'desc' },
    });
    const aiDrafted =
      (await db.experienceDraft.count({
        where: {
          moduleId,
          status: 'APPROVED',
          ...(lastPublished ? { decidedAt: { gt: lastPublished.publishedAt } } : {}),
        },
      })) > 0;
    const risk = classifyRisk({ needsLegal: needsLegal(mod), report, aiDrafted });
    return { mod, report, risk, decision: decide(report) };
  }

  /**
   * Runs when a reviewer approves a module. Records the governance review; a rejection is
   * returned to the caller, which sends the module back to draft.
   */
  async review(actor: AuthUser, moduleId: string): Promise<GovernanceReview> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp3-governance',
        eventType: 'module.approve',
        correlationId: moduleId,
        policyIds: ['POL-CONFIDENTIALITY', 'POL-CLAIMS-EVIDENCE', 'POL-RISK-CLASSIFICATION'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        const { row, mod, report, risk, decision } = await this.createReview(actor, moduleId);
        return {
          outcome: 'SUCCESS',
          value: row,
          correlationId: row.id,
          hitlRequired: risk === 'HIGH',
          details: {
            moduleId,
            version: mod.version,
            risk,
            decision,
            errors: report.errors,
            warnings: report.warnings,
          },
        };
      },
    );
    return unwrap(result, AGENT);
  }

  private async createReview(actor: AuthUser, moduleId: string) {
    const { mod, report, risk, decision } = await this.assess(this.prisma, moduleId);
    const remediation: ValidationFindingDto[] = report.findings;
    const row = await this.prisma.governanceReview.create({
      data: {
        moduleId,
        version: mod.version,
        risk,
        decision,
        remediation: remediation as unknown as Prisma.InputJsonArray,
        approvedById: actor.id,
      },
    });
    return { row, mod, report, risk, decision };
  }

  private latestReview(db: Db, moduleId: string, version: number) {
    return db.governanceReview.findFirst({
      where: { moduleId, version },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Inside the publish transaction: write the immutable registry entry. */
  async register(
    tx: Prisma.TransactionClient,
    moduleId: string,
    review: GovernanceReview | null,
    publishedById: string | null,
    baseline = false,
  ): Promise<{ id: string; manifestHash: string; version: number }> {
    const mod = await loadModuleContent(tx, moduleId);
    if (!mod) throw new NotFoundException('Module not found');
    const { manifest, hash } = manifestOf(mod);
    let risk = review?.risk;
    let decision = review?.decision;
    if (!risk || !decision) {
      const assessed = validateModule(toValidationModule(mod), await knownAvatarIds(tx));
      risk = classifyRisk({ needsLegal: needsLegal(mod), report: assessed, aiDrafted: false });
      decision = decide(assessed);
    }
    const row = await tx.moduleVersion.create({
      data: {
        moduleId,
        version: mod.version,
        manifest: manifest as unknown as Prisma.InputJsonObject,
        manifestHash: hash,
        risk,
        decision,
        governanceReviewId: review?.id ?? null,
        baseline,
        publishedById,
      },
    });
    return { id: row.id, manifestHash: hash, version: mod.version };
  }

  /** Publish: gate, registry entry and publish event. Called by the content service's publish. */
  async publish(
    actor: AuthUser,
    moduleId: string,
    version: number,
    commit: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp3-governance',
        eventType: 'module.published',
        correlationId: moduleId,
        policyIds: ['POL-PUBLISH-GATE', 'POL-VERSION-REGISTRY'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        let review = await this.latestReview(this.prisma, moduleId, version);
        // Approved before governance existed: it cannot be approved again, so review it now. The
        // publisher is the approver; a high-risk result still waits for an independent verifier.
        if (!review) {
          const current = await this.prisma.module.findUnique({
            where: { id: moduleId },
            select: { status: true, version: true },
          });
          if (current?.status === 'APPROVED' && current.version === version) {
            review = (await this.createReview(actor, moduleId)).row;
          }
        }
        const gate = publishGate(review);
        if (!gate.ok) throw new ConflictException(gate.reason);
        const entry = await this.prisma.$transaction(async (tx) => {
          await commit(tx);
          return this.register(tx, moduleId, review, actor.id);
        });
        return {
          outcome: 'SUCCESS',
          value: true,
          correlationId: entry.id,
          details: { moduleId, version: entry.version, manifestHash: entry.manifestHash },
        };
      },
    );
    unwrap(result, AGENT);
  }

  /** Independent verification of a high-risk version. */
  async verify(actor: AuthUser, reviewId: string): Promise<{ ok: true }> {
    const review = await this.prisma.governanceReview.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('Review not found');
    const latest = await this.latestReview(this.prisma, review.moduleId, review.version);
    if (latest?.id !== review.id) {
      throw new ConflictException('A newer governance review exists for this version.');
    }
    const decision = verifyDecision(review, actor.id);
    if (!decision.ok) {
      throw decision.reason.includes('someone other')
        ? new ForbiddenException(decision.reason)
        : new ConflictException(decision.reason);
    }
    const result = await this.orchestrator.run(
      {
        agentId: 'sp3-governance',
        eventType: 'module.verified',
        correlationId: reviewId,
        policyIds: ['POL-INDEPENDENT-VERIFIER'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        await this.prisma.$transaction([
          this.prisma.governanceReview.update({
            where: { id: reviewId },
            data: { verifiedById: actor.id, verifiedAt: new Date() },
          }),
          this.prisma.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'agent.governance-verify',
              entityType: 'module',
              entityId: review.moduleId,
              details: { version: review.version, risk: review.risk },
            },
          }),
        ]);
        return { outcome: 'SUCCESS', value: true, hitlRequired: true };
      },
    );
    unwrap(result, AGENT);
    return { ok: true };
  }

  async overview(): Promise<GovernanceDto> {
    const [reviews, registry] = await Promise.all([
      this.prisma.governanceReview.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.moduleVersion.findMany({
        orderBy: { publishedAt: 'desc' },
        take: 200,
        select: {
          id: true,
          moduleId: true,
          version: true,
          manifestHash: true,
          risk: true,
          decision: true,
          baseline: true,
          publishedById: true,
          publishedAt: true,
        },
      }),
    ]);
    const [titles, name] = await Promise.all([
      titlesById(
        this.prisma,
        [...reviews, ...registry].map((r) => r.moduleId),
      ),
      namesById(this.prisma, [
        ...reviews.flatMap((r) => [r.approvedById, r.verifiedById]),
        ...registry.map((r) => r.publishedById),
      ]),
    ]);
    const title = (id: string) => titles.get(id) ?? '(deleted module)';
    const reviewDtos: GovernanceReviewDto[] = reviews.map((r) => ({
      id: r.id,
      moduleId: r.moduleId,
      moduleTitle: title(r.moduleId),
      version: r.version,
      risk: r.risk,
      decision: r.decision,
      remediation: r.remediation as unknown as ValidationFindingDto[],
      approvedBy: name(r.approvedById),
      approvedById: r.approvedById,
      verifiedBy: name(r.verifiedById),
      awaitingVerification: awaitingVerification(r),
      createdAt: r.createdAt.toISOString(),
    }));
    const registryDtos: ModuleVersionDto[] = registry.map((v) => ({
      id: v.id,
      moduleId: v.moduleId,
      moduleTitle: title(v.moduleId),
      version: v.version,
      manifestHash: v.manifestHash,
      risk: v.risk,
      decision: v.decision,
      baseline: v.baseline,
      publishedBy: name(v.publishedById),
      publishedAt: v.publishedAt.toISOString(),
    }));
    return { reviews: reviewDtos, registry: registryDtos };
  }
}
