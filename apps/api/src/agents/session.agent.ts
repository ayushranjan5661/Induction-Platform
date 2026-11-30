import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { knownAvatarIds, manifestOf } from './content-snapshot';
import { GovernanceAgent } from './governance.agent';
import { Orchestrator } from './orchestrator.service';
import type { Routing } from './session.logic';

type ManifestSource = Parameters<typeof manifestOf>[0];

/**
 * SP4 agent: delivers the avatar-led session. The learner service calls it to route topics to
 * their representative presenters, to refuse any module that is not the approved, registered
 * version, and to send the audit package for each finished module. Step evidence itself is
 * written inside the progress transaction (see session.logic.ts), so it can never be lost or
 * block a learner.
 */
@Injectable()
export class SessionAgent {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: Orchestrator,
    private readonly governance: GovernanceAgent,
  ) {}

  /** Unit representatives by business-unit slug, and every presenter that may speak. */
  async routing(): Promise<Routing> {
    const [units, known] = await Promise.all([
      this.prisma.businessUnit.findMany({ select: { slug: true, representativeAvatarId: true } }),
      knownAvatarIds(this.prisma),
    ]);
    return { reps: new Map(units.map((u) => [u.slug, u.representativeAvatarId])), known };
  }

  /**
   * Play only approved content: the module as stored must match the manifest registered when it
   * was published. Returns the manifest hash that evidence is tied to.
   */
  async approvedManifest(userId: string, mod: ManifestSource): Promise<string> {
    const { hash } = manifestOf(mod);
    const find = () =>
      this.prisma.moduleVersion.findUnique({
        where: { moduleId_version: { moduleId: mod.id, version: mod.version } },
        select: { manifestHash: true },
      });
    let entry = await find();
    // Published but never registered (seeded or reset while the API ran): register it now.
    // A version that is registered but changed (drift) is never re-registered.
    if (!entry) {
      await this.governance.baselineOne(mod.id, mod.version);
      entry = await find();
    }
    if (entry?.manifestHash === hash) return hash;
    await this.orchestrator.run(
      {
        agentId: 'sp4-session',
        eventType: 'session.content-check',
        correlationId: mod.id,
        subjectUserId: userId,
        policyIds: ['POL-APPROVED-CONTENT-ONLY', 'POL-DRIFT-MONITOR'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        throw new Error(entry ? 'MANIFEST_DRIFT' : 'UNREGISTERED_CONTENT');
      },
    );
    // Drift does not clear by waiting: the content must be reviewed and published again.
    throw new ForbiddenException(
      entry
        ? 'This module has changed since it was approved and is unavailable until it is reviewed again. Please let HR know.'
        : 'This module is waiting for its approved version to be registered. Please try again shortly.',
    );
  }

  /** The audit package for a finished module, sent on to SP5 through telemetry. */
  async moduleCompleted(userId: string, moduleId: string, manifestHash: string): Promise<void> {
    await this.orchestrator.run(
      {
        agentId: 'sp4-session',
        eventType: 'session.module-completed',
        correlationId: moduleId,
        subjectUserId: userId,
        policyIds: ['POL-EVIDENCE-CAPTURE'],
        dataClassification: 'CONFIDENTIAL',
      },
      async () => {
        const evidence = await this.prisma.sessionEvidence.count({
          where: { userId, moduleId, manifestHash },
        });
        return { outcome: 'SUCCESS', value: true, details: { moduleId, evidence, manifestHash } };
      },
    );
  }
}
