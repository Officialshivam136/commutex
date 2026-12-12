// Post-deploy smoke test: checks that a running CommuteX (staging or production) is healthy and safely configured.
// No dependencies, changes no data, and signs no one in. Run:
//   node tools/smoke-test.mjs https://commute.yourcompany.com
//   BASE_URL=http://localhost:4000 node tools/smoke-test.mjs
// Add --dev when testing a development server (no website, development inbox present).
// Exit code 0 = all checks passed, 1 = something failed (so CI or a deploy script can stop).
const args = process.argv.slice(2);
const dev = args.includes('--dev');
const base = (args.find((a) => !a.startsWith('--')) || process.env.BASE_URL || 'http://localhost:4000').replace(
  /\/+$/,
  '',
);
const isHttps = base.startsWith('https://');
const results = [];

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
  } catch (e) {
    results.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e) });
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}
const get = (path, init) => fetch(base + path, { redirect: 'manual', ...init });
const post = (path, body) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'commutex' },
    body: JSON.stringify(body),
  });

await check('API is up and the database is connected', async () => {
  const res = await get('/api/health');
  const body = await res.json();
  assert(res.status === 200, `status ${res.status} ${JSON.stringify(body)}`);
  assert(body.status === 'ok' && body.database === 'up', JSON.stringify(body));
  return 'ok';
});

await check('answers are never cached, and carry a request id', async () => {
  const res = await get('/api/health');
  assert(res.headers.get('cache-control') === 'no-store', `Cache-Control is "${res.headers.get('cache-control')}"`);
  assert(/^[\w-]{8,64}$/.test(res.headers.get('x-request-id') ?? ''), 'no X-Request-Id');
  return res.headers.get('x-request-id');
});

await check('security headers are set', async () => {
  const res = await get('/api/health');
  const csp = res.headers.get('content-security-policy') ?? '';
  assert(csp.includes("default-src 'self'"), 'no Content-Security-Policy');
  assert(res.headers.get('x-content-type-options') === 'nosniff', 'no X-Content-Type-Options');
  assert(!res.headers.get('x-powered-by'), 'X-Powered-By is exposed');
  if (isHttps)
    assert((res.headers.get('strict-transport-security') ?? '').includes('max-age'), 'no Strict-Transport-Security');
  return 'ok';
});

if (!dev)
  await check('the website is served', async () => {
    const res = await get('/');
    assert(res.status === 200, `status ${res.status} (is WEB_DIST set, or is the site hosted elsewhere?)`);
    assert((res.headers.get('content-type') ?? '').includes('text/html'), 'not HTML');
    return 'ok';
  });

if (!dev)
  await check('website pages work when opened directly (single-page-app fallback)', async () => {
    for (const p of ['/login', '/privacy', '/terms', '/delete-account']) {
      const res = await get(p);
      assert(res.status === 200, `${p} -> ${res.status}`);
    }
    return 'ok';
  });

await check('unknown API paths answer JSON 404, not HTML', async () => {
  const res = await get('/api/definitely-not-a-route');
  assert(res.status === 404, `status ${res.status}`);
  assert((res.headers.get('content-type') ?? '').includes('json'), 'not JSON');
  return 'ok';
});

await check('changing requests without the app header are refused (cross-site protection)', async () => {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert(res.status === 403, `status ${res.status}`);
  return 'ok';
});

await check('a wrong password is refused without revealing whether the account exists', async () => {
  const a = await post('/api/auth/login', {
    email: 'nobody-smoke-test@example.invalid',
    password: 'Not-A-Real-Password-1',
  });
  assert(a.status === 401 || a.status === 400, `status ${a.status}`);
  const body = await a.json();
  assert(!/no account|not found|unknown user/i.test(JSON.stringify(body)), 'the answer reveals account existence');
  return `status ${a.status}`;
});

await check('signed-out requests to private data are refused', async () => {
  for (const p of ['/api/vehicles', '/api/rides', '/api/admin/people', '/api/notifications']) {
    const res = await get(p);
    assert(res.status === 401, `${p} -> ${res.status}`);
  }
  return 'ok';
});

if (!dev)
  await check('the development inbox is not exposed', async () => {
    const res = await get('/api/dev/outbox?email=a@b.c');
    assert(res.status === 404, `/api/dev/outbox -> ${res.status}. It must not exist in production`);
    return 'ok';
  });

if (isHttps) {
  await check('plain http redirects to https (or is closed)', async () => {
    try {
      const res = await fetch(base.replace('https://', 'http://') + '/', { redirect: 'manual' });
      assert([301, 302, 307, 308].includes(res.status), `http answers ${res.status} instead of redirecting`);
      return `redirects (${res.status})`;
    } catch {
      return 'port 80 is closed';
    }
  });
}

const width = Math.max(...results.map((r) => r.name.length));
for (const r of results)
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(width)}  ${r.ok ? (r.detail ?? '') : r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed against ${base}`);
process.exit(failed ? 1 : 0);
