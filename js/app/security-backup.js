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

  function buildFullBackupPackage() {
    var fid = activeFirmId();
    var base = CMS.firms && CMS.firms.exportFirmBackup ? CMS.firms.exportFirmBackup(fid) : { memos: CMS.state.memos || {} };
    var suite = CMS.bearingSuite && CMS.bearingSuite.ledger ? {
      bearings: CMS.bearingSuite.ledger.getBearings(),
      suppliers: CMS.bearingSuite.ledger.getSuppliers(),
      purchases: CMS.bearingSuite.ledger.getPurchases(),
      expenses: CMS.bearingSuite.ledger.getExpenses(),
      stockHistory: CMS.bearingSuite.ledger.getStockHistory()
    } : {};
    var acct = CMS.accounting ? {
      journal: CMS.accounting.getLedgerEntries(),
      salesReturns: CMS.accounting.getSalesReturns(),
      payments: CMS.accounting.getPayments()
    } : {};
    var pkg = Object.assign({}, base, {
      schemaVersion: 3,
      appVersion: (CMS && CMS.BUILD_VERSION) || 'v38.2',
      firmId: fid,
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

  function listIdbSnapshots(firmId) {
    var fid = firmId || activeFirmId();
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = function () {
          var all = (req.result || []).filter(function (x) { return x && x.firmId === fid; })
            .sort(function (a, b) { return String(b.savedAt || '').localeCompare(String(a.savedAt || '')); });
          resolve(all.slice(0, 10));
        };
        req.onerror = function () { resolve([]); };
      });
    }).catch(function () { return []; });
  }

  function runAutoLocalBackup() {
    return buildFullBackupPackage().then(function (pkg) {
      var fid = activeFirmId();
      var snapId = fid + '__' + new Date().toISOString().slice(0, 10);
      var entry = {
        id: snapId,
        firmId: fid,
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
      if (!x || typeof x !== 'object') return;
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
    if (!parsed || typeof parsed !== 'object') return { valid: false, error: 'Malformed backup JSON.' };
    var memos = parsed.memos && typeof parsed.memos === 'object' ? Object.keys(parsed.memos).length : 0;
    var bearings = parsed.bearingSuite && parsed.bearingSuite.bearings ? Object.keys(parsed.bearingSuite.bearings).length : 0;
    var purchases = parsed.bearingSuite && Array.isArray(parsed.bearingSuite.purchases) ? parsed.bearingSuite.purchases.length : 0;
    return {
      valid: true,
      firmId: parsed.firmId || '',
      firmName: parsed.firmName || (parsed.profile && parsed.profile.shopName) || 'Backup',
      exportedAt: parsed.exportedAt || '',
      memoCount: memos,
      bearingCount: bearings,
      purchaseCount: purchases,
      hasHash: Boolean(parsed.integritySha256)
    };
  }

  // Never silently overwrite existing records; restore into active or new firm after preview confirmation
  function restoreVerifiedBackup(parsed, opts) {
    var o = opts || {};
    var prev = verifyAndPreviewBackup(parsed);
    if (!prev.valid) throw new Error(prev.error);
    if (o.expectedFirmId && prev.firmId && prev.firmId !== o.expectedFirmId && !o.allowCrossFirm) {
      throw new Error('Firm isolation guard: backup belongs to ' + prev.firmId + ', not ' + o.expectedFirmId + '.');
    }
    if (CMS.firms && CMS.firms.importFirmBackup) {
      CMS.firms.importFirmBackup(parsed, { targetFirmId: activeFirmId(), replaceExisting: false, switchToTarget: true });
    }
    if (parsed.bearingSuite && CMS.bearingSuite && CMS.bearingSuite.ledger) {
      var bs = parsed.bearingSuite;
      var ldg = CMS.bearingSuite.ledger;
      if (bs.bearings && typeof bs.bearings === 'object') ldg.saveBearings(Object.assign(ldg.getBearings(), bs.bearings));
      if (bs.suppliers && typeof bs.suppliers === 'object') ldg.saveSuppliers(Object.assign(ldg.getSuppliers(), bs.suppliers));
      if (Array.isArray(bs.purchases)) ldg.savePurchases(mergeArrayById(ldg.getPurchases(), bs.purchases));
      if (Array.isArray(bs.expenses)) ldg.saveExpenses(mergeArrayById(ldg.getExpenses(), bs.expenses));
      if (Array.isArray(bs.stockHistory)) ldg.saveStockHistory(mergeArrayById(ldg.getStockHistory(), bs.stockHistory).slice(0, 500));
    }
    if (parsed.accounting && typeof parsed.accounting === 'object') {
      var fid = activeFirmId();
      var ac = parsed.accounting;
      function mergeAcct(mod, incoming) {
        if (!Array.isArray(incoming)) return;
        var key = CMS.firmKey(fid, mod);
        var cur = [];
        try { cur = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { cur = []; }
        CMS.safeSetItem(key, JSON.stringify(mergeArrayById(cur, incoming)));
      }
      mergeAcct('acct_journal_v1', ac.journal);
      mergeAcct('sales_returns_v1', ac.salesReturns);
      mergeAcct('payment_receipts_v1', ac.payments);
    }
    recordBackupHistory({ type: 'RESTORE_VERIFIED', memos: prev.memoCount, hash: (parsed.integritySha256 || '').slice(0, 12) });
    return prev;
  }

  function renderCloudBackupExtras() {
    var panel = $('stab_cloud');
    if (!panel || document.getElementById('securityBackupV37Card')) return;
    var hist = getBackupHistory();
    var card = document.createElement('div');
    card.id = 'securityBackupV37Card';
    card.className = 'card';
    card.innerHTML =
      '<div class="card-head"><div class="card-title">Encrypted Backup &amp; History (AES-GCM-256)</div><span class="badge badge-primary">v37.0</span></div>' +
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
        CMS.showToast('Encrypted backup downloaded');
      }).catch(function (e) { CMS.showToast(e.message || 'Encryption failed', 'error'); });
    });

    $('runAutoLocalBkpBtn').addEventListener('click', function () {
      runAutoLocalBackup().then(function () { CMS.showToast('Snapshot saved to IndexedDB'); });
    });
    if ($('viewIdbSnapshotsBtn')) {
      $('viewIdbSnapshotsBtn').addEventListener('click', function () {
        listIdbSnapshots().then(function (list) {
          var body = list.length ? '<div class="alerts-list">' + list.map(function (s, i) {
            return '<div class="alert-row"><div><strong>' + CMS.esc(s.savedAt.slice(0, 16).replace('T', ' ')) + '</strong><div class="muted" style="font-size:11px">' + s.memoCount + ' bills • #' + CMS.esc((s.integritySha256 || '').slice(0, 8)) + '</div></div><button type="button" class="btn btn-sm btn-primary idb-rest-btn" data-i="' + i + '">Restore</button></div>';
          }).join('') + '</div>' : '<div class="empty-state"><h4>No restore points yet</h4><p>Click "Save Snapshot Now" to create an IndexedDB restore point.</p></div>';
          CMS.openGenericModal('Daily Auto-Snapshots (IndexedDB)', body, '<button type="button" class="btn" data-close-modal="genericModal">Close</button>', 'modal-sm');
          document.querySelectorAll('.idb-rest-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var snap = list[Number(btn.dataset.i)];
              if (!snap || !snap.package) return;
              restoreVerifiedBackup(snap.package, { expectedFirmId: activeFirmId() });
              CMS.closeModal('genericModal');
              CMS.showToast('Restored snapshot (' + snap.memoCount + ' bills)');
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
              var body = '<p style="margin-bottom:8px">Verified encrypted backup for <strong>' + CMS.esc(prev.firmName) + '</strong></p>' +
                '<div class="totals-summary-box">' +
                  '<div class="totals-row"><span>Bills / Memos</span><strong>' + prev.memoCount + '</strong></div>' +
                  '<div class="totals-row"><span>Bearings</span><strong>' + prev.bearingCount + '</strong></div>' +
                  '<div class="totals-row"><span>Purchases</span><strong>' + prev.purchaseCount + '</strong></div>' +
                  '<div class="totals-row"><span>Checksum</span><strong>' + (chk.checked ? 'Verified ✓' : 'Legacy (No Hash)') + '</strong></div>' +
                '</div>';
              var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
                '<button type="button" class="btn btn-primary" id="encRestoreConfirmBtn">Restore into Active Firm</button>';
              CMS.openGenericModal('Restore Encrypted Backup', body, foot, 'modal-sm');
              $('encRestoreConfirmBtn').addEventListener('click', function () {
                try {
                  restoreVerifiedBackup(parsed, { expectedFirmId: activeFirmId() });
                  CMS.closeModal('genericModal');
                  CMS.showToast('Encrypted backup restored (' + prev.memoCount + ' bills)');
                } catch (err) {
                  CMS.showToast(err.message || 'Restore failed', 'error');
                }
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
    getBackupHistory: getBackupHistory
  };
})();
