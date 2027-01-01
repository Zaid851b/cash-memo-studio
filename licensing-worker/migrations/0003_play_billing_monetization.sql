-- Cash Memo Studio — Phase 8 Google Play Billing & Monetization Schema
-- Migration: 0003_play_billing_monetization.sql
-- Preserves existing CMSL tables intact; adds Play Billing entitlements and audit log.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS play_entitlements (
  id TEXT PRIMARY KEY,
  purchase_token_hash TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  plan_type TEXT NOT NULL CHECK (plan_type IN ('monthly', 'yearly', 'lifetime')),
  purchase_type TEXT NOT NULL CHECK (purchase_type IN ('subscription', 'inapp')),
  package_name TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  order_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('active', 'grace', 'on_hold', 'cancelled', 'expired', 'revoked', 'pending')),
  acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged IN (0, 1)),
  auto_renewing INTEGER NOT NULL DEFAULT 0 CHECK (auto_renewing IN (0, 1)),
  expiry_time_ms INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_play_entitlements_buyer_status
  ON play_entitlements (buyer_id, status, expiry_time_ms DESC);

CREATE TABLE IF NOT EXISTS play_audit_log (
  id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'verified_active',
      'acknowledged',
      'renewed',
      'grace_period',
      'on_hold',
      'cancelled',
      'expired',
      'revoked',
      'pending',
      'restored',
      'duplicate_rejected',
      'invalid_token'
    )
  ),
  buyer_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (entitlement_id) REFERENCES play_entitlements (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_play_audit_entitlement_created
  ON play_audit_log (entitlement_id, created_at DESC);
