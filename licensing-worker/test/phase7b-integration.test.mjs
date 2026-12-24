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

test('P7B-1. legacy PRO-* codes stay valid while CMSL-* is NEVER validated locally', () => {
  const { CMS } = createMockApp();
  CMS.state.profile = {
    buyerDeviceId: 'CMS-ABC234',
    trialStartedAt: new Date().toISOString(),
    maxSeenClockMs: Date.now()
  };
  const legacyCode = CMS.license.expectedBuyerCode('CMS-ABC234');
  assert.match(legacyCode, /^PRO-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(CMS.license.isValidCode(legacyCode), true);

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
  const cases = [
    [200, { valid: true, licenseId: 'id-1', codeMasked: 'CMSL-****-5678', keyId: 'k1' }, true, null],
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

  // Legacy active
  const leg = CMS.license.expectedBuyerCode('CMS-ABC234');
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: leg, licenseType: 'legacy', licenseStatus: 'active' };
  const legInfo = CMS.license.evaluate();
  assert.equal(legInfo.status, 'activated');
  assert.equal(legInfo.licenseType, 'legacy');

  // Server verified
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD', licenseType: 'server', licenseStatus: 'active', licenseVerifiedAt: now };
  const srvInfo = CMS.license.evaluate();
  assert.equal(srvInfo.status, 'activated');
  assert.equal(srvInfo.licenseType, 'server');

  // Server unverified (missing licenseVerifiedAt)
  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', licenseActivated: true, activatedCode: 'CMSL-AAAA-BBBB-CCCC-DDDD', licenseType: 'server', licenseStatus: 'pending', licenseVerifiedAt: '' };
  assert.equal(CMS.license.evaluate().status, 'unverified');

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
