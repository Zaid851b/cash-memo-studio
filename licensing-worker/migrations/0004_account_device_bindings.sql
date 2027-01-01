-- Cash Memo Studio — 1-Gmail = 1-Locked Account Device ID
-- Migration: 0004_account_device_bindings.sql
-- Binds each normalized lowercase Google email to one immutable CMS-XXXXXX device_id.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS account_device_bindings (
  email TEXT PRIMARY KEY,
  device_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_device_bindings_device_id
  ON account_device_bindings (device_id);
