/* ==========================================================================
   CASH MEMO STUDIO v36.2 — MULTI-FIRM GOOGLE DRIVE & SHEETS SYNC ENGINE
   Per-Firm Token Cache • Silent Reconnect • 401 Auto-Retry • Write-Before-Clear
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var DEFAULT_CLIENT_ID = '547837493123-6u4l077jke41a94hhsc72uqokdietn3u.apps.googleusercontent.com';
  function getClientId() {
    var configured = window.CMS_CONFIG && window.CMS_CONFIG.GOOGLE_CLIENT_ID;
    return (typeof configured === 'string' && configured.trim())
      ? configured.trim()
      : DEFAULT_CLIENT_ID;
  }
  var SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
  var LAST_EMAIL_KEY = 'cashMemoStudio_LastDriveEmail_v1';
  var accessToken = '';
  var tokenCacheByFirm = {};
  var syncInFlight = null;
  var queuedAutoSync = false;
  var cloudRowCountByFirm = {};
  var hasPulledRemoteByFirm = {};
  var cloudMemoNosByFirm = {};
  var lastPullDiagByFirm = {};
  var lastSyncError = '';

  function isRestoreInProgress() {
    return Boolean(CMS && CMS.state && CMS.state.__restoreInProgress);
  }

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function safeDeep(val) {
    if (CMS && typeof CMS.sanitizeDeep === 'function') return CMS.sanitizeDeep(val);
    if (Array.isArray(val)) return val.map(safeDeep);
    if (isPlainObject(val)) {
      var out = {};
      Object.keys(val).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        out[k] = safeDeep(val[k]);
      });
      return out;
    }
    return val;
  }

  function safeMap(val) {
    if (CMS && typeof CMS.sanitizePlainMap === 'function') return CMS.sanitizePlainMap(val);
    var out = {};
    if (!isPlainObject(val)) return out;
    Object.keys(val).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = safeDeep(val[k]);
    });
    return out;
  }

  function parseTs(iso) {
    var t = Date.parse(String(iso || ''));
    return isNaN(t) ? 0 : t;
  }

  function tokenStorageKey(firmId) {
    return CMS.firmKey(firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01', 'driveToken');
  }

  function scrubLegacyTokenStorage(fid) {
    try { sessionStorage.removeItem('cashMemoStudio_DriveSession_' + fid); } catch (e) {}
    try { sessionStorage.removeItem('cashMemoStudio_DriveSession_v1'); } catch (e) {}
    if (CMS.safeRemoveItem) {
      CMS.safeRemoveItem(tokenStorageKey(fid));
      CMS.safeRemoveItem(CMS.KEYS.DRIVE_TOKEN);
    }
  }

  function getTokenInfo(firmId) {
    try {
      var fid = firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
      var obj = tokenCacheByFirm[fid];
      if (obj && obj.token) {
        var dm = CMS.state && CMS.state.driveMeta;
        // Prevent cross-firm token reuse if token is bound to another firm or email
        if (obj.firmId && obj.firmId !== fid) return null;
        if (obj.email && dm && dm.connectedEmail && obj.email.toLowerCase() !== dm.connectedEmail.toLowerCase()) {
          return null;
        }
        if (!obj.exp || Date.now() < obj.exp - 45000) {
          return obj;
        }
        delete tokenCacheByFirm[fid];
      }
    } catch (e) {}
    return null;
  }

  function getCachedToken(firmId) {
    var info = getTokenInfo(firmId);
    return info ? info.token : '';
  }

  function saveToken(token, expiresInSec, email) {
    var fid = (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    var exp = Date.now() + ((Number(expiresInSec) || 3500) * 1000);
    var recEmail = (email || (CMS.state && CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail) || '').toLowerCase();
    // In-memory only: never persist short-lived OAuth access tokens in localStorage or sessionStorage
    tokenCacheByFirm[fid] = { token: token, exp: exp, email: recEmail, firmId: fid };
    scrubLegacyTokenStorage(fid);
    if (recEmail) CMS.safeSetItem(LAST_EMAIL_KEY, recEmail);
    if (CMS.driveAutoReconnect && CMS.driveAutoReconnect.scheduleRefresh) {
      CMS.driveAutoReconnect.scheduleRefresh(exp);
    }
    return exp;
  }

  function clearCachedToken(firmId) {
    var fid = firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    accessToken = '';
    delete tokenCacheByFirm[fid];
    scrubLegacyTokenStorage(fid);
  }

  var CANONICAL_SHEET_NAME = 'Cash_Memo_Studio_Database';

  function getActiveSheetName() {
    var dm = CMS.state.driveMeta || {};
    if (dm.spreadsheetName && dm.spreadsheetName.indexOf('Cash_Memo_Studio_Firm_Primary_Business_') !== 0 && (dm.spreadsheetId || dm.spreadsheetName !== 'Cash Memo Studio Database')) {
      return dm.spreadsheetName;
    }
    var activeFid = (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    var activeMeta = (CMS.firms && CMS.firms.getActive) ? CMS.firms.getActive() : null;
    var isLegacy = activeMeta ? Boolean(activeMeta.isLegacyDefault) : (activeFid === 'firm_default_01');
    var shopName = (CMS.state && CMS.state.profile && CMS.state.profile.shopName) || (activeMeta && activeMeta.name) || '';
    if (!isLegacy && CMS.makeSafeSheetName) {
      return CMS.makeSafeSheetName(shopName, activeFid, false);
    }
    return CANONICAL_SHEET_NAME;
  }

  function updateSyncBadge(state, errMsg) {
    var dot = $('topSyncDot'), lbl = $('topSyncLabel'), setLbl = $('settingsDriveStatus');
    var count = Object.keys(CMS.state.memos).length;
    var dm = CMS.state.driveMeta;
    var firmName = (CMS.state.profile && CMS.state.profile.shopName) || 'Firm';
    var isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (state === 'busy') {
      if (dot) dot.className = 'sync-dot busy';
      if (lbl) lbl.textContent = 'Syncing...';
      return;
    }
    if (state === 'error') {
      lastSyncError = errMsg || 'Sync failed';
      if (dot) dot.className = 'sync-dot err';
      if (lbl) lbl.textContent = 'Sync Error';
      if (setLbl) setLbl.textContent = firmName + ' — Sync Error: ' + lastSyncError + ' (Local data safe)';
      return;
    }
    if (isOffline) {
      if (dot) dot.className = 'sync-dot warn';
      if (lbl) lbl.textContent = 'Offline (' + count + ')';
      if (setLbl) setLbl.textContent = firmName + ' — Offline (' + count + ' bills saved locally)';
      return;
    }
    if (dm && dm.spreadsheetId) {
      if (CMS.state.pendingSync) {
        if (dot) dot.className = 'sync-dot warn';
        if (lbl) lbl.textContent = 'Pending (' + count + ')';
        if (setLbl) setLbl.textContent = firmName + ' — Connected: ' + (dm.connectedEmail || 'Google Drive') + ' • Pending sync (' + getActiveSheetName() + ')';
      } else {
        lastSyncError = '';
        if (dot) dot.className = 'sync-dot ok';
        if (lbl) lbl.textContent = 'Drive (' + count + ')';
        if (setLbl) setLbl.textContent = firmName + ' — Auto-Synced to ' + getActiveSheetName() + ' (' + (dm.connectedEmail || 'Google Drive') + ')';
      }
    } else {
      if (dot) dot.className = 'sync-dot';
      if (lbl) lbl.textContent = 'Local (' + count + ')';
      if (setLbl) setLbl.textContent = firmName + ' — Google Drive: Not Connected (Saved Locally)';
    }
    renderSyncHealthPanel();
  }

  function renderSyncHealthPanel() {
    var host = $('syncHealthPanel');
    if (!host) return;
    var dm = CMS.state.driveMeta || {};
    var localCount = Object.keys(CMS.state.memos || {}).length;
    var cloudCount = dm.lastCloudRowCount != null ? dm.lastCloudRowCount : '—';
    var lastSync = dm.lastSyncedAt ? new Date(dm.lastSyncedAt).toLocaleString('en-IN') : 'Never';
    var sheetLink = dm.spreadsheetId
      ? '<div style="margin-top:8px"><a class="btn btn-sm" href="https://docs.google.com/spreadsheets/d/' + encodeURIComponent(dm.spreadsheetId) + '/edit" target="_blank" rel="noopener">Open Google Sheet ↗</a></div>'
      : '';
    host.innerHTML =
      '<div class="sync-health-grid">' +
        '<div><span class="muted">Last Synced</span><strong>' + CMS.esc(lastSync) + '</strong></div>' +
        '<div><span class="muted">Local / Cloud Bills</span><strong>' + localCount + ' / ' + CMS.esc(String(cloudCount)) + '</strong></div>' +
        '<div><span class="muted">Target Sheet</span><strong class="mono" style="font-size:11.5px">' + CMS.esc(getActiveSheetName()) + '</strong></div>' +
      '</div>' + sheetLink;
  }

  function getHintEmail() {
    var dm = CMS.state && CMS.state.driveMeta;
    if (dm && dm.connectedEmail) return dm.connectedEmail;
    try { return localStorage.getItem(LAST_EMAIL_KEY) || ''; } catch (e) { return ''; }
  }

  var accountBindPromise = null;

  function handleDriveAccountIdentity(email) {
    var em = String(email || '').trim().toLowerCase();
    if (!em) return Promise.resolve();
    var dm = CMS.state.driveMeta || {};
    var prevEmail = String(dm.connectedEmail || localStorage.getItem(LAST_EMAIL_KEY) || '').trim().toLowerCase();
    var switched = Boolean(prevEmail && prevEmail !== em);
    if (switched) {
      CMS.state.pendingSync = false;
      if (CMS.license && typeof CMS.license.wipeEntitlementsForAccountSwitch === 'function') {
        CMS.license.wipeEntitlementsForAccountSwitch();
      }
      if (CMS.firms && typeof CMS.firms.switchAccountWorkspace === 'function') {
        CMS.firms.switchAccountWorkspace(em, prevEmail);
        dm = CMS.state.driveMeta || {};
      } else {
        dm.spreadsheetId = '';
        dm.spreadsheetName = '';
        dm.lastSyncedAt = '';
        dm.lastCloudRowCount = 0;
      }
    } else if (CMS.firms && typeof CMS.firms.switchAccountWorkspace === 'function') {
      CMS.firms.switchAccountWorkspace(em, prevEmail);
      dm = CMS.state.driveMeta || {};
    }
    dm.connectedEmail = em;
    dm.permanentlyBound = true;
    CMS.state.driveMeta = dm;
    CMS.safeSetItem(LAST_EMAIL_KEY, em);
    saveToken(accessToken, 3600, em);
    if (CMS.saveDriveMeta) CMS.saveDriveMeta();
    else CMS.saveProfile({ touchUpdatedAt: false });
    updateSyncBadge('idle');
    if (CMS.license && typeof CMS.license.syncDeviceIdForEmail === 'function') {
      return CMS.license.syncDeviceIdForEmail(em, { checkEntitlement: true }).catch(function () {});
    }
    return Promise.resolve();
  }

  function requestToken(promptMode, allowCache, silentOnly) {
    return new Promise(function (resolve, reject) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reject(new Error('You are offline. Data is saved locally and will sync when online.'));
        return;
      }
      if (allowCache !== false) {
        var cached = getCachedToken();
        if (cached) { accessToken = cached; resolve(cached); return; }
      }
      if (!window.google || !google.accounts || !google.accounts.oauth2) {
        reject(new Error('Google Sign-In is still loading. Try again in a moment.'));
        return;
      }
      var hint = getHintEmail();
      var settled = false;
      var timeoutMs = silentOnly ? 9000 : 75000;
      var timeoutId = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error(silentOnly ? 'Silent reconnect timed out' : 'Google sign-in timed out. Please try again.'));
        }
      }, timeoutMs);

      var cfg = {
        client_id: getClientId(),
        scope: SCOPES,
        callback: function (resp) {
          if (settled) return;
          settled = true;
          if (timeoutId) clearTimeout(timeoutId);
          if (resp && resp.access_token) {
            accessToken = resp.access_token;
            saveToken(accessToken, resp.expires_in, hint);
            accountBindPromise = fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: 'Bearer ' + accessToken }
            }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
              if (u && u.email) {
                return handleDriveAccountIdentity(u.email);
              }
            }).catch(function () {});
            if (CMS.pinLock && CMS.pinLock.onAuthReady) { setTimeout(function () { CMS.pinLock.onAuthReady(); }, 50); }
            resolve(accessToken);
          } else {
            reject(new Error((resp && (resp.error_description || resp.error)) || 'Google sign-in cancelled.'));
          }
        },
        error_callback: function (err) {
          if (settled) return;
          settled = true;
          if (timeoutId) clearTimeout(timeoutId);
          reject(new Error((err && (err.message || err.type)) || 'Google auth error'));
        }
      };
      if (hint && promptMode !== 'select_account') {
        cfg.hint = hint;
        cfg.login_hint = hint;
      }
      var client = google.accounts.oauth2.initTokenClient(cfg);
      var req = { prompt: promptMode != null ? promptMode : '' };
      if (hint && promptMode !== 'select_account') {
        req.hint = hint;
        req.login_hint = hint;
      }
      client.requestAccessToken(req);
    });
  }

  function silentReconnect() {
    var hint = getHintEmail();
    if (!hint && !(CMS.state.driveMeta && CMS.state.driveMeta.spreadsheetId)) {
      return Promise.resolve(false);
    }
    var cached = getCachedToken();
    if (cached) {
      accessToken = cached;
      return Promise.resolve(true);
    }
    return requestToken('', false, true).then(function () {
      return true;
    }).catch(function () {
      return false;
    });
  }

  function apiFetch(url, options, attempt, retriedAuth) {
    var tries = attempt || 0;
    var opts = Object.assign({}, options || {});
    opts.headers = Object.assign({
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json'
    }, opts.headers || {});

    return fetch(url, opts).then(function (res) {
      if (res.status === 401) {
        var preRefreshEmail = String((CMS.state && CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail) || '').trim().toLowerCase();
        clearCachedToken();
        // Transparent silent token renewal & single auto-retry before failing
        if (!retriedAuth) {
          return requestToken('', false, true).then(function () {
            return accountBindPromise || Promise.resolve();
          }).then(function () {
            var postRefreshEmail = String((CMS.state && CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail) || '').trim().toLowerCase();
            if (preRefreshEmail && postRefreshEmail && preRefreshEmail !== postRefreshEmail) {
              throw new Error('Google account changed during sync');
            }
            return apiFetch(url, options, tries, true);
          }).catch(function () {
            var authErr = new Error('Google session expired. Tap Sync to reconnect.');
            authErr.code = 'AUTH_EXPIRED';
            throw authErr;
          });
        }
        var authErr2 = new Error('Google session expired. Tap Sync to reconnect.');
        authErr2.code = 'AUTH_EXPIRED';
        throw authErr2;
      }
      if ((res.status === 429 || res.status >= 500) && tries < 2) {
        var delay = (tries + 1) * 900;
        return new Promise(function (resolve) { setTimeout(resolve, delay); })
          .then(function () { return apiFetch(url, options, tries + 1, retriedAuth); });
      }
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : {}; } catch (e) { data = { raw: txt }; }
        if (!res.ok) {
          var msg = (data && data.error && data.error.message) ? data.error.message : ('Google API error (' + res.status + ')');
          var err = new Error(msg);
          err.status = res.status;
          if (res.status === 404) err.code = 'SHEET_MISSING';
          if (res.status === 429) err.code = 'QUOTA_LIMIT';
          throw err;
        }
        if (data && data.error) {
          var gErr = new Error(data.error.message || 'Google API returned an error');
          gErr.status = data.error.code;
          throw gErr;
        }
        return data;
      });
    }, function () {
      if (tries < 2) {
        return new Promise(function (resolve) { setTimeout(resolve, (tries + 1) * 900); })
          .then(function () { return apiFetch(url, options, tries + 1, retriedAuth); });
      }
      throw new Error('Network error while contacting Google Drive.');
    });
  }

  function findOrCreateSheet() {
    var dm = CMS.state.driveMeta;
    var activeFid = (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    var ownedByOtherFirms = {};
    if (CMS.firms && typeof CMS.firms.list === 'function') {
      CMS.firms.list().forEach(function (f) {
        if (f && f.firmId && f.firmId !== activeFid && f.spreadsheetId) {
          ownedByOtherFirms[f.spreadsheetId] = true;
        }
      });
    }
    var sheetTitle = getActiveSheetName();
    var safeQueryTitle = sheetTitle.replace(/'/g, "\\'");
    var q = encodeURIComponent("name = '" + safeQueryTitle + "' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
    var check = dm.spreadsheetId
      ? apiFetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(dm.spreadsheetId) + '?fields=id,trashed')
          .then(function (m) { return Boolean(m && m.id && !m.trashed); })
          .catch(function (err) {
            if (err && err.code === 'AUTH_EXPIRED') throw err;
            return false;
          })
      : Promise.resolve(false);

    // Defer persisting any new spreadsheetId until pullData validation & Option-3 confirmation succeed
    return check.then(function (ok) {
      if (ok) return { spreadsheetId: dm.spreadsheetId, spreadsheetName: dm.spreadsheetName || sheetTitle };
      return apiFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)').then(function (d) {
        if (d && d.files && d.files.length) {
          var exactMatch = d.files.find(function (f) { return f && f.id && !ownedByOtherFirms[f.id]; });
          if (exactMatch) {
            return { spreadsheetId: exactMatch.id, spreadsheetName: exactMatch.name || sheetTitle };
          }
        }
        // Fallback discovery: match any existing Cash_Memo_Studio_Firm_* sheet for this firm suffix (e.g. _ult_01)
        // or canonical Cash Memo Studio Database / Cash_Memo_Studio_Database sheet.
        var activeMeta = (CMS.firms && CMS.firms.getActive) ? CMS.firms.getActive() : null;
        var curShop = String((CMS.state && CMS.state.profile && CMS.state.profile.shopName) || '').trim();
        var isPlaceholderWorkspace = Boolean(
          (activeMeta && activeMeta.isAccountPlaceholder) ||
          ((!curShop || curShop === 'YOUR SHOP NAME' || curShop === 'My Business') && Object.keys((CMS.state && CMS.state.memos) || {}).length === 0)
        );
        var fidSuffix = String(activeFid).slice(-6);
        var broadQ = encodeURIComponent("(name contains 'Cash_Memo_Studio_' or name contains 'Cash Memo Studio') and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
        return apiFetch('https://www.googleapis.com/drive/v3/files?q=' + broadQ + '&orderBy=modifiedTime%20desc&fields=files(id,name)').then(function (bd) {
          var files = ((bd && bd.files) || []).filter(function (f) { return f && f.id && !ownedByOtherFirms[f.id]; });
          var suffixMatch = fidSuffix
            ? files.find(function (f) { return f.name && f.name.indexOf('Cash_Memo_Studio_Firm_') === 0 && f.name.slice(-fidSuffix.length) === fidSuffix; })
            : null;
          var isPrimaryFirm = activeMeta ? Boolean(activeMeta.isLegacyDefault) : (activeFid === 'firm_default_01');
          var dbMatch = (isPrimaryFirm || Object.keys(ownedByOtherFirms).length === 0)
            ? (files.find(function (f) {
                return f.name === CANONICAL_SHEET_NAME || f.name === 'Cash Memo Studio Database';
              }) || null)
            : null;
          var legacyMatch = (!suffixMatch && !dbMatch && (activeFid === 'firm_default_01' || isPlaceholderWorkspace))
            ? files.find(function (f) { return f.name === 'Cash_Memo_Studio_Data' || f.name.indexOf('Cash_Memo_Studio_Firm_') === 0; })
            : null;
          var found = suffixMatch || dbMatch || legacyMatch;
          if (found && found.id) {
            return { spreadsheetId: found.id, spreadsheetName: found.name || sheetTitle };
          }
          var createTitle = (isPrimaryFirm || Object.keys(ownedByOtherFirms).length === 0) ? CANONICAL_SHEET_NAME : sheetTitle;
          return apiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
            method: 'POST',
            body: JSON.stringify({
              properties: { title: createTitle },
              sheets: [{ properties: { title: 'CashMemos' } }, { properties: { title: 'Settings' } }]
            })
          }).then(function (c) {
            if (!c || !c.spreadsheetId) throw new Error('Failed to create Drive spreadsheet.');
            return { spreadsheetId: c.spreadsheetId, spreadsheetName: createTitle };
          });
        });
      });
    });
  }

  function isMeaningfulShopName(val) {
    var s = String(val || '').trim();
    return Boolean(s && s !== 'YOUR SHOP NAME' && s !== 'My Business');
  }

  function mergeNonEmptyFields(baseObj, incomingObj, protectedKeys) {
    var out = Object.assign({}, baseObj || {});
    if (!incomingObj || typeof incomingObj !== 'object') return out;
    var skip = protectedKeys || {};
    Object.keys(incomingObj).forEach(function (k) {
      if (skip[k]) return;
      var v = incomingObj[k];
      if (v === null || v === undefined) return;
      if (typeof v === 'string' && v.trim() === '') return;
      if (k === 'shopName' && !isMeaningfulShopName(v)) return;
      out[k] = v;
    });
    return out;
  }

  function mergeRemoteData(rows, remoteProfile, expectedFirmId) {
    if (isRestoreInProgress()) return false;
    var activeFid = expectedFirmId || CMS.state.activeFirmId;
    var changed = false;
    var seenKeys = {};
    var remoteBundle = arguments.length >= 4 ? arguments[3] : null;
    if (remoteBundle != null && !isPlainObject(remoteBundle)) {
      throw new Error('Malformed remote FirmBundleJSON payload rejected.');
    }
    if (remoteProfile != null && !isPlainObject(remoteProfile)) {
      throw new Error('Malformed remote ProfileJSON payload rejected.');
    }
    var safeRemoteBundle = isPlainObject(remoteBundle) ? safeDeep(remoteBundle) : null;
    var safeRemoteProfile = isPlainObject(remoteProfile) ? safeDeep(remoteProfile) : null;

    var otherFirmIdsInVault = {};
    if (CMS.firms && typeof CMS.firms.list === 'function') {
      CMS.firms.list().forEach(function (f) {
        if (f && f.firmId && f.firmId !== activeFid) otherFirmIdsInVault[f.firmId] = true;
      });
    }
    var isLocalFreshForMemos = Boolean(Object.keys(CMS.state.memos || {}).length === 0);
    var remoteMemoFirmIdsMap = {};
    var mergedCount = 0;

    // Merge deletedTombstones BEFORE merging memos so deleted bills cannot resurrect
    if (safeRemoteBundle && isPlainObject(safeRemoteBundle.deletedTombstones) && (isLocalFreshForMemos || !safeRemoteBundle.firmId || safeRemoteBundle.firmId === activeFid)) {
      var safeDelTombs = safeMap(safeRemoteBundle.deletedTombstones);
      Object.keys(safeDelTombs).forEach(function (tk) {
        var rIso = safeDelTombs[tk];
        var rTs = parseTs(rIso);
        var lIso = CMS.state.deletedTombstones[tk];
        var lTs = parseTs(lIso);
        if (!lIso || rTs > lTs) {
          CMS.state.deletedTombstones[tk] = String(rIso || new Date().toISOString());
          changed = true;
        }
        var curLocal = CMS.state.memos[tk];
        if (curLocal && parseTs(CMS.state.deletedTombstones[tk]) >= parseTs(curLocal.updatedAt)) {
          delete CMS.state.memos[tk];
          changed = true;
        }
      });
    }

    (rows || []).forEach(function (r) {
      var key = String((r && r[0]) || '').trim();
      var payload = String((r && r[8]) || '').trim();
      if (!key || !payload || key === '__proto__' || key === 'constructor' || key === 'prototype') return;

      var rec;
      try { rec = JSON.parse(payload); } catch (e) { return; }
      if (!isPlainObject(rec)) return;
      rec = safeDeep(rec);
      if (rec.firmId) remoteMemoFirmIdsMap[rec.firmId] = true;
      if (rec.firmId && rec.firmId !== activeFid && (!isLocalFreshForMemos || otherFirmIdsInVault[rec.firmId])) return;
      rec.firmId = activeFid;
      rec.memoNo = String(rec.memoNo || key).trim();
      var recTs = parseTs(rec.updatedAt || (r && r[7]));

      if (seenKeys[key] && seenKeys[key] >= recTs) return;
      seenKeys[key] = recTs;

      var tombIso = CMS.state.deletedTombstones[key];
      if (tombIso) {
        var tombTs = parseTs(tombIso);
        if (tombTs >= recTs) return;
        delete CMS.state.deletedTombstones[key];
        changed = true;
      }

      var local = CMS.state.memos[key];
      if (!local) {
        CMS.state.memos[key] = rec;
        changed = true;
        mergedCount += 1;
      } else {
        var localTs = parseTs(local.updatedAt);
        if (recTs > localTs) {
          CMS.state.memos[key] = rec;
          changed = true;
          mergedCount += 1;
        }
      }
    });

    if (changed || mergedCount > 0) CMS.saveMemos();
    lastPullDiagByFirm[activeFid] = {
      activeFirmId: activeFid,
      rowsFetched: (rows || []).length,
      remoteMemoFirmIds: Object.keys(remoteMemoFirmIdsMap),
      isLocalFreshForMemos: isLocalFreshForMemos,
      mergedCount: mergedCount,
      totalLocalMemos: Object.keys(CMS.state.memos || {}).length
    };

    if (safeRemoteProfile) {
      var lp = CMS.state.profile;
      var isLocalFresh = !lp.setupDone || !lp.shopName || lp.shopName === 'YOUR SHOP NAME' || lp.shopName === 'My Business';
      if (isLocalFresh || !safeRemoteProfile.firmId || safeRemoteProfile.firmId === activeFid) {
        var localTsP = parseTs(lp.updatedAt);
        var remoteTsP = parseTs(safeRemoteProfile.updatedAt);
        // Detect if this is a brand-new/unconfigured device so fresh local timestamp NEVER overwrites existing cloud profile
        var isRemoteConfigured = Boolean(safeRemoteProfile.shopName && safeRemoteProfile.shopName !== 'YOUR SHOP NAME');
        var preferRemote = (isLocalFresh && isRemoteConfigured) || (remoteTsP >= localTsP);
        var licSkip = {
          setupDone: true, licenseActivated: true, activatedCode: true, buyerDeviceId: true,
          licenseType: true, licenseStatus: true, licenseVerifiedAt: true, licenseId: true,
          licenseCodeMasked: true, entitlementProof: true, trialStartedAt: true, maxSeenClockMs: true,
          freeUsageCount: true, freeUsageKeys: true, playEntitlement: true, playRevokedAt: true
        };
        var merged = preferRemote
          ? mergeNonEmptyFields(lp, safeRemoteProfile, licSkip)
          : mergeNonEmptyFields(safeRemoteProfile, lp, licSkip);
        if (!isMeaningfulShopName(merged.shopName) && isMeaningfulShopName(safeRemoteProfile.shopName)) {
          merged.shopName = safeRemoteProfile.shopName;
        }
        if (!isMeaningfulShopName(merged.shopName) && isMeaningfulShopName(lp.shopName)) {
          merged.shopName = lp.shopName;
        }

        // Phase 7B: Atomic, validated Buyer ID & licensing identity restore
        var BUYER_RE = /^CMS-[A-Z0-9]{6}$/;
        var localBid = (typeof lp.buyerDeviceId === 'string' && BUYER_RE.test(lp.buyerDeviceId.trim().toUpperCase())) ? lp.buyerDeviceId.trim().toUpperCase() : '';
        var remoteBid = (typeof safeRemoteProfile.buyerDeviceId === 'string' && BUYER_RE.test(safeRemoteProfile.buyerDeviceId.trim().toUpperCase())) ? safeRemoteProfile.buyerDeviceId.trim().toUpperCase() : '';
        var isAccountLockedBid = Boolean(CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail && localBid);
        var remoteMatchesLockedBid = !isAccountLockedBid || !remoteBid || remoteBid === localBid;
        // Lifetime and CMSL grandfathered licenses are retired; never carry forward CMSL fields
        merged.licenseActivated = false;
        merged.activatedCode = '';
        merged.licenseStatus = '';
        merged.licenseType = '';
        merged.licenseId = '';
        merged.licenseCodeMasked = '';
        merged.entitlementProof = '';
        merged.buyerDeviceId = isAccountLockedBid ? localBid : ((isLocalFresh && remoteBid) ? remoteBid : (localBid || remoteBid || ''));
        merged.maxSeenClockMs = Math.max(Number(lp.maxSeenClockMs || 0), Number(safeRemoteProfile.maxSeenClockMs || 0));
        // Monotonic free usage counter & deduplicated keys (never reset on reinstall/logout)
        var mergedUsageKeys = [];
        var seenUsage = {};
        (Array.isArray(lp.freeUsageKeys) ? lp.freeUsageKeys : []).concat(Array.isArray(safeRemoteProfile.freeUsageKeys) ? safeRemoteProfile.freeUsageKeys : []).forEach(function (uk) {
          var s = String(uk || '').trim();
          if (s && !seenUsage[s]) { seenUsage[s] = true; mergedUsageKeys.push(s); }
        });
        merged.freeUsageKeys = mergedUsageKeys.slice(-200);
        merged.freeUsageCount = Math.max(0, Number(lp.freeUsageCount || 0) || 0, Number(safeRemoteProfile.freeUsageCount || 0) || 0, merged.freeUsageKeys.length);
        // Merge Play Billing entitlement by latest verification timestamp and revocation guard
        var localRevokedTs = parseTs(lp.playRevokedAt);
        var remoteRevokedTs = parseTs(safeRemoteProfile.playRevokedAt);
        merged.playRevokedAt = (localRevokedTs >= remoteRevokedTs) ? (lp.playRevokedAt || '') : (safeRemoteProfile.playRevokedAt || '');
        var maxRevokedTs = Math.max(localRevokedTs, remoteRevokedTs);
        var localPlay = (lp.playEntitlement && typeof lp.playEntitlement === 'object') ? lp.playEntitlement : null;
        var remotePlay = (safeRemoteProfile.playEntitlement && typeof safeRemoteProfile.playEntitlement === 'object') ? safeRemoteProfile.playEntitlement : null;
        if (localPlay && remotePlay) {
          merged.playEntitlement = (parseTs(remotePlay.lastVerifiedAt) >= parseTs(localPlay.lastVerifiedAt)) ? Object.assign({}, remotePlay) : Object.assign({}, localPlay);
        } else {
          merged.playEntitlement = Object.assign({}, remotePlay || localPlay || {});
          if (!remotePlay && !localPlay) merged.playEntitlement = null;
        }
        if (merged.playEntitlement && (maxRevokedTs >= parseTs(merged.playEntitlement.lastVerifiedAt) || (merged.playEntitlement.planType === 'lifetime' && merged.playEntitlement.productId !== 'cms_pro_lifetime_v2'))) {
          merged.playEntitlement = null;
        }
        if (isRemoteConfigured || lp.setupDone) merged.setupDone = true;
        if (CMS.normalizeDocNumbering) {
          merged.docNumbering = CMS.normalizeDocNumbering(merged.docNumbering);
        }
        CMS.state.profile = merged;
        CMS.saveProfile({ touchUpdatedAt: false });

        // Keep Multi-Firm registry name in sync ONLY when profile still has a default placeholder name
        if (merged.shopName && merged.shopName !== 'YOUR SHOP NAME' && CMS.firms && CMS.firms.updateFirmMeta) {
          var curMeta = CMS.firms.getById ? CMS.firms.getById(activeFid) : null;
          var curMetaName = curMeta ? String(curMeta.name || '').trim() : '';
          var isDefaultMeta = !curMetaName || curMetaName === 'Primary Business' || curMetaName === 'YOUR SHOP NAME' || curMetaName === 'Business';
          if (curMeta && !curMeta.customProfileName && isDefaultMeta) {
            try { CMS.firms.updateFirmMeta(activeFid, { name: merged.shopName, profileNameOnly: true }); } catch (e) {}
          }
          if (curMeta && curMeta.isAccountPlaceholder && merged.shopName !== 'YOUR SHOP NAME') {
            curMeta.isAccountPlaceholder = false;
          }
        }
      }
    }

    // Restore full Firm Bundle (GST details, Bank details, Design, Branding, Catalog, Parties, Tombstones, Terms, DocMode)
    if (safeRemoteBundle) {
      var bundleLocalFresh = !CMS.state.profile || !CMS.state.profile.setupDone || CMS.state.profile.shopName === 'YOUR SHOP NAME';
      if (bundleLocalFresh || !safeRemoteBundle.firmId || safeRemoteBundle.firmId === activeFid) {
        if (typeof safeRemoteBundle.profileName === 'string' && safeRemoteBundle.profileName.trim() && CMS.firms && CMS.firms.updateFirmMeta) {
          var pm = CMS.firms.getById ? CMS.firms.getById(activeFid) : null;
          var remBundleTs = parseTs(safeRemoteBundle.updatedAt);
          var locMetaTs = pm ? parseTs(pm.updatedAt) : 0;
          if (!pm || !pm.customProfileName || (remBundleTs && remBundleTs > locMetaTs)) {
            try { CMS.firms.updateFirmMeta(activeFid, { name: safeRemoteBundle.profileName.trim(), profileNameOnly: true }); } catch (e) {}
          }
        }
        if (isPlainObject(safeRemoteBundle.gstCfg)) {
          var lg = CMS.state.gstCfg || {};
          var isLocalGstEmpty = !lg.supplierGstin && !lg.supplierName && !lg.bankAcNo;
          var remGstTs = parseTs(safeRemoteBundle.gstCfg.updatedAt);
          var locGstTs = parseTs(lg.updatedAt);
          var preferRemoteGst = isLocalGstEmpty || (remGstTs && remGstTs >= locGstTs);
          CMS.state.gstCfg = preferRemoteGst
            ? mergeNonEmptyFields(Object.assign({}, CMS.DEFAULT_GST, lg), safeMap(safeRemoteBundle.gstCfg))
            : mergeNonEmptyFields(Object.assign({}, CMS.DEFAULT_GST, safeMap(safeRemoteBundle.gstCfg)), lg);
          if (CMS.safeSetItem) {
            CMS.safeSetItem(CMS.firmKey(activeFid, 'gstCfg'), JSON.stringify(CMS.state.gstCfg));
          } else {
            CMS.saveGstCfg();
          }
        }
        if (isPlainObject(safeRemoteBundle.modeBranding)) {
          var locMb = CMS.state.modeBranding || {};
          var remMbTs = parseTs(safeRemoteBundle.modeBranding.updatedAt);
          var locMbTs = parseTs(locMb.updatedAt);
          if (!locMb.updatedAt || (remMbTs && remMbTs >= locMbTs)) {
            var nextMb = Object.assign({}, locMb);
            ['cash_memo', 'gst', 'quotation'].forEach(function (bm) {
              var rMode = safeRemoteBundle.modeBranding[bm];
              if (!isPlainObject(rMode)) return;
              var lMode = isPlainObject(locMb[bm]) ? locMb[bm] : {};
              nextMb[bm] = Object.assign({}, lMode, safeMap(rMode));
              if (!nextMb[bm].logo && lMode.logo) nextMb[bm].logo = lMode.logo;
              if (!nextMb[bm].signature && lMode.signature) nextMb[bm].signature = lMode.signature;
              if (!nextMb[bm].customQr && lMode.customQr) nextMb[bm].customQr = lMode.customQr;
            });
            nextMb.updatedAt = safeRemoteBundle.modeBranding.updatedAt || new Date().toISOString();
            CMS.state.modeBranding = nextMb;
            if (CMS.safeSetItem) CMS.safeSetItem(CMS.firmKey(activeFid, 'modeBranding'), JSON.stringify(nextMb));
            if (nextMb.cash_memo) {
              if (nextMb.cash_memo.logo && CMS.saveLogo) CMS.saveLogo(nextMb.cash_memo.logo);
              if (nextMb.cash_memo.signature && CMS.saveSignature) CMS.saveSignature(nextMb.cash_memo.signature);
              if (nextMb.cash_memo.customQr && CMS.saveCustomQr) CMS.saveCustomQr(nextMb.cash_memo.customQr);
            }
          }
        }
        if (isPlainObject(safeRemoteBundle.modeDesigns)) {
          if (!CMS.state.modeDesigns || typeof CMS.state.modeDesigns !== 'object') {
            CMS.state.modeDesigns = CMS.normalizeModeDesigns
              ? CMS.normalizeModeDesigns(null, CMS.state.designCfg)
              : { cash_memo: Object.assign({}, CMS.DEFAULT_DESIGN), gst: Object.assign({}, CMS.DEFAULT_DESIGN), quotation: Object.assign({}, CMS.DEFAULT_DESIGN) };
          }
          ['cash_memo', 'gst', 'quotation'].forEach(function (dm) {
            var remD = safeRemoteBundle.modeDesigns[dm];
            if (!isPlainObject(remD)) return;
            var locD = CMS.state.modeDesigns[dm] || {};
            var remTs = parseTs(remD.updatedAt);
            var locTs = parseTs(locD.updatedAt);
            if (!locD.updatedAt || (remTs && remTs > locTs)) {
              CMS.state.modeDesigns[dm] = Object.assign({}, CMS.DEFAULT_DESIGN, locD, safeMap(remD));
            }
          });
          if (CMS.saveModeDesigns) CMS.saveModeDesigns();
          else CMS.saveDesign();
        } else if (isPlainObject(safeRemoteBundle.designCfg)) {
          CMS.state.designCfg = Object.assign({}, CMS.DEFAULT_DESIGN, CMS.state.designCfg, safeMap(safeRemoteBundle.designCfg));
          CMS.saveDesign();
        }
        if (isPlainObject(safeRemoteBundle.catalogTombstones)) {
          CMS.state.catalogTombstones = Object.assign({}, CMS.state.catalogTombstones || {}, safeMap(safeRemoteBundle.catalogTombstones));
        }
        if (isPlainObject(safeRemoteBundle.partyTombstones)) {
          CMS.state.partyTombstones = Object.assign({}, CMS.state.partyTombstones || {}, safeMap(safeRemoteBundle.partyTombstones));
        }
        if (isPlainObject(safeRemoteBundle.catalog)) {
          var cTombs = CMS.state.catalogTombstones || {};
          var safeRemCat = safeMap(safeRemoteBundle.catalog);
          var mergedCat = Object.assign({}, CMS.state.catalog || {});
          Object.keys(safeRemCat).forEach(function (ck) {
            var rem = safeRemCat[ck];
            if (!isPlainObject(rem)) return;
            var loc = mergedCat[ck];
            if (!loc || parseTs(rem.updatedAt) > parseTs(loc.updatedAt)) {
              mergedCat[ck] = rem;
            }
          });
          Object.keys(cTombs).forEach(function (tk) { delete mergedCat[tk]; });
          CMS.state.catalog = mergedCat;
          CMS.saveCatalog();
        }
        if (isPlainObject(safeRemoteBundle.parties)) {
          var pTombs = CMS.state.partyTombstones || {};
          var safeRemParties = safeMap(safeRemoteBundle.parties);
          var mergedParties = Object.assign({}, CMS.state.parties || {});
          Object.keys(safeRemParties).forEach(function (pk) {
            var rem = safeRemParties[pk];
            if (!isPlainObject(rem)) return;
            var loc = mergedParties[pk];
            if (!loc || parseTs(rem.updatedAt) > parseTs(loc.updatedAt)) {
              mergedParties[pk] = rem;
            }
          });
          Object.keys(pTombs).forEach(function (tk) { delete mergedParties[tk]; });
          CMS.state.parties = mergedParties;
          CMS.saveParties();
        }
        if (isPlainObject(safeRemoteBundle.partyPricing)) {
          var safePP = safeMap(safeRemoteBundle.partyPricing);
          var mergedPP = Object.assign({}, CMS.state.partyPricing || {});
          Object.keys(safePP).forEach(function (pk) {
            var rem = safePP[pk];
            if (!isPlainObject(rem)) return;
            var loc = mergedPP[pk];
            if (!loc || parseTs(rem.updatedAt) > parseTs(loc.updatedAt)) {
              mergedPP[pk] = rem;
            }
          });
          CMS.state.partyPricing = mergedPP;
          if (CMS.savePartyPricing) CMS.savePartyPricing();
        }
        var remThemeTs = parseTs(safeRemoteBundle.themeUpdatedAt || safeRemoteBundle.updatedAt);
        var locThemeTs = parseTs(CMS.state.themeUpdatedAt || '');
        if ((safeRemoteBundle.theme === 'dark' || safeRemoteBundle.theme === 'light') && (!locThemeTs || (remThemeTs && remThemeTs > locThemeTs))) {
          if (CMS.saveTheme) CMS.saveTheme(safeRemoteBundle.theme, { touchUpdatedAt: false, updatedAt: safeRemoteBundle.themeUpdatedAt || safeRemoteBundle.updatedAt || '' });
          if (safeRemoteBundle.themeMode === 'system' || safeRemoteBundle.themeMode === 'light' || safeRemoteBundle.themeMode === 'dark') {
            try { localStorage.setItem('cms_ui_theme_mode_v1', safeRemoteBundle.themeMode); } catch (e) {}
          }
        }
        if (typeof safeRemoteBundle.accent === 'string' && safeRemoteBundle.accent) {
          var remAccTs = parseTs(safeRemoteBundle.accentUpdatedAt || safeRemoteBundle.updatedAt);
          var locAccTs = 0;
          try { locAccTs = parseTs(localStorage.getItem('cms_ui_accent_updated_v1') || ''); } catch (e) {}
          if (!locAccTs || (remAccTs && remAccTs > locAccTs)) {
            try {
              localStorage.setItem('cms_ui_accent_v1', safeRemoteBundle.accent);
              if (safeRemoteBundle.accentUpdatedAt || safeRemoteBundle.updatedAt) {
                localStorage.setItem('cms_ui_accent_updated_v1', safeRemoteBundle.accentUpdatedAt || safeRemoteBundle.updatedAt);
              }
            } catch (e) {}
          }
        }
        if (typeof safeRemoteBundle.qrLockDefault === 'boolean') {
          var remQrTs = parseTs(safeRemoteBundle.qrLockDefaultUpdatedAt || safeRemoteBundle.updatedAt);
          var locQrTs = parseTs(CMS.state.qrLockDefaultUpdatedAt || '');
          if (!locQrTs || (remQrTs && remQrTs > locQrTs)) {
            if (CMS.saveQrLockPref) {
              CMS.saveQrLockPref(safeRemoteBundle.qrLockDefault, { touchUpdatedAt: false, updatedAt: safeRemoteBundle.qrLockDefaultUpdatedAt || safeRemoteBundle.updatedAt || '' });
            }
          }
        }
        if (safeRemoteBundle.pinLockMeta && CMS.pinLock && CMS.pinLock.applyCloudMeta) {
          CMS.pinLock.applyCloudMeta(safeRemoteBundle.pinLockMeta);
        }
        var remTermsTs = parseTs(safeRemoteBundle.termsNoteUpdatedAt || safeRemoteBundle.updatedAt);
        var locTermsTs = parseTs(CMS.state.termsNoteUpdatedAt || '');
        if (typeof safeRemoteBundle.termsNote === 'string' && ((!CMS.state.termsNote && safeRemoteBundle.termsNote) || (remTermsTs && remTermsTs >= locTermsTs))) {
          if (CMS.saveTermsNote) {
            CMS.saveTermsNote(safeRemoteBundle.termsNote, { touchUpdatedAt: false, updatedAt: safeRemoteBundle.termsNoteUpdatedAt || safeRemoteBundle.updatedAt || '' });
          } else {
            CMS.state.termsNote = safeRemoteBundle.termsNote;
            CMS.state.termsNoteUpdatedAt = safeRemoteBundle.termsNoteUpdatedAt || safeRemoteBundle.updatedAt || '';
            CMS.safeSetItem(CMS.firmKey(activeFid, 'termsNote'), safeRemoteBundle.termsNote);
          }
        }
        if (isPlainObject(safeRemoteBundle.quoteMeta)) {
          var remQTs = parseTs(safeRemoteBundle.quoteMeta.updatedAt || safeRemoteBundle.updatedAt);
          var locQTs = parseTs((CMS.state.quoteMeta && CMS.state.quoteMeta.updatedAt) || '');
          var mergedQ = (!locQTs || (remQTs && remQTs >= locQTs))
            ? Object.assign({}, CMS.state.quoteMeta, safeMap(safeRemoteBundle.quoteMeta))
            : Object.assign({}, safeMap(safeRemoteBundle.quoteMeta), CMS.state.quoteMeta);
          CMS.state.quoteMeta = mergedQ;
          if (CMS.safeSetItem) CMS.safeSetItem(CMS.firmKey(activeFid, 'quoteMeta'), JSON.stringify(mergedQ));
        }
      }
    }
    return changed;
  }

  function ensureRequiredTabs(sid) {
    var encSid = encodeURIComponent(sid);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '?fields=sheets.properties.title')
      .then(function (meta) {
        var existing = ((meta && meta.sheets) || []).map(function (s) {
          return s && s.properties && s.properties.title;
        }).filter(Boolean);
        var reqs = [];
        if (existing.indexOf('CashMemos') === -1) reqs.push({ addSheet: { properties: { title: 'CashMemos' } } });
        if (existing.indexOf('Settings') === -1) reqs.push({ addSheet: { properties: { title: 'Settings' } } });
        if (!reqs.length) return true;
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + ':batchUpdate', {
          method: 'POST',
          body: JSON.stringify({ requests: reqs })
        }).then(function () { return true; });
      }).catch(function (err) {
        if (err && err.code === 'AUTH_EXPIRED') throw err;
        return false;
      });
  }

  function pullData(expectedFirmId, spreadsheetIdOverride) {
    if (isRestoreInProgress()) return Promise.reject(new Error('Drive sync paused while a backup restore is in progress.'));
    var fid = expectedFirmId || CMS.state.activeFirmId;
    if (fid !== CMS.state.activeFirmId) return Promise.resolve(false);
    var sid = spreadsheetIdOverride || CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    var encSid = encodeURIComponent(sid);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:C2')
      .catch(function (err) {
        // Self-heal missing tabs while ALWAYS preserving Settings!A2:C2 (never drop partyPricing!)
        if (err && (err.status === 400 || err.status === 404 || err.code === 'SHEET_MISSING')) {
          return ensureRequiredTabs(sid).then(function () {
            return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:C2');
          });
        }
        throw err;
      })
      .then(function (res) {
        if (isRestoreInProgress()) throw new Error('Drive sync aborted because a backup restore started.');
        if (fid !== CMS.state.activeFirmId) return false;
        if (!res || !Array.isArray(res.valueRanges)) return false;
        var rows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        cloudRowCountByFirm[fid] = rows.length + 1;
        hasPulledRemoteByFirm[fid] = true;
        cloudMemoNosByFirm[fid] = rows.map(function (r) { return String((r && r[0]) || '').trim(); }).filter(Boolean);
        var setRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        var remoteProfile = null;
        var remoteBundle = null;
        var remotePartyPricing = null;
        if (setRows.length && setRows[0][0]) {
          try { remoteProfile = JSON.parse(setRows[0][0]); } catch (e) { throw new Error('Corrupt remote ProfileJSON in Settings!A2.'); }
        }
        if (setRows.length && setRows[0][1]) {
          try { remoteBundle = JSON.parse(setRows[0][1]); } catch (e) { throw new Error('Corrupt remote FirmBundleJSON in Settings!B2.'); }
        }
        if (setRows.length && setRows[0][2]) {
          try { remotePartyPricing = JSON.parse(setRows[0][2]); } catch (e) { throw new Error('Corrupt remote PartyPricingJSON in Settings!C2.'); }
        }
        if (remoteProfile != null && !isPlainObject(remoteProfile)) {
          throw new Error('Malformed remote ProfileJSON in Settings!A2.');
        }
        if (remoteBundle != null && !isPlainObject(remoteBundle)) {
          throw new Error('Malformed remote FirmBundleJSON in Settings!B2.');
        }
        if (remotePartyPricing != null && !isPlainObject(remotePartyPricing)) {
          throw new Error('Malformed remote PartyPricingJSON in Settings!C2.');
        }
        if (remoteBundle && remoteBundle.partyPricing != null && !isPlainObject(remoteBundle.partyPricing)) {
          throw new Error('Malformed remote partyPricing inside Settings!B2.');
        }
        if (remotePartyPricing) {
          remoteBundle = Object.assign({}, remoteBundle || {}, {
            partyPricing: Object.assign({}, (remoteBundle && remoteBundle.partyPricing) || {}, remotePartyPricing)
          });
        }
        var activeEmail = String((CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail) || '').trim().toLowerCase();
        var remoteEmail = String((remoteProfile && remoteProfile.connectedEmail) || (remoteBundle && remoteBundle.connectedEmail) || '').trim().toLowerCase();
        if (activeEmail && remoteEmail && remoteEmail !== activeEmail) {
          throw new Error('Cross-account Drive sheet blocked: sheet belongs to ' + remoteEmail + ', active account is ' + activeEmail + '.');
        }
        var remoteShopCheck = String((remoteProfile && remoteProfile.shopName) || '').trim();
        var remoteConfiguredCheck = Boolean(remoteShopCheck && remoteShopCheck !== 'YOUR SHOP NAME' && remoteShopCheck !== 'My Business');
        var remoteHasDataCheck = Boolean((rows && rows.length > 0) || remoteConfiguredCheck);
        var localMergeRes = (CMS.firms && typeof CMS.firms.resolvePendingLocalMerge === 'function')
          ? CMS.firms.resolvePendingLocalMerge({ email: activeEmail, remoteHasData: remoteHasDataCheck, remoteShopName: remoteShopCheck })
          : { merged: false };
        var sameFirmReattach = Boolean(
          (remoteProfile && remoteProfile.firmId && remoteProfile.firmId === fid) ||
          (remoteBundle && remoteBundle.firmId && remoteBundle.firmId === fid)
        );
        // OPTION 3: If this device was used offline (unlinked) AND Drive already has existing data,
        // require explicit confirmation, clone ALL 33 firm modules into a separate offline Profile,
        // and completely clear active business modules so ZERO offline data leaks into the cloud firm.
        if (!localMergeRes.merged && !wasLinkedBeforeSync && !sameFirmReattach && CMS.firms && CMS.firms.cloneActiveAsNewFirm) {
          var lpCheck = CMS.state.profile || {};
          var localShop = String(lpCheck.shopName || '').trim();
          var localHasBills = Object.keys(CMS.state.memos || {}).length > 0;
          var localConfigured = Boolean(localShop && localShop !== 'YOUR SHOP NAME' && localShop !== 'My Business');
          var remoteShop = String((remoteProfile && remoteProfile.shopName) || '').trim();
          var remoteConfigured = Boolean(remoteShop && remoteShop !== 'YOUR SHOP NAME');
          var remoteHasData = (rows && rows.length > 0) || remoteConfigured;

          if ((localHasBills || localConfigured) && remoteHasData) {
            if (isRestoreInProgress()) throw new Error('Cannot clone firm while a backup restore is in progress.');
            var desiredLocalName = localConfigured ? localShop : 'Offline Profile';
            if (remoteConfigured && desiredLocalName.toLowerCase() === remoteShop.toLowerCase()) {
              desiredLocalName = desiredLocalName + ' (1)';
            }
            var confirmMsg = 'Existing Google Drive data was found for "' + (remoteShop || 'Cloud Firm') + '".\n\n' +
              'To keep both separate, your current offline firm (including inventory, FIFO & accounting) will be cloned as "' + desiredLocalName + '", and the cloud firm will be restored into this slot.\n\nProceed?';
            if (typeof confirm !== 'function') {
              throw new Error('Browser confirmation dialog is unavailable. Sync aborted to protect offline firm data.');
            }
            if (!confirm(confirmMsg)) {
              throw new Error('Sync cancelled to keep offline firm data unchanged.');
            }
            var savedOfflineMeta = CMS.firms.cloneActiveAsNewFirm(desiredLocalName);
            if (!savedOfflineMeta || !savedOfflineMeta.firmId || !CMS.firms.clearActiveFirmBusinessModules) {
              throw new Error('Offline firm isolation could not be guaranteed. Sync aborted.');
            }
            CMS.firms.clearActiveFirmBusinessModules(lpCheck);
            CMS.showToast('Old cloud profile restored! Offline data saved separately as "' + savedOfflineMeta.name + '"');
          }
        }
        mergeRemoteData(rows, remoteProfile, fid, remoteBundle);
        if (fid === CMS.state.activeFirmId && CMS.state.driveMeta) {
          CMS.state.driveMeta.lastSyncedAt = new Date().toISOString();
          CMS.state.driveMeta.lastCloudRowCount = rows.length;
          if (CMS.saveDriveMeta) CMS.saveDriveMeta();
          else CMS.saveProfile({ touchUpdatedAt: false });
        }
        var dInfo = lastPullDiagByFirm[fid] || {};
        dInfo.spreadsheetId = sid;
        dInfo.pulledAt = new Date().toISOString();
        lastPullDiagByFirm[fid] = dInfo;
        if (typeof console !== 'undefined' && console.info) {
          console.info('[CMS Drive Pull]', {
            spreadsheetId: sid,
            rowsFetched: rows.length,
            activeFirmId: fid,
            remoteMemoFirmIds: dInfo.remoteMemoFirmIds || [],
            isLocalFreshForMemos: Boolean(dInfo.isLocalFreshForMemos),
            mergedCount: dInfo.mergedCount || 0,
            totalLocalMemos: Object.keys(CMS.state.memos || {}).length
          });
        }
        return true;
      });
  }

  function buildValidatedRows(expectedFirmId) {
    var fid = expectedFirmId || CMS.state.activeFirmId;
    var header = ['MemoNo', 'MemoDate', 'ClientName', 'Location', 'ClientMobile', 'PaymentStatus', 'NetTotal', 'UpdatedAt', 'PayloadJSON'];
    var rows = [header];
    var keys = Object.keys(CMS.state.memos).sort();
    keys.forEach(function (k) {
      if (CMS.state.deletedTombstones[k]) return;
      var m = CMS.state.memos[k];
      if (!m || !m.memoNo) return;
      var stamped = Object.assign({}, m, { firmId: fid });
      var serialized = JSON.stringify(stamped);
      if (!serialized || serialized.length < 2) return;
      rows.push([
        String(stamped.memoNo),
        String(stamped.memoDate || ''),
        String(stamped.clientName || ''),
        String(stamped.location || ''),
        String(stamped.clientMobile || ''),
        String(stamped.paymentStatus || 'none'),
        Number(stamped.netTotal || 0),
        String(stamped.updatedAt || new Date().toISOString()),
        serialized
      ]);
    });
    return rows;
  }

  function showDriveConflictModal(info) {
    if (typeof document === 'undefined' || !document.body) {
      return Promise.resolve('dismiss');
    }
    var existing = document.getElementById('cmsDriveConflictModalBackdrop');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var remoteDataRows = Number((info && info.remoteDataRows) || 0);
    var localActiveRows = Number((info && info.localActiveRows) || 0);
    var bodyText = localActiveRows === 0
      ? ('Local storage has 0 bills while Google Drive has ' + remoteDataRows + ' existing bill(s). Choose "Get Synch" to load your Drive bills into this device, or "Keep Fresh" to keep your current local state without wiping Drive.')
      : ('Google Drive has ' + remoteDataRows + ' bill(s), while local storage has ' + localActiveRows + ' bill(s). Choose "Get Synch" to load bills from Google Drive, or "Keep Fresh" to keep your current local state without overwriting Drive.');

    return new Promise(function (resolve) {
      var settled = false;
      var backdrop = document.createElement('div');
      backdrop.id = 'cmsDriveConflictModalBackdrop';
      backdrop.className = 'modal-backdrop open';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'cmsDriveConflictTitle');
      backdrop.style.zIndex = '10050';

      backdrop.innerHTML =
        '<div class="modal-card" style="max-width:440px;width:calc(100% - 32px);padding:20px;border-radius:14px">' +
          '<h3 id="cmsDriveConflictTitle" style="margin:0 0 8px;font-size:16px;font-weight:700">Google Drive Has Existing Bills</h3>' +
          '<p class="muted" style="margin:0 0 18px;font-size:13px;line-height:1.5">' + CMS.esc(bodyText) + '</p>' +
          '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">' +
            '<button type="button" class="btn" id="cmsDriveConflictKeepFreshBtn">Keep Fresh</button>' +
            '<button type="button" class="btn btn-primary" id="cmsDriveConflictGetSynchBtn">Get Synch</button>' +
          '</div>' +
        '</div>';

      function finish(choice) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        resolve(choice);
      }

      function onKeyDown(e) {
        if (e && e.key === 'Escape') {
          e.preventDefault();
          finish('dismiss');
        }
      }

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish('dismiss');
      });

      document.body.appendChild(backdrop);
      document.addEventListener('keydown', onKeyDown, true);

      var getSynchBtn = document.getElementById('cmsDriveConflictGetSynchBtn');
      var keepFreshBtn = document.getElementById('cmsDriveConflictKeepFreshBtn');
      if (getSynchBtn) {
        getSynchBtn.addEventListener('click', function () { finish('get_synch'); });
        try { getSynchBtn.focus(); } catch (e) {}
      }
      if (keepFreshBtn) {
        keepFreshBtn.addEventListener('click', function () { finish('keep_fresh'); });
      }
    });
  }

  function pushData(expectedFirmId, spreadsheetIdOverride, pushOpts) {
    if (isRestoreInProgress()) return Promise.reject(new Error('Drive sync paused while a backup restore is in progress.'));
    var fid = expectedFirmId || CMS.state.activeFirmId;
    if (fid !== CMS.state.activeFirmId) return Promise.resolve(false);
    var sid = spreadsheetIdOverride || CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    if (!hasPulledRemoteByFirm[fid]) {
      return pullData(fid, sid).then(function (pulled) {
        if (pulled !== true) return false;
        return pushData(fid, sid, pushOpts);
      });
    }
    var activeFirmMeta = (CMS.firms && CMS.firms.getById) ? CMS.firms.getById(fid) : null;
    var localShopName = String((CMS.state.profile && CMS.state.profile.shopName) || '').trim();
    var isBlankPlaceholder = Boolean(
      activeFirmMeta && activeFirmMeta.isAccountPlaceholder &&
      (!localShopName || localShopName === 'YOUR SHOP NAME' || localShopName === 'My Business') &&
      Object.keys(CMS.state.memos || {}).length === 0
    );
    if (isBlankPlaceholder && (cloudRowCountByFirm[fid] || 0) > 1) {
      return Promise.resolve(true);
    }
    var rows = buildValidatedRows(fid);
    var localActiveRows = Math.max(0, rows.length - 1);
    var remoteDataRows = Math.max(0, (cloudRowCountByFirm[fid] || 1) - 1);
    var tombstones = CMS.state.deletedTombstones || {};
    var remoteNos = Array.isArray(cloudMemoNosByFirm[fid]) ? cloudMemoNosByFirm[fid] : [];
    var unexplainedMissing = remoteNos.length > 0
      ? remoteNos.filter(function (no) { return !CMS.state.memos[no] && !tombstones[no]; }).length
      : Math.max(0, (remoteDataRows - localActiveRows) - Object.keys(tombstones).length);

    if (localActiveRows === 0 && remoteDataRows > 0 && unexplainedMissing > 0) {
      // Re-check live CMS.state.memos right before blocking so stale 0-count checks never fire after a pull
      rows = buildValidatedRows(fid);
      localActiveRows = Math.max(0, rows.length - 1);
      unexplainedMissing = remoteNos.length > 0
        ? remoteNos.filter(function (no) { return !CMS.state.memos[no] && !tombstones[no]; }).length
        : Math.max(0, (remoteDataRows - localActiveRows) - Object.keys(tombstones).length);
    }
    var isEmptyConflict = (localActiveRows === 0 && remoteDataRows > 0 && unexplainedMissing > 0);
    var isShrinkConflict = (!isEmptyConflict && remoteDataRows > localActiveRows && unexplainedMissing > 0);
    if (isEmptyConflict || isShrinkConflict) {
      var explicitAllowed = isEmptyConflict
        ? Boolean(pushOpts && pushOpts.confirmFullWipe === true)
        : Boolean(pushOpts && pushOpts.confirmOverwrite === true);
      if (!explicitAllowed) {
        var blockMsg = isEmptyConflict
          ? ('Sync push blocked: local records are empty while Drive has ' + remoteDataRows + ' existing bill(s).')
          : ('Sync push blocked: remote row count (' + remoteDataRows + ') exceeds local (' + localActiveRows + ') without matching deletion tombstones.');
        if (pushOpts && pushOpts.interactive === false) {
          return Promise.reject(new Error(blockMsg));
        }
        return showDriveConflictModal({
          remoteDataRows: remoteDataRows,
          localActiveRows: localActiveRows,
          unexplainedMissing: unexplainedMissing
        }).then(function (choice) {
          if (choice === 'get_synch') {
            return pullData(fid, sid).then(function (pulled) {
              if (pulled !== true) {
                throw new Error('Drive pull did not complete. Remote sheet was not modified.');
              }
              queuedAutoSync = false;
              if (fid === CMS.state.activeFirmId) {
                CMS.state.pendingSync = false;
                CMS.saveMemos();
                cloudRowCountByFirm[fid] = Math.max(cloudRowCountByFirm[fid] || 1, Object.keys(CMS.state.memos || {}).length + 1);
              }
              return true;
            });
          }
          return Promise.reject(new Error(blockMsg));
        });
      }
    }
    var activeEmail = String((CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail) || '').trim().toLowerCase();
    var profilePayload = Object.assign({}, CMS.state.profile, {
      firmId: fid,
      connectedEmail: activeEmail || (CMS.state.profile && CMS.state.profile.connectedEmail) || ''
    });
    var profileJson = JSON.stringify(profilePayload);
    if (!Array.isArray(rows) || rows.length < 1 || !profileJson) {
      return Promise.reject(new Error('Prepared sync payload failed validation.'));
    }

    // Validate ALL cell sizes BEFORE writing CashMemos or Settings so partial/silent overwrites never happen
    if (profileJson.length > 48000) {
      return Promise.reject(new Error('Profile data exceeds Google Sheets 48KB cell limit. Local and cloud data preserved.'));
    }
    var ppJson = JSON.stringify(CMS.state.partyPricing || {});
    if (ppJson.length > 48000) {
      return Promise.reject(new Error('Party-wise pricing exceeds Google Sheets 48KB cell limit (' + ppJson.length + ' chars). Sync aborted to prevent data loss; use Encrypted Backup (.cmsenc).'));
    }
    var firmBundle = {
      firmId: fid,
      connectedEmail: activeEmail,
      profileName: (activeFirmMeta && activeFirmMeta.name) || '',
      gstCfg: CMS.state.gstCfg || {},
      designCfg: CMS.state.designCfg || {},
      modeDesigns: CMS.state.modeDesigns || null,
      modeBranding: CMS.state.modeBranding || null,
      catalog: CMS.state.catalog || {},
      parties: CMS.state.parties || {},
      deletedTombstones: CMS.state.deletedTombstones || {},
      catalogTombstones: CMS.state.catalogTombstones || {},
      partyTombstones: CMS.state.partyTombstones || {},
      theme: CMS.state.theme || 'light',
      themeMode: (function () { try { return localStorage.getItem('cms_ui_theme_mode_v1') || ''; } catch (e) { return ''; } })(),
      themeUpdatedAt: CMS.state.themeUpdatedAt || '',
      accent: (function () { try { return localStorage.getItem('cms_ui_accent_v1') || ''; } catch (e) { return ''; } })(),
      accentUpdatedAt: (function () { try { return localStorage.getItem('cms_ui_accent_updated_v1') || ''; } catch (e) { return ''; } })(),
      qrLockDefault: Boolean(CMS.state.qrLockDefault),
      qrLockDefaultUpdatedAt: CMS.state.qrLockDefaultUpdatedAt || '',
      termsNote: CMS.state.termsNote || '',
      termsNoteUpdatedAt: CMS.state.termsNoteUpdatedAt || '',
      quoteMeta: CMS.state.quoteMeta || {},
      pinLockMeta: (CMS.pinLock && CMS.pinLock.getCloudMeta) ? CMS.pinLock.getCloudMeta() : null,
      updatedAt: new Date().toISOString()
    };
    var bundleJson = JSON.stringify(firmBundle);
    if (bundleJson.length > 48000 && firmBundle.modeBranding) {
      // Strip large base64 images from modeBranding if needed to stay under Google Sheets 48KB cell limit
      var liteMb = { updatedAt: firmBundle.modeBranding.updatedAt || '' };
      ['cash_memo', 'gst', 'quotation'].forEach(function (bm) {
        if (!firmBundle.modeBranding[bm]) return;
        liteMb[bm] = {
          showLogo: Boolean(firmBundle.modeBranding[bm].showLogo),
          showQr: Boolean(firmBundle.modeBranding[bm].showQr),
          showSig: Boolean(firmBundle.modeBranding[bm].showSig),
          upiId: firmBundle.modeBranding[bm].upiId || ''
        };
      });
      firmBundle.modeBranding = liteMb;
      bundleJson = JSON.stringify(firmBundle);
    }
    if (bundleJson.length > 48000) {
      return Promise.reject(new Error('Firm settings bundle exceeds Google Sheets 48KB cell limit (' + bundleJson.length + ' chars). Sync aborted; use Encrypted Backup (.cmsenc).'));
    }

    var encSid = encodeURIComponent(sid);
    var prevCount = cloudRowCountByFirm[fid] || 0;
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/CashMemos!A1?valueInputOption=RAW', {
      method: 'PUT',
      body: JSON.stringify({ values: rows })
    }).then(function () {
      if (isRestoreInProgress()) throw new Error('Drive sync aborted because a backup restore started.');
      if (prevCount > rows.length) {
        var clearRange = 'CashMemos!A' + (rows.length + 1) + ':I' + prevCount;
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/' + encodeURIComponent(clearRange) + ':clear', {
          method: 'POST',
          body: '{}'
        });
      }
      return true;
    }).then(function () {
      return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/Settings!A1?valueInputOption=RAW', {
        method: 'PUT',
        body: JSON.stringify({ values: [['ProfileJSON', 'FirmBundleJSON', 'PartyPricingJSON'], [profileJson, bundleJson, ppJson]] })
      }).catch(function (err) {
        // Fallback for older 2-column Settings sheet layout ONLY if combined payload fits safely <= 48KB
        if (err && err.status === 400) {
          var fallbackBundle = JSON.stringify(Object.assign({}, firmBundle, { partyPricing: CMS.state.partyPricing || {} }));
          if (fallbackBundle.length > 48000) {
            throw new Error('Legacy 2-column Settings cell limit exceeded (' + fallbackBundle.length + ' chars). Sync aborted to prevent data loss.');
          }
          return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/Settings!A1?valueInputOption=RAW', {
            method: 'PUT',
            body: JSON.stringify({ values: [['ProfileJSON', 'FirmBundleJSON'], [profileJson, fallbackBundle]] })
          });
        }
        throw err;
      });
    }).then(function (settingsRes) {
      if (settingsRes === false) {
        throw new Error('Settings sheet write did not complete. Pending sync preserved.');
      }
      cloudRowCountByFirm[fid] = rows.length;
      cloudMemoNosByFirm[fid] = rows.slice(1).map(function (r) { return String(r[0] || '').trim(); }).filter(Boolean);
      if (fid === CMS.state.activeFirmId) {
        CMS.state.driveMeta.lastSyncedAt = new Date().toISOString();
        CMS.state.driveMeta.lastCloudRowCount = Math.max(0, rows.length - 1);
        if (CMS.saveDriveMeta) CMS.saveDriveMeta();
        else CMS.saveProfile({ touchUpdatedAt: false });
        CMS.state.pendingSync = false;
        CMS.saveMemos();
        updateSyncBadge('idle');
      }
      return true;
    });
  }

  var wasLinkedBeforeSync = false;
  function runSerializedSync(forceAccountPicker, syncOpts) {
    var opts = syncOpts || {};
    var pullOnly = Boolean(opts.pullOnly);
    if (isRestoreInProgress()) {
      return Promise.reject(new Error('Drive sync paused while a backup restore is in progress.'));
    }
    var syncFirmId = CMS.state.activeFirmId;
    if (syncInFlight) {
      if (forceAccountPicker) {
        return syncInFlight.catch(function () {}).then(function () {
          return runSerializedSync(true, opts);
        });
      }
      queuedAutoSync = true;
      return syncInFlight;
    }
    wasLinkedBeforeSync = Boolean(CMS.state.driveMeta && CMS.state.driveMeta.spreadsheetId);
    updateSyncBadge('busy');
    var promptMode = forceAccountPicker ? 'select_account' : '';
    var allowCache = !forceAccountPicker;
    var pendingSheet = null;
    syncInFlight = requestToken(promptMode, allowCache, false)
      .then(function () { return accountBindPromise || Promise.resolve(); })
      .then(function () {
        syncFirmId = CMS.state.activeFirmId;
        wasLinkedBeforeSync = Boolean(CMS.state.driveMeta && CMS.state.driveMeta.spreadsheetId);
      })
      .then(findOrCreateSheet)
      .then(function (sheetInfo) {
        pendingSheet = (sheetInfo && typeof sheetInfo === 'object') ? sheetInfo : { spreadsheetId: sheetInfo, spreadsheetName: getActiveSheetName() };
        if (!pendingSheet.spreadsheetId) throw new Error('Failed to resolve Drive spreadsheet.');
        return pullData(syncFirmId, pendingSheet.spreadsheetId);
      })
      .then(function (pulled) {
        if (pulled !== true) {
          throw new Error('Drive pull did not complete. Binding not updated.');
        }
        // Commit binding ONLY after pull validation, Option-3 confirmation/clone & merge succeed for this firm
        if (syncFirmId === CMS.state.activeFirmId && pendingSheet && pendingSheet.spreadsheetId) {
          CMS.state.driveMeta.spreadsheetId = pendingSheet.spreadsheetId;
          if (pendingSheet.spreadsheetName) {
            CMS.state.driveMeta.spreadsheetName = pendingSheet.spreadsheetName;
          }
          if (CMS.saveDriveMeta) CMS.saveDriveMeta();
          else CMS.saveProfile({ touchUpdatedAt: false });
        }
        if (pullOnly) {
          queuedAutoSync = false;
          if (syncFirmId === CMS.state.activeFirmId) {
            CMS.state.pendingSync = false;
            CMS.saveMemos();
            cloudRowCountByFirm[syncFirmId] = Math.max(cloudRowCountByFirm[syncFirmId] || 1, Object.keys(CMS.state.memos || {}).length + 1);
          }
          return true;
        }
        return pushData(syncFirmId, pendingSheet.spreadsheetId, { interactive: !opts.background });
      })
      .then(function (pushed) {
        if (pushed !== true) {
          throw new Error('Drive sync did not complete. Pending sync preserved.');
        }
        if (syncFirmId === CMS.state.activeFirmId) {
          updateSyncBadge('idle');
          if (CMS.applyProfileToUI) CMS.applyProfileToUI();
          if (CMS.uiPolish && CMS.uiPolish.syncAppearanceFromStorage) CMS.uiPolish.syncAppearanceFromStorage();
          if (CMS.settings && CMS.settings.syncForms) CMS.settings.syncForms();
          if (CMS.designer && CMS.designer.applyToSheets) CMS.designer.applyToSheets();
          if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(false);
          if (CMS.khata) CMS.khata.render();
          if (CMS.refreshDashboard) CMS.refreshDashboard();
          if (CMS.license && CMS.license.refreshUI) CMS.license.refreshUI();
          if (CMS.driveSnapshot && CMS.driveSnapshot.refreshSnapshotStatusUI) CMS.driveSnapshot.refreshSnapshotStatusUI();
        }
        if (pullOnly) {
          var countsAfter = getRowCounts(syncFirmId);
          return {
            pulled: true,
            rowCount: Math.max(countsAfter.localActiveRows, countsAfter.remoteDataRows),
            diag: lastPullDiagByFirm[syncFirmId] || null
          };
        }
        return true;
      })
      .catch(function (err) {
        if (err && err.code === 'AUTH_EXPIRED') {
          clearCachedToken(syncFirmId);
        }
        if (syncFirmId === CMS.state.activeFirmId) {
          CMS.state.pendingSync = true;
          CMS.saveMemos();
          updateSyncBadge('error', (err && err.message) || 'Sync failed');
        }
        throw err;
      })
      .finally(function () {
        syncInFlight = null;
        if (pullOnly) {
          queuedAutoSync = false;
          return;
        }
        if (queuedAutoSync) {
          queuedAutoSync = false;
          if (!isRestoreInProgress()) pushIfConnected();
        }
      });
    return syncInFlight;
  }

  function connectAndSync(forceAccountPicker) {
    return runSerializedSync(Boolean(forceAccountPicker));
  }

  function pullFromDrive(forceAccountPicker) {
    return runSerializedSync(Boolean(forceAccountPicker), { pullOnly: true });
  }

  function getRowCounts(firmId) {
    var fid = firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    var memos = (fid === CMS.state.activeFirmId) ? (CMS.state.memos || {}) : {};
    var tombs = (fid === CMS.state.activeFirmId) ? (CMS.state.deletedTombstones || {}) : {};
    var localActiveRows = Object.keys(memos).filter(function (k) {
      return !tombs[k] && memos[k] && memos[k].memoNo;
    }).length;
    var remoteTotal = cloudRowCountByFirm[fid];
    if (typeof remoteTotal !== 'number' && fid === CMS.state.activeFirmId && CMS.state.driveMeta && typeof CMS.state.driveMeta.lastCloudRowCount === 'number') {
      remoteTotal = CMS.state.driveMeta.lastCloudRowCount + 1;
    }
    var remoteDataRows = Math.max(0, (remoteTotal || 1) - 1);
    return { localActiveRows: localActiveRows, remoteDataRows: remoteDataRows };
  }

  function pushIfConnected() {
    if (isRestoreInProgress()) {
      updateSyncBadge('idle');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updateSyncBadge('idle');
      return;
    }
    var dm = CMS.state.driveMeta;
    if (!dm || (!dm.spreadsheetId && !dm.connectedEmail)) {
      updateSyncBadge('idle');
      return;
    }
    var cached = getCachedToken();
    if (cached) {
      accessToken = cached;
      runSerializedSync(false, { background: true }).catch(function (err) {
        updateSyncBadge('error', (err && err.message) || 'Auto-sync failed');
      });
      return;
    }
    // Token expired: route through attemptSilentReconnect when available to deduplicate GIS calls
    var reconnectPromise = (CMS.driveAutoReconnect && typeof CMS.driveAutoReconnect.attemptSilentReconnect === 'function')
      ? CMS.driveAutoReconnect.attemptSilentReconnect('push_if_connected')
      : silentReconnect();
    reconnectPromise.then(function (ok) {
      if (ok) {
        return runSerializedSync(false, { background: true });
      }
      updateSyncBadge('idle');
    }).catch(function () {
      updateSyncBadge('idle');
    });
  }

  function signOut() {
    if (CMS.driveAutoReconnect && CMS.driveAutoReconnect.clearRefreshTimer) {
      CMS.driveAutoReconnect.clearRefreshTimer();
    }
    if (accessToken && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(accessToken, function () {}); } catch (e) {}
    }
    clearCachedToken();
    try { localStorage.removeItem(LAST_EMAIL_KEY); } catch (e) {}
    if (CMS.firms && typeof CMS.firms.switchToLocalVault === 'function') {
      if (CMS.saveDriveMeta) CMS.saveDriveMeta();
      CMS.firms.switchToLocalVault();
    } else {
      CMS.state.driveMeta.spreadsheetId = '';
      CMS.state.driveMeta.connectedEmail = '';
      CMS.state.driveMeta.permanentlyBound = false;
      if (CMS.saveDriveMeta) CMS.saveDriveMeta();
      else CMS.saveProfile({ touchUpdatedAt: false });
    }
    updateSyncBadge('idle');
    if (CMS.pinLock && CMS.pinLock.onAuthSignedOut) CMS.pinLock.onAuthSignedOut();
  }

  function requestAuthForPin() {
    return requestToken('', false, false);
  }

  function deleteSpreadsheetIfPossible(opts) {
    var o = opts || {};
    // Require explicit strict boolean confirmation before moving any Drive spreadsheet to trash
    if (!o || o.confirmed !== true) {
      return Promise.resolve(false);
    }
    var sid = CMS.state.driveMeta.spreadsheetId;
    var tok = accessToken || getCachedToken();
    if (!sid || !tok) return Promise.resolve(false);
    return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sid), {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + tok,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ trashed: true })
    }).then(function (r) { return r.ok || r.status === 404; }).catch(function () { return false; });
  }

  function onFirmSwitch() {
    accessToken = getCachedToken() || '';
    updateSyncBadge('idle');
    if (CMS.driveSnapshot && CMS.driveSnapshot.refreshSnapshotStatusUI) {
      CMS.driveSnapshot.refreshSnapshotStatusUI();
    }
    if (CMS.driveAutoReconnect && CMS.driveAutoReconnect.onFirmSwitch) {
      CMS.driveAutoReconnect.onFirmSwitch();
    }
  }

  function ensureConnectedToken(opts) {
    var o = opts || {};
    var cached = getCachedToken();
    if (cached && !o.forcePicker) {
      accessToken = cached;
      return Promise.resolve(true);
    }
    return requestToken(o.forcePicker ? 'select_account' : '', !o.forcePicker, Boolean(o.silentOnly))
      .then(function () { return Boolean(accessToken); });
  }

  function hasConnectedToken() {
    var cached = getCachedToken();
    if (cached) { accessToken = cached; return true; }
    return Boolean(accessToken);
  }

  function authorizedFetch(url, options) {
    if (!hasConnectedToken()) {
      return ensureConnectedToken({ silentOnly: true }).then(function (ok) {
        if (!ok) {
          var err = new Error('Google session expired. Tap Sync to reconnect.');
          err.code = 'AUTH_EXPIRED';
          throw err;
        }
        return apiFetch(url, options);
      });
    }
    return apiFetch(url, options);
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', function () {
      if (CMS.state && CMS.state.pendingSync) {
        pushIfConnected();
      }
    });
  }

  CMS.drive = {
    updateSyncBadge: updateSyncBadge,
    connectAndSync: connectAndSync,
    pullFromDrive: pullFromDrive,
    getRowCounts: getRowCounts,
    pushIfConnected: pushIfConnected,
    silentReconnect: silentReconnect,
    getTokenInfo: getTokenInfo,
    requestAuthForPin: requestAuthForPin,
    ensureConnectedToken: ensureConnectedToken,
    hasConnectedToken: hasConnectedToken,
    authorizedFetch: authorizedFetch,
    signOut: signOut,
    deleteSpreadsheetIfPossible: deleteSpreadsheetIfPossible,
    onFirmSwitch: onFirmSwitch,
    handleDriveAccountIdentity: handleDriveAccountIdentity,
    getActiveSheetName: getActiveSheetName,
    _mergeRemoteData: mergeRemoteData,
    _buildValidatedRows: buildValidatedRows,
    _pushData: pushData,
    _pullData: pullData
  };
})();
