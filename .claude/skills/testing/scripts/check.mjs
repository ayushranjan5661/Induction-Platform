#!/usr/bin/env node
/**
 * Quality gate for the induction platform: typecheck, lint and unit tests.
 *
 *   node .claude/skills/testing/scripts/check.mjs                 full gate (what CI would run)
 *   node .claude/skills/testing/scripts/check.mjs --changed       only what the working tree touches
 *   node .claude/skills/testing/scripts/check.mjs --changed --base=main   ...plus commits since main
 *   node .claude/skills/testing/scripts/check.mjs --files=apps/api/src/learner/quiz.logic.ts   just these files
 *   node .claude/skills/testing/scripts/check.mjs --only=test,lint
 *   node .claude/skills/testing/scripts/check.mjs --bail          stop at the first failing step
 *
 * Runs every selected step even after a failure (unless --bail) and ends with a summary.
 * Exit code: 0 all passed, 1 a step failed, 2 bad arguments or environment.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const WORKSPACES = [
  { name: 'shared', pkg: '@induction/shared', dir: 'packages/shared', typecheck: false },
  { name: 'api', pkg: '@induction/api', dir: 'apps/api', typecheck: true },
  { name: 'web', pkg: '@induction/web', dir: 'apps/web', typecheck: true },
];
const STEPS = ['typecheck', 'lint', 'test'];
const CODE = /\.(c|m)?[jt]sx?$/;
/** Changes here never affect a gate. */
const IGNORED = /^(docs|assets|\.claude|\.vscode)\/|\.md$|^\.env|^\.gitignore$/;

// ---------- arguments ----------
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) =>
  args
    .find((a) => a.startsWith(`--${name}=`))
    ?.split('=')
    .slice(1)
    .join('=');
const known = /^--(changed|bail|help|only=.+|base=.+|files=.+)$/;
const unknown = args.filter((a) => !known.test(a));
if (flag('help') || unknown.length) {
  if (unknown.length) console.error(`Unknown argument(s): ${unknown.join(' ')}`);
  console.log(
    'Usage: check.mjs [--changed] [--base=<ref>] [--files=a,b] [--only=typecheck,lint,test] [--bail]',
  );
  process.exit(unknown.length ? 2 : 0);
}
const only =
  option('only')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? STEPS;
const badStep = only.find((s) => !STEPS.includes(s));
if (badStep) {
  console.error(`--only accepts ${STEPS.join(', ')}; got "${badStep}"`);
  process.exit(2);
}
const base = option('base');
const explicitFiles = option('files')
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const changedMode = flag('changed') || Boolean(base) || Boolean(explicitFiles);

// ---------- helpers ----------
const rel = (p) => p.replaceAll('\\', '/');
const binOf = (pkg, bin) => {
  const req = createRequire(join(ROOT, 'package.json'));
  const manifest = req.resolve(`${pkg}/package.json`);
  const entry = typeof req(manifest).bin === 'string' ? req(manifest).bin : req(manifest).bin[bin];
  return join(dirname(manifest), entry);
};

/** Runs a node CLI directly (no shell), so paths with spaces are safe on Windows. */
function runNode(script, cliArgs, cwd = ROOT) {
  return spawnSync(process.execPath, [script, ...cliArgs], { cwd, stdio: 'inherit' }).status ?? 1;
}
/** npm needs a shell on Windows (npm.cmd); only fixed, trusted arguments go through here. */
function runNpm(cliArgs) {
  return spawnSync('npm', cliArgs, { cwd: ROOT, stdio: 'inherit', shell: true }).status ?? 1;
}

function git(cliArgs) {
  const r = spawnSync('git', cliArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`git ${cliArgs.join(' ')} failed:\n${r.stderr}`);
    process.exit(2);
  }
  return r.stdout;
}

/** --files as given, or changed paths: working tree + index + untracked, plus commits since --base. Deleted files dropped. */
function changedFiles() {
  if (explicitFiles) {
    const files = explicitFiles.map((f) => rel(relative(ROOT, resolve(process.cwd(), f))));
    const missing = files.filter((f) => !existsSync(join(ROOT, f)));
    if (missing.length) {
      console.error(`--files: not found: ${missing.join(', ')}`);
      process.exit(2);
    }
    return files.filter((f) => !IGNORED.test(f));
  }
  const files = new Set();
  const entries = git(['status', '--porcelain=v1', '-z', '-uall']).split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.length < 4) continue;
    files.add(entry.slice(3));
    if (entry[0] === 'R' || entry[0] === 'C') i++; // next entry is the original path
  }
  if (base) {
    for (const f of git(['diff', '--name-only', '-z', `${base}...HEAD`]).split('\0'))
      if (f) files.add(f);
  }
  return [...files].map(rel).filter((f) => existsSync(join(ROOT, f)) && !IGNORED.test(f));
}

// ---------- plan ----------
let plan; // { full: boolean, workspaces: Map<name, string[] changed code files>, lintFiles }
if (!changedMode) {
  plan = { full: true, workspaces: new Map(WORKSPACES.map((w) => [w.name, []])), lintFiles: null };
} else {
  const files = changedFiles();
  const byWs = new Map();
  let global = false;
  for (const f of files) {
    const ws = WORKSPACES.find((w) => f.startsWith(`${w.dir}/`));
    if (!ws) {
      global = true; // root config (package.json, eslint, tsconfig, lockfile...) affects everything
      continue;
    }
    if (!byWs.has(ws.name)) byWs.set(ws.name, []);
    byWs.get(ws.name).push(f);
  }
  // Shared is consumed by api (dist) and web (source alias): a change there re-checks both fully.
  if (global || byWs.has('shared')) {
    plan = {
      full: true,
      workspaces: new Map(WORKSPACES.map((w) => [w.name, []])),
      lintFiles: null,
    };
    if (!global) plan.lintFiles = files.filter((f) => CODE.test(f));
  } else {
    plan = { full: false, workspaces: byWs, lintFiles: files.filter((f) => CODE.test(f)) };
  }
  console.log(
    files.length
      ? `Changed files: ${files.length}  ->  ${plan.full ? 'full run' : `workspaces: ${[...byWs.keys()].join(', ')}`}`
      : 'No changed source files.',
  );
  if (files.some((f) => f.endsWith('schema.prisma')))
    console.log(
      'Note: schema.prisma changed. Run `npm run db:generate` (stop the API first on Windows) if typecheck fails on Prisma types.',
    );
  if (!files.length) process.exit(0);
}

// ---------- steps ----------
const results = [];
function step(label, fn) {
  const started = Date.now();
  console.log(`\n=== ${label} ===`);
  const code = fn();
  const outcome = code === null ? 'skip' : code === 0 ? 'pass' : 'FAIL';
  results.push({ label, outcome, secs: ((Date.now() - started) / 1000).toFixed(1) });
  if (outcome === 'FAIL' && flag('bail')) finish();
}

function finish() {
  console.log('\n=== Summary ===');
  for (const r of results)
    console.log(`  ${r.outcome.padEnd(4)}  ${r.label.padEnd(28)} ${r.secs}s`);
  const failed = results.filter((r) => r.outcome === 'FAIL');
  console.log(failed.length ? `\n${failed.length} step(s) failed.` : '\nAll steps passed.');
  process.exit(failed.length ? 1 : 0);
}

const wsSelected = (name) => plan.workspaces.has(name);
const needsSharedBuild = only.includes('typecheck') || (only.includes('test') && wsSelected('api'));

if (needsSharedBuild)
  step('build shared', () => runNpm(['run', 'build', '-w', '@induction/shared']));

if (only.includes('typecheck')) {
  for (const ws of WORKSPACES.filter((w) => w.typecheck && wsSelected(w.name)))
    step(`typecheck ${ws.name}`, () => runNpm(['run', 'typecheck', '-w', ws.pkg]));
}

if (only.includes('lint')) {
  const eslint = binOf('eslint', 'eslint');
  if (plan.lintFiles === null) step('lint (all)', () => runNode(eslint, ['.']));
  else if (plan.lintFiles.length)
    step(`lint (${plan.lintFiles.length} files)`, () =>
      runNode(eslint, ['--no-warn-ignored', ...plan.lintFiles]),
    );
}

if (only.includes('test')) {
  const vitest = binOf('vitest', 'vitest');
  for (const ws of WORKSPACES.filter((w) => wsSelected(w.name))) {
    const cwd = join(ROOT, ws.dir);
    const code = plan.workspaces.get(ws.name).filter((f) => CODE.test(f));
    if (plan.full)
      step(`test ${ws.name}`, () => runNode(vitest, ['run', '--passWithNoTests'], cwd));
    else if (code.length)
      step(`test ${ws.name} (related)`, () =>
        runNode(
          vitest,
          ['related', '--run', '--passWithNoTests', ...code.map((f) => join(ROOT, f))],
          cwd,
        ),
      );
  }
}

finish();
