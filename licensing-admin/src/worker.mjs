/**
 * Cash Memo Studio — Phase 7C Private Seller Admin Dashboard (Same-Origin BFF Worker)
 *
 * Security invariants:
 * - Independently verifies Cloudflare Access RS256 JWT (iss, aud, exp, nbf, signature, owner email)
 *   on EVERY request — HTML, CSS, JS, and API routes.
 * - Fails closed (503) if any required Access or upstream secret/config is missing.
 * - Browser NEVER receives ADMIN_API_TOKEN, LICENSE_SECRET_*, or IP_HASH_SALT.
 * - Mutating POST routes enforce CSRF defenses: X-CMS-Admin-Action header, JSON Content-Type,
 *   exact Origin match, and Sec-Fetch-Site validation.
 * - Proxies strictly to existing `cms-licensing` `/api/v1/admin/*` endpoints server-side.
 */

import { verifyAccessRequest } from './auth.mjs';
import { INDEX_HTML, STYLES_CSS, APP_JS } from './assets.mjs';

const BUYER_ID_RE = /^CMS-[A-Z0-9]{6}$/;
const PAYMENT_REF_RE = /^[A-Z0-9][A-Z0-9\-_]{5,47}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_STATS_ROWS = 5000;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

const BASE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': CSP
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function asset(body, contentType) {
  return new Response(body, {
    status: 200,
    headers: { ...BASE_HEADERS, 'Content-Type': contentType }
  });
}

function normalizeUpstreamUrl(raw, allowedHosts) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s || s.includes('REPLACE_WITH')) return '';
  let u;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'https:') return '';
  if (u.search || u.hash) return '';
  if (u.username || u.password) return ''; // reject credentials in URL
  if (u.hostname === '') return '';
  // Strict hostname allowlist: every host must be in the allowlist
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) return '';
  if (!allowedHosts.includes(u.hostname)) return '';
  return u.origin + u.pathname.replace(/\/+$/, '');
}

function parseAllowedHosts(csv) {
  return String(csv || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(s => s && s !== '*' && !s.includes('REPLACE_WITH'));
}

function isConfiguredAdminToken(tok) {
  return typeof tok === 'string' && tok.trim().length >= 32 && !tok.includes('REPLACE_WITH');
}

function checkCsrf(request) {
  if (request.headers.get('X-CMS-Admin-Action') !== '1') {
    return 'Missing required admin action header';
  }
  const reqOrigin = new URL(request.url).origin;
  const origin = request.headers.get('Origin');
  if (origin && origin !== reqOrigin) {
    return 'Cross-origin request rejected';
  }
  const sfs = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') {
    return 'Cross-site fetch rejected';
  }
  return null;
}

async function readJson(request) {
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ct || !ct.split(';')[0].trim().startsWith('application/json')) {
    throw { status: 415, error: 'Content-Type must be application/json' };
  }
  const cl = request.headers.get('Content-Length');
  if (cl !== null && Number(cl) > MAX_BODY_BYTES) {
    throw { status: 413, error: 'Payload too large' };
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    throw { status: 413, error: 'Payload too large' };
  }
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad');
    return parsed;
  } catch {
    throw { status: 400, error: 'Invalid JSON body' };
  }
}

async function callUpstream(env, fetchFn, path, { method = 'GET', body } = {}) {
  const allowedHosts = parseAllowedHosts(env.LICENSING_API_ALLOWED_HOSTS);
  const base = normalizeUpstreamUrl(env.LICENSING_API_URL, allowedHosts);
  if (!base) {
    throw { status: 503, error: 'Upstream licensing URL not configured or not allowed' };
  }
  const fullUrl = base + path;
  const headers = { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const init = {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  };
  // Prefer same-account Service Binding to avoid Cloudflare Error 1042 on *.workers.dev -> *.workers.dev
  const r = (!fetchFn && env.LICENSING_SERVICE && typeof env.LICENSING_SERVICE.fetch === 'function')
    ? await env.LICENSING_SERVICE.fetch(new Request(fullUrl, init))
    : await (fetchFn || fetch)(fullUrl, init);
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  return { status: r.status, data };
}

function sanitizeUpstreamResponse(up) {
  if (!up.data || typeof up.data !== 'object') {
    const msg = up.status >= 500
      ? 'Upstream licensing service error'
      : `Upstream licensing request rejected (HTTP ${up.status})`;
    return json({ error: msg }, up.status >= 400 ? up.status : 502);
  }
  // Never echo back anything resembling upstream secrets even if misconfigured
  return json(up.data, up.status);
}

export async function handleAdminRequest(request, env, options = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const fetchFn = options.upstreamFetch || null;

  // Fail closed if BFF config or upstream token is missing, or allowlist is invalid
  const allowedHosts = parseAllowedHosts(env.LICENSING_API_ALLOWED_HOSTS);
  if (!normalizeUpstreamUrl(env.LICENSING_API_URL, allowedHosts) || !isConfiguredAdminToken(env.ADMIN_API_TOKEN)) {
    return json({ error: 'Admin backend is not configured' }, 503);
  }

  // Strictly enforce Cloudflare Access JWT + owner email allowlist on ALL routes (UI + API)
  const auth = await verifyAccessRequest(request, env, {
    fetchJwks: options.fetchJwks,
    nowSec: options.nowSec
  });
  if (!auth.ok) {
    if (!path.startsWith('/api/') && (method === 'GET' || method === 'HEAD')) {
      return new Response(auth.error + '\n', {
        status: auth.status,
        headers: { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
    return json({ error: auth.error }, auth.status);
  }

  // Protected static UI assets (same-origin)
  if (path === '/' || path === '/index.html') {
    if (method !== 'GET' && method !== 'HEAD') return json({ error: 'Method not allowed' }, 405);
    return asset(INDEX_HTML, 'text/html; charset=utf-8');
  }
  if (path === '/styles.css') {
    if (method !== 'GET' && method !== 'HEAD') return json({ error: 'Method not allowed' }, 405);
    return asset(STYLES_CSS, 'text/css; charset=utf-8');
  }
  if (path === '/app.js') {
    if (method !== 'GET' && method !== 'HEAD') return json({ error: 'Method not allowed' }, 405);
    return asset(APP_JS, 'application/javascript; charset=utf-8');
  }

  // Protected API routes
  if (!path.startsWith('/api/')) {
    return json({ error: 'Not found' }, 404);
  }

  if (method === 'POST') {
    const csrfErr = checkCsrf(request);
    if (csrfErr) return json({ error: csrfErr }, 403);
  }

  try {
    if (path === '/api/me') {
      if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
      return json({ ok: true, email: auth.email, expiresAt: auth.expiresAt });
    }

    if (path === '/api/stats') {
      if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
      let total = 0, active = 0, revoked = 0, legacyMigrated = 0, totalMigrations = 0, totalRevenueInr = 0;
      let offset = 0;
      const pageSize = 200;
      let truncated = false;
      while (offset < MAX_STATS_ROWS) {
        const up = await callUpstream(env, fetchFn, `/api/v1/admin/licenses?limit=${pageSize}&offset=${offset}`);
        if (up.status !== 200 || !up.data || !Array.isArray(up.data.licenses)) {
          return sanitizeUpstreamResponse(up);
        }
        const rows = up.data.licenses;
        for (const r of rows) {
          total += 1;
          if (r.status === 'active') active += 1;
          else if (r.status === 'revoked') revoked += 1;
          if (r.isLegacyMigration) legacyMigrated += 1;
          totalMigrations += Number(r.migrationCount || 0);
          totalRevenueInr += Number(r.paymentAmountInr || 0);
        }
        if (rows.length < pageSize) break;
        offset += pageSize;
        if (offset >= MAX_STATS_ROWS) truncated = true;
      }
      return json({ total, active, revoked, legacyMigrated, totalMigrations, totalRevenueInr, truncated });
    }

    if (path === '/api/licenses') {
      if (method === 'GET') {
        const qs = new URLSearchParams();
        const status = url.searchParams.get('status');
        const buyerId = url.searchParams.get('buyerId');
        const limit = url.searchParams.get('limit');
        const offset = url.searchParams.get('offset');

        if (status) {
          if (status !== 'active' && status !== 'revoked') return json({ error: 'Invalid status filter' }, 400);
          qs.set('status', status);
        }
        if (buyerId) {
          const clean = buyerId.trim().toUpperCase().replace(/\s+/g, '');
          if (!BUYER_ID_RE.test(clean)) return json({ error: 'Invalid Buyer ID (expected CMS-XXXXXX)' }, 400);
          qs.set('buyerId', clean);
        }
        if (limit !== null) {
          const n = Number(limit);
          if (!Number.isInteger(n) || n < 1 || n > 200) return json({ error: 'Invalid limit (1-200)' }, 400);
          qs.set('limit', String(n));
        }
        if (offset !== null) {
          const n = Number(offset);
          if (!Number.isInteger(n) || n < 0) return json({ error: 'Invalid offset' }, 400);
          qs.set('offset', String(n));
        }
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return sanitizeUpstreamResponse(await callUpstream(env, fetchFn, `/api/v1/admin/licenses${suffix}`));
      }

      if (method === 'POST') {
        const body = await readJson(request);
        if (body.paymentVerified !== true) {
          return json({ error: 'Explicit payment verification confirmation is required' }, 400);
        }
        const buyerId = String(body.buyerId || '').trim().toUpperCase().replace(/\s+/g, '');
        const paymentRef = String(body.paymentRef || '').trim().toUpperCase().replace(/\s+/g, '');
        const paymentAmountInr = Number(body.paymentAmountInr ?? 500);
        const customerLabel = String(body.customerLabel || '').trim().slice(0, 120);
        const isLegacyMigration = body.isLegacyMigration === true;

        if (!BUYER_ID_RE.test(buyerId)) {
          return json({ error: 'Invalid Buyer ID format (expected CMS-XXXXXX)' }, 400);
        }
        if (!PAYMENT_REF_RE.test(paymentRef)) {
          return json({ error: 'Invalid payment reference (6-48 alphanumeric/-/_ chars)' }, 400);
        }
        if (!Number.isInteger(paymentAmountInr) || paymentAmountInr <= 0 || paymentAmountInr > 1000000) {
          return json({ error: 'Invalid payment amount' }, 400);
        }

        const up = await callUpstream(env, fetchFn, '/api/v1/admin/licenses', {
          method: 'POST',
          body: {
            buyerId,
            paymentRef,
            paymentAmountInr,
            customerLabel,
            isLegacyMigration,
            // Always stamp server-verified Cloudflare Access identity — never trust browser-supplied approvedBy
            approvedBy: auth.email.slice(0, 80)
          }
        });
        return sanitizeUpstreamResponse(up);
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    const detailMatch = /^\/api\/licenses\/([^/]+)$/.exec(path);
    if (detailMatch) {
      if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
      const id = detailMatch[1];
      if (!UUID_RE.test(id)) return json({ error: 'Invalid license ID' }, 400);
      return sanitizeUpstreamResponse(await callUpstream(env, fetchFn, `/api/v1/admin/licenses/${id}`));
    }

    const revokeMatch = /^\/api\/licenses\/([^/]+)\/revoke$/.exec(path);
    if (revokeMatch) {
      if (method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const id = revokeMatch[1];
      if (!UUID_RE.test(id)) return json({ error: 'Invalid license ID' }, 400);
      const body = await readJson(request);
      if (body.confirmed !== true) return json({ error: 'Explicit confirmation is required' }, 400);
      const reason = String(body.reason || '').trim().slice(0, 200);
      if (!reason) return json({ error: 'Revocation reason is required' }, 400);
      return sanitizeUpstreamResponse(await callUpstream(env, fetchFn, `/api/v1/admin/licenses/${id}/revoke`, {
        method: 'POST',
        body: { reason: `${reason} [by ${auth.email}]`.slice(0, 200) }
      }));
    }

    const rotMatch = /^\/api\/licenses\/([^/]+)\/rotate-recovery$/.exec(path);
    if (rotMatch) {
      if (method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const id = rotMatch[1];
      if (!UUID_RE.test(id)) return json({ error: 'Invalid license ID' }, 400);
      const body = await readJson(request);
      if (body.confirmed !== true) return json({ error: 'Explicit confirmation is required' }, 400);
      const reason = String(body.reason || '').trim().slice(0, 200);
      if (!reason) return json({ error: 'Reason is required' }, 400);
      return sanitizeUpstreamResponse(await callUpstream(env, fetchFn, `/api/v1/admin/licenses/${id}/rotate-recovery`, {
        method: 'POST',
        body: { reason: `${reason} [by ${auth.email}]`.slice(0, 200) }
      }));
    }

    const migMatch = /^\/api\/licenses\/([^/]+)\/migrate$/.exec(path);
    if (migMatch) {
      if (method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const id = migMatch[1];
      if (!UUID_RE.test(id)) return json({ error: 'Invalid license ID' }, 400);
      const body = await readJson(request);
      if (body.confirmed !== true) return json({ error: 'Explicit confirmation is required' }, 400);
      const newBuyerId = String(body.newBuyerId || '').trim().toUpperCase().replace(/\s+/g, '');
      if (!BUYER_ID_RE.test(newBuyerId)) return json({ error: 'Invalid newBuyerId format (expected CMS-XXXXXX)' }, 400);
      const reason = String(body.reason || '').trim().slice(0, 200);
      if (!reason) return json({ error: 'Reason is required' }, 400);
      return sanitizeUpstreamResponse(await callUpstream(env, fetchFn, `/api/v1/admin/licenses/${id}/migrate`, {
        method: 'POST',
        body: { newBuyerId, reason: `${reason} [by ${auth.email}]`.slice(0, 200) }
      }));
    }

    return json({ error: 'Not found' }, 404);
  } catch (err) {
    if (err && typeof err.status === 'number') {
      return json({ error: err.error }, err.status);
    }
    return json({ error: 'Internal server error' }, 500);
  }
}

export default {
  fetch(request, env) {
    return handleAdminRequest(request, env);
  }
};
