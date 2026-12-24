-- Cash Memo Studio — Phase 7A Secure Private Licensing Schema (Cloudflare D1 / SQLite)
-- Migration: 0001_init_licensing.sql
-- Stores ONLY one-way SHA-256 hashes of license codes and recovery codes (never plaintext).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,                         -- CSPRNG UUIDv4
  code_hash TEXT NOT NULL UNIQUE,              -- SHA-256 hex of normalized license code
  code_masked TEXT NOT NULL,                   -- Display-safe masked code (e.g. CMSL-****-9A2F)
  key_id TEXT NOT NULL,                        -- Signing key ID (supports secret rotation)
  buyer_id TEXT NOT NULL,                      -- Bound CMS-XXXXXX Buyer ID
  payment_ref TEXT NOT NULL UNIQUE,            -- Unique UPI UTR / payment reference
  payment_amount_inr INTEGER NOT NULL CHECK (payment_amount_inr > 0),
  payment_approved_by TEXT NOT NULL,           -- Admin actor identifier
  payment_approved_at TEXT NOT NULL,           -- ISO-8601 UTC timestamp
  customer_label TEXT NOT NULL DEFAULT '',     -- Optional non-sensitive support note/label
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  recovery_code_hash TEXT NOT NULL,            -- SHA-256 hex of single-use CSPRNG recovery code
  migration_count INTEGER NOT NULL DEFAULT 0 CHECK (migration_count >= 0),
  is_legacy_migration INTEGER NOT NULL DEFAULT 0 CHECK (is_legacy_migration IN (0, 1)),
  revoked_at TEXT,
  revoke_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Enforce at most ONE active license per Buyer ID at the database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_active_buyer
  ON licenses (buyer_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_licenses_status_created
  ON licenses (status, created_at DESC);

CREATE TABLE IF NOT EXISTS license_audit_log (
  id TEXT PRIMARY KEY,                         -- CSPRNG UUIDv4
  license_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'issued',
      'verified_ok',
      'verified_mismatch',
      'verified_revoked',
      'restored_migrated',
      'admin_migrated',
      'revoked',
      'legacy_imported'
    )
  ),
  actor TEXT NOT NULL,                         -- 'admin' or 'public'
  old_buyer_id TEXT,
  new_buyer_id TEXT,
  detail TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',            -- Salted SHA-256 hash of client IP (no raw IP)
  created_at TEXT NOT NULL,
  FOREIGN KEY (license_id) REFERENCES licenses (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_license_created
  ON license_audit_log (license_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,               -- Unix epoch seconds
  count INTEGER NOT NULL
);
