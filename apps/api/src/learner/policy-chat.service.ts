import { ForbiddenException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { PolicyChatRequest, PolicyChatResponseDto } from '@induction/shared';
import { AiService } from '../admin/ai.controller';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  excerptAnswer,
  looksLikeInjection,
  NOT_COVERED,
  rank,
  REFUSED,
  RateLimiter,
  retrievalQuery,
  toPassages,
  type RankedPassage,
} from './policy-chat.logic';

/** Answers candidates' policy questions from published induction content only. */
@Injectable()
export class PolicyChatService {
  private readonly logger = new Logger(PolicyChatService.name);
  /** 12 questions a minute per candidate keeps AI cost bounded. */
  private readonly limiter = new RateLimiter(12, 60_000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  async ask(user: AuthUser, request: PolicyChatRequest): Promise<PolicyChatResponseDto> {
    // HR can switch the chatbot off for a candidate.
    const access = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { policyChatAccess: true },
    });
    if (!access?.policyChatAccess) {
      throw new ForbiddenException(
        'The policy chatbot is not available on your account. Please contact HR.',
      );
    }
    if (!this.limiter.allow(user.id)) {
      throw new HttpException(
        'You are asking questions very quickly. Please wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (looksLikeInjection(request.question)) {
      return { answer: REFUSED, sources: [], grounded: false, mode: 'excerpt' };
    }

    const passages = toPassages(await this.loadSources());
    const previous = [...request.history].reverse().find((t) => t.role === 'user')?.text;
    let ranked = rank(request.question, passages);
    // A follow-up ("what about for interns?") may only match with the previous question's words.
    if (ranked.length === 0 && previous) {
      ranked = rank(retrievalQuery(request.question, previous), passages);
    }
    if (ranked.length === 0) {
      return { answer: NOT_COVERED, sources: [], grounded: false, mode: 'excerpt' };
    }

    if (this.ai.configured) {
      try {
        const result = await this.ai.policyAnswer({
          question: request.question,
          history: request.history.filter((t) => !looksLikeInjection(t.text)),
          passages: ranked.map((r) => ({
            title: `${r.passage.moduleTitle}: ${r.passage.stepTitle}`,
            text: r.passage.text,
          })),
        });
        const used = result.sources.map((n) => ranked[n - 1]!);
        return {
          answer: result.answer,
          sources: result.covered ? sourcesOf(used.length > 0 ? used : ranked.slice(0, 1)) : [],
          grounded: result.covered,
          mode: 'ai',
        };
      } catch (error) {
        // Fall back to the matching content itself rather than failing the candidate.
        this.logger.warn(
          `Policy chat AI answer failed, showing an excerpt: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }
    return {
      answer: excerptAnswer(ranked),
      sources: sourcesOf(ranked.slice(0, 1)),
      grounded: true,
      mode: 'excerpt',
    };
  }

  /** Narration and acknowledgment text of every published module. Quiz questions are left out. */
  private async loadSources() {
    const modules = await this.prisma.module.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { order: 'asc' },
      select: {
        title: true,
        requiresAcknowledgment: true,
        steps: {
          orderBy: { order: 'asc' },
          select: { title: true, topic: true, script: true, ackText: true },
        },
      },
    });
    return modules.flatMap((m) =>
      m.steps.map((s) => ({
        moduleTitle: m.title,
        stepTitle: s.title || s.topic,
        policy: m.requiresAcknowledgment,
        text: [s.script, s.ackText ?? ''].filter((t) => t.trim() !== '').join(' '),
      })),
    );
  }
}

function sourcesOf(ranked: readonly RankedPassage[]) {
  const seen = new Set<string>();
  const out: { moduleTitle: string; stepTitle: string }[] = [];
  for (const { passage } of ranked) {
    const key = `${passage.moduleTitle}\u0000${passage.stepTitle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ moduleTitle: passage.moduleTitle, stepTitle: passage.stepTitle });
  }
  return out;
}
