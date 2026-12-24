#!/usr/bin/env node
/**
 * Cash Memo Studio — Zero-Dependency Authenticated D1 Backup Encryption Tool
 *
 * Uses AES-256-GCM with scrypt KDF (N=32768, r=8, p=1) and header-bound AAD.
 * Envelope layout (binary):
 *   [0..7]   Magic/version: "CMSBAK01" (8 bytes)
 *   [8..39]  scrypt salt (32 random bytes)
 *   [40..51] AES-256-GCM nonce/IV (12 random bytes)
 *   [52..67] GCM authentication tag (16 bytes)
 *   [68..]   Ciphertext
 *
 * Security invariants:
 * - Never prints passphrases, derived keys, plaintext SQL, or customer data.
 * - Fails closed if passphrase is missing or shorter than 24 characters.
 * - Authenticates the full header (magic + salt + IV) as GCM AAD.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAGIC = Buffer.from('CMSBAK01', 'ascii');
export const SALT_LEN = 32;
export const IV_LEN = 12;
export const TAG_LEN = 16;
export const HEADER_LEN = MAGIC.length + SALT_LEN + IV_LEN; // 52
export const MIN_PASSPHRASE_LEN = 24;
export const SCRYPT_PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const BACKUP_NAME_RE = /^([a-z0-9-]+)_(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.sql\.cmsbak$/;

export function assertPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LEN) {
    throw new Error(`Backup passphrase missing or too short (minimum ${MIN_PASSPHRASE_LEN} characters)`);
  }
}

export function buildBackupFilename(dbName, date = new Date()) {
  const cleanDb = String(dbName || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(cleanDb)) {
    throw new Error('Invalid database name for backup filename');
  }
  const iso = date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
  return `${cleanDb}_${iso}.sql.cmsbak`;
}

export function parseBackupFilename(filename) {
  const base = path.basename(String(filename || ''));
  const m = BACKUP_NAME_RE.exec(base);
  if (!m) return null;
  const [, dbName, y, mo, d, h, mi, s] = m;
  const ts = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
  if (Number.isNaN(ts)) return null;
  return { filename: base, dbName, date: new Date(ts), timestampMs: ts };
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32, SCRYPT_PARAMS);
}

export function encryptBuffer(plaintext, passphrase) {
  assertPassphrase(passphrase);
  const data = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, 'utf8');
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const header = Buffer.concat([MAGIC, salt, iv]);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  key.fill(0);
  return Buffer.concat([header, tag, ciphertext]);
}

export function decryptBuffer(envelope, passphrase) {
  assertPassphrase(passphrase);
  const buf = Buffer.isBuffer(envelope) ? envelope : Buffer.from(envelope);
  if (buf.length < HEADER_LEN + TAG_LEN) {
    throw new Error('Encrypted backup is truncated or malformed');
  }
  const magic = buf.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error('Unrecognized backup envelope magic/version');
  }
  const header = buf.subarray(0, HEADER_LEN);
  const salt = buf.subarray(MAGIC.length, MAGIC.length + SALT_LEN);
  const iv = buf.subarray(MAGIC.length + SALT_LEN, HEADER_LEN);
  const tag = buf.subarray(HEADER_LEN, HEADER_LEN + TAG_LEN);
  const ciphertext = buf.subarray(HEADER_LEN + TAG_LEN);
  const key = deriveKey(passphrase, salt);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Backup authentication failed (incorrect key or tampered file)');
  } finally {
    key.fill(0);
  }
}

export function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function encryptFile(inputPath, outputPath, passphrase) {
  const plain = fs.readFileSync(inputPath);
  const enc = encryptBuffer(plain, passphrase);
  fs.writeFileSync(outputPath, enc, { mode: 0o600 });
  const digest = sha256Hex(enc);
  const base = path.basename(outputPath);
  fs.writeFileSync(`${outputPath}.sha256`, `${digest}  ${base}\n`, { mode: 0o600 });
  return { outputPath, sha256: digest, bytes: enc.length };
}

export function verifyEncryptedFile(encPath, passphrase) {
  const enc = fs.readFileSync(encPath);
  const shaPath = `${encPath}.sha256`;
  if (fs.existsSync(shaPath)) {
    const line = fs.readFileSync(shaPath, 'utf8').trim();
    const expected = line.split(/\s+/)[0];
    const actual = sha256Hex(enc);
    if (expected !== actual) {
      throw new Error('SHA-256 checksum mismatch for encrypted backup');
    }
  }
  // Decrypt strictly in memory — never writes plaintext SQL to disk
  const plain = decryptBuffer(enc, passphrase);
  const size = plain.length;
  const textSample = plain.subarray(0, 4096).toString('utf8');
  const hasSql = /\b(CREATE\s+TABLE|INSERT\s+INTO|PRAGMA)\b/i.test(textSample);
  plain.fill(0);
  if (size === 0 || !hasSql) {
    throw new Error('Decrypted backup failed SQL sanity validation');
  }
  return { ok: true, encryptedBytes: enc.length, decryptedBytes: size, sha256: sha256Hex(enc) };
}

export function decryptFile(encPath, outputPath, passphrase) {
  const enc = fs.readFileSync(encPath);
  const plain = decryptBuffer(enc, passphrase);
  fs.writeFileSync(outputPath, plain, { mode: 0o600 });
  return { outputPath, bytes: plain.length };
}

export function secureRemove(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.isFile() && stat.size > 0) {
    const fd = fs.openSync(filePath, 'r+');
    try {
      const zeroChunk = Buffer.alloc(Math.min(stat.size, 65536), 0);
      let written = 0;
      while (written < stat.size) {
        const len = Math.min(zeroChunk.length, stat.size - written);
        fs.writeSync(fd, zeroChunk, 0, len, written);
        written += len;
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
  fs.unlinkSync(filePath);
  return true;
}

function main() {
  const [cmd, arg1, arg2] = process.argv.slice(2);
  const passphrase = process.env.D1_BACKUP_PASSPHRASE || '';
  if (cmd === 'filename') {
    if (!arg1) throw new Error('Usage: backup-crypto.mjs filename <db-name>');
    console.log(buildBackupFilename(arg1));
    return;
  }
  if (cmd === 'encrypt') {
    if (!arg1 || !arg2) throw new Error('Usage: backup-crypto.mjs encrypt <in.sql> <out.sql.cmsbak>');
    const res = encryptFile(arg1, arg2, passphrase);
    console.log(`ENCRYPTED_OK bytes=${res.bytes} sha256=${res.sha256}`);
    return;
  }
  if (cmd === 'verify') {
    if (!arg1) throw new Error('Usage: backup-crypto.mjs verify <in.sql.cmsbak>');
    const res = verifyEncryptedFile(arg1, passphrase);
    console.log(`VERIFY_OK encryptedBytes=${res.encryptedBytes} decryptedBytes=${res.decryptedBytes} sha256=${res.sha256}`);
    return;
  }
  if (cmd === 'decrypt') {
    if (!arg1 || !arg2) throw new Error('Usage: backup-crypto.mjs decrypt <in.sql.cmsbak> <out.sql>');
    const res = decryptFile(arg1, arg2, passphrase);
    console.log(`DECRYPTED_OK bytes=${res.bytes}`);
    return;
  }
  if (cmd === 'shred') {
    if (!arg1) throw new Error('Usage: backup-crypto.mjs shred <path>');
    const removed = secureRemove(arg1);
    console.log(`SHRED_OK removed=${removed}`);
    return;
  }
  throw new Error('Unknown command. Expected: filename | encrypt | verify | decrypt | shred');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(`BACKUP_TOOL_ERROR: ${err && err.message ? err.message : 'failed'}`);
    process.exit(1);
  }
}
