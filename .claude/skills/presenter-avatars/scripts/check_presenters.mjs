#!/usr/bin/env node
/**
 * Consistency check for the induction presenters: every place a character, emotion, gesture or
 * segment action must be registered, compared against the shared source of truth.
 *
 *   node .claude/skills/presenter-avatars/scripts/check_presenters.mjs
 *
 * Why: several of these maps are `Record<string, ...>` or live in Prisma, so TypeScript does not
 * catch a missing entry; the presenter then silently falls back (no gesture, neutral face,
 * missing artwork) or the database refuses the value.
 *
 * Text-based (reads source files, runs nothing). Exit 0 consistent, 1 mismatches found.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** Body of `<name> ... = {` / `[` up to its matching bracket. */
function block(src, name, file) {
  const decl = new RegExp(`\\b(?:const|let)\\s+${name}\\b[^\\n]*?=\\s*(?=[\\[{])|\\benum ${name}\\s*(?=\\{)`);
  const m = decl.exec(src);
  if (!m) throw new Error(`${name} not found in ${file}`);
  // The bracket right after `=` (skips `{`/`[` inside a type annotation such as Record<X, { a }>).
  const open = m.index + m[0].length;
  const pair = { '[': ']', '{': '}' }[src[open]];
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === src[open]) depth++;
    else if (src[i] === pair && --depth === 0) return src.slice(open + 1, i);
  }
  throw new Error(`unbalanced ${name} in ${file}`);
}
/** Top-level keys of an object literal body (depth 0 only). */
function keys(body) {
  const out = [];
  let depth = 0;
  for (const line of body.split('\n')) {
    if (depth === 0) {
      const m = line.match(/^\s*['"]?([A-Za-z0-9_-]+)['"]?\s*:/);
      if (m) out.push(m[1]);
    }
    for (const ch of line) {
      if ('{[('.includes(ch)) depth++;
      else if ('}])'.includes(ch)) depth--;
    }
  }
  return out;
}
const strings = (body) => [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const enumMembers = (body) =>
  body.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z_]+$/.test(l));

let problems = 0;
function compare(label, expected, actual, { allowExtra = false, except = [] } = {}) {
  const want = expected.filter((x) => !except.includes(x));
  const missing = want.filter((x) => !actual.includes(x));
  const extra = allowExtra ? [] : actual.filter((x) => !expected.includes(x));
  if (!missing.length && !extra.length) return console.log(`  pass  ${label} (${want.length})`);
  problems++;
  console.log(`  FAIL  ${label}`);
  if (missing.length) console.log(`          missing: ${missing.join(', ')}`);
  if (extra.length) console.log(`          not in the shared list: ${extra.join(', ')}`);
}

const base = read('packages/shared/src/base.ts');
const contracts = read('packages/shared/src/contracts.ts');
const prisma = read('apps/api/prisma/schema.prisma');
const expressions = read('apps/web/src/character/anim/clips/expressions.ts');
const gestures2d = read('apps/web/src/character/anim/clips/gestures.ts');
const narrator = read('apps/web/src/speech/narrator.ts');
const poses = read('apps/web/src/toon3d/poses.logic.ts');
const looks = read('apps/web/src/toon3d/looks.ts');
const conversation = read('apps/web/src/speech/conversation.ts');
const seed = read('apps/api/src/content/seed-content.ts');

const EMOTIONS = strings(block(base, 'EMOTIONS', 'base.ts'));
const GESTURES = strings(block(base, 'GESTURES', 'base.ts'));
const ACTIONS = strings(block(base, 'SEGMENT_ACTIONS', 'base.ts'));
const CHARACTERS = [...block(contracts, 'CHARACTERS', 'contracts.ts').matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);

console.log('Emotions (packages/shared/src/base.ts EMOTIONS)');
compare('Prisma enum Emotion', EMOTIONS, enumMembers(block(prisma, 'Emotion', 'schema.prisma')));
compare('2D face: EMOTION_TO_EXPRESSION', EMOTIONS, keys(block(expressions, 'EMOTION_TO_EXPRESSION', 'expressions.ts')));
compare('voice: EMOTION_VOICE (narrator.ts)', EMOTIONS, keys(block(narrator, 'EMOTION_VOICE', 'narrator.ts')));
compare('3D face: EMOTION_FACE (poses.logic.ts)', EMOTIONS, keys(block(poses, 'EMOTION_FACE', 'poses.logic.ts')));

console.log('\nGestures (base.ts GESTURES)');
compare('Prisma enum Gesture', GESTURES, enumMembers(block(prisma, 'Gesture', 'schema.prisma')));
compare('2D clip: GESTURE_TO_CLIP', GESTURES, keys(block(gestures2d, 'GESTURE_TO_CLIP', 'gestures.ts')), { except: ['NONE'] });
// GESTURES_3D also holds lower-case aliases (applaud, think) used by actions: extra keys are fine.
compare('3D pose: GESTURES_3D', GESTURES, keys(block(poses, 'GESTURES_3D', 'poses.logic.ts')), { except: ['NONE'], allowExtra: true });

console.log('\nSegment actions (base.ts SEGMENT_ACTIONS)');
compare('ACTION_TO_CLIPS (speech/conversation.ts)', ACTIONS, keys(block(conversation, 'ACTION_TO_CLIPS', 'conversation.ts')), { except: ['NONE'] });

console.log('\nCharacters (contracts.ts CHARACTERS)');
const svgDir = 'apps/web/src/character/sprites/svg';
const svgs = existsSync(join(ROOT, svgDir))
  ? readdirSync(join(ROOT, svgDir)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4))
  : [];
compare(`2D artwork: ${svgDir}/<id>.svg`, CHARACTERS, svgs);
compare('3D look: CHARACTER_LOOKS (toon3d/looks.ts)', CHARACTERS, keys(block(looks, 'CHARACTER_LOOKS', 'looks.ts')));
const used = [...new Set([...seed.matchAll(/character:\s*'([^']+)'/g)].map((m) => m[1]))];
compare('seed presenters use known characters (seed-content.ts)', used, CHARACTERS, { allowExtra: true });

console.log(problems ? `\n${problems} mismatch(es). Fix the listed files (see SKILL.md "Where things must be registered").` : '\nAll presenter registries are consistent.');
process.exit(problems ? 1 : 0);
