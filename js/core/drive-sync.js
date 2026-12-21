/* ==========================================================================
   CASH MEMO STUDIO v36.2 — MULTI-FIRM GOOGLE DRIVE & SHEETS SYNC ENGINE
   Per-Firm Token Cache • Silent Reconnect • 401 Auto-Retry • Write-Before-Clear
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var CLIENT_ID = '547837493123-6u4l077jke41a94hhsc72uqokdietn3u.apps.googleusercontent.com';
  var SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
  var LAST_EMAIL_KEY = 'cashMemoStudio_LastDriveEmail_v1';
  var accessToken = '';
  var syncInFlight = null;
  var queuedAutoSync = false;
  var cloudRowCountByFirm = {};
  var lastSyncError = '';

  function parseTs(iso) {
    var t = Date.parse(String(iso || ''));
    return isNaN(t) ? 0 : t;
  }

  function tokenStorageKey(firmId) {
    return CMS.firmKey(firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01', 'driveToken');
  }

  function getTokenInfo(firmId) {
    try {
      var fid = firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
      var raw = localStorage.getItem(tokenStorageKey(fid)) ||
        sessionStorage.getItem('cashMemoStudio_DriveSession_' + fid) ||
        (fid === 'firm_default_01' ? localStorage.getItem(CMS.KEYS.DRIVE_TOKEN) : '');
      if (raw) {
        var obj = JSON.parse(raw);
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
        }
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
    var payload = JSON.stringify({ token: token, exp: exp, email: recEmail, firmId: fid });
    try { sessionStorage.setItem('cashMemoStudio_DriveSession_' + fid, payload); } catch (e) {}
    CMS.safeSetItem(tokenStorageKey(fid), payload);
    if (fid === 'firm_default_01') CMS.safeSetItem(CMS.KEYS.DRIVE_TOKEN, payload);
    if (recEmail) CMS.safeSetItem(LAST_EMAIL_KEY, recEmail);
    if (CMS.driveAutoReconnect && CMS.driveAutoReconnect.scheduleRefresh) {
      CMS.driveAutoReconnect.scheduleRefresh(exp);
    }
    return exp;
  }

  function clearCachedToken(firmId) {
    var fid = firmId || (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
    accessToken = '';
    try { sessionStorage.removeItem('cashMemoStudio_DriveSession_' + fid); } catch (e) {}
    try { sessionStorage.removeItem('cashMemoStudio_DriveSession_v1'); } catch (e) {}
    CMS.safeRemoveItem(tokenStorageKey(fid));
    // Also remove legacy global token cache so expired/revoked tokens never cause an infinite 401 loop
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
      ? '<a class="btn btn-sm" href="https://docs.google.com/spreadsheets/d/' + encodeURIComponent(dm.spreadsheetId) + '/edit" target="_blank" rel="noopener">Open Google Sheet ↗</a>'
      : '';
    host.innerHTML =
      '<div class="sync-health-grid">' +
        '<div><span class="muted">Last Synced</span><strong>' + CMS.esc(lastSync) + '</strong></div>' +
        '<div><span class="muted">Local / Cloud Bills</span><strong>' + localCount + ' / ' + CMS.esc(String(cloudCount)) + '</strong></div>' +
        '<div><span class="muted">Target Sheet</span><strong class="mono" style="font-size:11.5px">' + CMS.esc(getActiveSheetName()) + '</strong></div>' +
      '</div>' +
      (sheetLink ? '<div style="margin-top:10px">' + sheetLink + '</div>' : '');
  }

  function getHintEmail() {
    var dm = CMS.state && CMS.state.driveMeta;
    if (dm && dm.connectedEmail) return dm.connectedEmail;
    try { return localStorage.getItem(LAST_EMAIL_KEY) || ''; } catch (e) { return ''; }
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
      var timeoutId = silentOnly ? setTimeout(function () {
        if (!settled) { settled = true; reject(new Error('Silent reconnect timed out')); }
      }, 9000) : null;

      var cfg = {
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: function (resp) {
          if (settled) return;
          settled = true;
          if (timeoutId) clearTimeout(timeoutId);
          if (resp && resp.access_token) {
            accessToken = resp.access_token;
            saveToken(accessToken, resp.expires_in, hint);
            fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: 'Bearer ' + accessToken }
            }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
              if (u && u.email) {
                var em = u.email.toLowerCase();
                CMS.state.driveMeta.connectedEmail = em;
                CMS.state.driveMeta.permanentlyBound = true;
                CMS.safeSetItem(LAST_EMAIL_KEY, em);
                saveToken(accessToken, resp.expires_in, em);
                CMS.saveProfile();
                updateSyncBadge('idle');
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
        clearCachedToken();
        // Transparent silent token renewal & single auto-retry before failing
        if (!retriedAuth) {
          return requestToken('', false, true).then(function () {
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
        // Detect if this is a brand-new/unconfigured device so fresh local timestamp NEVER overwrites existing cloud profile
        var isLocalFresh = !lp.setupDone || !lp.shopName || lp.shopName === 'YOUR SHOP NAME' || lp.shopName === 'My Business';
        var isRemoteConfigured = Boolean(remoteProfile.shopName && remoteProfile.shopName !== 'YOUR SHOP NAME');
        var preferRemote = (isLocalFresh && isRemoteConfigured) || (remoteTsP >= localTsP);
        var merged = preferRemote
          ? mergeNonEmptyFields(lp, remoteProfile, { setupDone: true, licenseActivated: true, activatedCode: true, trialStartedAt: true, maxSeenClockMs: true })
          : mergeNonEmptyFields(remoteProfile, lp, { setupDone: true, licenseActivated: true, activatedCode: true, trialStartedAt: true, maxSeenClockMs: true });
        if (!isMeaningfulShopName(merged.shopName) && isMeaningfulShopName(remoteProfile.shopName)) {
          merged.shopName = remoteProfile.shopName;
        }
        if (!isMeaningfulShopName(merged.shopName) && isMeaningfulShopName(lp.shopName)) {
          merged.shopName = lp.shopName;
        }

        if (lp.licenseActivated || remoteProfile.licenseActivated) {
          merged.licenseActivated = true;
          merged.activatedCode = lp.activatedCode || remoteProfile.activatedCode || '';
        }
        merged.maxSeenClockMs = Math.max(Number(lp.maxSeenClockMs || 0), Number(remoteProfile.maxSeenClockMs || 0));
        // Anti-trial-reset: always keep the EARLIEST valid trialStartedAt between local & cloud
        var ltStart = parseTs(lp.trialStartedAt);
        var rtStart = parseTs(remoteProfile.trialStartedAt);
        if (ltStart && rtStart) {
          merged.trialStartedAt = ltStart <= rtStart ? lp.trialStartedAt : remoteProfile.trialStartedAt;
        } else if (rtStart) {
          merged.trialStartedAt = remoteProfile.trialStartedAt;
        } else if (ltStart) {
          merged.trialStartedAt = lp.trialStartedAt;
        }
        if (isRemoteConfigured || lp.setupDone) merged.setupDone = true;
        if (CMS.normalizeDocNumbering) {
          merged.docNumbering = CMS.normalizeDocNumbering(merged.docNumbering);
        }
        CMS.state.profile = merged;
        CMS.saveProfile();

        // Keep Multi-Firm registry name in sync with restored shop name (only when changed, to avoid re-hydrating unsaved in-memory state)
        if (merged.shopName && merged.shopName !== 'YOUR SHOP NAME' && CMS.firms && CMS.firms.updateFirmMeta) {
          var curMeta = CMS.firms.getById ? CMS.firms.getById(activeFid) : null;
          if (!curMeta || curMeta.name !== merged.shopName) {
            try { CMS.firms.updateFirmMeta(activeFid, { name: merged.shopName }); } catch (e) {}
          }
        }
      }
    }

    // Restore full Firm Bundle (GST details, Bank details, Design, Catalog, Parties, Terms, DocMode)
    var remoteBundle = arguments.length >= 4 ? arguments[3] : null;
    if (remoteBundle && typeof remoteBundle === 'object') {
      if (!remoteBundle.firmId || remoteBundle.firmId === activeFid) {
        if (remoteBundle.gstCfg && typeof remoteBundle.gstCfg === 'object') {
          var lg = CMS.state.gstCfg || {};
          var isLocalGstEmpty = !lg.supplierGstin && !lg.supplierName && !lg.bankAcNo;
          CMS.state.gstCfg = isLocalGstEmpty
            ? mergeNonEmptyFields(Object.assign({}, CMS.DEFAULT_GST, lg), remoteBundle.gstCfg)
            : mergeNonEmptyFields(Object.assign({}, CMS.DEFAULT_GST, remoteBundle.gstCfg), lg);
          CMS.saveGstCfg();
        }
        if (remoteBundle.modeDesigns && typeof remoteBundle.modeDesigns === 'object' && !Array.isArray(remoteBundle.modeDesigns)) {
          if (!CMS.state.modeDesigns || typeof CMS.state.modeDesigns !== 'object') {
            CMS.state.modeDesigns = CMS.normalizeModeDesigns
              ? CMS.normalizeModeDesigns(null, CMS.state.designCfg)
              : { cash_memo: Object.assign({}, CMS.DEFAULT_DESIGN), gst: Object.assign({}, CMS.DEFAULT_DESIGN), quotation: Object.assign({}, CMS.DEFAULT_DESIGN) };
          }
          ['cash_memo', 'gst', 'quotation'].forEach(function (dm) {
            var remD = remoteBundle.modeDesigns[dm];
            if (!remD || typeof remD !== 'object' || Array.isArray(remD)) return;
            var locD = CMS.state.modeDesigns[dm] || {};
            var remTs = parseTs(remD.updatedAt);
            var locTs = parseTs(locD.updatedAt);
            if (!locD.updatedAt || (remTs && remTs > locTs)) {
              CMS.state.modeDesigns[dm] = Object.assign({}, CMS.DEFAULT_DESIGN, locD, remD);
            }
          });
          if (CMS.saveModeDesigns) CMS.saveModeDesigns();
          else CMS.saveDesign();
        } else if (remoteBundle.designCfg && typeof remoteBundle.designCfg === 'object') {
          CMS.state.designCfg = Object.assign({}, CMS.DEFAULT_DESIGN, CMS.state.designCfg, remoteBundle.designCfg);
          CMS.saveDesign();
        }
        if (remoteBundle.catalogTombstones && typeof remoteBundle.catalogTombstones === 'object') {
          CMS.state.catalogTombstones = Object.assign({}, CMS.state.catalogTombstones || {}, remoteBundle.catalogTombstones);
        }
        if (remoteBundle.partyTombstones && typeof remoteBundle.partyTombstones === 'object') {
          CMS.state.partyTombstones = Object.assign({}, CMS.state.partyTombstones || {}, remoteBundle.partyTombstones);
        }
        if (remoteBundle.catalog && typeof remoteBundle.catalog === 'object' && !Array.isArray(remoteBundle.catalog)) {
          var cTombs = CMS.state.catalogTombstones || {};
          var mergedCat = Object.assign({}, remoteBundle.catalog, CMS.state.catalog);
          Object.keys(cTombs).forEach(function (tk) { delete mergedCat[tk]; });
          CMS.state.catalog = mergedCat;
          CMS.saveCatalog();
        }
        if (remoteBundle.parties && typeof remoteBundle.parties === 'object' && !Array.isArray(remoteBundle.parties)) {
          var pTombs = CMS.state.partyTombstones || {};
          var mergedParties = Object.assign({}, remoteBundle.parties, CMS.state.parties);
          Object.keys(pTombs).forEach(function (tk) { delete mergedParties[tk]; });
          CMS.state.parties = mergedParties;
          CMS.saveParties();
        }
        if (remoteBundle.partyPricing && typeof remoteBundle.partyPricing === 'object' && !Array.isArray(remoteBundle.partyPricing)) {
          var mergedPP = Object.assign({}, CMS.state.partyPricing || {});
          Object.keys(remoteBundle.partyPricing).forEach(function (pk) {
            if (pk === '__proto__' || pk === 'constructor' || pk === 'prototype') return;
            var rem = remoteBundle.partyPricing[pk];
            if (!rem || typeof rem !== 'object') return;
            var loc = mergedPP[pk];
            if (!loc || parseTs(rem.updatedAt) > parseTs(loc.updatedAt)) {
              mergedPP[pk] = rem;
            }
          });
          CMS.state.partyPricing = mergedPP;
          if (CMS.savePartyPricing) CMS.savePartyPricing();
        }
        if ((remoteBundle.theme === 'dark' || remoteBundle.theme === 'light') && !CMS.state.theme) {
          if (CMS.saveTheme) CMS.saveTheme(remoteBundle.theme);
        }
        if (remoteBundle.pinLockMeta && CMS.pinLock && CMS.pinLock.applyCloudMeta) {
          CMS.pinLock.applyCloudMeta(remoteBundle.pinLockMeta);
        }
        if (typeof remoteBundle.termsNote === 'string' && !CMS.state.termsNote && remoteBundle.termsNote) {
          CMS.state.termsNote = remoteBundle.termsNote;
          CMS.safeSetItem(CMS.firmKey(activeFid, 'termsNote'), remoteBundle.termsNote);
        }
        if (remoteBundle.quoteMeta && typeof remoteBundle.quoteMeta === 'object') {
          CMS.state.quoteMeta = Object.assign({}, CMS.state.quoteMeta, remoteBundle.quoteMeta);
          CMS.saveGstCfg();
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

  function pullData(expectedFirmId) {
    var fid = expectedFirmId || CMS.state.activeFirmId;
    if (fid !== CMS.state.activeFirmId) return Promise.resolve(false);
    var sid = CMS.state.driveMeta.spreadsheetId;
    if (!sid || !accessToken) return Promise.resolve(false);
    var encSid = encodeURIComponent(sid);
    return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:C2')
      .catch(function (err) {
        // Self-heal missing tabs or narrow legacy Settings sheet (HTTP 400 / 404)
        if (err && (err.status === 400 || err.status === 404 || err.code === 'SHEET_MISSING')) {
          return ensureRequiredTabs(sid).then(function () {
            return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values:batchGet?ranges=CashMemos!A2:I&ranges=Settings!A2:B2');
          });
        }
        throw err;
      })
      .then(function (res) {
        if (fid !== CMS.state.activeFirmId) return false;
        if (!res || !Array.isArray(res.valueRanges)) return false;
        var rows = (res.valueRanges[0] && res.valueRanges[0].values) || [];
        cloudRowCountByFirm[fid] = rows.length + 1;
        var setRows = (res.valueRanges[1] && res.valueRanges[1].values) || [];
        var remoteProfile = null;
        var remoteBundle = null;
        var remotePartyPricing = null;
        if (setRows.length && setRows[0][0]) {
          try { remoteProfile = JSON.parse(setRows[0][0]); } catch (e) {}
        }
        if (setRows.length && setRows[0][1]) {
          try { remoteBundle = JSON.parse(setRows[0][1]); } catch (e) {}
        }
        if (setRows.length && setRows[0][2]) {
          try { remotePartyPricing = JSON.parse(setRows[0][2]); } catch (e) {}
        }
        if (remotePartyPricing && typeof remotePartyPricing === 'object' && !Array.isArray(remotePartyPricing)) {
          remoteBundle = Object.assign({}, remoteBundle || {}, {
            partyPricing: Object.assign({}, (remoteBundle && remoteBundle.partyPricing) || {}, remotePartyPricing)
          });
        }
        // OPTION 3: If this device was used offline (unlinked) AND Drive already has existing data,
        // preserve BOTH! Save local offline data as a separate Profile (adding "(1)" if same name),
        // then cleanly restore the existing cloud Profile into the active slot.
        if (!wasLinkedBeforeSync && CMS.firms && CMS.firms.cloneActiveAsNewFirm) {
          var lpCheck = CMS.state.profile || {};
          var localShop = String(lpCheck.shopName || '').trim();
          var localHasBills = Object.keys(CMS.state.memos || {}).length > 0;
          var localConfigured = Boolean(localShop && localShop !== 'YOUR SHOP NAME' && localShop !== 'My Business');
          var remoteShop = String((remoteProfile && remoteProfile.shopName) || '').trim();
          var remoteConfigured = Boolean(remoteShop && remoteShop !== 'YOUR SHOP NAME');
          var remoteHasData = (rows && rows.length > 0) || remoteConfigured;

          if ((localHasBills || localConfigured) && remoteHasData) {
            var desiredLocalName = localConfigured ? localShop : 'Offline Profile';
            if (remoteConfigured && desiredLocalName.toLowerCase() === remoteShop.toLowerCase()) {
              desiredLocalName = desiredLocalName + ' (1)';
            }
            var savedOfflineMeta = CMS.firms.cloneActiveAsNewFirm(desiredLocalName);
            CMS.state.memos = {};
            CMS.state.deletedTombstones = {};
            CMS.state.catalog = {};
            CMS.state.parties = {};
            CMS.state.profile = Object.assign({}, CMS.DEFAULT_PROFILE, {
              trialStartedAt: lpCheck.trialStartedAt || '',
              maxSeenClockMs: lpCheck.maxSeenClockMs || 0,
              buyerDeviceId: lpCheck.buyerDeviceId || '',
              licenseActivated: Boolean(lpCheck.licenseActivated),
              activatedCode: lpCheck.activatedCode || ''
            });
            CMS.state.gstCfg = Object.assign({}, CMS.DEFAULT_GST);
            CMS.showToast('Old cloud profile restored! Offline data saved separately as "' + savedOfflineMeta.name + '"');
          }
        }
        mergeRemoteData(rows, remoteProfile, fid, remoteBundle);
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
      var ppJson = JSON.stringify(CMS.state.partyPricing || {});
      if (ppJson.length > 48000) ppJson = '{}';
      var firmBundle = {
        firmId: fid,
        gstCfg: CMS.state.gstCfg || {},
        designCfg: CMS.state.designCfg || {},
        modeDesigns: CMS.state.modeDesigns || null,
        catalog: CMS.state.catalog || {},
        parties: CMS.state.parties || {},
        catalogTombstones: CMS.state.catalogTombstones || {},
        partyTombstones: CMS.state.partyTombstones || {},
        theme: CMS.state.theme || 'light',
        termsNote: CMS.state.termsNote || '',
        quoteMeta: CMS.state.quoteMeta || {},
        pinLockMeta: (CMS.pinLock && CMS.pinLock.getCloudMeta) ? CMS.pinLock.getCloudMeta() : null,
        updatedAt: new Date().toISOString()
      };
      var bundleJson = JSON.stringify(firmBundle);
      // Google Sheets caps a single cell at 50,000 characters; partyPricing has its own dedicated Settings!C2 cell
      if (bundleJson.length > 48000) {
        CMS.showToast('Firm settings bundle too large for Google Sheet cell (use JSON Backup).', 'error');
        return Promise.resolve(false);
      }
      return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/Settings!A1?valueInputOption=RAW', {
        method: 'PUT',
        body: JSON.stringify({ values: [['ProfileJSON', 'FirmBundleJSON', 'PartyPricingJSON'], [profileJson, bundleJson, ppJson]] })
      }).catch(function (err) {
        // Fallback for older 2-column Settings sheet layout if 3rd column write is rejected
        if (err && err.status === 400) {
          var fallbackBundle = JSON.stringify(Object.assign({}, firmBundle, { partyPricing: CMS.state.partyPricing || {} }));
          if (fallbackBundle.length <= 48000) {
            return apiFetch('https://sheets.googleapis.com/v4/spreadsheets/' + encSid + '/values/Settings!A1?valueInputOption=RAW', {
              method: 'PUT',
              body: JSON.stringify({ values: [['ProfileJSON', 'FirmBundleJSON'], [profileJson, fallbackBundle]] })
            });
          }
        }
        throw err;
      });
    }).then(function () {
      cloudRowCountByFirm[fid] = rows.length;
      if (fid === CMS.state.activeFirmId) {
        CMS.state.driveMeta.lastSyncedAt = new Date().toISOString();
        CMS.state.driveMeta.lastCloudRowCount = Math.max(0, rows.length - 1);
        CMS.saveProfile();
        CMS.state.pendingSync = false;
        CMS.saveMemos();
        updateSyncBadge('idle');
      }
      return true;
    });
  }

  var wasLinkedBeforeSync = false;
  function runSerializedSync(forceAccountPicker) {
    var syncFirmId = CMS.state.activeFirmId;
    if (syncInFlight) {
      if (!forceAccountPicker) queuedAutoSync = true;
      return syncInFlight;
    }
    wasLinkedBeforeSync = Boolean(CMS.state.driveMeta && CMS.state.driveMeta.spreadsheetId);
    updateSyncBadge('busy');
    var promptMode = forceAccountPicker ? 'select_account' : '';
    var allowCache = !forceAccountPicker;
    syncInFlight = requestToken(promptMode, allowCache, false)
      .then(findOrCreateSheet)
      .then(function () { return pullData(syncFirmId); })
      .then(function () { return pushData(syncFirmId); })
      .then(function () {
        if (syncFirmId === CMS.state.activeFirmId) {
          updateSyncBadge('idle');
          if (CMS.applyProfileToUI) CMS.applyProfileToUI();
          if (CMS.khata) CMS.khata.render();
          if (CMS.refreshDashboard) CMS.refreshDashboard();
        if (CMS.license && CMS.license.refreshUI) CMS.license.refreshUI();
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
        if (queuedAutoSync) {
          queuedAutoSync = false;
          pushIfConnected();
        }
      });
    return syncInFlight;
  }

  function connectAndSync(forceAccountPicker) {
    return runSerializedSync(Boolean(forceAccountPicker));
  }

  function pushIfConnected() {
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
      runSerializedSync(false).catch(function (err) {
        updateSyncBadge('error', (err && err.message) || 'Auto-sync failed');
      });
      return;
    }
    // Token expired: silently reconnect first, then sync automatically!
    silentReconnect().then(function (ok) {
      if (ok) {
        return runSerializedSync(false);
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
    CMS.state.driveMeta.spreadsheetId = '';
    CMS.state.driveMeta.connectedEmail = '';
    CMS.state.driveMeta.permanentlyBound = false;
    CMS.saveProfile();
    updateSyncBadge('idle');
    if (CMS.pinLock && CMS.pinLock.onAuthSignedOut) CMS.pinLock.onAuthSignedOut();
  }

  function requestAuthForPin() {
    return requestToken('', false, false);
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
    accessToken = getCachedToken() || '';
    updateSyncBadge('idle');
    if (CMS.driveAutoReconnect && CMS.driveAutoReconnect.onFirmSwitch) {
      CMS.driveAutoReconnect.onFirmSwitch();
    }
  }

  CMS.drive = {
    updateSyncBadge: updateSyncBadge,
    connectAndSync: connectAndSync,
    pushIfConnected: pushIfConnected,
    silentReconnect: silentReconnect,
    getTokenInfo: getTokenInfo,
    requestAuthForPin: requestAuthForPin,
    signOut: signOut,
    deleteSpreadsheetIfPossible: deleteSpreadsheetIfPossible,
    onFirmSwitch: onFirmSwitch,
    getActiveSheetName: getActiveSheetName,
    _mergeRemoteData: mergeRemoteData,
    _buildValidatedRows: buildValidatedRows
  };
})();
