import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const STORE_JS = fs.readFileSync(new URL('../../js/core/store.js', import.meta.url), 'utf8');
const PLAY_BILLING_JS = fs.readFileSync(new URL('../../js/core/play-billing.js', import.meta.url), 'utf8');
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
  vm.runInContext(PLAY_BILLING_JS, ctx, { filename: 'play-billing.js' });
  vm.runInContext(LICENSE_JS, ctx, { filename: 'license.js' });
  vm.runInContext(DRIVE_SYNC_JS, ctx, { filename: 'drive-sync.js' });

  return { ctx, CMS: ctx.CMS, localStorage, storage, consoleLogs };
}

test('P7B-1. client-side licensing secrets and CMSL/7-day trial prompts are removed', () => {
  const { CMS } = createMockApp();
  CMS.state.profile = {
    buyerDeviceId: 'CMS-ABC234',
    trialStartedAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    maxSeenClockMs: Date.now()
  };
  assert.equal(typeof CMS.license.expectedBuyerCode, 'undefined');
  assert.equal(typeof CMS.license.isValidCode, 'undefined');
  assert.ok(!LICENSE_JS.includes('_SEC_PEP'));
  assert.ok(!LICENSE_JS.includes('_MASTER_DIGESTS'));
  assert.ok(!LICENSE_JS.includes('TRIAL_MS'));
  assert.equal(CMS.license.evaluate().status, 'free');
});

test('P7B-2. playBilling fails closed when backend URL unconfigured or network offline', async () => {
  const uncfg = createMockApp({ licenseBackendUrl: '' });
  const r1 = await uncfg.CMS.playBilling.verifyPurchaseWithBackend('CMS-ABC234', 'pro_monthly', 'tok_1234567890abcdef');
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'server_unconfigured');

  const offline = createMockApp({
    licenseBackendUrl: 'https://cms-licensing.example.workers.dev',
    fetchImpl: async () => { throw new Error('Failed to fetch'); }
  });
  const r2 = await offline.CMS.playBilling.verifyPurchaseWithBackend('CMS-ABC234', 'pro_monthly', 'tok_1234567890abcdef');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'network_unavailable');
  assert.ok(!offline.consoleLogs.some(([, m]) => m.includes('tok_1234567890abcdef')));
});

test('P7B-3. playBilling maps backend verification errors cleanly', async () => {
  const cases = [
    [200, { ok: true, entitled: true, planType: 'monthly', status: 'active' }, true, null],
    [403, { ok: false, reason: 'invalid_token' }, false, 'invalid_token'],
    [409, { ok: false, reason: 'token_already_bound' }, false, 'token_already_bound'],
    [429, { ok: false, reason: 'rate_limited' }, false, 'rate_limited'],
    [503, { ok: false, reason: 'play_billing_unconfigured' }, false, 'play_billing_unconfigured']
  ];
  for (const [status, body, expOk, expReason] of cases) {
    const app = createMockApp({
      licenseBackendUrl: 'https://cms-licensing.example.workers.dev/',
      fetchImpl: async (url) => {
        assert.equal(url, 'https://cms-licensing.example.workers.dev/api/v1/play/verify');
        return { ok: status >= 200 && status < 300, status, json: async () => body };
      }
    });
    const res = await app.CMS.playBilling.verifyPurchaseWithBackend('CMS-ABC234', 'pro_monthly', 'tok_1234567890abcdef');
    assert.equal(res.ok, expOk);
    if (!expOk) assert.equal(res.reason, expReason);
  }
});

test('P7B-4. evaluate() distinguishes free, pro (monthly/yearly/lifetime), expired, and revoked', () => {
  const { CMS } = createMockApp();
  const future = Date.now() + 30 * 86400000;
  const past = Date.now() - 1000;

  CMS.state.profile = { buyerDeviceId: 'CMS-ABC234', freeUsageCount: 10 };
  assert.equal(CMS.license.evaluate().status, 'free');
  assert.equal(CMS.license.evaluate().entitled, false);

  CMS.state.profile.playEntitlement = { planType: 'monthly', purchaseType: 'subscription', status: 'active', expiresAtMs: future };
  assert.equal(CMS.license.evaluate().status, 'pro');
  assert.equal(CMS.license.evaluate().entitled, true);

  CMS.state.profile.playEntitlement = { planType: 'yearly', purchaseType: 'subscription', status: 'expired', expiresAtMs: past };
  assert.equal(CMS.license.evaluate().entitled, false);

  CMS.state.profile.playEntitlement = { planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime_v2', status: 'active', expiresAtMs: 0 };
  assert.equal(CMS.license.evaluate().status, 'pro');
  assert.equal(CMS.license.evaluate().entitled, true);

  CMS.state.profile.playEntitlement = { planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime', status: 'active', expiresAtMs: 0 };
  assert.equal(CMS.license.evaluate().status, 'free');
  assert.equal(CMS.license.evaluate().entitled, false);

  CMS.state.profile.playEntitlement = { planType: 'monthly', purchaseType: 'subscription', status: 'revoked', expiresAtMs: 0 };
  assert.equal(CMS.license.evaluate().status, 'revoked');
  assert.equal(CMS.license.evaluate().entitled, false);
});

test('P7B-5. drive-sync preserves monotonic freeUsageCount and playEntitlement across reinstall', () => {
  const app = createMockApp();
  app.CMS.state.activeFirmId = 'firm_default_01';
  app.CMS.state.profile = {
    setupDone: false, shopName: 'YOUR SHOP NAME', buyerDeviceId: 'CMS-NEW111',
    freeUsageCount: 5, freeUsageKeys: ['firm_default_01::MEMO-1'],
    updatedAt: '2026-12-24T10:00:00Z'
  };
  app.CMS.state.memos = {};
  app.CMS.drive._mergeRemoteData([], {
    firmId: 'firm_default_01', setupDone: true, shopName: 'Bastawala Stores',
    buyerDeviceId: 'CMS-OLD999', freeUsageCount: 42, freeUsageKeys: ['firm_default_01::MEMO-42'],
    playEntitlement: { planType: 'yearly', purchaseType: 'subscription', status: 'active', expiresAtMs: Date.now() + 86400000, lastVerifiedAt: '2026-12-30T10:00:00Z' },
    updatedAt: '2026-12-30T10:00:00Z'
  }, 'firm_default_01', null);
  assert.equal(app.CMS.state.profile.freeUsageCount, 42);
  assert.equal(app.CMS.state.profile.playEntitlement.planType, 'yearly');
});

test('P7B-6. store.js GlobalLicense persistence preserves freeUsageCount and playEntitlement', () => {
  const { CMS, localStorage } = createMockApp();
  CMS.state.profile.buyerDeviceId = 'CMS-GLB777';
  CMS.state.profile.freeUsageCount = 12;
  CMS.state.profile.freeUsageKeys = ['firm_default_01::MEMO-1'];
  CMS.state.profile.playEntitlement = { planType: 'yearly', purchaseType: 'subscription', status: 'active', expiresAtMs: Date.now() + 86400000, lastVerifiedAt: '2026-12-30T12:00:00Z' };
  CMS.saveProfile();

  const saved = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(saved.buyerDeviceId, 'CMS-GLB777');
  assert.equal(saved.freeUsageCount, 12);
  assert.equal(saved.playEntitlement.planType, 'yearly');

  // Retired cms_pro_lifetime is stripped from GlobalLicense persistence, while cms_pro_lifetime_v2 is preserved
  CMS.state.profile.playEntitlement = { planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime', status: 'active', expiresAtMs: 0 };
  CMS.saveProfile();
  const savedAfterOldLifetime = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(savedAfterOldLifetime.playEntitlement, null);

  CMS.state.profile.playEntitlement = { planType: 'lifetime', purchaseType: 'inapp', productId: 'cms_pro_lifetime_v2', status: 'active', expiresAtMs: 0 };
  CMS.saveProfile();
  const savedAfterV2Lifetime = JSON.parse(localStorage.getItem('cashMemoStudio_GlobalLicense_v1'));
  assert.equal(savedAfterV2Lifetime.playEntitlement.productId, 'cms_pro_lifetime_v2');
});

test('P7B-7. customer invoice UPI QR remains intact and no admin secrets leak', () => {
  assert.ok(EDITOR_JS.includes('upi://pay?'));
  assert.ok(!CONFIG_JS.includes('ADMIN_API_TOKEN'));
  assert.ok(!CONFIG_JS.includes('LICENSE_SECRET'));
  assert.ok(!LICENSE_JS.includes('ADMIN_API_TOKEN'));
});

test('P7D-1. reverifyPlayEntitlement preserves state when offline and updates on server response', async () => {
  let mode = 'offline';
  const app = createMockApp({
    licenseBackendUrl: 'https://cms-licensing.example.workers.dev',
    fetchImpl: async () => {
      if (mode === 'offline') throw new Error('offline');
      return {
        ok: true, status: 200,
        json: async () => ({ ok: true, entitled: false, activeEntitlement: { planType: 'monthly', purchaseType: 'subscription', status: 'revoked', expiresAtMs: 0 } })
      };
    }
  });
  app.CMS.state.profile = {
    buyerDeviceId: 'CMS-RVY123',
    playEntitlement: { planType: 'monthly', purchaseType: 'subscription', status: 'active', expiresAtMs: Date.now() + 86400000, lastVerifiedAt: '2026-12-20T00:00:00Z' }
  };

  const rOff = await app.CMS.license.reverifyPlayEntitlement(true);
  assert.equal(rOff.reason, 'network_unavailable');
  assert.equal(app.CMS.license.evaluate().entitled, true);

  mode = 'revoked';
  const rRev = await app.CMS.license.reverifyPlayEntitlement(true);
  assert.equal(rRev.ok, true);
  assert.equal(app.CMS.license.evaluate().status, 'free');
  assert.equal(app.CMS.license.evaluate().entitled, false);
});

test('P7D-2. index.html shows Monthly/Yearly/Lifetime-v2 pricing tiers (₹99/₹999/₹1,599) without ₹2,000, 7-day trial, or CMSL prompts', () => {
  const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('7-Day Free Trial'));
  assert.ok(!html.includes('CMSL-XXXX'));
  assert.ok(!html.includes('₹2,000'));
  assert.ok(html.includes('₹99'));
  assert.ok(html.includes('₹999'));
  assert.ok(html.includes('₹1,599'));
  assert.ok(html.includes('Pro Lifetime'));
  assert.ok(html.includes('buyPro_lifetime'));
  assert.ok(html.includes('Restore Purchases'));
  assert.ok(CONFIG_JS.includes("LICENSE_BACKEND_URL: 'https://cms-licensing.zdbastawala.workers.dev'"));
  assert.ok(!CONFIG_JS.includes('cms-licensing-admin.'));
  assert.ok(!CONFIG_JS.includes('http://'));
});

test('P7D-3. license.js removes legacy CMSL/PRO local code bypasses', () => {
  const { CMS } = createMockApp();
  CMS.state.profile = { buyerDeviceId: 'CMS-TST123' };
  assert.equal(typeof CMS.license.isValidCode, 'undefined');
  assert.equal(CMS.license.isPro(), false);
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

test('P7D-8. Drive account switch isolates workspaces (zero bleed) and re-attaches original firm without duplicates', async () => {
  let currentEmail = 'zdkbastawala@gmail.com';
  const { CMS, ctx } = createMockApp({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: currentEmail }) };
      }
      if (u.includes('drive/v3/files/sheet-bastawala')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'sheet-bastawala', trashed: false }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: 'sheet-other', name: 'Cash_Memo_Studio_Firm_other' }] }) };
      }
      if (u.includes('values:batchGet')) {
        if (currentEmail === 'zdkbastawala@gmail.com') {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
              valueRanges: [
                { values: [] },
                { values: [[JSON.stringify({ firmId: 'firm_default_01', connectedEmail: 'zdkbastawala@gmail.com', shopName: 'BASTAWALA BEARING STORES', setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
              ]
            })
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [] },
              { values: [[JSON.stringify({ connectedEmail: 'other@gmail.com', shopName: 'OTHER ACCOUNT SHOP', setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-' + currentEmail, expires_in: 3600 }) })
      }
    }
  };
  ctx.confirm = () => false; // Should never trigger Option-3 clone on clean switch or re-attach

  // Setup Account A firm
  const firmAId = CMS.state.activeFirmId;
  CMS.state.profile.shopName = 'BASTAWALA BEARING STORES';
  CMS.state.profile.setupDone = true;
  CMS.state.memos = { 'CM-001': { memoNo: 'CM-001', clientName: 'Alpha Traders', updatedAt: '2027-01-01T09:00:00.000Z' } };
  CMS.state.driveMeta = { spreadsheetId: 'sheet-bastawala', connectedEmail: 'zdkbastawala@gmail.com', permanentlyBound: true };
  CMS.saveProfile({ touchUpdatedAt: false });
  CMS.saveMemos();

  // Switch to Account B
  currentEmail = 'other@gmail.com';
  await CMS.drive.connectAndSync(true);
  const firmBId = CMS.state.activeFirmId;
  assert.notEqual(firmBId, firmAId);
  assert.equal(CMS.state.driveMeta.connectedEmail, 'other@gmail.com');
  assert.equal(CMS.state.driveMeta.spreadsheetId, 'sheet-other');
  assert.equal(CMS.state.profile.shopName, 'OTHER ACCOUNT SHOP');
  assert.equal(Object.keys(CMS.state.memos).length, 0);

  // Switch back to Account A -> must re-attach firmAId without duplicating
  currentEmail = 'zdkbastawala@gmail.com';
  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.state.activeFirmId, firmAId);
  assert.equal(CMS.state.driveMeta.connectedEmail, 'zdkbastawala@gmail.com');
  assert.equal(CMS.state.driveMeta.spreadsheetId, 'sheet-bastawala');
  assert.equal(CMS.state.profile.shopName, 'BASTAWALA BEARING STORES');
  assert.ok(CMS.state.memos['CM-001']);
  assert.equal(CMS.firms.list().length, 1);
});

test('P7D-9. Cross-account Drive sheet import is blocked on connectedEmail mismatch', async () => {
  let currentEmail = 'other@gmail.com';
  const { CMS, ctx } = createMockApp({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: currentEmail }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: 'sheet-foreign', name: 'Cash_Memo_Studio_Firm_default' }] }) };
      }
      if (u.includes('values:batchGet')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [] },
              { values: [[JSON.stringify({ firmId: 'firm_default_01', connectedEmail: 'zdkbastawala@gmail.com', shopName: 'BASTAWALA BEARING STORES', setupDone: true })]] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-foreign', expires_in: 3600 }) })
      }
    }
  };
  await assert.rejects(
    () => CMS.drive.connectAndSync(true),
    /Cross-account Drive sheet blocked/
  );
  assert.notEqual(CMS.state.profile.shopName, 'BASTAWALA BEARING STORES');
});

test('P7D-10. zdk -> zd -> zdk restores BASTAWALA BEARING STORES & Cash_Memo_Studio_Database without creating Primary_Business sheet', async () => {
  let currentEmail = 'zdkbastawala@gmail.com';
  const createdTitles = [];
  const { CMS, ctx } = createMockApp({
    fetchImpl: async (url, opts) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: currentEmail }) };
      }
      if (u.includes('drive/v3/files/sheet-zdk-db')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'sheet-zdk-db', trashed: false }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        if (currentEmail === 'zdkbastawala@gmail.com') {
          if (u.includes('Cash_Memo_Studio_Database') || u.includes('contains')) {
            return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: 'sheet-zdk-db', name: 'Cash_Memo_Studio_Database' }] }) };
          }
          return { ok: true, status: 200, text: async () => JSON.stringify({ files: [] }) };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: 'sheet-zd-1', name: 'Cash_Memo_Studio_Firm_zd' }] }) };
      }
      if (u.endsWith('/spreadsheets') && opts && opts.method === 'POST') {
        const body = JSON.parse(opts.body || '{}');
        createdTitles.push(body.properties && body.properties.title);
        return { ok: true, status: 200, text: async () => JSON.stringify({ spreadsheetId: 'sheet-created-' + createdTitles.length }) };
      }
      if (u.includes('values:batchGet')) {
        if (currentEmail === 'zdkbastawala@gmail.com') {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
              valueRanges: [
                { values: [['CM-101', '2027-01-01', 'Ravi', 'Surat', '9999999999', 'Paid', '500', '2027-01-01T10:00:00.000Z', JSON.stringify({ memoNo: 'CM-101', clientName: 'Ravi', updatedAt: '2027-01-01T10:00:00.000Z' })]] },
                { values: [[JSON.stringify({ firmId: 'firm_default_01', connectedEmail: 'zdkbastawala@gmail.com', shopName: 'BASTAWALA BEARING STORES', setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
              ]
            })
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [] },
              { values: [[JSON.stringify({ connectedEmail: 'zd@gmail.com', shopName: 'ZD SHOP', setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-' + currentEmail, expires_in: 3600 }) })
      }
    }
  };
  ctx.confirm = () => false;

  // Initial zdk firm setup (BASTAWALA BEARING STORES bound to Cash_Memo_Studio_Database)
  const zdkFirmId = CMS.state.activeFirmId;
  CMS.state.profile.shopName = 'BASTAWALA BEARING STORES';
  CMS.state.profile.setupDone = true;
  CMS.state.memos = { 'CM-101': { memoNo: 'CM-101', clientName: 'Ravi', updatedAt: '2027-01-01T10:00:00.000Z' } };
  CMS.state.driveMeta = { spreadsheetId: 'sheet-zdk-db', spreadsheetName: 'Cash_Memo_Studio_Database', connectedEmail: 'zdkbastawala@gmail.com', permanentlyBound: true };
  CMS.saveProfile({ touchUpdatedAt: false });
  CMS.saveMemos();

  // Switch zdk -> zd
  currentEmail = 'zd@gmail.com';
  await CMS.drive.connectAndSync(true);
  assert.notEqual(CMS.state.activeFirmId, zdkFirmId);
  assert.equal(CMS.state.profile.shopName, 'ZD SHOP');
  assert.equal(Object.keys(CMS.state.memos).length, 0);

  // Switch zd -> zdk (even if a stale placeholder exists for zdk, must restore firm_default_01 & Cash_Memo_Studio_Database)
  CMS.firms.createFirm({ name: 'Primary Business', connectedEmail: 'zdkbastawala@gmail.com', isAccountPlaceholder: true });
  currentEmail = 'zdkbastawala@gmail.com';
  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.state.activeFirmId, zdkFirmId);
  assert.equal(CMS.state.profile.shopName, 'BASTAWALA BEARING STORES');
  assert.equal(CMS.state.driveMeta.spreadsheetId, 'sheet-zdk-db');
  assert.equal(CMS.state.driveMeta.spreadsheetName, 'Cash_Memo_Studio_Database');
  assert.ok(CMS.state.memos['CM-101']);
  assert.equal(createdTitles.length, 0);
});

test('P7D-11. Case A: empty Drive account seeds vault:local work into vault:drive:<email> and clears vault:local', async () => {
  const { CMS, ctx, storage } = createMockApp({
    fetchImpl: async (url, opts) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: 'freshdrive@gmail.com' }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [] }) };
      }
      if (u.endsWith('/spreadsheets') && opts && opts.method === 'POST') {
        return { ok: true, status: 200, text: async () => JSON.stringify({ spreadsheetId: 'sheet-fresh-1' }) };
      }
      if (u.includes('values:batchGet')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ valueRanges: [{ values: [] }, { values: [] }] }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-fresh', expires_in: 3600 }) })
      }
    }
  };

  // Offline work in vault:local
  CMS.state.profile.shopName = 'LOCAL OFFLINE SHOP';
  CMS.state.profile.setupDone = true;
  CMS.state.memos = { 'CM-LOC-1': { memoNo: 'CM-LOC-1', clientName: 'Local Buyer', updatedAt: '2027-01-01T08:00:00.000Z' } };
  CMS.saveProfile({ touchUpdatedAt: false });
  CMS.saveMemos();

  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.firms.getVaultId(), 'vault:drive:freshdrive@gmail.com');
  assert.equal(CMS.state.profile.shopName, 'LOCAL OFFLINE SHOP');
  assert.ok(CMS.state.memos['CM-LOC-1']);
  // Verify vault:local was archived/cleared so it cannot re-import
  const localMemosAfter = JSON.parse(storage.get('cms_firm_firm_default_01__memos') || '{}');
  assert.equal(Object.keys(localMemosAfter).length, 0);
});

test('P7D-12. Case B: non-empty Drive account preserves cloud firm, appends same-name local work as (1), and clears vault:local', async () => {
  const { CMS, ctx, storage } = createMockApp({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: 'cloudowner@gmail.com' }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: 'sheet-cloud-1', name: 'Cash_Memo_Studio_Firm_Cloud' }] }) };
      }
      if (u.includes('values:batchGet')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [['CM-CLD-1', '2027-01-01', 'Cloud Client', 'Surat', '8888888888', 'Paid', '900', '2027-01-01T10:00:00.000Z', JSON.stringify({ memoNo: 'CM-CLD-1', clientName: 'Cloud Client', updatedAt: '2027-01-01T10:00:00.000Z' })]] },
              { values: [[JSON.stringify({ connectedEmail: 'cloudowner@gmail.com', shopName: 'Cloud Co', setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-cloud', expires_in: 3600 }) })
      }
    }
  };

  // Offline work in vault:local with the SAME name "Cloud Co"
  CMS.state.profile.shopName = 'Cloud Co';
  CMS.state.profile.setupDone = true;
  CMS.state.memos = { 'CM-LOC-2': { memoNo: 'CM-LOC-2', clientName: 'Offline Client', updatedAt: '2027-01-01T09:00:00.000Z' } };
  CMS.saveProfile({ touchUpdatedAt: false });
  CMS.saveMemos();

  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.firms.getVaultId(), 'vault:drive:cloudowner@gmail.com');
  assert.equal(CMS.state.profile.shopName, 'Cloud Co');
  assert.ok(CMS.state.memos['CM-CLD-1']);
  assert.equal(CMS.state.memos['CM-LOC-2'], undefined);

  const firms = CMS.firms.list();
  const appended = firms.find(f => f.name === 'Cloud Co (1)');
  assert.ok(appended, 'Same-name local firm should be appended as Cloud Co (1)');
  const localMemosAfter = JSON.parse(storage.get('cms_firm_firm_default_01__memos') || '{}');
  assert.equal(Object.keys(localMemosAfter).length, 0);
});

test('P7D-13. Reload / pull-to-refresh preserves active Drive vault (zd never reverts to zdk)', async () => {
  let currentEmail = 'zdkbastawala@gmail.com';
  const { CMS, ctx, storage } = createMockApp({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: currentEmail }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        const sid = currentEmail === 'zdkbastawala@gmail.com' ? 'sheet-zdk' : 'sheet-zd';
        const sname = currentEmail === 'zdkbastawala@gmail.com' ? 'Cash_Memo_Studio_Database' : 'Cash_Memo_Studio_Firm_zd';
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [{ id: sid, name: sname }] }) };
      }
      if (u.includes('values:batchGet')) {
        const shop = currentEmail === 'zdkbastawala@gmail.com' ? 'BASTAWALA BEARING STORES' : 'ZD ENTERPRISE';
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            valueRanges: [
              { values: [] },
              { values: [[JSON.stringify({ connectedEmail: currentEmail, shopName: shop, setupDone: true, updatedAt: '2027-01-01T10:00:00.000Z' })]] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-' + currentEmail, expires_in: 3600 }) })
      }
    }
  };

  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.firms.getVaultId(), 'vault:drive:zdkbastawala@gmail.com');
  assert.equal(CMS.state.profile.shopName, 'BASTAWALA BEARING STORES');

  currentEmail = 'zd@gmail.com';
  await CMS.drive.connectAndSync(true);
  assert.equal(CMS.firms.getVaultId(), 'vault:drive:zd@gmail.com');
  assert.equal(CMS.state.profile.shopName, 'ZD ENTERPRISE');

  // Simulate full browser reload / pull-to-refresh against the same persisted localStorage
  const localStorage2 = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    key: i => Array.from(storage.keys())[i] || null,
    get length() { return storage.size; }
  };
  const reloadSandbox = Object.assign({}, ctx, { localStorage: localStorage2, sessionStorage: localStorage2 });
  reloadSandbox.window = reloadSandbox;
  reloadSandbox.self = reloadSandbox;
  delete reloadSandbox.CMS;
  vm.createContext(reloadSandbox);
  vm.runInContext(STORE_JS, reloadSandbox);
  assert.equal(reloadSandbox.CMS.firms.getVaultId(), 'vault:drive:zd@gmail.com');
  assert.equal(reloadSandbox.CMS.state.driveMeta.connectedEmail, 'zd@gmail.com');
  assert.equal(reloadSandbox.CMS.state.profile.shopName, 'ZD ENTERPRISE');
});

test('P7D-14. Canonical sheet title is locked to Cash_Memo_Studio_Database for new accounts', async () => {
  const createdTitles = [];
  const { CMS, ctx } = createMockApp({
    fetchImpl: async (url, opts) => {
      const u = String(url);
      if (u.includes('oauth2/v3/userinfo')) {
        return { ok: true, status: 200, json: async () => ({ email: 'canonical@gmail.com' }) };
      }
      if (u.includes('drive/v3/files?q=')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ files: [] }) };
      }
      if (u.endsWith('/spreadsheets') && opts && opts.method === 'POST') {
        const body = JSON.parse(opts.body || '{}');
        createdTitles.push(body.properties && body.properties.title);
        return { ok: true, status: 200, text: async () => JSON.stringify({ spreadsheetId: 'sheet-canon-1' }) };
      }
      if (u.includes('values:batchGet')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ valueRanges: [{ values: [] }, { values: [] }] }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    }
  });
  ctx.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ access_token: 'tok-canon', expires_in: 3600 }) })
      }
    }
  };
  await CMS.drive.connectAndSync(true);
  assert.deepEqual(createdTitles, ['Cash_Memo_Studio_Database']);
  assert.equal(CMS.drive.getActiveSheetName(), 'Cash_Memo_Studio_Database');
  assert.equal(CMS.state.driveMeta.spreadsheetName, 'Cash_Memo_Studio_Database');
});

test('P7D-15. Default docNumbering separator is "/" across all 3 modes while preserving explicit user overrides', () => {
  const { CMS, ctx } = createMockApp();
  vm.runInContext(EDITOR_JS, ctx);
  const norm = CMS.normalizeDocNumbering({});
  assert.equal(norm.modes.cash_memo.separator, '/');
  assert.equal(norm.modes.gst.separator, '/');
  assert.equal(norm.modes.quotation.separator, '/');

  assert.match(CMS.editor.getNextDocNo('cash_memo'), /^MEMO\/[0-9]{2}-[0-9]{2}\/001$/);
  assert.match(CMS.editor.getNextDocNo('gst'), /^GST\/[0-9]{2}-[0-9]{2}\/001$/);
  assert.match(CMS.editor.getNextDocNo('quotation'), /^QUO\/[0-9]{2}-[0-9]{2}\/001$/);

  const custom = CMS.normalizeDocNumbering({
    modes: { gst: { prefix: 'INV', separator: '-', yearFormat: 'fy_short', nextNumber: 5, padLength: 3 } }
  });
  assert.equal(custom.modes.gst.separator, '-');
  assert.equal(custom.modes.cash_memo.separator, '/');
  assert.equal(custom.modes.quotation.separator, '/');
});
