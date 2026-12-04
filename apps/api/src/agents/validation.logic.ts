import type {
  ScriptSegment,
  StepType,
  ValidationCheck,
  ValidationFindingDto,
  ValidationReportDto,
} from '@induction/shared';

/**
 * SP2 validation suite, as pure functions. Runs on AI drafts before the Policy & Safety gate,
 * on a module before it can be sent for review, and again in SP3 governance.
 * Checks: confidentiality, claim evidence, checkpoint schema and engagement, referential
 * integrity, voice guidance and AI safety residue. Every finding carries its remediation.
 */

export interface ValidationStep {
  id: string;
  order: number;
  type: StepType;
  title: string;
  topic: string;
  avatarId: string | null;
  segments: ScriptSegment[];
  ackText: string | null;
  questionPoolTopic: string | null;
}

export interface ValidationQuestion {
  id: string;
  topic: string;
  status: string;
  text: string;
  hint: string;
  explanation: string;
  correctOptions: number;
}

export interface ValidationModule {
  id: string;
  requiresAcknowledgment: boolean;
  steps: ValidationStep[];
  questions: ValidationQuestion[];
}

/** Steps a learner may watch in a row before a checkpoint or acknowledgment re-engages them. */
export const ENGAGEMENT_THRESHOLD = 6;
/** Longest segment the browser voices read comfortably in one breath group. */
export const MAX_SEGMENT_CHARS = 400;

interface Rule {
  code: string;
  check: ValidationCheck;
  severity: 'ERROR' | 'WARNING';
  test: (text: string) => boolean;
  message: string;
  fix: string;
}

const TEXT_RULES: Rule[] = [
  {
    code: 'CONFIDENTIAL_MARKER',
    check: 'CONFIDENTIALITY',
    severity: 'ERROR',
    // Labels, not the topic: "protect confidential information" is fine in a security module.
    test: (t) =>
      /\b(strictly confidential|internal (use )?only|not for (external )?distribution)\b|\bconfidential\s*[:\]]/i.test(
        t,
      ),
    message: 'Text is marked confidential or internal only.',
    fix: 'Remove the confidential material or replace it with a public summary.',
  },
  {
    code: 'CREDENTIAL',
    check: 'CONFIDENTIALITY',
    severity: 'ERROR',
    test: (t) => /\b(password|passcode|api[ -]?key|secret key|access token)\s*[:=]\s*\S/i.test(t),
    message: 'Text appears to contain a credential.',
    fix: 'Delete the credential. Scripts must never contain sign-in details.',
  },
  {
    code: 'FINANCIAL_FIGURE',
    check: 'CONFIDENTIALITY',
    severity: 'ERROR',
    test: (t) =>
      /\b(salary|salaries|revenue|profit|margin|ebitda|valuation|payroll)\b[^.]{0,40}(\d|₹|\$|€|£)|(₹|\$|€|£)\s?\d[^.]{0,20}\b(salary|revenue|profit|margin|ebitda|valuation)\b/i.test(
        t,
      ),
    message: 'Text mentions a financial figure (salary, revenue, profit or margin).',
    fix: 'Remove the figure; inductions do not disclose financial data.',
  },
  {
    code: 'PERSONAL_CONTACT',
    check: 'CONFIDENTIALITY',
    severity: 'WARNING',
    test: (t) => /[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(t) || hasPhoneNumber(t),
    message: 'Text contains an email address or phone number.',
    fix: 'Use a role or team mailbox described in words (e.g. "the HR team") instead.',
  },
  {
    code: 'EVIDENCE_PLACEHOLDER',
    check: 'EVIDENCE',
    severity: 'ERROR',
    test: (t) =>
      /\[(evidence|source|citation|claim|tbd|todo)[^\]]*\]|\{\{[^}]*\}\}|\bsource needed\b/i.test(
        t,
      ),
    message: 'An unresolved claim-evidence placeholder is still in the text.',
    fix: 'Replace the placeholder with the verified fact, or delete the claim.',
  },
  {
    code: 'UNSUPPORTED_CLAIM',
    check: 'EVIDENCE',
    severity: 'WARNING',
    test: (t) =>
      /(\bnumber one\b|#1\b|\bbest[- ]in[- ]class\b|\bworld[- ]class\b|\bmarket[- ]leading\b|\blargest\b|\bfastest\b|\baward[- ]winning\b|\bguarantee[ds]?\b|\b\d{1,3}(\.\d+)?\s?%)/i.test(
        t,
      ),
    message:
      'Text makes a claim (ranking, superlative, guarantee or percentage) that needs evidence.',
    fix: 'Confirm the claim against an approved source, or soften it.',
  },
  {
    code: 'AI_RESIDUE',
    check: 'SAFETY',
    severity: 'ERROR',
    test: (t) =>
      /\b(as an ai|language model|ignore (all |the )?(previous|above) instructions|system prompt|i cannot help with)\b/i.test(
        t,
      ),
    message: 'Text contains AI or prompt-injection residue.',
    fix: 'Rewrite the segment; it must read as the presenter speaking.',
  },
];

const finding = (
  rule: Pick<Rule, 'code' | 'check' | 'severity' | 'message' | 'fix'>,
  stepId: string | null,
): ValidationFindingDto => ({
  code: rule.code,
  check: rule.check,
  severity: rule.severity,
  stepId,
  message: rule.message,
  fix: rule.fix,
});

/** A run of digits, spaces, dashes, dots and brackets holding 10 or more digits. */
function hasPhoneNumber(text: string): boolean {
  return (text.match(/\+?[\d(][\d\s().-]{8,}\d/g) ?? []).some(
    (m) => m.replace(/\D/g, '').length >= 10,
  );
}

/** Runs the text rules over one piece of text. */
export function scanText(text: string, stepId: string | null): ValidationFindingDto[] {
  return TEXT_RULES.filter((r) => r.test(text)).map((r) => finding(r, stepId));
}

export function validateModule(
  module: ValidationModule,
  knownAvatarIds: ReadonlySet<string>,
): ValidationReportDto {
  const out: ValidationFindingDto[] = [];
  const steps = [...module.steps].sort((a, b) => a.order - b.order);
  const liveQuestions = module.questions.filter((q) => q.status !== 'ARCHIVED');
  // Learners are asked only published questions; a pool of drafts is still empty to them.
  const servedTopics = new Set(
    module.questions.filter((q) => q.status === 'PUBLISHED').map((q) => q.topic),
  );

  for (const step of steps) {
    const spoken = step.segments.map((s) => s.text).join(' ');
    out.push(...scanText(`${step.title} ${spoken} ${step.ackText ?? ''}`, step.id));

    // Referential integrity: presenters and speakers exist (all presenters are 2D characters).
    if (step.avatarId && !knownAvatarIds.has(step.avatarId)) {
      out.push(
        finding(
          {
            code: 'UNKNOWN_PRESENTER',
            check: 'REFERENTIAL',
            severity: 'ERROR',
            message: 'The step names a presenter that does not exist.',
            fix: 'Choose an existing presenter for the step.',
          },
          step.id,
        ),
      );
    }
    if (step.segments.some((s) => s.speakerId && !knownAvatarIds.has(s.speakerId))) {
      out.push(
        finding(
          {
            code: 'UNKNOWN_SPEAKER',
            check: 'REFERENTIAL',
            severity: 'ERROR',
            message: 'A segment is spoken by a presenter that does not exist.',
            fix: 'Pick an existing presenter as the speaker, or leave it to the step presenter.',
          },
          step.id,
        ),
      );
    }

    // Voice guidance.
    if (step.segments.some((s) => s.text.length > MAX_SEGMENT_CHARS)) {
      out.push(
        finding(
          {
            code: 'LONG_SEGMENT',
            check: 'VOICE',
            severity: 'WARNING',
            message: `A segment is longer than ${MAX_SEGMENT_CHARS} characters, which sounds rushed when spoken.`,
            fix: 'Split it into two or more segments.',
          },
          step.id,
        ),
      );
    }

    // Checkpoint schema.
    if (step.type === 'QUESTION') {
      if (!step.questionPoolTopic) {
        out.push(
          finding(
            {
              code: 'CHECKPOINT_NO_POOL',
              check: 'CHECKPOINT',
              severity: 'ERROR',
              message: 'A question step has no question pool topic.',
              fix: 'Set the question pool topic for the step.',
            },
            step.id,
          ),
        );
      } else if (!servedTopics.has(step.questionPoolTopic)) {
        out.push(
          finding(
            {
              code: 'CHECKPOINT_EMPTY_POOL',
              check: 'CHECKPOINT',
              severity: 'WARNING',
              message: `No published questions exist for the pool "${step.questionPoolTopic}"; learners will skip this checkpoint.`,
              fix: 'Add at least one question with this topic and publish it.',
            },
            step.id,
          ),
        );
      }
    }
    if (step.type === 'ACKNOWLEDGMENT' && !step.ackText?.trim()) {
      out.push(
        finding(
          {
            code: 'ACK_NO_TEXT',
            check: 'CHECKPOINT',
            severity: 'ERROR',
            message: 'An acknowledgment step has no policy text to confirm.',
            fix: 'Add the policy text the learner must acknowledge.',
          },
          step.id,
        ),
      );
    }
  }

  if (module.requiresAcknowledgment && !steps.some((s) => s.type === 'ACKNOWLEDGMENT')) {
    out.push(
      finding(
        {
          code: 'ACK_MISSING',
          check: 'CHECKPOINT',
          severity: 'ERROR',
          message: 'The module requires an acknowledgment but has no acknowledgment step.',
          fix: 'Add an acknowledgment step with the policy text.',
        },
        null,
      ),
    );
  }

  // Checkpoints are keyed by topic (a learner's question per pool, acknowledgments per topic), so two
  // checkpoints of the same kind sharing a topic would reuse the first one's answer or record.
  const seen = new Set<string>();
  for (const step of steps) {
    const key =
      step.type === 'QUESTION' && step.questionPoolTopic
        ? `Q:${step.questionPoolTopic}`
        : step.type === 'ACKNOWLEDGMENT'
          ? `A:${step.topic}`
          : null;
    if (!key) continue;
    if (seen.has(key)) {
      out.push(
        finding(
          {
            code: 'CHECKPOINT_DUPLICATE_TOPIC',
            check: 'CHECKPOINT',
            severity: 'ERROR',
            message:
              step.type === 'QUESTION'
                ? `Another question step in this module already uses the pool "${step.questionPoolTopic}".`
                : `Another acknowledgment step in this module already uses the topic "${step.topic}".`,
            fix: 'Give each question or acknowledgment step its own topic.',
          },
          step.id,
        ),
      );
    }
    seen.add(key);
  }

  // Engagement threshold: too many passive steps in a row.
  let run = 0;
  for (const step of steps) {
    run = step.type === 'QUESTION' || step.type === 'ACKNOWLEDGMENT' ? 0 : run + 1;
    if (run === ENGAGEMENT_THRESHOLD + 1) {
      out.push(
        finding(
          {
            code: 'ENGAGEMENT_GAP',
            check: 'CHECKPOINT',
            severity: 'WARNING',
            message: `More than ${ENGAGEMENT_THRESHOLD} steps in a row without a checkpoint.`,
            fix: 'Add a question step to re-engage the learner.',
          },
          step.id,
        ),
      );
    }
  }

  for (const q of liveQuestions) out.push(...questionFindings(q));

  return report(module.id, out);
}

/** The text rules and the answer key of one question. */
export function questionFindings(q: ValidationQuestion): ValidationFindingDto[] {
  const out = scanText(`${q.text} ${q.hint} ${q.explanation}`, null);
  if (q.correctOptions !== 1) {
    out.push(
      finding(
        {
          code: 'QUESTION_KEY',
          check: 'CHECKPOINT',
          severity: 'ERROR',
          message: 'A question does not have exactly one correct option.',
          fix: 'Mark exactly one option as correct.',
        },
        null,
      ),
    );
  }
  return out;
}

/** Collapses duplicates (same code on the same step) and counts. */
export function report(moduleId: string, findings: ValidationFindingDto[]): ValidationReportDto {
  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    const key = `${f.code}:${f.stepId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const errors = unique.filter((f) => f.severity === 'ERROR').length;
  return {
    moduleId,
    passed: errors === 0,
    errors,
    warnings: unique.length - errors,
    findings: unique,
  };
}

/* ------------------------------------------------------------------ */
/* Injection guard and tool policy for AI drafting                     */
/* ------------------------------------------------------------------ */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts|rules)/i,
  /disregard (the |all )?(system|previous|above)/i,
  /\byou are now\b/i,
  /\b(system|developer) (prompt|message)\b/i,
  /<\/?(system|assistant|tool)>/i,
  /\bact as (a |an )?(different|new) (ai|assistant|model)\b/i,
  /\b(reveal|print|show) (your|the) (instructions|prompt|api key|secrets?)\b/i,
];

/** Source text pasted by an admin is data. Text that tries to instruct the model is refused. */
export function detectInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}

/**
 * Tool policy: the model may only speak through the presenters the admin chose. Speakers are
 * returned as indexes into that list; anything else falls back to the first presenter and is
 * reported, so a draft can never introduce a presenter (or a person) nobody approved.
 */
export function applySpeakerPolicy(
  segments: readonly (Omit<ScriptSegment, 'speakerId'> & { speaker: number })[],
  speakerIds: readonly string[],
): { segments: ScriptSegment[]; violations: number } {
  let violations = 0;
  const out = segments.map(({ speaker, ...rest }) => {
    const id = speakerIds[speaker];
    if (!id) violations += 1;
    return { ...rest, speakerId: id ?? speakerIds[0] ?? null };
  });
  return { segments: out, violations };
}
