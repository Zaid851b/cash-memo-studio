# Phase 7C — Private Browser-Based Seller License Generator (`cms-licensing-admin`)

Same-origin, mobile-first Seller Admin Dashboard & Backend-for-Frontend (BFF) Cloudflare Worker protected by **Cloudflare Access** (Zero Trust). Allows the owner to generate, search, audit, rotate recovery codes, migrate, and revoke `CMSL-*` licenses directly from Android Chrome without Termux.

## Security Architecture

```
Android Chrome (Owner)
   │  (Cloudflare Access login cookie — ZERO tokens/secrets in browser)
   ▼
Cloudflare Access Edge Policy (allows ONLY exact authorized owner email)
   │  (adds signed RS256 Cf-Access-Jwt-Assertion)
   ▼
cms-licensing-admin (Same-Origin BFF Worker — licensing-admin/)
   ├─ Verifies RS256 signature via ${TEAM_DOMAIN}/cdn-cgi/access/certs (JWKS)
   ├─ Checks iss, aud, exp, nbf, iat & exact OWNER_EMAIL_ALLOWLIST on EVERY route (UI + API)
   ├─ Enforces strict CSP (no 'unsafe-inline'), CSRF headers, Origin/Sec-Fetch-Site checks
   └─ Attaches server-side ADMIN_API_TOKEN (Worker Secret) strictly server-to-server
   ▼
cms-licensing (existing isolated Worker + cms-licensing-db D1)
```

- **Zero secrets in browser:** No `ADMIN_API_TOKEN`, `LICENSE_SECRET_CURRENT`, or `IP_HASH_SALT` in HTML, JS, CSS, `localStorage`, `sessionStorage`, URLs, or build vars.
- **No blast radius on public verification:** `cms-licensing` and public `POST /api/v1/licenses/verify` / `/restore` remain completely unchanged; CLI `ADMIN_API_TOKEN` access continues working.
- **Fail-closed:** Missing/invalid Access config or upstream token returns `503`. Unauthenticated or unauthorized requests return `401`/`403` for both UI and API routes.
- **Zero public PWA exposure:** Never deploy or link this Worker from `cash-memo-studio` GitHub Pages or `cash-memo-studio-staging`.

## Features (Android Chrome Optimized)
- Owner session verification & Sign Out (`/cdn-cgi/access/logout`).
- License statistics (`Total Issued`, `Active`, `Revoked`, `Legacy Migrated`).
- Generate `CMSL-*` license form with explicit payment verification checkbox, optional owner-only legacy migration toggle, one-time display, and **Copy** buttons.
- Search by Buyer ID (`CMS-XXXXXX`), filter by status (`active` / `revoked`).
- License detail view with masked code, metadata, and audit history.
- Explicit confirmation modal + required audit reason for **Revoke**, **Rotate Recovery Code**, and **Migrate Buyer ID**.

## Required Prerequisites Before Deployment
1. **Enable Cloudflare Access (Zero Trust)** in Cloudflare Dashboard (free plan supports up to 50 users).
2. **Confirm exact owner email** for the Access allow policy and `OWNER_EMAIL_ALLOWLIST`.
3. **Create a Cloudflare Access Self-Hosted Application** protecting the dedicated admin hostname (e.g. `cms-licensing-admin.<subdomain>.workers.dev` or a custom domain zone).
4. Copy `wrangler.toml.example` → untracked `wrangler.toml` (ignored by `.gitignore`) and fill in:
   - `CF_ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`)
   - `CF_ACCESS_AUD` (Application Audience tag from Access app settings)
   - `OWNER_EMAIL_ALLOWLIST` (exact owner email, never `*`)
   - `LICENSING_API_URL` (`https://cms-licensing.zdbastawala.workers.dev`)
5. Provision secret: `wrangler secret put ADMIN_API_TOKEN` (same value as `cms-licensing`).
6. Deploy **only** after Access policy is live: `wrangler deploy`.

## Local Tests
```bash
node --test licensing-admin/test/*.test.mjs
```
