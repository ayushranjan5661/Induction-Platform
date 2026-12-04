#!/usr/bin/env node
/**
 * End-to-end candidate journey against a running API (`npm run dev`, seeded DB, AUTH_PROVIDER=dev).
 *
 *   node .claude/skills/testing/scripts/e2e.mjs
 *   node .claude/skills/testing/scripts/e2e.mjs --keep          # leave the test candidate in place
 *   node .claude/skills/testing/scripts/e2e.mjs --no-chat       # skip the policy chatbot call (it may call Azure OpenAI)
 *   node .claude/skills/testing/scripts/e2e.mjs --api=http://localhost:3000/api/v1
 *
 * What it does (the same path a real candidate takes, through the HTTP API only):
 *   1. HR signs in (dev sign-in, staff portal) and invites a synthetic candidate (e2e-<time>@example.com).
 *   2. The candidate opens the invitation (invite/check, then invite sign-in on the candidate portal).
 *   3. Plays every module and step in order: answers each question (wrong options first, so the
 *      HINT/REVEAL path runs too), confirms every acknowledgment, posts progress.
 *      Checks on the way: the correct option is never sent before a question is settled,
 *      progress is refused (409) while a question is unanswered.
 *   4. Sends feedback, reads the summary (COMPLETED, all modules), optionally asks the chatbot.
 *   5. HR switches the candidate's induction access off -> the candidate gets 403 on steps.
 *   6. HR deletes the candidate (unless --keep), which removes their progress and answers.
 *
 * WRITES to the database (a candidate, progress, evidence, completion, audit rows), then cleans up.
 * Never prints passwords, invite links, tokens or cookies.
 * Exit code: 0 all passed, 1 a check failed, 2 API unreachable or dev sign-in off.
 */
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const has = (name) => process.argv.includes(`--${name}`);
const API = (arg('api') ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const KEEP = has('keep');
const CHAT = !has('no-chat');
const TIMEOUT_MS = 30_000;
const MAX_STEPS = 500;

let failures = 0;
const ok = (msg) => console.log(`  pass  ${msg}`);
const fail = (msg) => {
  failures++;
  console.log(`  FAIL  ${msg}`);
};
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));
const section = (title) => console.log(`\n${title}`);
const brief = (r) => (r.json?.message ? ` (${[].concat(r.json.message).join('; ')})` : '');

/** One simulated browser tab with its own cookie jar, on one portal. */
class Client {
  constructor(portal) {
    this.portal = portal;
    this.cookies = new Map();
  }
  async req(method, path, body) {
    const headers = { 'x-portal': this.portal, accept: 'application/json' };
    if (this.cookies.size)
      headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => {
        const [k, v = ''] = a.trim().split('=');
        const key = k.toLowerCase();
        return (
          (key === 'max-age' && Number(v) <= 0) || (key === 'expires' && Date.parse(v) < Date.now())
        );
      });
      if (!value || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json };
  }
}

/** Answers one question: wrong options first (exercises HINT/REVEAL), stops when settled. */
async function answer(cand, step) {
  const q = await cand.req('GET', `/steps/${step.id}/question`);
  if (q.status !== 200) return fail(`GET question for "${step.title}" -> ${q.status}${brief(q)}`);
  const question = q.json?.question;
  if (!question) return true; // empty pool: the step needs no answer
  if (!question.resolved && question.correctOptionId !== null) {
    fail(`question "${step.title}" leaks the correct option before it is settled`);
  }
  if (!question.resolved) {
    const early = await cand.req('POST', '/progress', { stepId: step.id });
    check(early.status === 409, `progress before answering "${step.title}" is refused -> 409`);
  }
  let tries = 0;
  let current = question;
  while (!current.resolved && tries < current.options.length) {
    const open = current.options.filter((o) => !current.disabledOptionIds.includes(o.id));
    // Try the last open option first so wrong answers happen; settle whatever comes back.
    const pick = open[open.length - 1];
    if (!pick) break;
    const r = await cand.req('POST', `/questions/${current.id}/attempts`, { optionId: pick.id });
    tries++;
    if (r.status !== 200) return fail(`attempt on "${step.title}" -> ${r.status}${brief(r)}`);
    const { result, correctOptionId } = r.json;
    if (result === 'HINT' && correctOptionId !== null) {
      fail(`HINT on "${step.title}" leaks the correct option`);
    }
    if (result === 'CORRECT' || result === 'REVEAL') {
      stats[result]++;
      if (result === 'REVEAL' && !correctOptionId) fail(`REVEAL on "${step.title}" has no answer`);
      return true;
    }
    stats.HINT++;
    const again = await cand.req('GET', `/steps/${step.id}/question`);
    current = again.json?.question ?? current;
  }
  return current.resolved || fail(`question "${step.title}" never settled after ${tries} tries`);
}

const stats = { steps: 0, modules: 0, CORRECT: 0, HINT: 0, REVEAL: 0, acks: 0 };

async function main() {
  console.log(`End-to-end candidate journey against ${API}`);
  try {
    const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(5000) });
    if (!h.ok) throw new Error(String(h.status));
  } catch {
    console.log('\nAPI not reachable. Start it with `npm run dev` and retry.');
    process.exit(2);
  }

  /* 1. HR invites a candidate ---------------------------------------------------------- */
  section('HR invites a candidate');
  const hr = new Client('staff');
  const users = await hr.req('GET', '/auth/dev-users');
  const hrEmail = users.json?.find?.((u) => u.role === 'HR_ADMIN')?.email;
  if (users.status !== 200 || !hrEmail) {
    console.log('  dev sign-in is off or no HR demo account (AUTH_PROVIDER=dev, `npm run db:seed`).');
    process.exit(2);
  }
  const hrLogin = await hr.req('POST', '/auth/dev-login', { email: hrEmail });
  check(hrLogin.status === 200, `HR dev sign-in -> ${hrLogin.status}`);
  const stamp = Date.now().toString(36);
  const created = await hr.req('POST', '/hr/candidates', {
    email: `e2e-${stamp}@example.com`,
    employeeId: `E2E-${stamp}`,
    firstName: 'Eetoo',
    lastName: 'Tester',
  });
  check(created.status === 201 || created.status === 200, `POST /hr/candidates -> ${created.status}${brief(created)}`);
  const candidateId = created.json?.userId;
  const token = created.json?.inviteUrl?.split('/').filter(Boolean).pop();
  check(Boolean(candidateId && token), 'credentials include a user id and an invitation link');
  if (!candidateId || !token) return;

  try {
    /* 2. Candidate opens the invitation ------------------------------------------------ */
    section('Candidate opens the invitation');
    const cand = new Client('candidate');
    const preview = await cand.req('POST', '/auth/invite/check', { token });
    check(preview.status === 200 && preview.json?.firstName === 'Eetoo', `invite/check -> ${preview.status}`);
    const staffTry = await new Client('staff').req('POST', '/auth/invite', { token });
    check(staffTry.status === 401, `invite sign-in on the staff portal is refused -> ${staffTry.status}`);
    const login = await cand.req('POST', '/auth/invite', { token });
    check(login.status === 200, `invite sign-in on the candidate portal -> ${login.status}${brief(login)}`);
    const me = await cand.req('GET', '/auth/me');
    check(me.json?.role === 'LEARNER', `/auth/me role is LEARNER (got ${me.json?.role})`);

    /* 3. Play the whole induction ------------------------------------------------------ */
    section('Candidate plays the induction');
    let ind = await cand.req('GET', '/induction');
    check(ind.status === 200, `GET /induction -> ${ind.status}`);
    const total = ind.json?.modules?.length ?? 0;
    check(total > 0, `induction has modules (${total})`);
    check(ind.json?.access?.induction === true, 'default access allows the induction');
    const blocker = await cand.req('GET', '/admin/modules');
    check(blocker.status === 403, `candidate cannot reach admin content -> ${blocker.status}`);

    let guard = 0;
    while (ind.json?.position?.status !== 'COMPLETED' && guard < MAX_STEPS) {
      const { currentModuleId, currentStepId } = ind.json.position;
      if (!currentModuleId) {
        fail('no current module although the induction is not completed');
        break;
      }
      const steps = await cand.req('GET', `/modules/${currentModuleId}/steps`);
      if (steps.status !== 200) {
        fail(`GET steps of module ${currentModuleId} -> ${steps.status}${brief(steps)} (403 here usually means content changed without submit/approve/publish: SP4 manifest check)`);
        break;
      }
      const title = ind.json.modules.find((m) => m.id === currentModuleId)?.title ?? currentModuleId;
      const start = Math.max(0, steps.json.findIndex((s) => s.id === currentStepId));
      let advanced = false;
      for (const step of steps.json.slice(start)) {
        guard++;
        if (step.type === 'QUESTION' && !(await answer(cand, step))) break;
        if (step.type === 'ACKNOWLEDGMENT') {
          const early = await cand.req('POST', '/progress', { stepId: step.id });
          if (!step.acknowledged) check(early.status === 409, `progress before acknowledging "${step.title}" -> 409`);
          const ack = await cand.req('POST', '/acknowledgments', { moduleId: currentModuleId, topic: step.topic });
          if (ack.status !== 200) {
            fail(`acknowledge "${step.title}" -> ${ack.status}${brief(ack)}`);
            break;
          }
          stats.acks++;
        }
        const p = await cand.req('POST', '/progress', { stepId: step.id });
        if (p.status !== 200) {
          fail(`progress on "${step.title}" (${step.type}) -> ${p.status}${brief(p)}`);
          break;
        }
        stats.steps++;
        advanced = true;
        if (p.json.currentModuleId !== currentModuleId || p.json.status === 'COMPLETED') break;
      }
      if (!advanced) break;
      ind = await cand.req('GET', '/induction');
      if (ind.json?.modules?.find((m) => m.id === currentModuleId)?.progress === 'COMPLETED') {
        stats.modules++;
        ok(`module "${title}" completed`);
      }
    }
    check(ind.json?.position?.status === 'COMPLETED', `induction COMPLETED after ${stats.steps} steps`);
    console.log(
      `        questions: ${stats.CORRECT} correct, ${stats.REVEAL} revealed, ${stats.HINT} hints; acknowledgments: ${stats.acks}`,
    );

    /* 4. Feedback, summary, chatbot ---------------------------------------------------- */
    section('Completion');
    const fb = await cand.req('POST', '/feedback', { rating: 5, comment: 'Synthetic e2e run.' });
    check(fb.status === 200, `POST /feedback -> ${fb.status}${brief(fb)}`);
    const sum = await cand.req('GET', '/summary');
    check(sum.status === 200 && sum.json?.status === 'COMPLETED', `summary status COMPLETED (got ${sum.json?.status})`);
    check(sum.json?.modulesCompleted === sum.json?.totalModules, `summary modules ${sum.json?.modulesCompleted}/${sum.json?.totalModules}`);
    check(sum.json?.feedback?.rating === 5, 'summary carries the feedback');
    if (CHAT) {
      const chat = await cand.req('POST', '/policy-chat', { question: 'How many days of leave do I get?', history: [] });
      check(chat.status === 200 && typeof chat.json?.answer === 'string', `policy chatbot answers -> ${chat.status} (mode ${chat.json?.mode}, grounded ${chat.json?.grounded})`);
    }

    /* 5. HR sees the candidate and can switch access off -------------------------------- */
    section('HR controls');
    const list = await hr.req('GET', '/hr/candidates');
    check(list.json?.some?.((c) => c.id === candidateId), 'candidate appears on HR Candidates');
    const access = await hr.req('PUT', `/hr/candidates/${candidateId}/access`, {
      induction: false,
      policyChat: false,
      allModulesUnlocked: false,
    });
    check(access.status === 200, `HR turns induction access off -> ${access.status}${brief(access)}`);
    const anyModule = ind.json?.modules?.[0]?.id;
    const denied = await cand.req('GET', `/modules/${anyModule}/steps`);
    check(denied.status === 403, `candidate without access gets 403 on steps -> ${denied.status}`);
    const chatDenied = await cand.req('POST', '/policy-chat', { question: 'Hello there', history: [] });
    check(chatDenied.status === 403, `candidate without access gets 403 on the chatbot -> ${chatDenied.status}`);
    const out = await cand.req('POST', '/auth/logout');
    check(out.status === 200, `candidate sign-out -> ${out.status}`);
  } finally {
    /* 6. Clean up ---------------------------------------------------------------------- */
    section('Clean up');
    if (KEEP) console.log(`  kept  candidate ${candidateId} (--keep); delete it on HR Candidates when done`);
    else {
      const del = await hr.req('DELETE', `/hr/candidates/${candidateId}`);
      check(del.status === 204, `HR deletes the test candidate -> ${del.status}`);
    }
    await hr.req('POST', '/auth/logout');
  }
}

main()
  .catch((e) => fail(`unexpected error: ${e?.message ?? e}`))
  .finally(() => {
    console.log(failures ? `\n${failures} check(s) FAILED.` : '\nEnd-to-end journey passed.');
    process.exit(failures ? 1 : 0);
  });
