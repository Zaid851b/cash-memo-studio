/* ==========================================================================
   CASH MEMO STUDIO — GOOGLE DRIVE & SHEETS SYNC ENGINE (drive-sync.js)
   Preserves exact Cash_Memo_Studio_Database schema (CashMemos!A1:I5000 + Settings)
   ========================================================================== */
(function () {
  'use strict';

  var GOOGLE_OAUTH_CLIENT_ID = '547837493123-6u4l077jke41a94hhsc72uqokdietn3u.apps.googleusercontent.com';
  var DRIVE_SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
  var accessToken = '';
  var tokenClient = null;
  var isConnectedLive = false;

  function loadCachedToken() {
    try {
      var raw = sessionStorage.getItem(CMS.KEYS.DRIVE_SESSION) || localStorage.getItem(CMS.KEYS.DRIVE_TOKEN);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.token && (!parsed.exp || Date.now() < parsed.exp - 60000)) {
          accessToken = parsed.token;
          return accessToken;
        }
      }
    } catch (e) {}
    return '';
  }

  function setSyncUi(status) {
    var dot = document.getElementById('topbarSyncDot');
    var lbl = document.getElementById('topbarSyncLabel');
    var setLbl = document.getElementById('settingsDriveStatus');
    var count = Object.keys(CMS.state.memos).length;
    var dm = CMS.state.driveMeta;

    if (dot) {
      dot.classList.remove('synced', 'syncing');
      if (status === 'syncing') dot.classList.add('syncing');
      else if (dm.spreadsheetId) dot.classList.add('synced');
    }
    if (lbl) {
      if (status === 'syncing') lbl.textContent = 'Syncing…';
      else if (dm.spreadsheetId && isConnectedLive) lbl.textContent = 'Synced (' + count + ')';
      else if (dm.spreadsheetId) lbl.textContent = 'Drive Linked';
      else lbl.textContent = 'Local (' + count + ')';
    }
    if (setLbl) {
      setLbl.textContent = dm.spreadsheetId
        ? ('Connected: ' + (dm.connectedEmail || 'Google Drive') + ' • Sheet Ready')
        : 'Not connected — records are saved locally on this device';
    }
  }

  function requestToken(promptMode, allowCached) {
    return new Promise(function (resolve, reject) {
      if (allowCached !== false) {
        var c = loadCachedToken();
        if (c) { resolve(c); return; }
      }
      if (!window.google || !google.accounts || !google.accounts.oauth2) {
        reject(new Error('Google Sign-In library is still loading. Try again in 2 seconds.'));
        return;
      }
      var lockedEmail = (CMS.state.driveMeta.connectedEmail || '').trim().toLowerCase();
      var cfg = { client_id: GOOGLE_OAUTH_CLIENT_ID, scope: DRIVE_SCOPES, callback: function () {} };
      if (lockedEmail && promptMode !== 'select_account') {
        cfg.hint = lockedEmail;
        cfg.login_hint = lockedEmail;
      }
      tokenClient = google.accounts.oauth2.initTokenClient(cfg);
      tokenClient.callback = function (resp) {
        if (resp && resp.access_token) {
          accessToken = resp.access_token;
          var exp = Date.now() + ((Number(resp.expires_in) || 3500) * 1000);
          var payload = JSON.stringify({ token: accessToken, exp: exp });
          try {
            sessionStorage.setItem(CMS.KEYS.DRIVE_SESSION, payload);
            localStorage.setItem(CMS.KEYS.DRIVE_TOKEN, payload);
          } catch (e) {}
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: 'Bearer ' + accessToken }
          }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
            if (u && u.email) {
              CMS.state.driveMeta.connectedEmail = String(u.email).trim().toLowerCase();
              CMS.state.driveMeta.permanentlyBound = true;
              CMS.saveProfile();
              setSyncUi('idle');
            }
          }).catch(function () {});
          resolve(accessToken);
        } else {
          reject(new Error((resp && (resp.error_description || resp.error)) || 'Google Sign-In cancelled.'));
        }
      };
      var reqOpts = { prompt: promptMode != null ? promptMode : '' };
      if (lockedEmail && promptMode !== 'select_account') {
        reqOpts.hint = lockedEmail;
        reqOpts.login_hint = lockedEmail;
      }
      tokenClient.requestAccessToken(reqOpts);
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

  function createSpreadsheet() {
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: 'Cash_Memo_Studio_Database' },
        sheets: [{ properties: { title: 'CashMemos' } }, { properties: { title: 'Settings' } }]
      })
    }).then(function (created) {
      if (!created || !created.spreadsheetId) throw new Error('Could not create Google Sheet.');
      CMS.state.driveMeta.spreadsheetId = created.spreadsheetId;
      CMS.saveProfile();
      return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + created.spreadsheetId + '/values/CashMemos!A1:I1?valueInputOption=RAW', {
        method: 'PUT',
        body: JSON.stringify({ values: [['MemoNo', 'MemoDate', 'ClientName', 'Location', 'ClientMobile', 'PaymentStatus', 'NetTotal', 'UpdatedAt', 'PayloadJSON']] })
      }).then(function () { return created.spreadsheetId; });
    });
  }

  function findOrCreateSpreadsheet(forceNew) {
    var q = encodeURIComponent("name = 'Cash_Memo_Studio_Database' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
    var sid = CMS.state.driveMeta.spreadsheetId;
    var verify = (!forceNew && sid)
      ? apiFetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sid) + '?fields=id,trashed').then(function (m) { return Boolean(m && m.id && !m.trashed); }).catch(function () { return false; })
      : Promise.resolve(false);

    return verify.then(function (ok) {
      if (ok) return sid;
      CMS.state.driveMeta.spreadsheetId = '';
      CMS.saveProfile();
      return apiFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)').then(function (data) {
        if (data && Array.isArray(data.files) && data.files.length > 0) {
          CMS.state.driveMeta.spreadsheetId = data.files[0].id;
          CMS.saveProfile();
          return CMS.state.driveMeta.spreadsheetId;
        }
        return createSpreadsheet();
      });
    });
  }

  function pushAll() {
    if (!accessToken) {
      CMS.state.pendingSync = true;
      CMS.saveSyncState();
      return Promise.resolve(false);
    }
    setSyncUi('syncing');
    return findOrCreateSpreadsheet(false).then(function (sid) {
      var rows = [['MemoNo', 'MemoDate', 'ClientName', 'Location', 'ClientMobile', 'PaymentStatus', 'NetTotal', 'UpdatedAt', 'PayloadJSON']];
      Object.keys(CMS.state.memos).forEach(function (k) {
        if (CMS.state.deletedTombstones[k]) return;
        var m = CMS.state.memos[k];
        if (!m || !m.memoNo) return;
        rows.push([
          String(m.memoNo), String(m.memoDate || ''), String(m.clientName || ''),
          String(m.location || ''), String(m.clientMobile || ''), String(m.paymentStatus || 'none'),
          Number(m.netTotal || 0), String(m.updatedAt || new Date().toISOString()), JSON.stringify(m)
        ]);
      });
      var setRows = [['ProfileJSON'], [JSON.stringify(CMS.state.profile)]];
      return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/CashMemos!A1:I5000:clear', { method: 'POST', body: '{}' })
        .then(function () {
          return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/CashMemos!A1?valueInputOption=RAW', {
            method: 'PUT', body: JSON.stringify({ values: rows })
          });
        })
        .then(function () {
          return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values/Settings!A1?valueInputOption=RAW', {
            method: 'PUT', body: JSON.stringify({ values: setRows })
          });
        })
        .then(function () {
          CMS.state.pendingSync = false;
          CMS.saveSyncState();
          isConnectedLive = true;
          setSyncUi('idle');
          return true;
        });
    }).catch(function (err) {
      CMS.state.pendingSync = true;
      CMS.saveSyncState();
      setSyncUi('idle');
      throw err;
    });
  }

  function pullAll() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + sid + '/values:batchGet?ranges=CashMemos!A2:I5000&ranges=Settings!A2:A2')
      .then(function (res) {
        if (!res || !Array.isArray(res.valueRanges)) return false;
        Object.keys(CMS.state.deletedTombstones).forEach(function (dk) { delete CMS.state.memos[dk]; });
        var mRows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        mRows.forEach(function (r) {
          var key = String(r[0] || '').trim(), json = String(r[8] || '').trim();
          if (key && json && !CMS.state.deletedTombstones[key]) {
            try {
              var parsed = JSON.parse(json);
              var local = CMS.state.memos[key];
              if (!local || String(parsed.updatedAt || '') >= String(local.updatedAt || '')) {
                CMS.state.memos[key] = parsed;
              }
            } catch (e) {}
          }
        });
        CMS.saveMemos();
        CMS.enrichDirectoryFromMemos();

        var sRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        if (sRows.length && sRows[0][0]) {
          try {
            var rp = JSON.parse(sRows[0][0]);
            if (rp && typeof rp === 'object') {
              Object.assign(CMS.state.profile, rp, { setupDone: true });
              CMS.saveProfile();
            }
          } catch (e) {}
        }
        isConnectedLive = true;
        setSyncUi('idle');
        return true;
      });
  }

  function connectAndSync(interactive, selectAccount) {
    setSyncUi('syncing');
    var promptMode = selectAccount ? 'select_account' : (interactive ? 'consent' : '');
    return requestToken(promptMode, !selectAccount)
      .then(function () { return findOrCreateSpreadsheet(Boolean(selectAccount)); })
      .then(function () { return pullAll(); })
      .then(function () { return pushAll(); })
      .then(function () {
        if (window.CMSApp) CMSApp.refreshAllViews();
        return true;
      })
      .catch(function (err) {
        setSyncUi('idle');
        throw err;
      });
  }

  function signOut() {
    var tok = accessToken;
    accessToken = '';
    isConnectedLive = false;
    try {
      sessionStorage.removeItem(CMS.KEYS.DRIVE_SESSION);
      localStorage.removeItem(CMS.KEYS.DRIVE_TOKEN);
    } catch (e) {}
    if (tok && window.google && google.accounts && google.accounts.oauth2 && google.accounts.oauth2.revoke) {
      try { google.accounts.oauth2.revoke(tok, function () {}); } catch (e) {}
    }
    CMS.state.driveMeta.spreadsheetId = '';
    CMS.state.driveMeta.connectedEmail = '';
    CMS.state.driveMeta.permanentlyBound = false;
    CMS.saveProfile();
    setSyncUi('idle');
  }

  function deleteRemoteFile() {
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sid), {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + accessToken }
    }).then(function (r) { return r.ok || r.status === 404; }).catch(function () { return false; });
  }

  loadCachedToken();

  window.CMSDrive = {
    isConnected: function () { return Boolean(CMS.state.driveMeta.spreadsheetId && accessToken); },
    setSyncUi: setSyncUi,
    pushAll: pushAll,
    pullAll: pullAll,
    connectAndSync: connectAndSync,
    signOut: signOut,
    deleteRemoteFile: deleteRemoteFile
  };
})();
