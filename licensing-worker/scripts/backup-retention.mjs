#!/usr/bin/env node
/**
 * Cash Memo Studio — Encrypted D1 Backup Retention Planner (Dry-Run Only)
 *
 * Implements the approved retention policy:
 * - Retain newest backup from each of the 4 most recent ISO weeks.
 * - Retain newest backup from each of the 12 most recent calendar months (YYYY-MM).
 * - Never selects plaintext `.sql` files or unrecognized filenames for deletion.
 */

import { parseBackupFilename } from './backup-crypto.mjs';

export function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function planRetention(filenames, { keepWeekly = 4, keepMonthly = 12, expectedDb = null } = {}) {
  const parsed = [];
  const ignored = [];

  for (const name of filenames || []) {
    const info = parseBackupFilename(name);
    if (!info) {
      ignored.push(String(name));
      continue;
    }
    if (expectedDb && info.dbName !== expectedDb) {
      ignored.push(String(name));
      continue;
    }
    parsed.push(info);
  }

  // Sort newest first
  parsed.sort((a, b) => b.timestampMs - a.timestampMs || b.filename.localeCompare(a.filename));

  const keepSet = new Set();
  const weeklyPicked = new Set();
  const monthlyPicked = new Set();

  for (const item of parsed) {
    const wk = isoWeekKey(item.date);
    if (weeklyPicked.size < keepWeekly && !weeklyPicked.has(wk)) {
      weeklyPicked.add(wk);
      keepSet.add(item.filename);
    }
    const mo = monthKey(item.date);
    if (monthlyPicked.size < keepMonthly && !monthlyPicked.has(mo)) {
      monthlyPicked.add(mo);
      keepSet.add(item.filename);
    }
  }

  const keep = parsed.filter(x => keepSet.has(x.filename)).map(x => x.filename);
  const expire = parsed.filter(x => !keepSet.has(x.filename)).map(x => x.filename);

  return { keep, expire, ignored, weeklyCount: weeklyPicked.size, monthlyCount: monthlyPicked.size };
}
