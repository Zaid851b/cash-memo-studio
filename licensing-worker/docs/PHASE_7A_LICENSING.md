# Phase 7A-2 — Secure Private Seller Licensing System

## 1. Architecture & Threat Model

The existing Cash Memo Studio PWA validates `PRO-XXXX-XXXX` codes strictly on the client (`js/core/license.js`) using an embedded pepper (`_SEC_PEP`), 4 hardcoded `_MASTER_DIGESTS`, and an exported `CMS.license.expectedBuyerCode()`. The existing `cms-pin-lock.zdbastawala.workers.dev` Worker handles only App PIN Lock and its source is maintained separately (`README.md:39`).

`licensing-worker/` implements a **separate, isolated Cloudflare Worker + D1 backend** (`cms-licensing`) on local branch `phase-7a-licensing-backend`. It leaves `main`, `ai-development`, `cms-pin-lock`, `js/core/license.js`, `js/core/store.js`, `js/core/drive-sync.js`, `js/billing/editor.js` (customer invoice `upi://pay` QR), and the Android direct APK workflow completely untouched.

### Threats Mitigated
- **Public keygen / client-side secret extraction:** Generation secrets stay strictly in Worker Secrets; no generation endpoint exists publicly.
- **Database compromise / forged rows:** `code_hash` & `recovery_code_hash` store SHA-256 only, and `/verify` + `/restore` re-verify the `HMAC-SHA256` signature against immutable `issued_buyer_id` using `LICENSE_SECRET_CURRENT` / `LICENSE_SECRET_PREVIOUS`. Even write access to D1 alone cannot forge a valid `CMSL-*` license.
- **Concurrent race conditions:** Atomic `env.DB.batch()` transactions with `WHERE ...` CAS predicates and `WHERE changes() = 1` conditional audit inserts prevent duplicate issuance, double revocation, and concurrent recovery-code replay.
- **Brute force & replay:** Atomic SQLite `UPSERT ... RETURNING` sliding-window rate limits per IP hash (plus per-license rate limit on `/restore`), single-use rotated recovery codes, and `MAX_SELF_SERVICE_MIGRATIONS`.
- **XSS / CSRF / Origin abuse:** DOM-API-only rendering in `admin/index.html` (zero `innerHTML`), strict CSP (`base-uri 'none'; form-action 'none'`), `Content-Type: application/json` enforcement (`415`), allowlist-only CORS (wildcards explicitly ignored), `Cache-Control: no-store`.

### Known Trade-offs / Limitations
- **Token auth in Admin Panel:** `ADMIN_API_TOKEN` is a strong bearer secret held only in page memory (never saved to `localStorage`/`sessionStorage`). For production hardening, placing the admin panel behind **Cloudflare Access (Zero Trust)** is strongly recommended.
- **`/verify` response codes:** Distinguishes `not_found` (`404`), `buyer_mismatch` (`403`), and `revoked` (`403`) for legitimate support UX, mitigated by IP rate limiting (`20/60s`).
- **Simulated vs. Live D1:** Automated tests run against Node.js `node:sqlite` executing the real `0001` + `0002` SQL migrations. Live Cloudflare D1 `batch()` / `RETURNING` behavior must be smoke-tested after deployment before frontend cutover.
- **Rate-limit table growth:** Prune expired entries periodically (`DELETE FROM rate_limits WHERE window_start < unixepoch() - 3600`).

---

## 2. Database Schema & Migrations

Apply sequentially (never rewrite an already-applied migration):
1. `migrations/0001_init_licensing.sql` — creates `licenses`, partial unique index `idx_licenses_active_buyer`, `license_audit_log`, and `rate_limits`.
2. `migrations/0002_hardening.sql` — adds immutable `issued_buyer_id` (backfilled from `buyer_id`) for HMAC verification across migrations, plus `idx_audit_event_created` and `idx_rate_limits_window_start`.

---

## 3. Lifecycle & Endpoints

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/api/v1/health` | `GET` | Public | Health check (`{ ok, service, version }`). |
| `/api/v1/admin/licenses` | `POST` | Bearer Admin | Manual payment approval & issuance (returns `licenseCode` + `recoveryCode` **once**). |
| `/api/v1/admin/licenses` | `GET` | Bearer Admin | List/filter (`status`, `buyerId`, `limit` `1–200`, `offset`). Masked codes only. |
| `/api/v1/admin/licenses/:id` | `GET` | Bearer Admin | Single license metadata + latest 100 audit rows. |
| `/api/v1/admin/licenses/:id/revoke` | `POST` | Bearer Admin | Atomic CAS revocation + audit row. |
| `/api/v1/admin/licenses/:id/migrate` | `POST` | Bearer Admin | Owner-assisted Buyer ID migration + recovery code rotation. |
| `/api/v1/licenses/verify` | `POST` | Public (`20/60s` IP) | Verify code hash, trusted `key_id`, HMAC tag vs `issued_buyer_id`, active status, and `buyerId`. |
| `/api/v1/licenses/restore` | `POST` | Public (`10/300s` IP + `5/600s` license) | Atomic CAS self-service migration with single-use `recoveryCode` rotation (capped by `MAX_SELF_SERVICE_MIGRATIONS`). |

### Manual Payment Approval Workflow
1. Customer pays ₹500 via existing UPI QR and sends `CMS-XXXXXX` Buyer ID + UTR screenshot on WhatsApp.
2. Owner independently confirms payment receipt in bank/UPI app (no automated/fake verification).
3. Owner opens private `admin/index.html`, enters `ADMIN_API_TOKEN`, submits Buyer ID + UTR + amount.
4. Worker atomically issues `CMSL-*` + single-use `REC-*` and records `issued` in `license_audit_log`.
5. Owner delivers both codes to the customer privately and clears the token/output from the panel.

---

## 4. Legacy `PRO-XXXX-XXXX` Compatibility & Safe Migration Plan

1. **Zero disruption now:** `js/core/license.js`, `js/core/store.js`, and `js/core/drive-sync.js` remain untouched until backend deployment & smoke tests pass.
2. **Existing active customers:** Continue working seamlessly via legacy validation during the transition window.
3. **Reinstall / Buyer ID change / Drive restore (Phase 7B):**
   - Fix `drive-sync.js` to preserve `buyerDeviceId` atomically alongside `licenseActivated` and `activatedCode` so customers restoring on a new device aren't locked out.
   - Add dual-mode verification to `license.js`: `CMSL-*` calls `/api/v1/licenses/verify`; legacy `PRO-*` continues verifying locally until retired.
4. **Customers without original payment reference:** Owner verifies prior WhatsApp chat / purchase record manually and issues a replacement `CMSL-*` license flagged `is_legacy_migration = 1` with a recorded internal ref (e.g., `LEGACY-2026-0001`).
5. **Master codes & git history exposure:** `Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html` existed briefly in git history (`3c121e0ee` → deleted in `4c53fd3be`). Once buyers migrate to `CMSL-*` (and owner activates an owner `CMSL-*` license), remove `_SEC_PEP`, `_MASTER_DIGESTS`, and `CMS.license.expectedBuyerCode` from `license.js`.

---

## 5. Admin Panel Hosting Restrictions
- **NEVER** deploy `licensing-worker/admin/index.html` to GitHub Pages, `sw.js`, Cloudflare Pages public site, or any public repository preview.
- Run it strictly from a local file on the owner's device **or** behind **Cloudflare Access (Zero Trust)** with `ADMIN_ALLOWED_ORIGINS` set to that exact origin.

---

## 6. Deployment Prerequisites, Key Rotation, Backup & Rollback

### Prerequisites (No Live Actions Performed Yet)
1. Owner approves committing `licensing-worker/` on `phase-7a-licensing-backend`.
2. Re-authenticate Wrangler in Debian `proot-distro` (`wrangler login` token expired `2026-12-24T14:00:23Z`).
3. Create isolated D1 database `cms-licensing-db` (`wrangler d1 create cms-licensing-db`).
4. Copy `wrangler.toml.example` → untracked `wrangler.toml`, set real `database_id` and exact `ADMIN_ALLOWED_ORIGINS`.
5. Apply migrations in order: `0001_init_licensing.sql`, then `0002_hardening.sql`.
6. Provision Worker Secrets via `wrangler secret put` (all required, fail-closed `503` if missing):
   - `ADMIN_API_TOKEN` (≥32 random bytes)
   - `LICENSE_SECRET_CURRENT` (≥32 random bytes)
   - `IP_HASH_SALT` (≥16 random bytes)
7. Deploy `cms-licensing` and run live smoke tests (health, `401` admin rejection, test-only issue/verify/revoke on a non-customer ID — clean up afterwards).

### Key Rotation
1. Set `LICENSE_SECRET_PREVIOUS` = old `LICENSE_SECRET_CURRENT`, `LICENSE_PREV_KEY_ID` = old `LICENSE_KEY_ID`.
2. Set new `LICENSE_SECRET_CURRENT` and increment `LICENSE_KEY_ID` (e.g., `k2`).
3. Redeploy: `k1` licenses continue verifying while new ones issue under `k2`.
4. Only retire `k1` after all `k1` customers have been migrated/re-issued.

### Backup & Rollback
- **D1 backup:** Export encrypted D1 snapshots regularly (`wrangler d1 export cms-licensing-db --remote --output=backup.sql`) stored offline.
- **Rollback:** `wrangler rollback` reverts Worker code immediately; because `license.js` stays legacy-compatible during Phase 7B transition, no active customers lose access.

---

## 7. Phase 7B Implementation Plan
1. Deploy & smoke-test `cms-licensing` Worker + D1 in Cloudflare.
2. Add dual-mode `CMSL-*` + legacy `PRO-*` verification in `js/core/license.js` and fix `buyerDeviceId` merge preservation in `js/core/drive-sync.js`.
3. Test on `cash-memo-studio-staging` first; verify existing customer invoice QR, offline fallback, trial, and restore flows.
4. Migrate active legacy buyers & owner license to `CMSL-*`.
5. Retire `_SEC_PEP`, `_MASTER_DIGESTS`, and `CMS.license.expectedBuyerCode` (separate approval).
