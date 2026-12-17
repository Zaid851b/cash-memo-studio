/* ==========================================================================
   CASH MEMO STUDIO v35.4 — SAFE GOOGLE DRIVE & SHEETS SYNC ENGINE (drive-sync.js)
   Write-Before-Clear • Pull-Merge-Push • Conflict Resolution • Retry & Queue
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
  var lastCloudRowCount = 0;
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

  function updateSyncBadge(state, errMsg) {
    var dot = $('topSyncDot'), lbl = $('topSyncLabel'), setLbl = $('settingsDriveStatus');
    var count = Object.keys(CMS.state.memos).length;
    var dm = CMS.state.driveMeta;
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
      if (setLbl) setLbl.textContent = 'Sync Error: ' + lastSyncError + ' (Local data safe)';
      return;
    }
    if (isOffline) {
      if (dot) dot.className = 'sync-dot warn';
      if (lbl) lbl.textContent = 'Offline (' + count + ')';
      if (setLbl) setLbl.textContent = 'Offline — saved locally (' + count + ' bills)';
      return;
    }
    if (dm && dm.spreadsheetId) {
      if (CMS.state.pendingSync) {
        if (dot) dot.className = 'sync-dot warn';
        if (lbl) lbl.textContent = 'Pending (' + count + ')';
        if (setLbl) setLbl.textContent = 'Connected: ' + (dm.connectedEmail || 'Google Drive') + ' • Pending sync';
      } else {
        lastSyncError = '';
        if (dot) dot.className = 'sync-dot ok';
        if (lbl) lbl.textContent = 'Drive (' + count + ')';
        if (setLbl) setLbl.textContent = 'Synced: ' + (dm.connectedEmail || 'Google Drive Linked');
      }
    } else {
      if (dot) dot.className = 'sync-dot';
      if (lbl) lbl.textContent = 'Local (' + count + ')';
      if (setLbl) setLbl.textContent = 'Google Drive: Not Connected (Saved Locally)';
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
    }, function (netErr) {
      if (tries < 2) {
        return new Promise(function (resolve) { setTimeout(resolve, (tries + 1) * 900); })
          .then(function () { return apiFetch(url, options, tries + 1); });
      }
      throw new Error('Network error while contacting Google Drive.');
    });
  }

  function findOrCreateSheet() {
    var dm = CMS.state.driveMeta;
    var q = encodeURIComponent("name = 'Cash_Memo_Studio_Database' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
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
            properties: { title: 'Cash_Memo_Studio_Database' },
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

  // Merge remote records into local state without losing newer edits or resurrecting newer deletions
  function mergeRemoteData(rows, remoteProfile) {
    var changed = false;
    var seenKeys = {};

    (rows || []).forEach(function (r) {
      var key = String((r && r[0]) || '').trim();
      var payload = String((r && r[8]) || '').trim();
      if (!key || !payload || key === '__proto__' || key === 'constructor' || key === 'prototype') return;

      var rec;
      try { rec = JSON.parse(payload); } catch (e) { return; }
      if (!rec || typeof rec !== 'object') return;
      rec.memoNo = String(rec.memoNo || key).trim();
      var recTs = parseTs(rec.updatedAt || (r && r[7]));

      // Deduplicate if spreadsheet somehow had duplicate rows for same MemoNo (keep newest)
      if (seenKeys[key] && seenKeys[key] >= recTs) return;
      seenKeys[key] = recTs;

      // Reconcile deletion tombstone vs remote record timestamp
      var tombIso = CMS.state.deletedTombstones[key];
      if (tombIso) {
        var tombTs = parseTs(tombIso);
        if (tombTs >= recTs) return; // Local deletion is newer -> keep deleted
        delete CMS.state.deletedTombstones[key]; // Remote edit is newer -> restore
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
      var lp = CMS.state.profile;
      var localTsP = parseTs(lp.updatedAt);
      var remoteTsP = parseTs(remoteProfile.updatedAt);
      var merged = remoteTsP > localTsP
        ? Object.assign({}, lp, remoteProfile)
        : Object.assign({}, remoteProfile, lp);

      // Always preserve activated license and highest monotonic clock
      if (lp.licenseActivated || remoteProfile.licenseActivated) {
        merged.licenseActivated = true;
        merged.activatedCode = lp.activatedCode || remoteProfile.activatedCode || '';
      }
      merged.maxSeenClockMs = Math.max(Number(lp.maxSeenClockMs || 0), Number(remoteProfile.maxSeenClockMs || 0));
      merged.setupDone = true;
      CMS.state.profile = merged;
      CMS.saveProfile();
    }
    return changed;
  }

  function pullData() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    // Open-ended range A2:I supports unlimited rows (fixes 5,000-row truncation)
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sid) + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:A2')
      .then(function (res) {
        if (!res || !Array.isArray(res.valueRanges)) return false;
        var rows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        lastCloudRowCount = rows.length + 1; // +1 for header row
        var setRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        var remoteProfile = null;
        if (setRows.length && setRows[0][0]) {
          try { remoteProfile = JSON.parse(setRows[0][0]); } catch (e) {}
        }
        mergeRemoteData(rows, remoteProfile);
        return true;
      });
  }

  function buildValidatedRows() {
    var header = ['MemoNo', 'MemoDate', 'ClientName', 'Location', 'ClientMobile', 'PaymentStatus', 'NetTotal', 'UpdatedAt', 'PayloadJSON'];
    var rows = [header];
    var keys = Object.keys(CMS.state.memos).sort();
    keys.forEach(function (k) {
      if (CMS.state.deletedTombstones[k]) return;
      var m = CMS.state.memos[k];
      if (!m || !m.memoNo) return;
      var serialized = JSON.stringify(m);
      if (!serialized || serialized.length < 2) return;
      rows.push([
        String(m.memoNo),
        String(m.memoDate || ''),
        String(m.clientName || ''),
        String(m.location || ''),
        String(m.clientMobile || ''),
        String(m.paymentStatus || 'none'),
        Number(m.netTotal || 0),
        String(m.updatedAt || new Date().toISOString()),
        serialized
      ]);
    });
    return rows;
  }

  // SAFE WRITE-BEFORE-CLEAR: Never delete existing cloud rows before replacement PUT succeeds
  function pushData() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    var rows = buildValidatedRows();
    var profileJson = JSON.stringify(CMS.state.profile);
    if (!Array.isArray(rows) || rows.length < 1 || !profileJson) {
      return Promise.reject(new Error('Prepared sync payload failed validation.'));
    }

    var encSid = encodeURIComponent(sid);
    // Step 1: Write replacement rows FIRST (overwrites A1:I{rows.length} atomically)
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/CashMemos!A1?valueInputOption=RAW', {
      method: 'PUT',
      body: JSON.stringify({ values: rows })
    }).then(function () {
      // Step 2: ONLY AFTER write succeeds, clear leftover trailing rows if cloud previously had more rows
      if (lastCloudRowCount > rows.length) {
        var clearRange = 'CashMemos!A' + (rows.length + 1) + ':I' + lastCloudRowCount;
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/' + encodeURIComponent(clearRange) + ':clear', {
          method: 'POST',
          body: '{}'
        });
      }
      return true;
    }).then(function () {
      // Step 3: Write Settings/Profile
      return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/Settings!A1?valueInputOption=RAW', {
        method: 'PUT',
        body: JSON.stringify({ values: [['ProfileJSON'], [profileJson]] })
      });
    }).then(function () {
      lastCloudRowCount = rows.length;
      CMS.state.pendingSync = false;
      CMS.saveMemos();
      updateSyncBadge('idle');
      return true;
    });
  }

  function runSerializedSync(interactive) {
    if (syncInFlight) {
      if (!interactive) queuedAutoSync = true;
      return syncInFlight;
    }
    updateSyncBadge('busy');
    syncInFlight = requestToken(interactive ? 'consent' : '', !interactive)
      .then(findOrCreateSheet)
      .then(pullData)
      .then(pushData)
      .then(function () {
        updateSyncBadge('idle');
        if (CMS.applyProfileToUI) CMS.applyProfileToUI();
        if (CMS.khata) CMS.khata.render();
        if (CMS.refreshDashboard) CMS.refreshDashboard();
        return true;
      })
      .catch(function (err) {
        CMS.state.pendingSync = true;
        CMS.saveMemos();
        updateSyncBadge('error', (err && err.message) || 'Sync failed');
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

  // Auto-sync: always pulls & merges before pushing so multi-device edits never clobber each other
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
      // Surface status cleanly instead of silently swallowing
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

  CMS.drive = {
    updateSyncBadge: updateSyncBadge,
    connectAndSync: connectAndSync,
    pushIfConnected: pushIfConnected,
    signOut: signOut,
    deleteSpreadsheetIfPossible: deleteSpreadsheetIfPossible,
    // Exposed for automated unit & multi-device conflict testing
    _mergeRemoteData: mergeRemoteData,
    _buildValidatedRows: buildValidatedRows
  };
})();
