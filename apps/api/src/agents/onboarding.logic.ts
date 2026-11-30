import type { Eligibility, Role, RouteSource, TopicRouteDto } from '@induction/shared';
import { createHash } from 'node:crypto';
import { BUSINESS_UNIT_TOPIC_PREFIX, orderStepsForUser } from '../learner/progress.logic';
import { presenterFor } from './session.logic';

/**
 * SP1 "Initiate onboarding and create learner context", as pure functions:
 * validate and normalize the enrollment, enrich it from the learner record, evaluate the
 * eligibility rules, select modules and route each topic to a presenter.
 */

export interface LearnerRecord {
  id: string;
  email: string;
  employeeId: string | null;
  firstName: string;
  lastName: string;
  department: string;
  location: string;
  role: Role;
  isActive: boolean;
  joiningDate: Date;
  businessUnit: { id: string; slug: string; name: string } | null;
}

export interface LearnerContext {
  userId: string;
  employeeId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  department: string | null;
  location: string | null;
  joiningDate: string;
  businessUnit: { id: string; slug: string; name: string } | null;
}

export interface PublishedModule {
  id: string;
  order: number;
  avatarId: string;
  steps: { id: string; order: number; topic: string; avatarId: string | null }[];
}

export interface UnitRepresentative {
  slug: string;
  representativeAvatarId: string | null;
}

/** Values HR has not filled in yet. */
const UNSET = new Set(['', 'not set', 'n/a', 'na', '-']);
const clean = (value: string): string | null => {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return UNSET.has(trimmed.toLowerCase()) ? null : trimmed;
};

export function normalizeContext(user: LearnerRecord): LearnerContext {
  return {
    userId: user.id,
    employeeId: user.employeeId ? user.employeeId.trim() : null,
    firstName: user.firstName.trim(),
    lastName: user.lastName.trim(),
    email: user.email.trim().toLowerCase(),
    department: clean(user.department),
    location: clean(user.location),
    joiningDate: user.joiningDate.toISOString().slice(0, 10),
    businessUnit: user.businessUnit,
  };
}

/** Codes that make a learner ineligible, or pending until someone acts. */
const INELIGIBLE_CODES = new Set(['NOT_A_CANDIDATE', 'ACCOUNT_BLOCKED']);
const PENDING_CODES = new Set(['MISSING_EMPLOYEE_ID', 'NO_PUBLISHED_CONTENT']);

/**
 * Eligibility rules. Advisory codes (e.g. NO_BUSINESS_UNIT) are reported but do not stop
 * the induction: the learner simply sees every unit in the default order.
 */
export function evaluateEligibility(input: {
  context: LearnerContext;
  role: Role;
  isActive: boolean;
  publishedModules: number;
}): { eligibility: Eligibility; reasons: string[] } {
  const reasons: string[] = [];
  if (input.role !== 'LEARNER') reasons.push('NOT_A_CANDIDATE');
  if (!input.isActive) reasons.push('ACCOUNT_BLOCKED');
  if (!input.context.employeeId) reasons.push('MISSING_EMPLOYEE_ID');
  if (input.publishedModules === 0) reasons.push('NO_PUBLISHED_CONTENT');
  if (!input.context.businessUnit) reasons.push('NO_BUSINESS_UNIT');

  const eligibility: Eligibility = reasons.some((r) => INELIGIBLE_CODES.has(r))
    ? 'INELIGIBLE'
    : reasons.some((r) => PENDING_CODES.has(r))
      ? 'PENDING'
      : 'ELIGIBLE';
  return { eligibility, reasons };
}

/** Every published module, in play order. */
export function selectModules(modules: readonly PublishedModule[]): string[] {
  return [...modules].sort((a, b) => a.order - b.order).map((m) => m.id);
}

/**
 * Which presenter delivers each topic. A business-unit topic (`bu-<slug>`) goes to that
 * unit's representative when one is set; otherwise a step's own presenter, then the module's.
 * Within a module, the learner's own unit comes first, as the player plays it.
 */
export function routeTopics(
  modules: readonly PublishedModule[],
  units: readonly UnitRepresentative[],
  ownUnitSlug: string | null,
): TopicRouteDto[] {
  // Same rules as the player: SP4's presenterFor and the learner's own unit first.
  const reps = new Map(units.map((u) => [u.slug, u.representativeAvatarId]));
  const routes: TopicRouteDto[] = [];
  for (const module of [...modules].sort((a, b) => a.order - b.order)) {
    const seen = new Set<string>();
    for (const step of orderStepsForUser(module.steps, ownUnitSlug)) {
      if (seen.has(step.topic)) continue;
      seen.add(step.topic);
      const avatarId = presenterFor(step, module.avatarId, reps);
      const source: RouteSource =
        step.topic.startsWith(BUSINESS_UNIT_TOPIC_PREFIX) &&
        reps.get(step.topic.slice(BUSINESS_UNIT_TOPIC_PREFIX.length))
          ? 'UNIT_REPRESENTATIVE'
          : step.avatarId
            ? 'STEP_PRESENTER'
            : 'MODULE_PRESENTER';
      routes.push({ moduleId: module.id, topic: step.topic, avatarId, source });
    }
  }
  return routes;
}

/** Stable hash of everything SP1 decided from, to recognise a replay of the same event. */
export function inputHash(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The enrollment event a candidate's invitation raises; re-evaluations reuse it. */
export const enrollmentEventIdFor = (userId: string): string => `enroll-${userId}`;

/**
 * Idempotent upsert decision: the same event with the same input changes nothing; a new
 * event, or the same event with changed input (e.g. HR set the business unit), updates.
 */
export function upsertDecision(
  existing: { enrollmentEventId: string; inputHash: string } | null,
  incoming: { enrollmentEventId: string; inputHash: string },
): 'CREATE' | 'UPDATE' | 'UNCHANGED' {
  if (!existing) return 'CREATE';
  return existing.enrollmentEventId === incoming.enrollmentEventId &&
    existing.inputHash === incoming.inputHash
    ? 'UNCHANGED'
    : 'UPDATE';
}
