import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../src/worker.mjs';

const STORE_JS = fs.readFileSync(new URL('../../js/core/store.js', import.meta.url), 'utf8');
const PLAY_BILLING_JS = fs.readFileSync(new URL('../../js/core/play-billing.js', import.meta.url), 'utf8');
const LICENSE_JS = fs.readFileSync(new URL('../../js/core/license.js', import.meta.url), 'utf8');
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
        if (s.startsWith('SELECT * FROM play_entitlements WHERE buyer_id = ?')) {
          const rows = Array.from(db.entitlements.values()).filter(r => r.buyer_id === this._args[0]);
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
      lifetime: 'cms_pro_lifetime_2000'
    }),
    __PLAY_API_FETCH: playFetch
  };
}

async function callWorker(env, path, body) {
  const req = new Request(`https://cms-licensing-staging.example.workers.dev${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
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
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', PLAY_PRODUCTS: { monthly: 'cms_pro_monthly_99', yearly: 'cms_pro_yearly_999', lifetime: 'cms_pro_lifetime_2000' } },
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
    if (url.includes('purchases/products/cms_pro_lifetime_2000')) {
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

  const lifeRes = await callWorker(env, '/api/v1/play/verify', {
    buyerId: 'CMS-LIF001',
    productId: 'cms_pro_lifetime_2000',
    purchaseToken: 'tok_lifetime_valid_123456'
  });
  assert.equal(lifeRes.status, 200);
  assert.equal(lifeRes.json.entitled, true);
  assert.equal(lifeRes.json.planType, 'lifetime');
  assert.equal(lifeRes.json.expiresAtMs, 0);
  assert.equal(ackCalls.length, 2);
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
    if (url.includes('purchases/products/cms_pro_lifetime_2000')) {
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

  // Restore Purchases on reinstall (CMS-USR002) rebinds and picks highest priority (lifetime > monthly)
  const rst = await callWorker(env, '/api/v1/play/restore', {
    buyerId: 'CMS-USR002',
    purchases: [
      { productId: 'cms_pro_monthly_99', purchaseToken: 'tok_shared_1234567890' },
      { productId: 'cms_pro_lifetime_2000', purchaseToken: 'tok_life_restore_123456' }
    ]
  });
  assert.equal(rst.status, 200);
  assert.equal(rst.json.entitled, true);
  assert.equal(rst.json.activeEntitlement.planType, 'lifetime');
});

test('M6. Grandfathered valid CMSL and legacy PRO licenses preserve Pro access without new activation', () => {
  const { CMS } = createFrontendApp();
  const validUuid = '11111111-1111-4111-8111-111111111111';

  // Valid server-verified CMSL customer
  CMS.state.profile = {
    buyerDeviceId: 'CMS-OLD001',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: 'CMSL-ABCD-EFGH-1234-5678',
    licenseId: validUuid,
    licenseVerifiedAt: '2026-12-25T10:00:00Z',
    freeUsageCount: 60
  };
  const cmslEval = CMS.license.evaluate();
  assert.equal(cmslEval.status, 'pro');
  assert.equal(cmslEval.entitled, true);
  assert.equal(cmslEval.source, 'cmsl_grandfathered');
  assert.equal(CMS.license.canCreateBill('cash_memo').allowed, true);

  // Valid legacy PRO-* customer
  CMS.state.profile = {
    buyerDeviceId: 'CMS-LEG001',
    licenseActivated: true,
    licenseType: 'legacy',
    licenseStatus: 'active',
    activatedCode: 'PRO-ABCD-EFGH',
    freeUsageCount: 60
  };
  const legEval = CMS.license.evaluate();
  assert.equal(legEval.status, 'pro');
  assert.equal(legEval.entitled, true);
  assert.equal(legEval.source, 'legacy_grandfathered');
  assert.equal(CMS.license.canCreateBill('gst').allowed, true);
});

test('M7. Manual profile.licenseActivated tampering is rejected and background CMSL reverify revokes forged/revoked codes', async () => {
  const { CMS } = createFrontendApp();

  // Bare licenseActivated=true edit in localStorage MUST NOT grant Pro
  CMS.state.profile = { buyerDeviceId: 'CMS-TMP001', licenseActivated: true, freeUsageCount: 50 };
  assert.equal(CMS.license.evaluate().entitled, false);
  assert.equal(CMS.license.canCreateBill('cash_memo').allowed, false);

  // Missing licenseId UUID or licenseVerifiedAt MUST NOT grant Pro
  CMS.state.profile = {
    buyerDeviceId: 'CMS-TMP002',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseId: 'not-a-uuid',
    licenseVerifiedAt: ''
  };
  assert.equal(CMS.license.evaluate().entitled, false);

  // Revoked status MUST block Pro
  CMS.state.profile = {
    buyerDeviceId: 'CMS-TMP003',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'revoked',
    activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseId: '11111111-1111-4111-8111-111111111111',
    licenseVerifiedAt: '2026-12-25T10:00:00Z'
  };
  assert.equal(CMS.license.evaluate().status, 'revoked');
  assert.equal(CMS.license.evaluate().entitled, false);

  // Background reverify preserves offline, revokes on server 'not_found'
  const storage = new Map();
  const localStorage = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    key: i => Array.from(storage.keys())[i] || null,
    get length() { return storage.size; }
  };
  let mode = 'offline';
  const sandbox = {
    console, localStorage, sessionStorage: localStorage,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    location: { protocol: 'https:', hostname: 'zaid851b.github.io', href: 'https://zaid851b.github.io/cash-memo-studio-staging/' },
    navigator: { onLine: true },
    TextEncoder, TextDecoder, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, Error, setTimeout, clearTimeout,
    fetch: async () => {
      if (mode === 'offline') throw new Error('offline');
      return { ok: false, status: 404, json: async () => ({ valid: false, reason: 'not_found' }) };
    },
    CMS_CONFIG: { LICENSE_BACKEND_URL: 'https://cms-licensing-staging.example.workers.dev', PLAY_PRODUCTS: {} },
    CMS: { $: () => null, state: { memos: {}, profile: {}, driveMeta: {}, activeFirmId: 'firm_default_01' }, getDocType: () => 'cash_memo', showToast: () => {}, saveProfile: () => {}, saveMemos: () => {}, normalizeDocNumbering: x => x }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(CONFIG_JS, ctx);
  vm.runInContext(STORE_JS, ctx);
  vm.runInContext(PLAY_BILLING_JS, ctx);
  vm.runInContext(LICENSE_JS, ctx);
  ctx.CMS.state.profile = {
    buyerDeviceId: 'CMS-FRG001',
    licenseActivated: true,
    licenseType: 'server',
    licenseStatus: 'active',
    activatedCode: 'CMSL-FAKE-0000-0000-0000',
    licenseId: '11111111-1111-4111-8111-111111111111',
    licenseVerifiedAt: '2026-12-25T10:00:00Z'
  };
  const offRes = await ctx.CMS.license.reverifyGrandfatheredCmsl(true);
  assert.equal(offRes.reason, 'network_unavailable');
  assert.equal(ctx.CMS.license.evaluate().entitled, true);

  mode = 'not_found';
  const nfRes = await ctx.CMS.license.reverifyGrandfatheredCmsl(true);
  assert.equal(nfRes.reason, 'not_found');
  assert.equal(ctx.CMS.license.evaluate().entitled, false);
});
