/* ==========================================================================
   CASH MEMO STUDIO v36.0 — MULTI-FIRM GOOGLE DRIVE & SHEETS SYNC ENGINE
   Firm-Isolated Spreadsheets • Write-Before-Clear • Pull-Merge-Push
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var CLIENT_ID = '547837493123-6u4l077jke41a94hhsc72uqokdietn3u.apps.googleusercontent.com';
  var SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
  var accessToken = '';
  var syncInFlight = null;
  var queuedAutoSync = false;
  var cloudRowCountByFirm = {};
  var lastSyncError = '';

  function parseTs(iso) {
    var t = Date.parse(String(iso || ''));
    return isNaN(t) ? 0 : t;
  }

  function getCachedToken() {
    try {
      var raw = sessionStorage.getItem('cashMemoStudio_DriveSession_v1') || localStorage.getItem(CMS.KEYS.DRIVE_TOKEN);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && obj.token && (!obj.exp || Date.now() < obj.exp - 60000)) return obj.token;
      }
    } catch (e) {}
    return '';
  }

  function clearCachedToken() {
    accessToken = '';
    try { sessionStorage.removeItem('cashMemoStudio_DriveSession_v1'); } catch (e) {}
    CMS.safeRemoveItem(CMS.KEYS.DRIVE_TOKEN);
  }

  function getActiveSheetName() {
    var dm = CMS.state.driveMeta || {};
    if (dm.spreadsheetName) return dm.spreadsheetName;
    var active = CMS.firms && CMS.firms.getActive ? CMS.firms.getActive() : null;
    if (active && active.isLegacyDefault) return 'Cash_Memo_Studio_Database';
    var clean = String((active && active.name) || CMS.state.profile.shopName || 'Business').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28) || 'Business';
    return 'Cash_Memo_Studio_Firm_' + clean + '_' + String(CMS.state.activeFirmId || '').slice(-6);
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
        if (setLbl) setLbl.textContent = firmName + ' — Synced to ' + getActiveSheetName() + ' (' + (dm.connectedEmail || 'Google Drive') + ')';
      }
    } else {
      if (dot) dot.className = 'sync-dot';
      if (lbl) lbl.textContent = 'Local (' + count + ')';
      if (setLbl) setLbl.textContent = firmName + ' — Google Drive: Not Connected (Saved Locally)';
    }
  }

  function requestToken(promptMode, allowCache) {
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
      var dm = CMS.state.driveMeta;
      var hint = (dm && dm.connectedEmail) ? dm.connectedEmail : '';
      var cfg = { client_id: CLIENT_ID, scope: SCOPES, callback: function () {} };
      if (hint) { cfg.hint = hint; cfg.login_hint = hint; }
      var client = google.accounts.oauth2.initTokenClient(cfg);
      client.callback = function (resp) {
        if (resp && resp.access_token) {
          accessToken = resp.access_token;
          var exp = Date.now() + ((Number(resp.expires_in) || 3500) * 1000);
          var payload = JSON.stringify({ token: accessToken, exp: exp });
          try { sessionStorage.setItem('cashMemoStudio_DriveSession_v1', payload); } catch (e) {}
          CMS.safeSetItem(CMS.KEYS.DRIVE_TOKEN, payload);
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: 'Bearer ' + accessToken }
          }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
            if (u && u.email) {
              CMS.state.driveMeta.connectedEmail = u.email.toLowerCase();
              CMS.state.driveMeta.permanentlyBound = true;
              CMS.saveProfile();
              updateSyncBadge('idle');
            }
          }).catch(function () {});
          resolve(accessToken);
        } else {
          reject(new Error((resp && (resp.error_description || resp.error)) || 'Google sign-in cancelled.'));
        }
      };
      var req = { prompt: promptMode != null ? promptMode : '' };
      if (hint) { req.hint = hint; req.login_hint = hint; }
      client.requestAccessToken(req);
    });
  }

  function apiFetch(url, options, attempt) {
    var tries = attempt || 0;
    var opts = Object.assign({}, options || {});
    opts.headers = Object.assign({
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json'
    }, opts.headers || {});

    return fetch(url, opts).then(function (res) {
      if (res.status === 401) {
        clearCachedToken();
        var authErr = new Error('Google session expired. Tap Sync to sign in again.');
        authErr.code = 'AUTH_EXPIRED';
        throw authErr;
      }
      if ((res.status === 429 || res.status >= 500) && tries < 2) {
        var delay = (tries + 1) * 900;
        return new Promise(function (resolve) { setTimeout(resolve, delay); })
          .then(function () { return apiFetch(url, options, tries + 1); });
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
          .then(function () { return apiFetch(url, options, tries + 1); });
      }
      throw new Error('Network error while contacting Google Drive.');
    });
  }

  function findOrCreateSheet() {
    var dm = CMS.state.driveMeta;
    var sheetTitle = getActiveSheetName();
    dm.spreadsheetName = sheetTitle;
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

    return check.then(function (ok) {
      if (ok) return dm.spreadsheetId;
      return apiFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)').then(function (d) {
        if (d && d.files && d.files.length) {
          dm.spreadsheetId = d.files[0].id;
          CMS.saveProfile();
          return dm.spreadsheetId;
        }
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
          method: 'POST',
          body: JSON.stringify({
            properties: { title: sheetTitle },
            sheets: [{ properties: { title: 'CashMemos' } }, { properties: { title: 'Settings' } }]
          })
        }).then(function (c) {
          if (!c || !c.spreadsheetId) throw new Error('Failed to create Drive spreadsheet.');
          dm.spreadsheetId = c.spreadsheetId;
          CMS.saveProfile();
          return dm.spreadsheetId;
        });
      });
    });
  }

  // Merge remote records strictly scoped to the active firmId
  function mergeRemoteData(rows, remoteProfile, expectedFirmId) {
    var activeFid = expectedFirmId || CMS.state.activeFirmId;
    var changed = false;
    var seenKeys = {};

    (rows || []).forEach(function (r) {
      var key = String((r && r[0]) || '').trim();
      var payload = String((r && r[8]) || '').trim();
      if (!key || !payload || key === '__proto__' || key === 'constructor' || key === 'prototype') return;

      var rec;
      try { rec = JSON.parse(payload); } catch (e) { return; }
      if (!rec || typeof rec !== 'object') return;
      // Strict firm isolation guard: never import a record stamped with a different firmId
      if (rec.firmId && rec.firmId !== activeFid) return;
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
      } else {
        var localTs = parseTs(local.updatedAt);
        if (recTs > localTs) {
          CMS.state.memos[key] = rec;
          changed = true;
        }
      }
    });

    if (changed) CMS.saveMemos();

    if (remoteProfile && typeof remoteProfile === 'object') {
      if (!remoteProfile.firmId || remoteProfile.firmId === activeFid) {
        var lp = CMS.state.profile;
        var localTsP = parseTs(lp.updatedAt);
        var remoteTsP = parseTs(remoteProfile.updatedAt);
        var merged = remoteTsP > localTsP
          ? Object.assign({}, lp, remoteProfile)
          : Object.assign({}, remoteProfile, lp);

        if (lp.licenseActivated || remoteProfile.licenseActivated) {
          merged.licenseActivated = true;
          merged.activatedCode = lp.activatedCode || remoteProfile.activatedCode || '';
        }
        merged.maxSeenClockMs = Math.max(Number(lp.maxSeenClockMs || 0), Number(remoteProfile.maxSeenClockMs || 0));
        merged.setupDone = true;
        CMS.state.profile = merged;
        CMS.saveProfile();
      }
    }
    return changed;
  }

  function pullData(expectedFirmId) {
    var fid = expectedFirmId || CMS.state.activeFirmId;
    if (fid !== CMS.state.activeFirmId) return Promise.resolve(false);
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sid) + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:A2')
      .then(function (res) {
        if (fid !== CMS.state.activeFirmId) return false;
        if (!res || !Array.isArray(res.valueRanges)) return false;
        var rows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        cloudRowCountByFirm[fid] = rows.length + 1;
        var setRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        var remoteProfile = null;
        if (setRows.length && setRows[0][0]) {
          try { remoteProfile = JSON.parse(setRows[0][0]); } catch (e) {}
        }
        mergeRemoteData(rows, remoteProfile, fid);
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

  function pushData(expectedFirmId) {
    var fid = expectedFirmId || CMS.state.activeFirmId;
    if (fid !== CMS.state.activeFirmId) return Promise.resolve(false);
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    var rows = buildValidatedRows(fid);
    var profilePayload = Object.assign({}, CMS.state.profile, { firmId: fid });
    var profileJson = JSON.stringify(profilePayload);
    if (!Array.isArray(rows) || rows.length < 1 || !profileJson) {
      return Promise.reject(new Error('Prepared sync payload failed validation.'));
    }

    var encSid = encodeURIComponent(sid);
    var prevCount = cloudRowCountByFirm[fid] || 0;
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/CashMemos!A1?valueInputOption=RAW', {
      method: 'PUT',
      body: JSON.stringify({ values: rows })
    }).then(function () {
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
        body: JSON.stringify({ values: [['ProfileJSON'], [profileJson]] })
      });
    }).then(function () {
      cloudRowCountByFirm[fid] = rows.length;
      if (fid === CMS.state.activeFirmId) {
        CMS.state.pendingSync = false;
        CMS.saveMemos();
        updateSyncBadge('idle');
      }
      return true;
    });
  }

  function runSerializedSync(interactive) {
    var syncFirmId = CMS.state.activeFirmId;
    if (syncInFlight) {
      if (!interactive) queuedAutoSync = true;
      return syncInFlight;
    }
    updateSyncBadge('busy');
    syncInFlight = requestToken(interactive ? 'consent' : '', !interactive)
      .then(findOrCreateSheet)
      .then(function () { return pullData(syncFirmId); })
      .then(function () { return pushData(syncFirmId); })
      .then(function () {
        if (syncFirmId === CMS.state.activeFirmId) {
          updateSyncBadge('idle');
          if (CMS.applyProfileToUI) CMS.applyProfileToUI();
          if (CMS.khata) CMS.khata.render();
          if (CMS.refreshDashboard) CMS.refreshDashboard();
        }
        return true;
      })
      .catch(function (err) {
        if (syncFirmId === CMS.state.activeFirmId) {
          CMS.state.pendingSync = true;
          CMS.saveMemos();
          updateSyncBadge('error', (err && err.message) || 'Sync failed');
        }
        throw err;
      })
      .finally(function () {
        syncInFlight = null;
        if (queuedAutoSync) {
          queuedAutoSync = false;
          pushIfConnected();
        }
      });
    return syncInFlight;
  }

  function connectAndSync(interactive) {
    return runSerializedSync(Boolean(interactive));
  }

  function pushIfConnected() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updateSyncBadge('idle');
      return;
    }
    var cached = getCachedToken();
    if (cached) accessToken = cached;
    if (!accessToken || !CMS.state.driveMeta.spreadsheetId) {
      updateSyncBadge('idle');
      return;
    }
    runSerializedSync(false).catch(function (err) {
      updateSyncBadge('error', (err && err.message) || 'Auto-sync failed');
    });
  }

  function signOut() {
    if (accessToken && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(accessToken, function () {}); } catch (e) {}
    }
    clearCachedToken();
    CMS.state.driveMeta.spreadsheetId = '';
    CMS.state.driveMeta.connectedEmail = '';
    CMS.state.driveMeta.permanentlyBound = false;
    CMS.saveProfile();
    updateSyncBadge('idle');
  }

  function deleteSpreadsheetIfPossible() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    var tok = accessToken || getCachedToken();
    if (!sid || !tok) return Promise.resolve(false);
    return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sid), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + tok }
    }).then(function (r) { return r.ok || r.status === 404; }).catch(function () { return false; });
  }

  function onFirmSwitch() {
    updateSyncBadge('idle');
  }

  CMS.drive = {
    updateSyncBadge: updateSyncBadge,
    connectAndSync: connectAndSync,
    pushIfConnected: pushIfConnected,
    signOut: signOut,
    deleteSpreadsheetIfPossible: deleteSpreadsheetIfPossible,
    onFirmSwitch: onFirmSwitch,
    getActiveSheetName: getActiveSheetName,
    _mergeRemoteData: mergeRemoteData,
    _buildValidatedRows: buildValidatedRows
  };
})();
