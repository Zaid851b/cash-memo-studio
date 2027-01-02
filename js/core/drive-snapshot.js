/* ==========================================================================
   CASH MEMO STUDIO v38.2.13 (Phase 4A-4C-2/3/4) — DRIVE COMPANION SNAPSHOT
   Full 30/33 Business Module Backup • Option C Encryption • Optimistic Locking
   Cross-Tab Lock • 3-5 Verified Retention • Reinstall Recovery UX
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var SNAP_APP_KEY = 'cash-memo-studio';
  var SNAP_TYPE = 'firm_snapshot';
  var DEVICE_ID_KEY = 'cms_snapshot_device_id_v1';
  var LOCK_KEY_PREFIX = 'cms_snapshot_lock_v1_';
  var PENDING_SNAP_PREFIX = 'cms_pending_snapshot_sync_v1_';
  var ENC_MODE_PREFIX = 'cms_snapshot_enc_mode_v1_';
  var RETENTION_MIN = 3;
  var RETENTION_MAX = 5;
  var LOCK_TTL_MS = 25000;
  var DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
  var DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
  var snapshotUploadInFlight = false;

  function activeFirmId() {
    return (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
  }

  function isRestoreInProgress() {
    return Boolean(CMS && CMS.state && CMS.state.__restoreInProgress);
  }

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function getClientDeviceId() {
    try {
      var id = localStorage.getItem(DEVICE_ID_KEY);
      if (id && /^[a-zA-Z0-9_-]{8,48}$/.test(id)) return id;
      var gen = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(DEVICE_ID_KEY, gen);
      return gen;
    } catch (e) {
      return 'dev_ephemeral';
    }
  }

  function getEncryptionMode(firmId) {
    try {
      var m = localStorage.getItem(ENC_MODE_PREFIX + (firmId || activeFirmId()));
      return m === 'encrypted' ? 'encrypted' : 'standard';
    } catch (e) { return 'standard'; }
  }

  function setEncryptionMode(mode, firmId) {
    var val = mode === 'encrypted' ? 'encrypted' : 'standard';
    try {
      localStorage.setItem(ENC_MODE_PREFIX + (firmId || activeFirmId()), val);
    } catch (e) {}
    return val;
  }

  function getPendingFlag(firmId) {
    try { return localStorage.getItem(PENDING_SNAP_PREFIX + (firmId || activeFirmId())) === '1'; } catch (e) { return false; }
  }

  function setPendingFlag(flag, firmId) {
    var fid = firmId || activeFirmId();
    try {
      if (flag) localStorage.setItem(PENDING_SNAP_PREFIX + fid, '1');
      else localStorage.removeItem(PENDING_SNAP_PREFIX + fid);
    } catch (e) {}
  }

  function getSnapshotFilename(firmId, encrypted) {
    var cleanFid = String(firmId || activeFirmId()).replace(/[^a-zA-Z0-9_-]/g, '_');
    return 'Cash_Memo_Studio_Snapshot_' + cleanFid + (encrypted ? '.cmsenc' : '.json');
  }

  function readFirmDriveMeta(firmId) {
    var fid = firmId || activeFirmId();
    if (fid === activeFirmId() && CMS.state && isPlainObject(CMS.state.driveMeta)) {
      return CMS.state.driveMeta;
    }
    try {
      var raw = localStorage.getItem(CMS.firmKey(fid, 'driveMeta'));
      var parsed = raw ? JSON.parse(raw) : {};
      return isPlainObject(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }

  function writeFirmDriveMeta(firmId, patch) {
    var fid = firmId || activeFirmId();
    if (fid === activeFirmId() && CMS.state && isPlainObject(CMS.state.driveMeta)) {
      Object.assign(CMS.state.driveMeta, patch);
      if (CMS.saveDriveMeta) CMS.saveDriveMeta();
      else if (CMS.saveProfile) CMS.saveProfile({ touchUpdatedAt: false });
      return;
    }
    try {
      var cur = readFirmDriveMeta(fid);
      CMS.safeSetItem(CMS.firmKey(fid, 'driveMeta'), JSON.stringify(Object.assign({}, cur, patch)));
    } catch (e) {}
  }

  function byteLengthUtf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  function safeQueryValue(val) {
    return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  function driveFetch(url, options) {
    if (!CMS.drive || typeof CMS.drive.authorizedFetch !== 'function') {
      return Promise.reject(new Error('Google Drive engine is unavailable.'));
    }
    return CMS.drive.authorizedFetch(url, options).catch(function (err) {
      if (err && (err.status === 403 || err.status === 507)) {
        var msg = String(err.message || '').toLowerCase();
        if (err.status === 507 || msg.indexOf('storage') !== -1 || msg.indexOf('quota') !== -1) {
          var qErr = new Error('Google Drive storage quota exceeded. Local data is safe; free space in Drive and retry.');
          qErr.code = 'DRIVE_QUOTA_EXCEEDED';
          qErr.status = err.status;
          throw qErr;
        }
      }
      throw err;
    });
  }

  // Cross-tab lock using Web Locks API when available, with localStorage lease fallback
  function withCrossTabLock(firmId, fn) {
    var lockName = 'cms_drive_snapshot_' + String(firmId || activeFirmId());
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(lockName, { ifAvailable: true }, function (lock) {
        if (!lock) {
          return Promise.reject(new Error('Another tab is currently syncing this firm snapshot. Please wait and retry.'));
        }
        return Promise.resolve().then(fn);
      });
    }
    var key = LOCK_KEY_PREFIX + firmId;
    var owner = getClientDeviceId() + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    try {
      var raw = localStorage.getItem(key);
      if (raw) {
        var existing = JSON.parse(raw);
        if (existing && existing.exp && Date.now() < existing.exp && existing.owner !== owner) {
          return Promise.reject(new Error('Another tab is currently syncing this firm snapshot. Please wait and retry.'));
        }
      }
      localStorage.setItem(key, JSON.stringify({ owner: owner, exp: Date.now() + LOCK_TTL_MS }));
    } catch (e) {}
    return Promise.resolve().then(fn).finally(function () {
      try {
        var cur = JSON.parse(localStorage.getItem(key) || 'null');
        if (cur && cur.owner === owner) localStorage.removeItem(key);
      } catch (e) {}
    });
  }

  function buildMultipartBody(metadata, contentText, contentMime) {
    var boundary = 'cms_snap_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    var body =
      '--' + boundary + '\r\n' +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) + '\r\n' +
      '--' + boundary + '\r\n' +
      'Content-Type: ' + contentMime + '\r\n\r\n' +
      contentText + '\r\n' +
      '--' + boundary + '--';
    return { body: body, contentType: 'multipart/related; boundary=' + boundary };
  }

  function buildAppProperties(fid, pkg, encrypted, sheetId, revSeq) {
    // Strictly NO passwords, passphrases, or OAuth tokens in Drive appProperties
    var props = {
      cmsApp: SNAP_APP_KEY,
      cmsType: SNAP_TYPE,
      firmId: String(fid).slice(0, 64),
      schemaVersion: String((pkg && pkg.schemaVersion) || 4),
      sheetId: String(sheetId || '').slice(0, 64),
      encrypted: encrypted ? '1' : '0',
      appVersion: String((CMS && CMS.BUILD_VERSION) || 'v38.2.13').slice(0, 48),
      clientDeviceId: String(getClientDeviceId()).slice(0, 48),
      revSeq: String(Number(revSeq) || 1)
    };
    return props;
  }

  function sortFilesByNewest(files) {
    return (Array.isArray(files) ? files.slice() : []).sort(function (a, b) {
      var ta = Date.parse(String((a && a.modifiedTime) || '')) || 0;
      var tb = Date.parse(String((b && b.modifiedTime) || '')) || 0;
      if (tb !== ta) return tb - ta;
      var ra = Number((a && a.appProperties && a.appProperties.revSeq) || 0);
      var rb = Number((b && b.appProperties && b.appProperties.revSeq) || 0);
      return rb - ra;
    });
  }

  function discoverFirmSnapshots(firmId) {
    var fid = firmId || activeFirmId();
    var q = encodeURIComponent(
      "appProperties has { key='cmsType' and value='" + SNAP_TYPE + "' } and " +
      "appProperties has { key='firmId' and value='" + safeQueryValue(fid) + "' } and trashed = false"
    );
    var fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,headRevisionId,size,md5Checksum,appProperties)');
    return driveFetch(DRIVE_API_BASE + '/files?q=' + q + '&fields=' + fields + '&pageSize=50')
      .then(function (res) {
        var files = sortFilesByNewest((res && res.files) || []);
        return {
          firmId: fid,
          files: files,
          primary: files.length ? files[0] : null,
          hasDuplicates: files.length > 1,
          duplicateCount: Math.max(0, files.length - 1)
        };
      });
  }

  function discoverAllSnapshots() {
    var q = encodeURIComponent(
      "appProperties has { key='cmsApp' and value='" + SNAP_APP_KEY + "' } and " +
      "appProperties has { key='cmsType' and value='" + SNAP_TYPE + "' } and trashed = false"
    );
    var fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,headRevisionId,size,md5Checksum,appProperties)');
    return driveFetch(DRIVE_API_BASE + '/files?q=' + q + '&fields=' + fields + '&pageSize=100')
      .then(function (res) {
        return sortFilesByNewest((res && res.files) || []);
      });
  }

  function fetchFileMetadata(fileId) {
    var fields = encodeURIComponent('id,name,mimeType,modifiedTime,headRevisionId,size,md5Checksum,trashed,appProperties');
    return driveFetch(DRIVE_API_BASE + '/files/' + encodeURIComponent(fileId) + '?fields=' + fields);
  }

  function pinRecentRevisions(fileId, maxKeep) {
    var keep = Math.max(RETENTION_MIN, Math.min(RETENTION_MAX, Number(maxKeep) || RETENTION_MAX));
    return driveFetch(DRIVE_API_BASE + '/files/' + encodeURIComponent(fileId) + '/revisions?fields=revisions(id,modifiedTime,keepForever,size)&pageSize=50')
      .then(function (res) {
        var revs = (res && Array.isArray(res.revisions)) ? res.revisions.slice() : [];
        if (revs.length <= 1) return { pinned: 0, total: revs.length };
        revs.sort(function (a, b) {
          return (Date.parse(String(b.modifiedTime || '')) || 0) - (Date.parse(String(a.modifiedTime || '')) || 0);
        });
        var toPin = revs.slice(0, keep).filter(function (r) { return r && r.id && !r.keepForever; });
        var chain = Promise.resolve(0);
        toPin.forEach(function (r) {
          chain = chain.then(function (count) {
            return driveFetch(DRIVE_API_BASE + '/files/' + encodeURIComponent(fileId) + '/revisions/' + encodeURIComponent(r.id), {
              method: 'PATCH',
              body: JSON.stringify({ keepForever: true })
            }).then(function () { return count + 1; }).catch(function () { return count; });
          });
        });
        return chain.then(function (pinned) { return { pinned: pinned, total: revs.length }; });
      })
      .catch(function () { return { pinned: 0, total: 0 }; });
  }

  function pruneOldSnapshotFiles(firmId, opts) {
    var o = opts || {};
    if (o.hasConflict) {
      return Promise.resolve({ pruned: 0, reason: 'unresolved_conflict' });
    }
    if (o.confirmed !== true && o.allowAutoPrune !== true) {
      return Promise.resolve({ pruned: 0, reason: 'not_authorized' });
    }
    var keepCount = Math.max(RETENTION_MIN, Math.min(RETENTION_MAX, Number(o.keepCount) || RETENTION_MAX));
    return discoverFirmSnapshots(firmId).then(function (disc) {
      if (!disc || disc.files.length <= keepCount) {
        return { pruned: 0, kept: (disc && disc.files.length) || 0 };
      }
      // Never delete unless the newest verified copy is confirmed present & keepCount >= RETENTION_MIN
      var candidates = disc.files.slice(keepCount);
      var pruned = 0;
      var chain = Promise.resolve();
      candidates.forEach(function (f) {
        if (!f || !f.id || (o.protectFileId && f.id === o.protectFileId)) return;
        chain = chain.then(function () {
          return driveFetch(DRIVE_API_BASE + '/files/' + encodeURIComponent(f.id), {
            method: 'PATCH',
            body: JSON.stringify({ trashed: true })
          }).then(function () { pruned++; }).catch(function () {});
        });
      });
      return chain.then(function () {
        return { pruned: pruned, kept: disc.files.length - pruned };
      });
    });
  }

  function uploadSnapshot(opts) {
    var o = opts || {};
    if (isRestoreInProgress()) {
      return Promise.reject(new Error('Snapshot upload paused while a backup restore is in progress.'));
    }
    if (snapshotUploadInFlight) {
      return Promise.reject(new Error('A snapshot upload is already in progress.'));
    }
    var syncFirmId = o.firmId || activeFirmId();
    var mode = (o.mode === 'encrypted' || o.mode === 'standard') ? o.mode : getEncryptionMode(syncFirmId);
    var useEncryption = mode === 'encrypted';
    var passphrase = useEncryption ? String(o.passphrase || '') : '';
    if (useEncryption && passphrase.length < 6) {
      return Promise.reject(new Error('Encrypted cloud snapshot requires a passphrase (minimum 6 characters).'));
    }

    snapshotUploadInFlight = true;
    setPendingFlag(true, syncFirmId);

    return withCrossTabLock(syncFirmId, function () {
      return CMS.drive.ensureConnectedToken({ forcePicker: false }).then(function (ok) {
        if (!ok) throw new Error('Google Drive is not connected.');
        if (isRestoreInProgress()) throw new Error('Snapshot upload aborted because a backup restore started.');
        return discoverFirmSnapshots(syncFirmId);
      }).then(function (disc) {
        var dm = readFirmDriveMeta(syncFirmId);
        var targetFile = disc.primary || null;
        var hasUnresolvedDuplicates = Boolean(disc.hasDuplicates);

        // Optimistic concurrency guard: never blindly overwrite newer remote data
        if (targetFile && !o.forceOverwrite) {
          var remoteModMs = Date.parse(String(targetFile.modifiedTime || '')) || 0;
          var localSeenMs = Date.parse(String(dm.lastSnapshotModifiedTime || '')) || 0;
          var remoteRev = String(targetFile.headRevisionId || '');
          var localRev = String(dm.lastSnapshotRevisionId || '');
          if (localSeenMs > 0 && remoteModMs > localSeenMs) {
            var cErr = new Error('Conflict: a newer cloud snapshot exists (' + targetFile.modifiedTime + '). Restore or review before overwriting.');
            cErr.code = 'CONFLICT_NEWER_REMOTE';
            cErr.remoteFile = targetFile;
            throw cErr;
          }
          if (localRev && remoteRev && remoteRev !== localRev) {
            var rErr = new Error('Conflict: cloud snapshot revision changed on another device. Pull/review before overwriting.');
            rErr.code = 'CONFLICT_REVISION_MISMATCH';
            rErr.remoteFile = targetFile;
            throw rErr;
          }
        }

        return CMS.securitySuite.buildFullBackupPackage(syncFirmId).then(function (pkg) {
          var rawJson = JSON.stringify(pkg);
          var prepContent = useEncryption
            ? CMS.securitySuite.encryptPayload(rawJson, passphrase)
            : Promise.resolve(rawJson);

          return prepContent.then(function (payloadText) {
            // Immediately drop reference to passphrase in memory
            passphrase = '';
            var expectedBytes = byteLengthUtf8(payloadText);
            var prevRevSeq = Number((targetFile && targetFile.appProperties && targetFile.appProperties.revSeq) || dm.snapshotRevSeq || 0);
            var nextRevSeq = prevRevSeq + 1;
            var fileName = getSnapshotFilename(syncFirmId, useEncryption);
            var mime = useEncryption ? 'application/octet-stream' : 'application/json';
            var metadata = {
              name: fileName,
              mimeType: mime,
              appProperties: buildAppProperties(syncFirmId, pkg, useEncryption, dm.spreadsheetId || '', nextRevSeq)
            };
            var mp = buildMultipartBody(metadata, payloadText, mime);
            var fields = encodeURIComponent('id,name,mimeType,modifiedTime,headRevisionId,size,md5Checksum,appProperties');
            var url = targetFile
              ? (DRIVE_UPLOAD_BASE + '/files/' + encodeURIComponent(targetFile.id) + '?uploadType=multipart&fields=' + fields)
              : (DRIVE_UPLOAD_BASE + '/files?uploadType=multipart&fields=' + fields);
            var method = targetFile ? 'PATCH' : 'POST';

            return driveFetch(url, {
              method: method,
              headers: { 'Content-Type': mp.contentType },
              body: mp.body
            }).then(function (uploaded) {
              if (!uploaded || !uploaded.id) {
                throw new Error('Drive snapshot upload did not return a valid file ID.');
              }
              if (uploaded.size != null && Number(uploaded.size) !== expectedBytes) {
                throw new Error('Uploaded snapshot size mismatch (expected ' + expectedBytes + ', got ' + uploaded.size + ').');
              }
              if (uploaded.md5Checksum && !/^[a-f0-9]{32}$/i.test(String(uploaded.md5Checksum))) {
                throw new Error('Uploaded snapshot returned an invalid checksum.');
              }

              writeFirmDriveMeta(syncFirmId, {
                snapshotFileId: uploaded.id,
                snapshotFileName: uploaded.name || fileName,
                snapshotEncrypted: useEncryption,
                snapshotSchemaVersion: pkg.schemaVersion,
                snapshotRevSeq: nextRevSeq,
                lastSnapshotModifiedTime: uploaded.modifiedTime || new Date().toISOString(),
                lastSnapshotRevisionId: uploaded.headRevisionId || '',
                lastSnapshotSha256: pkg.canonicalSha256 || pkg.integritySha256 || '',
                lastSnapshotSize: Number(uploaded.size || expectedBytes)
              });
              setPendingFlag(false, syncFirmId);

              return pinRecentRevisions(uploaded.id, RETENTION_MAX).then(function (revInfo) {
                return {
                  ok: true,
                  file: uploaded,
                  firmId: syncFirmId,
                  encrypted: useEncryption,
                  sizeBytes: expectedBytes,
                  schemaVersion: pkg.schemaVersion,
                  hasDuplicates: hasUnresolvedDuplicates,
                  duplicateCount: disc.duplicateCount,
                  revisionsPinned: revInfo.pinned
                };
              });
            });
          });
        });
      });
    }).finally(function () {
      passphrase = '';
      snapshotUploadInFlight = false;
      refreshSnapshotStatusUI();
    });
  }

  function downloadSnapshotRaw(fileId) {
    if (!fileId) return Promise.reject(new Error('Missing snapshot file ID.'));
    return CMS.drive.ensureConnectedToken({ forcePicker: false }).then(function (ok) {
      if (!ok) throw new Error('Google Drive is not connected.');
      return driveFetch(DRIVE_API_BASE + '/files/' + encodeURIComponent(fileId) + '?alt=media', {
        headers: { 'Content-Type': 'text/plain' }
      });
    }).then(function (data) {
      if (typeof data === 'string') return data;
      if (data && typeof data.raw === 'string') return data.raw;
      if (isPlainObject(data)) return JSON.stringify(data);
      throw new Error('Empty or unreadable Drive snapshot response.');
    });
  }

  function parseAndVerifyDownloadedSnapshot(rawText, passphrase) {
    var trimmed = String(rawText || '').trim();
    var isEnc = trimmed.indexOf('CMS_ENC_V1:') === 0 || trimmed.indexOf('CMS_ENC_V2:') === 0;
    var plainPromise = isEnc
      ? (passphrase ? CMS.securitySuite.decryptPayload(trimmed, passphrase) : Promise.reject(Object.assign(new Error('Passphrase required to decrypt this snapshot.'), { code: 'PASSPHRASE_REQUIRED' })))
      : Promise.resolve(trimmed);

    return plainPromise.then(function (plain) {
      var parsed;
      try { parsed = JSON.parse(plain); } catch (e) { throw new Error('Downloaded cloud snapshot is corrupt or invalid JSON.'); }
      var prev = CMS.securitySuite.verifyAndPreviewBackup(parsed);
      if (!prev.valid) {
        throw new Error(prev.error || 'Cloud snapshot failed validation.');
      }
      return CMS.securitySuite.verifyIntegrity(parsed).then(function (chk) {
        if (!chk.ok) {
          throw new Error('Cloud snapshot integrity checksum mismatch! Restore aborted.');
        }
        return { parsed: parsed, preview: prev, integrity: chk, encrypted: isEnc };
      });
    });
  }

  function restoreSnapshotWithModal(fileMeta, allowCrossFirm) {
    if (!fileMeta || !fileMeta.id) return Promise.reject(new Error('Invalid snapshot selection.'));
    var isEncMeta = Boolean((fileMeta.appProperties && fileMeta.appProperties.encrypted === '1') || /\.cmsenc$/i.test(fileMeta.name || ''));

    function runDownloadAndConfirm(passphrase) {
      return downloadSnapshotRaw(fileMeta.id).then(function (raw) {
        return parseAndVerifyDownloadedSnapshot(raw, passphrase);
      }).then(function (res) {
        passphrase = '';
        var prev = res.preview;
        var chkLabel = res.integrity.checked ? ('Verified (' + res.integrity.mode + ')') : 'Legacy (No Hash)';
        var warnings = '';
        if (prev.firmId && prev.firmId !== activeFirmId()) {
          warnings += '<div style="margin-top:8px;padding:7px 9px;border-radius:6px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);font-size:11.5px;"><strong>Cross-Firm Warning:</strong> This snapshot belongs to <code>' + CMS.esc(prev.firmId) + '</code>, not the active firm (<code>' + CMS.esc(activeFirmId()) + '</code>). Only proceed if recovering into a blank/matching slot.</div>';
        }
        if (prev.missingFifoKeys) {
          warnings += '<div style="margin-top:8px;padding:7px 9px;border-radius:6px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);font-size:11.5px;"><strong>FIFO Warning:</strong> Missing appliedTxIds / saleAllocations in legacy snapshot.</div>';
        }
        if (prev.missingBranding && prev.missingBranding.length) {
          warnings += '<div style="margin-top:6px;padding:7px 9px;border-radius:6px;background:rgba(100,116,139,0.12);border:1px solid rgba(100,116,139,0.3);font-size:11.5px;"><strong>Branding absent in snapshot:</strong> ' + CMS.esc(prev.missingBranding.join(', ')) + '</div>';
        }
        var body =
          '<p style="margin-bottom:8px">Cloud snapshot: <strong>' + CMS.esc(prev.firmName) + '</strong></p>' +
          '<div class="muted" style="font-size:11px;margin-bottom:8px">Firm ID: <code>' + CMS.esc(prev.firmId || 'unknown') + '</code> • Date: ' + CMS.esc(String(fileMeta.modifiedTime || prev.exportedAt || '').slice(0, 19).replace('T', ' ')) + ' • Schema v' + prev.schemaVersion + (res.encrypted ? ' • Encrypted' : ' • Standard JSON') + '</div>' +
          '<div class="totals-summary-box">' +
            '<div class="totals-row"><span>Bills / Memos</span><strong>' + prev.memoCount + '</strong></div>' +
            '<div class="totals-row"><span>Bearings / Suppliers</span><strong>' + prev.bearingCount + ' / ' + prev.supplierCount + '</strong></div>' +
            '<div class="totals-row"><span>Purchases / Expenses / Stock</span><strong>' + prev.purchaseCount + ' / ' + prev.expenseCount + ' / ' + prev.stockHistoryCount + '</strong></div>' +
            '<div class="totals-row"><span>FIFO Tx / Allocations</span><strong>' + prev.appliedTxCount + ' / ' + prev.saleAllocCount + '</strong></div>' +
            '<div class="totals-row"><span>Journal / Returns / Payments</span><strong>' + prev.journalCount + ' / ' + prev.salesReturnCount + ' / ' + prev.paymentCount + '</strong></div>' +
            '<div class="totals-row"><span>Branding (Logo / Sig / QR)</span><strong>' + (prev.hasLogo ? 'Yes' : 'No') + ' / ' + (prev.hasSignature ? 'Yes' : 'No') + ' / ' + (prev.hasCustomQr ? 'Yes' : 'No') + '</strong></div>' +
            '<div class="totals-row"><span>Integrity</span><strong>' + CMS.esc(chkLabel) + '</strong></div>' +
          '</div>' +
          '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:12px;">' +
            '<input type="checkbox" id="snapAuthReplaceChk" checked>' +
            '<span><strong>Authoritative full replace</strong> (prevents deleted Bearing/Accounting items from resurrecting and updates missing branding). A verified <code>PRE_RESTORE</code> snapshot is saved first.</span>' +
          '</label>' + warnings;
        var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="snapRestoreExecBtn">Restore into Active Firm</button>';
        CMS.openGenericModal('Restore Full Cloud Snapshot', body, foot, 'modal-sm');
        if ($('snapRestoreExecBtn')) {
          $('snapRestoreExecBtn').addEventListener('click', function () {
            var btn = $('snapRestoreExecBtn');
            var replaceAll = Boolean($('snapAuthReplaceChk') && $('snapAuthReplaceChk').checked);
            btn.disabled = true;
            CMS.securitySuite.restoreVerifiedBackup(res.parsed, {
              expectedFirmId: activeFirmId(),
              allowCrossFirm: Boolean(allowCrossFirm),
              replaceExisting: replaceAll,
              replaceBranding: replaceAll
            }).then(function () {
              writeFirmDriveMeta(activeFirmId(), {
                snapshotFileId: fileMeta.id,
                lastSnapshotModifiedTime: fileMeta.modifiedTime || '',
                lastSnapshotRevisionId: fileMeta.headRevisionId || ''
              });
              CMS.closeModal('genericModal');
              if (CMS.applyProfileToUI) CMS.applyProfileToUI();
              if (CMS.khata) CMS.khata.render();
              if (CMS.refreshDashboard) CMS.refreshDashboard();
              CMS.showToast('Restored full cloud snapshot (' + prev.memoCount + ' bills)');
            }).catch(function (err) {
              btn.disabled = false;
              CMS.showToast((err && err.message) || 'Restore aborted', 'error');
            });
          });
        }
        return res;
      });
    }

    if (isEncMeta && typeof CMS.openGenericModal === 'function') {
      var pBody = '<p class="muted" style="font-size:12px;margin-bottom:8px">This cloud snapshot is AES-256-GCM encrypted. Enter your passphrase to decrypt and preview (never stored).</p>' +
        '<div class="field"><label for="snapDecryptPassInput">Snapshot Passphrase</label><input id="snapDecryptPassInput" type="password" placeholder="Enter passphrase" autocomplete="off"></div>';
      var pFoot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
        '<button type="button" class="btn btn-primary" id="snapDecryptGoBtn">Decrypt &amp; Preview</button>';
      CMS.openGenericModal('Decrypt Cloud Snapshot', pBody, pFoot, 'modal-sm');
      if ($('snapDecryptGoBtn')) {
        $('snapDecryptGoBtn').addEventListener('click', function () {
          var pw = ($('snapDecryptPassInput') && $('snapDecryptPassInput').value) || '';
          if ($('snapDecryptPassInput')) $('snapDecryptPassInput').value = '';
          if (!pw) { CMS.showToast('Enter snapshot passphrase', 'error'); return; }
          runDownloadAndConfirm(pw).catch(function (err) {
            CMS.showToast((err && err.message) || 'Wrong passphrase or corrupt snapshot', 'error');
          });
        });
      }
      return Promise.resolve(true);
    }
    return runDownloadAndConfirm('');
  }

  function refreshSnapshotStatusUI() {
    if (typeof document === 'undefined') return;
    var el = $('driveSnapshotStatusText');
    if (!el) return;
    var fid = activeFirmId();
    var dm = readFirmDriveMeta(fid);
    var mode = getEncryptionMode(fid);
    var pending = getPendingFlag(fid) ? ' • Pending upload' : '';
    var last = dm.lastSnapshotModifiedTime
      ? new Date(dm.lastSnapshotModifiedTime).toLocaleString('en-IN')
      : 'Not uploaded yet';
    var encLbl = mode === 'encrypted' ? 'Encrypted (.cmsenc)' : 'Standard (JSON)';
    el.textContent = 'Mode: ' + encLbl + ' • Last snapshot: ' + last + pending;
    var stdRadio = $('snapModeStandard');
    var encRadio = $('snapModeEncrypted');
    var passRow = $('snapPassphraseRow');
    if (stdRadio) stdRadio.checked = (mode === 'standard');
    if (encRadio) encRadio.checked = (mode === 'encrypted');
    if (passRow) passRow.hidden = (mode !== 'encrypted');
    var upBtn = $('uploadFullSnapshotBtn');
    if (upBtn) {
      var counts = (CMS.drive && typeof CMS.drive.getRowCounts === 'function') ? CMS.drive.getRowCounts(fid) : null;
      var blockEmptyUpload = Boolean(counts && counts.localActiveRows === 0 && counts.remoteDataRows > 0);
      upBtn.disabled = blockEmptyUpload;
      upBtn.hidden = blockEmptyUpload;
    }
  }

  function renderSnapshotCard() {
    if (typeof document === 'undefined') return;
    var panel = $('stab_cloud');
    if (!panel || document.getElementById('driveSnapshotV4C4Card')) return;
    var card = document.createElement('div');
    card.id = 'driveSnapshotV4C4Card';
    card.className = 'card';
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">Full Cloud Snapshot (All 30 Modules)</div><div class="muted" style="font-size:12px;margin-top:2px">Backs up Bearing Inventory, FIFO, Accounting, Tombstones &amp; Branding alongside Google Sheets</div></div><span class="badge badge-primary">Schema v4</span></div>' +
      '<div id="driveSnapshotStatusText" class="muted" style="font-size:11.5px;margin-bottom:10px"></div>' +
      '<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:8px;font-size:12.5px;">' +
        '<label style="display:flex;gap:6px;align-items:center;"><input type="radio" name="cmsSnapMode" id="snapModeStandard" value="standard"> Standard (JSON — Google Drive security)</label>' +
        '<label style="display:flex;gap:6px;align-items:center;"><input type="radio" name="cmsSnapMode" id="snapModeEncrypted" value="encrypted"> Encrypted (.cmsenc — AES-256-GCM)</label>' +
      '</div>' +
      '<div id="snapModeNotice" class="muted" style="font-size:11px;margin-bottom:8px;padding:7px 9px;border-radius:6px;border:1px solid var(--border);">' +
        '<strong>Standard:</strong> Readable by anyone with access to your Google Drive. <strong>Encrypted:</strong> Zero-knowledge — if you forget your passphrase, cloud snapshot recovery is impossible. Passphrases are never stored.' +
      '</div>' +
      '<div class="field" id="snapPassphraseRow" hidden style="margin-bottom:10px"><label for="snapUploadPassInput">Snapshot Passphrase (Min 6 chars — Never stored)</label><input id="snapUploadPassInput" type="password" placeholder="Enter passphrase for this upload" autocomplete="new-password"></div>' +
      '<div class="grid-2" style="margin-bottom:8px">' +
        '<button type="button" class="btn btn-primary" id="uploadFullSnapshotBtn">Upload Full Snapshot</button>' +
        '<button type="button" class="btn" id="restoreFullSnapshotBtn">Restore Cloud Snapshot</button>' +
      '</div>' +
      '<button type="button" class="btn btn-full" id="discoverAllSnapshotsBtn">Discover All Firm Snapshots (Reinstall Recovery)</button>';

    var bkpCard = document.getElementById('securityBackupV37Card');
    if (bkpCard && bkpCard.parentNode === panel) panel.insertBefore(card, bkpCard);
    else panel.appendChild(card);

    $('snapModeStandard').addEventListener('change', function () {
      if (this.checked) { setEncryptionMode('standard'); refreshSnapshotStatusUI(); }
    });
    $('snapModeEncrypted').addEventListener('change', function () {
      if (this.checked) { setEncryptionMode('encrypted'); refreshSnapshotStatusUI(); }
    });

    $('uploadFullSnapshotBtn').addEventListener('click', function () {
      var mode = getEncryptionMode();
      var pw = ($('snapUploadPassInput') && $('snapUploadPassInput').value) || '';
      if ($('snapUploadPassInput')) $('snapUploadPassInput').value = '';
      uploadSnapshot({ mode: mode, passphrase: pw }).then(function (r) {
        var extra = r.hasDuplicates ? ' (duplicate snapshots detected; none auto-deleted)' : '';
        CMS.showToast('Full snapshot uploaded (' + Math.round(r.sizeBytes / 1024) + ' KB)' + extra);
      }).catch(function (err) {
        CMS.showToast((err && err.message) || 'Snapshot upload failed', 'error');
      });
    });

    $('restoreFullSnapshotBtn').addEventListener('click', function () {
      CMS.drive.ensureConnectedToken({ forcePicker: false }).then(function () {
        return discoverFirmSnapshots(activeFirmId());
      }).then(function (disc) {
        if (!disc.primary) {
          CMS.showToast('No cloud snapshot found for this firm yet.', 'error');
          return;
        }
        return restoreSnapshotWithModal(disc.primary, false);
      }).catch(function (err) {
        CMS.showToast((err && err.message) || 'Could not load cloud snapshot', 'error');
      });
    });

    $('discoverAllSnapshotsBtn').addEventListener('click', function () {
      CMS.drive.ensureConnectedToken({ forcePicker: false }).then(function () {
        return discoverAllSnapshots();
      }).then(function (files) {
        var body = files.length ? '<div class="alerts-list">' + files.map(function (f, i) {
          var ap = f.appProperties || {};
          var enc = ap.encrypted === '1' ? ' • Encrypted' : ' • JSON';
          return '<div class="alert-row"><div><strong>' + CMS.esc(f.name || 'Snapshot') + '</strong><div class="muted" style="font-size:11px">Firm: ' + CMS.esc(ap.firmId || 'unknown') + ' • v' + CMS.esc(ap.schemaVersion || '?') + enc + ' • ' + CMS.esc(String(f.modifiedTime || '').slice(0, 16).replace('T', ' ')) + '</div></div><button type="button" class="btn btn-sm btn-primary snap-pick-btn" data-i="' + i + '">Preview</button></div>';
        }).join('') + '</div>' : '<div class="empty-state"><h4>No cloud snapshots found</h4><p>Upload a Full Snapshot from your connected firm first.</p></div>';
        CMS.openGenericModal('Discovered Cloud Snapshots', body, '<button type="button" class="btn" data-close-modal="genericModal">Close</button>', 'modal-sm');
        document.querySelectorAll('.snap-pick-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var file = files[Number(btn.dataset.i)];
            if (!file) return;
            restoreSnapshotWithModal(file, true).catch(function (err) {
              CMS.showToast((err && err.message) || 'Snapshot preview failed', 'error');
            });
          });
        });
      }).catch(function (err) {
        CMS.showToast((err && err.message) || 'Snapshot discovery failed', 'error');
      });
    });

    refreshSnapshotStatusUI();
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderSnapshotCard();
  });

  CMS.driveSnapshot = {
    getSnapshotFilename: getSnapshotFilename,
    getEncryptionMode: getEncryptionMode,
    setEncryptionMode: setEncryptionMode,
    getPendingFlag: getPendingFlag,
    discoverFirmSnapshots: discoverFirmSnapshots,
    discoverAllSnapshots: discoverAllSnapshots,
    fetchFileMetadata: fetchFileMetadata,
    uploadSnapshot: uploadSnapshot,
    downloadSnapshotRaw: downloadSnapshotRaw,
    parseAndVerifyDownloadedSnapshot: parseAndVerifyDownloadedSnapshot,
    restoreSnapshotWithModal: restoreSnapshotWithModal,
    pinRecentRevisions: pinRecentRevisions,
    pruneOldSnapshotFiles: pruneOldSnapshotFiles,
    refreshSnapshotStatusUI: refreshSnapshotStatusUI
  };
})();
