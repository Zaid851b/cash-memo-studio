import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  buildBackupFilename,
  parseBackupFilename,
  encryptBuffer,
  decryptBuffer,
  encryptFile,
  verifyEncryptedFile,
  decryptFile,
  secureRemove,
  HEADER_LEN,
  TAG_LEN
} from '../scripts/backup-crypto.mjs';
import { planRetention } from '../scripts/backup-retention.mjs';

const MIGRATION_001 = fs.readFileSync(new URL('../migrations/0001_init_licensing.sql', import.meta.url), 'utf8');
const MIGRATION_002 = fs.readFileSync(new URL('../migrations/0002_hardening.sql', import.meta.url), 'utf8');
const WORKFLOW_YML = fs.readFileSync(new URL('../../.github/workflows/d1-encrypted-backup.yml', import.meta.url), 'utf8');
const TEST_PASS = 'synthetic-backup-passphrase-0123456789-strong';

function sqlLit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

function exportSyntheticSqliteToSql(db) {
  const lines = ['PRAGMA foreign_keys = OFF;', MIGRATION_001, MIGRATION_002];
  for (const tbl of ['licenses', 'license_audit_log', 'rate_limits']) {
    const rows = db.prepare(`SELECT * FROM ${tbl}`).all();
    for (const row of rows) {
      const cols = Object.keys(row);
      const vals = cols.map(c => sqlLit(row[c]));
      lines.push(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${vals.join(', ')});`);
    }
  }
  lines.push('PRAGMA foreign_keys = ON;');
  return lines.join('\n') + '\n';
}

test('BAK-1. synthetic D1 SQLite export -> encrypt -> verify -> decrypt -> restore -> integrity_check -> exact compare', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-bak-drill-'));
  const plainSqlPath = path.join(tmp, 'export.sql');
  const encName = buildBackupFilename('cms-licensing-db', new Date('2026-12-25T02:00:00Z'));
  const encPath = path.join(tmp, encName);
  const restoredSqlPath = path.join(tmp, 'restored.sql');

  try {
    // 1. Seed isolated synthetic SQLite DB with real 0001 + 0002 migrations
    const src = new DatabaseSync(':memory:');
    src.exec(MIGRATION_001);
    src.exec(MIGRATION_002);
    src.prepare(
      'INSERT INTO licenses (id, code_hash, code_masked, key_id, buyer_id, issued_buyer_id, payment_ref, payment_amount_inr, payment_approved_by, payment_approved_at, customer_label, status, recovery_code_hash, migration_count, is_legacy_migration, created_at, updated_at) ' +
      "VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'hash1', 'CMSL-****-1111', 'k1', 'CMS-SYN001', 'CMS-SYN001', 'SYNTH-BAK-001', 500, 'synthetic', '2026-12-25T01:00:00Z', 'Synthetic Shop', 'active', 'rhash1', 0, 0, '2026-12-25T01:00:00Z', '2026-12-25T01:00:00Z')"
    ).run();
    src.prepare(
      'INSERT INTO license_audit_log (id, license_id, event_type, actor, new_buyer_id, detail, ip_hash, created_at) ' +
      "VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'issued', 'synthetic', 'CMS-SYN001', 'ref=SYNTH-BAK-001', 'iphash1', '2026-12-25T01:00:00Z')"
    ).run();
    const expectedLicenses = src.prepare('SELECT * FROM licenses ORDER BY id').all();
    const expectedAudit = src.prepare('SELECT * FROM license_audit_log ORDER BY id').all();

    // 2. Export & encrypt
    const sqlDump = exportSyntheticSqliteToSql(src);
    fs.writeFileSync(plainSqlPath, sqlDump, { mode: 0o600 });
    const encRes = encryptFile(plainSqlPath, encPath, TEST_PASS);
    assert.ok(encRes.bytes > sqlDump.length);
    assert.ok(fs.existsSync(`${encPath}.sha256`));

    // Encrypted bytes must NOT contain plaintext SQL or buyer ID
    const encRaw = fs.readFileSync(encPath);
    assert.ok(!encRaw.includes(Buffer.from('CMS-SYN001')));
    assert.ok(!encRaw.includes(Buffer.from('SYNTH-BAK-001')));

    // 3. Shred plaintext SQL & verify in-memory
    assert.equal(secureRemove(plainSqlPath), true);
    assert.equal(fs.existsSync(plainSqlPath), false);
    const ver = verifyEncryptedFile(encPath, TEST_PASS);
    assert.equal(ver.ok, true);

    // 4. Decrypt & restore into fresh isolated SQLite DB
    decryptFile(encPath, restoredSqlPath, TEST_PASS);
    const dst = new DatabaseSync(':memory:');
    dst.exec(fs.readFileSync(restoredSqlPath, 'utf8'));
    const integrity = dst.prepare('PRAGMA integrity_check').get();
    assert.equal(integrity.integrity_check, 'ok');

    // 5. Exact row-by-row comparison
    const gotLicenses = dst.prepare('SELECT * FROM licenses ORDER BY id').all();
    const gotAudit = dst.prepare('SELECT * FROM license_audit_log ORDER BY id').all();
    assert.deepEqual(gotLicenses, expectedLicenses);
    assert.deepEqual(gotAudit, expectedAudit);

    // 6. Shred restored SQL
    assert.equal(secureRemove(restoredSqlPath), true);
    assert.equal(fs.existsSync(restoredSqlPath), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BAK-2. wrong passphrase, missing/short passphrase, and every tamper location rejected', () => {
  const sample = 'CREATE TABLE t (id TEXT PRIMARY KEY); INSERT INTO t VALUES (\'x\');\n';
  const enc = encryptBuffer(sample, TEST_PASS);
  assert.equal(decryptBuffer(enc, TEST_PASS).toString('utf8'), sample);

  // Wrong passphrase
  assert.throws(() => decryptBuffer(enc, 'different-passphrase-0123456789-wrong'), /authentication failed/);
  // Missing / short passphrase fail-closed
  assert.throws(() => encryptBuffer(sample, ''), /too short/);
  assert.throws(() => encryptBuffer(sample, 'short-key'), /too short/);
  assert.throws(() => decryptBuffer(enc, 'short-key'), /too short/);

  // Tamper magic, salt, IV, auth tag, and ciphertext
  for (const idx of [0, 10, 45, HEADER_LEN + 2, enc.length - 1]) {
    const mutated = Buffer.from(enc);
    mutated[idx] ^= 0xff;
    assert.throws(() => decryptBuffer(mutated, TEST_PASS), `mutation at byte ${idx} must fail`);
  }
  // Truncated envelope
  assert.throws(() => decryptBuffer(enc.subarray(0, HEADER_LEN + TAG_LEN - 1), TEST_PASS), /truncated/);
});

test('BAK-3. checksum mismatch fails verifyEncryptedFile', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-bak-sha-'));
  try {
    const inSql = path.join(tmp, 'a.sql');
    const outEnc = path.join(tmp, buildBackupFilename('cms-licensing-db'));
    fs.writeFileSync(inSql, 'CREATE TABLE x (id INT);\n');
    encryptFile(inSql, outEnc, TEST_PASS);
    fs.writeFileSync(`${outEnc}.sha256`, '0'.repeat(64) + '  fake\n');
    assert.throws(() => verifyEncryptedFile(outEnc, TEST_PASS), /SHA-256 checksum mismatch/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BAK-4. secureRemove cleans up plaintext on both success and simulated failure', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-bak-clean-'));
  const plain = path.join(tmp, 'export.sql');
  try {
    fs.writeFileSync(plain, 'SECRET SQL DUMP');
    let failed = false;
    try {
      throw new Error('simulated encrypt crash');
    } catch {
      failed = true;
    } finally {
      secureRemove(plain);
    }
    assert.equal(failed, true);
    assert.equal(fs.existsSync(plain), false);
    assert.equal(secureRemove(plain), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BAK-5. backup filename format & retention policy (4 weekly + 12 monthly, ignores plaintext)', () => {
  const name = buildBackupFilename('cms-licensing-db', new Date('2026-12-25T02:03:04Z'));
  assert.equal(name, 'cms-licensing-db_20261225T020304Z.sql.cmsbak');
  assert.equal(parseBackupFilename(name).dbName, 'cms-licensing-db');
  assert.equal(parseBackupFilename('cms-licensing-db_20261225T020304Z.sql'), null);
  assert.throws(() => buildBackupFilename('BAD_NAME!'), /Invalid database name/);

  const files = [];
  // 16 monthly backups from 2025-09 through 2026-12 (plus an extra same-week backup & plaintext file)
  for (let i = 0; i < 16; i++) {
    const d = new Date(Date.UTC(2025, 8 + i, 10, 2, 0, 0));
    files.push(buildBackupFilename('cms-licensing-db', d));
  }
  // 6 weekly backups inside Dec 2026 / Nov 2026
  const weeklyDates = ['2026-12-24', '2026-12-22', '2026-12-17', '2026-12-03', '2026-11-26', '2026-11-19'];
  for (const ds of weeklyDates) {
    files.push(buildBackupFilename('cms-licensing-db', new Date(`${ds}T02:00:00Z`)));
  }
  files.push('plain-leak.sql', 'unrelated-db_20261225T020000Z.sql.cmsbak');

  const plan = planRetention(files, { keepWeekly: 4, keepMonthly: 12, expectedDb: 'cms-licensing-db' });
  assert.equal(plan.weeklyCount, 4);
  assert.equal(plan.monthlyCount, 12);
  assert.ok(plan.ignored.includes('plain-leak.sql'));
  assert.ok(plan.ignored.includes('unrelated-db_20261225T020000Z.sql.cmsbak'));
  assert.ok(plan.expire.length >= 4, 'oldest monthly backups beyond 12 months should expire');
  // Never expire plaintext or unrelated files
  assert.ok(!plan.expire.includes('plain-leak.sql'));
  assert.ok(!plan.expire.includes('unrelated-db_20261225T020000Z.sql.cmsbak'));
});

test('BAK-6. GitHub Actions workflow is manual-only, least-privilege, pinned, fail-closed, and uploads encrypted files only', () => {
  assert.ok(/^\s*workflow_dispatch:/m.test(WORKFLOW_YML), 'must support workflow_dispatch');
  assert.ok(!/^\s*schedule:/m.test(WORKFLOW_YML), 'cron schedule must remain disabled (commented out)');
  assert.ok(WORKFLOW_YML.includes('contents: read'), 'least-privilege contents: read required');
  assert.ok(!WORKFLOW_YML.includes('write-all') && !WORKFLOW_YML.includes('contents: write'));

  // Every uses: line must be pinned to a 40-char commit SHA
  const usesLines = WORKFLOW_YML.match(/uses:\s*\S+/g) || [];
  assert.ok(usesLines.length >= 3);
  for (const u of usesLines) {
    assert.match(u, /@[0-9a-f]{40}$/, `Action must be pinned to commit SHA: ${u}`);
  }

  // Must fail closed on missing secrets
  for (const s of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'D1_DATABASE_NAME', 'D1_BACKUP_PASSPHRASE']) {
    assert.ok(WORKFLOW_YML.includes(s), `Missing secret check for ${s}`);
  }

  // Must shred/clean plaintext on always()
  assert.ok(WORKFLOW_YML.includes("if: always()"));
  assert.ok(WORKFLOW_YML.includes("backup-crypto.mjs shred"));

  // Upload artifact block must include ONLY *.sql.cmsbak and *.sql.cmsbak.sha256
  const uploadBlock = WORKFLOW_YML.slice(WORKFLOW_YML.indexOf('upload-artifact'));
  assert.ok(uploadBlock.includes('*.sql.cmsbak'));
  assert.ok(uploadBlock.includes('*.sql.cmsbak.sha256'));
  assert.ok(!uploadBlock.includes('export.sql'));
});
