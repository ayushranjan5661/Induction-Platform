import {
  segmentsToScript,
  type ExperienceDraftDto,
  type ExperienceDraftRequest,
  type ScriptSegment,
  type ValidationReportDto,
} from '@induction/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ExperienceDraft } from '@prisma/client';
import { AiService } from '../admin/ai.controller';
import type { AuthUser } from '../auth/auth.types';
import { toSegments } from '../common/mappers';
import { PrismaService } from '../prisma/prisma.service';
import {
  knownAvatarIds,
  loadModuleContent,
  namesById,
  titlesById,
  toValidationModule,
  toValidationQuestion,
  type Db,
} from './content-snapshot';
import { Orchestrator, unwrap } from './orchestrator.service';
import {
  applySpeakerPolicy,
  detectInjection,
  questionFindings,
  report as toReport,
  validateModule,
  type ValidationModule,
} from './validation.logic';

const AGENT = 'experience agent';

/**
 * SP2 agent: builds avatar conversations and the interactive experience. It drafts
 * multi-presenter dialogue with AI (behind an injection guard and a speaker tool policy), runs the
 * validation suite and produces a remediation package. Nothing it drafts reaches the content
 * until a human approves it at the Policy & Safety gate (HITL tier 2).
 */
@Injectable()
export class ExperienceAgent {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: Orchestrator,
    private readonly ai: AiService,
  ) {}

  /** The validation suite over a module as it is stored now. */
  async validate(moduleId: string, db: Db = this.prisma): Promise<ValidationReportDto> {
    const mod = await loadModuleContent(db, moduleId);
    if (!mod) throw new NotFoundException('Module not found');
    return validateModule(toValidationModule(mod), await knownAvatarIds(db));
  }

  /** Validation for submitting a module for review; telemetry is written for every check. */
  gateSubmit(moduleId: string): Promise<ValidationReportDto> {
    return this.checked(moduleId, 'module.validate');
  }

  /** The validation suite on request (Agents > Experience), through the orchestrator too. */
  validateOnRequest(moduleId: string): Promise<ValidationReportDto> {
    return this.checked(moduleId, 'module.validate-view');
  }

  /**
   * Validation for submitting one question for review: its text rules and answer key. A question
   * is reviewed on its own, so it may reach learners without its module being sent again.
   */
  async gateQuestion(questionId: string): Promise<ValidationReportDto> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp2-experience',
        eventType: 'question.validate',
        correlationId: questionId,
        policyIds: ['POL-CONFIDENTIALITY', 'POL-CLAIMS-EVIDENCE', 'POL-CHECKPOINT-SCHEMA'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        const q = await this.prisma.question.findUnique({
          where: { id: questionId },
          include: { options: true },
        });
        if (!q) throw new NotFoundException('Question not found');
        const value = toReport(q.moduleId, questionFindings(toValidationQuestion(q)));
        return {
          outcome: 'SUCCESS',
          value,
          details: { passed: value.passed, errors: value.errors, warnings: value.warnings },
        };
      },
    );
    return unwrap(result, AGENT);
  }

  private async checked(moduleId: string, eventType: string): Promise<ValidationReportDto> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp2-experience',
        eventType,
        correlationId: moduleId,
        policyIds: ['POL-CONFIDENTIALITY', 'POL-CLAIMS-EVIDENCE', 'POL-CHECKPOINT-SCHEMA'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        const report = await this.validate(moduleId);
        return {
          outcome: 'SUCCESS',
          value: report,
          details: { passed: report.passed, errors: report.errors, warnings: report.warnings },
        };
      },
    );
    return unwrap(result, AGENT);
  }

  /** Validation of a module with one step's script replaced (or a step added) by a draft. */
  private async validateWithDraft(
    moduleId: string,
    draft: { stepId: string | null; title: string; topic: string; segments: ScriptSegment[] },
  ): Promise<ValidationReportDto> {
    const mod = await loadModuleContent(this.prisma, moduleId);
    if (!mod) throw new NotFoundException('Module not found');
    const base: ValidationModule = toValidationModule(mod);
    const steps = draft.stepId
      ? base.steps.map((s) =>
          s.id === draft.stepId ? { ...s, title: draft.title, segments: draft.segments } : s,
        )
      : [
          ...base.steps,
          {
            id: 'draft',
            order: (base.steps.at(-1)?.order ?? 0) + 1,
            type: 'VIDEO' as const,
            title: draft.title,
            topic: draft.topic,
            avatarId: null,
            segments: draft.segments,
            ackText: null,
            questionPoolTopic: null,
          },
        ];
    return validateModule({ ...base, steps }, await knownAvatarIds(this.prisma));
  }

  async draft(actor: AuthUser, input: ExperienceDraftRequest): Promise<ExperienceDraftDto> {
    const result = await this.orchestrator.run(
      {
        agentId: 'sp2-experience',
        eventType: 'draft.requested',
        correlationId: input.moduleId,
        policyIds: ['POL-INJECTION-GUARD', 'POL-TOOL-SPEAKERS', 'POL-CONFIDENTIALITY'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        const mod = await this.prisma.module.findUnique({
          where: { id: input.moduleId },
          include: { steps: { select: { id: true, type: true } } },
        });
        if (!mod) throw new NotFoundException('Module not found');
        const target = input.stepId ? mod.steps.find((s) => s.id === input.stepId) : null;
        if (input.stepId && !target) {
          throw new NotFoundException('That step is not in this module');
        }
        // Only spoken steps take a conversation; a question or acknowledgment keeps its own text.
        if (target && target.type !== 'VIDEO' && target.type !== 'TRANSITION') {
          throw new BadRequestException(
            'A conversation can replace only a video or transition step',
          );
        }
        const ids = [...new Set(input.speakerIds)];
        const speakers = await this.prisma.avatar.findMany({ where: { id: { in: ids } } });
        if (speakers.length !== ids.length) throw new BadRequestException('Unknown presenter');
        // Injection guard: pasted source text is data and may not instruct the model.
        if (
          detectInjection(input.sourceText) ||
          detectInjection(input.title) ||
          detectInjection(input.topic)
        ) {
          throw new BadRequestException(
            'The source text contains instructions aimed at the AI (prompt injection). Remove them and try again.',
          );
        }

        const ordered = ids.map((id) => speakers.find((s) => s.id === id)!);
        const raw = await this.ai.conversation({
          title: input.title,
          topic: input.topic,
          sourceText: input.sourceText,
          speakers: ordered.map((s) => ({
            name: s.name,
            title: s.title,
            manner: s.personalityNotes.slice(0, 200),
          })),
        });
        // Tool policy: speakers outside the chosen cast fall back to the first presenter.
        const { segments, violations } = applySpeakerPolicy(raw, ids);
        const validation = await this.validateWithDraft(input.moduleId, {
          stepId: input.stepId,
          title: input.title,
          topic: input.topic,
          segments,
        });
        if (violations > 0) {
          validation.findings.push({
            code: 'TOOL_POLICY_SPEAKER',
            check: 'SAFETY',
            severity: 'WARNING',
            stepId: input.stepId,
            message: `${violations} segment(s) named a speaker outside the chosen presenters and were given to the first presenter.`,
            fix: 'Check who speaks each segment before approving.',
          });
          validation.warnings += 1;
        }

        const row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.experienceDraft.create({
            data: {
              moduleId: input.moduleId,
              stepId: input.stepId,
              title: input.title,
              topic: input.topic,
              speakerIds: ids,
              segments: segments as unknown as Prisma.InputJsonArray,
              validation: validation as unknown as Prisma.InputJsonObject,
              createdById: actor.id,
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'agent.experience-draft',
              entityType: 'module',
              entityId: input.moduleId,
              details: { draftId: created.id, errors: validation.errors },
            },
          });
          return created;
        });
        return {
          outcome: 'SUCCESS',
          value: row.id,
          correlationId: row.id,
          hitlRequired: true,
          details: {
            segments: segments.length,
            speakers: ids.length,
            violations,
            errors: validation.errors,
            warnings: validation.warnings,
          },
        };
      },
    );
    const id = unwrap(result, AGENT);
    const [dto] = await this.list({ id });
    if (!dto) throw new NotFoundException('Draft not found');
    return dto;
  }

  async list(where: Prisma.ExperienceDraftWhereInput = {}): Promise<ExperienceDraftDto[]> {
    const rows = await this.prisma.experienceDraft.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const [name, titles] = await Promise.all([
      namesById(
        this.prisma,
        rows.flatMap((r) => [r.createdById, r.decidedById]),
      ),
      titlesById(
        this.prisma,
        rows.map((r) => r.moduleId),
      ),
    ]);
    return rows.map((r) => this.toDto(r, titles.get(r.moduleId), name));
  }

  private toDto(
    r: ExperienceDraft,
    moduleTitle: string | undefined,
    name: (id: string | null) => string | null,
  ): ExperienceDraftDto {
    return {
      id: r.id,
      moduleId: r.moduleId,
      moduleTitle: moduleTitle ?? '(deleted module)',
      stepId: r.stepId,
      title: r.title,
      topic: r.topic,
      speakerIds: r.speakerIds,
      segments: toSegments(r.segments),
      status: r.status,
      validation: r.validation as unknown as ValidationReportDto,
      createdBy: name(r.createdById),
      decidedBy: name(r.decidedById),
      decidedAt: r.decidedAt?.toISOString() ?? null,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private async pending(id: string): Promise<ExperienceDraft> {
    const draft = await this.prisma.experienceDraft.findUnique({ where: { id } });
    if (!draft) throw new NotFoundException('Draft not found');
    if (draft.status !== 'PENDING_APPROVAL') {
      throw new ConflictException('This draft has already been decided');
    }
    return draft;
  }

  /**
   * Policy & Safety gate: a human approves and the draft is committed to the content as DRAFT,
   * so it still goes through the review workflow and SP3 governance before learners see it.
   */
  async approve(actor: AuthUser, id: string, comment: string): Promise<{ ok: true }> {
    const draft = await this.pending(id);
    const segments = toSegments(draft.segments);
    const result = await this.orchestrator.run(
      {
        agentId: 'sp2-experience',
        eventType: 'draft.approved',
        correlationId: id,
        policyIds: ['POL-HITL-TIER2', 'POL-CONFIDENTIALITY'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        const report = await this.validateWithDraft(draft.moduleId, { ...draft, segments });
        if (!report.passed) {
          const first = report.findings.find((f) => f.severity === 'ERROR');
          throw new ConflictException(
            `This draft fails validation (${report.errors} blocking issue(s)${first ? `, e.g. ${first.message}` : ''}). Reject it, or fix the module first.`,
          );
        }
        await this.prisma.$transaction(async (tx) => {
          const { count } = await tx.experienceDraft.updateMany({
            where: { id, status: 'PENDING_APPROVAL' },
            data: { status: 'APPROVED', decidedById: actor.id, decidedAt: new Date(), comment },
          });
          if (count !== 1) throw new ConflictException('This draft has already been decided');
          const content = {
            title: draft.title,
            segments: segments as unknown as Prisma.InputJsonArray,
            script: segmentsToScript(segments),
            emotion: segments[0]?.emotion ?? 'NEUTRAL',
          };
          if (draft.stepId) {
            const step = await tx.step.findUnique({ where: { id: draft.stepId } });
            if (!step) throw new ConflictException('The step this draft replaces was deleted');
            await tx.step.update({ where: { id: draft.stepId }, data: content });
          } else {
            const last = await tx.step.aggregate({
              where: { moduleId: draft.moduleId },
              _max: { order: true },
            });
            await tx.step.create({
              data: {
                ...content,
                moduleId: draft.moduleId,
                order: (last._max.order ?? 0) + 1,
                type: 'VIDEO',
                topic: draft.topic,
              },
            });
          }
          // Like any edit: the module returns to draft with a new version and is reviewed again.
          const mod = await tx.module.findUnique({ where: { id: draft.moduleId } });
          if (!mod) throw new ConflictException('The module was deleted');
          if (mod.status !== 'DRAFT') {
            await tx.module.update({
              where: { id: mod.id },
              data: { status: 'DRAFT', version: { increment: 1 } },
            });
          }
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'agent.experience-approve',
              entityType: 'module',
              entityId: draft.moduleId,
              details: { draftId: id },
            },
          });
        });
        return {
          outcome: 'SUCCESS',
          value: true,
          hitlRequired: true,
          details: { warnings: report.warnings, newStep: !draft.stepId },
        };
      },
    );
    unwrap(result, AGENT);
    return { ok: true };
  }

  async reject(actor: AuthUser, id: string, comment: string): Promise<{ ok: true }> {
    const draft = await this.pending(id);
    const result = await this.orchestrator.run(
      {
        agentId: 'sp2-experience',
        eventType: 'draft.rejected',
        correlationId: id,
        policyIds: ['POL-HITL-TIER2'],
        dataClassification: 'INTERNAL',
      },
      async () => {
        await this.prisma.$transaction(async (tx) => {
          // Only a draft still pending: a concurrent approve or reject wins.
          const { count } = await tx.experienceDraft.updateMany({
            where: { id, status: 'PENDING_APPROVAL' },
            data: { status: 'REJECTED', decidedById: actor.id, decidedAt: new Date(), comment },
          });
          if (count !== 1) throw new ConflictException('This draft has already been decided.');
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'agent.experience-reject',
              entityType: 'module',
              entityId: draft.moduleId,
              details: { draftId: id },
            },
          });
        });
        return { outcome: 'SUCCESS', value: true, hitlRequired: true };
      },
    );
    unwrap(result, AGENT);
    return { ok: true };
  }
}
