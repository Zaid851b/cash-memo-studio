-- Cash Memo Studio — Revoke all Lifetime & CMSL grandfathered entitlements
-- Migration: 0005_revoke_lifetime_and_cmsl.sql

PRAGMA foreign_keys = ON;

UPDATE play_entitlements
SET status = 'revoked', auto_renewing = 0, updated_at = datetime('now')
WHERE plan_type = 'lifetime' AND status != 'revoked';

UPDATE licenses
SET status = 'revoked', revoke_reason = 'lifetime_cmsl_retired', updated_at = datetime('now')
WHERE status != 'revoked';
