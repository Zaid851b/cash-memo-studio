/**
 * Cloudflare Access RS256 JWT Verification (Pure Web Crypto, Zero Dependencies)
 *
 * Independently verifies the `Cf-Access-Jwt-Assertion` header on every request:
 * - Signature (RS256 only; rejects none/HS256/etc.)
 * - Trusted Cloudflare JWKS (${CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs)
 * - Issuer (`iss` === normalized team domain)
 * - Audience (`aud` matches `CF_ACCESS_AUD`)
 * - Temporal bounds (`exp`, `nbf`, `iat` with small clock-skew tolerance)
 * - Authorized owner email allowlist (exact case-insensitive match, wildcards ignored)
 */

const MAX_JWT_LEN = 8192;
const CLOCK_SKEW_SEC = 30;
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const JWKS_MIN_REFRESH_MS = 10 * 1000;

const jwksCache = new Map(); // teamDomain -> { keysByKid, fetchedAt, lastAttemptAt }
const textDecoder = new TextDecoder();

function base64UrlToUint8Array(b64url) {
  if (typeof b64url !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(b64url)) {
    throw new Error('Invalid base64url segment');
  }
  const pad = (4 - (b64url.length % 4)) % 4;
  const b64 = (b64url + '='.repeat(pad)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJwtJson(b64url) {
  const bytes = base64UrlToUint8Array(b64url);
  const parsed = JSON.parse(textDecoder.decode(bytes));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JWT JSON object');
  }
  return parsed;
}

export function normalizeTeamDomain(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s || s.includes('REPLACE_WITH')) return '';
  let u;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash) return '';
  if (!u.hostname.endsWith('.cloudflareaccess.com')) return '';
  return u.origin;
}

export function parseEmailAllowlist(csv) {
  return String(csv || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(s => s && s !== '*' && !s.includes('replace_with') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

export function isConfiguredAud(aud) {
  return typeof aud === 'string' && aud.trim().length >= 16 && !aud.includes('REPLACE_WITH') && !aud.includes('*');
}

async function importRsaKey(jwk) {
  return crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

async function getJwkForKid(teamDomain, kid, fetchJwksFn) {
  const now = Date.now();
  let entry = jwksCache.get(teamDomain);

  const needsFetch = !entry || (now - entry.fetchedAt) > JWKS_CACHE_TTL_MS;
  const missingKid = entry && !entry.keysByKid.has(kid) && (now - entry.lastAttemptAt) > JWKS_MIN_REFRESH_MS;

  if (needsFetch || missingKid) {
    const prev = entry || { keysByKid: new Map(), fetchedAt: 0, lastAttemptAt: 0 };
    prev.lastAttemptAt = now;
    jwksCache.set(teamDomain, prev);

    const fetcher = fetchJwksFn || (async (url) => {
      const res = await fetch(url, { cf: { cacheTtl: 300 } });
      if (!res.ok) throw new Error(`JWKS HTTP ${res.status}`);
      return res.json();
    });

    const data = await fetcher(`${teamDomain}/cdn-cgi/access/certs`);
    const keys = (data && Array.isArray(data.keys)) ? data.keys : [];
    const nextMap = new Map();
    for (const k of keys) {
      if (k && k.kid && k.kty === 'RSA' && k.n && k.e && (!k.alg || k.alg === 'RS256') && (!k.use || k.use === 'sig')) {
        try {
          nextMap.set(String(k.kid), await importRsaKey(k));
        } catch {
          // Ignore malformed individual key entries
        }
      }
    }
    entry = { keysByKid: nextMap, fetchedAt: now, lastAttemptAt: now };
    jwksCache.set(teamDomain, entry);
  }

  return entry.keysByKid.get(kid) || null;
}

export function clearJwksCache() {
  jwksCache.clear();
}

export async function verifyAccessRequest(request, env, options = {}) {
  const teamDomain = normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN);
  const expectedAud = String(env.CF_ACCESS_AUD || '').trim();
  const allowedEmails = parseEmailAllowlist(env.OWNER_EMAIL_ALLOWLIST);

  if (!teamDomain || !isConfiguredAud(expectedAud) || !allowedEmails.length) {
    return { ok: false, status: 503, error: 'Cloudflare Access verification is not configured' };
  }

  const jwt = (request.headers.get('Cf-Access-Jwt-Assertion') || '').trim();
  if (!jwt || jwt.length > MAX_JWT_LEN) {
    return { ok: false, status: 401, error: 'Cloudflare Access authentication required' };
  }

  const parts = jwt.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Invalid access token format' };
  }

  let header, payload, sigBytes;
  try {
    header = decodeJwtJson(parts[0]);
    payload = decodeJwtJson(parts[1]);
    sigBytes = base64UrlToUint8Array(parts[2]);
  } catch {
    return { ok: false, status: 401, error: 'Malformed access token' };
  }

  // Strictly enforce RS256 and require kid
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
    return { ok: false, status: 401, error: 'Unsupported access token algorithm' };
  }

  // Check issuer & audience before signature/JWKS lookup to reduce unnecessary fetches
  if (payload.iss !== teamDomain) {
    return { ok: false, status: 401, error: 'Invalid access token issuer' };
  }
  const audList = Array.isArray(payload.aud) ? payload.aud : (typeof payload.aud === 'string' ? [payload.aud] : []);
  if (!audList.includes(expectedAud)) {
    return { ok: false, status: 401, error: 'Invalid access token audience' };
  }

  const nowSec = typeof options.nowSec === 'number' ? options.nowSec : Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= (nowSec - CLOCK_SKEW_SEC)) {
    return { ok: false, status: 401, error: 'Access token expired' };
  }
  if (payload.nbf !== undefined && (typeof payload.nbf !== 'number' || payload.nbf > (nowSec + CLOCK_SKEW_SEC))) {
    return { ok: false, status: 401, error: 'Access token not yet valid' };
  }
  if (payload.iat !== undefined && (typeof payload.iat !== 'number' || payload.iat > (nowSec + 60))) {
    return { ok: false, status: 401, error: 'Invalid access token timestamp' };
  }

  let key;
  try {
    key = await getJwkForKid(teamDomain, header.kid, options.fetchJwks);
  } catch {
    return { ok: false, status: 503, error: 'Unable to reach Cloudflare Access JWKS' };
  }
  if (!key) {
    return { ok: false, status: 401, error: 'Unknown access token signing key' };
  }

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const sigValid = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    key,
    sigBytes,
    signingInput
  );
  if (!sigValid) {
    return { ok: false, status: 401, error: 'Invalid access token signature' };
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || !allowedEmails.includes(email)) {
    return { ok: false, status: 403, error: 'Access denied: identity is not authorized' };
  }

  return {
    ok: true,
    email,
    sub: typeof payload.sub === 'string' ? payload.sub : '',
    expiresAt: new Date(payload.exp * 1000).toISOString()
  };
}
