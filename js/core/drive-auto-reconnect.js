/* ==========================================================================
   CASH MEMO STUDIO v36.2 — SILENT GOOGLE DRIVE AUTO-RECONNECT ENGINE
   Background Session Hydration • Proactive Pre-Expiry Refresh • Zero-Prompt Retry
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var refreshTimer = null;
  var lastAttemptAt = 0;
  var initStarted = false;
  var restoringFlag = false;
  var inFlightReconnect = null;
  CMS.accountRestore = {
    isRestoring: function () { return restoringFlag; },
    allowOnboardingOverwrite: false
  };
  var MIN_COOLDOWN_MS = 12000;
  var REFRESH_BUFFER_MS = 5 * 60 * 1000; // Proactively refresh 5 min before 1h expiry

  function hasBoundDrive() {
    var dm = CMS && CMS.state && CMS.state.driveMeta;
    return Boolean(dm && (dm.spreadsheetId || dm.connectedEmail || dm.permanentlyBound));
  }

  function clearRefreshTimer() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  }

  function scheduleRefresh(expMs) {
    clearRefreshTimer();
    if (!expMs || !hasBoundDrive()) return;
    var delay = Math.max(30000, (expMs - Date.now()) - REFRESH_BUFFER_MS);
    refreshTimer = setTimeout(function () {
      attemptSilentReconnect('proactive_timer');
    }, delay);
  }

  function waitForGis(maxMs) {
    var deadline = Date.now() + (maxMs || 20000);
    return new Promise(function (resolve) {
      function poll() {
        if (window.google && google.accounts && google.accounts.oauth2) {
          resolve(true);
          return;
        }
        if (Date.now() >= deadline) {
          resolve(false);
          return;
        }
        setTimeout(poll, 350);
      }
      poll();
    });
  }

  function attemptSilentReconnect(reason) {
    if (!CMS || !CMS.drive || !hasBoundDrive()) return Promise.resolve(false);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      CMS.drive.updateSyncBadge('idle');
      return Promise.resolve(false);
    }

    // If a valid cached token already exists for active firm, just schedule proactive refresh & flush pending
    var tokInfo = CMS.drive.getTokenInfo ? CMS.drive.getTokenInfo() : null;
    if (tokInfo && tokInfo.token && tokInfo.exp && (tokInfo.exp - Date.now() > REFRESH_BUFFER_MS)) {
      scheduleRefresh(tokInfo.exp);
      if (CMS.state.pendingSync) CMS.drive.pushIfConnected();
      else CMS.drive.updateSyncBadge('idle');
      return Promise.resolve(true);
    }

    if (inFlightReconnect && reason !== 'firm_switch') {
      return inFlightReconnect;
    }

    var now = Date.now();
    if (reason !== 'firm_switch' && reason !== 'proactive_timer' && (now - lastAttemptAt) < MIN_COOLDOWN_MS) {
      return Promise.resolve(false);
    }
    lastAttemptAt = now;

    function finishReconnect(ok) {
      restoringFlag = false;
      inFlightReconnect = null;
      if (CMS.licenseEvaluateSetupGate) {
        try { CMS.licenseEvaluateSetupGate(); } catch (e) {}
      }
      return Boolean(ok);
    }

    restoringFlag = true;
    var gisTimeoutMs = (reason === 'pin_lock') ? 4000 : 18000;
    inFlightReconnect = waitForGis(gisTimeoutMs).then(function (gisReady) {
      if (!gisReady || !hasBoundDrive()) {
        return finishReconnect(false);
      }
      return CMS.drive.silentReconnect().then(function (ok) {
        if (ok) {
          var info = CMS.drive.getTokenInfo ? CMS.drive.getTokenInfo() : null;
          if (info && info.exp) scheduleRefresh(info.exp);
          if (CMS.state.pendingSync) CMS.drive.pushIfConnected();
          else CMS.drive.updateSyncBadge('idle');
          if (CMS.pinLock && CMS.pinLock.onAuthReady) CMS.pinLock.onAuthReady();
        }
        return finishReconnect(ok);
      }).catch(function () {
        CMS.drive.updateSyncBadge('idle');
        return finishReconnect(false);
      });
    }).catch(function () {
      try { CMS.drive.updateSyncBadge('idle'); } catch (e) {}
      return finishReconnect(false);
    });
    return inFlightReconnect;
  }

  function onFirmSwitch() {
    clearRefreshTimer();
    if (hasBoundDrive()) {
      attemptSilentReconnect('firm_switch');
    }
  }

  function init() {
    if (initStarted) return;
    initStarted = true;

    // 1. Immediate silent reconnect on startup if firm is bound to Drive
    if (hasBoundDrive()) {
      setTimeout(function () { attemptSilentReconnect('startup'); }, 600);
    }

    // 2. Auto-reconnect when device comes back online
    window.addEventListener('online', function () {
      if (hasBoundDrive()) attemptSilentReconnect('online');
    });

    // 3. Auto-reconnect when user returns to the app tab / wakes phone
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && hasBoundDrive()) {
        attemptSilentReconnect('tab_visible');
      }
    });
  }

  CMS.driveAutoReconnect = {
    init: init,
    attemptSilentReconnect: attemptSilentReconnect,
    scheduleRefresh: scheduleRefresh,
    clearRefreshTimer: clearRefreshTimer,
    onFirmSwitch: onFirmSwitch
  };
})();
