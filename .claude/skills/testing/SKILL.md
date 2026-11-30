---
name: testing
description: Test the induction platform - run the quality gate (typecheck, lint, Vitest unit tests) on everything or only on changed files, smoke-test the running API (health, per-role sign-in, role/route matrix, portal separation, sign-out), and write new unit tests that follow this repo's conventions. Use whenever the user asks to test, verify, check, validate or "make sure it works", asks whether tests pass, wants tests written or fixed, or before declaring any code change done, even if they never say "skill".
---

# Testing

Three layers, cheapest first. Stop and fix at the first layer that fails.

| Layer | Command (repo root) | Needs | Time |
|---|---|---|---|
| 1. Gate, changed files | `node .claude/skills/testing/scripts/check.mjs --changed` | nothing running | ~10-30 s |
| 2. Gate, full | `node .claude/skills/testing/scripts/check.mjs` | nothing running | ~45 s |
| 3. Live API smoke | `node .claude/skills/testing/scripts/smoke.mjs` | `npm run dev`, seeded DB | ~3 s |

## check.mjs (quality gate)

Builds `@induction/shared` once, then runs typecheck (api, web), ESLint and Vitest, and prints a pass/FAIL summary. Exit 0 = all passed, 1 = a step failed, 2 = bad arguments.

| Option | Effect |
|---|---|
| `--changed` | Only workspaces touched by uncommitted + untracked files. Tests use `vitest related`, so only tests that import a changed file run. |
| `--base=main` | `--changed` plus commits since `main`. |
| `--files=a.ts,b.tsx` | Same as `--changed` but for exactly these files. |
| `--only=test` / `lint` / `typecheck` | Any comma list of those steps. |
| `--bail` | Stop at the first failing step. |

Scope rules: a change under `packages/shared` or any root config (`package.json`, lockfile, `eslint.config.mjs`, `tsconfig*`) runs everything; `docs/`, `assets/`, `.claude/`, `*.md`, `.env*` are ignored.

## smoke.mjs (running API)

Read-only checks against `http://localhost:3000/api/v1` (override with `--api=<url>`):
- `/health` ok, database up, seeded data present
- anonymous requests get 401
- each role (Admin, HR, Legal, Candidate) signs in through `POST /auth/dev-login` on its own portal (`x-portal`), `/auth/me` has the right role, and representative routes return 200/403 per `@Roles`
- signing in on the other portal is refused (401); sign-out ends the session

Exit 2 means the API is not running: start `npm run dev` (in the background) and retry. Role checks are skipped when dev sign-in is off (`AUTH_PROVIDER` is not `dev`). When you add or change `@Roles` on a route, update `MATRIX` in `smoke.mjs` and the guard tests together.

## Workflow

1. **After any code change:** run layer 1. Read the failing step's output above the summary, fix the cause, re-run.
2. **Before saying a task is done:** run layer 2. If the change touches auth, roles, routes, sessions or the API wiring, also run layer 3.
3. **UI changes:** tests do not render React. Say so, and use the `run` skill or `/induction?speed=20` (dev, plays silently at 20x) to check the player by hand.
4. **Report honestly:** quote the summary table. Never call a skipped or failing step a pass; never weaken or delete a test to make it green - fix the code, or explain why the test itself was wrong.

## Writing tests

Read [references/writing-tests.md](references/writing-tests.md) before adding or changing tests. Short version: put pure rules in a `*.logic.ts` file, test it in a sibling `*.test.ts` with Vitest, fake stores in memory, no database, no network, synthetic `@example.com` data only.

## Troubleshooting

| Symptom | Fix |
|---|---|
| API typecheck fails on Prisma types after a schema change | Stop the API, `npm run db:generate`, re-run. |
| API tests can't find `@induction/shared` exports | The gate builds shared first; if running Vitest by hand, `npm run build -w @induction/shared`. |
| Smoke: "seeded data present" fails, or a role has no demo account | `npm run db:seed` (wipes content and synthetic users; ask first). |
| EPERM on `query_engine` during generate | The API dev server holds the file; stop it first. |

Never print, log or paste values from `.env`, cookies, passwords or invite links in test output or reports.
