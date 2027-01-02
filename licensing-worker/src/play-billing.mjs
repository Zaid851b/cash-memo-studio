/**
 * Google Play Developer API verification & entitlement management for Cash Memo Studio.
 * Uses Web Crypto RS256 JWT signing for Google Service Account OAuth2 (zero external deps).
 */

const BUYER_ID_RE = /^CMS-[A-Z0-9]{6}$/;
const PRODUCT_ID_RE = /^[a-z0-9][a-z0-9._-]{1,127}$/;
const PURCHASE_TOKEN_RE = /^[A-Za-z0-9._\-+/=]{16,512}$/;
const PLAN_PRIORITY = { lifetime: 3, yearly: 2, monthly: 1 };
const RETIRED_PRODUCT_IDS = new Set(['cms_pro_lifetime']);
const ENTITLED_STATUSES = new Set(['active', 'grace', 'cancelled']);

const encoder = new TextEncoder();

function b64UrlEncode(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem) {
  const b64 = String(pem || '')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(str));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function getPlayConfig(env) {
  const pkg = String(env.PLAY_PACKAGE_NAME || '').trim();
  let productIds = {};
  try {
    if (env.PLAY_PRODUCT_IDS_JSON) {
      const parsed = JSON.parse(env.PLAY_PRODUCT_IDS_JSON);
      if (parsed && typeof parsed === 'object') productIds = parsed;
    }
  } catch {
    productIds = {};
  }
  const reverseMap = {};
  for (const plan of ['monthly', 'yearly', 'lifetime']) {
    const pid = String(productIds[plan] || '').trim();
    if (pid && PRODUCT_ID_RE.test(pid) && !RETIRED_PRODUCT_IDS.has(pid)) {
      reverseMap[pid] = plan;
    }
  }
  if (!Object.values(reverseMap).includes('lifetime')) {
    reverseMap.cms_pro_lifetime_v2 = 'lifetime';
  }
  const retiredProductIds = new Set(RETIRED_PRODUCT_IDS);
  let sa = null;
  try {
    if (env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
      const parsedSa = JSON.parse(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
      if (parsedSa && parsedSa.client_email && parsedSa.private_key) sa = parsedSa;
    }
  } catch {
    sa = null;
  }
  const configured = Boolean(pkg && Object.keys(reverseMap).length > 0 && (sa || typeof env.__PLAY_API_FETCH === 'function'));
  return { packageName: pkg, productIds, reverseMap, retiredProductIds, serviceAccount: sa, configured };
}

async function getGoogleAccessToken(sa, fetchImpl) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64UrlEncode(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(signingInput));
  const jwt = `${signingInput}.${b64UrlEncode(sig)}`;

  const res = await fetchImpl(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(jwt)}`
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw { status: 502, reason: 'play_oauth_failed', error: 'Failed to obtain Google Play OAuth token' };
  }
  return data.access_token;
}

export function normalizePlaySubscriptionState(subData, nowMs = Date.now()) {
  const state = String(subData.subscriptionState || '');
  const ackState = String(subData.acknowledgementState || '');
  const acknowledged = ackState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' || Number(subData.acknowledgementState) === 1;
  const lineItems = Array.isArray(subData.lineItems) ? subData.lineItems : [];
  const primary = lineItems[0] || {};
  const expiryIso = primary.expiryTime || '';
  const expiryTimeMs = expiryIso ? Date.parse(expiryIso) : Number(subData.expiryTimeMillis || 0);
  const autoRenewing = Boolean(
    (primary.autoRenewingPlan && primary.autoRenewingPlan.autoRenewEnabled) || subData.autoRenewing
  );
  const orderId = String(subData.latestOrderId || subData.orderId || '');

  let status = 'expired';
  if (state === 'SUBSCRIPTION_STATE_ACTIVE') {
    status = expiryTimeMs > nowMs ? 'active' : 'expired';
  } else if (state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD') {
    status = 'grace';
  } else if (state === 'SUBSCRIPTION_STATE_ON_HOLD' || state === 'SUBSCRIPTION_STATE_PAUSED') {
    status = 'on_hold';
  } else if (state === 'SUBSCRIPTION_STATE_CANCELED') {
    status = expiryTimeMs > nowMs ? 'cancelled' : 'expired';
  } else if (state === 'SUBSCRIPTION_STATE_PENDING') {
    status = 'pending';
  } else if (state === 'SUBSCRIPTION_STATE_EXPIRED') {
    status = 'expired';
  } else if (subData.cancelReason === 1 || subData.purchaseState === 1) {
    status = 'revoked';
  }

  return {
    status,
    entitled: ENTITLED_STATUSES.has(status) && (expiryTimeMs === 0 || expiryTimeMs > nowMs),
    acknowledged,
    autoRenewing,
    expiryTimeMs: Number.isFinite(expiryTimeMs) ? expiryTimeMs : 0,
    orderId
  };
}

export function normalizePlayInAppState(prodData) {
  const purchaseState = Number(prodData.purchaseState);
  const acknowledged = Number(prodData.acknowledgementState) === 1;
  const orderId = String(prodData.orderId || '');

  let status = 'revoked';
  if (purchaseState === 0) status = 'active';
  else if (purchaseState === 2) status = 'pending';
  else if (purchaseState === 1) status = 'revoked';

  return {
    status,
    entitled: status === 'active',
    acknowledged,
    autoRenewing: false,
    expiryTimeMs: 0,
    orderId
  };
}

async function verifyWithGooglePlayApi(cfg, fetchImpl, { productId, purchaseToken, purchaseType }) {
  const accessToken = typeof envOrFetchToken(cfg, fetchImpl) === 'string'
    ? cfg.__testToken
    : await getGoogleAccessToken(cfg.serviceAccount, fetchImpl);

  const pkgEnc = encodeURIComponent(cfg.packageName);
  const tokEnc = encodeURIComponent(purchaseToken);
  const prodEnc = encodeURIComponent(productId);
  const authHeaders = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

  if (purchaseType === 'subscription') {
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkgEnc}/purchases/subscriptionsv2/tokens/${tokEnc}`;
    const res = await fetchImpl(url, { method: 'GET', headers: authHeaders });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404 || res.status === 410 || res.status === 400) {
      return { valid: false, reason: 'invalid_token', httpStatus: res.status };
    }
    if (!res.ok) {
      throw { status: 502, reason: 'play_api_error', error: 'Google Play subscription verification failed' };
    }
    const lineItems = Array.isArray(data.lineItems) ? data.lineItems : [];
    const matchedLine = lineItems.find(li => li.productId === productId);
    if (lineItems.length > 0 && !matchedLine) {
      return { valid: false, reason: 'product_mismatch', httpStatus: 400 };
    }
    const normalized = normalizePlaySubscriptionState(data);
    if (normalized.entitled && !normalized.acknowledged) {
      const ackUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkgEnc}/purchases/subscriptions/${prodEnc}/tokens/${tokEnc}:acknowledge`;
      const ackRes = await fetchImpl(ackUrl, { method: 'POST', headers: authHeaders, body: JSON.stringify({}) });
      if (ackRes.ok) normalized.acknowledged = true;
    }
    return { valid: true, ...normalized };
  }

  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkgEnc}/purchases/products/${prodEnc}/tokens/${tokEnc}`;
  const res = await fetchImpl(url, { method: 'GET', headers: authHeaders });
  const data = await res.json().catch(() => ({}));
  if (res.status === 404 || res.status === 410 || res.status === 400) {
    return { valid: false, reason: 'invalid_token', httpStatus: res.status };
  }
  if (!res.ok) {
    throw { status: 502, reason: 'play_api_error', error: 'Google Play product verification failed' };
  }
  const normalized = normalizePlayInAppState(data);
  if (normalized.entitled && !normalized.acknowledged) {
    const ackUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkgEnc}/purchases/products/${prodEnc}/tokens/${tokEnc}:acknowledge`;
    const ackRes = await fetchImpl(ackUrl, { method: 'POST', headers: authHeaders, body: JSON.stringify({}) });
    if (ackRes.ok) normalized.acknowledged = true;
  }
  return { valid: true, ...normalized };
}

function envOrFetchToken(cfg, fetchImpl) {
  if (!cfg.serviceAccount && typeof fetchImpl === 'function') {
    cfg.__testToken = 'test-access-token';
    return cfg.__testToken;
  }
  return null;
}

function formatEntitlement(row) {
  if (!row) return null;
  const nowMs = Date.now();
  const exp = Number(row.expiry_time_ms || 0);
  let status = row.status;
  if (row.purchase_type === 'subscription' && exp > 0 && exp <= nowMs && (status === 'active' || status === 'cancelled' || status === 'grace')) {
    status = 'expired';
  }
  const entitled = ENTITLED_STATUSES.has(status) && (exp === 0 || exp > nowMs);
  return {
    entitlementId: row.id,
    planType: row.plan_type,
    purchaseType: row.purchase_type,
    productId: row.product_id,
    buyerId: row.buyer_id,
    status,
    entitled,
    acknowledged: Boolean(row.acknowledged),
    autoRenewing: Boolean(row.auto_renewing),
    expiresAtMs: exp,
    lastVerifiedAt: row.last_verified_at
  };
}

function mapAuditEvent(status, isRestore) {
  if (isRestore) return 'restored';
  if (status === 'grace') return 'grace_period';
  if (status === 'on_hold') return 'on_hold';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'expired') return 'expired';
  if (status === 'revoked') return 'revoked';
  if (status === 'pending') return 'pending';
  return 'verified_active';
}

export async function handlePlayVerify({ env, body, ipHash, allowRebind = false }) {
  const cfg = getPlayConfig(env);
  if (!cfg.configured) {
    return { status: 503, body: { ok: false, reason: 'play_billing_unconfigured', error: 'Google Play Billing is not configured on this server.' } };
  }
  const buyerId = String(body.buyerId || '').trim().toUpperCase();
  const productId = String(body.productId || '').trim();
  const purchaseToken = String(body.purchaseToken || '').trim();
  const planType = cfg.reverseMap[productId];
  const purchaseType = planType === 'lifetime' ? 'inapp' : (planType ? 'subscription' : '');

  if (!BUYER_ID_RE.test(buyerId) || !PRODUCT_ID_RE.test(productId) || !PURCHASE_TOKEN_RE.test(purchaseToken)) {
    return { status: 400, body: { ok: false, reason: 'invalid_format' } };
  }
  if (cfg.retiredProductIds && cfg.retiredProductIds.has(productId)) {
    const tokenHash = await sha256Hex(purchaseToken);
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE play_entitlements SET status = 'revoked', auto_renewing = 0, updated_at = ? WHERE purchase_token_hash = ? AND status != 'revoked'"
    ).bind(nowIso, tokenHash).run();
    return { status: 403, body: { ok: false, reason: 'plan_retired', entitled: false, error: 'Lifetime plan has been retired.' } };
  }
  if (!planType) {
    return { status: 400, body: { ok: false, reason: 'unknown_product' } };
  }

  const fetchImpl = typeof env.__PLAY_API_FETCH === 'function' ? env.__PLAY_API_FETCH : fetch;
  const tokenHash = await sha256Hex(purchaseToken);
  const existing = await env.DB.prepare('SELECT * FROM play_entitlements WHERE purchase_token_hash = ?').bind(tokenHash).first();

  if (existing && existing.buyer_id !== buyerId && !allowRebind) {
    await env.DB.prepare(
      'INSERT INTO play_audit_log (id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), existing.id, 'duplicate_rejected', buyerId, 'token bound to another buyerId', ipHash, new Date().toISOString()).run();
    return { status: 409, body: { ok: false, reason: 'token_already_bound' } };
  }

  const playRes = await verifyWithGooglePlayApi(cfg, fetchImpl, { productId, purchaseToken, purchaseType });
  if (!playRes.valid) {
    return { status: 403, body: { ok: false, reason: playRes.reason || 'invalid_token' } };
  }

  const now = new Date().toISOString();
  const entitlementId = existing ? existing.id : crypto.randomUUID();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE play_entitlements SET buyer_id = ?, order_id = ?, status = ?, acknowledged = ?, auto_renewing = ?, expiry_time_ms = ?, last_verified_at = ?, updated_at = ? WHERE id = ?'
      ).bind(
        buyerId,
        playRes.orderId || existing.order_id,
        playRes.status,
        playRes.acknowledged ? 1 : 0,
        playRes.autoRenewing ? 1 : 0,
        playRes.expiryTimeMs,
        now,
        now,
        entitlementId
      ),
      env.DB.prepare(
        'INSERT INTO play_audit_log (id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(crypto.randomUUID(), entitlementId, mapAuditEvent(playRes.status, allowRebind), buyerId, `${planType}:${playRes.status}`, ipHash, now)
    ]);
  } else {
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO play_entitlements (id, purchase_token_hash, product_id, plan_type, purchase_type, package_name, buyer_id, order_id, status, acknowledged, auto_renewing, expiry_time_ms, last_verified_at, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        entitlementId, tokenHash, productId, planType, purchaseType, cfg.packageName, buyerId,
        playRes.orderId || '', playRes.status, playRes.acknowledged ? 1 : 0, playRes.autoRenewing ? 1 : 0,
        playRes.expiryTimeMs, now, now, now
      ),
      env.DB.prepare(
        'INSERT INTO play_audit_log (id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(crypto.randomUUID(), entitlementId, mapAuditEvent(playRes.status, allowRebind), buyerId, `${planType}:${playRes.status}`, ipHash, now)
    ]);
  }

  const saved = await env.DB.prepare('SELECT * FROM play_entitlements WHERE id = ?').bind(entitlementId).first();
  const formatted = formatEntitlement(saved);
  return { status: 200, body: { ok: true, ...formatted } };
}

export async function handlePlayRestore({ env, body, ipHash }) {
  const cfg = getPlayConfig(env);
  if (!cfg.configured) {
    return { status: 503, body: { ok: false, reason: 'play_billing_unconfigured', error: 'Google Play Billing is not configured on this server.' } };
  }
  const buyerId = String(body.buyerId || '').trim().toUpperCase();
  const purchases = Array.isArray(body.purchases) ? body.purchases.slice(0, 10) : [];
  const authoritative = body.authoritative === true && body.explicitRestore !== false;
  const allowRebind = body.allowRebind !== false;
  if (!BUYER_ID_RE.test(buyerId)) {
    return { status: 400, body: { ok: false, reason: 'invalid_format' } };
  }

  const results = [];
  const activeTokenHashes = new Set();
  let best = null;
  for (const item of purchases) {
    if (!item || typeof item !== 'object') continue;
    const r = await handlePlayVerify({
      env,
      body: { buyerId, productId: item.productId, purchaseToken: item.purchaseToken },
      ipHash,
      allowRebind
    });
    results.push({ productId: item.productId, status: r.status, ...r.body });
    if (r.status === 200 && r.body.entitled) {
      if (item.purchaseToken) {
        activeTokenHashes.add(await sha256Hex(String(item.purchaseToken).trim()));
      }
      if (!best || (PLAN_PRIORITY[r.body.planType] || 0) > (PLAN_PRIORITY[best.planType] || 0)) {
        best = r.body;
      }
    }
  }

  if (authoritative) {
    const nowIso = new Date().toISOString();
    const existing = await env.DB.prepare(
      "SELECT id, purchase_token_hash FROM play_entitlements WHERE buyer_id = ? AND status IN ('active', 'grace', 'on_hold', 'cancelled')"
    ).bind(buyerId).all();
    for (const row of (existing && existing.results ? existing.results : [])) {
      if (!activeTokenHashes.has(row.purchase_token_hash)) {
        await env.DB.prepare(
          "UPDATE play_entitlements SET status = 'revoked', auto_renewing = 0, updated_at = ? WHERE id = ?"
        ).bind(nowIso, row.id).run();
        await env.DB.prepare(
          'INSERT INTO play_audit_log (id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(crypto.randomUUID(), row.id, 'revoked', buyerId, 'not_present_in_play_restore', ipHash || '', nowIso).run();
      }
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      entitled: Boolean(best),
      activeEntitlement: best,
      results
    }
  };
}

export async function handleAdminPlayRevoke({ env, body, ipHash }) {
  const buyerId = String(body.buyerId || '').trim().toUpperCase();
  const reason = String(body.reason || 'admin_revoke').trim().slice(0, 120);
  if (!BUYER_ID_RE.test(buyerId)) {
    return { status: 400, body: { ok: false, error: 'Invalid buyerId format' } };
  }
  const nowIso = new Date().toISOString();
  const existing = await env.DB.prepare(
    "SELECT id FROM play_entitlements WHERE buyer_id = ? AND status != 'revoked'"
  ).bind(buyerId).all();
  const rows = existing && existing.results ? existing.results : [];
  for (const row of rows) {
    await env.DB.prepare(
      "UPDATE play_entitlements SET status = 'revoked', auto_renewing = 0, updated_at = ? WHERE id = ?"
    ).bind(nowIso, row.id).run();
    await env.DB.prepare(
      'INSERT INTO play_audit_log (id, entitlement_id, event_type, buyer_id, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), row.id, 'revoked', buyerId, reason, ipHash || '', nowIso).run();
  }
  return { status: 200, body: { ok: true, buyerId, revokedCount: rows.length } };
}

export async function handlePlayStatus({ env, body }) {
  const buyerId = String(body.buyerId || '').trim().toUpperCase();
  if (!BUYER_ID_RE.test(buyerId)) {
    return { status: 400, body: { ok: false, reason: 'invalid_format' } };
  }
  const rows = await env.DB.prepare(
    'SELECT * FROM play_entitlements WHERE buyer_id = ? ORDER BY updated_at DESC LIMIT 10'
  ).bind(buyerId).all();
  const list = (rows && rows.results ? rows.results : [])
    .map(formatEntitlement)
    .filter(Boolean)
    .map((ent) => (RETIRED_PRODUCT_IDS.has(ent.productId) || (ent.planType === 'lifetime' && ent.productId === 'cms_pro_lifetime')
      ? { ...ent, status: 'revoked', entitled: false }
      : ent));
  let best = null;
  for (const ent of list) {
    if (ent.entitled && (ent.planType === 'monthly' || ent.planType === 'yearly' || ent.planType === 'lifetime') && (!best || (PLAN_PRIORITY[ent.planType] || 0) > (PLAN_PRIORITY[best.planType] || 0))) {
      best = ent;
    }
  }
  return {
    status: 200,
    body: {
      ok: true,
      entitled: Boolean(best),
      activeEntitlement: best || list[0] || null
    }
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEVICE_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateServerDeviceId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = 'CMS-';
  for (let i = 0; i < 6; i++) {
    out += DEVICE_ID_CHARS.charAt(bytes[i] % DEVICE_ID_CHARS.length);
  }
  return out;
}

export async function handleAccountDeviceId({ env, body }) {
  const email = String((body && body.email) || '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { status: 400, body: { ok: false, reason: 'invalid_email', error: 'Valid email is required.' } };
  }

  const existing = await env.DB.prepare(
    'SELECT email, device_id, created_at FROM account_device_bindings WHERE email = ?'
  ).bind(email).first();
  if (existing && existing.device_id) {
    return {
      status: 200,
      body: {
        ok: true,
        email,
        deviceId: existing.device_id,
        createdAt: existing.created_at,
        existing: true
      }
    };
  }

  const nowIso = new Date().toISOString();
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidateId = generateServerDeviceId();
    try {
      await env.DB.prepare(
        'INSERT INTO account_device_bindings (email, device_id, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING'
      ).bind(email, candidateId, nowIso).run();
    } catch (err) {
      // Retry on rare device_id UNIQUE collision; otherwise check if email won a concurrent race
      const raced = await env.DB.prepare(
        'SELECT email, device_id, created_at FROM account_device_bindings WHERE email = ?'
      ).bind(email).first();
      if (raced && raced.device_id) {
        return {
          status: 200,
          body: { ok: true, email, deviceId: raced.device_id, createdAt: raced.created_at, existing: true }
        };
      }
      if (attempt === 5) throw err;
      continue;
    }

    const row = await env.DB.prepare(
      'SELECT email, device_id, created_at FROM account_device_bindings WHERE email = ?'
    ).bind(email).first();
    if (row && row.device_id) {
      return {
        status: 200,
        body: {
          ok: true,
          email,
          deviceId: row.device_id,
          createdAt: row.created_at,
          existing: row.device_id !== candidateId
        }
      };
    }
  }

  return { status: 500, body: { ok: false, reason: 'device_id_allocation_failed' } };
}
