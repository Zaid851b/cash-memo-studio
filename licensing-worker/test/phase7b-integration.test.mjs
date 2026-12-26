import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const STORE_JS = fs.readFileSync(new URL('../../js/core/store.js', import.meta.url), 'utf8');
const LICENSE_JS = fs.readFileSync(new URL('../../js/core/license.js', import.meta.url), 'utf8');
const DRIVE_SYNC_JS = fs.readFileSync(new URL('../../js/core/drive-sync.js', import.meta.url), 'utf8');
const CONFIG_JS = fs.readFileSync(new URL('../../js/core/config.js', import.meta.url), 'utf8');
const EDITOR_JS = fs.readFileSync(new URL('../../js/billing/editor.js', import.meta.url), 'utf8');

function createMockApp({ licenseBackendUrl = '', fetchImpl = null } = {}) {
  const storage = new Map();
  const localStorage = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    key: i => Array.from(storage.keys())[i] || null,
    get length() { return storage.size; }
  };

  const els = new Map();
  const doc = {
    getElementById: id => els.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {} }),
    addEventListener: () => {}
  };

  const consoleLogs = [];
  const consoleObj = {
    log: (...a) => consoleLogs.push(['log', a.join(' ')]),
    warn: (...a) => consoleLogs.push(['warn', a.join(' ')]),
    error: (...a) => consoleLogs.push(['error', a.join(' ')]),
    info: (...a) => consoleLogs.push(['info', a.join(' ')])
  };

  const sandbox = {
    console: consoleObj,
    localStorage,
    sessionStorage: localStorage,
    document: doc,
    location: { protocol: 'https:', hostname: 'cash-memo-studio-staging.pages.dev', href: 'https://cash-memo-studio-staging.pages.dev/', origin: 'https://cash-memo-studio-staging.pages.dev' },
    navigator: { onLine: true, serviceWorker: null },
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint32Array,
    DataView,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Promise,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    AbortController,
    fetch: fetchImpl || (async () => { throw new Error('Network offline'); }),
    CMS_CONFIG: { PIN_BACKEND_URL: '', LICENSE_BACKEND_URL: licenseBackendUrl, GOOGLE_CLIENT_ID: '' },
    CMS: {
      $: id => doc.getElementById(id),
      state: { memos: {}, profile: {}, driveMeta: {}, catalog: {}, parties: {}, partyPricing: {}, gstCfg: {}, designCfg: {}, activeFirmId: 'firm_default_01' },
      showToast: () => {},
      generateQrDataUrl: () => 'data:image/png;base64,FAKE',
      saveProfile: () => {},
      saveMemos: () => {},
      saveCatalog: () => {},
      saveParties: () => {},
      savePartyPricing: () => {},
      normalizeDocNumbering: x => x
    }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(CONFIG_JS, ctx, { filename: 'config.js' });
  // Ensure explicit test override wins over Object.assign default
  ctx.window.CMS_CONFIG.LICENSE_BACKEND_URL = licenseBackendUrl;
  vm.runInContext(STORE_JS, ctx, { filename: 'store.js' });
  vm.runInContext(LICENSE_JS, ctx, { filename: 'license.js' });
  vm.runInContext(DRIVE_SYNC_JS, ctx, { filename: 'drive-sync.js' });

  return { ctx, CMS: ctx.CMS, localStorage, storage, consoleLogs };
}

test('P7B-1. client-side licensing secrets are removed and neither PRO-* nor CMSL-* is validated locally', () => {
  const { CMS } = createMockApp();
  CMS.state.profile = {
    buyerDeviceId: 'CMS-ABC234',
    trialStartedAt: new Date().toISOString(),
    maxSeenClockMs: Date.now()
  };
  assert.equal(typeof CMS.license.expectedBuyerCode, 'undefined');
  assert.ok(!LICENSE_JS.includes('_SEC_PEP'));
  assert.ok(!LICENSE_JS.includes('_MASTER_DIGESTS'));
  assert.equal(CMS.license.isValidCode('PRO-ABCD-EFGH'), false);

  const serverCode = 'CMSL-ABCD-EFGH-1234-5678';
  assert.equal(CMS.license.isServerCodeFormat(serverCode), true);
  assert.equal(CMS.license.isValidCode(serverCode), false);
});

test('P7B-2. verifyServerCode fails closed when URL unconfigured or network offline', async () => {
  const uncfg = createMockApp({ licenseBackendUrl: '' });
  const r1 = await uncfg.CMS.license.verifyServerCode('CMSL-ABCD-EFGH-1234-5678', 'CMS-ABC234');
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'server_unconfigured');

  const offline = createMockApp({
    licenseBackendUrl: 'https://cms-licensing.example.workers.dev',
    fetchImpl: async () => { throw new Error('Failed to fetch'); }
  });
  const r2 = await offline.CMS.license.verifyServerCode('CMSL-ABCD-EFGH-1234-5678', 'CMS-ABC234');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'network_unavailable');
  // Never leaks code into console logs
  assert.ok(!offline.consoleLogs.some(([, m]) => m.includes('CMSL-ABCD-EFGH-1234-5678')));
});

test('P7B-3. verifyServerCode maps valid, revoked, buyer_mismatch, not_found, rate_limited cleanly', async () => {
  const validId = '11111111-1111-4111-8111-111111111111';
  const cases = [
    [200, { valid: true, status: 'active', licenseId: validId, buyerId: 'CMS-ABC234', codeMasked: 'CMSL-****-5678', keyId: 'k1' }, true, null],
    [200, { valid: true, status: 'active', licenseId: validId, buyerId: 'CMS-WRONG1', codeMasked: 'CMSL-****-5678', keyId: 'k1' }, false, 'invalid_response'],
    [200, { valid: true, status: 'revoked', licenseId: validId, buyerId: 'CMS-ABC234', codeMasked: 'CMSL-****-5678', keyId: 'k1' }, false, 'invalid_response'],
    [200, { valid: true }, false, 'invalid_response'],
    [403, { valid: false, reason: 'revoked' }, false, 'revoked'],
    [403, { valid: false, reason: 'buyer_mismatch' }, false, 'buyer_mismatch'],
    [404, { valid: false, reason: 'not_found' }, false, 'not_found'],
    [403, { valid: false, reason: 'key_retired' }, false, 'key_retired'],
    [429, { valid: false, reason: 'rate_limited' }, false, 'rate_limited'],
    [500, { error: 'boom' }, false, 'http_500']
  ];
  for (const [status, body, expOk, expReason] of cases) {
    const app = createMockApp({
      licenseBackendUrl: 'https://cms-licensing.example.workers.dev/',
      fetchImpl: async (url) => {
        assert.equal(url, 'https://cms-licensing.example.workers.dev/api/v1/licenses/verify');
        return { ok: status >= 200 && status < 300, status, json: async () => body };
      }
    });
    const res = await app.CMS.license.verifyServerCode('CMSL-ABCD-EFGH-1234-5678', 'CMS-ABC234');
    assert.equal(res.ok, expOk);
    if (!expOk) assert.equal(res.reason, expReason);
  }
});

test('P7B-4. evaluate() distinguishes legacy, server, revoked, unverified, trial, expired', () => {
  const { CMS } = createMockApp();
  const now = new Date().toISOString();

  // Trial
  CMS.state.profile = { trialStartedAt: now, maxSeenClockMs: Date.now(), buyerDeviceId: 'CMS-ABC234', licenseActivated: false };
  assert.equal(CMS.license.evaluate().status, 'trial');

  // Expired
  CMS.state.profile = { trialStartedAt: new Date(Date.now() - 8 * 86400000).toISOString(), maxSeenClockMs: Date.now(), buyerDeviceId: 'CMS-ABC234', licenseActivated: false };
  assert.equal(CMS.license.evaluate().status, 'expired');

  // Legacy active (already-activated profile preserved without client-side secrets)
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: 'PRO-ABCD-EFGH', licenseType: 'legacy', licenseStatus: 'active' };
  const legInfo = CMS.license.evaluate();
  assert.equal(legInfo.status, 'activated');
  assert.equal(legInfo.licenseType, 'legacy');

  // Server verified
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD', licenseType: 'server', licenseStatus: 'active', licenseVerifiedAt: now };
  const srvInfo = CMS.license.evaluate();
  assert.equal(srvInfo.status, 'activated');
  assert.equal(srvInfo.licenseType, 'server');

  // Server unverified (missing licenseVerifiedAt) MUST NOT bypass expired trial lock
  CMS.state.profile = {
    buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseType: 'server', licenseStatus: 'pending', licenseVerifiedAt: '',
    trialStartedAt: new Date(Date.now() - 8 * 86400000).toISOString(), maxSeenClockMs: Date.now()
  };
  const unvExp = CMS.license.evaluate();
  assert.equal(unvExp.status, 'unverified');
  assert.equal(unvExp.expired, true);

  // Server unverified while trial is still active keeps remaining trial days
  CMS.state.profile.trialStartedAt = now;
  const unvTrial = CMS.license.evaluate();
  assert.equal(unvTrial.status, 'unverified');
  assert.equal(unvTrial.expired, false);

  // Server revoked
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: false, activatedCode: '', licenseType: 'server', licenseStatus: 'revoked' };
  assert.equal(CMS.license.evaluate().status, 'revoked');
  assert.equal(CMS.license.evaluate().expired, true);
});

test('P7B-5. drive-sync Buyer ID restore preserves identity safely and handles reinstall/revoked/legacy', () => {
  const mkSync = (localProfile, activeFirmId = 'firm_default_01') => {
    const app = createMockApp();
    app.CMS.state.activeFirmId = activeFirmId;
    app.CMS.state.profile = Object.assign({
      setupDone: false, shopName: 'YOUR SHOP NAME', buyerDeviceId: '',
      licenseActivated: false, activatedCode: '', licenseType: '', licenseStatus: '',
      licenseVerifiedAt: '', licenseId: '', licenseCodeMasked: '',
      trialStartedAt: new Date().toISOString(), maxSeenClockMs: Date.now(), updatedAt: '2026-12-24T10:00:00Z'
    }, localProfile);
    app.CMS.state.memos = {};
    return app;
  };

  // (a) Reinstall on fresh device adopts remote Buyer ID + license atomically
  const a = mkSync({ buyerDeviceId: 'CMS-NEW111', licenseActivated: false, setupDone: false });
  a.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'Bastawala Stores',
    buyerDeviceId: 'CMS-OLD999', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseType: 'server', licenseStatus: 'active', licenseId: 'lic-1',
    licenseCodeMasked: 'CMSL-****-DDDD', licenseVerifiedAt: '2026-12-24T09:00:00Z',
    updatedAt: '2026-12-24T09:00:00Z'
  }, 'firm_default_01', null);
  assert.equal(a.CMS.state.profile.buyerDeviceId, 'CMS-OLD999');
  assert.equal(a.CMS.state.profile.licenseActivated, true);
  assert.equal(a.CMS.state.profile.licenseId, 'lic-1');
  assert.equal(a.CMS.state.profile.licenseCodeMasked, 'CMSL-****-DDDD');

  // (b) Old backup lacking buyerDeviceId cannot clobber active local Buyer ID
  const b = mkSync({
    setupDone: true, shopName: 'My Shop', buyerDeviceId: 'CMS-LOC222',
    licenseActivated: true, activatedCode: 'PRO-1111-2222', licenseType: 'legacy', licenseStatus: 'active'
  });
  b.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'My Shop',
    updatedAt: '2026-12-25T10:00:00Z'
  }, 'firm_default_01', null);
  assert.equal(b.CMS.state.profile.buyerDeviceId, 'CMS-LOC222');
  assert.equal(b.CMS.state.profile.licenseActivated, true);
  assert.equal(b.CMS.state.profile.activatedCode, 'PRO-1111-2222');

  // (c) Invalid remote Buyer ID rejected
  const c = mkSync({ setupDone: true, shopName: 'My Shop', buyerDeviceId: 'CMS-LOC333', licenseActivated: false });
  c.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'My Shop',
    buyerDeviceId: 'INVALID<script>', updatedAt: '2026-12-25T10:00:00Z'
  }, 'firm_default_01', null);
  assert.equal(c.CMS.state.profile.buyerDeviceId, 'CMS-LOC333');

  // (d) Unrelated firm backup is ignored completely
  const d = mkSync({ setupDone: true, shopName: 'Owner Shop', buyerDeviceId: 'CMS-OWN444', licenseActivated: true, activatedCode: 'PRO-AAAA-BBBB' });
  d.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_other_99', setupDone: true, shopName: 'Other Shop',
    buyerDeviceId: 'CMS-OTH999', licenseActivated: false, licenseStatus: 'revoked'
  }, 'firm_default_01', null);
  assert.equal(d.CMS.state.profile.buyerDeviceId, 'CMS-OWN444');
  assert.equal(d.CMS.state.profile.licenseActivated, true);

  // (e) Remote revoked propagates for same server licenseId
  const e = mkSync({
    setupDone: true, shopName: 'My Shop', buyerDeviceId: 'CMS-REV555',
    licenseActivated: true, activatedCode: 'CMSL-1111-2222-3333-4444',
    licenseType: 'server', licenseStatus: 'active', licenseId: 'lic-rev-1'
  });
  e.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'My Shop',
    buyerDeviceId: 'CMS-REV555', licenseActivated: false, activatedCode: '',
    licenseType: 'server', licenseStatus: 'revoked', licenseId: 'lic-rev-1'
  }, 'firm_default_01', null);
  assert.equal(e.CMS.state.profile.licenseActivated, false);
  assert.equal(e.CMS.state.profile.licenseStatus, 'revoked');

  // (f) Local newly-activated license is NOT overwritten by older remote backup even when isLocalFresh=true
  const f = mkSync({
    setupDone: false, shopName: 'YOUR SHOP NAME', buyerDeviceId: 'CMS-NEW666',
    licenseActivated: true, activatedCode: 'CMSL-NEWW-CODE-1111-2222',
    licenseType: 'server', licenseStatus: 'active', licenseId: 'lic-new-2'
  });
  f.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'Old Shop',
    buyerDeviceId: 'CMS-OLD666', licenseActivated: true, activatedCode: 'PRO-0000-1111',
    licenseType: 'legacy', licenseStatus: 'active'
  }, 'firm_default_01', null);
  assert.equal(f.CMS.state.profile.buyerDeviceId, 'CMS-NEW666');
  assert.equal(f.CMS.state.profile.licenseId, 'lic-new-2');
});

test('P7B-6. store.js GlobalLicense persistence preserves server fields and propagates revocation', () => {
  const { CMS, localStorage } = createMockApp();
  // Store.js initialized active firm on load; mutate profile & persist via CMS.saveProfile
  CMS.state.profile.buyerDeviceId = 'CMS-GLB777';
  CMS.state.profile.licenseActivated = true;
  CMS.state.profile.activatedCode = 'CMSL-AAAA-BBBB-CCCC-DDDD';
  CMS.state.profile.licenseType = 'server';
  CMS.state.profile.licenseStatus = 'active';
  CMS.state.profile.licenseId = 'lic-glb-1';
  CMS.state.profile.licenseCodeMasked = 'CMSL-****-DDDD';
  CMS.state.profile.licenseVerifiedAt = '2026-12-24T12:00:00Z';
  CMS.saveProfile();

  const saved = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(saved.buyerDeviceId, 'CMS-GLB777');
  assert.equal(saved.licenseType, 'server');
  assert.equal(saved.licenseStatus, 'active');
  assert.equal(saved.licenseId, 'lic-glb-1');
  assert.equal(saved.licenseCodeMasked, 'CMSL-****-DDDD');

  // Revocation persists globally
  CMS.state.profile.licenseActivated = false;
  CMS.state.profile.activatedCode = '';
  CMS.state.profile.licenseStatus = 'revoked';
  CMS.saveProfile();
  const revSaved = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(revSaved.licenseActivated, false);
  assert.equal(revSaved.licenseStatus, 'revoked');
  assert.equal(revSaved.activatedCode, '');
});

test('P7B-7. customer invoice UPI QR and seller config remain intact', () => {
  assert.ok(EDITOR_JS.includes('upi://pay?'));
  assert.ok(LICENSE_JS.includes('upi://pay?pa='));
  assert.ok(LICENSE_JS.includes('https://wa.me/'));
  assert.ok(!CONFIG_JS.includes('ADMIN_API_TOKEN'));
  assert.ok(!CONFIG_JS.includes('LICENSE_SECRET'));
  assert.ok(!LICENSE_JS.includes('ADMIN_API_TOKEN'));
});

test('P7D-1. reverifyActiveServerLicense handles ok, offline preserve, not_found, and revoked safely', async () => {
  const validId = '22222222-2222-4222-8222-222222222222';
  let mode = 'offline';
  const app = createMockApp({
    licenseBackendUrl: 'https://cms-licensing.example.workers.dev',
    fetchImpl: async () => {
      if (mode === 'offline') throw new Error('offline');
      if (mode === 'revoked') return { ok: false, status: 403, json: async () => ({ valid: false, reason: 'revoked' }) };
      if (mode === 'not_found') return { ok: false, status: 404, json: async () => ({ valid: false, reason: 'not_found' }) };
      return { ok: true, status: 200, json: async () => ({ valid: true, status: 'active', licenseId: validId, buyerId: 'CMS-RVY123', codeMasked: 'CMSL-****-DDDD' }) };
    }
  });
  app.CMS.state.profile = {
    buyerDeviceId: 'CMS-RVY123', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD',
    licenseType: 'server', licenseStatus: 'active', licenseId: validId,
    licenseCodeMasked: 'CMSL-****-DDDD', licenseVerifiedAt: '2026-12-20T00:00:00Z',
    trialStartedAt: new Date(Date.now() - 10 * 86400000).toISOString(), maxSeenClockMs: Date.now()
  };

  // Offline outage MUST preserve already-verified license
  const rOff = await app.CMS.license.reverifyActiveServerLicense(true);
  assert.equal(rOff.reason, 'network_unavailable');
  assert.equal(app.CMS.state.profile.licenseActivated, true);
  assert.equal(app.CMS.state.profile.licenseStatus, 'active');

  // Server OK refreshes timestamp
  mode = 'ok';
  const rOk = await app.CMS.license.reverifyActiveServerLicense(true);
  assert.equal(rOk.ok, true);
  assert.notEqual(app.CMS.state.profile.licenseVerifiedAt, '2026-12-20T00:00:00Z');

  // not_found clears activation to unverified
  mode = 'not_found';
  const rNf = await app.CMS.license.reverifyActiveServerLicense(true);
  assert.equal(rNf.reason, 'not_found');
  assert.equal(app.CMS.state.profile.licenseActivated, false);
  assert.equal(app.CMS.state.profile.licenseStatus, 'unverified');

  // Restore active state, then revoked locks permanently
  app.CMS.state.profile.licenseActivated = true;
  app.CMS.state.profile.activatedCode = 'CMSL-AAAA-BBBB-CCCC-DDDD';
  app.CMS.state.profile.licenseStatus = 'active';
  app.CMS.state.profile.licenseVerifiedAt = new Date().toISOString();
  mode = 'revoked';
  const rRev = await app.CMS.license.reverifyActiveServerLicense(true);
  assert.equal(rRev.reason, 'revoked');
  assert.equal(app.CMS.state.profile.licenseActivated, false);
  assert.equal(app.CMS.state.profile.licenseStatus, 'revoked');
  assert.equal(app.CMS.license.evaluate().expired, true);
});

test('P7D-2. index.html accepts CMSL placeholders and config.js points only to approved licensing Worker', () => {
  const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('placeholder="CMSL-XXXX-XXXX-XXXX-XXXX or PRO-XXXX-XXXX"'));
  assert.ok(CONFIG_JS.includes("LICENSE_BACKEND_URL: 'https://cms-licensing.zdbastawala.workers.dev'"));
  assert.ok(!CONFIG_JS.includes('cms-licensing-admin.'));
  assert.ok(!CONFIG_JS.includes('http://'));
});

test('P7D-3. license.js never validates fake CMSL codes, PRO codes, or Master Code bypasses locally', () => {
  const { CMS } = createMockApp();
  CMS.state.profile = { buyerDeviceId: 'CMS-TST123', trialStartedAt: new Date().toISOString(), maxSeenClockMs: Date.now() };
  assert.equal(CMS.license.isValidCode('CMSL-0000-0000-0000-0000'), false);
  assert.equal(CMS.license.isValidCode('PRO-0000-0000'), false);
  assert.equal(CMS.license.isValidCode('PRO-ABCD-EFGH'), false);
});

test('P7D-4. mergeRemoteData restores cloud profile even when remote firmId differs from fresh local firm', () => {
  const { CMS } = createMockApp();
  CMS.state.activeFirmId = 'firm_default_01';
  CMS.state.profile = {
    shopName: 'YOUR SHOP NAME',
    setupDone: false,
    updatedAt: '',
    buyerDeviceId: 'CMS-LOC111'
  };
  const remoteProfile = {
    firmId: 'firm_phone_99',
    shopName: 'Bastawala Bearing Stores',
    shopSub: 'Bhavnagar',
    upiId: 'bastawala@kotakbank',
    setupDone: true,
    updatedAt: '2026-12-25T10:00:00.000Z',
    buyerDeviceId: 'CMS-LOC111'
  };
  CMS.drive._mergeRemoteData([], remoteProfile, 'firm_default_01', null);
  assert.equal(CMS.state.profile.shopName, 'Bastawala Bearing Stores');
  assert.equal(CMS.state.profile.shopSub, 'Bhavnagar');
  assert.equal(CMS.state.profile.upiId, 'bastawala@kotakbank');
  assert.equal(CMS.state.profile.setupDone, true);
});

test('P7D-5. findOrCreateSheet discovers existing firm sheet by suffix when offline shopName differs', async () => {
  let createdNew = false;
  const { CMS, ctx } = createMockApp({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('userinfo')) return { ok: true, status: 200, json: async () => ({ email: 'owner@example.com' }) };
      if (u.includes('drive/v3/files') && u.includes('Cash_Memo_Studio_Firm_sc_ult_01')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [] }) };
      }
      if (u.includes('drive/v3/files') && u.includes('Cash_Memo_Studio_')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            files: [{ id: 'sheet-bastawala-123', name: 'Cash_Memo_Studio_Firm_Bastawala_Bearing_Stores_ult_01' }]
          })
        };
      }
      if (u.includes('values:batchGet')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [] },
              { values: [[JSON.stringify({ firmId: 'firm_default_01', shopName: 'Bastawala Bearing Stores', setupDone: true, updatedAt: '2026-12-25T10:00:00.000Z' })]] }
            ]
          })
        };
      }
      if (u.includes('values/CashMemos') || u.includes('values/Settings')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({}) };
      }
      if (u.endsWith('/spreadsheets')) createdNew = true;
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-123', expires_in: 3600 }) })
      }
    }
  };
  ctx.confirm = () => true;
  CMS.state.activeFirmId = 'firm_default_01';
  CMS.state.profile = { shopName: 'sc', setupDone: true, updatedAt: '2026-12-25T11:00:00.000Z' };
  CMS.state.driveMeta = { spreadsheetId: '' };
  CMS.state.memos = {};
  CMS.firms = Object.assign(CMS.firms || {}, {
    cloneActiveAsNewFirm: () => ({ firmId: 'firm_offline_1', name: 'sc' }),
    clearActiveFirmBusinessModules: () => {
      CMS.state.profile = { shopName: 'YOUR SHOP NAME', setupDone: false, updatedAt: '' };
      CMS.state.memos = {};
    },
    getById: () => null,
    updateFirmMeta: () => {}
  });

  await CMS.drive.connectAndSync(false);
  assert.equal(createdNew, false);
  assert.equal(CMS.state.driveMeta.spreadsheetId, 'sheet-bastawala-123');
  assert.equal(CMS.state.profile.shopName, 'Bastawala Bearing Stores');
});

test('P7D-6. newer remote gstCfg, modeBranding, termsNote, and quoteMeta overwrite stale local settings', () => {
  const { CMS } = createMockApp();
  CMS.state.activeFirmId = 'firm_default_01';
  CMS.state.gstCfg = { supplierName: 'Old Firm', bankAcNo: '111', updatedAt: '2026-12-25T08:00:00.000Z' };
  CMS.state.modeBranding = { updatedAt: '2026-12-25T08:00:00.000Z', gst: { upiId: 'old@upi', showQr: false } };
  CMS.state.termsNote = 'Old Terms';
  CMS.state.termsNoteUpdatedAt = '2026-12-25T08:00:00.000Z';
  CMS.state.quoteMeta = { validityDays: '7 Days', quoteNote: 'Old Note', updatedAt: '2026-12-25T08:00:00.000Z' };

  const remoteBundle = {
    firmId: 'firm_default_01',
    updatedAt: '2026-12-25T12:00:00.000Z',
    gstCfg: { supplierName: 'Bastawala Bearing Stores', bankAcNo: '999888', updatedAt: '2026-12-25T12:00:00.000Z' },
    modeBranding: { updatedAt: '2026-12-25T12:00:00.000Z', gst: { upiId: 'bastawala@kotakbank', showQr: true } },
    termsNote: 'New Delivery Terms',
    termsNoteUpdatedAt: '2026-12-25T12:00:00.000Z',
    quoteMeta: { validityDays: '30 Days', quoteNote: 'New Note', updatedAt: '2026-12-25T12:00:00.000Z' }
  };

  CMS.drive._mergeRemoteData([], null, 'firm_default_01', remoteBundle);
  assert.equal(CMS.state.gstCfg.supplierName, 'Bastawala Bearing Stores');
  assert.equal(CMS.state.gstCfg.bankAcNo, '999888');
  assert.equal(CMS.state.modeBranding.gst.upiId, 'bastawala@kotakbank');
  assert.equal(CMS.state.modeBranding.gst.showQr, true);
  assert.equal(CMS.state.termsNote, 'New Delivery Terms');
  assert.equal(CMS.state.quoteMeta.validityDays, '30 Days');
});

test('P7D-7. all extended Designer layout/style classes exist in invoice-sheets.css', () => {
  const css = fs.readFileSync(new URL('../../css/invoice-sheets.css', import.meta.url), 'utf8');
  const designerJs = fs.readFileSync(new URL('../../js/billing/designer.js', import.meta.url), 'utf8');
  const requiredClasses = [
    'memo-paper-ivory', 'memo-paper-cool-tint', 'memo-paper-cream-ledger',
    'memo-frame-double', 'memo-frame-accent-top', 'memo-frame-bordered',
    'memo-pad-tight', 'memo-pad-wide',
    'memo-hdr-compact', 'memo-hdr-spacious',
    'memo-style-split-accent', 'memo-style-dual-tone',
    'memo-hdiv-accent', 'memo-hdiv-primary', 'memo-hdiv-none',
    'memo-badge-square', 'memo-badge-pill', 'memo-badge-outline',
    'memo-th-title', 'memo-tbl-bordered-accent', 'memo-total-outline-accent',
    'memo-sig-dashed', 'memo-sig-none', 'hide-memo-stamp'
  ];
  for (const cls of requiredClasses) {
    assert.ok(designerJs.includes(cls), `designer.js missing class ${cls}`);
    assert.ok(css.includes('.' + cls), `invoice-sheets.css missing rule for .${cls}`);
  }
});
