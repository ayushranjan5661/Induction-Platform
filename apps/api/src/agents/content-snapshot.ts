import type { Prisma, PrismaClient } from '@prisma/client';
import { toSegments } from '../common/mappers';
import { buildManifest, manifestHash, type Manifest } from './governance.logic';
import type { ValidationModule } from './validation.logic';

/** A Prisma client or an interactive transaction. */
export type Db = PrismaClient | Prisma.TransactionClient;

const moduleInclude = {
  steps: { orderBy: { order: 'asc' } },
  questions: { where: { status: { not: 'ARCHIVED' } }, include: { options: true } },
} satisfies Prisma.ModuleInclude;

export type ModuleWithContent = Prisma.ModuleGetPayload<{ include: typeof moduleInclude }>;

export async function loadModuleContent(
  db: Db,
  moduleId: string,
): Promise<ModuleWithContent | null> {
  return db.module.findUnique({ where: { id: moduleId }, include: moduleInclude });
}

export function toValidationModule(m: ModuleWithContent): ValidationModule {
  return {
    id: m.id,
    requiresAcknowledgment: m.requiresAcknowledgment,
    steps: m.steps.map((s) => ({
      id: s.id,
      order: s.order,
      type: s.type,
      title: s.title,
      topic: s.topic,
      avatarId: s.avatarId,
      segments: toSegments(s.segments),
      ackText: s.ackText,
      questionPoolTopic: s.questionPoolTopic,
    })),
    questions: m.questions.map(toValidationQuestion),
  };
}

/** A question as the validation suite sees it. */
export function toValidationQuestion(
  q: ModuleWithContent['questions'][number],
): ValidationModule['questions'][number] {
  return {
    id: q.id,
    topic: q.topic,
    status: q.status,
    text: q.text,
    hint: q.hint,
    explanation: q.explanation,
    correctOptions: q.options.filter((o) => o.isCorrect).length,
  };
}

/** A person's display name. */
export const fullName = (u: { firstName: string; lastName: string }): string =>
  `${u.firstName} ${u.lastName}`.trim();

/** Display names of the given users, for lookups by id (null for unknown or missing ids). */
export async function namesById(
  db: Db,
  ids: readonly (string | null)[],
): Promise<(id: string | null) => string | null> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const users = wanted.length
    ? await db.user.findMany({
        where: { id: { in: wanted } },
        select: { id: true, firstName: true, lastName: true },
      })
    : [];
  const names = new Map(users.map((u) => [u.id, fullName(u)]));
  return (id) => (id ? (names.get(id) ?? null) : null);
}

/** Titles of the given modules, by id. */
export async function titlesById(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  const rows = await db.module.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, title: true },
  });
  return new Map(rows.map((m) => [m.id, m.title]));
}

/** Legal review applies to policy modules and any module with an acknowledgment step. */
export const needsLegal = (m: { requiresAcknowledgment: boolean; steps: { type: string }[] }) =>
  m.requiresAcknowledgment || m.steps.some((s) => s.type === 'ACKNOWLEDGMENT');

type ManifestSource = Pick<
  ModuleWithContent,
  'id' | 'slug' | 'title' | 'description' | 'avatarId' | 'requiresAcknowledgment' | 'version'
> & {
  steps: Pick<
    ModuleWithContent['steps'][number],
    | 'id'
    | 'order'
    | 'type'
    | 'title'
    | 'topic'
    | 'avatarId'
    | 'emotion'
    | 'segments'
    | 'ackText'
    | 'questionPoolTopic'
  >[];
};

/** The manifest of a module as stored now, and its hash (what the registry keeps). */
export function manifestOf(m: ManifestSource): { manifest: Manifest; hash: string } {
  const manifest = buildManifest(
    m,
    m.steps.map((s) => ({ ...s, segments: toSegments(s.segments) })),
  );
  return { manifest, hash: manifestHash(manifest) };
}

export async function knownAvatarIds(db: Db): Promise<Set<string>> {
  return new Set((await db.avatar.findMany({ select: { id: true } })).map((a) => a.id));
}
