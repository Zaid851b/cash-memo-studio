-- Cash Memo Studio — Phase 7A-2 Hardening Migration (Cloudflare D1 / SQLite)
-- Migration: 0002_hardening.sql
-- Applies on top of 0001_init_licensing.sql (do NOT rewrite 0001 after deployment).

-- Immutable Buyer ID recorded at initial issuance so HMAC verification continues
-- to prove server-secret authenticity even after legitimate device migrations.
ALTER TABLE licenses ADD COLUMN issued_buyer_id TEXT;

UPDATE licenses
SET issued_buyer_id = buyer_id
WHERE issued_buyer_id IS NULL;

-- Supporting indexes for audit queries and expired rate-limit pruning.
CREATE INDEX IF NOT EXISTS idx_audit_event_created
  ON license_audit_log (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window_start
  ON rate_limits (window_start);
