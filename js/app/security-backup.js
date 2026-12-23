/* ==========================================================================
   CASH MEMO STUDIO v37.0 (Part 5) — WEB CRYPTO ENCRYPTION, BACKUP & RECOVERY
   AES-GCM-256 + PBKDF2 • Backup History • Checksum Verification • Restore Guard
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var HIST_KEY_PREFIX = 'cms_backup_history_v37_';
  var ENC_MAGIC = 'CMS_ENC_V1:';

  function activeFirmId() {
    return (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
  }

  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function sha256Simple(str) {
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      });
    }
    return Promise.resolve('');
  }

  function deriveAesKey(passphrase, saltBytes) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(passphrase || '')), 'PBKDF2', false, ['deriveKey'])
      .then(function (keyMat) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
          keyMat,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  function encryptPayload(plainText, passphrase) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error('Web Crypto API unavailable in this browser context.'));
    }
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var enc = new TextEncoder();
    return deriveAesKey(passphrase, salt).then(function (key) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(plainText)).then(function (ct) {
        return ENC_MAGIC + JSON.stringify({
          v: 1,
          alg: 'AES-GCM-256',
          kdf: 'PBKDF2-SHA256-120k',
          salt: bytesToB64(salt),
          iv: bytesToB64(iv),
          ct: bytesToB64(new Uint8Array(ct))
        });
      });
    });
  }

  function decryptPayload(cipherText, passphrase) {
    var raw = String(cipherText || '').trim();
    if (raw.indexOf(ENC_MAGIC) !== 0) return Promise.reject(new Error('Not an encrypted CMS_ENC_V1 payload.'));
    var pkg = JSON.parse(raw.slice(ENC_MAGIC.length));
    var salt = b64ToBytes(pkg.salt);
    var iv = b64ToBytes(pkg.iv);
    var ct = b64ToBytes(pkg.ct);
    var dec = new TextDecoder();
    return deriveAesKey(passphrase, salt).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct).then(function (pt) {
        return dec.decode(pt);
      });
    });
  }

  var BEARING_MAP_MODULES = {
    bearings: 'bearing_items_v1',
    suppliers: 'suppliers_v1',
    appliedTxIds: 'applied_tx_ids_v1',
    saleAllocations: 'sale_allocations_v1'
  };
  var BEARING_ARR_MODULES = {
    purchases: 'purchases_v1',
    expenses: 'expenses_v1',
    stockHistory: 'stock_history_v1'
  };
  var ACCT_ARR_MODULES = {
    journal: 'acct_journal_v1',
    salesReturns: 'sales_returns_v1',
    payments: 'payment_receipts_v1'
  };
  var FALLBACK_FIRM_MODULES = [
    'memos', 'deletedTombstones', 'catalogTombstones', 'partyTombstones', 'pendingSync', 'profile', 'driveMeta',
    'driveToken', 'gstCfg', 'designCfg', 'modeDesigns', 'catalog', 'parties', 'quoteMeta',
    'docMode', 'logo', 'signature', 'customQr', 'modeBranding', 'theme',
    'termsNote', 'qrLockDefault', 'partyPricing',
    'bearing_items_v1', 'suppliers_v1', 'purchases_v1', 'expenses_v1',
    'stock_history_v1', 'applied_tx_ids_v1', 'sale_allocations_v1',
    'acct_journal_v1', 'sales_returns_v1', 'payment_receipts_v1'
  ];

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function safeAssignMap(target, incoming) {
    var out = isPlainObject(target) ? Object.assign({}, target) : {};
    if (!isPlainObject(incoming)) return out;
    Object.keys(incoming).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = incoming[k];
    });
    return out;
  }

  function readFirmModJson(fid, mod, fallback) {
    try {
      var raw = localStorage.getItem(CMS.firmKey(fid, mod));
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed != null ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeFirmModOrThrow(fid, mod, value) {
    var key = CMS.firmKey(fid, mod);
    var ok = CMS.safeSetItem(key, JSON.stringify(value));
    if (!ok) throw new Error('Failed to write "' + mod + '" (storage full or unavailable).');
  }

  function buildFullBackupPackage(firmIdOverride) {
    var fid = firmIdOverride || activeFirmId();
    var base = CMS.firms && CMS.firms.exportFirmBackup ? CMS.firms.exportFirmBackup(fid) : { memos: CMS.state.memos || {} };
    var useLive = (fid === activeFirmId());
    var ldg = (useLive && CMS.bearingSuite && CMS.bearingSuite.ledger) ? CMS.bearingSuite.ledger : null;
    var suite = {
      bearings: ldg ? ldg.getBearings() : readFirmModJson(fid, 'bearing_items_v1', {}),
      suppliers: ldg ? ldg.getSuppliers() : readFirmModJson(fid, 'suppliers_v1', {}),
      purchases: ldg ? ldg.getPurchases() : readFirmModJson(fid, 'purchases_v1', []),
      expenses: ldg ? ldg.getExpenses() : readFirmModJson(fid, 'expenses_v1', []),
      stockHistory: ldg ? ldg.getStockHistory() : readFirmModJson(fid, 'stock_history_v1', []),
      appliedTxIds: (ldg && ldg.getTxLogIds) ? ldg.getTxLogIds() : readFirmModJson(fid, 'applied_tx_ids_v1', {}),
      saleAllocations: (ldg && ldg.getSaleAllocations) ? ldg.getSaleAllocations() : readFirmModJson(fid, 'sale_allocations_v1', {})
    };
    var acctApi = (useLive && CMS.accounting) ? CMS.accounting : null;
    var acct = {
      journal: acctApi ? acctApi.getLedgerEntries() : readFirmModJson(fid, 'acct_journal_v1', []),
      salesReturns: acctApi ? acctApi.getSalesReturns() : readFirmModJson(fid, 'sales_returns_v1', []),
      payments: acctApi ? acctApi.getPayments() : readFirmModJson(fid, 'payment_receipts_v1', [])
    };
    var pkg = Object.assign({}, base, {
      schemaVersion: 4,
      appVersion: (CMS && CMS.BUILD_VERSION) || 'v38.2',
      firmId: fid,
      excludedCategories: [],
      bearingSuite: suite,
      accounting: acct
    });
    var canonical = JSON.stringify(pkg);
    return sha256Simple(canonical).then(function (hash) {
      pkg.integritySha256 = hash;
      return pkg;
    });
  }

  function recordBackupHistory(entry) {
    var key = HIST_KEY_PREFIX + activeFirmId();
    var list = [];
    try { list = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];
    list.unshift(Object.assign({ id: 'BKP-' + Date.now().toString(36).toUpperCase(), at: new Date().toISOString() }, entry));
    CMS.safeSetItem(key, JSON.stringify(list.slice(0, 20)));
  }

  function getBackupHistory() {
    try {
      var list = JSON.parse(localStorage.getItem(HIST_KEY_PREFIX + activeFirmId()) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  // Zero-dependency IndexedDB auto-snapshot engine (bypasses 5MB localStorage limit)
  var IDB_NAME = 'cms_backups_idb_v1';
  var IDB_STORE = 'snapshots';

  function openSnapshotDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IDB open failed')); };
    });
  }

  function saveSnapshotToIdb(entry) {
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(entry);
        tx.oncomplete = function () { resolve(entry); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function getSnapshotFromIdb(id) {
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error || new Error('IDB read verification failed')); };
      });
    });
  }

  function deleteIdbSnapshotsForFirm(firmId) {
    var fid = String(firmId || '').trim();
    if (!fid) return Promise.resolve(0);
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var store = tx.objectStore(IDB_STORE);
        var req = store.getAll();
        var removed = 0;
        req.onsuccess = function () {
          (req.result || []).forEach(function (row) {
            if (row && row.firmId === fid && row.id != null) {
              store.delete(row.id);
              removed++;
            }
          });
        };
        req.onerror = function () { reject(req.error || new Error('IDB scan failed')); };
        tx.oncomplete = function () { resolve(removed); };
        tx.onerror = function () { reject(tx.error || new Error('IDB firm delete failed')); };
      });
    });
  }

  function deleteAllIdbSnapshots() {
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('IDB clear failed')); };
      });
    });
  }

  function listIdbSnapshots(firmId) {
    var fid = firmId || activeFirmId();
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = function () {
          var all = (req.result || []).filter(function (x) { return x && x.firmId === fid; })
            .sort(function (a, b) { return String(b.savedAt || '').localeCompare(String(a.savedAt || '')); });
          resolve(all.slice(0, 20));
        };
        req.onerror = function () { resolve([]); };
      });
    }).catch(function () { return []; });
  }

  function createAndVerifyPreRestoreSnapshot(firmId) {
    var fid = firmId || activeFirmId();
    return buildFullBackupPackage(fid).then(function (pkg) {
      var ts = new Date().toISOString();
      var snapId = fid + '__pre_restore_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      var entry = {
        id: snapId,
        firmId: fid,
        type: 'PRE_RESTORE',
        savedAt: ts,
        memoCount: Object.keys(pkg.memos || {}).length,
        integritySha256: pkg.integritySha256 || '',
        package: pkg
      };
      return saveSnapshotToIdb(entry).then(function () {
        return getSnapshotFromIdb(snapId);
      }).then(function (saved) {
        if (!saved || saved.id !== snapId || saved.firmId !== fid || !saved.package) {
          throw new Error('Pre-restore snapshot verification failed. Restore aborted to protect existing data.');
        }
        if (entry.integritySha256 && saved.integritySha256 !== entry.integritySha256) {
          throw new Error('Pre-restore snapshot checksum mismatch. Restore aborted.');
        }
        return saved;
      });
    }).catch(function (err) {
      var msg = (err && err.message) ? err.message : 'Unable to save pre-restore snapshot.';
      throw new Error('Restore aborted — pre-restore snapshot failed: ' + msg);
    });
  }

  function captureRawFirmLocalStorage(fid) {
    var mods = (CMS && Array.isArray(CMS.FIRM_MODULES)) ? CMS.FIRM_MODULES : FALLBACK_FIRM_MODULES;
    var raw = {};
    mods.forEach(function (mod) {
      var k = CMS.firmKey(fid, mod);
      raw[k] = localStorage.getItem(k);
    });
    var histKey = HIST_KEY_PREFIX + fid;
    raw[histKey] = localStorage.getItem(histKey);
    return raw;
  }

  function rollbackRawFirmLocalStorage(rawMap) {
    Object.keys(rawMap).forEach(function (k) {
      try {
        if (rawMap[k] === null) localStorage.removeItem(k);
        else localStorage.setItem(k, rawMap[k]);
      } catch (e) {}
    });
  }

  function runAutoLocalBackup() {
    return buildFullBackupPackage().then(function (pkg) {
      var fid = activeFirmId();
      var snapId = fid + '__' + new Date().toISOString().slice(0, 10);
      var entry = {
        id: snapId,
        firmId: fid,
        type: 'AUTO_DAILY',
        savedAt: new Date().toISOString(),
        memoCount: Object.keys(pkg.memos || {}).length,
        integritySha256: pkg.integritySha256,
        package: pkg
      };
      return saveSnapshotToIdb(entry).then(function () {
        recordBackupHistory({ type: 'AUTO_IDB', memos: entry.memoCount, hash: (pkg.integritySha256 || '').slice(0, 12) });
        return pkg;
      }).catch(function () {
        var snapKey = 'cms_auto_backup_v37_' + fid;
        var serialized = JSON.stringify(entry);
        if (serialized.length <= 800000) {
          CMS.safeSetItem(snapKey, serialized);
          recordBackupHistory({ type: 'AUTO_LOCAL', memos: entry.memoCount, hash: (pkg.integritySha256 || '').slice(0, 12) });
        }
        return pkg;
      });
    });
  }

  function mergeArrayById(existingArr, incomingArr) {
    var out = Array.isArray(existingArr) ? existingArr.slice() : [];
    var seen = {};
    out.forEach(function (x) {
      var k = (x && (x.id || x.txId)) || '';
      if (k) seen[k] = true;
    });
    (Array.isArray(incomingArr) ? incomingArr : []).forEach(function (x) {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return;
      var k = x.id || x.txId || '';
      if (k && seen[k]) return;
      if (k) seen[k] = true;
      out.push(x);
    });
    return out;
  }

  function verifyIntegrity(parsed) {
    if (!parsed || typeof parsed !== 'object' || !parsed.integritySha256) {
      return Promise.resolve({ checked: false, ok: true });
    }
    var clone = Object.assign({}, parsed);
    var expected = String(clone.integritySha256);
    delete clone.integritySha256;
    return sha256Simple(JSON.stringify(clone)).then(function (actual) {
      if (!actual) return { checked: false, ok: true };
      return { checked: true, ok: actual === expected, expected: expected, actual: actual };
    });
  }

  function verifyAndPreviewBackup(parsed) {
    if (!isPlainObject(parsed)) return { valid: false, error: 'Malformed backup JSON.' };
    var bs = isPlainObject(parsed.bearingSuite) ? parsed.bearingSuite : {};
    var ac = isPlainObject(parsed.accounting) ? parsed.accounting : {};
    var memos = isPlainObject(parsed.memos) ? Object.keys(parsed.memos).length : 0;
    var bearings = isPlainObject(bs.bearings) ? Object.keys(bs.bearings).length : 0;
    var suppliers = isPlainObject(bs.suppliers) ? Object.keys(bs.suppliers).length : 0;
    var purchases = Array.isArray(bs.purchases) ? bs.purchases.length : 0;
    var expenses = Array.isArray(bs.expenses) ? bs.expenses.length : 0;
    var stockHistory = Array.isArray(bs.stockHistory) ? bs.stockHistory.length : 0;
    var appliedTxCount = isPlainObject(bs.appliedTxIds) ? Object.keys(bs.appliedTxIds).length : 0;
    var saleAllocCount = isPlainObject(bs.saleAllocations) ? Object.keys(bs.saleAllocations).length : 0;
    var journal = Array.isArray(ac.journal) ? ac.journal.length : 0;
    var salesReturns = Array.isArray(ac.salesReturns) ? ac.salesReturns.length : 0;
    var payments = Array.isArray(ac.payments) ? ac.payments.length : 0;
    return {
      valid: true,
      schemaVersion: Number(parsed.schemaVersion || 1),
      firmId: parsed.firmId || '',
      firmName: parsed.firmName || (parsed.profile && parsed.profile.shopName) || 'Backup',
      exportedAt: parsed.exportedAt || '',
      memoCount: memos,
      bearingCount: bearings,
      supplierCount: suppliers,
      purchaseCount: purchases,
      expenseCount: expenses,
      stockHistoryCount: stockHistory,
      appliedTxCount: appliedTxCount,
      saleAllocCount: saleAllocCount,
      journalCount: journal,
      salesReturnCount: salesReturns,
      paymentCount: payments,
      hasHash: Boolean(parsed.integritySha256)
    };
  }

  // Never silently overwrite existing records: verify integrity, snapshot & verify pre-restore state, then restore atomically with rollback
  function restoreVerifiedBackup(parsed, opts) {
    var o = opts || {};
    var prev;
    try {
      prev = verifyAndPreviewBackup(parsed);
      if (!prev.valid) return Promise.reject(new Error(prev.error));
      if (o.expectedFirmId && prev.firmId && prev.firmId !== o.expectedFirmId && !o.allowCrossFirm) {
        return Promise.reject(new Error('Firm isolation guard: backup belongs to ' + prev.firmId + ', not ' + o.expectedFirmId + '.'));
      }
    } catch (e) {
      return Promise.reject(e);
    }

    var fid = activeFirmId();
    return verifyIntegrity(parsed).then(function (chk) {
      if (!chk.ok) throw new Error('Backup integrity checksum mismatch! File may be corrupted.');
      return createAndVerifyPreRestoreSnapshot(fid);
    }).then(function (snapshot) {
      var rawBackup = captureRawFirmLocalStorage(fid);
      try {
        if (CMS.firms && CMS.firms.importFirmBackup) {
          CMS.firms.importFirmBackup(parsed, { targetFirmId: fid, replaceExisting: false, switchToTarget: false });
        }

        if (isPlainObject(parsed.bearingSuite)) {
          var bs = parsed.bearingSuite;
          var ldg = (CMS.bearingSuite && CMS.bearingSuite.ledger) ? CMS.bearingSuite.ledger : null;

          if (isPlainObject(bs.bearings)) {
            var curBearings = ldg ? ldg.getBearings() : readFirmModJson(fid, 'bearing_items_v1', {});
            writeFirmModOrThrow(fid, 'bearing_items_v1', safeAssignMap(curBearings, bs.bearings));
          }
          if (isPlainObject(bs.suppliers)) {
            var curSuppliers = ldg ? ldg.getSuppliers() : readFirmModJson(fid, 'suppliers_v1', {});
            writeFirmModOrThrow(fid, 'suppliers_v1', safeAssignMap(curSuppliers, bs.suppliers));
          }
          if (Array.isArray(bs.purchases)) {
            var curPurchases = ldg ? ldg.getPurchases() : readFirmModJson(fid, 'purchases_v1', []);
            writeFirmModOrThrow(fid, 'purchases_v1', mergeArrayById(curPurchases, bs.purchases));
          }
          if (Array.isArray(bs.expenses)) {
            var curExpenses = ldg ? ldg.getExpenses() : readFirmModJson(fid, 'expenses_v1', []);
            writeFirmModOrThrow(fid, 'expenses_v1', mergeArrayById(curExpenses, bs.expenses));
          }
          if (Array.isArray(bs.stockHistory)) {
            var curHist = ldg ? ldg.getStockHistory() : readFirmModJson(fid, 'stock_history_v1', []);
            writeFirmModOrThrow(fid, 'stock_history_v1', mergeArrayById(curHist, bs.stockHistory).slice(0, 500));
          }
          if (isPlainObject(bs.appliedTxIds)) {
            var curTx = (ldg && ldg.getTxLogIds) ? ldg.getTxLogIds() : readFirmModJson(fid, 'applied_tx_ids_v1', {});
            writeFirmModOrThrow(fid, 'applied_tx_ids_v1', safeAssignMap(curTx, bs.appliedTxIds));
          }
          if (isPlainObject(bs.saleAllocations)) {
            var curAlloc = (ldg && ldg.getSaleAllocations) ? ldg.getSaleAllocations() : readFirmModJson(fid, 'sale_allocations_v1', {});
            writeFirmModOrThrow(fid, 'sale_allocations_v1', safeAssignMap(curAlloc, bs.saleAllocations));
          }
        }

        if (isPlainObject(parsed.accounting)) {
          var ac = parsed.accounting;
          Object.keys(ACCT_ARR_MODULES).forEach(function (field) {
            if (!Array.isArray(ac[field])) return;
            var mod = ACCT_ARR_MODULES[field];
            var cur = readFirmModJson(fid, mod, []);
            writeFirmModOrThrow(fid, mod, mergeArrayById(cur, ac[field]));
          });
        }

        if (CMS.firms && CMS.firms.switchFirm) {
          CMS.firms.switchFirm(fid, { skipFlush: true });
        }
        recordBackupHistory({ type: 'RESTORE_VERIFIED', memos: prev.memoCount, hash: (parsed.integritySha256 || '').slice(0, 12) });
        return Object.assign({}, prev, { preRestoreSnapshotId: snapshot.id });
      } catch (err) {
        rollbackRawFirmLocalStorage(rawBackup);
        if (CMS.firms && CMS.firms.switchFirm) {
          try { CMS.firms.switchFirm(fid, { skipFlush: true }); } catch (e2) {}
        }
        throw new Error('Restore failed and was rolled back: ' + ((err && err.message) || err));
      }
    });
  }

  function renderCloudBackupExtras() {
    var panel = $('stab_cloud');
    if (!panel || document.getElementById('securityBackupV37Card')) return;
    var hist = getBackupHistory();
    var card = document.createElement('div');
    card.id = 'securityBackupV37Card';
    card.className = 'card';
    card.innerHTML =
      '<div class="card-head"><div class="card-title">Encrypted Backup &amp; History (AES-GCM-256)</div><span class="badge badge-primary">Schema v4</span></div>' +
      '<div class="muted" style="font-size:11.5px;margin-bottom:10px">Includes bills, GST, catalog, parties, party rates, bearing inventory, FIFO records, suppliers, purchases, expenses, stock history &amp; accounting.</div>' +
      '<div class="field" style="margin-bottom:10px"><label for="bkpPassphrase">Backup Passphrase (Never stored in plaintext)</label><input id="bkpPassphrase" type="password" placeholder="Enter passphrase for encrypted export/decrypt" autocomplete="new-password"></div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<button type="button" class="btn btn-primary" id="exportEncryptedBkpBtn">Export Encrypted Backup</button>' +
        '<button type="button" class="btn" id="importEncryptedBkpBtn">Import Encrypted (.cmsenc)</button>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<button type="button" class="btn" id="runAutoLocalBkpBtn">Save Snapshot Now</button>' +
        '<button type="button" class="btn" id="viewIdbSnapshotsBtn">View Restore Points</button>' +
      '</div>' +
      '<input id="importEncryptedBkpInput" type="file" accept=".cmsenc,text/plain,application/octet-stream" hidden>' +
      '<div class="muted" style="font-size:12px;margin-bottom:8px">Recent Backups (' + hist.length + '):</div>' +
      '<div class="alerts-list">' + (hist.length ? hist.slice(0, 5).map(function (h) {
        return '<div class="alert-row"><span><strong>' + CMS.esc(h.type) + '</strong> • ' + CMS.esc(h.at.slice(0, 19)) + '</span><span class="mono">' + CMS.esc(h.hash || '') + '</span></div>';
      }).join('') : '<div class="muted">No backup history recorded yet.</div>') + '</div>';
    panel.appendChild(card);

    $('exportEncryptedBkpBtn').addEventListener('click', function () {
      var pass = ($('bkpPassphrase').value || '').trim();
      if (pass.length < 6) { CMS.showToast('Enter at least 6 characters for passphrase', 'error'); return; }
      buildFullBackupPackage().then(function (pkg) {
        return encryptPayload(JSON.stringify(pkg), pass);
      }).then(function (cipher) {
        var blob = new Blob([cipher], { type: 'application/octet-stream' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'CashMemo_Encrypted_' + activeFirmId() + '_' + new Date().toISOString().slice(0, 10) + '.cmsenc';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
        recordBackupHistory({ type: 'ENCRYPTED_EXPORT', memos: Object.keys(CMS.state.memos || {}).length });
        CMS.showToast('Encrypted full backup (schema v4) downloaded');
      }).catch(function (e) { CMS.showToast(e.message || 'Encryption failed', 'error'); });
    });

    $('runAutoLocalBkpBtn').addEventListener('click', function () {
      runAutoLocalBackup().then(function () { CMS.showToast('Snapshot saved to IndexedDB'); });
    });
    if ($('viewIdbSnapshotsBtn')) {
      $('viewIdbSnapshotsBtn').addEventListener('click', function () {
        listIdbSnapshots().then(function (list) {
          var body = list.length ? '<div class="alerts-list">' + list.map(function (s, i) {
            var label = s.type === 'PRE_RESTORE' ? ' [Pre-Restore]' : '';
            return '<div class="alert-row"><div><strong>' + CMS.esc(s.savedAt.slice(0, 16).replace('T', ' ')) + CMS.esc(label) + '</strong><div class="muted" style="font-size:11px">' + s.memoCount + ' bills • #' + CMS.esc((s.integritySha256 || '').slice(0, 8)) + '</div></div><button type="button" class="btn btn-sm btn-primary idb-rest-btn" data-i="' + i + '">Restore</button></div>';
          }).join('') + '</div>' : '<div class="empty-state"><h4>No restore points yet</h4><p>Click "Save Snapshot Now" to create an IndexedDB restore point.</p></div>';
          CMS.openGenericModal('Local Restore Points (IndexedDB)', body, '<button type="button" class="btn" data-close-modal="genericModal">Close</button>', 'modal-sm');
          document.querySelectorAll('.idb-rest-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var snap = list[Number(btn.dataset.i)];
              if (!snap || !snap.package) return;
              btn.disabled = true;
              restoreVerifiedBackup(snap.package, { expectedFirmId: activeFirmId() }).then(function () {
                CMS.closeModal('genericModal');
                CMS.showToast('Restored snapshot (' + snap.memoCount + ' bills)');
              }).catch(function (err) {
                btn.disabled = false;
                CMS.showToast((err && err.message) || 'Restore aborted', 'error');
              });
            });
          });
        });
      });
    }

    if ($('importEncryptedBkpBtn') && $('importEncryptedBkpInput')) {
      $('importEncryptedBkpBtn').addEventListener('click', function () {
        var pass = ($('bkpPassphrase').value || '').trim();
        if (pass.length < 6) {
          CMS.showToast('Enter your backup passphrase (min 6 chars) first', 'error');
          return;
        }
        $('importEncryptedBkpInput').click();
      });
      $('importEncryptedBkpInput').addEventListener('change', function (e) {
        var f = e.target.files[0];
        if (!f) return;
        var pass = ($('bkpPassphrase').value || '').trim();
        var reader = new FileReader();
        reader.onload = function () {
          decryptPayload(reader.result, pass).then(function (plain) {
            var parsed = JSON.parse(plain);
            return verifyIntegrity(parsed).then(function (chk) {
              if (!chk.ok) throw new Error('Backup integrity checksum mismatch! File may be corrupted.');
              var prev = verifyAndPreviewBackup(parsed);
              if (!prev.valid) throw new Error(prev.error);
              var body = '<p style="margin-bottom:8px">Verified encrypted backup for <strong>' + CMS.esc(prev.firmName) + '</strong> (schema v' + prev.schemaVersion + ')</p>' +
                '<div class="totals-summary-box">' +
                  '<div class="totals-row"><span>Bills / Memos</span><strong>' + prev.memoCount + '</strong></div>' +
                  '<div class="totals-row"><span>Bearings / Suppliers</span><strong>' + prev.bearingCount + ' / ' + prev.supplierCount + '</strong></div>' +
                  '<div class="totals-row"><span>Purchases / Expenses / Stock</span><strong>' + prev.purchaseCount + ' / ' + prev.expenseCount + ' / ' + prev.stockHistoryCount + '</strong></div>' +
                  '<div class="totals-row"><span>FIFO Tx / Allocations</span><strong>' + prev.appliedTxCount + ' / ' + prev.saleAllocCount + '</strong></div>' +
                  '<div class="totals-row"><span>Journal / Returns / Payments</span><strong>' + prev.journalCount + ' / ' + prev.salesReturnCount + ' / ' + prev.paymentCount + '</strong></div>' +
                  '<div class="totals-row"><span>Checksum</span><strong>' + (chk.checked ? 'Verified ✓' : 'Legacy (No Hash)') + '</strong></div>' +
                '</div>';
              var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
                '<button type="button" class="btn btn-primary" id="encRestoreConfirmBtn">Restore into Active Firm</button>';
              CMS.openGenericModal('Restore Encrypted Backup', body, foot, 'modal-sm');
              $('encRestoreConfirmBtn').addEventListener('click', function () {
                var btn = $('encRestoreConfirmBtn');
                btn.disabled = true;
                restoreVerifiedBackup(parsed, { expectedFirmId: activeFirmId() }).then(function () {
                  CMS.closeModal('genericModal');
                  CMS.showToast('Encrypted backup restored (' + prev.memoCount + ' bills)');
                }).catch(function (err) {
                  btn.disabled = false;
                  CMS.showToast((err && err.message) || 'Restore failed', 'error');
                });
              });
            });
          }).catch(function (err) {
            CMS.showToast((err && err.message) || 'Wrong passphrase or invalid encrypted backup', 'error');
          }).finally(function () {
            $('importEncryptedBkpInput').value = '';
          });
        };
        reader.readAsText(f);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderCloudBackupExtras();
    setTimeout(function () {
      if (Object.keys(CMS.state.memos || {}).length > 0) runAutoLocalBackup().catch(function () {});
    }, 1500);
  });

  CMS.securitySuite = {
    encryptPayload: encryptPayload,
    decryptPayload: decryptPayload,
    buildFullBackupPackage: buildFullBackupPackage,
    verifyAndPreviewBackup: verifyAndPreviewBackup,
    verifyIntegrity: verifyIntegrity,
    restoreVerifiedBackup: restoreVerifiedBackup,
    runAutoLocalBackup: runAutoLocalBackup,
    listIdbSnapshots: listIdbSnapshots,
    deleteIdbSnapshotsForFirm: deleteIdbSnapshotsForFirm,
    deleteAllIdbSnapshots: deleteAllIdbSnapshots,
    getBackupHistory: getBackupHistory
  };
})();
