# Cash Memo Studio — Encrypted D1 Backup & Recovery Operations Guide

This guide covers encrypted backups for the isolated Cloudflare D1 licensing database (`cms-licensing-db`). Backups use zero-dependency **AES-256-GCM + scrypt (`N=32768, r=8, p=1`)** authenticated encryption implemented in [backup-crypto.mjs](../licensing-worker/scripts/backup-crypto.mjs).

> **Important:** In Phase 7H, the scheduled cron trigger is **DISABLED** (`workflow_dispatch` manual trigger only) and **no GitHub secrets, R2 buckets, or production exports have been created**. Separate owner approval is required before enabling scheduled backups or exporting real customer data.

---

## 1. Required GitHub Actions Secrets (Names Only — Never Commit Values)

Configure these under **Repository Settings → Secrets and variables → Actions** before triggering `.github/workflows/d1-encrypted-backup.yml`:

| Secret Name | Least-Privilege Scope / Requirement |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Dedicated Cloudflare API token with **D1: Read** (export only) scoped to the single account — never Global API Key. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID containing `cms-licensing-db`. |
| `D1_DATABASE_NAME` | Exact database name (`cms-licensing-db`). |
| `D1_BACKUP_PASSPHRASE` | CSPRNG passphrase, **minimum 24 characters** (recommended 32+ random bytes base64/hex). Store an offline recovery copy in the owner's password manager. |

If any secret is missing, the workflow **fails closed** before running `wrangler`.

---

## 2. Backup Envelope Format & Integrity

Filename convention (enforced by `buildBackupFilename` / `parseBackupFilename`):
```
<database-name>_YYYYMMDDTHHMMSSZ.sql.cmsbak
<database-name>_YYYYMMDDTHHMMSSZ.sql.cmsbak.sha256
```

Binary envelope (`CMSBAK01`):
- Bytes `0..7`: magic/version (`CMSBAK01`)
- Bytes `8..39`: 32-byte random scrypt salt (authenticated via AAD)
- Bytes `40..51`: 12-byte random AES-256-GCM IV/nonce (authenticated via AAD)
- Bytes `52..67`: 16-byte GCM auth tag
- Bytes `68..`: ciphertext

Any 1-bit change in magic, salt, IV, tag, or ciphertext causes decryption to fail immediately.

---

## 3. Manual Backup Procedure (After Secrets Are Approved & Configured)

1. Open **GitHub → Actions → Encrypted D1 Licensing Backup → Run workflow**.
2. Workflow executes separated steps:
   1. Validate required secrets (names only).
   2. Export remote D1 SQL to `$RUNNER_TEMP` (`chmod 700`).
   3. Encrypt to `<db>_<UTC>.sql.cmsbak` + `.sha256`.
   4. Verify SHA-256 checksum and decrypt strictly **in memory** (SQL syntax check; plaintext never written).
   5. Best-effort overwrite + unlink plaintext `export.sql` (`if: always()` — runs on success AND failure).
      - *Important caveat:* Single-pass zero-overwrite + `fsync` + `unlink` cannot guarantee forensic erasure on SSDs, NVMe, wear-leveling flash, or copy-on-write filesystems. On GitHub Actions, ephemeral runner VM teardown provides post-job isolation; for local restores, use encrypted disk storage or a RAM-backed filesystem (e.g., `tmpfs`).
   6. Upload **only** `.sql.cmsbak` and `.sql.cmsbak.sha256` (30-day GitHub Actions artifact retention).
      - *Storage note:* GitHub Actions artifacts are accessible to collaborators with repository Read access (encrypted with `D1_BACKUP_PASSPHRASE`). For isolated long-term storage, approve and configure a private encrypted destination (such as a dedicated Cloudflare R2 bucket or offline owner storage).
      - *Token scope note:* Cloudflare API tokens currently scope `D1: Read` at the **account** level rather than per individual database name. Use a dedicated account-scoped `D1: Read` token solely for backup exports.
3. Download the encrypted artifact to offline owner storage if long-term retention is desired.

---

## 4. Restore & Recovery Verification Procedure

> **Always test restores on an isolated temporary SQLite database first — never directly onto production D1.**

```bash
# 1. Verify integrity without writing plaintext
D1_BACKUP_PASSPHRASE='...' node licensing-worker/scripts/backup-crypto.mjs verify backup.sql.cmsbak

# 2. Decrypt to a restricted temp file
umask 077
D1_BACKUP_PASSPHRASE='...' node licensing-worker/scripts/backup-crypto.mjs decrypt backup.sql.cmsbak /tmp/restore.sql

# 3. Restore into isolated local SQLite & verify integrity_check
node -e '
const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(":memory:");
db.exec(fs.readFileSync("/tmp/restore.sql", "utf8"));
console.log(db.prepare("PRAGMA integrity_check").get());
console.log("licenses:", db.prepare("SELECT COUNT(*) AS n FROM licenses").get().n);
console.log("audit:", db.prepare("SELECT COUNT(*) AS n FROM license_audit_log").get().n);
'

# 4. Shred decrypted plaintext immediately
node licensing-worker/scripts/backup-crypto.mjs shred /tmp/restore.sql
```

For fast accidental-delete or bad-migration rollback on Cloudflare D1 itself, prefer **D1 Time Travel**:
```bash
wrangler d1 time-travel info cms-licensing-db
# Only after explicit approval:
# wrangler d1 time-travel restore cms-licensing-db --timestamp=<ISO-8601-UTC>
```

---

## 5. Retention Policy (4 Weekly + 12 Monthly)

Implemented in dry-run mode in [backup-retention.mjs](../licensing-worker/scripts/backup-retention.mjs):
- Keeps the newest encrypted backup from each of the **4 most recent ISO weeks**.
- Keeps the newest encrypted backup from each of the **12 most recent calendar months (`YYYY-MM`)**.
- Strictly ignores plaintext `.sql` files and backups belonging to other database names.
- Never auto-deletes in Phase 7H; future R2/external storage pruning requires explicit approval and must log dry-run output before deletion.

---

## 6. Key Custody, Rotation & Failure Recovery

- **Key custody:** Losing `D1_BACKUP_PASSPHRASE` makes encrypted backups **permanently unrecoverable**. Keep two independent offline copies (password manager + secure offline copy). Never store the passphrase in Git, Cloudflare D1, or chat logs.
- **Key rotation:** Generate a new CSPRNG passphrase, update `D1_BACKUP_PASSPHRASE` in GitHub Secrets, keep the **previous** passphrase archived offline labeled with its effective date range so older monthly backups remain decryptable until they age out.
- **Failure recovery:**
  - Missing secret (`::error::Missing required backup secret(s)`): add the named secret in GitHub Settings.
  - Export failure: check scoped Cloudflare API token validity (`D1: Read`).
  - Verify failure (`checksum mismatch` / `authentication failed`): treat artifact as corrupted, do not trust it, investigate storage integrity, and re-run backup.
  - Plaintext cleanup always runs via `if: always()`.
