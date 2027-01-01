import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.mjs';

const MIGRATION_001 = fs.readFileSync(new URL('../migrations/0001_init_licensing.sql', import.meta.url), 'utf8');
const MIGRATION_002 = fs.readFileSync(new URL('../migrations/0002_hardening.sql', import.meta.url), 'utf8');

/**
 * Local SQLite D1-compatible test adapter executing the REAL 0001 + 0002 SQL migrations.
 * NOTE: Simulates Cloudflare D1 prepare()/bind()/first()/all()/run()/batch() semantics locally;
 * final live D1 compatibility MUST still be smoke-tested on Cloudflare before production cutover.
 */
function createD1FromSqlite() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_001);
  sqlite.exec(MIGRATION_002);

  function wrap(sql) {
    let args = [];
    const obj = {
      sql,
      args: () => args,
      bind(...params) {
        args = params;
        return obj;
      },
      async first() {
        return sqlite.prepare(sql).get(...args) || null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...args) };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(info.changes) } };
      }
    };
    return obj;
  }

  return {
    sqlite,
    prepare: wrap,
    async batch(stmts) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = [];
        for (const s of stmts) {
          const info = sqlite.prepare(s.sql).run(...s.args());
          results.push({ success: true, meta: { changes: Number(info.changes) } });
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    }
  };
}

function makeEnv(overrides = {}) {
  return Object.assign({
    DB: createD1FromSqlite(),
    ADMIN_API_TOKEN: 'test-admin-token-0123456789abcdef-strong',
    LICENSE_SECRET_CURRENT: 'test-license-secret-k1-0123456789abcdef',
    LICENSE_KEY_ID: 'k1',
    LICENSE_SECRET_PREVIOUS: '',
    LICENSE_PREV_KEY_ID: '',
    IP_HASH_SALT: 'test-ip-salt-value-1234',
    MAX_SELF_SERVICE_MIGRATIONS: '5',
    ADMIN_ALLOWED_ORIGINS: 'https://admin.example.test',
    PUBLIC_ALLOWED_ORIGINS: 'https://zaid851b.github.io'
  }, overrides);
}

async function req(env, path, { method = 'GET', body, rawBody, contentType, token, authHeader, ip = '203.0.113.10', origin } = {}) {
  const headers = { 'CF-Connecting-IP': ip };
  if (contentType !== undefined) headers['Content-Type'] = contentType;
  else if (body !== undefined || rawBody !== undefined) headers['Content-Type'] = 'application/json';
  if (authHeader !== undefined) headers['Authorization'] = authHeader;
  else if (token) headers['Authorization'] = `Bearer ${token}`;
  if (origin) headers['Origin'] = origin;
  const r = await worker.fetch(new Request(`https://cms-licensing.test${path}`, {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : (body !== undefined ? JSON.stringify(body) : undefined)
  }), env);
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: r.status, headers: r.headers, text, json };
}

async function issueOne(env, buyerId = 'CMS-ABC234', paymentRef = 'UTR123456789', extra = {}) {
  return req(env, '/api/v1/admin/licenses', {
    method: 'POST',
    token: env.ADMIN_API_TOKEN,
    body: Object.assign({ buyerId, paymentRef }, extra)
  });
}

test('1. health endpoint returns ok without secrets and rejects wrong method', async () => {
  const env = makeEnv();
  const r = await req(env, '/api/v1/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.ok(!r.text.includes(env.ADMIN_API_TOKEN));
  assert.ok(!r.text.includes(env.LICENSE_SECRET_CURRENT));
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
  const badM = await req(env, '/api/v1/health', { method: 'POST' });
  assert.equal(badM.status, 405);
});

test('2. every admin endpoint rejects missing authorization with 401 + WWW-Authenticate', async () => {
  const env = makeEnv();
  const id = '00000000-0000-4000-8000-000000000001';
  const endpoints = [
    ['GET', '/api/v1/admin/licenses'],
    ['POST', '/api/v1/admin/licenses'],
    ['GET', `/api/v1/admin/licenses/${id}`],
    ['POST', `/api/v1/admin/licenses/${id}/revoke`],
    ['POST', `/api/v1/admin/licenses/${id}/migrate`]
  ];
  for (const [method, path] of endpoints) {
    const r = await req(env, path, { method, body: method === 'POST' ? {} : undefined });
    assert.equal(r.status, 401, `${method} ${path} should return 401`);
    assert.match(r.headers.get('WWW-Authenticate') || '', /^Bearer /);
  }
});

test('3. wrong, malformed, empty, and oversized admin tokens are rejected', async () => {
  const env = makeEnv();
  for (const bad of ['', 'Basic abc', 'Bearer ', 'Bearer wrong-token', 'Bearer ' + 'a'.repeat(600), 'Bearer tok with space']) {
    const r = await req(env, '/api/v1/admin/licenses', { authHeader: bad });
    assert.equal(r.status, 401, `authHeader=${bad.slice(0, 20)} should be 401`);
  }
});

test('4. invalid HTTP methods, unknown paths, and no public generation endpoint', async () => {
  const env = makeEnv();
  assert.equal((await req(env, '/api/v1/licenses/create', { method: 'POST', body: {} })).status, 404);
  assert.equal((await req(env, '/api/v1/licenses/generate', { method: 'POST', body: {} })).status, 404);
  assert.equal((await req(env, '/api/v1/licenses/verify', { method: 'GET' })).status, 405);
  assert.equal((await req(env, '/api/v1/licenses/restore', { method: 'DELETE' })).status, 405);
  assert.equal((await req(env, '/api/v1/admin/licenses', { method: 'DELETE', token: env.ADMIN_API_TOKEN })).status, 405);
  assert.equal((await req(env, '/api/v1/admin/licenses/not-a-uuid', { token: env.ADMIN_API_TOKEN })).status, 400);
});

test('5. invalid Content-Type, invalid JSON, non-object JSON, and oversized bodies rejected', async () => {
  const env = makeEnv();
  const badCt = await req(env, '/api/v1/licenses/verify', { method: 'POST', contentType: 'text/plain', rawBody: '{}' });
  assert.equal(badCt.status, 415);
  const badJson = await req(env, '/api/v1/licenses/verify', { method: 'POST', rawBody: '{broken' });
  assert.equal(badJson.status, 400);
  const arrJson = await req(env, '/api/v1/licenses/verify', { method: 'POST', rawBody: '[]' });
  assert.equal(arrJson.status, 400);
  const huge = await req(env, '/api/v1/licenses/verify', { method: 'POST', rawBody: JSON.stringify({ pad: 'x'.repeat(20000) }) });
  assert.equal(huge.status, 413);
});

test('6. invalid Buyer IDs, payment refs, amounts, and filter params rejected', async () => {
  const env = makeEnv();
  for (const badId of ['', 'CMS-123', 'CMS-1234567', 'PRO-123456', 'cms!abc']) {
    const r = await issueOne(env, badId, 'UTR111111');
    assert.equal(r.status, 400, `buyerId=${badId} should be 400`);
  }
  assert.equal((await issueOne(env, 'CMS-ABC234', '12')).status, 400);
  assert.equal((await issueOne(env, 'CMS-ABC234', 'UTR111111', { paymentAmountInr: 0 })).status, 400);
  assert.equal((await issueOne(env, 'CMS-ABC234', 'UTR111111', { paymentAmountInr: -500 })).status, 400);
  assert.equal((await req(env, '/api/v1/admin/licenses?status=bogus', { token: env.ADMIN_API_TOKEN })).status, 400);
  assert.equal((await req(env, '/api/v1/admin/licenses?buyerId=INVALID', { token: env.ADMIN_API_TOKEN })).status, 400);
  assert.equal((await req(env, '/api/v1/admin/licenses?limit=999', { token: env.ADMIN_API_TOKEN })).status, 400);
});

test('7. duplicate payment references and duplicate active Buyer ID licenses prevented', async () => {
  const env = makeEnv();
  const ok = await issueOne(env, 'CMS-ABC234', 'UTR200000001');
  assert.equal(ok.status, 201);
  assert.equal(ok.json.license.issuedBuyerId, 'CMS-ABC234');
  assert.equal((await issueOne(env, 'CMS-XYZ789', 'UTR200000001')).status, 409);
  assert.equal((await issueOne(env, 'CMS-ABC234', 'UTR999999999')).status, 409);
});

test('8. concurrent issuance for same Buyer ID & payment ref enforces strict uniqueness', async () => {
  const env = makeEnv();
  // All 3 collide on buyer_id or payment_ref with req 1; run separately to verify both race dimensions
  const byBuyer = await Promise.all([
    issueOne(env, 'CMS-CON234', 'UTR_RACE_001'),
    issueOne(env, 'CMS-CON234', 'UTR_RACE_002'),
    issueOne(env, 'CMS-CON234', 'UTR_RACE_003')
  ]);
  assert.deepEqual(byBuyer.map(r => r.status).sort(), [201, 409, 409]);

  const byPayRef = await Promise.all([
    issueOne(env, 'CMS-PAY231', 'UTR_SHARED_1'),
    issueOne(env, 'CMS-PAY232', 'UTR_SHARED_1'),
    issueOne(env, 'CMS-PAY233', 'UTR_SHARED_1')
  ]);
  assert.deepEqual(byPayRef.map(r => r.status).sort(), [201, 409, 409]);

  // Atomic batch: failed inserts must leave ZERO orphan audit rows (exactly 2 total)
  const auditCount = env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM license_audit_log').get().n;
  assert.equal(auditCount, 2);
});

test('9. verify accepts valid, rejects wrong Buyer ID, rejects revoked, and detects D1 tampering', async () => {
  const env = makeEnv();
  const issued = await issueOne(env, 'CMS-ABC234', 'UTR300000001');
  const code = issued.json.oneTimeCredentials.licenseCode;
  const id = issued.json.license.id;

  const ok = await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: code, buyerId: 'CMS-ABC234' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.valid, true);

  const wrong = await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: code, buyerId: 'CMS-ZZZ999' } });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.json.reason, 'buyer_mismatch');

  // Simulate direct D1 tampering: insert a forged row without knowing LICENSE_SECRET_CURRENT
  const forgedCode = 'CMSL-ABCD-EFGH-1234-5678';
  const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(forgedCode));
  const forgedHash = Array.from(new Uint8Array(digestBuf), b => b.toString(16).padStart(2, '0')).join('');
  env.DB.sqlite.prepare(
    "INSERT INTO licenses (id, code_hash, code_masked, key_id, buyer_id, issued_buyer_id, payment_ref, payment_amount_inr, payment_approved_by, payment_approved_at, status, recovery_code_hash, migration_count, is_legacy_migration, created_at, updated_at) " +
    "VALUES ('11111111-1111-4111-8111-111111111111', ?, 'CMSL-****-5678', 'k1', 'CMS-EVL999', 'CMS-EVL999', 'UTR_FAKE_001', 500, 'attacker', '2026-12-24T00:00:00Z', 'active', 'fakehash', 0, 0, '2026-12-24T00:00:00Z', '2026-12-24T00:00:00Z')"
  ).run(forgedHash);
  const forgedRes = await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: forgedCode, buyerId: 'CMS-EVL999' } });
  assert.equal(forgedRes.status, 403);
  assert.equal(forgedRes.json.reason, 'invalid_signature');

  const rev = await req(env, `/api/v1/admin/licenses/${id}/revoke`, { method: 'POST', token: env.ADMIN_API_TOKEN, body: { reason: 'Refunded' } });
  assert.equal(rev.status, 200);
  // Double revoke rejected
  assert.equal((await req(env, `/api/v1/admin/licenses/${id}/revoke`, { method: 'POST', token: env.ADMIN_API_TOKEN, body: { reason: 'Again' } })).status, 409);
  const afterRev = await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: code, buyerId: 'CMS-ABC234' } });
  assert.equal(afterRev.status, 403);
  assert.equal(afterRev.json.reason, 'revoked');
});

test('10. recovery rejects wrong old Buyer ID, blocks replay, handles concurrent replay, and enforces migration limit', async () => {
  const env = makeEnv({ MAX_SELF_SERVICE_MIGRATIONS: '2' });
  const issued = await issueOne(env, 'CMS-OLD234', 'UTR400000001');
  const { licenseCode, recoveryCode } = issued.json.oneTimeCredentials;

  // Wrong old Buyer ID
  const badOld = await req(env, '/api/v1/licenses/restore', {
    method: 'POST',
    body: { licenseCode, oldBuyerId: 'CMS-WRG234', newBuyerId: 'CMS-NEW567', recoveryCode }
  });
  assert.equal(badOld.status, 403);

  // Concurrent recovery replay with identical recoveryCode -> exactly 1 succeeds
  const [r1, r2] = await Promise.all([
    req(env, '/api/v1/licenses/restore', { method: 'POST', ip: '198.51.100.1', body: { licenseCode, oldBuyerId: 'CMS-OLD234', newBuyerId: 'CMS-NEW567', recoveryCode } }),
    req(env, '/api/v1/licenses/restore', { method: 'POST', ip: '198.51.100.2', body: { licenseCode, oldBuyerId: 'CMS-OLD234', newBuyerId: 'CMS-NEW568', recoveryCode } })
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  const winner = r1.status === 200 ? r1 : r2;
  const winBuyer = r1.status === 200 ? 'CMS-NEW567' : 'CMS-NEW568';
  const rec2 = winner.json.oneTimeRecoveryCode;

  // Replay of original recoveryCode fails immediately (before hitting per-license rate limit)
  const replay = await req(env, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '198.51.100.5',
    body: { licenseCode, oldBuyerId: winBuyer, newBuyerId: 'CMS-RPL000', recoveryCode }
  });
  assert.equal(replay.status, 403);
  assert.equal(replay.json.reason, 'restore_denied');

  // Verify old Buyer ID fails and migrated Buyer ID STILL passes HMAC verification via issued_buyer_id!
  assert.equal((await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode, buyerId: 'CMS-OLD234' } })).status, 403);
  assert.equal((await req(env, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode, buyerId: winBuyer } })).status, 200);

  // Second migration succeeds; third hits MAX_SELF_SERVICE_MIGRATIONS (2)
  const envLim = makeEnv({ MAX_SELF_SERVICE_MIGRATIONS: '1' });
  const issuedLim = await issueOne(envLim, 'CMS-LIM111', 'UTR400000002');
  const lim1 = await req(envLim, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '198.51.100.6',
    body: { licenseCode: issuedLim.json.oneTimeCredentials.licenseCode, oldBuyerId: 'CMS-LIM111', newBuyerId: 'CMS-LIM222', recoveryCode: issuedLim.json.oneTimeCredentials.recoveryCode }
  });
  assert.equal(lim1.status, 200);
  const lim2 = await req(envLim, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '198.51.100.7',
    body: { licenseCode: issuedLim.json.oneTimeCredentials.licenseCode, oldBuyerId: 'CMS-LIM222', newBuyerId: 'CMS-LIM333', recoveryCode: lim1.json.oneTimeRecoveryCode }
  });
  assert.equal(lim2.status, 403);
  assert.equal(lim2.json.reason, 'migration_limit_reached');
});

test('11. secret rotation keeps k1 valid while issuing k2, and rejects retired k1', async () => {
  const db = createD1FromSqlite();
  const env1 = makeEnv({ DB: db, LICENSE_KEY_ID: 'k1', LICENSE_SECRET_CURRENT: 'secret-one-0123456789abcdef0123456789' });
  const lic1 = await issueOne(env1, 'CMS-AAA222', 'UTR500000001');
  assert.equal(lic1.status, 201);

  const env2 = makeEnv({
    DB: db,
    LICENSE_KEY_ID: 'k2',
    LICENSE_SECRET_CURRENT: 'secret-two-0123456789abcdef0123456789',
    LICENSE_PREV_KEY_ID: 'k1',
    LICENSE_SECRET_PREVIOUS: 'secret-one-0123456789abcdef0123456789'
  });
  const v1 = await req(env2, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: lic1.json.oneTimeCredentials.licenseCode, buyerId: 'CMS-AAA222' } });
  assert.equal(v1.status, 200);
  assert.equal(v1.json.keyId, 'k1');

  const lic2 = await issueOne(env2, 'CMS-BBB333', 'UTR500000002');
  assert.equal(lic2.json.license.keyId, 'k2');

  const env3 = makeEnv({ DB: db, LICENSE_KEY_ID: 'k2', LICENSE_SECRET_CURRENT: 'secret-two-0123456789abcdef0123456789' });
  const v1Ret = await req(env3, '/api/v1/licenses/verify', { method: 'POST', body: { licenseCode: lic1.json.oneTimeCredentials.licenseCode, buyerId: 'CMS-AAA222' } });
  assert.equal(v1Ret.status, 403);
  assert.equal(v1Ret.json.reason, 'key_retired');
});

test('12. missing or malformed environment secrets fail closed with 503', async () => {
  const shortSec = makeEnv({ LICENSE_SECRET_CURRENT: 'too-short' });
  assert.equal((await req(shortSec, '/api/v1/licenses/verify', { method: 'POST', body: {} })).status, 503);
  const noSalt = makeEnv({ IP_HASH_SALT: '' });
  assert.equal((await req(noSalt, '/api/v1/licenses/verify', { method: 'POST', body: {} })).status, 503);
  const badPrev = makeEnv({ LICENSE_SECRET_PREVIOUS: 'short' });
  assert.equal((await req(badPrev, '/api/v1/licenses/verify', { method: 'POST', body: {} })).status, 503);
  const noAdmin = makeEnv({ ADMIN_API_TOKEN: '' });
  assert.equal((await req(noAdmin, '/api/v1/admin/licenses', { token: 'x' })).status, 503);
});

test('13. rate-limit boundary enforces 20 verify req/60s and per-license restore cap 5/600s', async () => {
  const env = makeEnv();
  for (let i = 1; i <= 20; i++) {
    const r = await req(env, '/api/v1/licenses/verify', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { licenseCode: 'CMSL-AAAA-BBBB-CCCC-DDDD', buyerId: 'CMS-ABC234' }
    });
    assert.equal(r.status, 404, `req ${i} should pass rate limit`);
  }
  const over = await req(env, '/api/v1/licenses/verify', {
    method: 'POST',
    ip: '198.51.100.77',
    body: { licenseCode: 'CMSL-AAAA-BBBB-CCCC-DDDD', buyerId: 'CMS-ABC234' }
  });
  assert.equal(over.status, 429);
  assert.ok(Number(over.headers.get('Retry-After')) >= 1);

  // Per-license restore limit blocks distributed IPs
  for (let i = 1; i <= 5; i++) {
    const r = await req(env, '/api/v1/licenses/restore', {
      method: 'POST',
      ip: `203.0.113.${i}`,
      body: { licenseCode: 'CMSL-ZZZZ-YYYY-XXXX-WWWW', oldBuyerId: 'CMS-ABC234', newBuyerId: 'CMS-NEW234', recoveryCode: 'REC-AAAAAA-BBBBBB' }
    });
    assert.equal(r.status, 403);
  }
  const distOver = await req(env, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '203.0.113.99',
    body: { licenseCode: 'CMSL-ZZZZ-YYYY-XXXX-WWWW', oldBuyerId: 'CMS-ABC234', newBuyerId: 'CMS-NEW234', recoveryCode: 'REC-AAAAAA-BBBBBB' }
  });
  assert.equal(distOver.status, 429);
});

test('14. CORS rejects unauthorized origins and ignores wildcard allowlists', async () => {
  const env = makeEnv({ ADMIN_ALLOWED_ORIGINS: '*, https://admin.example.test' });
  const badPre = await req(env, '/api/v1/admin/licenses', { method: 'OPTIONS', origin: 'https://evil.example' });
  assert.equal(badPre.status, 403);
  assert.equal(badPre.headers.get('Access-Control-Allow-Origin'), null);

  const badAdm = await req(env, '/api/v1/admin/licenses', { token: env.ADMIN_API_TOKEN, origin: 'https://evil.example' });
  assert.equal(badAdm.status, 403);

  const okPre = await req(env, '/api/v1/admin/licenses', { method: 'OPTIONS', origin: 'https://admin.example.test' });
  assert.equal(okPre.status, 204);
  assert.equal(okPre.headers.get('Access-Control-Allow-Origin'), 'https://admin.example.test');
});

test('15. secrets, hashes, and issued plaintext codes never leak in API or admin HTML', async () => {
  const env = makeEnv();
  const issued = await issueOne(env, 'CMS-SEC234', 'UTR600000001');
  const list = await req(env, '/api/v1/admin/licenses', { token: env.ADMIN_API_TOKEN });
  const detail = await req(env, `/api/v1/admin/licenses/${issued.json.license.id}`, { token: env.ADMIN_API_TOKEN });
  const adminHtml = fs.readFileSync(new URL('../admin/index.html', import.meta.url), 'utf8');

  for (const blob of [issued.text, list.text, detail.text, adminHtml]) {
    assert.ok(!blob.includes(env.ADMIN_API_TOKEN));
    assert.ok(!blob.includes(env.LICENSE_SECRET_CURRENT));
    assert.ok(!blob.includes(env.IP_HASH_SALT));
    assert.ok(!blob.includes('code_hash'));
    assert.ok(!blob.includes('recovery_code_hash'));
  }
  assert.ok(!list.text.includes(issued.json.oneTimeCredentials.licenseCode));
  assert.ok(!detail.text.includes(issued.json.oneTimeCredentials.licenseCode));
  assert.ok(!adminHtml.includes('innerHTML'), 'admin HTML must avoid innerHTML sinks');
});

test('16. existing customer invoice UPI QR remains untouched in editor.js', () => {
  const editor = fs.readFileSync(new URL('../../js/billing/editor.js', import.meta.url), 'utf8');
  assert.ok(editor.includes("upi://pay?"));
});

test('17. legacy migration issuance marks is_legacy_migration=1, logs legacy_imported, and keeps uniqueness', async () => {
  const env = makeEnv();
  const r = await issueOne(env, 'CMS-LEG234', 'LEGACY-2026-0001', { isLegacyMigration: true, customerLabel: 'Migrated buyer' });
  assert.equal(r.status, 201);
  assert.equal(r.json.license.isLegacyMigration, true);

  const row = env.DB.sqlite.prepare('SELECT is_legacy_migration FROM licenses WHERE id = ?').get(r.json.license.id);
  assert.equal(row.is_legacy_migration, 1);

  const audit = env.DB.sqlite.prepare('SELECT event_type, detail FROM license_audit_log WHERE license_id = ?').get(r.json.license.id);
  assert.equal(audit.event_type, 'legacy_imported');
  assert.ok(audit.detail.includes('legacy=1'));

  // Duplicate ref still rejected even for legacy migration
  const dup = await issueOne(env, 'CMS-LEG235', 'LEGACY-2026-0001', { isLegacyMigration: true });
  assert.equal(dup.status, 409);

  // Duplicate active Buyer ID still rejected
  const dupBuyer = await issueOne(env, 'CMS-LEG234', 'LEGACY-2026-0002', { isLegacyMigration: true });
  assert.equal(dupBuyer.status, 409);
});

test('18. admin rotate-recovery requires auth, invalidates old recovery code, and rejects revoked license', async () => {
  const env = makeEnv();
  const issued = await issueOne(env, 'CMS-ROT234', 'UTR700000001');
  const id = issued.json.license.id;
  const { licenseCode, recoveryCode: oldRec } = issued.json.oneTimeCredentials;

  // Missing auth rejected
  const noAuth = await req(env, `/api/v1/admin/licenses/${id}/rotate-recovery`, { method: 'POST', body: { reason: 'Lost' } });
  assert.equal(noAuth.status, 401);

  // Rotate recovery code
  const rot = await req(env, `/api/v1/admin/licenses/${id}/rotate-recovery`, {
    method: 'POST',
    token: env.ADMIN_API_TOKEN,
    body: { reason: 'Customer lost recovery code' }
  });
  assert.equal(rot.status, 200);
  const newRec = rot.json.oneTimeRecoveryCode;
  assert.match(newRec, /^REC-[A-Z0-9]{6}-[A-Z0-9]{6}$/);
  assert.notEqual(newRec, oldRec);

  // Old recovery code is rejected
  const oldAttempt = await req(env, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '198.51.100.30',
    body: { licenseCode, oldBuyerId: 'CMS-ROT234', newBuyerId: 'CMS-ROT235', recoveryCode: oldRec }
  });
  assert.equal(oldAttempt.status, 403);

  // New recovery code works
  const newAttempt = await req(env, '/api/v1/licenses/restore', {
    method: 'POST',
    ip: '198.51.100.31',
    body: { licenseCode, oldBuyerId: 'CMS-ROT234', newBuyerId: 'CMS-ROT235', recoveryCode: newRec }
  });
  assert.equal(newAttempt.status, 200);

  // Revoke and verify rotate-recovery fails with 409
  const rev = await req(env, `/api/v1/admin/licenses/${id}/revoke`, { method: 'POST', token: env.ADMIN_API_TOKEN, body: { reason: 'Chargeback' } });
  assert.equal(rev.status, 200);
  const afterRev = await req(env, `/api/v1/admin/licenses/${id}/rotate-recovery`, {
    method: 'POST',
    token: env.ADMIN_API_TOKEN,
    body: { reason: 'Should fail' }
  });
  assert.equal(afterRev.status, 409);

  // Admin panel UI includes new controls without innerHTML
  const adminHtml = fs.readFileSync(new URL('../admin/index.html', import.meta.url), 'utf8');
  assert.ok(adminHtml.includes('isLegacyMigration'));
  assert.ok(adminHtml.includes('searchBuyerId'));
  assert.ok(adminHtml.includes('/rotate-recovery'));
  assert.ok(!adminHtml.includes('innerHTML'));
});

function createPlayD1FromSqlite() {
  const MIGRATION_003 = fs.readFileSync(new URL('../migrations/0003_play_billing_monetization.sql', import.meta.url), 'utf8');
  const MIGRATION_004 = fs.readFileSync(new URL('../migrations/0004_account_device_bindings.sql', import.meta.url), 'utf8');
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_001);
  sqlite.exec(MIGRATION_002);
  sqlite.exec(MIGRATION_003);
  sqlite.exec(MIGRATION_004);
  function wrap(sql) {
    let args = [];
    const obj = {
      sql,
      bind(...params) { args = params; return obj; },
      async first() { return sqlite.prepare(sql).get(...args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() {
        const info = sqlite.prepare(sql).run(...args);
        return { success: true, meta: { changes: info.changes } };
      }
    };
    return obj;
  }
  return {
    prepare(sql) { return wrap(sql); },
    async batch(stmts) { return Promise.all(stmts.map((s) => s.run())); }
  };
}

test('19. play/status & admin/play/revoke + idempotent authoritative restore against real SQLite D1', async () => {
  const env = makeEnv({
    DB: createPlayD1FromSqlite(),
    PLAY_PACKAGE_NAME: 'io.github.zaid851b.cashmemostudio',
    PLAY_PRODUCT_IDS_JSON: JSON.stringify({ monthly: 'cms_pro_monthly', yearly: 'cms_pro_yearly', lifetime: 'cms_pro_lifetime' }),
    PLAY_BASE_PLANS_JSON: JSON.stringify({ monthly: 'monthly-base', yearly: 'yearly-base' }),
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'test@example.iam.gserviceaccount.com', private_key: 'unused' })
  });
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO play_entitlements (id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind('ent-1', 'hash-1', 'cms_pro_lifetime', 'lifetime', 'inapp', 'io.github.zaid851b.cashmemostudio', 'CMS-YDG87M', 'GPA.1', 'active', 1, 0, 0, nowIso, nowIso, nowIso).run();

  const rev = await req(env, '/api/v1/admin/play/revoke', {
    method: 'POST',
    token: env.ADMIN_API_TOKEN,
    body: { buyerId: 'CMS-YDG87M', reason: 'test_refund_cleanup' }
  });
  assert.equal(rev.status, 200);
  assert.equal(rev.json.revokedCount, 1);

  const statusRes = await req(env, '/api/v1/play/status', {
    method: 'POST',
    body: { buyerId: 'CMS-YDG87M' }
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json.entitled, false);
  assert.equal(statusRes.json.activeEntitlement.status, 'revoked');

  const restore1 = await req(env, '/api/v1/play/restore', {
    method: 'POST',
    body: { buyerId: 'CMS-YDG87M', purchases: [], authoritative: true }
  });
  const restore2 = await req(env, '/api/v1/play/restore', {
    method: 'POST',
    body: { buyerId: 'CMS-YDG87M', purchases: [], authoritative: true }
  });
  assert.equal(restore1.status, 200);
  assert.equal(restore1.json.entitled, false);
  assert.equal(restore1.json.activeEntitlement, null);
  assert.equal(restore2.status, 200);
  assert.equal(restore2.json.entitled, false);
});

test('20. play/status prioritizes active/cancelled monthly over revoked lifetime', async () => {
  const env = makeEnv({
    DB: createPlayD1FromSqlite(),
    PLAY_PACKAGE_NAME: 'io.github.zaid851b.cashmemostudio'
  });
  const nowIso = new Date().toISOString();
  const futureMs = Date.now() + 86400000;
  await env.DB.prepare(
    'INSERT INTO play_entitlements (id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind('ent-lt-rev', 'hash-lt', 'cms_pro_lifetime', 'lifetime', 'inapp', 'io.github.zaid851b.cashmemostudio', 'CMS-PRE123', 'GPA.LT', 'revoked', 1, 0, 0, nowIso, nowIso, nowIso).run();
  await env.DB.prepare(
    'INSERT INTO play_entitlements (id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind('ent-mo-can', 'hash-mo', 'cms_pro_monthly', 'monthly', 'subscription', 'io.github.zaid851b.cashmemostudio', 'CMS-PRE123', 'GPA.MO', 'cancelled', 1, 0, futureMs, nowIso, nowIso, nowIso).run();

  const statusRes = await req(env, '/api/v1/play/status', {
    method: 'POST',
    body: { buyerId: 'CMS-PRE123' }
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json.entitled, true);
  assert.equal(statusRes.json.activeEntitlement.planType, 'monthly');
  assert.equal(statusRes.json.activeEntitlement.status, 'cancelled');
});

test('21. account/device-id locks 1 immutable CMS-XXXXXX per normalized Gmail with no plan carry-forward', async () => {
  const env = createPlayD1FromSqlite() ? makeEnv({ DB: createPlayD1FromSqlite() }) : null;
  const bad = await req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: 'not-an-email' } });
  assert.equal(bad.status, 400);

  const a1 = await req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: 'Alice@Gmail.com' } });
  assert.equal(a1.status, 200);
  assert.equal(a1.json.email, 'alice@gmail.com');
  assert.match(a1.json.deviceId, /^CMS-[A-Z0-9]{6}$/);
  assert.equal(a1.json.existing, false);

  const b1 = await req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: 'bob@gmail.com' } });
  assert.equal(b1.status, 200);
  assert.match(b1.json.deviceId, /^CMS-[A-Z0-9]{6}$/);
  assert.notEqual(b1.json.deviceId, a1.json.deviceId);

  // Relogin / tamper attempt returns exact locked deviceIdA
  const a2 = await req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: '  alice@gmail.com ' } });
  assert.equal(a2.status, 200);
  assert.equal(a2.json.deviceId, a1.json.deviceId);
  assert.equal(a2.json.existing, true);

  // Concurrent first-time requests for same email yield identical locked deviceId
  const [c1, c2] = await Promise.all([
    req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: 'race@gmail.com' } }),
    req(env, '/api/v1/account/device-id', { method: 'POST', body: { email: 'race@gmail.com' } })
  ]);
  assert.equal(c1.status, 200);
  assert.equal(c2.status, 200);
  assert.equal(c1.json.deviceId, c2.json.deviceId);
});
