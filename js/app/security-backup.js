/* ==========================================================================
   CASH MEMO STUDIO v38.2.13 (Phase 4A-4C) — WEB CRYPTO BACKUP & RECOVERY
   AES-GCM-256 + PBKDF2 • Canonical SHA-256 • H1/H2 Safe Restore • Tombstones
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var HIST_KEY_PREFIX = 'cms_backup_history_v37_';
  var AUTO_LOCAL_PREFIX = 'cms_auto_backup_v37_';
  var ENC_MAGIC = 'CMS_ENC_V1:';
  var ENC_MAGIC_V2 = 'CMS_ENC_V2:';
  var IDB_NAME = 'cms_backups_idb_v1';
  var IDB_STORE = 'snapshots';
  var SUPPORTED_MAX_SCHEMA = 4;
  var DEFAULT_ENC_V2_ITERATIONS = 310000;
  var MODULE_TOMBSTONE_KEY_PREFIX = 'cms_mod_tombstones_v1_';
  var restoreInFlight = false;

  var ACCT_ARR_MODULES = {
    journal: 'acct_journal_v1',
    salesReturns: 'sales_returns_v1',
    payments: 'payment_receipts_v1'
  };
  var TOMBSTONE_MODULES = ['deletedTombstones', 'catalogTombstones', 'partyTombstones'];
  var FALLBACK_FIRM_MODULES = [
    'memos', 'deletedTombstones', 'catalogTombstones', 'partyTombstones', 'pendingSync', 'profile', 'driveMeta',
    'driveToken', 'gstCfg', 'designCfg', 'modeDesigns', 'catalog', 'parties', 'quoteMeta',
    'docMode', 'logo', 'signature', 'customQr', 'modeBranding', 'theme',
    'termsNote', 'qrLockDefault', 'partyPricing',
    'bearing_items_v1', 'suppliers_v1', 'purchases_v1', 'expenses_v1',
    'stock_history_v1', 'applied_tx_ids_v1', 'sale_allocations_v1',
    'acct_journal_v1', 'sales_returns_v1', 'payment_receipts_v1'
  ];

  function activeFirmId() {
    return (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
  }

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function deepSanitize(val) {
    if (Array.isArray(val)) return val.map(deepSanitize);
    if (isPlainObject(val)) {
      var out = {};
      Object.keys(val).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        out[k] = deepSanitize(val[k]);
      });
      return out;
    }
    return val;
  }

  function safeAssignMap(target, incoming) {
    var out = isPlainObject(target) ? deepSanitize(target) : {};
    if (!isPlainObject(incoming)) return out;
    Object.keys(incoming).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = deepSanitize(incoming[k]);
    });
    return out;
  }

  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    if (typeof b64 !== 'string' || !b64) throw new Error('Missing Base64 field in encrypted backup.');
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function canonicalizeForHash(val) {
    if (Array.isArray(val)) return val.map(canonicalizeForHash);
    if (isPlainObject(val)) {
      var out = {};
      Object.keys(val).sort().forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        if (val[k] === undefined) return;
        out[k] = canonicalizeForHash(val[k]);
      });
      return out;
    }
    return val;
  }

  function canonicalStringify(val) {
    return JSON.stringify(canonicalizeForHash(val));
  }

  function sha256Simple(str) {
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      });
    }
    return Promise.resolve('');
  }

  function deriveAesKey(passphrase, saltBytes, iterations) {
    var iters = Math.max(100000, Number(iterations) || 120000);
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(passphrase || '')), 'PBKDF2', false, ['deriveKey'])
      .then(function (keyMat) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: saltBytes, iterations: iters, hash: 'SHA-256' },
          keyMat,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  function encryptPayload(plainText, passphrase, opts) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error('Web Crypto API unavailable in this browser context.'));
    }
    var o = opts || {};
    var useV2 = o.format !== 'v1';
    try {
      var salt = crypto.getRandomValues(new Uint8Array(16));
      var iv = crypto.getRandomValues(new Uint8Array(12));
      var enc = new TextEncoder();
      if (!useV2) {
        return deriveAesKey(passphrase, salt, 120000).then(function (key) {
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
      var iterations = Math.max(120000, Math.min(1000000, Number(o.iterations) || DEFAULT_ENC_V2_ITERATIONS));
      var metaHeader = {
        v: 2,
        alg: 'AES-GCM-256',
        kdf: 'PBKDF2-SHA256',
        iterations: iterations,
        salt: bytesToB64(salt),
        iv: bytesToB64(iv)
      };
      var aadBytes = enc.encode(canonicalStringify(metaHeader));
      return deriveAesKey(passphrase, salt, iterations).then(function (key) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: aadBytes }, key, enc.encode(plainText)).then(function (ct) {
          return ENC_MAGIC_V2 + JSON.stringify(Object.assign({}, metaHeader, {
            ct: bytesToB64(new Uint8Array(ct))
          }));
        });
      });
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function decryptPayload(cipherText, passphrase) {
    return new Promise(function (resolve, reject) {
      try {
        if (!window.crypto || !crypto.subtle) {
          reject(new Error('Web Crypto API unavailable in this browser context.'));
          return;
        }
        var raw = String(cipherText || '').trim();
        var isV2 = raw.indexOf(ENC_MAGIC_V2) === 0;
        var isV1 = raw.indexOf(ENC_MAGIC) === 0;
        if (!isV1 && !isV2) {
          reject(new Error('Not an encrypted CMS_ENC_V1 or CMS_ENC_V2 payload.'));
          return;
        }
        var magic = isV2 ? ENC_MAGIC_V2 : ENC_MAGIC;
        var pkg;
        try {
          pkg = JSON.parse(raw.slice(magic.length));
        } catch (parseErr) {
          reject(new Error('Malformed encrypted backup JSON: ' + ((parseErr && parseErr.message) || 'invalid format')));
          return;
        }
        if (!isPlainObject(pkg) || typeof pkg.salt !== 'string' || typeof pkg.iv !== 'string' || typeof pkg.ct !== 'string') {
          reject(new Error('Encrypted backup is missing required salt/iv/ciphertext fields.'));
          return;
        }
        var salt, iv, ct;
        try {
          salt = b64ToBytes(pkg.salt);
          iv = b64ToBytes(pkg.iv);
          ct = b64ToBytes(pkg.ct);
        } catch (b64Err) {
          reject(new Error('Encrypted backup contains invalid Base64 data.'));
          return;
        }
        if (salt.length < 8 || iv.length < 12 || ct.length < 16) {
          reject(new Error('Encrypted backup cryptographic fields are truncated or invalid.'));
          return;
        }
        var iterations = isV2 ? Number(pkg.iterations || DEFAULT_ENC_V2_ITERATIONS) : 120000;
        if (isV2 && (!isFinite(iterations) || iterations < 100000 || iterations > 2000000)) {
          reject(new Error('Encrypted backup KDF iteration count is invalid.'));
          return;
        }
        var dec = new TextDecoder();
        var decParams = { name: 'AES-GCM', iv: iv };
        if (isV2) {
          var metaHeader = {
            v: pkg.v,
            alg: pkg.alg,
            kdf: pkg.kdf,
            iterations: pkg.iterations,
            salt: pkg.salt,
            iv: pkg.iv
          };
          decParams.additionalData = new TextEncoder().encode(canonicalStringify(metaHeader));
        }
        deriveAesKey(passphrase, salt, iterations).then(function (key) {
          return crypto.subtle.decrypt(decParams, key, ct);
        }).then(function (pt) {
          resolve(dec.decode(pt));
        }).catch(function (decErr) {
          reject(decErr || new Error('Wrong passphrase or corrupted encrypted backup.'));
        });
      } catch (err) {
        reject(err);
      }
    });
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

  var ARRAY_MODULES = {
    purchases_v1: 1,
    expenses_v1: 1,
    stock_history_v1: 1,
    acct_journal_v1: 1,
    sales_returns_v1: 1,
    payment_receipts_v1: 1
  };
  var STRING_MODULES = {
    pendingSync: 1,
    docMode: 1,
    logo: 1,
    signature: 1,
    customQr: 1,
    theme: 1,
    termsNote: 1,
    qrLockDefault: 1
  };

  function readRawCorruptModules(fid) {
    var mods = (CMS && Array.isArray(CMS.FIRM_MODULES)) ? CMS.FIRM_MODULES : FALLBACK_FIRM_MODULES;
    var corrupt = {};
    mods.forEach(function (mod) {
      if (STRING_MODULES[mod]) return;
      var k = CMS.firmKey(fid, mod);
      var raw = localStorage.getItem(k);
      if (!raw) return;
      try {
        var parsed = JSON.parse(raw);
        if (ARRAY_MODULES[mod]) {
          if (!Array.isArray(parsed)) corrupt[mod] = raw;
        } else {
          if (!isPlainObject(parsed)) corrupt[mod] = raw;
        }
      } catch (e) {
        corrupt[mod] = raw;
      }
    });
    return corrupt;
  }

  function writeFirmModOrThrow(fid, mod, value) {
    var key = CMS.firmKey(fid, mod);
    var ok = CMS.safeSetItem(key, JSON.stringify(value));
    if (!ok) throw new Error('Failed to write "' + mod + '" (storage full or unavailable).');
  }

  function readModuleTombstones(fid) {
    try {
      var raw = localStorage.getItem(MODULE_TOMBSTONE_KEY_PREFIX + fid);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? deepSanitize(parsed) : {};
    } catch (e) { return {}; }
  }

  function writeModuleTombstones(fid, map) {
    try {
      var clean = isPlainObject(map) ? deepSanitize(map) : {};
      return CMS.safeSetItem(MODULE_TOMBSTONE_KEY_PREFIX + fid, JSON.stringify(clean));
    } catch (e) { return false; }
  }

  function recordModuleTombstone(mod, recordId, isoTs, firmIdOverride) {
    var fid = firmIdOverride || activeFirmId();
    var m = String(mod || '').trim();
    var id = String(recordId || '').trim();
    if (!m || !id || m === '__proto__' || m === 'constructor' || m === 'prototype') return false;
    var map = readModuleTombstones(fid);
    if (!isPlainObject(map[m])) map[m] = {};
    map[m][id] = isoTs || new Date().toISOString();
    return writeModuleTombstones(fid, map);
  }

  function mergeModuleTombstones(localMap, incomingMap) {
    var out = isPlainObject(localMap) ? deepSanitize(localMap) : {};
    if (!isPlainObject(incomingMap)) return out;
    Object.keys(incomingMap).forEach(function (mod) {
      if (mod === '__proto__' || mod === 'constructor' || mod === 'prototype') return;
      var incMod = incomingMap[mod];
      if (!isPlainObject(incMod)) return;
      if (!isPlainObject(out[mod])) out[mod] = {};
      Object.keys(incMod).forEach(function (id) {
        if (id === '__proto__' || id === 'constructor' || id === 'prototype') return;
        var incIso = String(incMod[id] || '');
        var locIso = String(out[mod][id] || '');
        if (!locIso || parseRecordTs({ updatedAt: incIso }) > parseRecordTs({ updatedAt: locIso })) {
          out[mod][id] = incIso || new Date().toISOString();
        }
      });
    });
    return out;
  }

  function parseRecordTs(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    var raw = entry.updatedAt || entry.modifiedAt || entry.ts || entry.createdAt || entry.date || '';
    var t = Date.parse(String(raw));
    return isNaN(t) ? 0 : t;
  }

  function isTombstoned(tombsForMod, id, rec) {
    if (!isPlainObject(tombsForMod) || !id) return false;
    if (!Object.prototype.hasOwnProperty.call(tombsForMod, id)) return false;
    var tombTs = parseRecordTs({ updatedAt: tombsForMod[id] });
    var recTs = parseRecordTs(rec);
    // Keep deletion if tombstone is newer or equal (or if record lacks a timestamp)
    return tombTs === 0 || recTs === 0 || tombTs >= recTs;
  }

  function buildFullBackupPackage(firmIdOverride) {
    var fid = firmIdOverride || activeFirmId();
    var base = CMS.firms && CMS.firms.exportFirmBackup ? CMS.firms.exportFirmBackup(fid) : { memos: CMS.state.memos || {} };
    // Explicitly strip any runtime/secret fields so OAuth tokens or local bindings never enter snapshots
    delete base.driveToken;
    delete base.pendingSync;
    delete base.driveMeta;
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
    var modTombs = readModuleTombstones(fid);
    var pkg = Object.assign({}, base, {
      schemaVersion: SUPPORTED_MAX_SCHEMA,
      appVersion: (CMS && CMS.BUILD_VERSION) || 'v38.2.13',
      firmId: fid,
      excludedCategories: [],
      excludedRuntimeModules: ['driveToken', 'pendingSync', 'driveMeta'],
      brandingMeta: {
        hasLogo: Boolean(base.logo),
        hasSignature: Boolean(base.signature),
        hasCustomQr: Boolean(base.customQr),
        hasModeBranding: isPlainObject(base.modeBranding)
      },
      deletedTombstones: useLive && isPlainObject(CMS.state.deletedTombstones)
        ? deepSanitize(CMS.state.deletedTombstones)
        : readFirmModJson(fid, 'deletedTombstones', {}),
      catalogTombstones: useLive && isPlainObject(CMS.state.catalogTombstones)
        ? deepSanitize(CMS.state.catalogTombstones)
        : readFirmModJson(fid, 'catalogTombstones', {}),
      partyTombstones: useLive && isPlainObject(CMS.state.partyTombstones)
        ? deepSanitize(CMS.state.partyTombstones)
        : readFirmModJson(fid, 'partyTombstones', {}),
      moduleTombstones: modTombs,
      bearingSuite: suite,
      accounting: acct
    });
    // Guarantee secret/runtime exclusion even if upstream returned them
    delete pkg.driveToken;
    delete pkg.pendingSync;
    delete pkg.driveMeta;
    var legacyCanonical = JSON.stringify(pkg);
    var sortedCanonical = canonicalStringify(pkg);
    return Promise.all([sha256Simple(legacyCanonical), sha256Simple(sortedCanonical)]).then(function (hashes) {
      pkg.integritySha256 = hashes[0];
      pkg.canonicalSha256 = hashes[1];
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
    refreshBackupHistoryUI();
  }

  function getBackupHistory() {
    try {
      var list = JSON.parse(localStorage.getItem(HIST_KEY_PREFIX + activeFirmId()) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function refreshBackupHistoryUI() {
    if (typeof document === 'undefined') return;
    var countEl = $('securityBackupHistoryCount');
    var listEl = $('securityBackupHistoryList');
    if (!listEl) return;
    var hist = getBackupHistory();
    if (countEl) countEl.textContent = String(hist.length);
    listEl.innerHTML = hist.length ? hist.slice(0, 5).map(function (h) {
      return '<div class="alert-row"><span><strong>' + CMS.esc(h.type) + '</strong> • ' + CMS.esc(String(h.at || '').slice(0, 19)) + '</span><span class="mono">' + CMS.esc(h.hash || '') + '</span></div>';
    }).join('') : '<div class="muted">No backup history recorded yet.</div>';
  }

  // Zero-dependency IndexedDB snapshot engine (closes db connection on every tx completion/error/abort)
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
      req.onblocked = function () { reject(new Error('IDB open blocked by another tab')); };
    });
  }

  function closeDbSafely(db) {
    try {
      if (db && typeof db.close === 'function') db.close();
    } catch (e) {}
  }

  function withSnapshotTx(mode, fn) {
    return openSnapshotDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        var outVal;
        function finishOk(val) {
          if (settled) return;
          settled = true;
          closeDbSafely(db);
          resolve(val);
        }
        function finishErr(err) {
          if (settled) return;
          settled = true;
          closeDbSafely(db);
          reject(err || new Error('IDB transaction failed'));
        }
        try {
          var tx = db.transaction(IDB_STORE, mode);
          var store = tx.objectStore(IDB_STORE);
          var ret = fn(store, function (v) { outVal = v; });
          tx.oncomplete = function () { finishOk(ret !== undefined ? ret : outVal); };
          tx.onerror = function () { finishErr(tx.error || new Error('IDB transaction error')); };
          tx.onabort = function () { finishErr(tx.error || new Error('IDB transaction aborted')); };
        } catch (err) {
          finishErr(err);
        }
      });
    });
  }

  function saveSnapshotToIdb(entry) {
    return withSnapshotTx('readwrite', function (store, setResult) {
      store.put(entry);
      setResult(entry);
    });
  }

  function getSnapshotFromIdb(id) {
    return withSnapshotTx('readonly', function (store, setResult) {
      var req = store.get(id);
      req.onsuccess = function () { setResult(req.result || null); };
    });
  }

  function deleteIdbSnapshotsForFirm(firmId) {
    var fid = String(firmId || '').trim();
    if (!fid) return Promise.resolve(0);
    return withSnapshotTx('readwrite', function (store, setResult) {
      var req = store.getAll();
      var removed = 0;
      req.onsuccess = function () {
        (req.result || []).forEach(function (row) {
          if (row && row.firmId === fid && row.id != null) {
            store.delete(row.id);
            removed++;
          }
        });
        setResult(removed);
      };
    });
  }

  function deleteAllIdbSnapshots() {
    return withSnapshotTx('readwrite', function (store, setResult) {
      store.clear();
      setResult(true);
    });
  }

  function readAutoLocalFallbackSnapshot(fid) {
    try {
      var raw = localStorage.getItem(AUTO_LOCAL_PREFIX + fid);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.package || parsed.firmId !== fid) return null;
      parsed.type = parsed.type || 'AUTO_LOCAL';
      parsed.savedAt = parsed.savedAt || '';
      parsed.memoCount = Number(parsed.memoCount != null ? parsed.memoCount : Object.keys(parsed.package.memos || {}).length);
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function pickMoreRecoverableSnapshot(a, b) {
    var tsA = Date.parse(String((a && a.savedAt) || '')) || 0;
    var tsB = Date.parse(String((b && b.savedAt) || '')) || 0;
    if (tsB > tsA) return b;
    if (tsA > tsB) return a;
    var hashA = Boolean(a && a.integritySha256);
    var hashB = Boolean(b && b.integritySha256);
    if (hashB && !hashA) return b;
    if (hashA && !hashB) return a;
    var countA = Number((a && a.memoCount) || 0);
    var countB = Number((b && b.memoCount) || 0);
    if (countB > countA) return b;
    if (countA > countB) return a;
    return (b && b.type === 'AUTO_DAILY' && (!a || a.type !== 'AUTO_DAILY')) ? b : a;
  }

  function listIdbSnapshots(firmId) {
    var fid = firmId || activeFirmId();
    return withSnapshotTx('readonly', function (store, setResult) {
      var req = store.getAll();
      req.onsuccess = function () {
        var all = (req.result || []).filter(function (x) { return x && x.firmId === fid; });
        setResult(all);
      };
    }).catch(function () { return []; }).then(function (list) {
      var byLogicalId = {};
      var combined = [];
      (Array.isArray(list) ? list.slice() : []).forEach(function (item) {
        if (!item || !item.id) return;
        byLogicalId[item.id] = item;
        combined.push(item);
      });
      var fallback = readAutoLocalFallbackSnapshot(fid);
      if (fallback && fallback.id) {
        // Deduplicate same logical AUTO_DAILY / AUTO_LOCAL backup in UI without deleting underlying data
        if (byLogicalId[fallback.id]) {
          var winner = pickMoreRecoverableSnapshot(byLogicalId[fallback.id], fallback);
          if (winner === fallback) {
            var idx = combined.indexOf(byLogicalId[fallback.id]);
            if (idx !== -1) combined[idx] = fallback;
            byLogicalId[fallback.id] = fallback;
          }
        } else {
          combined.push(fallback);
        }
      }
      combined.sort(function (a, b) { return String(b.savedAt || '').localeCompare(String(a.savedAt || '')); });
      return combined.slice(0, 20);
    });
  }

  function createAndVerifyPreRestoreSnapshot(firmId) {
    var fid = firmId || activeFirmId();
    var rawCorrupt = readRawCorruptModules(fid);
    var corruptMods = Object.keys(rawCorrupt);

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
        hasCorruptRawData: corruptMods.length > 0,
        rawCorruptModules: corruptMods.length > 0 ? rawCorrupt : null,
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
        if (corruptMods.length > 0) {
          if (!saved.rawCorruptModules) {
            throw new Error('Pre-restore raw corrupt data preservation failed. Restore aborted.');
          }
          for (var i = 0; i < corruptMods.length; i++) {
            var m = corruptMods[i];
            if (saved.rawCorruptModules[m] !== rawCorrupt[m]) {
              throw new Error('Pre-restore raw corrupt data verification mismatch for "' + m + '". Restore aborted.');
            }
          }
        }
        return { snapshot: saved, corruptModules: corruptMods };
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
        var snapKey = AUTO_LOCAL_PREFIX + fid;
        entry.type = 'AUTO_LOCAL';
        var serialized = JSON.stringify(entry);
        if (serialized.length <= 800000) {
          var ok = CMS.safeSetItem(snapKey, serialized);
          if (!ok) throw new Error('Unable to save local fallback snapshot (storage full).');
          recordBackupHistory({ type: 'AUTO_LOCAL', memos: entry.memoCount, hash: (pkg.integritySha256 || '').slice(0, 12) });
          return pkg;
        }
        throw new Error('IndexedDB unavailable and backup exceeds 800KB localStorage fallback limit.');
      });
    });
  }

  function parseHistoryTs(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    var t = Date.parse(String(entry.ts || entry.date || ''));
    return isNaN(t) ? 0 : t;
  }

  function mergeMapByUpdatedAt(existingObj, incomingObj, tombsForMod, replaceAll) {
    var out = replaceAll ? {} : (isPlainObject(existingObj) ? deepSanitize(existingObj) : {});
    if (isPlainObject(incomingObj)) {
      Object.keys(incomingObj).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        var incVal = deepSanitize(incomingObj[k]);
        if (isTombstoned(tombsForMod, k, incVal)) return;
        if (!replaceAll && Object.prototype.hasOwnProperty.call(out, k)) {
          var curVal = out[k];
          var incTs = parseRecordTs(incVal);
          var curTs = parseRecordTs(curVal);
          if (curTs > 0 && incTs > 0 && curTs > incTs) return;
        }
        out[k] = incVal;
      });
    }
    if (!replaceAll && isPlainObject(tombsForMod)) {
      Object.keys(out).forEach(function (k) {
        if (isTombstoned(tombsForMod, k, out[k])) delete out[k];
      });
    }
    return out;
  }

  function mergeArrayById(existingArr, incomingArr, tombsForMod, replaceAll) {
    var out = [];
    var idxById = {};

    function ingest(arr, isIncoming) {
      (Array.isArray(arr) ? arr : []).forEach(function (raw) {
        if (!isPlainObject(raw)) return;
        var item = deepSanitize(raw);
        var k = item.id != null ? String(item.id).trim() : (item.txId != null ? String(item.txId).trim() : '');
        if (k && isTombstoned(tombsForMod, k, item)) return;
        if (!k) {
          out.push(item);
          return;
        }
        if (!Object.prototype.hasOwnProperty.call(idxById, k)) {
          idxById[k] = out.length;
          out.push(item);
        } else if (isIncoming) {
          var pos = idxById[k];
          var cur = out[pos];
          var incTs = parseRecordTs(item);
          var curTs = parseRecordTs(cur);
          // Fix H1: allow newer edited record to overwrite older existing record
          if (replaceAll || (incTs > 0 && (curTs === 0 || incTs > curTs))) {
            out[pos] = item;
          }
        }
      });
    }

    if (!replaceAll) ingest(existingArr, false);
    ingest(incomingArr, true);
    return out;
  }

  function mergeStockHistory(existingArr, incomingArr, limit) {
    var max = Number(limit) > 0 ? Number(limit) : 500;
    var byId = {};
    var out = [];
    var order = 0;

    function ingest(arr) {
      (Array.isArray(arr) ? arr : []).forEach(function (raw) {
        if (!isPlainObject(raw)) return;
        var item = deepSanitize(raw);
        var ts = parseHistoryTs(item);
        var rawId = item.txId != null ? String(item.txId).trim() : (item.id != null ? String(item.id).trim() : '');
        if (!rawId) {
          // Never merge unrelated empty-ID entries together
          out.push({ item: item, ts: ts, idx: order++ });
          return;
        }
        if (!Object.prototype.hasOwnProperty.call(byId, rawId)) {
          var rec = { item: item, ts: ts, idx: order++ };
          byId[rawId] = rec;
          out.push(rec);
        } else {
          // Prefer record with newer valid timestamp; ties keep existing deterministically
          var cur = byId[rawId];
          if (ts > 0 && (cur.ts === 0 || ts > cur.ts)) {
            cur.item = item;
            cur.ts = ts;
          }
        }
      });
    }

    ingest(existingArr);
    ingest(incomingArr);

    out.sort(function (a, b) {
      var aValid = a.ts > 0;
      var bValid = b.ts > 0;
      if (aValid && !bValid) return -1;
      if (!aValid && bValid) return 1;
      if (b.ts !== a.ts) return b.ts - a.ts;
      return a.idx - b.idx;
    });
    return out.slice(0, max).map(function (t) { return t.item; });
  }

  function verifyIntegrity(parsed) {
    if (!parsed || typeof parsed !== 'object') {
      return Promise.resolve({ checked: false, ok: false, error: 'Malformed backup object.' });
    }
    var hasCanonical = Boolean(parsed.canonicalSha256);
    var hasLegacy = Boolean(parsed.integritySha256);
    if (!hasCanonical && !hasLegacy) {
      return Promise.resolve({ checked: false, ok: true, mode: 'legacy_no_hash' });
    }
    var clone = Object.assign({}, parsed);
    var expectedCanonical = hasCanonical ? String(clone.canonicalSha256) : '';
    var expectedLegacy = hasLegacy ? String(clone.integritySha256) : '';
    delete clone.canonicalSha256;
    delete clone.integritySha256;

    if (hasCanonical) {
      return sha256Simple(canonicalStringify(clone)).then(function (actual) {
        if (!actual) return { checked: false, ok: true, mode: 'no_subtle' };
        return {
          checked: true,
          ok: actual === expectedCanonical,
          mode: 'canonical_sha256',
          expected: expectedCanonical,
          actual: actual
        };
      });
    }
    // Permanent legacy v4 verification fallback
    return sha256Simple(JSON.stringify(clone)).then(function (actual) {
      if (!actual) return { checked: false, ok: true, mode: 'no_subtle' };
      return {
        checked: true,
        ok: actual === expectedLegacy,
        mode: 'legacy_sha256',
        expected: expectedLegacy,
        actual: actual
      };
    });
  }

  function verifyAndPreviewBackup(parsed) {
    if (!isPlainObject(parsed)) return { valid: false, error: 'Malformed backup JSON.' };
    var sv = Number(parsed.schemaVersion || 1);
    if (!isFinite(sv) || sv < 1) return { valid: false, error: 'Invalid backup schemaVersion.' };
    if (sv > SUPPORTED_MAX_SCHEMA) {
      return {
        valid: false,
        unsupportedFutureSchema: true,
        schemaVersion: sv,
        error: 'Unsupported future backup schema v' + sv + ' (this app supports up to v' + SUPPORTED_MAX_SCHEMA + '). Please update Cash Memo Studio before restoring.'
      };
    }
    var bs = isPlainObject(parsed.bearingSuite) ? parsed.bearingSuite : {};
    var ac = isPlainObject(parsed.accounting) ? parsed.accounting : {};
    var memos = isPlainObject(parsed.memos) ? Object.keys(parsed.memos).length : 0;
    var bearings = isPlainObject(bs.bearings) ? Object.keys(bs.bearings).length : 0;
    var suppliers = isPlainObject(bs.suppliers) ? Object.keys(bs.suppliers).length : 0;
    var purchases = Array.isArray(bs.purchases) ? bs.purchases.length : 0;
    var expenses = Array.isArray(bs.expenses) ? bs.expenses.length : 0;
    var stockHistory = Array.isArray(bs.stockHistory) ? bs.stockHistory.length : 0;
    var hasAppliedTx = isPlainObject(bs.appliedTxIds);
    var hasSaleAlloc = isPlainObject(bs.saleAllocations);
    var appliedTxCount = hasAppliedTx ? Object.keys(bs.appliedTxIds).length : 0;
    var saleAllocCount = hasSaleAlloc ? Object.keys(bs.saleAllocations).length : 0;
    var journal = Array.isArray(ac.journal) ? ac.journal.length : 0;
    var salesReturns = Array.isArray(ac.salesReturns) ? ac.salesReturns.length : 0;
    var payments = Array.isArray(ac.payments) ? ac.payments.length : 0;
    var tombCount = (isPlainObject(parsed.deletedTombstones) ? Object.keys(parsed.deletedTombstones).length : 0) +
      (isPlainObject(parsed.catalogTombstones) ? Object.keys(parsed.catalogTombstones).length : 0) +
      (isPlainObject(parsed.partyTombstones) ? Object.keys(parsed.partyTombstones).length : 0);
    var hasLogo = Boolean(parsed.logo);
    var hasSignature = Boolean(parsed.signature);
    var hasCustomQr = Boolean(parsed.customQr);
    var missingBranding = [];
    if (!hasLogo) missingBranding.push('Logo');
    if (!hasSignature) missingBranding.push('Signature');
    if (!hasCustomQr) missingBranding.push('Custom QR');
    var hasInventoryActivity = (bearings > 0 || purchases > 0 || stockHistory > 0);
    var missingFifoKeys = Boolean((sv < 4 || hasInventoryActivity) && (!hasAppliedTx || !hasSaleAlloc));
    return {
      valid: true,
      schemaVersion: sv,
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
      tombstoneCount: tombCount,
      hasLogo: hasLogo,
      hasSignature: hasSignature,
      hasCustomQr: hasCustomQr,
      missingBranding: missingBranding,
      missingFifoKeys: missingFifoKeys,
      hasHash: Boolean(parsed.canonicalSha256 || parsed.integritySha256),
      hashType: parsed.canonicalSha256 ? 'canonical_sha256' : (parsed.integritySha256 ? 'legacy_sha256' : 'none')
    };
  }

  function buildPreviewHtml(prev, chkLabel) {
    var warnings = '';
    if (prev.missingFifoKeys) {
      warnings += '<div style="margin-top:8px;padding:7px 9px;border-radius:6px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);font-size:11.5px;"><strong>Warning:</strong> FIFO idempotency/allocation keys are missing from this legacy backup. Verify stock valuations after restore.</div>';
    }
    if (prev.missingBranding && prev.missingBranding.length) {
      warnings += '<div style="margin-top:6px;padding:7px 9px;border-radius:6px;background:rgba(100,116,139,0.1);border:1px solid rgba(100,116,139,0.3);font-size:11.5px;"><strong>Branding absent in snapshot:</strong> ' + CMS.esc(prev.missingBranding.join(', ')) + '</div>';
    }
    return '<p style="margin-bottom:8px">Verified backup for <strong>' + CMS.esc(prev.firmName) + '</strong> (schema v' + prev.schemaVersion + ')</p>' +
      '<div class="totals-summary-box">' +
        '<div class="totals-row"><span>Bills / Memos</span><strong>' + prev.memoCount + '</strong></div>' +
        '<div class="totals-row"><span>Bearings / Suppliers</span><strong>' + prev.bearingCount + ' / ' + prev.supplierCount + '</strong></div>' +
        '<div class="totals-row"><span>Purchases / Expenses / Stock</span><strong>' + prev.purchaseCount + ' / ' + prev.expenseCount + ' / ' + prev.stockHistoryCount + '</strong></div>' +
        '<div class="totals-row"><span>FIFO Tx / Allocations</span><strong>' + prev.appliedTxCount + ' / ' + prev.saleAllocCount + '</strong></div>' +
        '<div class="totals-row"><span>Journal / Returns / Payments</span><strong>' + prev.journalCount + ' / ' + prev.salesReturnCount + ' / ' + prev.paymentCount + '</strong></div>' +
        '<div class="totals-row"><span>Tombstones</span><strong>' + prev.tombstoneCount + '</strong></div>' +
        '<div class="totals-row"><span>Branding (Logo/Sig/QR)</span><strong>' + (prev.hasLogo ? 'Y' : '—') + ' / ' + (prev.hasSignature ? 'Y' : '—') + ' / ' + (prev.hasCustomQr ? 'Y' : '—') + '</strong></div>' +
        '<div class="totals-row"><span>Checksum</span><strong>' + CMS.esc(chkLabel) + '</strong></div>' +
      '</div>' + warnings;
  }

  function clearRestoreLock() {
    restoreInFlight = false;
    if (CMS.state) CMS.state.__restoreInProgress = false;
  }

  // Verified, non-concurrent, atomic-rollback restore
  function restoreVerifiedBackup(parsed, opts) {
    var o = opts || {};
    if (restoreInFlight || (CMS.state && CMS.state.__restoreInProgress)) {
      return Promise.reject(new Error('A backup restore is already in progress. Please wait.'));
    }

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
    restoreInFlight = true;
    if (CMS.state) CMS.state.__restoreInProgress = true;

    return verifyIntegrity(parsed).then(function (chk) {
      if (!chk.ok) throw new Error('Backup integrity checksum mismatch! File may be corrupted.');
      return createAndVerifyPreRestoreSnapshot(fid);
    }).then(function (snapResult) {
      if (activeFirmId() !== fid) {
        throw new Error('Active firm changed during restore preparation. Restore aborted.');
      }
      var corruptMods = snapResult.corruptModules || [];
      if (corruptMods.length > 0 && !o.allowOverwriteCorrupt) {
        throw new Error('Corrupt local data detected in [' + corruptMods.join(', ') + ']. Raw values preserved in PRE_RESTORE snapshot ' + snapResult.snapshot.id + '; restore aborted to prevent overwriting.');
      }

      var rawBackup = captureRawFirmLocalStorage(fid);
      var modTombKey = MODULE_TOMBSTONE_KEY_PREFIX + fid;
      rawBackup[modTombKey] = localStorage.getItem(modTombKey);
      var replaceAll = Boolean(o.replaceExisting);
      try {
        var sanitizedParsed = deepSanitize(parsed);
        var mergedModTombs = mergeModuleTombstones(
          replaceAll ? {} : readModuleTombstones(fid),
          sanitizedParsed.moduleTombstones
        );
        if (CMS.firms && CMS.firms.importFirmBackup) {
          CMS.firms.importFirmBackup(sanitizedParsed, {
            targetFirmId: fid,
            replaceExisting: replaceAll,
            replaceBranding: Boolean(replaceAll && o.replaceBranding !== false),
            switchToTarget: false,
            skipSwitch: true,
            allowDuringRestore: true
          });
        }

        if (isPlainObject(sanitizedParsed.bearingSuite)) {
          var bs = sanitizedParsed.bearingSuite;
          var ldg = (CMS.bearingSuite && CMS.bearingSuite.ledger) ? CMS.bearingSuite.ledger : null;

          if (isPlainObject(bs.bearings)) {
            var curBearings = ldg ? ldg.getBearings() : readFirmModJson(fid, 'bearing_items_v1', {});
            writeFirmModOrThrow(fid, 'bearing_items_v1', mergeMapByUpdatedAt(curBearings, bs.bearings, mergedModTombs.bearing_items_v1, replaceAll));
          }
          if (isPlainObject(bs.suppliers)) {
            var curSuppliers = ldg ? ldg.getSuppliers() : readFirmModJson(fid, 'suppliers_v1', {});
            writeFirmModOrThrow(fid, 'suppliers_v1', mergeMapByUpdatedAt(curSuppliers, bs.suppliers, mergedModTombs.suppliers_v1, replaceAll));
          }
          if (Array.isArray(bs.purchases)) {
            var curPurchases = ldg ? ldg.getPurchases() : readFirmModJson(fid, 'purchases_v1', []);
            writeFirmModOrThrow(fid, 'purchases_v1', mergeArrayById(curPurchases, bs.purchases, mergedModTombs.purchases_v1, replaceAll));
          }
          if (Array.isArray(bs.expenses)) {
            var curExpenses = ldg ? ldg.getExpenses() : readFirmModJson(fid, 'expenses_v1', []);
            writeFirmModOrThrow(fid, 'expenses_v1', mergeArrayById(curExpenses, bs.expenses, mergedModTombs.expenses_v1, replaceAll));
          }
          if (Array.isArray(bs.stockHistory)) {
            var curHist = replaceAll ? [] : (ldg ? ldg.getStockHistory() : readFirmModJson(fid, 'stock_history_v1', []));
            writeFirmModOrThrow(fid, 'stock_history_v1', mergeStockHistory(curHist, bs.stockHistory, 500));
          }
          if (isPlainObject(bs.appliedTxIds)) {
            var curTx = replaceAll ? {} : ((ldg && ldg.getTxLogIds) ? ldg.getTxLogIds() : readFirmModJson(fid, 'applied_tx_ids_v1', {}));
            writeFirmModOrThrow(fid, 'applied_tx_ids_v1', safeAssignMap(curTx, bs.appliedTxIds));
          }
          if (isPlainObject(bs.saleAllocations)) {
            var curAlloc = replaceAll ? {} : ((ldg && ldg.getSaleAllocations) ? ldg.getSaleAllocations() : readFirmModJson(fid, 'sale_allocations_v1', {}));
            writeFirmModOrThrow(fid, 'sale_allocations_v1', safeAssignMap(curAlloc, bs.saleAllocations));
          }
        }

        if (isPlainObject(sanitizedParsed.accounting)) {
          var ac = sanitizedParsed.accounting;
          Object.keys(ACCT_ARR_MODULES).forEach(function (field) {
            if (!Array.isArray(ac[field])) return;
            var mod = ACCT_ARR_MODULES[field];
            var cur = readFirmModJson(fid, mod, []);
            writeFirmModOrThrow(fid, mod, mergeArrayById(cur, ac[field], mergedModTombs[mod], replaceAll));
          });
        }

        if (Object.keys(mergedModTombs).length || replaceAll) {
          writeModuleTombstones(fid, mergedModTombs);
        }

        if (CMS.firms && CMS.firms.switchFirm) {
          CMS.firms.switchFirm(fid, { skipFlush: true, allowDuringRestore: true });
        }
        recordBackupHistory({ type: 'RESTORE_VERIFIED', memos: prev.memoCount, hash: (parsed.canonicalSha256 || parsed.integritySha256 || '').slice(0, 12) });
        return Object.assign({}, prev, { preRestoreSnapshotId: snapResult.snapshot.id });
      } catch (err) {
        rollbackRawFirmLocalStorage(rawBackup);
        if (CMS.firms && CMS.firms.switchFirm) {
          try { CMS.firms.switchFirm(fid, { skipFlush: true, allowDuringRestore: true }); } catch (e2) {}
        }
        throw new Error('Restore failed and was rolled back: ' + ((err && err.message) || err));
      }
    }).then(function (out) {
      clearRestoreLock();
      return out;
    }, function (err) {
      clearRestoreLock();
      throw err;
    });
  }

  function openRestoreConfirmModal(parsed, sourceLabel, onFailure) {
    var recover = typeof onFailure === 'function' ? onFailure : function () {};
    try {
      var prev = verifyAndPreviewBackup(parsed);
      if (!prev.valid) {
        CMS.showToast(prev.error || 'Invalid backup snapshot', 'error');
        recover();
        return;
      }
      verifyIntegrity(parsed).then(function (chk) {
        if (!chk.ok) throw new Error('Backup integrity checksum mismatch! Restore aborted.');
        var chkLabel = chk.checked ? 'Verified ✓' : 'Legacy (No Hash)';
        var body = buildPreviewHtml(prev, chkLabel);
        var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="restoreConfirmExecBtn">Restore into Active Firm</button>';
        CMS.openGenericModal(sourceLabel || 'Confirm Backup Restore', body, foot, 'modal-sm');
        $('restoreConfirmExecBtn').addEventListener('click', function () {
          var btn = $('restoreConfirmExecBtn');
          btn.disabled = true;
          restoreVerifiedBackup(parsed, { expectedFirmId: activeFirmId() }).then(function () {
            CMS.closeModal('genericModal');
            CMS.showToast('Restored backup (' + prev.memoCount + ' bills)');
          }).catch(function (err) {
            btn.disabled = false;
            recover();
            CMS.showToast((err && err.message) || 'Restore aborted', 'error');
          });
        });
      }).catch(function (err) {
        recover();
        CMS.showToast((err && err.message) || 'Backup verification failed', 'error');
      });
    } catch (syncErr) {
      recover();
      CMS.showToast((syncErr && syncErr.message) || 'Backup preview failed', 'error');
    }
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
      '<div class="muted" style="font-size:11.5px;margin-bottom:10px">Includes bills, GST, catalog, parties, party rates, bearing inventory, FIFO records, tombstones, suppliers, purchases, expenses, stock history &amp; accounting.</div>' +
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
      '<div class="muted" style="font-size:12px;margin-bottom:8px">Recent Backups (<span id="securityBackupHistoryCount">' + hist.length + '</span>):</div>' +
      '<div class="alerts-list" id="securityBackupHistoryList"></div>';
    panel.appendChild(card);
    refreshBackupHistoryUI();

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
      }).catch(function (e) { CMS.showToast((e && e.message) || 'Encryption failed', 'error'); });
    });

    $('runAutoLocalBkpBtn').addEventListener('click', function () {
      runAutoLocalBackup().then(function () {
        CMS.showToast('Snapshot saved to IndexedDB');
      }).catch(function (err) {
        CMS.showToast((err && err.message) || 'Snapshot failed', 'error');
      });
    });

    if ($('viewIdbSnapshotsBtn')) {
      $('viewIdbSnapshotsBtn').addEventListener('click', function () {
        listIdbSnapshots().then(function (list) {
          var body = list.length ? '<div class="alerts-list">' + list.map(function (s, i) {
            var label = s.type === 'PRE_RESTORE' ? ' [Pre-Restore]' : (s.type === 'AUTO_LOCAL' ? ' [Local Fallback]' : '');
            var corruptTag = s.hasCorruptRawData ? ' • Raw corrupt saved' : '';
            return '<div class="alert-row"><div><strong>' + CMS.esc(String(s.savedAt || '').slice(0, 16).replace('T', ' ')) + CMS.esc(label) + '</strong><div class="muted" style="font-size:11px">' + s.memoCount + ' bills • #' + CMS.esc((s.integritySha256 || '').slice(0, 8)) + CMS.esc(corruptTag) + '</div></div><button type="button" class="btn btn-sm btn-primary idb-rest-btn" data-i="' + i + '">Restore</button></div>';
          }).join('') + '</div>' : '<div class="empty-state"><h4>No restore points yet</h4><p>Click "Save Snapshot Now" to create a restore point.</p></div>';
          CMS.openGenericModal('Local Restore Points', body, '<button type="button" class="btn" data-close-modal="genericModal">Close</button>', 'modal-sm');
          document.querySelectorAll('.idb-rest-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var snap = list[Number(btn.dataset.i)];
              if (!snap || !snap.package) return;
              var allBtns = document.querySelectorAll('.idb-rest-btn');
              allBtns.forEach(function (b) { b.disabled = true; });
              openRestoreConfirmModal(snap.package, 'Restore Local Snapshot', function () {
                allBtns.forEach(function (b) { b.disabled = false; });
              });
            });
          });
        }).catch(function (err) {
          CMS.showToast((err && err.message) || 'Could not load restore points', 'error');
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
        reader.onerror = function () {
          CMS.showToast('Failed to read encrypted backup file', 'error');
          $('importEncryptedBkpInput').value = '';
        };
        reader.onload = function () {
          decryptPayload(reader.result, pass).then(function (plain) {
            var parsed = JSON.parse(plain);
            openRestoreConfirmModal(parsed, 'Restore Encrypted Backup');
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
      if (!restoreInFlight && Object.keys(CMS.state.memos || {}).length > 0) {
        runAutoLocalBackup().catch(function () {});
      }
    }, 1500);
  });

  CMS.securitySuite = {
    SUPPORTED_MAX_SCHEMA: SUPPORTED_MAX_SCHEMA,
    canonicalStringify: canonicalStringify,
    encryptPayload: encryptPayload,
    decryptPayload: decryptPayload,
    buildFullBackupPackage: buildFullBackupPackage,
    verifyAndPreviewBackup: verifyAndPreviewBackup,
    verifyIntegrity: verifyIntegrity,
    restoreVerifiedBackup: restoreVerifiedBackup,
    openRestoreConfirmModal: openRestoreConfirmModal,
    mergeArrayById: mergeArrayById,
    mergeMapByUpdatedAt: mergeMapByUpdatedAt,
    mergeStockHistory: mergeStockHistory,
    recordModuleTombstone: recordModuleTombstone,
    readModuleTombstones: readModuleTombstones,
    runAutoLocalBackup: runAutoLocalBackup,
    listIdbSnapshots: listIdbSnapshots,
    deleteIdbSnapshotsForFirm: deleteIdbSnapshotsForFirm,
    deleteAllIdbSnapshots: deleteAllIdbSnapshots,
    getBackupHistory: getBackupHistory,
    refreshBackupHistoryUI: refreshBackupHistoryUI
  };
})();
