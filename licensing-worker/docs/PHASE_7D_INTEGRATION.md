# Phase 7D — CMSL Customer PWA Integration & Security Hardening

## Audit Findings Fixed in `v38.2.19`
1. **Background reverification wired (`js/core/license.js`):** `reverifyActiveServerLicense()` now runs automatically 1.5s after app init and on `online` events (with a 60s client cooldown to protect rate limits). Revocation, `buyer_mismatch`, `invalid_signature`, `key_retired`, and `not_found` clear activation safely; temporary offline/5xx/429 outages preserve already-verified licenses.
2. **Strict server response validation (`js/core/license.js`):** `verifyServerCode()` now requires `data.valid === true`, `data.status === 'active'`, UUID `data.licenseId`, exact matching `data.buyerId`, and `CMSL-` `data.codeMasked` — rejecting partial/spoofed `200` responses with `invalid_response`.
3. **Fail-closed `unverified` state (`js/core/license.js`):** Unverified `server` records (missing or invalid `licenseVerifiedAt`, or `licenseStatus !== 'active'`) can no longer grant `daysLeft: 9999` / `expired: false`; they fall through to normal trial/expired lock evaluation.
4. **Clean legacy fallback metadata (`js/core/license.js`):** Activating a legacy `PRO-*` code now clears stale `licenseId`, `licenseCodeMasked`, and `licenseVerifiedAt` fields.
5. **UX clarity (`index.html`):** Updated `#wizAccessCode` and `#licenseCodeInput` placeholders to `CMSL-XXXX-XXXX-XXXX-XXXX or PRO-XXXX-XXXX` with `autocapitalize="characters"` and `spellcheck="false"`.
6. **Cache parity (`index.html`, `sw.js`):** Bumped `CACHE_NAME` to `cms-studio-v38.2.19` and `license.js?v=38.2.19`.

## Production Safety & Configuration
- Repository [config.js](../../js/core/config.js) keeps `LICENSE_BACKEND_URL: ''` (fail-closed until a separately approved production cutover).
- Staging Pages overlay (`cash-memo-studio-staging`) sets `LICENSE_BACKEND_URL: "https://cms-licensing.zdbastawala.workers.dev"`, `PIN_BACKEND_URL: ""`, staging Google OAuth ID, and excludes `licensing-worker/`.
- Legacy `PRO-XXXX-XXXX`, Master Codes, customer invoice `upi://pay?` QR, ₹500 UPI / WhatsApp support UI, `cms-pin-lock`, Android repo, and `main` remain untouched.

## Rollback Procedure
- **Staging:** Redeploy the previous Cloudflare Pages staging deployment (`c2dab3fd` or `05955277`) from Cloudflare Dashboard → Pages → `cash-memo-studio-staging` → Deployments → Rollback.
- **Code:** Revert the Phase 7D commit on `phase-7d-customer-pwa-integration` (or simply do not merge into `ai-development` / `main`).
- **Backend:** Set `LICENSE_BACKEND_URL: ''` to fail `CMSL-*` closed while keeping legacy `PRO-*` unaffected.
