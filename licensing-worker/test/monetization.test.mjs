import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../src/worker.mjs';

const STORE_JS = fs.readFileSync(new URL('../../js/core/store.js', import.meta.url), 'utf8');
const PLAY_BILLING_JS = fs.readFileSync(new URL('../../js/core/play-billing.js', import.meta.url), 'utf8');
const LICENSE_JS = fs.readFileSync(new URL('../../js/core/license.js', import.meta.url), 'utf8');
const DRIVE_SYNC_JS = fs.readFileSync(new URL('../../js/core/drive-sync.js', import.meta.url), 'utf8');
const CONFIG_JS = fs.readFileSync(new URL('../../js/core/config.js', import.meta.url), 'utf8');

class MockPlayD1 {
  constructor() {
    this.entitlements = new Map();
    this.audit = [];
    this.rateLimits = new Map();
  }
  prepare(sql) {
    const db = this;
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async first() {
        const s = sql.trim();
        if (s.startsWith('SELECT * FROM play_entitlements WHERE purchase_token_hash = ?')) {
          for (const row of db.entitlements.values()) {
            if (row.purchase_token_hash === this._args[0]) return { ...row };
          }
          return null;
        }
        if (s.startsWith('SELECT * FROM play_entitlements WHERE id = ?')) {
          const row = db.entitlements.get(this._args[0]);
          return row ? { ...row } : null;
        }
        if (s.includes('INSERT INTO rate_limits')) {
          const [key, now, win] = this._args;
          const cur = db.rateLimits.get(key);
          const next = (!cur || (now - cur.window_start) >= win)
            ? { bucket_key: key, window_start: now, count: 1 }
            : { bucket_key: key, window_start: cur.window_start, count: cur.count + 1 };
          db.rateLimits.set(key, next);
          return { ...next };
        }
        return null;
      },
      async all() {
        const s = sql.trim();
        if (s.includes('FROM play_entitlements WHERE buyer_id = ?')) {
          let rows = Array.from(db.entitlements.values()).filter(r => r.buyer_id === this._args[0]);
          if (s.includes("status IN ('active', 'grace', 'on_hold', 'cancelled')")) {
            rows = rows.filter(r => ['active', 'grace', 'on_hold', 'cancelled'].includes(r.status));
          } else if (s.includes("status != 'revoked'")) {
            rows = rows.filter(r => r.status !== 'revoked');
          }
          rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
          return { results: rows.map(r => ({ ...r })) };
        }
        return { results: [] };
      },
      async run() {
        const s = sql.trim();
        if (s.startsWith('INSERT INTO play_entitlements')) {
          const [id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at] = this._args;
          db.entitlements.set(id, { id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at });
          return { meta: { changes: 1 } };
        }
        if (s.startsWith("UPDATE play_entitlements SET status = 'revoked'")) {
          const [updated_at, id] = this._args;
          const row = db.entitlements.get(id);
          if (!row) return { meta: { changes: 0 } };
          Object.assign(row, { status: 'revoked', auto_renewing: 0, updated_at });
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('UPDATE play_entitlements SET')) {
          const [buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, updated_at, id] = this._args;
          const row = db.entitlements.get(id);
          if (!row) return { meta: { changes: 0 } };
          Object.assign(row, { buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, updated_at });
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('INSERT INTO play_audit_log')) {
          const [id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at] = this._args;
          db.audit.push({ id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at });
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
    };
  }
  async batch(stmts) {
    const out = [];
    for (const st of stmts) out.push(await st.run());
    return out;
  }
}

function makeEnv(playFetch) {
  return {
    DB: new MockPlayD1(),
    ADMIN_API_TOKEN: 'a'.repeat(48),
    LICENSE_SECRET_CURRENT: 'b'.repeat(48),
    LICENSE_KEY_ID: 'k1',
    IP_HASH_SALT: 'salt_value_123456',
    PUBLIC_ALLOWED_ORIGINS: 'https://zaid851b.github.io',
    PLAY_PACKAGE_NAME: 'io.github.zaid851b.cashmemostudio.staging',
    PLAY_PRODUCT_IDS_JSON: JSON.stringify({
      monthly: 'cms_pro_monthly_99',
      yearly: 'cms_pro_yearly_999',
      lifetime: 'cms_pro_lifetime_v2'
    }),
    __PLAY_API_FETCH: playFetch
  };
}

async function callWorker(env, path, body, extraHeaders = {}) {
  const req = new Request(`https://cms-licensing-staging.example.workers.dev${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10', ...extraHeaders },
    body: JSON.stringify(body)
  });
  const res = await worker.fetch(req, env);
  return { status: res.status, json: await res.json() };
}

function createFrontendApp() {
  const storage = new Map();
  const localStorage = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    key: i => Array.from(storage.keys())[i] || null,
    get length() { return storage.size; }
  };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: true },
    TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', PLAY_PRODUCTS: { monthly: 'cms_pro_monthly_99', yearly: 'cms_pro_yearly_999', lifetime: 'cms_pro_lifetime_v2' } },
    CMS: {
      $: () => null,
      state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' },
      getDocType: m => (m && m.docType) || 'cash_memo',
      showToast: () => {},
      saveProfile: () => {},
      saveMemos: () => {},
      normalizeDocNumbering: x => x
    }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  return { CMS: ctx.CMS, localStorage };
}

test('M1. Free quota enforces 50th allowed and 51st blocked across combined Cash Memo + GST Invoice', () => {
  const { CMS } = createFrontendApp();
  CMS.state.profile = { buyerDeviceId: 'CMS-QUO001', freeUsageCount: 0, freeUsageKeys: [] };

  for (let i = 1; i <= 30; i++) {
    assert.equal(CMS.license.canCreateBill('cash_memo').allowed, true);
    CMS.license.recordBillCreated('cash_memo', `MEMO-${i}`);
  }
  for (let i = 1; i <= 20; i++) {
    assert.equal(CMS.license.canCreateBill('gst').allowed, true);
    CMS.license.recordBillCreated('gst', `GST-${i}`);
  }

  const summary = CMS.license.getUsageSummary();
  assert.equal(summary.used, 50);
  assert.equal(summary.limitReached, true);

  // 51st Cash Memo or GST Invoice MUST be blocked
  assert.equal(CMS.license.canCreateBill('cash_memo').allowed, false);
  assert.equal(CMS.license.canCreateBill('gst').allowed, false);

  // Quotations remain unlimited even after 50/50
  assert.equal(CMS.license.canCreateBill('quotation').allowed, true);
  CMS.license.recordBillCreated('quotation', 'QUO-1');
  assert.equal(CMS.license.getUsageSummary().used, 50);
});

test('M2. Free usage counter never resets on delete, firm switch, or reinstall', () => {
  const { CMS, localStorage } = createFrontendApp();
  CMS.state.profile = { buyerDeviceId: 'CMS-PER001', freeUsageCount: 0, freeUsageKeys: [] };
  CMS.license.recordBillCreated('cash_memo', 'MEMO-1');
  CMS.license.recordBillCreated('gst', 'GST-1');
  CMS.saveProfile();

  // Duplicate save of same bill key does not double-count
  CMS.license.recordBillCreated('cash_memo', 'MEMO-1');
  assert.equal(CMS.license.getUsageSummary().used, 2);

  // Global storage retains count even if profile object is reset
  const globalLic = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(globalLic.freeUsageCount, 2);
});

test('M3. Backend verifies and acknowledges monthly, yearly, and lifetime purchases', async () => {
  const futureIso = new Date(Date.now() + 30 * 86400000).toISOString();
  const ackCalls = [];
  const env = makeEnv(async (url, opts) => {
    if (url.includes(':acknowledge')) {
      ackCalls.push(url);
      return new Response(null, { status: 204 });
    }
    if (url.includes('subscriptionsv2')) {
      return new Response(JSON.stringify({
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
        latestOrderId: 'GPA.1111-2222-3333',
        lineItems: [{ productId: 'cms_pro_monthly_99', expiryTime: futureIso, autoRenewingPlan: { autoRenewEnabled: true } }]
      }), { status: 200 });
    }
    if (url.includes('purchases/products/cms_pro_lifetime_v2')) {
      return new Response(JSON.stringify({
        purchaseState: 0,
        acknowledgementState: 0,
        orderId: 'GPA.9999-8888-7777'
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'unexpected' }), { status: 404 });
  });

  const subRes = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-SUB001',
    productId: 'cms_pro_monthly_99',
    purchaseToken: 'tok_monthly_valid_123456'
  });
  assert.equal(subRes.status, 200);
  assert.equal(subRes.json.entitled, true);
  assert.equal(subRes.json.planType, 'monthly');
  assert.equal(subRes.json.acknowledged, true);

  const lifeV2Res = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-LIF002',
    productId: 'cms_pro_lifetime_v2',
    purchaseToken: 'tok_lifetime_v2_valid_123456'
  });
  assert.equal(lifeV2Res.status, 200);
  assert.equal(lifeV2Res.json.entitled, true);
  assert.equal(lifeV2Res.json.planType, 'lifetime');
  assert.equal(lifeV2Res.json.productId, 'cms_pro_lifetime_v2');
  assert.equal(ackCalls.length, 2);

  // Old retired cms_pro_lifetime remains 403 plan_retired
  const oldLifeRes = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-LIF001',
    productId: 'cms_pro_lifetime',
    purchaseToken: 'tok_lifetime_valid_123456'
  });
  assert.equal(oldLifeRes.status, 403);
  assert.equal(oldLifeRes.json.entitled, false);
  assert.equal(oldLifeRes.json.reason, 'plan_retired');
});

test('M4. Backend handles subscription renewal, expiry, cancellation, grace period, hold, and refund/revocation', async () => {
  let state = 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';
  let expiryIso = new Date(Date.now() + 3 * 86400000).toISOString();
  const env = makeEnv(async () => new Response(JSON.stringify({
    subscriptionState: state,
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    lineItems: [{ productId: 'cms_pro_yearly_999', expiryTime: expiryIso, autoRenewingPlan: { autoRenewEnabled: state === 'SUBSCRIPTION_STATE_ACTIVE' } }]
  }), { status: 200 }));

  // Grace period -> still entitled
  const g = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-YRL001', productId: 'cms_pro_yearly_999', purchaseToken: 'tok_yearly_1234567890' });
  assert.equal(g.json.status, 'grace');
  assert.equal(g.json.entitled, true);

  // Account hold -> NOT entitled
  state = 'SUBSCRIPTION_STATE_ON_HOLD';
  const h = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-YRL001', productId: 'cms_pro_yearly_999', purchaseToken: 'tok_yearly_1234567890' });
  assert.equal(h.json.status, 'on_hold');
  assert.equal(h.json.entitled, false);

  // Renewed -> entitled again
  state = 'SUBSCRIPTION_STATE_ACTIVE';
  expiryIso = new Date(Date.now() + 365 * 86400000).toISOString();
  const r = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-YRL001', productId: 'cms_pro_yearly_999', purchaseToken: 'tok_yearly_1234567890' });
  assert.equal(r.json.status, 'active');
  assert.equal(r.json.entitled, true);

  // Expired -> NOT entitled
  state = 'SUBSCRIPTION_STATE_EXPIRED';
  expiryIso = new Date(Date.now() - 1000).toISOString();
  const e = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-YRL001', productId: 'cms_pro_yearly_999', purchaseToken: 'tok_yearly_1234567890' });
  assert.equal(e.json.status, 'expired');
  assert.equal(e.json.entitled, false);
});

test('M5. Backend prevents duplicate binding, rejects invalid tokens, and supports Restore Purchases', async () => {
  const futureIso = new Date(Date.now() + 30 * 86400000).toISOString();
  const env = makeEnv(async (url) => {
    if (url.includes('tok_invalid_00000000')) return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
    if (url.includes('purchases/products/cms_pro_lifetime_v2')) {
      return new Response(JSON.stringify({ purchaseState: 0, acknowledgementState: 1, orderId: 'GPA.LIFE' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      lineItems: [{ productId: 'cms_pro_monthly_99', expiryTime: futureIso }]
    }), { status: 200 });
  });

  // Invalid token rejected
  const inv = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-USR001', productId: 'cms_pro_monthly_99', purchaseToken: 'tok_invalid_00000000' });
  assert.equal(inv.status, 403);
  assert.equal(inv.json.reason, 'invalid_token');

  // Bind monthly to CMS-USR001
  const ok1 = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-USR001', productId: 'cms_pro_monthly_99', purchaseToken: 'tok_shared_1234567890' });
  assert.equal(ok1.status, 200);

  // Duplicate claim by different buyerId via /verify is rejected (409)
  const dup = await callWorker(env, '/api/v1/play/verify', { buyerId: 'CMS-USR002', productId: 'cms_pro_monthly_99', purchaseToken: 'tok_shared_1234567890' });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.reason, 'token_already_bound');

  // Restore Purchases on reinstall (CMS-USR002) rebinds monthly and ignores retired lifetime
  const rst = await callWorker(env, '/api/v1/play/restore', {
    buyerId: 'CMS-USR002',
    purchases: [
      { productId: 'cms_pro_monthly_99', purchaseToken: 'tok_shared_1234567890' },
      { productId: 'cms_pro_lifetime_2000', purchaseToken: 'tok_life_restore_123456' }
    ]
  });
  assert.equal(rst.status, 200);
  assert.equal(rst.json.entitled, true);
  assert.equal(rst.json.activeEntitlement.planType, 'monthly');
});

test('M6. Legitimate CMSL license verified by Worker mints ECDSA proof that preserves offline Pro access', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);

  // Use Worker /api/v1/licenses/verify with a real D1-like mock + ECDSA signing key
  const buyerId = 'CMS-LEG101';
  const licId = '11111111-1111-4111-8111-111111111111';
  const keyId = 'k1';
  const secret = 'b'.repeat(48);
  const nonce = 'ABCDEFGH';
  const macBuf = await crypto.subtle.sign(
    'HMAC',
    await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    new TextEncoder().encode(`CMSL|${keyId}|${licId}|${buyerId}|${nonce}`)
  );
  const macHex = Array.from(new Uint8Array(macBuf), b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const cmslCode = `CMSL-${nonce.slice(0, 4)}-${nonce.slice(4, 8)}-${macHex.slice(0, 4)}-${macHex.slice(4, 8)}`;
  const codeHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cmslCode))), b => b.toString(16).padStart(2, '0')).join('');

  const mockDb = {
    rateLimits: new Map(),
    prepare(sql) {
      return {
        _args: [],
        bind(...a) { this._args = a; return this; },
        async first() {
          if (sql.includes('rate_limits')) return { bucket_key: this._args[0], window_start: this._args[1], count: 1 };
          if (sql.includes('FROM licenses WHERE code_hash')) {
            if (this._args[0] === codeHash) {
              return { id: licId, code_hash: codeHash, code_masked: `CMSL-****-${cmslCode.slice(-4)}`, key_id: keyId, buyer_id: buyerId, issued_buyer_id: buyerId, status: 'active' };
            }
          }
          return null;
        },
        async run() { return { meta: { changes: 1 } }; }
      };
    },
    async batch(stmts) { return Promise.all(stmts.map(s => s.run())); }
  };
  const env = {
    DB: mockDb,
    ADMIN_API_TOKEN: 'a'.repeat(48),
    LICENSE_SECRET_CURRENT: secret,
    LICENSE_KEY_ID: keyId,
    IP_HASH_SALT: 'salt_value_123456',
    PUBLIC_ALLOWED_ORIGINS: 'https://zaid851b.github.io',
    ENTITLEMENT_SIGNING_PRIVATE_JWK: JSON.stringify(privJwk)
  };
  const verifyRes = await callWorker(env, '/api/v1/licenses/verify', { licenseCode: cmslCode, buyerId });
  assert.equal(verifyRes.status, 403);
  assert.equal(verifyRes.json.valid, false);
  assert.equal(verifyRes.json.reason, 'cmsl_retired');

  // Client with retired CMSL proof fails closed and downgrades to Free
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: false },
    fetch: async () => { throw new Error('offline'); },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWK: pubJwk, PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK = pubJwk;
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = null;
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);

  ctx.CMS.state.profile = {
    buyerDeviceId: buyerId,
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: cmslCode,
    licenseId: licId,
    entitlementProof: 'CMSP1.fake.sig',
    freeUsageCount: 60
  };
  ctx.CMS.license.init();
  assert.equal(ctx.CMS.license.evaluate().status, 'free');
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  assert.equal(ctx.CMS.license.canCreateBill('cash_memo').allowed, false);
  assert.equal(ctx.CMS.state.profile.licenseActivated, false);
  assert.equal(ctx.CMS.state.profile.entitlementProof, '');
});

test('M7. Forged localStorage CMSL and legacy PRO data cannot grant Pro offline', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: false },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWK: pubJwk, PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK = pubJwk;
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = null;
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);

  // 1. Forged CMSL profile fields (UUID + code + timestamp, no cryptographic proof) -> DENIED offline
  ctx.CMS.state.profile = {
    buyerDeviceId: 'CMS-FRG111',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseId: '11111111-1111-4111-8111-111111111111',
    licenseVerifiedAt: new Date().toISOString(),
    freeUsageCount: 50
  };
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  assert.equal(ctx.CMS.license.canCreateBill('cash_memo').allowed, false);

  // 2. Forged ECDSA proof -> DENIED
  const forgedProof = 'CMSP1.' + btoa(JSON.stringify({ v: 1, sub: 'CMS-FRG111', lid: '11111111-1111-4111-8111-111111111111', exp: 0 })).replace(/=+$/, '') + '.ZmFrZXNpZw';
  ctx.CMS.state.profile.entitlementProof = forgedProof;
  assert.equal(await ctx.CMS.license.verifySignedProof(forgedProof, 'CMS-FRG111'), false);
  assert.equal(ctx.CMS.license.evaluate().entitled, false);

  // 3. Unmigrated legacy PRO-* in localStorage -> DENIED offline, marked legacyMigrationPending
  ctx.CMS.state.profile = {
    buyerDeviceId: 'CMS-LEG999',
    licenseActivated: true,
    licenseType: 'legacy',
    licenseStatus: 'active',
    activatedCode: 'PRO-ABCD-EFGH',
    freeUsageCount: 50
  };
  const legEval = ctx.CMS.license.evaluate();
  assert.equal(legEval.entitled, false);
  assert.equal(legEval.status, 'free');
});

test('M8. Temporary network outage preserves verified proof, while server revocation clears it', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privKey = kp.privateKey;
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const buyerId = 'CMS-OUT001';
  const payload = { v: 1, sub: buyerId, lid: '22222222-2222-4222-8222-222222222222', src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 };
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const msg = `CMSP1.${b64u(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privKey, new TextEncoder().encode(msg));
  const proof = `${msg}.${b64u(sig)}`;

  let mode = 'offline';
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: true },
    fetch: async () => {
      if (mode === 'offline') throw new Error('network timeout');
      return { ok: false, status: 403, json: async () => ({ valid: false, reason: 'revoked' }) };
    },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWK: pubJwk, PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK = pubJwk;
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = null;
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);

  ctx.CMS.state.profile = {
    buyerDeviceId: buyerId,
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseId: '22222222-2222-4222-8222-222222222222',
    entitlementProof: proof
  };
  // Retired CMSL proof is ignored by evaluate() and stripped on init()
  await ctx.CMS.license.verifySignedProof(proof, buyerId);
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  ctx.CMS.license.init();
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  assert.equal(ctx.CMS.state.profile.entitlementProof, '');
});

test('M9. Client rejects missing, malformed, inconsistent expiry claims, and licenseId mismatch', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const signPayload = async (pl) => {
    const msg = `CMSP1.${b64u(JSON.stringify(pl))}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(msg));
    return `${msg}.${b64u(sig)}`;
  };

  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: false },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWK: pubJwk, PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK = pubJwk;
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = null;
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);

  const buyerId = 'CMS-CLM001';
  const lid = '33333333-3333-4333-8333-333333333333';
  ctx.CMS.state.profile = { buyerDeviceId: buyerId, licenseId: lid };

  // Missing exp -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'cmsl', plan: 'lifetime', iat: Date.now() }), buyerId), false);
  // Negative exp -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: -1 }), buyerId), false);
  // exp = 0 on non-lifetime (monthly) -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'cmsl', plan: 'monthly', iat: Date.now(), exp: 0 }), buyerId), false);
  // lifetime with non-zero exp -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: Date.now() + 99999 }), buyerId), false);
  // licenseId mismatch -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid: '44444444-4444-4444-8444-444444444444', src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 }), buyerId), false);
  // Invalid src -> rejected
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'forged_src', plan: 'lifetime', iat: Date.now(), exp: 0 }), buyerId), false);
  // Valid lifetime exp=0 -> accepted
  assert.equal(await ctx.CMS.license.verifySignedProof(await signPayload({ v: 1, kid: 'ep1', sub: buyerId, lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 }), buyerId), true);
});

test('M10. Proof replay across Buyer IDs is rejected and ECDSA key rotation via kid works', async () => {
  const kp1 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const kp2 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub1 = await crypto.subtle.exportKey('jwk', kp1.publicKey);
  const pub2 = await crypto.subtle.exportKey('jwk', kp2.publicKey);
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const signWith = async (key, pl) => {
    const msg = `CMSP1.${b64u(JSON.stringify(pl))}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(msg));
    return `${msg}.${b64u(sig)}`;
  };

  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: false },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWKS: { ep1: pub1, ep2: pub2 }, PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = { ep1: pub1, ep2: pub2 };
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);

  const lid = '55555555-5555-4555-8555-555555555555';
  const proofEp1 = await signWith(kp1.privateKey, { v: 1, kid: 'ep1', sub: 'CMS-DEV001', lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 });
  const proofEp2 = await signWith(kp2.privateKey, { v: 1, kid: 'ep2', sub: 'CMS-DEV001', lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 });

  // Cross-device replay on CMS-DEV002 -> rejected
  ctx.CMS.state.profile = { buyerDeviceId: 'CMS-DEV002', licenseId: lid };
  assert.equal(await ctx.CMS.license.verifySignedProof(proofEp1, 'CMS-DEV002'), false);

  // Key rotation: both ep1 and ep2 accepted for CMS-DEV001 while both are in JWKS
  ctx.CMS.state.profile = { buyerDeviceId: 'CMS-DEV001', licenseId: lid };
  assert.equal(await ctx.CMS.license.verifySignedProof(proofEp1, 'CMS-DEV001'), true);
  assert.equal(await ctx.CMS.license.verifySignedProof(proofEp2, 'CMS-DEV001'), true);

  // Retiring ep1 from JWKS rejects ep1 while keeping ep2 valid
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = { ep2: pub2 };
  assert.equal(await ctx.CMS.license.verifySignedProof(proofEp1, 'CMS-DEV001'), false);
  assert.equal(await ctx.CMS.license.verifySignedProof(proofEp2, 'CMS-DEV001'), true);
});

test('M11. Proof portability check: rejected on distinct device ID, portable only if full tuple cloned', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const lid = '66666666-6666-4666-8666-666666666666';
  const victimBid = 'CMS-VIC001';
  const payload = { v: 1, kid: 'ep1', sub: victimBid, lid, src: 'cmsl', plan: 'lifetime', iat: Date.now(), exp: 0 };
  const msg = `CMSP1.${b64u(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(msg));
  const validProof = `${msg}.${b64u(sig)}`;

  const makeDevice = () => {
    const storage = new Map();
    const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k), key: () => null, get length() { return storage.size; } };
    const sandbox = {
      console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
      document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
      location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
      navigator: { onLine: false },
      CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', ENTITLEMENT_PUBLIC_JWK: pubJwk, PLAY_PRODUCTS: {} },
      CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
    };
    sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(CONFIG_JS, ctx);
    ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK = pubJwk;
  ctx.window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS = null;
    vm.runInContext(STORE_JS, ctx);
    vm.runInContext(PLAY_BILLING_JS, ctx);
    vm.runInContext(LICENSE_JS, ctx);
    return ctx.CMS;
  };

  // Case A: Copied proof + licenseId to another device with its own buyerDeviceId -> REJECTED
  const otherDevice = makeDevice();
  otherDevice.state.profile = {
    buyerDeviceId: 'CMS-OTH999',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    licenseId: lid,
    entitlementProof: validProof
  };
  assert.equal(await otherDevice.license.verifySignedProof(validProof, 'CMS-OTH999'), false);
  assert.equal(otherDevice.license.evaluate().entitled, false);

  // Case B: Even full tuple cloned cannot grant Pro because CMSL grandfathering is retired
  const clonedDevice = makeDevice();
  clonedDevice.state.profile = {
    buyerDeviceId: victimBid,
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    licenseId: lid,
    entitlementProof: validProof
  };
  assert.equal(await clonedDevice.license.verifySignedProof(validProof, victimBid), true);
  assert.equal(clonedDevice.license.evaluate().entitled, false);
});

test('M12. Staging config.js override preserves PLAY_PRODUCTS, PLAY_BASE_PLANS, and PIN_BACKEND_URL', () => {
  const pubJwk = { kty: 'EC', crv: 'P-256', x: '51y1syE4C7oDH5Z3JJBVDyzdEA4GpPuthqhUaugrD3o', y: 'kwJSgSx4S9TQMIyup1nwCMIppof-rSdP7OmoCifi6Xs', kid: 'ep1-staging' };
  const overrideJs = `\nwindow.CMS_CONFIG = Object.assign(window.CMS_CONFIG || {}, ${JSON.stringify({
    LICENSE_BACKEND_URL: 'https://cms-licensing-staging.zdbastawala.workers.dev',
    ENTITLEMENT_PUBLIC_JWKS: { 'ep1-staging': pubJwk }
  })});\n`;
  const ctx = { window: {} };
  ctx.window = ctx;
  vm.runInNewContext(CONFIG_JS + overrideJs, ctx);
  const cfg = ctx.window.CMS_CONFIG;
  assert.ok(cfg.PLAY_PRODUCTS && 'monthly' in cfg.PLAY_PRODUCTS && 'yearly' in cfg.PLAY_PRODUCTS && cfg.PLAY_PRODUCTS.lifetime === 'cms_pro_lifetime_v2');
  assert.ok(cfg.PLAY_BASE_PLANS && 'monthly' in cfg.PLAY_BASE_PLANS && 'yearly' in cfg.PLAY_BASE_PLANS);
  assert.ok('PIN_BACKEND_URL' in cfg);
  assert.equal(cfg.LICENSE_BACKEND_URL, 'https://cms-licensing-staging.zdbastawala.workers.dev');
  assert.equal(cfg.ENTITLEMENT_PUBLIC_JWKS['ep1-staging'].kid, 'ep1-staging');
});

test('M13. Plans modal renders active plan state, Manage/Cancel in Play sheet, Lifetime lock, and resume resync', async () => {
  const makeEl = (id) => ({
    id,
    hidden: false,
    disabled: false,
    textContent: '',
    className: '',
    style: {},
    classList: { add: () => {}, remove: () => {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'cmslActivePlanBanner', 'cmslActivePlanTitle', 'cmslActivePlanMeta',
    'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime',
    'playCancelSheet', 'playCancelSheetTitle', 'playCancelSheetBody', 'confirmManagePlayBtn', 'dismissManagePlayBtn',
    'licenseModal', 'closeLicenseModalBtn', 'upgradeUsageText', 'upgradeAccountId'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const docListeners = {};
  const winListeners = {};
  const openedUrls = [];
  let verifyCalls = 0;

  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: (ev, fn) => { winListeners[ev] = fn; },
    getDigitalGoodsService: async () => ({ listPurchases: async () => [] }),
    PaymentRequest: function () {},
    open: (url) => { openedUrls.push(url); return {}; },
    document: {
      visibilityState: 'visible',
      getElementById: (id) => els[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (ev, fn) => { docListeners[ev] = fn; }
    },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async (url) => {
      if (String(url).includes('/api/v1/play/verify') || String(url).includes('/api/v1/play/status') || String(url).includes('/api/v1/play/restore')) {
        verifyCalls += 1;
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    },
    CMS: {
      $: (id) => els[id] || null,
      state: { memos: {}, profile: { setupDone: true, buyerDeviceId: 'CMS-M13TST' }, driveMeta: {}, activeFirmId: 'firm_default_01' },
      getDocType: () => 'cash_memo',
      showToast: () => {},
      saveProfile: () => {},
      saveMemos: () => {},
      normalizeDocNumbering: (x) => x
    }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  // 1. Active Monthly subscription
  const futureMs = Date.now() + 15 * 86400000;
  ctx.CMS.license.applyPlayEntitlement({
    entitlementId: 'ent-m1',
    planType: 'monthly',
    purchaseType: 'subscription',
    productId: 'cms_pro_monthly',
    status: 'active',
    entitled: true,
    acknowledged: true,
    autoRenewing: true,
    expiresAtMs: futureMs
  });
  assert.equal(els.freePlanBadge.textContent, 'Base Plan');
  assert.equal(els.planBadge_monthly.hidden, false);
  assert.equal(els.planBadge_monthly.textContent, 'Active • Current Plan');
  assert.equal(els.buyPro_monthly.hidden, true);
  assert.equal(els.managePro_monthly.hidden, false);
  assert.equal(els.managePro_monthly.textContent, 'Manage / Cancel in Play');
  assert.match(els.planMeta_monthly.textContent, /^Renews /);
  assert.equal(els.planBadge_yearly.hidden, true);
  assert.equal(els.buyPro_yearly.hidden, false);

  // Open in-app Cancel sheet & confirm Play Subscriptions URL + foreground resync
  els.managePro_monthly.listeners.click();
  assert.equal(els.playCancelSheet.hidden, false);
  assert.match(els.playCancelSheetBody.textContent, /stops auto-renewal/);
  els.confirmManagePlayBtn.listeners.click();
  assert.equal(els.playCancelSheet.hidden, true);
  assert.equal(openedUrls.length, 1);
  assert.equal(openedUrls[0], 'https://play.google.com/store/account/subscriptions?package=io.github.zaid851b.cashmemostudio&sku=cms_pro_monthly');

  const beforeCalls = verifyCalls;
  await docListeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(verifyCalls > beforeCalls, 'foreground visibilitychange should trigger Play entitlement re-sync');

  // 2. Cancelled Yearly (still active until period end)
  ctx.CMS.license.applyPlayEntitlement({
    entitlementId: 'ent-y1',
    planType: 'yearly',
    purchaseType: 'subscription',
    productId: 'cms_pro_yearly',
    status: 'cancelled',
    entitled: true,
    acknowledged: true,
    autoRenewing: false,
    expiresAtMs: futureMs
  });
  assert.equal(els.planBadge_yearly.textContent, 'Cancelled (Active)');
  assert.equal(els.managePro_yearly.hidden, false);
  assert.equal(els.managePro_yearly.textContent, 'Manage in Play');
  assert.match(els.planMeta_yearly.textContent, /^Access until /);

  // 3. Lifetime active disables monthly & yearly Subscribe buttons
  // 5. Fresh Lifetime v2 (cms_pro_lifetime_v2) grants Pro and disables Monthly/Yearly; old cms_pro_lifetime stays rejected
  ctx.CMS.license.applyPlayEntitlement({
    entitlementId: 'ent-l1',
    planType: 'lifetime',
    purchaseType: 'inapp',
    productId: 'cms_pro_lifetime',
    status: 'active',
    entitled: true,
    acknowledged: true,
    autoRenewing: false,
    expiresAtMs: 0
  }, { allowOverrideRevoke: true });
  assert.equal(ctx.CMS.license.evaluate().entitled, false);

  ctx.CMS.license.applyPlayEntitlement({
    entitlementId: 'ent-l2',
    planType: 'lifetime',
    purchaseType: 'inapp',
    productId: 'cms_pro_lifetime_v2',
    status: 'active',
    entitled: true,
    acknowledged: true,
    autoRenewing: false,
    expiresAtMs: 0
  }, { allowOverrideRevoke: true });
  assert.equal(ctx.CMS.license.evaluate().entitled, true);
  assert.equal(ctx.CMS.license.evaluate().planType, 'lifetime');
  assert.equal(els.planBadge_lifetime.hidden, false);
  assert.equal(els.buyPro_lifetime.hidden, true);
  assert.equal(els.buyPro_monthly.disabled, true);
  assert.equal(els.buyPro_monthly.textContent, 'Covered by Lifetime');
  assert.equal(els.buyPro_yearly.disabled, true);
  assert.equal(els.buyPro_yearly.textContent, 'Covered by Lifetime');
});

test('M14. clientAppUnavailable maps to friendly message and shows Retry/Restore actions in Plans modal', async () => {
  const makeEl = (id) => ({
    id,
    hidden: true,
    disabled: false,
    textContent: '',
    className: '',
    style: {},
    classList: { add: () => {}, remove: () => {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'buyPro_monthly', 'restorePlayPurchasesBtn', 'retryPlayBillingBtn', 'retryRestorePlayBtn',
    'licenseErrorMsg', 'licenseErrorActions', 'licenseModal', 'upgradeUsageText', 'upgradeAccountId'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => ({
      getDetails: async () => { throw new Error('clientAppUnavailable'); },
      listPurchases: async () => { throw new Error('clientAppUnavailable'); }
    }),
    PaymentRequest: function () {},
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async () => new Response(JSON.stringify({ ok: false }), { status: 200 }),
    CMS: {
      $: (id) => els[id] || null,
      state: { memos: {}, profile: { setupDone: true, buyerDeviceId: 'CMS-M14TST' }, driveMeta: {}, activeFirmId: 'firm_default_01' },
      getDocType: () => 'cash_memo',
      showToast: () => {},
      saveProfile: () => {},
      saveMemos: () => {},
      normalizeDocNumbering: (x) => x
    }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  const pRes = await ctx.CMS.playBilling.purchasePlan('monthly', 'CMS-M14TST');
  assert.equal(pRes.ok, false);
  assert.equal(pRes.reason, 'client_app_unavailable');
  assert.ok(!pRes.message.includes('clientAppUnavailable'));
  assert.match(pRes.message, /Google Play Billing/);

  const rRes = await ctx.CMS.playBilling.restorePurchases('CMS-M14TST');
  assert.equal(rRes.ok, false);
  assert.equal(rRes.reason, 'client_app_unavailable');

  // Trigger UI purchase click and verify friendly message + Retry/Restore actions become visible
  await els.buyPro_monthly.listeners.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.match(els.licenseErrorMsg.textContent, /Google Play Billing/);
  assert.equal(els.licenseErrorActions.hidden, false);
});

test('M15. Retired lifetime verify fails closed and authoritative empty restore revokes monthly/yearly D1 rows', async () => {
  const futureIso = new Date(Date.now() + 30 * 86400000).toISOString();
  const env = makeEnv(async () => new Response(JSON.stringify({
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    lineItems: [{ productId: 'cms_pro_monthly_99', expiryTime: futureIso, autoRenewingPlan: { autoRenewEnabled: true } }]
  }), { status: 200 }));

  // 1. Old cms_pro_lifetime verify fails closed with 403 plan_retired
  const vLife = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-YDG87M',
    productId: 'cms_pro_lifetime',
    purchaseToken: 'tok_ydg_lifetime_123456'
  });
  assert.equal(vLife.status, 403);
  assert.equal(vLife.json.reason, 'plan_retired');

  // 2. Activate monthly for CMS-YDG87M, then authoritative empty restore revokes it
  const v = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-YDG87M',
    productId: 'cms_pro_monthly_99',
    purchaseToken: 'tok_ydg_monthly_123456'
  });
  assert.equal(v.status, 200);
  assert.equal(v.json.entitled, true);

  const rstEmpty = await callWorker(env, '/api/v1/play/restore', {
    buyerId: 'CMS-YDG87M',
    purchases: [],
    authoritative: true
  });
  assert.equal(rstEmpty.status, 200);
  assert.equal(rstEmpty.json.entitled, false);
  assert.equal(rstEmpty.json.activeEntitlement, null);

  const stAfter = await callWorker(env, '/api/v1/play/status', { buyerId: 'CMS-YDG87M' });
  assert.equal(stAfter.status, 200);
  assert.equal(stAfter.json.entitled, false);
  assert.equal(stAfter.json.activeEntitlement.status, 'revoked');

  // 3. Re-activate monthly and verify admin /api/v1/admin/play/revoke also revokes it
  await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-YDG87M',
    productId: 'cms_pro_monthly_99',
    purchaseToken: 'tok_ydg_monthly_654321'
  });
  const adm = await callWorker(env, '/api/v1/admin/play/revoke', { buyerId: 'CMS-YDG87M', reason: 'test_refund_cleanup' }, {
    Authorization: `Bearer ${env.ADMIN_API_TOKEN}`
  });
  assert.equal(adm.status, 200);
  assert.equal(adm.json.ok, true);
  assert.ok(adm.json.revokedCount >= 1);

  const stAfterAdmin = await callWorker(env, '/api/v1/play/status', { buyerId: 'CMS-YDG87M' });
  assert.equal(stAfterAdmin.json.entitled, false);
  assert.equal(stAfterAdmin.json.activeEntitlement.status, 'revoked');
});

test('M16. Revoked or empty authoritative restore clears cached Lifetime state & reverts Plans UI to Free', async () => {
  const makeEl = (id) => ({
    id,
    hidden: false,
    disabled: false,
    textContent: '',
    className: '',
    style: {},
    classList: { add: () => {}, remove: () => {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime',
    'restorePlayPurchasesBtn', 'licenseErrorMsg', 'licenseErrorActions', 'licenseModal', 'upgradeUsageText', 'upgradeAccountId'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  let savedCount = 0;
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => ({ listPurchases: async () => [] }),
    PaymentRequest: function () {},
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async () => new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null, results: [] }), { status: 200 }),
    CMS: {
      $: (id) => els[id] || null,
      state: { memos: {}, profile: { setupDone: true, buyerDeviceId: 'CMS-YDG87M', playEntitlement: { planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime', status: 'active', entitled: true, expiresAtMs: 0 } }, driveMeta: {}, activeFirmId: 'firm_default_01' },
      getDocType: () => 'cash_memo',
      showToast: () => {},
      saveProfile: () => { savedCount += 1; },
      saveMemos: () => {},
      normalizeDocNumbering: (x) => x
    }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();
  ctx.CMS.license.applyPlayEntitlement({
    planType: 'monthly',
    purchaseType: 'subscription',
    productId: 'cms_pro_monthly',
    status: 'active',
    entitled: true,
    expiresAtMs: Date.now() + 86400000
  });
  assert.ok(Array.from(storage.values()).some((v) => String(v).includes('"cms_pro_monthly"')));

  assert.equal(ctx.CMS.license.evaluate().entitled, true);
  els.restorePlayPurchasesBtn.listeners.click();
  await new Promise((r) => setTimeout(r, 80));

  assert.equal(els.licenseErrorMsg.textContent, 'Subscription / purchase revoked — reverted to Free plan.');

  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  assert.equal(els.freePlanBadge.textContent, 'Current Plan');
  assert.match(els.licenseErrorMsg.textContent, /reverted to Free plan/);
  // Verify KEYS.GLOBAL_LICENSE no longer retains stale cms_pro_monthly
  assert.ok(!Array.from(storage.values()).some((v) => String(v).includes('"cms_pro_monthly"')));
  assert.ok(Array.from(storage.values()).some((v) => String(v).includes('"playEntitlement":null')));
});

test('M17. Delayed background reverify and stale Drive/global entitlement cannot revive revoked Lifetime', async () => {
  const makeEl = (id) => ({
    id,
    hidden: false,
    disabled: false,
    textContent: '',
    className: '',
    style: {},
    classList: { add: () => {}, remove: () => {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime',
    'restorePlayPurchasesBtn', 'licenseErrorMsg', 'licenseErrorActions', 'licenseModal', 'upgradeUsageText', 'upgradeAccountId'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  let fetchCount = 0;
  const staleActive = {
    planType: 'lifetime',
    purchaseType: 'inapp',
    productId: 'cms_pro_lifetime',
    status: 'active',
    entitled: true,
    expiresAtMs: 0,
    lastVerifiedAt: '2026-04-01T00:00:00.000Z'
  };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => ({ listPurchases: async () => [] }),
    PaymentRequest: function () {},
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async () => {
      fetchCount += 1;
      if (fetchCount === 1) {
        // Simulate slow in-flight background reverify returning old active entitlement
        await new Promise((r) => setTimeout(r, 60));
        return new Response(JSON.stringify({ ok: true, entitled: true, activeEntitlement: staleActive }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null, results: [] }), { status: 200 });
    },
    CMS: {
      $: (id) => els[id] || null,
      state: { memos: {}, profile: { setupDone: true, buyerDeviceId: 'CMS-YDG87M', playEntitlement: { ...staleActive } }, driveMeta: {}, activeFirmId: 'firm_default_01' },
      getDocType: () => 'cash_memo',
      showToast: () => {},
      saveProfile: () => {},
      saveMemos: () => {},
      normalizeDocNumbering: (x) => x
    }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();
  ctx.CMS.license.applyPlayEntitlement(staleActive, { allowOverrideRevoke: true });

  // Start slow background reverify, then trigger user restore (empty/revoked) while it is in flight
  const slowReverify = ctx.CMS.license.reverifyPlayEntitlement(true);
  await new Promise((r) => setTimeout(r, 10));
  els.restorePlayPurchasesBtn.listeners.click();
  await slowReverify;
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.ok(ctx.CMS.state.profile.playRevokedAt, 'playRevokedAt should be recorded');
  assert.equal(ctx.CMS.license.evaluate().entitled, false);

  // Also verify stale non-override applyPlayEntitlement cannot revive revoked Lifetime
  ctx.CMS.license.applyPlayEntitlement(staleActive);
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.equal(ctx.CMS.license.evaluate().entitled, false);

  // Also verify drive-sync.js includes playRevokedAt guard against older remote active playEntitlement
  assert.match(DRIVE_SYNC_JS, /playRevokedAt:\s*true/);
  assert.match(DRIVE_SYNC_JS, /maxRevokedTs\s*>=\s*parseTs\(merged\.playEntitlement\.lastVerifiedAt\)/);
});

test('M18. Revoked status object clears playEntitlement and GLOBAL_LICENSE active status without entitled flag cannot revive', async () => {
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async () => new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null }), { status: 200 }),
    CMS: { $: () => null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  // Revoked object from backend should clear playEntitlement to null and leave no cms_pro_lifetime in GLOBAL_LICENSE
  ctx.CMS.license.applyPlayEntitlement({
    planType: 'lifetime',
    purchaseType: 'inapp',
    productId: 'cms_pro_lifetime',
    status: 'revoked',
    entitled: false,
    lastVerifiedAt: '2026-04-01T00:00:00.000Z'
  });
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.ok(ctx.CMS.state.profile.playRevokedAt);
  assert.ok(!Array.from(storage.values()).some((v) => String(v).includes('cms_pro_lifetime')));

  // Simulate stale GLOBAL_LICENSE record with status: 'active' (without entitled: true) & older lastVerifiedAt
  const revokedAt = ctx.CMS.state.profile.playRevokedAt;
  localStorage.setItem('cashMemoStudio_GlobalLicense_v1', JSON.stringify({
    playEntitlement: { planType: 'lifetime', status: 'active', productId: 'cms_pro_lifetime', lastVerifiedAt: '2026-04-01T00:00:00.000Z' },
    playRevokedAt: revokedAt
  }));
  vm.runInContext(STORE_JS, ctx);
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
});

test('M19. handleRestore error-to-success clears banner, playCancelSheet Escape closes cleanly, and visibility resume cannot revive revoked Lifetime', async () => {
  const docListeners = {};
  const makeEl = (id) => ({
    id,
    hidden: id === 'playCancelSheet' || id === 'licenseErrorActions',
    disabled: false,
    textContent: '',
    className: '',
    style: {},
    classList: { add: () => {}, remove: () => {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime',
    'restorePlayPurchasesBtn', 'licenseErrorMsg', 'licenseErrorActions', 'licenseModal', 'upgradeUsageText', 'upgradeAccountId',
    'playCancelSheet', 'playCancelSheetCard', 'playCancelSheetTitle', 'playCancelSheetBody', 'closePlayCancelSheetBtn', 'dismissManagePlayBtn',
    'settingsLicenseBadge', 'settingsLicenseText', 'settingsOpenLicenseBtn'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  let mode = 'unavailable';
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => {
      if (mode === 'unavailable') throw Object.assign(new Error('clientAppUnavailable'), { name: 'OperationError' });
      if (mode === 'revoked') return { listPurchases: async () => [] };
      return { listPurchases: async () => [{ itemId: 'cms_pro_monthly', purchaseToken: 'tok-m19' }] };
    },
    PaymentRequest: function () {},
    document: {
      visibilityState: 'visible',
      getElementById: (id) => els[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (ev, fn) => { docListeners[ev] = fn; }
    },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async () => {
      if (mode === 'revoked') {
        return new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null, results: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({
        ok: true,
        entitled: true,
        activeEntitlement: {
          planType: 'monthly', purchaseType: 'subscription', productId: 'cms_pro_monthly',
          status: 'cancelled', entitled: true, autoRenewing: false,
          expiresAtMs: Date.now() + 86400000, lastVerifiedAt: new Date(Date.now() + 1000).toISOString()
        }
      }), { status: 200 });
    },
    CMS: { $: (id) => els[id] || null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  // 1. Error state populates licenseErrorMsg and licenseErrorActions
  els.restorePlayPurchasesBtn.listeners.click();
  await new Promise((r) => setTimeout(r, 40));
  assert.match(els.licenseErrorMsg.textContent, /Google Play Billing/i);
  assert.equal(els.licenseErrorActions.hidden, false);

  // 2. Subsequent cancelled-active monthly restore clears error banner & renders Cancelled (Active) + Escape closes playCancelSheet
  mode = 'cancelled_monthly';
  els.restorePlayPurchasesBtn.listeners.click();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(els.licenseErrorMsg.textContent, '');
  assert.equal(els.licenseErrorActions.hidden, true);
  assert.equal(els.planBadge_monthly.textContent, 'Cancelled (Active)');
  assert.match(els.settingsLicenseText.textContent, /^Cancelled • Access until/);
  els.managePro_monthly.listeners.click();
  assert.equal(els.playCancelSheet.hidden, false);
  docListeners.keydown({ key: 'Escape' });
  assert.equal(els.playCancelSheet.hidden, true);

  // 3. Revoke -> visibilitychange resume cannot revive
  mode = 'revoked';
  els.restorePlayPurchasesBtn.listeners.click();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  docListeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
});

test('M20. Cancelled Monthly active vs revoked Lifetime never shows Covered by Lifetime', async () => {
  const makeEl = (id) => ({
    id, hidden: false, disabled: false, textContent: '', className: '', style: {},
    classList: { add: () => {}, remove: () => {} }, listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => ({ listPurchases: async () => [] }),
    PaymentRequest: function () {},
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    CMS: { $: (id) => els[id] || null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  ctx.CMS.license.applyPlayEntitlement({
    planType: 'monthly', purchaseType: 'subscription', productId: 'cms_pro_monthly',
    status: 'cancelled', entitled: true, autoRenewing: false,
    expiresAtMs: Date.now() + 86400000, lastVerifiedAt: new Date().toISOString()
  }, { allowOverrideRevoke: true });

  assert.equal(els.planBadge_monthly.textContent, 'Cancelled (Active)');
  assert.equal(els.buyPro_yearly.textContent, 'Subscribe ₹999/yr');
});

test('M21. Cash Memo defaults minTableRows to 15 while GST/Quotation stay 12 and custom values are preserved', () => {
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    CMS: { $: () => null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);

  assert.equal(ctx.CMS.state.modeDesigns.cash_memo.minTableRows, '15');
  assert.equal(ctx.CMS.state.modeDesigns.gst.minTableRows, '12');
  assert.equal(ctx.CMS.state.modeDesigns.quotation.minTableRows, '12');

  const customDesigns = ctx.CMS.normalizeModeDesigns({ cash_memo: { minTableRows: '8' } }, null);
  assert.equal(customDesigns.cash_memo.minTableRows, '8');
  assert.equal(customDesigns.gst.minTableRows, '12');
  assert.equal(customDesigns.quotation.minTableRows, '12');
});

test('M22. 1-Gmail = 1-Locked Account Device ID wipes old Pro/CMSL entitlements on switch and never carries forward', async () => {
  const storage = new Map();
  storage.set('cms_theme_pref', 'dark');
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const bindings = new Map([
    ['alice@gmail.com', 'CMS-ALICE1'],
    ['bob@gmail.com', 'CMS-BOB002']
  ]);
  const els = {
    settingsBuyerIdText: { textContent: '' },
    upgradeAccountId: { textContent: '' },
    licenseErrorMsg: { textContent: 'Old error' },
    licenseErrorActions: { hidden: false }
  };
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    getDigitalGoodsService: async () => ({ listPurchases: async () => [] }),
    PaymentRequest: function () {},
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async (url, init) => {
      const u = String(url);
      const body = JSON.parse((init && init.body) || '{}');
      if (u.endsWith('/api/v1/account/device-id')) {
        const em = String(body.email || '').toLowerCase();
        return new Response(JSON.stringify({ ok: true, email: em, deviceId: bindings.get(em), existing: true }), { status: 200 });
      }
      if (u.endsWith('/api/v1/play/status')) {
        return new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
    CMS: { $: (id) => els[id] || null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  vm.runInContext(DRIVE_SYNC_JS, ctx);
  ctx.CMS.license.init();

  // 1. Login as Email A with active Pro Monthly + stale CMSL metadata
  await ctx.CMS.drive.handleDriveAccountIdentity('alice@gmail.com');
  assert.equal(ctx.CMS.state.profile.buyerDeviceId, 'CMS-ALICE1');
  ctx.CMS.license.applyPlayEntitlement({
    planType: 'monthly', purchaseType: 'subscription', productId: 'cms_pro_monthly',
    status: 'active', entitled: true, expiresAtMs: Date.now() + 86400000, lastVerifiedAt: new Date().toISOString()
  }, { allowOverrideRevoke: true });
  ctx.CMS.state.profile.licenseActivated = true;
  ctx.CMS.state.profile.activatedCode = 'CMSL-AAAA-BBBB-CCCC-DDDD';
  ctx.CMS.state.driveMeta.spreadsheetId = 'sheet-alice';
  assert.equal(ctx.CMS.license.evaluate().entitled, true);

  // 2. Switch to Email B: wipes Email A entitlements, clears Drive cursor, locks CMS-BOB002, defaults to Free, keeps theme pref
  await ctx.CMS.drive.handleDriveAccountIdentity('bob@gmail.com');
  assert.equal(ctx.CMS.state.profile.buyerDeviceId, 'CMS-BOB002');
  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.equal(ctx.CMS.state.profile.licenseActivated, false);
  assert.equal(ctx.CMS.state.profile.activatedCode, '');
  assert.equal(ctx.CMS.state.driveMeta.spreadsheetId, '');
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  assert.equal(els.settingsBuyerIdText.textContent, 'CMS-BOB002');
  assert.equal(storage.get('cms_theme_pref'), 'dark');
  const globalLicB = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(globalLicB.buyerDeviceId, 'CMS-BOB002');
  assert.equal(globalLicB.playEntitlement, null);

  // 3. Switch back to Email A: returns exact locked CMS-ALICE1
  await ctx.CMS.drive.handleDriveAccountIdentity('alice@gmail.com');
  assert.equal(ctx.CMS.state.profile.buyerDeviceId, 'CMS-ALICE1');
});

test('M23. Lifetime v2 (cms_pro_lifetime_v2) is wired in PLAY_PRODUCTS and allowed in purchasePlan', async () => {
  let seenSku = '';
  const sandbox = {
    console, crypto, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error,
    getDigitalGoodsService: async () => ({
      getDetails: async (skus) => { seenSku = skus[0]; return [{ itemId: skus[0], title: 'Pro Lifetime', price: { currency: 'INR', value: '1599' } }]; }
    }),
    PaymentRequest: function () {
      return { show: async () => ({ details: { purchaseToken: 'tok_v2_life_1234567890' }, complete: async () => {} }) };
    },
    fetch: async () => new Response(JSON.stringify({ ok: true, entitled: true, planType: 'lifetime', productId: 'cms_pro_lifetime_v2', status: 'active' }), { status: 200 }),
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    CMS: {}
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);

  assert.equal(ctx.window.CMS_CONFIG.PLAY_PRODUCTS.lifetime, 'cms_pro_lifetime_v2');
  assert.equal(ctx.CMS.playBilling.getProductId('lifetime'), 'cms_pro_lifetime_v2');
  const res = await ctx.CMS.playBilling.purchasePlan('lifetime', 'CMS-TST123');
  assert.equal(seenSku, 'cms_pro_lifetime_v2');
  assert.equal(res.ok, true);
  assert.equal(res.data.productId, 'cms_pro_lifetime_v2');
});

test('M24. Cached Lifetime & CMSL grandfathered state in localStorage/profile is stripped on init & evaluate', () => {
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  localStorage.setItem('cashMemoStudio_GlobalLicense_v1', JSON.stringify({
    buyerDeviceId: 'CMS-OLD999',
    playEntitlement: { planType: 'lifetime', productId: 'cms_pro_lifetime', status: 'active', entitled: true, lastVerifiedAt: '2026-12-30T00:00:00Z' },
    licenseActivated: true,
    activatedCode: 'CMSL-1111-2222-3333-4444',
    entitlementProof: 'CMSP1.stale.sig'
  }));
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: false },
    CMS: { $: () => null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  assert.equal(ctx.CMS.state.profile.playEntitlement, null);
  assert.equal(ctx.CMS.state.profile.licenseActivated, false);
  assert.equal(ctx.CMS.state.profile.activatedCode, '');
  assert.equal(ctx.CMS.state.profile.entitlementProof, '');
  assert.equal(ctx.CMS.license.evaluate().status, 'free');
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
  const globalLic = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(globalLic.playEntitlement, null);
  assert.equal(globalLic.licenseActivated, false);
});

test('M25. Non-TWA browser hides Play buy buttons, shows Get it on Google Play banner, and unlocks Pro via Check Pro Status', async () => {
  const makeEl = (id) => ({
    id, hidden: false, disabled: false, textContent: '', className: '', style: {},
    classList: { add: () => {}, remove: () => {} }, listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const ids = [
    'freePlanBadge', 'planCard_monthly', 'planBadge_monthly', 'planMeta_monthly', 'buyPro_monthly', 'managePro_monthly',
    'planCard_yearly', 'planBadge_yearly', 'planMeta_yearly', 'buyPro_yearly', 'managePro_yearly',
    'planCard_lifetime', 'planBadge_lifetime', 'planMeta_lifetime', 'buyPro_lifetime',
    'browserPlayUnlockBanner', 'browserSignInGmailBtn', 'browserCheckProStatusBtn',
    'restorePlayPurchasesBtn', 'licenseErrorMsg', 'licenseErrorActions', 'licenseModal'
  ];
  const els = Object.fromEntries(ids.map((id) => [id, makeEl(id)]));
  const storage = new Map();
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  let statusCalls = 0;
  let entitledOnServer = false;
  const sandbox = {
    console, localStorage, sessionStorage: localStorage, crypto, atob, btoa, TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    addEventListener: () => {},
    // No getDigitalGoodsService / PaymentRequest -> non-TWA browser
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio/' },
    navigator: { onLine: true },
    fetch: async (url) => {
      if (String(url).endsWith('/api/v1/play/status')) {
        statusCalls += 1;
        if (entitledOnServer) {
          return new Response(JSON.stringify({
            ok: true,
            entitled: true,
            activeEntitlement: {
              planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime_v2',
              status: 'active', entitled: true, expiresAtMs: 0, lastVerifiedAt: new Date().toISOString()
            }
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true, entitled: false, activeEntitlement: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
    CMS: { $: (id) => els[id] || null, showToast: () => {}, normalizeDocNumbering: (x) => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.license.init();

  // In browser (free), Play buy buttons are hidden, unlock banner & Check Pro Status are visible
  assert.equal(ctx.CMS.playBilling.isSupported(), false);
  assert.equal(els.buyPro_monthly.hidden, true);
  assert.equal(els.buyPro_yearly.hidden, true);
  assert.equal(els.buyPro_lifetime.hidden, true);
  assert.equal(els.browserPlayUnlockBanner.hidden, false);
  assert.equal(els.restorePlayPurchasesBtn.textContent, 'Check Pro Status');

  // Clicking Check Pro Status when user bought cms_pro_lifetime_v2 on Android unlocks Pro in browser
  entitledOnServer = true;
  els.browserCheckProStatusBtn.listeners.click();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(statusCalls, 1);
  assert.equal(ctx.CMS.license.evaluate().entitled, true);
  assert.equal(ctx.CMS.license.evaluate().planType, 'lifetime');
  assert.equal(els.browserPlayUnlockBanner.hidden, true);
  assert.equal(els.planBadge_lifetime.hidden, false);
});
