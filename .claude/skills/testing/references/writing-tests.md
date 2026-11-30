# Writing tests in this repo

Vitest 3, default config (Node environment, no jsdom). Tests live next to the code: `foo.logic.ts` -> `foo.logic.test.ts`. Every workspace runs `vitest run --passWithNoTests`.

## Rules

- **Test pure logic, not frameworks.** Put the decision in a `*.logic.ts` function (no Prisma, no Nest, no React) and call it from the service/controller. Existing examples: `learner/quiz.logic.ts`, `learner/progress.logic.ts`, `admin/workflow.logic.ts`, `audit/audit.logic.ts`, `agents/*.logic.ts`, `character3d/*.logic.ts`.
- **No database, no network, no real clock dependence.** Pass data in; for persistence, define a small store interface and use an in-memory fake (see `memoryStore` in `learner/quiz.logic.test.ts`). Use `vi.useFakeTimers()` / `vi.setSystemTime()` for time rules and restore in `afterEach`.
- **Import Vitest explicitly:** `import { describe, expect, it, vi } from 'vitest';` (globals are off).
- **Synthetic data only:** `@example.com` emails, invented names. Never real employee data, real secrets or values from `.env`.
- **One behaviour per `it`, named as the rule:** `'attempt 2, wrong -> REVEAL'`. Cover each branch, each boundary (0, 1, max, max+1), and the refusal path (e.g. a third quiz attempt).
- **Deterministic:** no `Math.random` without seeding or injection; no order dependence between tests.
- **Spec-driven:** when a rule comes from `docs/SPEC.md`, name the section in the `describe` (e.g. `'evaluateAttempt (spec section 8 answer logic)'`).

## Patterns by area

| Area | How to test |
|---|---|
| Role access (API) | `auth/auth.guards.test.ts`: `canReach(Controller, 'method', role)` runs the real `RolesGuard` against the real `@Roles` metadata. A new or changed route gets a row here (and in `MATRIX` in `scripts/smoke.mjs`). |
| Quiz, progress, review workflow | Call the logic function with plain objects; assert the returned result and that the store was (or was not) written. |
| Audit | New action: assert `categoryOf` and `summarize` in `audit/audit.logic.test.ts`, and that `details` contain no passwords, tokens or links. |
| Agents | Test the `*.logic.ts` rules (validation, risk, manifest hash, integrity). `Orchestrator.run` must never throw: assert it returns an error result. Telemetry `details` go through `safeDetails`: assert names/emails are dropped. |
| Credentials | `auth/secret-box.test.ts`, `password.ts`: round-trip, wrong key fails, tamper fails. Never assert on a real key. |
| Character engine (web) | `character/*` and `character3d/*` are pure TS: build a pose/clip, step time, assert numbers with `toBeCloseTo`. Three.js runs headless (see `character3d/controller.runtime.test.ts`). |
| Shared schemas | Zod: `Schema.safeParse(good).success === true`, and each invalid shape fails. |

## Shared enums

Enums exist in `packages/shared/src/base.ts` and `apps/api/prisma/schema.prisma`. If a test enumerates them, a mismatch is a real bug: fix both files, don't adjust the test.

## Done means

`node .claude/skills/testing/scripts/check.mjs --changed` passes, the new test fails if you revert the fix (check this once for bug-fix tests), and no test was skipped (`it.skip`, `it.only`) in the final diff.
