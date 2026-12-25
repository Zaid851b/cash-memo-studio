import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleAdminRequest } from '../src/worker.mjs';
import { clearJwksCache } from '../src/auth.mjs';
import { INDEX_HTML, STYLES_CSS, APP_JS } from '../src/assets.mjs';
import licensingWorker from '../../licensing-worker/src/worker.mjs';

const MIGRATION_001 = fs.readFileSync(new URL('../../licensing-worker/migrations/0001_init_licensing.sql', import.meta.url), 'utf8');
const MIGRATION_002 = fs.readFileSync(new URL('../../licensing-worker/migrations/0002_hardening.sql', import.meta.url), 'utf8');

const TEAM_DOMAIN = 'https://cms-owner-test.cloudflareaccess.com';
const AUD = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const OWNER_EMAIL = 'owner@example.test';
const ADMIN_ORIGIN = 'https://cms-licensing-admin.example.workers.dev';
const UPSTREAM_URL = 'https://cms-licensing.example.workers.dev';
const ADMIN_TOKEN = 'bff-test-admin-token-0123456789abcdef-strong';
const LIC_SECRET = 'bff-test-license-secret-0123456789abcdef-strong';
const IP_SALT = 'bff-test-ip-salt-0123456789';

function b64url(input) {
  const buf = input instanceof Uint8Array ? input : new TextEncoder().encode(String(input));
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generateSigningKeyPair(kid) {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  pubJwk.kid = kid;
  pubJwk.alg = 'RS256';
  pubJwk.use = 'sig';
  return { kid, privateKey: kp.privateKey, publicJwk: pubJwk };
}

async function signJwt(privateKey, header, payload) {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${h}.${p}`);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, data));
  return `${h}.${p}.${b64url(sig)}`;
}

function createD1FromSqlite() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_001);
  sqlite.exec(MIGRATION_002);
  function wrap(sql) {
    let args = [];
    const obj = {
      sql,
      args: () => args,
      bind(...params) { args = params; return obj; },
      async first() { return sqlite.prepare(sql).get(...args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const info = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(info.changes) } }; }
    };
    return obj;
  }
  return {
    prepare: wrap,
    async batch(stmts) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const res = [];
        for (const s of stmts) {
          const info = sqlite.prepare(s.sql).run(...s.args());
          res.push({ success: true, meta: { changes: Number(info.changes) } });
        }
        sqlite.exec('COMMIT');
        return res;
      } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    }
  };
}

function makeHarness(keyList) {
  clearJwksCache();
  const upstreamEnv = {
    DB: createD1FromSqlite(),
    ADMIN_API_TOKEN: ADMIN_TOKEN,
    LICENSE_SECRET_CURRENT: LIC_SECRET,
    LICENSE_KEY_ID: 'k1',
    IP_HASH_SALT: IP_SALT,
    MAX_SELF_SERVICE_MIGRATIONS: '5',
    ADMIN_ALLOWED_ORIGINS: '',
    PUBLIC_ALLOWED_ORIGINS: 'https://cash-memo-studio-staging.pages.dev'
  };
  const bffEnv = {
    CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
    CF_ACCESS_AUD: AUD,
    OWNER_EMAIL_ALLOWLIST: OWNER_EMAIL,
    LICENSING_API_URL: UPSTREAM_URL,
    LICENSING_API_ALLOWED_HOSTS: 'cms-licensing.example.workers.dev',
    ADMIN_API_TOKEN: ADMIN_TOKEN
  };
  const opts = {
    fetchJwks: async (url) => {
      assert.equal(url, `${TEAM_DOMAIN}/cdn-cgi/access/certs`);
      return { keys: keyList.map(k => k.publicJwk) };
    },
    upstreamFetch: async (url, init) => {
      assert.ok(url.startsWith(UPSTREAM_URL + '/api/v1/admin/'), 'Unexpected upstream URL: ' + url);
      return licensingWorker.fetch(new Request(url, init), upstreamEnv);
    }
  };
  async function req(path, { method = 'GET', jwt, body, headers = {}, envOverride, optsOverride } = {}) {
    const h = { ...headers };
    if (jwt) h['Cf-Access-Jwt-Assertion'] = jwt;
    if (method === 'POST' && !('X-CMS-Admin-Action' in h)) h['X-CMS-Admin-Action'] = '1';
    if (body !== undefined && !('Content-Type' in h)) h['Content-Type'] = 'application/json';
    const r = await handleAdminRequest(
      new Request(ADMIN_ORIGIN + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined }),
      envOverride || bffEnv,
      optsOverride || opts
    );
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    return { status: r.status, headers: r.headers, text, json };
  }
  return { req, bffEnv, upstreamEnv, opts };
}

const key1 = await generateSigningKeyPair('kid-1');
const key2 = await generateSigningKeyPair('kid-2');

async function validJwt(overrides = {}, key = key1) {
  const now = Math.floor(Date.now() / 1000);
  return signJwt(
    key.privateKey,
    { alg: 'RS256', typ: 'JWT', kid: key.kid },
    Object.assign({ iss: TEAM_DOMAIN, aud: [AUD], email: OWNER_EMAIL, sub: 'sub-owner', iat: now - 5, nbf: now - 5, exp: now + 300 }, overrides)
  );
}

test('BFF-1. missing Access JWT denies HTML, CSS, JS, and API routes with 401', async () => {
  const h = makeHarness([key1]);
  for (const p of ['/', '/styles.css', '/app.js', '/api/me', '/api/stats', '/api/licenses']) {
    const r = await h.req(p);
    assert.equal(r.status, 401, `${p} must return 401 without JWT`);
  }
  assert.equal((await h.req('/api/licenses', { method: 'POST', body: {} })).status, 401);
});

test('BFF-2. expired, future nbf, wrong iss, wrong aud, tampered sig, unknown kid, and alg=none rejected', async () => {
  const h = makeHarness([key1]);
  const now = Math.floor(Date.now() / 1000);
  const badCases = [
    ['expired', await validJwt({ exp: now - 120 })],
    ['future_nbf', await validJwt({ nbf: now + 300 })],
    ['wrong_iss', await validJwt({ iss: 'https://evil.cloudflareaccess.com' })],
    ['wrong_aud', await validJwt({ aud: ['ffffffffffffffffffffffffffffffff'] })],
    ['unknown_kid', await validJwt({}, key2)],
    ['alg_none', `${b64url('{"alg":"none","kid":"kid-1"}')}.${b64url(JSON.stringify({ iss: TEAM_DOMAIN, aud: [AUD], email: OWNER_EMAIL, exp: now + 300 }))}.`],
    ['hs256', `${b64url('{"alg":"HS256","kid":"kid-1"}')}.${b64url(JSON.stringify({ iss: TEAM_DOMAIN, aud: [AUD], email: OWNER_EMAIL, exp: now + 300 }))}.${b64url('fake')}`]
  ];
  for (const [label, tok] of badCases) {
    const r = await h.req('/api/me', { jwt: tok });
    assert.equal(r.status, 401, `${label} should return 401`);
  }
  // Tampered payload with valid key1 signature segment
  const good = await validJwt();
  const [hh, , ss] = good.split('.');
  const tampered = `${hh}.${b64url(JSON.stringify({ iss: TEAM_DOMAIN, aud: [AUD], email: OWNER_EMAIL, exp: now + 9999 }))}.${ss}`;
  assert.equal((await h.req('/api/me', { jwt: tampered })).status, 401);
});

test('BFF-3. unauthorized email rejected with 403 even with valid Cloudflare JWT & spoofed headers', async () => {
  const h = makeHarness([key1]);
  const attackerJwt = await validJwt({ email: 'attacker@example.test', sub: 'sub-evil' });
  const r = await h.req('/api/licenses', {
    jwt: attackerJwt,
    headers: { 'X-User-Email': OWNER_EMAIL, 'X-Buyer-Id': 'CMS-ABC234' }
  });
  assert.equal(r.status, 403);
  const ui = await h.req('/', { jwt: attackerJwt });
  assert.equal(ui.status, 403);
});

test('BFF-4. missing/wildcard Access config or upstream token fails closed with 503', async () => {
  const h = makeHarness([key1]);
  const tok = await validJwt();
  assert.equal((await h.req('/api/me', { jwt: tok, envOverride: { ...h.bffEnv, ADMIN_API_TOKEN: '' } })).status, 503);
  assert.equal((await h.req('/api/me', { jwt: tok, envOverride: { ...h.bffEnv, CF_ACCESS_AUD: 'REPLACE_WITH_AUD' } })).status, 503);
  assert.equal((await h.req('/api/me', { jwt: tok, envOverride: { ...h.bffEnv, OWNER_EMAIL_ALLOWLIST: '*' } })).status, 503);
  assert.equal((await h.req('/api/me', { jwt: tok, envOverride: { ...h.bffEnv, CF_ACCESS_TEAM_DOMAIN: 'https://evil.example' } })).status, 503);
});

test('BFF-5. CSRF defenses block missing action header, foreign Origin, cross-site Sec-Fetch-Site, and non-JSON', async () => {
  const h = makeHarness([key1]);
  const tok = await validJwt();
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, headers: { 'X-CMS-Admin-Action': '' }, body: {}
  })).status, 403);
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, headers: { Origin: 'https://evil.example' }, body: {}
  })).status, 403);
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, headers: { 'Sec-Fetch-Site': 'cross-site' }, body: {}
  })).status, 403);
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, headers: { 'Content-Type': 'text/plain' }, body: {}
  })).status, 415);
});

test('BFF-6. static dashboard assets enforce strict CSP, zero secrets, zero innerHTML/storage, valid JS', async () => {
  const h = makeHarness([key1]);
  const tok = await validJwt();
  const html = await h.req('/', { jwt: tok });
  const css = await h.req('/styles.css', { jwt: tok });
  const js = await h.req('/app.js', { jwt: tok });
  assert.equal(html.status, 200);
  assert.equal(css.status, 200);
  assert.equal(js.status, 200);

  const csp = html.headers.get('Content-Security-Policy') || '';
  assert.ok(csp.includes("script-src 'self'"));
  assert.ok(!csp.includes('unsafe-inline'));
  assert.equal(html.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(html.headers.get('Cache-Control'), 'no-store, no-cache, must-revalidate');

  for (const blob of [INDEX_HTML, STYLES_CSS, APP_JS]) {
    assert.ok(!blob.includes(ADMIN_TOKEN));
    assert.ok(!blob.includes(LIC_SECRET));
    assert.ok(!blob.includes(IP_SALT));
    assert.ok(!blob.includes('innerHTML'));
    assert.ok(!blob.includes('outerHTML'));
    assert.ok(!blob.includes('localStorage'));
    assert.ok(!blob.includes('sessionStorage'));
    assert.ok(!blob.includes('ADMIN_API_TOKEN'));
  }
  // Syntax-check bundled browser script
  new Function(APP_JS);
});

test('BFF-7. end-to-end owner workflow: stats, issue, spoofed approvedBy ignored, dup 409, search, detail, rotate, revoke, legacy', async () => {
  const h = makeHarness([key1]);
  const tok = await validJwt();

  // Owner identity
  const me = await h.req('/api/me', { jwt: tok });
  assert.equal(me.status, 200);
  assert.equal(me.json.email, OWNER_EMAIL);

  // Payment verification checkbox enforced server-side
  const noConfirm = await h.req('/api/licenses', {
    method: 'POST', jwt: tok,
    body: { buyerId: 'CMS-ABC234', paymentRef: 'UTR100000001', paymentAmountInr: 500, paymentVerified: false }
  });
  assert.equal(noConfirm.status, 400);

  // Issue valid CMSL license (spoofed approvedBy MUST be ignored)
  const iss = await h.req('/api/licenses', {
    method: 'POST', jwt: tok,
    body: { buyerId: 'CMS-ABC234', paymentRef: 'UTR100000001', paymentAmountInr: 500, customerLabel: 'Test Shop', approvedBy: 'spoofed@evil', paymentVerified: true }
  });
  assert.equal(iss.status, 201);
  assert.equal(iss.json.license.paymentApprovedBy, OWNER_EMAIL);
  assert.match(iss.json.oneTimeCredentials.licenseCode, /^CMSL-/);
  assert.ok(!iss.text.includes(ADMIN_TOKEN));
  assert.ok(!iss.text.includes(LIC_SECRET));

  // Duplicate Buyer ID & payment ref rejected
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, body: { buyerId: 'CMS-ABC234', paymentRef: 'UTR999999999', paymentVerified: true }
  })).status, 409);
  assert.equal((await h.req('/api/licenses', {
    method: 'POST', jwt: tok, body: { buyerId: 'CMS-XYZ789', paymentRef: 'UTR100000001', paymentVerified: true }
  })).status, 409);

  // Issue legacy migration
  const leg = await h.req('/api/licenses', {
    method: 'POST', jwt: tok,
    body: { buyerId: 'CMS-LEG234', paymentRef: 'LEGACY-2026-0001', paymentAmountInr: 500, isLegacyMigration: true, paymentVerified: true }
  });
  assert.equal(leg.status, 201);
  assert.equal(leg.json.license.isLegacyMigration, true);

  // Stats
  const stats1 = await h.req('/api/stats', { jwt: tok });
  assert.equal(stats1.status, 200);
  assert.equal(stats1.json.total, 2);
  assert.equal(stats1.json.active, 2);
  assert.equal(stats1.json.revoked, 0);
  assert.equal(stats1.json.legacyMigrated, 1);
  assert.equal(stats1.json.totalRevenueInr, 1000);

  // Search by Buyer ID
  const search = await h.req('/api/licenses?buyerId=CMS-ABC234', { jwt: tok });
  assert.equal(search.status, 200);
  assert.equal(search.json.licenses.length, 1);
  assert.ok(!search.text.includes(iss.json.oneTimeCredentials.licenseCode));

  // Rotate recovery requires explicit confirmation
  const licId = iss.json.license.id;
  assert.equal((await h.req(`/api/licenses/${licId}/rotate-recovery`, { method: 'POST', jwt: tok, body: { reason: 'Lost' } })).status, 400);
  const rot = await h.req(`/api/licenses/${licId}/rotate-recovery`, { method: 'POST', jwt: tok, body: { reason: 'Lost code', confirmed: true } });
  assert.equal(rot.status, 200);
  assert.match(rot.json.oneTimeRecoveryCode, /^REC-/);

  // Revoke requires explicit confirmation
  assert.equal((await h.req(`/api/licenses/${licId}/revoke`, { method: 'POST', jwt: tok, body: { reason: 'Refund' } })).status, 400);
  const rev = await h.req(`/api/licenses/${licId}/revoke`, { method: 'POST', jwt: tok, body: { reason: 'Refund', confirmed: true } });
  assert.equal(rev.status, 200);
  assert.equal(rev.json.license.status, 'revoked');

  // Detail & audit log
  const det = await h.req(`/api/licenses/${licId}`, { jwt: tok });
  assert.equal(det.status, 200);
  assert.ok(det.json.auditLog.some(a => a.event_type === 'revoked'));
  assert.ok(det.json.auditLog.some(a => a.detail && a.detail.includes(OWNER_EMAIL)));

  // Updated stats
  const stats2 = await h.req('/api/stats', { jwt: tok });
  assert.equal(stats2.json.active, 1);
  assert.equal(stats2.json.revoked, 1);
});

test('BFF-8. prefers env.LICENSING_SERVICE Service Binding (avoids CF Error 1042) and sanitizes non-JSON 403', async () => {
  const h = makeHarness([key1]);
  const tok = await validJwt();
  let calledViaBinding = 0;

  const bindingEnv = {
    ...h.bffEnv,
    LICENSING_SERVICE: {
      async fetch(req) {
        calledViaBinding += 1;
        assert.equal(req.headers.get('Authorization'), `Bearer ${ADMIN_TOKEN}`);
        assert.ok(req.url.startsWith(UPSTREAM_URL + '/api/v1/admin/licenses'));
        return licensingWorker.fetch(req, h.upstreamEnv);
      }
    }
  };
  const rOk = await h.req('/api/stats', {
    jwt: tok,
    envOverride: bindingEnv,
    optsOverride: { fetchJwks: h.opts.fetchJwks }
  });
  assert.equal(rOk.status, 200);
  assert.equal(calledViaBinding, 1);
  assert.equal(rOk.json.total, 0);
  assert.ok(!rOk.text.includes(ADMIN_TOKEN));

  // Non-JSON plain-text 403 (e.g. Cloudflare error 1042) returns sanitized status message without leaking body
  const r403 = await h.req('/api/stats', {
    jwt: tok,
    envOverride: h.bffEnv,
    optsOverride: {
      fetchJwks: h.opts.fetchJwks,
      upstreamFetch: async () => new Response('error code: 1042 secret-ish detail', { status: 403, headers: { 'Content-Type': 'text/plain' } })
    }
  });
  assert.equal(r403.status, 403);
  assert.equal(r403.json.error, 'Upstream licensing request rejected (HTTP 403)');
  assert.ok(!r403.text.includes('secret-ish'));
});


// --- Allowlist tests ---
test('BFF: accepts upstream URL when host is in LICENSING_API_ALLOWED_HOSTS', async () => {
  const { req } = makeHarness();
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt' });
  // URL parsing should succeed - if allowlist includes the host, it won't 503 on config
  // A 401 (auth) or 403 is expected, not 503 (config error)
  assert.ok(r.status !== 503, 'Expected non-503 (config OK), got ' + r.status);
});

test('BFF: rejects upstream URL when host NOT in allowlist', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'https://evil.example.com' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 when upstream host not allowed');
});

test('BFF: rejects upstream URL with credentials in URL', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'https://user:pass@cms-licensing.example.workers.dev' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 when URL has credentials');
});

test('BFF: rejects non-HTTPS upstream URL', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'http://cms-licensing.example.workers.dev' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 for non-HTTPS URL');
});

test('BFF: rejects upstream URL with query string', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'https://cms-licensing.example.workers.dev?foo=bar' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 for URL with query string');
});

test('BFF: rejects upstream URL with fragment', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'https://cms-licensing.example.workers.dev#frag' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 for URL with fragment');
});

test('BFF: fails closed when LICENSING_API_ALLOWED_HOSTS is empty', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_ALLOWED_HOSTS: '' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 when allowlist is empty');
});

test('BFF: fails closed when LICENSING_API_URL is REPLACE_WITH placeholder', async () => {
  const { req, bffEnv } = makeHarness();
  const badEnv = { ...bffEnv, LICENSING_API_URL: 'https://REPLACE_WITH' };
  const r = await req('/api/me', { method: 'GET', jwt: 'test-jwt', envOverride: badEnv });
  assert.equal(r.status, 503, 'Expected 503 for REPLACE_WITH placeholder');
});
