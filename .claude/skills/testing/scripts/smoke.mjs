#!/usr/bin/env node
/**
 * Live smoke test against a running API (`npm run dev`): health, sign-in per role through the
 * dev sign-in, the role/route matrix, portal separation and sign-out.
 *
 *   node .claude/skills/testing/scripts/smoke.mjs
 *   node .claude/skills/testing/scripts/smoke.mjs --api=http://localhost:3000/api/v1
 *
 * Read-only apart from the sign-in/sign-out audit rows the API writes. Never prints cookies.
 * Exit code: 0 all passed, 1 a check failed, 2 API unreachable.
 */
const API = (
  process.argv.find((a) => a.startsWith('--api='))?.slice(6) ?? 'http://localhost:3000/api/v1'
).replace(/\/$/, '');
const TIMEOUT_MS = 10_000;

let failures = 0;
const ok = (msg) => console.log(`  pass  ${msg}`);
const fail = (msg) => {
  failures++;
  console.log(`  FAIL  ${msg}`);
};
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

/** A tiny cookie jar per simulated browser tab; one per portal session. */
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

/** Expected status per role for representative routes (mirrors @Roles on the controllers). */
const MATRIX = {
  ADMIN: {
    '/admin/modules': 200,
    '/dashboard/summary': 200,
    '/hr/candidates': 200,
    '/induction': 200, // staff take their own induction (spec v1.18)
  },
  HR_ADMIN: {
    '/hr/candidates': 200,
    '/dashboard/summary': 200,
    '/admin/modules': 403,
    '/induction': 200, // staff take their own induction (spec v1.18)
  },
  LEGAL_REVIEWER: {
    '/admin/modules': 200,
    '/hr/candidates': 403,
    '/dashboard/summary': 403,
    '/induction': 200, // staff take their own induction (spec v1.18)
  },
  LEARNER: {
    '/induction': 200,
    '/admin/modules': 403,
    '/hr/candidates': 403,
    '/dashboard/summary': 403,
  },
};
const portalOf = (role) => (role === 'LEARNER' ? 'candidate' : 'staff');

async function main() {
  console.log(`Smoke test against ${API}\n`);
  const anon = new Client('staff');

  // 1. Health
  let health;
  try {
    health = await anon.req('GET', '/health');
  } catch (error) {
    console.error(
      `API not reachable (${error.cause?.code ?? error.name}). Start it with \`npm run dev\`.`,
    );
    process.exit(2);
  }
  console.log('Health');
  check(health.status === 200 && health.json?.status === 'ok', 'GET /health is ok');
  check(health.json?.database === 'up', 'database is up');
  const counts = health.json?.counts ?? {};
  check(
    counts.modules > 0 && counts.users > 0,
    `seeded data present (modules ${counts.modules ?? 0}, users ${counts.users ?? 0}); if 0 run \`npm run db:seed\``,
  );

  // 2. Anonymous access
  console.log('\nAnonymous');
  check(
    (await anon.req('GET', '/auth/me')).status === 401,
    'GET /auth/me without a session -> 401',
  );
  check(
    (await anon.req('GET', '/admin/modules')).status === 401,
    'GET /admin/modules without a session -> 401',
  );
  check(
    (await new Client('candidate').req('GET', '/induction')).status === 401,
    'GET /induction without a session -> 401',
  );

  // 3. Per-role sign-in, route matrix, sign-out
  const devUsers = (await anon.req('GET', '/auth/dev-users')).json;
  if (!Array.isArray(devUsers) || devUsers.length === 0) {
    console.log(
      '\nDev sign-in is off (NODE_ENV=production or AUTH_PROVIDER is not "dev"); role checks skipped.',
    );
    return;
  }
  const byRole = new Map();
  for (const u of devUsers) if (!byRole.has(u.role)) byRole.set(u.role, u);

  for (const [role, routes] of Object.entries(MATRIX)) {
    console.log(`\n${role}`);
    const user = byRole.get(role);
    if (!user) {
      fail(`no active demo account with role ${role} (run \`npm run db:seed\`)`);
      continue;
    }
    const client = new Client(portalOf(role));
    const login = await client.req('POST', '/auth/dev-login', { email: user.email });
    check(
      login.status === 200 && client.cookies.size > 0,
      `dev sign-in on the ${client.portal} portal -> 200 with a session cookie`,
    );
    if (login.status !== 200) continue;

    const me = await client.req('GET', '/auth/me');
    check(me.status === 200 && me.json?.role === role, `GET /auth/me returns role ${role}`);
    for (const [path, expected] of Object.entries(routes)) {
      const { status } = await client.req('GET', path);
      check(
        status === expected,
        `GET ${path} -> ${expected}${status === expected ? '' : ` (got ${status})`}`,
      );
    }

    // Portal separation: the other app must refuse this person.
    const other = new Client(portalOf(role) === 'staff' ? 'candidate' : 'staff');
    const cross = await other.req('POST', '/auth/dev-login', { email: user.email });
    check(
      cross.status === 401,
      `sign-in on the ${other.portal} portal is refused -> 401${cross.status === 401 ? '' : ` (got ${cross.status})`}`,
    );

    const logout = await client.req('POST', '/auth/logout');
    check(logout.status === 200, 'POST /auth/logout -> 200');
    check(
      (await client.req('GET', '/auth/me')).status === 401,
      'session is gone after sign-out -> 401',
    );
  }
}

main()
  .then(() => {
    console.log(failures ? `\n${failures} check(s) failed.` : '\nAll smoke checks passed.');
    process.exit(failures ? 1 : 0);
  })
  .catch((error) => {
    console.error(`\nSmoke test crashed: ${error.message}`);
    process.exit(1);
  });
