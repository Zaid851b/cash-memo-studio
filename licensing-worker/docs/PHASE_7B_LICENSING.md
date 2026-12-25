# Phase 7B — Secure Licensing Backend Deployment, App Integration & Operations

## 1. Architecture Summary

Phase 7B connects the Cash Memo Studio web application (`js/core/config.js`, `js/core/store.js`, `js/core/license.js`, `js/core/drive-sync.js`) to the isolated Cloudflare Worker + D1 licensing backend (`licensing-worker/`, Worker name `cms-licensing`, D1 database `cms-licensing-db`), while keeping:
- **Zero disruption to existing legacy `PRO-XXXX-XXXX` licenses** during transition.
- **Complete isolation from `cms-pin-lock`** (separate Worker, separate D1 database, separate secrets).
- **Customer invoice `upi://pay?` QR and ₹500 UPI / WhatsApp support UI untouched.**
- **Android repository and direct APK signing untouched.**

### Dual-Mode Licensing Flow
- **`PRO-XXXX-XXXX` / Master Codes (legacy):** Validated client-side during the migration transition window.
- **`CMSL-XXXX-XXXX-XXXX-XXXX` (server-verified):**
  - Never validated locally (`CMS.license.isValidCode()` explicitly returns `false`).
  - Verified online via `POST <LICENSE_BACKEND_URL>/api/v1/licenses/verify`.
  - Fails closed when `LICENSE_BACKEND_URL` is blank, invalid, unreachable, or returns non-200.
  - Distinct states in `CMS.license.evaluate()`: `activated` (`licenseType: 'legacy'` or `'server'`), `unverified`, `revoked`, `trial`, `expired`.
  - Client UI displays `licenseCodeMasked` (`CMSL-****-XXXX`). The normalized `CMSL-*` code is stored in profile/global license solely to support `reverifyActiveServerLicense()` until a dedicated read-only verification token is introduced in a future phase; it is never logged to the console.
  - Setup Wizard directs buyers with `CMSL-*` codes to finish setup and activate in Settings (online verification).

### Buyer ID Restore Fix (`js/core/drive-sync.js`)
- `buyerDeviceId`, `licenseType`, `licenseStatus`, `licenseVerifiedAt`, `licenseId`, and `licenseCodeMasked` are excluded from generic field merging (`licSkip`) and restored atomically after validating `buyerDeviceId` against `/^CMS-[A-Z0-9]{6}$/`.
- Reinstall / fresh device (`!lp.licenseActivated`): adopts remote `buyerDeviceId` + license fields atomically so buyer-bound codes keep working.
- Active local license (`lp.licenseActivated`): preserved even when restoring an older backup lacking `buyerDeviceId`, and not overwritten by an older cloud backup even before onboarding finishes.
- Unrelated firm backups (`safeRemoteProfile.firmId !== activeFid`): ignored completely.
- Revocation: propagates when `licenseStatus === 'revoked'` for the same `licenseId` or an unactivated peer device, without clobbering a newly issued replacement license.

---

## 2. Cloudflare Resources & Required Secrets (Names Only)

| Resource | Name | Notes |
|---|---|---|
| Worker | `cms-licensing` | Isolated from `cms-pin-lock` |
| D1 Database | `cms-licensing-db` | ID stored only in untracked `licensing-worker/wrangler.toml` |
| Pages Staging | `cash-memo-studio-staging` | Direct Upload, `production_branch: "staging"` |
| Production PWA | `zaid851b.github.io/cash-memo-studio/` | Untouched in Phase 7B |

### Required Worker Secrets (Provisioned via `wrangler secret put` — Never Committed or Printed)
- `ADMIN_API_TOKEN` (CSPRNG ≥32 bytes; required for all `/api/v1/admin/*` endpoints)
- `LICENSE_SECRET_CURRENT` (CSPRNG ≥32 bytes; HMAC-SHA256 signing & verification key)
- `IP_HASH_SALT` (CSPRNG ≥16 bytes; salted SHA-256 IP rate-limit bucket hashing)
- Optional during rotation only: `LICENSE_SECRET_PREVIOUS`, `LICENSE_PREV_KEY_ID`

---

## 3. Database Migrations

Apply sequentially to `cms-licensing-db` (never rewrite applied migrations):
1. `licensing-worker/migrations/0001_init_licensing.sql`
2. `licensing-worker/migrations/0002_hardening.sql`

```bash
wrangler d1 migrations list cms-licensing-db --remote
wrangler d1 execute cms-licensing-db --remote --file=licensing-worker/migrations/0001_init_licensing.sql
wrangler d1 execute cms-licensing-db --remote --file=licensing-worker/migrations/0002_hardening.sql
```

---

## 4. Owner Admin Workflow (Private Local UI Only)

**NEVER deploy `licensing-worker/admin/index.html` to GitHub Pages, `sw.js`, or public Cloudflare Pages.** Open it locally on the owner's device (or behind Cloudflare Access Zero Trust with exact `ADMIN_ALLOWED_ORIGINS`).

1. **Authenticate:** Enter `ADMIN_API_TOKEN` (held only in memory; cleared via Clear Token).
2. **Search Buyer ID:** Filter issued licenses by `CMS-XXXXXX`.
3. **Manual Payment Approval & Issuance:** Confirm ₹500 payment in UPI/bank app → enter Buyer ID + unique UTR + amount (+ optional label) → click **Issue License**. No automated/fake payment approval exists.
4. **Deliver Credentials:** Copy one-time `CMSL-*` license code and single-use `REC-*` recovery code to the customer privately; clear output box.
5. **Legacy Migration:** Check **Legacy PRO-* migration** (`isLegacyMigration: true`) and enter an explicit unique internal reference (e.g., `LEGACY-2026-0001`). Never invent fake UTRs. Sets `is_legacy_migration = 1` and logs `legacy_imported`. Never auto-revokes legacy `PRO-*` licenses.
6. **Recovery & Device Migration:**
   - Customer self-service via `POST /api/v1/licenses/restore` (single-use `REC-*` rotated atomically, capped by `MAX_SELF_SERVICE_MIGRATIONS`).
   - Owner-assisted via **Migrate** (`POST /api/v1/admin/licenses/:id/migrate`).
   - Lost recovery code via **Rotate Rec** (`POST /api/v1/admin/licenses/:id/rotate-recovery`).
7. **Revocation:** Click **Revoke** with reason (`POST /api/v1/admin/licenses/:id/revoke`). Atomic CAS prevents double revocation and writes audit log.
8. **Audit:** Click **Audit** to inspect masked code metadata + latest 100 audit events.

---

## 5. Key Rotation, Backup, Rollback & Incident Response

### Secret Rotation (`k1` → `k2`)
1. Save existing `LICENSE_SECRET_CURRENT` as `LICENSE_SECRET_PREVIOUS` and `LICENSE_KEY_ID` (`k1`) as `LICENSE_PREV_KEY_ID`.
2. Provision new CSPRNG `LICENSE_SECRET_CURRENT` and set `LICENSE_KEY_ID = "k2"` in `wrangler.toml`.
3. Redeploy `cms-licensing`: existing `k1` licenses continue verifying; new licenses issue under `k2`.
4. Retire `k1` only after all active `k1` licenses are reissued under `k2`.

### Backup & Rollback
- Export D1 snapshots regularly: `wrangler d1 export cms-licensing-db --remote --output=backup.sql` (store encrypted offline, outside Git).
- Worker rollback: `wrangler rollback` reverts Worker deployment immediately.
- Frontend rollback: `LICENSE_BACKEND_URL: ''` keeps legacy `PRO-*` unaffected and fails `CMSL-*` closed safely.

### Incident Response
- **Suspected `ADMIN_API_TOKEN` leak:** Immediately rotate `ADMIN_API_TOKEN` via `wrangler secret put ADMIN_API_TOKEN`, review `license_audit_log` for unauthorized `issued` / `revoked` / `admin_migrated` events, and revoke any fraudulent licenses.
- **Suspected `LICENSE_SECRET_CURRENT` leak:** Immediately rotate (`k1` → `k2`), audit recent rows, reissue legitimate affected buyers, then remove `LICENSE_SECRET_PREVIOUS`.
- **Rate-limit cleanup:** Periodically run `DELETE FROM rate_limits WHERE window_start < unixepoch() - 3600;`.

---

## 6. Known Operational Limitations
- Browser stores normalized `CMSL-*` code locally for periodic `reverifyActiveServerLicense()`; a future phase may replace this with a short-lived signed verification token.
- `admin/index.html` relies on `ADMIN_API_TOKEN` bearer auth in memory; placing it behind Cloudflare Access is recommended for stronger defense-in-depth.
- Production `js/core/config.js` keeps `LICENSE_BACKEND_URL: ''` until `cms-licensing` live D1 verification completes and production cutover is approved.
- Legacy `_SEC_PEP`, `_MASTER_DIGESTS`, and `CMS.license.expectedBuyerCode` remain temporarily for active `PRO-*` buyers and must be retired only in a later phase after migration completes.
