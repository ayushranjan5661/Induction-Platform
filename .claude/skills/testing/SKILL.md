---
name: testing
description: Test the induction platform end to end - quality gate (typecheck, lint, Vitest), live API smoke (health, per-role sign-in, role/route matrix, portal separation), a full candidate journey through the API (HR invite, invite sign-in, every step, quiz HINT/REVEAL, acknowledgments, completion, feedback, access switch-off, clean-up), and a browser UI smoke of both web apps and the 3D presenter. Also writes new unit tests in this repo's conventions. Use whenever the user asks to test, verify, check, validate, "run e2e", "make sure it works", asks whether tests pass, wants tests written or fixed, or before declaring any code change done, even if they never say "skill".
---

# Testing

Five layers, cheapest first. Stop and fix at the first layer that fails.

| Layer | Command (repo root) | Needs | Writes data | Time |
|---|---|---|---|---|
| 1. Gate, changed files | `node .claude/skills/testing/scripts/check.mjs --changed` | nothing running | no | 10-30 s |
| 2. Gate, full | `node .claude/skills/testing/scripts/check.mjs` | nothing running | no | ~45 s |
| 3. API smoke | `node .claude/skills/testing/scripts/smoke.mjs` | `npm run dev`, seeded DB | audit rows only | ~3 s |
| 4. Candidate journey (e2e) | `node .claude/skills/testing/scripts/e2e.mjs` | same | yes, then deletes it | ~20 s |
| 5. UI smoke (browser) | `python .claude/skills/testing/scripts/ui_smoke.py` | same + Playwright (Python) | audit rows only | ~1-2 min |
| Build | `npm run build` | nothing running | no | ~1 min |

"Test end to end" means all of them: 2, 3, 4, 5 and the build. Run 2 and 3 in parallel; 4 and 5 after 3 passes.

## When to run what

1. **After any code change:** layer 1. Read the failing step's output above the summary, fix the cause, re-run.
2. **Before saying a task is done:** layer 2.
3. **Auth, roles, routes, sessions, API wiring:** add layer 3.
4. **Learner flow, quiz, acknowledgments, progress, agents SP1/SP4/SP5, HR access, content seed:** add layer 4.
5. **Any web change (pages, routing, guards, presenter):** add layer 5. Tests don't render React; this does. For a look at the player itself, `/induction?speed=20` (dev) plays silently at 20x.
6. **Presenter appearance or motion:** use the `presenter-avatars` skill (consistency check + screenshots).

If the API is down (exit 2), start `npm run dev` in the background and retry; don't report it as a failure.

## check.mjs (quality gate)

Builds `@induction/shared` once, then typecheck (api, web), ESLint and Vitest; prints a summary. Exit 0 pass, 1 a step failed, 2 bad arguments.

| Option | Effect |
|---|---|
| `--changed` | Only workspaces touched by uncommitted + untracked files; tests use `vitest related`. |
| `--base=main` | `--changed` plus commits since `main`. |
| `--files=a.ts,b.tsx` | Exactly these files. |
| `--only=test` / `lint` / `typecheck` | Any comma list of those steps. |
| `--bail` | Stop at the first failing step. |

A change under `packages/shared` or any root config runs everything; `docs/`, `assets/`, `.claude/`, `*.md`, `.env*` are ignored.

## smoke.mjs (API, read-only)

`/health`, database, seeded data; anonymous 401s; each role signs in through `POST /auth/dev-login` on its own portal, `/auth/me` role, representative routes 200/403 per `@Roles` (`MATRIX`); the other portal refuses (401); sign-out ends the session. Role checks are skipped when `AUTH_PROVIDER` is not `dev`. When you add or change `@Roles`, update `MATRIX` and `auth/auth.guards.test.ts` together.

## e2e.mjs (candidate journey, writes then cleans up)

1. HR (demo account) invites `e2e-<time>@example.com`.
2. The candidate opens the link: `invite/check`, then `POST /auth/invite` on the candidate portal (and the staff portal must refuse it).
3. Plays every module and step in order: questions are answered wrong first so HINT and REVEAL run; checks the correct option is never sent before a question settles and that progress is refused (409) while a question or acknowledgment is pending; confirms every acknowledgment.
4. Feedback, summary (COMPLETED, all modules), one policy-chat question.
5. HR turns access off: steps and chatbot return 403.
6. HR deletes the candidate (`--keep` leaves it).

Options: `--keep`, `--no-chat` (skip the chatbot; with Azure OpenAI configured it sends one question to the model), `--api=<url>`.

Reading failures: a **403 on steps** mid-run usually means published content no longer matches its registered manifest (SP4): content was edited without submit/approve/publish. **409 on progress** after answering means the quiz or acknowledgment rule changed. Never "fix" these by editing the script's expectations; find the cause.

## ui_smoke.py (browser, both apps)

Real Chromium per role (Admin, HR, Legal, Candidate): dev sign-in from the page (with the tab's `x-session` id), visits every screen in `ROUTES`, fails on a bounce to sign-in, an uncaught JS error, an API 5xx, a blank page, or a missing `<canvas>` on presenter pages; then `/dev/toon3d` draws a presenter. Console errors and 404s are printed as `warn`.

Options: `--only=ADMIN,HR_ADMIN,LEGAL_REVIEWER,LEARNER,LAB`, `--out <dir>` (screenshots), `--headed`, `--staff/--candidate/--api` URLs. Add a new screen to `ROUTES` when you add a route in `apps/web/src/main.tsx`.

Expected warning: `404 /avatars3d/manifest.json` (realistic models are optional and not shipped).

## This machine (Windows)

- **Python:** `python`, not `python3`. Setup once: `python -m pip install playwright pillow` and `python -m playwright install chromium`.
- **`localhost` from Python script files fails** (`getaddrinfo failed`); use `127.0.0.1` for API calls (the default). Chromium resolves `localhost` itself, so the web URLs keep it.
- **Screenshot writes** from Python scripts can be refused by endpoint security (`PermissionError`). The script then turns screenshots off and still runs every check. Don't work around the policy; ask the user to run it from their terminal if they want the pictures.
- Long multi-file shell heredocs fail to parse here; write files with the file tools.

## Reporting

Quote each layer's summary (pass counts, FAIL lines). Never call a skipped or failing step a pass. Never weaken or delete a test or a check to make it green: fix the code, or explain why the check itself was wrong. Say what was not covered (for example: audio, lip-sync and animation quality are judged by eye).

## Writing tests

Read [references/writing-tests.md](references/writing-tests.md) before adding or changing unit tests. Short version: pure rules in `*.logic.ts`, a sibling `*.test.ts` with Vitest, in-memory fakes, no database, no network, synthetic `@example.com` data.

## Troubleshooting

| Symptom | Fix |
|---|---|
| API typecheck fails on Prisma types after a schema change | Stop the API, `npm run db:generate`, re-run. |
| API tests can't find `@induction/shared` exports | The gate builds shared first; by hand: `npm run build -w @induction/shared`. |
| "seeded data present" fails, or no demo account for a role | `npm run db:seed` (wipes content and synthetic users; ask first). |
| EPERM on `query_engine` during generate | The API dev server holds the file; stop it first. |
| e2e leaves a candidate behind after a crash | Delete `e2e-*@example.com` on HR > Candidates. |

Never print, log or paste values from `.env`, cookies, passwords or invite links in test output or reports.
