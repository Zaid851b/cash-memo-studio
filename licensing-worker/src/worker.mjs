/**
 * Cash Memo Studio — Phase 7A-2 Hardened Private Licensing Worker (Cloudflare Workers + D1)
 * Pure Web Crypto API, zero external dependencies, fail-closed security defaults.
 *
 * Security invariants:
 * - Never returns ADMIN_API_TOKEN, LICENSE_SECRET_*, IP_HASH_SALT, code_hash, or recovery_code_hash.
 * - Never exposes any public license generation endpoint.
 * - Verifies HMAC-SHA256 tag against immutable issued_buyer_id on every /verify & /restore so D1
 *   compromise alone cannot forge valid CMSL-* licenses.
 * - Uses atomic D1 batch() + CAS predicates for issuance, revocation, migration, and recovery.
 * - Uses atomic SQLite UPSERT ... RETURNING for rate limiting (no TOCTOU race).
 */

import { handlePlayVerify, handlePlayRestore, handlePlayStatus, handleAdminPlayRevoke, handleAccountDeviceId } from './play-billing.mjs';

const BUYER_ID_RE = /^CMS-[A-Z0-9]{6}$/;
const PAYMENT_REF_RE = /^[A-Z0-9][A-Z0-9\-_]{5,47}$/;
const LICENSE_CODE_RE = /^CMSL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const RECOVERY_CODE_RE = /^REC-[A-Z0-9]{6}-[A-Z0-9]{6}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BEARER_TOKEN_RE = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/;
const MAX_AUTH_HEADER_LEN = 512;
const MAX_BODY_BYTES = 16 * 1024;
const DEFAULT_MAX_SELF_MIGRATIONS = 5;
const BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // length 32 (divides 256 evenly)

const BASE_SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY'
};

const encoder = new TextEncoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(str));
  return toHex(digest);
}

function toB64Url(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function signEntitlementProof(env, { sub, lid, src, plan = 'lifetime', exp = 0 }) {
  if (!env || !env.ENTITLEMENT_SIGNING_PRIVATE_JWK) return '';
  let jwk;
  try {
    jwk = typeof env.ENTITLEMENT_SIGNING_PRIVATE_JWK === 'string'
      ? JSON.parse(env.ENTITLEMENT_SIGNING_PRIVATE_JWK)
      : env.ENTITLEMENT_SIGNING_PRIVATE_JWK;
  } catch {
    return '';
  }
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d) return '';
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const kid = String((env && env.ENTITLEMENT_KEY_ID) || jwk.kid || 'ep1').trim();
  const payload = { v: 1, kid, sub, lid, src, plan, iat: Date.now(), exp: Number(exp || 0) };
  const bodyB64 = toB64Url(JSON.stringify(payload));
  const msg = `CMSP1.${bodyB64}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(msg));
  return `${msg}.${toB64Url(sig)}`;
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toHex(sig);
}

async function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(a)));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(b)));
  let diff = ha.length ^ hb.length;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

function randomChars(len) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  // 256 % 32 === 0 -> bitmask (& 31) is uniform with zero modulo bias
  for (let i = 0; i < len; i++) out += BASE32_ALPHABET[bytes[i] & 31];
  return out;
}

function generateRecoveryCode() {
  return `REC-${randomChars(6)}-${randomChars(6)}`;
}

async function computeLicenseCode(secret, keyId, licenseId, issuedBuyerId, nonce) {
  const mac = (await hmacSha256Hex(secret, `CMSL|${keyId}|${licenseId}|${issuedBuyerId}|${nonce}`)).toUpperCase();
  return `CMSL-${nonce.slice(0, 4)}-${nonce.slice(4, 8)}-${mac.slice(0, 4)}-${mac.slice(4, 8)}`;
}

async function generateLicenseCode(secret, keyId, licenseId, buyerId) {
  const nonce = randomChars(8);
  return computeLicenseCode(secret, keyId, licenseId, buyerId, nonce);
}

async function verifyLicenseMac(secret, row, licenseCode) {
  const issuedBuyer = row.issued_buyer_id || row.buyer_id;
  const parts = licenseCode.split('-');
  if (parts.length !== 5 || parts[0] !== 'CMSL') return false;
  const nonce = parts[1] + parts[2];
  const expected = await computeLicenseCode(secret, row.key_id, row.id, issuedBuyer, nonce);
  return constantTimeEqual(licenseCode, expected);
}

function maskCode(code) {
  const norm = normalizeCode(code);
  return `CMSL-****-****-****-${norm.slice(-4)}`;
}

function normalizeBuyerId(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizePaymentRef(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeCode(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

function isConfiguredSecret(val, minLen = 32) {
  return typeof val === 'string' && val.trim().length >= minLen && !val.includes('REPLACE_WITH');
}

function parseOrigins(csv) {
  return String(csv || '')
    .split(',')
    .map(s => s.trim())
    // Explicitly ignore wildcard origins for defense-in-depth
    .filter(s => s && s !== '*');
}

function buildCorsHeaders(request, allowedList, isAdmin) {
  const origin = request.headers.get('Origin') || '';
  const headers = Object.assign({}, BASE_SECURITY_HEADERS);
  const originAllowed = !origin || allowedList.includes(origin);
  if (origin && originAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = isAdmin ? 'GET, POST, OPTIONS' : 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = isAdmin ? 'Content-Type, Authorization' : 'Content-Type';
  }
  return { headers, origin, originAllowed };
}

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}

async function readJsonBody(request) {
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ct || !ct.split(';')[0].trim().startsWith('application/json')) {
    throw { status: 415, error: 'Content-Type must be application/json' };
  }
  const clHeader = request.headers.get('Content-Length');
  if (clHeader !== null && Number(clHeader) > MAX_BODY_BYTES) {
    throw { status: 413, error: 'Payload too large' };
  }
  const raw = await request.text();
  if (encoder.encode(raw).length > MAX_BODY_BYTES) {
    throw { status: 413, error: 'Payload too large' };
  }
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Must be JSON object');
    }
    return parsed;
  } catch {
    throw { status: 400, error: 'Invalid JSON body' };
  }
}

async function getIpHash(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  return (await sha256Hex(`${env.IP_HASH_SALT}:${ip}`)).slice(0, 24);
}

async function checkRateLimit(db, bucketKey, maxCount, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    'INSERT INTO rate_limits (bucket_key, window_start, count) VALUES (?, ?, 1) ' +
    'ON CONFLICT(bucket_key) DO UPDATE SET ' +
    '  count = CASE WHEN (? - window_start) >= ? THEN 1 ELSE count + 1 END, ' +
    '  window_start = CASE WHEN (? - window_start) >= ? THEN ? ELSE window_start END ' +
    'RETURNING window_start, count'
  ).bind(bucketKey, now, now, windowSec, now, windowSec, now).first();

  if (!row) return { allowed: false, retryAfter: windowSec };
  const count = Number(row.count);
  const windowStart = Number(row.window_start);
  if (count > maxCount) {
    return { allowed: false, retryAfter: Math.max(1, windowSec - (now - windowStart)) };
  }
  return { allowed: true };
}

function buildAuditStmt(db, { licenseId, eventType, actor, oldBuyerId = null, newBuyerId = null, detail = '', ipHash = '' }) {
  return db.prepare(
    'INSERT INTO license_audit_log (id, license_id, event_type, actor, old_buyer_id, new_buyer_id, detail, ip_hash, created_at) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    crypto.randomUUID(),
    licenseId,
    eventType,
    actor,
    oldBuyerId,
    newBuyerId,
    String(detail || '').slice(0, 240),
    ipHash,
    new Date().toISOString()
  );
}

function sanitizeLicenseRow(row) {
  return {
    id: row.id,
    codeMasked: row.code_masked,
    keyId: row.key_id,
    buyerId: row.buyer_id,
    issuedBuyerId: row.issued_buyer_id || row.buyer_id,
    paymentRef: row.payment_ref,
    paymentAmountInr: row.payment_amount_inr,
    paymentApprovedBy: row.payment_approved_by,
    paymentApprovedAt: row.payment_approved_at,
    customerLabel: row.customer_label,
    status: row.status,
    migrationCount: row.migration_count,
    isLegacyMigration: Boolean(row.is_legacy_migration),
    revokedAt: row.revoked_at,
    revokeReason: row.revoke_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function getKeyRing(env) {
  const ring = {};
  if (isConfiguredSecret(env.LICENSE_SECRET_CURRENT)) {
    ring[String(env.LICENSE_KEY_ID || 'k1')] = env.LICENSE_SECRET_CURRENT;
  }
  if (isConfiguredSecret(env.LICENSE_SECRET_PREVIOUS) && env.LICENSE_PREV_KEY_ID) {
    ring[String(env.LICENSE_PREV_KEY_ID)] = env.LICENSE_SECRET_PREVIOUS;
  }
  return ring;
}

function getMaxSelfMigrations(env) {
  const n = Number(env.MAX_SELF_SERVICE_MIGRATIONS);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : DEFAULT_MAX_SELF_MIGRATIONS;
}

async function requireAdmin(request, env) {
  if (!isConfiguredSecret(env.ADMIN_API_TOKEN)) {
    return { ok: false, status: 503, error: 'Admin authentication is not configured' };
  }
  const auth = request.headers.get('Authorization') || '';
  if (!auth || auth.length > MAX_AUTH_HEADER_LEN) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  const match = BEARER_TOKEN_RE.exec(auth);
  if (!match) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  const valid = await constantTimeEqual(match[1], env.ADMIN_API_TOKEN);
  if (!valid) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  return { ok: true, actor: 'admin' };
}

function validateRuntimeConfig(env) {
  if (!env.DB) return 'Database binding not configured';
  if (!isConfiguredSecret(env.LICENSE_SECRET_CURRENT)) return 'Licensing secret not configured';
  if (!isConfiguredSecret(env.IP_HASH_SALT, 16)) return 'IP hash salt not configured';
  if (env.LICENSE_SECRET_PREVIOUS && !isConfiguredSecret(env.LICENSE_SECRET_PREVIOUS)) {
    return 'Previous licensing secret is malformed';
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();
    const isAdminRoute = path.startsWith('/api/v1/admin');
    const allowedOrigins = parseOrigins(isAdminRoute ? env.ADMIN_ALLOWED_ORIGINS : env.PUBLIC_ALLOWED_ORIGINS);
    const { headers, origin, originAllowed } = buildCorsHeaders(request, allowedOrigins, isAdminRoute);

    // Reject disallowed Origin preflight or cross-origin admin requests
    if (origin && !originAllowed && (method === 'OPTIONS' || isAdminRoute)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, headers);
    }

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    // Health check (never leaks secrets or DB contents)
    if (path === '/api/v1/health') {
      if (method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'GET' });
      return jsonResponse({ ok: true, service: 'cms-licensing', version: '1.1.0' }, 200, headers);
    }

    const configErr = validateRuntimeConfig(env);
    if (configErr) {
      return jsonResponse({ error: configErr }, 503, headers);
    }

    const ipHash = await getIpHash(request, env);

    try {
      // ==================== ADMIN ROUTES (FAIL-CLOSED) ====================
      if (isAdminRoute) {
        const rl = await checkRateLimit(env.DB, `adm:${ipHash}`, 60, 60);
        if (!rl.allowed) {
          return jsonResponse({ error: 'Too many requests' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const auth = await requireAdmin(request, env);
        if (!auth.ok) {
          const authHdr = auth.status === 401 ? { ...headers, 'WWW-Authenticate': 'Bearer realm="cms-licensing"' } : headers;
          return jsonResponse({ error: auth.error }, auth.status, authHdr);
        }

        // Collection route: POST (issue) / GET (list)
        if (path === '/api/v1/admin/licenses') {
          if (method === 'POST') {
            const body = await readJsonBody(request);
            const buyerId = normalizeBuyerId(body.buyerId);
            const paymentRef = normalizePaymentRef(body.paymentRef);
            const amountInr = Number(body.paymentAmountInr ?? 500);
            const customerLabel = String(body.customerLabel || '').trim().slice(0, 120);
            const approvedBy = String(body.approvedBy || 'owner').trim().slice(0, 80);
            const isLegacyMigration = body.isLegacyMigration === true ? 1 : 0;

            if (!BUYER_ID_RE.test(buyerId)) {
              return jsonResponse({ error: 'Invalid Buyer ID format (expected CMS-XXXXXX)' }, 400, headers);
            }
            if (!PAYMENT_REF_RE.test(paymentRef)) {
              return jsonResponse({ error: 'Invalid payment reference (6-48 alphanumeric/-/_ chars)' }, 400, headers);
            }
            if (!Number.isInteger(amountInr) || amountInr <= 0 || amountInr > 1000000) {
              return jsonResponse({ error: 'Invalid payment amount' }, 400, headers);
            }

            const keyId = String(env.LICENSE_KEY_ID || 'k1');
            const licenseId = crypto.randomUUID();
            const licenseCode = await generateLicenseCode(env.LICENSE_SECRET_CURRENT, keyId, licenseId, buyerId);
            const recoveryCode = generateRecoveryCode();
            const codeHash = await sha256Hex(licenseCode);
            const recoveryHash = await sha256Hex(recoveryCode);
            const now = new Date().toISOString();

            // Atomic batch: INSERT license + INSERT audit log (rolled back together on UNIQUE conflict)
            try {
              await env.DB.batch([
                env.DB.prepare(
                  'INSERT INTO licenses (id, code_hash, code_masked, key_id, buyer_id, issued_buyer_id, payment_ref, ' +
                  'payment_amount_inr, payment_approved_by, payment_approved_at, customer_label, status, ' +
                  'recovery_code_hash, migration_count, is_legacy_migration, created_at, updated_at) ' +
                  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 0, ?, ?, ?)"
                ).bind(
                  licenseId, codeHash, maskCode(licenseCode), keyId, buyerId, buyerId, paymentRef,
                  amountInr, approvedBy, now, customerLabel, recoveryHash, isLegacyMigration, now, now
                ),
                buildAuditStmt(env.DB, {
                  licenseId,
                  eventType: isLegacyMigration ? 'legacy_imported' : 'issued',
                  actor: approvedBy,
                  newBuyerId: buyerId,
                  detail: `ref=${paymentRef};amt=${amountInr};kid=${keyId};legacy=${isLegacyMigration}`,
                  ipHash
                })
              ]);
            } catch (dbErr) {
              const msg = String((dbErr && dbErr.message) || '');
              if (msg.includes('UNIQUE') || msg.includes('constraint')) {
                return jsonResponse({ error: 'Duplicate payment reference or active Buyer ID license' }, 409, headers);
              }
              throw dbErr;
            }

            const created = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(licenseId).first();
            return jsonResponse({
              license: sanitizeLicenseRow(created),
              // Returned ONCE only — never stored in plaintext or returned by any GET endpoint
              oneTimeCredentials: { licenseCode, recoveryCode }
            }, 201, headers);
          }

          if (method === 'GET') {
            const status = url.searchParams.get('status');
            const rawBuyer = url.searchParams.get('buyerId');
            const rawLimit = url.searchParams.get('limit');
            const rawOffset = url.searchParams.get('offset');
            const clauses = [];
            const params = [];

            if (status !== null && status !== '') {
              if (status !== 'active' && status !== 'revoked') {
                return jsonResponse({ error: 'Invalid status filter (expected active or revoked)' }, 400, headers);
              }
              clauses.push('status = ?');
              params.push(status);
            }
            if (rawBuyer !== null && rawBuyer !== '') {
              const buyer = normalizeBuyerId(rawBuyer);
              if (!BUYER_ID_RE.test(buyer)) {
                return jsonResponse({ error: 'Invalid buyerId filter (expected CMS-XXXXXX)' }, 400, headers);
              }
              clauses.push('buyer_id = ?');
              params.push(buyer);
            }
            const limit = rawLimit === null ? 100 : Number(rawLimit);
            const offset = rawOffset === null ? 0 : Number(rawOffset);
            if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
              return jsonResponse({ error: 'Invalid limit (expected 1-200)' }, 400, headers);
            }
            if (!Number.isInteger(offset) || offset < 0) {
              return jsonResponse({ error: 'Invalid offset (expected >= 0)' }, 400, headers);
            }

            let sql = 'SELECT * FROM licenses';
            if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
            sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
            params.push(limit, offset);
            const res = await env.DB.prepare(sql).bind(...params).all();
            return jsonResponse({ licenses: (res.results || []).map(sanitizeLicenseRow), limit, offset }, 200, headers);
          }

          return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'GET, POST' });
        }

        // Single license + audit log
        const singleMatch = /^\/api\/v1\/admin\/licenses\/([^/]+)$/.exec(path);
        if (singleMatch) {
          if (method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'GET' });
          const id = singleMatch[1];
          if (!UUID_RE.test(id)) return jsonResponse({ error: 'Invalid license ID' }, 400, headers);
          const row = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          if (!row) return jsonResponse({ error: 'License not found' }, 404, headers);
          const audits = await env.DB.prepare(
            'SELECT id, event_type, actor, old_buyer_id, new_buyer_id, detail, created_at FROM license_audit_log WHERE license_id = ? ORDER BY created_at DESC LIMIT 100'
          ).bind(id).all();
          return jsonResponse({ license: sanitizeLicenseRow(row), auditLog: audits.results || [] }, 200, headers);
        }

        // Revoke license (atomic CAS + audit log)
        const revokeMatch = /^\/api\/v1\/admin\/licenses\/([^/]+)\/revoke$/.exec(path);
        if (revokeMatch) {
          if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
          const id = revokeMatch[1];
          if (!UUID_RE.test(id)) return jsonResponse({ error: 'Invalid license ID' }, 400, headers);
          const body = await readJsonBody(request);
          const reason = String(body.reason || 'Revoked by owner').trim().slice(0, 200);
          const row = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          if (!row) return jsonResponse({ error: 'License not found' }, 404, headers);
          if (row.status === 'revoked') return jsonResponse({ error: 'License already revoked' }, 409, headers);

          const now = new Date().toISOString();
          const [updRes] = await env.DB.batch([
            env.DB.prepare(
              "UPDATE licenses SET status = 'revoked', revoked_at = ?, revoke_reason = ?, updated_at = ? " +
              "WHERE id = ? AND status = 'active'"
            ).bind(now, reason, now, id),
            env.DB.prepare(
              'INSERT INTO license_audit_log (id, license_id, event_type, actor, old_buyer_id, new_buyer_id, detail, ip_hash, created_at) ' +
              "SELECT ?, ?, 'revoked', 'admin', ?, NULL, ?, ?, ? WHERE changes() = 1"
            ).bind(crypto.randomUUID(), id, row.buyer_id, reason, ipHash, now)
          ]);
          if (!updRes || !updRes.meta || updRes.meta.changes !== 1) {
            return jsonResponse({ error: 'License already revoked' }, 409, headers);
          }
          const updated = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          return jsonResponse({ license: sanitizeLicenseRow(updated) }, 200, headers);
        }

        // Admin-assisted device migration (atomic CAS + audit log)
        const migrateMatch = /^\/api\/v1\/admin\/licenses\/([^/]+)\/migrate$/.exec(path);
        if (migrateMatch) {
          if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
          const id = migrateMatch[1];
          if (!UUID_RE.test(id)) return jsonResponse({ error: 'Invalid license ID' }, 400, headers);
          const body = await readJsonBody(request);
          const newBuyerId = normalizeBuyerId(body.newBuyerId);
          const reason = String(body.reason || 'Owner-approved device migration').trim().slice(0, 200);
          if (!BUYER_ID_RE.test(newBuyerId)) {
            return jsonResponse({ error: 'Invalid newBuyerId format (expected CMS-XXXXXX)' }, 400, headers);
          }
          const row = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          if (!row) return jsonResponse({ error: 'License not found' }, 404, headers);
          if (row.status !== 'active') return jsonResponse({ error: 'Cannot migrate a revoked license' }, 409, headers);
          if (row.buyer_id === newBuyerId) return jsonResponse({ error: 'newBuyerId matches current buyerId' }, 400, headers);

          const newRecovery = generateRecoveryCode();
          const newRecoveryHash = await sha256Hex(newRecovery);
          const now = new Date().toISOString();
          let updRes;
          try {
            [updRes] = await env.DB.batch([
              env.DB.prepare(
                'UPDATE licenses SET buyer_id = ?, recovery_code_hash = ?, migration_count = migration_count + 1, updated_at = ? ' +
                "WHERE id = ? AND status = 'active' AND buyer_id = ?"
              ).bind(newBuyerId, newRecoveryHash, now, id, row.buyer_id),
              env.DB.prepare(
                'INSERT INTO license_audit_log (id, license_id, event_type, actor, old_buyer_id, new_buyer_id, detail, ip_hash, created_at) ' +
                "SELECT ?, ?, 'admin_migrated', 'admin', ?, ?, ?, ?, ? WHERE changes() = 1"
              ).bind(crypto.randomUUID(), id, row.buyer_id, newBuyerId, reason, ipHash, now)
            ]);
          } catch (dbErr) {
            const msg = String((dbErr && dbErr.message) || '');
            if (msg.includes('UNIQUE') || msg.includes('constraint')) {
              return jsonResponse({ error: 'Target Buyer ID already has an active license' }, 409, headers);
            }
            throw dbErr;
          }
          if (!updRes || !updRes.meta || updRes.meta.changes !== 1) {
            return jsonResponse({ error: 'Concurrent modification detected; please retry' }, 409, headers);
          }
          const updated = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          return jsonResponse({
            license: sanitizeLicenseRow(updated),
            oneTimeRecoveryCode: newRecovery
          }, 200, headers);
        }

        // Admin-assisted recovery code rotation (atomic CAS + audit log)
        const rotMatch = /^\/api\/v1\/admin\/licenses\/([^/]+)\/rotate-recovery$/.exec(path);
        if (rotMatch) {
          if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
          const id = rotMatch[1];
          if (!UUID_RE.test(id)) return jsonResponse({ error: 'Invalid license ID' }, 400, headers);
          const body = await readJsonBody(request);
          const reason = String(body.reason || 'Owner-approved recovery code rotation').trim().slice(0, 200);
          const row = await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
          if (!row) return jsonResponse({ error: 'License not found' }, 404, headers);
          if (row.status !== 'active') return jsonResponse({ error: 'Cannot rotate recovery code for a revoked license' }, 409, headers);

          const newRecovery = generateRecoveryCode();
          const newRecoveryHash = await sha256Hex(newRecovery);
          const now = new Date().toISOString();
          const [updRes] = await env.DB.batch([
            env.DB.prepare(
              "UPDATE licenses SET recovery_code_hash = ?, updated_at = ? WHERE id = ? AND status = 'active' AND recovery_code_hash = ?"
            ).bind(newRecoveryHash, now, id, row.recovery_code_hash),
            env.DB.prepare(
              'INSERT INTO license_audit_log (id, license_id, event_type, actor, old_buyer_id, new_buyer_id, detail, ip_hash, created_at) ' +
              "SELECT ?, ?, 'admin_migrated', 'admin', ?, ?, ?, ?, ? WHERE changes() = 1"
            ).bind(crypto.randomUUID(), id, row.buyer_id, row.buyer_id, `recovery_rotated: ${reason}`.slice(0, 240), ipHash, now)
          ]);
          if (!updRes || !updRes.meta || updRes.meta.changes !== 1) {
            return jsonResponse({ error: 'Concurrent modification detected; please retry' }, 409, headers);
          }
          return jsonResponse({
            license: sanitizeLicenseRow(await env.DB.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first()),
            oneTimeRecoveryCode: newRecovery
          }, 200, headers);
        }

        if (path === '/api/v1/admin/play/revoke') {
          if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
          const body = await readJsonBody(request);
          const res = await handleAdminPlayRevoke({ env, body, ipHash });
          return jsonResponse(res.body, res.status, headers);
        }

        return jsonResponse({ error: 'Not found' }, 404, headers);
      }

      // ==================== PLAY BILLING VERIFY / RESTORE / STATUS ====================
      if (path === '/api/v1/play/verify') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rl = await checkRateLimit(env.DB, `pver:${ipHash}`, 20, 60);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const body = await readJsonBody(request);
        const res = await handlePlayVerify({ env, body, ipHash });
        return jsonResponse(res.body, res.status, headers);
      }

      if (path === '/api/v1/play/restore') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rl = await checkRateLimit(env.DB, `prst:${ipHash}`, 10, 300);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const body = await readJsonBody(request);
        const res = await handlePlayRestore({ env, body, ipHash });
        return jsonResponse(res.body, res.status, headers);
      }

      if (path === '/api/v1/play/status') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rl = await checkRateLimit(env.DB, `psts:${ipHash}`, 30, 60);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const body = await readJsonBody(request);
        const res = await handlePlayStatus({ env, body });
        return jsonResponse(res.body, res.status, headers);
      }

      if (path === '/api/v1/account/device-id') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rl = await checkRateLimit(env.DB, `acctdev:${ipHash}`, 30, 60);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const body = await readJsonBody(request);
        const res = await handleAccountDeviceId({ env, body });
        return jsonResponse(res.body, res.status, headers);
      }

      // ==================== PUBLIC VERIFY / RESTORE ROUTES ====================
      if (path === '/api/v1/licenses/verify') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rl = await checkRateLimit(env.DB, `ver:${ipHash}`, 20, 60);
        if (!rl.allowed) {
          return jsonResponse({ valid: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rl.retryAfter) });
        }
        const body = await readJsonBody(request);
        const licenseCode = normalizeCode(body.licenseCode);
        const buyerId = normalizeBuyerId(body.buyerId);
        if (!LICENSE_CODE_RE.test(licenseCode) || !BUYER_ID_RE.test(buyerId)) {
          return jsonResponse({ valid: false, reason: 'invalid_format' }, 400, headers);
        }

        const codeHash = await sha256Hex(licenseCode);
        const row = await env.DB.prepare('SELECT * FROM licenses WHERE code_hash = ?').bind(codeHash).first();
        if (!row) {
          return jsonResponse({ valid: false, reason: 'not_found' }, 404, headers);
        }

        const keyRing = getKeyRing(env);
        const signingSecret = keyRing[row.key_id];
        if (!signingSecret) {
          return jsonResponse({ valid: false, reason: 'key_retired' }, 403, headers);
        }
        // Cryptographically verify HMAC tag so D1 compromise alone cannot forge licenses
        if (!(await verifyLicenseMac(signingSecret, row, licenseCode))) {
          return jsonResponse({ valid: false, reason: 'invalid_signature' }, 403, headers);
        }

        if (row.status === 'revoked') {
          await buildAuditStmt(env.DB, { licenseId: row.id, eventType: 'verified_revoked', actor: 'public', oldBuyerId: buyerId, ipHash }).run();
          return jsonResponse({ valid: false, reason: 'revoked' }, 403, headers);
        }
        if (row.buyer_id !== buyerId) {
          await buildAuditStmt(env.DB, { licenseId: row.id, eventType: 'verified_mismatch', actor: 'public', oldBuyerId: buyerId, newBuyerId: row.buyer_id, ipHash }).run();
          return jsonResponse({ valid: false, reason: 'buyer_mismatch' }, 403, headers);
        }

        await buildAuditStmt(env.DB, { licenseId: row.id, eventType: 'verified_ok', actor: 'public', newBuyerId: buyerId, ipHash }).run();
        const entitlementProof = await signEntitlementProof(env, {
          sub: row.buyer_id,
          lid: row.id,
          src: row.is_legacy_migration ? 'legacy_migrated' : 'cmsl',
          plan: 'lifetime',
          exp: 0
        });
        const resp = {
          valid: true,
          licenseId: row.id,
          codeMasked: row.code_masked,
          buyerId: row.buyer_id,
          status: row.status,
          keyId: row.key_id
        };
        if (entitlementProof) resp.entitlementProof = entitlementProof;
        return jsonResponse(resp, 200, headers);
      }

      if (path === '/api/v1/licenses/restore') {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, { ...headers, Allow: 'POST' });
        const rlIp = await checkRateLimit(env.DB, `rst:${ipHash}`, 10, 300);
        if (!rlIp.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rlIp.retryAfter) });
        }
        const body = await readJsonBody(request);
        const licenseCode = normalizeCode(body.licenseCode);
        const oldBuyerId = normalizeBuyerId(body.oldBuyerId);
        const newBuyerId = normalizeBuyerId(body.newBuyerId);
        const recoveryCode = normalizeCode(body.recoveryCode);

        if (!LICENSE_CODE_RE.test(licenseCode) || !BUYER_ID_RE.test(oldBuyerId) || !BUYER_ID_RE.test(newBuyerId) || !RECOVERY_CODE_RE.test(recoveryCode)) {
          return jsonResponse({ ok: false, reason: 'invalid_format' }, 400, headers);
        }

        const codeHash = await sha256Hex(licenseCode);
        // Additional per-license rate limit defeats distributed brute-force against a single recovery code
        const rlLic = await checkRateLimit(env.DB, `rstl:${codeHash.slice(0, 24)}`, 5, 600);
        if (!rlLic.allowed) {
          return jsonResponse({ ok: false, reason: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(rlLic.retryAfter) });
        }

        const row = await env.DB.prepare('SELECT * FROM licenses WHERE code_hash = ?').bind(codeHash).first();
        if (!row || row.status !== 'active' || row.buyer_id !== oldBuyerId) {
          return jsonResponse({ ok: false, reason: 'restore_denied' }, 403, headers);
        }

        const keyRing = getKeyRing(env);
        const signingSecret = keyRing[row.key_id];
        if (!signingSecret || !(await verifyLicenseMac(signingSecret, row, licenseCode))) {
          return jsonResponse({ ok: false, reason: 'restore_denied' }, 403, headers);
        }

        if (Number(row.migration_count) >= getMaxSelfMigrations(env)) {
          return jsonResponse({ ok: false, reason: 'migration_limit_reached' }, 403, headers);
        }

        const providedRecHash = await sha256Hex(recoveryCode);
        if (!(await constantTimeEqual(providedRecHash, row.recovery_code_hash))) {
          return jsonResponse({ ok: false, reason: 'restore_denied' }, 403, headers);
        }

        const nextRecoveryCode = generateRecoveryCode();
        const nextRecoveryHash = await sha256Hex(nextRecoveryCode);
        const now = new Date().toISOString();

        // Atomic CAS prevents concurrent replay of the same single-use recovery code
        let updRes;
        try {
          [updRes] = await env.DB.batch([
            env.DB.prepare(
              'UPDATE licenses SET buyer_id = ?, recovery_code_hash = ?, migration_count = migration_count + 1, updated_at = ? ' +
              "WHERE id = ? AND status = 'active' AND buyer_id = ? AND recovery_code_hash = ?"
            ).bind(newBuyerId, nextRecoveryHash, now, row.id, oldBuyerId, row.recovery_code_hash),
            env.DB.prepare(
              'INSERT INTO license_audit_log (id, license_id, event_type, actor, old_buyer_id, new_buyer_id, detail, ip_hash, created_at) ' +
              "SELECT ?, ?, 'restored_migrated', 'public', ?, ?, 'self-service recovery code migration', ?, ? WHERE changes() = 1"
            ).bind(crypto.randomUUID(), row.id, oldBuyerId, newBuyerId, ipHash, now)
          ]);
        } catch (dbErr) {
          const msg = String((dbErr && dbErr.message) || '');
          if (msg.includes('UNIQUE') || msg.includes('constraint')) {
            return jsonResponse({ ok: false, reason: 'target_buyer_has_license' }, 409, headers);
          }
          throw dbErr;
        }
        if (!updRes || !updRes.meta || updRes.meta.changes !== 1) {
          return jsonResponse({ ok: false, reason: 'restore_conflict' }, 409, headers);
        }

        return jsonResponse({
          ok: true,
          licenseId: row.id,
          buyerId: newBuyerId,
          // Rotate single-use recovery code so the old one can never be replayed
          oneTimeRecoveryCode: nextRecoveryCode
        }, 200, headers);
      }

      return jsonResponse({ error: 'Not found' }, 404, headers);
    } catch (err) {
      if (err && typeof err.status === 'number') {
        return jsonResponse({ error: err.error }, err.status, headers);
      }
      return jsonResponse({ error: 'Internal server error' }, 500, headers);
    }
  }
};
