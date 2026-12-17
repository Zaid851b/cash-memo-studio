/* ==========================================================================
   CASH MEMO STUDIO v35 — GOOGLE DRIVE & SHEETS SYNC ENGINE (drive-sync.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var CLIENT_ID = '547837493123-6u4l077jke41a94hhsc72uqokdietn3u.apps.googleusercontent.com';
  var SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
  var accessToken = '';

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

  function updateSyncBadge(state) {
    var dot = $('topSyncDot'), lbl = $('topSyncLabel'), setLbl = $('settingsDriveStatus');
    var count = Object.keys(CMS.state.memos).length;
    var dm = CMS.state.driveMeta;
    if (state === 'busy') {
      if (dot) dot.className = 'sync-dot busy';
      if (lbl) lbl.textContent = 'Syncing...';
      return;
    }
    if (dm && dm.spreadsheetId) {
      if (dot) dot.className = 'sync-dot ok';
      if (lbl) lbl.textContent = 'Drive (' + count + ')';
      if (setLbl) setLbl.textContent = 'Connected: ' + (dm.connectedEmail || 'Google Drive Linked');
    } else {
      if (dot) dot.className = 'sync-dot';
      if (lbl) lbl.textContent = 'Local (' + count + ')';
      if (setLbl) setLbl.textContent = 'Google Drive: Not Connected';
    }
  }

  function requestToken(promptMode, allowCache) {
    return new Promise(function (resolve, reject) {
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
          try {
            sessionStorage.setItem('cashMemoStudio_DriveSession_v1', payload);
            localStorage.setItem(CMS.KEYS.DRIVE_TOKEN, payload);
          } catch (e) {}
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

  function apiFetch(url, options) {
    var opts = Object.assign({}, options || {});
    opts.headers = Object.assign({
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json'
    }, opts.headers || {});
    return fetch(url, opts).then(function (res) {
      if (res.status === 401) { accessToken = ''; throw new Error('AUTH_EXPIRED'); }
      return res.json();
    });
  }

  function findOrCreateSheet() {
    var dm = CMS.state.driveMeta;
    var q = encodeURIComponent("name = 'Cash_Memo_Studio_Database' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
    var check = dm.spreadsheetId
      ? apiFetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(dm.spreadsheetId) + '?fields=id,trashed')
          .then(function (m) { return Boolean(m && m.id && !m.trashed); }).catch(function () { return false; })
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
          dm.spreadsheetId = c.spreadsheetId;
          CMS.saveProfile();
          return dm.spreadsheetId;
        });
      });
    });
  }

  function pullData() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values:batchGet?ranges=CashMemos!A2:I5000&ranges=Settings!A2:A2')
      .then(function (res) {
        if (!res || !Array.isArray(res.valueRanges)) return false;
        var rows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        var changed = false;
        rows.forEach(function (r) {
          var key = String(r[0] || '').trim(), payload = String(r[8] || '').trim();
          if (!key || !payload || CMS.state.deletedTombstones[key]) return;
          try {
            var rec = JSON.parse(payload);
            var local = CMS.state.memos[key];
            if (!local || String(rec.updatedAt || '') >= String(local.updatedAt || '')) {
              CMS.state.memos[key] = rec;
              changed = true;
            }
          } catch (e) {}
        });
        if (changed) CMS.saveMemos();
        var setRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        if (setRows.length && setRows[0][0]) {
          try {
            var rp = JSON.parse(setRows[0][0]);
            if (rp && typeof rp === 'object') {
              CMS.state.profile = Object.assign({}, CMS.state.profile, rp, { setupDone: true });
              CMS.saveProfile();
            }
          } catch (e) {}
        }
        return true;
      });
  }

  function pushData() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    var rows = [['MemoNo', 'MemoDate', 'ClientName', 'Location', 'ClientMobile', 'PaymentStatus', 'NetTotal', 'UpdatedAt', 'PayloadJSON']];
    Object.keys(CMS.state.memos).forEach(function (k) {
      if (CMS.state.deletedTombstones[k]) return;
      var m = CMS.state.memos[k];
      if (!m || !m.memoNo) return;
      rows.push([String(m.memoNo), String(m.memoDate || ''), String(m.clientName || ''), String(m.location || ''), String(m.clientMobile || ''), String(m.paymentStatus || 'none'), Number(m.netTotal || 0), String(m.updatedAt || ''), JSON.stringify(m)]);
    });
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/CashMemos!A1:I5000:clear', { method: 'POST', body: '{}' })
      .then(function () {
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/CashMemos!A1?valueInputOption=RAW', {
          method: 'PUT', body: JSON.stringify({ values: rows })
        });
      }).then(function () {
        return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/Settings!A1?valueInputOption=RAW', {
          method: 'PUT', body: JSON.stringify({ values: [['ProfileJSON'], [JSON.stringify(CMS.state.profile)]] })
        });
      }).then(function () {
        CMS.state.pendingSync = false;
        CMS.saveMemos();
        updateSyncBadge('idle');
        return true;
      });
  }

  function connectAndSync(interactive) {
    updateSyncBadge('busy');
    return requestToken(interactive ? 'consent' : '', !interactive)
      .then(findOrCreateSheet)
      .then(pullData)
      .then(pushData)
      .then(function () {
        updateSyncBadge('idle');
        if (CMS.applyProfileToUI) CMS.applyProfileToUI();
        if (CMS.khata) CMS.khata.render();
        if (CMS.refreshDashboard) CMS.refreshDashboard();
        return true;
      }).catch(function (err) {
        updateSyncBadge('idle');
        throw err;
      });
  }

  function pushIfConnected() {
    var cached = getCachedToken();
    if (cached) accessToken = cached;
    if (!accessToken || !CMS.state.driveMeta.spreadsheetId) return;
    pushData().catch(function () {});
  }

  function signOut() {
    if (accessToken && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(accessToken, function () {}); } catch (e) {}
    }
    accessToken = '';
    try {
      sessionStorage.removeItem('cashMemoStudio_DriveSession_v1');
      localStorage.removeItem(CMS.KEYS.DRIVE_TOKEN);
    } catch (e) {}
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
    deleteSpreadsheetIfPossible: deleteSpreadsheetIfPossible
  };
})();
