/* ==========================================================================
   CASH MEMO STUDIO v36.5 — SERVER-VERIFIED PIN LOCK ENGINE (pin-lock.js)
   Backend: Cloudflare Workers + D1 SQLite + Brevo Transactional Email
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var PREF_KEY = 'cms_pin_lock_prefs_v2';
  var LEGACY_PREF_KEY = 'cms_pin_lock_prefs_v1';
  var SESS_KEY = 'cms_pin_tab_session_v1';

  var lockState = 'unlocked';       // 'checking' | 'locked' | 'unlocked'
  var serverEnabled = null;         // null (unknown) | true | false
  var activeSessionToken = '';      // D1-backed session token (tab-scoped in sessionStorage, always server-verified)
  var sessionExpiresAt = 0;
  var verifiedEmailMasked = '';
  var inactivityTimer = null;
  var lastActivityAt = Date.now();

  function loadTabSession() {
    try {
      var raw = sessionStorage.getItem(SESS_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (obj && obj.token) return obj;
    } catch (e) {}
    return null;
  }

  function saveTabSession(token, expiresAt, actTs) {
    try {
      if (!token) {
        sessionStorage.removeItem(SESS_KEY);
        return;
      }
      sessionStorage.setItem(SESS_KEY, JSON.stringify({
        token: token,
        expiresAt: Number(expiresAt) || 0,
        lastActivityAt: Number(actTs) || Date.now()
      }));
    } catch (e) {}
  }

  function clearTabSession() {
    try { sessionStorage.removeItem(SESS_KEY); } catch (e) {}
  }
  var currentResetToken = '';
  var otpCooldownUntil = 0;
  var otpCooldownTimer = null;
  var statusCheckInFlight = null;
  var silentRestoreInFlight = null;
  var settingsBound = false;
  var lastCheckedToken = '';

  function getBackendUrl() {
    var raw = (window.CMS_CONFIG && window.CMS_CONFIG.PIN_BACKEND_URL) || '';
    return String(raw).trim().replace(/\/+$/, '');
  }

  function isBackendConfigured() {
    var u = getBackendUrl();
    return Boolean(u && u.indexOf('https://') === 0 && u.indexOf('REPLACE_WITH') === -1);
  }

  function getPrefs() {
    try {
      var raw = localStorage.getItem(PREF_KEY) || localStorage.getItem(LEGACY_PREF_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      var mins = Number(parsed.autoLockMinutes);
      if (!mins || mins < 1) mins = 10;
      return {
        lastKnownEnabled: Boolean(parsed.lastKnownEnabled || parsed.knownEnabled),
        autoLockMinutes: mins
      };
    } catch (e) {
      return { lastKnownEnabled: false, autoLockMinutes: 10 };
    }
  }

  function savePrefs(patch) {
    var next = Object.assign(getPrefs(), patch);
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({
        lastKnownEnabled: Boolean(next.lastKnownEnabled),
        autoLockMinutes: Number(next.autoLockMinutes) || 10
      }));
    } catch (e) {}
    return next;
  }

  function getGoogleAccessToken() {
    try {
      if (CMS.drive && CMS.drive.getTokenInfo) {
        var info = CMS.drive.getTokenInfo();
        if (info && info.token) return info.token;
      }
    } catch (e) {}
    return '';
  }

  function apiCall(action, payload) {
    if (!isBackendConfigured()) {
      var cfgErr = new Error('PIN Lock backend URL is not configured. Edit PIN_BACKEND_URL in config.js.');
      cfgErr.code = 'NOT_CONFIGURED';
      return Promise.reject(cfgErr);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      var offErr = new Error('Internet connection is required to verify your PIN securely.');
      offErr.code = 'OFFLINE';
      return Promise.reject(offErr);
    }
    var token = getGoogleAccessToken();
    if (!token) {
      var authErr = new Error('Google sign-in required. Reconnect your Google account to verify PIN.');
      authErr.code = 'AUTH_REQUIRED';
      return Promise.reject(authErr);
    }

    var bodyObj = Object.assign({ action: action, accessToken: token }, payload || {});
    return fetch(getBackendUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj)
    }).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (!data || typeof data !== 'object') {
          var parseErr = new Error('Invalid response from PIN server (HTTP ' + res.status + ').');
          parseErr.code = 'INVALID_RESPONSE';
          throw parseErr;
        }
        if (!res.ok || !data.ok) {
          var err = new Error(data.message || ('Server error (HTTP ' + res.status + ').'));
          err.code = data.code || ('HTTP_' + res.status);
          err.data = data;
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      if (err && err.code) throw err;
      var netErr = new Error('Could not connect to PIN server. Check internet connection or Worker URL.');
      netErr.code = 'NETWORK_ERROR';
      throw netErr;
    });
  }

  function showLockOverlay(mode, msg) {
    var overlay = $('cmsPinLockOverlay');
    var appShell = document.querySelector('.app-shell');
    var mobNav = document.querySelector('.mobile-bottom-nav');
    if (appShell) appShell.style.visibility = 'hidden';
    if (mobNav) mobNav.style.visibility = 'hidden';
    if (overlay) {
      overlay.hidden = false;
      renderOverlayMode(mode || 'verify', msg || '');
    }
  }

  function hideLockOverlay() {
    clearOtpCooldownTimer();
    var overlay = $('cmsPinLockOverlay');
    var appShell = document.querySelector('.app-shell');
    var mobNav = document.querySelector('.mobile-bottom-nav');
    if (overlay) overlay.hidden = true;
    if (appShell) appShell.style.visibility = '';
    if (mobNav) mobNav.style.visibility = '';
  }

  function clearOtpCooldownTimer() {
    if (otpCooldownTimer) {
      clearInterval(otpCooldownTimer);
      otpCooldownTimer = null;
    }
  }

  function setUnlocked(sessionToken, expiresAt) {
    lockState = 'unlocked';
    if (sessionToken) activeSessionToken = sessionToken;
    if (expiresAt) sessionExpiresAt = Number(expiresAt) || 0;
    lastActivityAt = Date.now();
    if (activeSessionToken) {
      saveTabSession(activeSessionToken, sessionExpiresAt, lastActivityAt);
    } else {
      clearTabSession();
    }
    hideLockOverlay();
    resetInactivityTimer();
    refreshSettingsUI();
  }

  function lockNow() {
    if (serverEnabled !== true && !getPrefs().lastKnownEnabled) return;
    var oldToken = activeSessionToken;
    lockState = 'locked';
    activeSessionToken = '';
    sessionExpiresAt = 0;
    currentResetToken = '';
    clearTabSession();
    if (inactivityTimer) { clearTimeout(inactivityTimer); inactivityTimer = null; }

    if (oldToken && isBackendConfigured() && navigator.onLine !== false && getGoogleAccessToken()) {
      apiCall('logout_session', { sessionToken: oldToken }).catch(function () {});
    }

    showLockOverlay(navigator.onLine === false ? 'offline' : 'verify');
  }

  var lastSessionTouchAt = 0;
  function resetInactivityTimer() {
    lastActivityAt = Date.now();
    if (activeSessionToken && (lastActivityAt - lastSessionTouchAt > 5000)) {
      lastSessionTouchAt = lastActivityAt;
      saveTabSession(activeSessionToken, sessionExpiresAt, lastActivityAt);
    }
    if (inactivityTimer) { clearTimeout(inactivityTimer); inactivityTimer = null; }
    var prefs = getPrefs();
    if (serverEnabled !== true || lockState !== 'unlocked' || prefs.autoLockMinutes <= 0) return;
    inactivityTimer = setTimeout(lockNow, prefs.autoLockMinutes * 60 * 1000);
  }

  function sanitizeDigits(el) {
    if (!el) return;
    el.addEventListener('input', function () {
      var clean = String(el.value || '').replace(/\D+/g, '').slice(0, 6);
      if (el.value !== clean) el.value = clean;
    });
  }

  function bindEnterKey(inputEl, btnEl) {
    if (!inputEl || !btnEl) return;
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!btnEl.disabled) btnEl.click();
      }
    });
  }

  function handleReconnectGoogleFromOverlay() {
    if (!CMS.drive || !CMS.drive.requestAuthForPin) {
      renderOverlayMode('auth_needed', 'Google Sign-In is still loading. Please wait a second and try again.');
      return;
    }
    renderOverlayMode('checking', 'Connecting Google account...');
    CMS.drive.requestAuthForPin().then(function () {
      return verifyAuthoritativeStatus(true);
    }).catch(function (e) {
      renderOverlayMode('auth_needed', (e && e.message) || 'Google sign-in was cancelled. Please try again.');
    });
  }

  function isAuthErrorCode(code) {
    return code === 'AUTH_REQUIRED' || code === 'AUTH_EXPIRED' || code === 'AUTH_INVALID' || code === 'AUDIENCE_MISMATCH' || code === 'EMAIL_UNVERIFIED';
  }

  function startOtpCooldownUI(btn) {
    clearOtpCooldownTimer();
    if (!btn) return;
    function tick() {
      var left = Math.ceil((otpCooldownUntil - Date.now()) / 1000);
      if (left > 0) {
        btn.disabled = true;
        btn.textContent = 'Resend OTP (' + left + 's)';
      } else {
        btn.disabled = false;
        btn.textContent = 'Resend OTP';
        clearOtpCooldownTimer();
      }
    }
    tick();
    if (otpCooldownUntil > Date.now()) {
      otpCooldownTimer = setInterval(tick, 1000);
    }
  }

  function renderOverlayMode(mode, msg) {
    clearOtpCooldownTimer();
    var box = $('cmsPinOverlayCard');
    if (!box) return;
    var errHtml = msg ? '<div style="color:var(--danger,#dc2626);font-size:13px;margin:8px 0;line-height:1.4;">' + CMS.esc(msg) + '</div>' : '';

    if (mode === 'checking') {
      box.innerHTML =
        '<h3 style="margin:0 0 8px;">Verifying Security Status</h3>' +
        '<p class="muted" style="font-size:13px;margin:0;">' + CMS.esc(msg || 'Checking PIN Lock status with server...') + '</p>' +
        '<div id="pinCheckingFallbackWrap" hidden style="margin-top:14px;">' +
          '<button type="button" class="btn btn-secondary" id="pinCancelCheckingBtn" style="width:100%;">Cancel / Reconnect Manually</button>' +
        '</div>';
      var cancelBtn = $('pinCancelCheckingBtn');
      if (cancelBtn) {
        cancelBtn.onclick = function () {
          silentRestoreInFlight = null;
          lockState = 'locked';
          renderOverlayMode(navigator.onLine === false ? 'offline' : 'auth_needed');
        };
      }
      setTimeout(function () {
        var wrap = $('pinCheckingFallbackWrap');
        if (wrap && lockState === 'checking') {
          wrap.hidden = false;
        }
      }, 2500);
      return;
    }

    if (mode === 'offline') {
      box.innerHTML =
        '<h3 style="margin:0 0 8px;">PIN Lock Active (Offline)</h3>' +
        '<p class="muted" style="font-size:13px;margin-bottom:14px;">PIN verification requires an active internet connection. Connect to the internet to unlock Cash Memo Studio.</p>' +
        errHtml +
        '<button type="button" class="btn btn-primary" id="pinRetryOnlineBtn" style="width:100%;">Retry Unlock</button>';
      $('pinRetryOnlineBtn').onclick = function () { verifyAuthoritativeStatus(true); };
      return;
    }

    if (mode === 'auth_needed') {
      box.innerHTML =
        '<h3 style="margin:0 0 8px;">Google Verification Required</h3>' +
        '<p class="muted" style="font-size:13px;margin-bottom:12px;">Your Google session expired or is not active. Reconnect your Google account to verify your PIN.</p>' +
        errHtml +
        '<button type="button" class="btn btn-primary" id="pinReconnectGoogleBtn" style="width:100%;">Reconnect Google Account</button>';
      $('pinReconnectGoogleBtn').onclick = handleReconnectGoogleFromOverlay;
      return;
    }

    if (mode === 'otp') {
      var emailNote = verifiedEmailMasked
        ? 'Enter the 6-digit OTP sent to <strong>' + CMS.esc(verifiedEmailMasked) + '</strong> (valid for 5 minutes).'
        : 'Enter the 6-digit OTP sent to your verified Google email (valid for 5 minutes).';
      box.innerHTML =
        '<h3 style="margin:0 0 8px;">Verify Email OTP</h3>' +
        '<p class="muted" style="font-size:13px;margin-bottom:12px;">' + emailNote + '</p>' +
        '<input type="password" inputmode="numeric" maxlength="6" id="pinOtpInput" class="input" placeholder="6-digit OTP" autocomplete="one-time-code">' +
        errHtml +
        '<button type="button" class="btn btn-primary" id="pinVerifyOtpBtn" style="width:100%;margin-top:10px;">Verify OTP</button>' +
        '<button type="button" class="btn" id="pinResendOtpBtn" style="width:100%;margin-top:6px;">Resend OTP</button>' +
        '<button type="button" class="btn" id="pinBackToVerifyBtn" style="width:100%;margin-top:6px;">Back to PIN</button>';

      var otpInp = $('pinOtpInput');
      var verifyBtn = $('pinVerifyOtpBtn');
      var resendBtn = $('pinResendOtpBtn');
      sanitizeDigits(otpInp);
      bindEnterKey(otpInp, verifyBtn);
      startOtpCooldownUI(resendBtn);
      setTimeout(function () { if (otpInp) otpInp.focus(); }, 40);

      verifyBtn.onclick = function () {
        var otp = (otpInp.value || '').trim();
        if (!/^\d{6}$/.test(otp)) {
          renderOverlayMode('otp', 'Enter a valid 6-digit OTP.');
          return;
        }
        verifyBtn.disabled = true;
        verifyBtn.textContent = 'Verifying...';
        apiCall('verify_otp', { otp: otp }).then(function (res) {
          currentResetToken = res.resetToken || '';
          renderOverlayMode('reset_pin');
        }).catch(function (e) {
          if (isAuthErrorCode(e.code)) renderOverlayMode('auth_needed', e.message);
          else renderOverlayMode('otp', e.message);
        });
      };

      resendBtn.onclick = function () {
        resendBtn.disabled = true;
        resendBtn.textContent = 'Sending OTP...';
        apiCall('request_otp', {}).then(function (res) {
          if (res.emailMasked) verifiedEmailMasked = res.emailMasked;
          otpCooldownUntil = Date.now() + ((res.cooldownSeconds || 60) * 1000);
          CMS.showToast(res.message || 'New OTP sent to your verified Google email');
          renderOverlayMode('otp');
        }).catch(function (e) {
          if (e.code === 'COOLDOWN' && e.data && e.data.waitSeconds) {
            otpCooldownUntil = Date.now() + (Number(e.data.waitSeconds) * 1000);
          }
          if (isAuthErrorCode(e.code)) renderOverlayMode('auth_needed', e.message);
          else renderOverlayMode('otp', e.message);
        });
      };

      $('pinBackToVerifyBtn').onclick = function () { renderOverlayMode('verify'); };
      return;
    }

    if (mode === 'reset_pin') {
      box.innerHTML =
        '<h3 style="margin:0 0 8px;">Create New 6-Digit PIN</h3>' +
        '<p class="muted" style="font-size:13px;margin-bottom:12px;">Enter and confirm your new 6-digit numeric PIN.</p>' +
        '<input type="password" inputmode="numeric" maxlength="6" id="pinNew1" class="input" placeholder="New 6-digit PIN" autocomplete="new-password" style="margin-bottom:8px;">' +
        '<input type="password" inputmode="numeric" maxlength="6" id="pinNew2" class="input" placeholder="Confirm 6-digit PIN" autocomplete="new-password">' +
        errHtml +
        '<button type="button" class="btn btn-primary" id="pinSaveResetBtn" style="width:100%;margin-top:10px;">Save New PIN</button>';

      var p1El = $('pinNew1'), p2El = $('pinNew2'), saveBtn = $('pinSaveResetBtn');
      sanitizeDigits(p1El); sanitizeDigits(p2El);
      bindEnterKey(p2El, saveBtn);
      setTimeout(function () { if (p1El) p1El.focus(); }, 40);

      saveBtn.onclick = function () {
        var p1 = (p1El.value || '').trim();
        var p2 = (p2El.value || '').trim();
        if (!/^\d{6}$/.test(p1) || p1 !== p2) {
          renderOverlayMode('reset_pin', 'PINs must match and be exactly 6 numeric digits.');
          return;
        }
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
        apiCall('reset_pin', { resetToken: currentResetToken, newPin: p1 }).then(function (res) {
          currentResetToken = '';
          serverEnabled = true;
          savePrefs({ lastKnownEnabled: true });
          setUnlocked(res.sessionToken, res.sessionExpiresAt);
          CMS.showToast('PIN reset successfully');
        }).catch(function (e) {
          if (isAuthErrorCode(e.code)) renderOverlayMode('auth_needed', e.message);
          else renderOverlayMode('reset_pin', e.message);
        });
      };
      return;
    }

    var accNote = verifiedEmailMasked
      ? 'Account: <strong>' + CMS.esc(verifiedEmailMasked) + '</strong>'
      : 'Enter your 6-digit PIN to continue.';
    box.innerHTML =
      '<h3 style="margin:0 0 6px;">Cash Memo Studio Locked</h3>' +
      '<p class="muted" style="font-size:13px;margin-bottom:12px;">' + accNote + '</p>' +
      '<input type="password" inputmode="numeric" maxlength="6" id="pinUnlockInput" class="input" placeholder="••••••" autocomplete="off">' +
      errHtml +
      '<button type="button" class="btn btn-primary" id="pinUnlockBtn" style="width:100%;margin-top:10px;">Unlock</button>' +
      '<button type="button" class="btn" id="pinForgotBtn" style="width:100%;margin-top:6px;">Forgot PIN? Send Email OTP</button>';

    var pinInp = $('pinUnlockInput');
    var unlockBtn = $('pinUnlockBtn');
    var forgotBtn = $('pinForgotBtn');
    sanitizeDigits(pinInp);
    bindEnterKey(pinInp, unlockBtn);
    setTimeout(function () { if (pinInp) pinInp.focus(); }, 40);

    unlockBtn.onclick = function () {
      var pin = (pinInp.value || '').trim();
      if (!/^\d{6}$/.test(pin)) {
        renderOverlayMode('verify', 'Enter a valid 6-digit numeric PIN.');
        return;
      }
      unlockBtn.disabled = true;
      unlockBtn.textContent = 'Verifying...';
      apiCall('verify_pin', { pin: pin }).then(function (res) {
        serverEnabled = Boolean(res.enabled);
        savePrefs({ lastKnownEnabled: serverEnabled });
        setUnlocked(res.sessionToken, res.sessionExpiresAt);
      }).catch(function (e) {
        if (e.code === 'OFFLINE' || navigator.onLine === false) {
          renderOverlayMode('offline', e.message);
        } else if (isAuthErrorCode(e.code)) {
          renderOverlayMode('auth_needed', e.message);
        } else {
          renderOverlayMode('verify', e.message);
        }
      });
    };

    forgotBtn.onclick = function () {
      forgotBtn.disabled = true;
      forgotBtn.textContent = 'Sending OTP...';
      apiCall('request_otp', {}).then(function (res) {
        if (res.emailMasked) verifiedEmailMasked = res.emailMasked;
        otpCooldownUntil = Date.now() + ((res.cooldownSeconds || 60) * 1000);
        CMS.showToast(res.message || 'OTP sent to your verified Google email');
        renderOverlayMode('otp');
      }).catch(function (e) {
        if (e.code === 'COOLDOWN' && e.data && e.data.waitSeconds) {
          otpCooldownUntil = Date.now() + (Number(e.data.waitSeconds) * 1000);
          renderOverlayMode('otp', e.message);
        } else if (isAuthErrorCode(e.code)) {
          renderOverlayMode('auth_needed', e.message);
        } else {
          renderOverlayMode('verify', e.message);
        }
      });
    };
  }

  function refreshSettingsUI() {
    var prefs = getPrefs();
    var enabled = serverEnabled === true;
    var configured = isBackendConfigured();
    var badge = $('settingsPinBadge');
    var enableBtn = $('pinEnableBtn');
    var changeBtn = $('pinChangeBtn');
    var disableBtn = $('pinDisableBtn');
    var lockBtn = $('pinLockNowBtn');
    var sel = $('pinAutoLockSelect');

    if (badge) {
      if (!configured) {
        badge.textContent = 'Setup Needed';
        badge.className = 'badge badge-warning';
      } else if (enabled) {
        badge.textContent = 'Enabled';
        badge.className = 'badge badge-success';
      } else if (serverEnabled === false) {
        badge.textContent = 'Disabled';
        badge.className = 'badge badge-warning';
      } else {
        badge.textContent = prefs.lastKnownEnabled ? 'Locked' : 'Disabled';
        badge.className = 'badge badge-warning';
      }
    }
    if (enableBtn) enableBtn.hidden = enabled;
    if (changeBtn) changeBtn.hidden = !enabled;
    if (disableBtn) disableBtn.hidden = !enabled;
    if (lockBtn) lockBtn.hidden = !enabled;
    if (sel) sel.value = String(prefs.autoLockMinutes || 10);
  }

  function bindSettingsUI() {
    if (settingsBound) { refreshSettingsUI(); return; }
    settingsBound = true;
    refreshSettingsUI();

    var enableBtn = $('pinEnableBtn');
    var changeBtn = $('pinChangeBtn');
    var disableBtn = $('pinDisableBtn');
    var lockBtn = $('pinLockNowBtn');
    var sel = $('pinAutoLockSelect');

    if (sel) {
      sel.addEventListener('change', function () {
        savePrefs({ autoLockMinutes: Number(sel.value) || 10 });
        resetInactivityTimer();
        CMS.showToast('Auto-lock timer updated');
      });
    }
    if (lockBtn) lockBtn.addEventListener('click', lockNow);

    if (enableBtn) {
      enableBtn.addEventListener('click', function () {
        if (!isBackendConfigured()) {
          CMS.showToast('Configure PIN_BACKEND_URL in config.js first.', 'error');
          return;
        }
        if (!getGoogleAccessToken()) {
          CMS.showToast('Connect Google Drive in Settings first to link your PIN.', 'error');
          return;
        }
        CMS.openGenericModal(
          'Enable 6-Digit PIN Lock',
          '<p class="muted" style="margin-bottom:10px">PIN Lock is linked to your verified Google account and checked on the server.</p>' +
          '<input type="password" inputmode="numeric" maxlength="6" id="modalPin1" class="input" placeholder="Enter 6-digit PIN" autocomplete="new-password" style="margin-bottom:8px">' +
          '<input type="password" inputmode="numeric" maxlength="6" id="modalPin2" class="input" placeholder="Confirm 6-digit PIN" autocomplete="new-password">',
          '<button type="button" class="btn" onclick="CMS.closeModal(\'genericModal\')">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="modalPinSaveBtn">Enable PIN Lock</button>'
        );
        var m1 = $('modalPin1'), m2 = $('modalPin2'), saveBtn = $('modalPinSaveBtn');
        sanitizeDigits(m1); sanitizeDigits(m2);
        bindEnterKey(m2, saveBtn);
        saveBtn.onclick = function () {
          var p1 = (m1.value || '').trim();
          var p2 = (m2.value || '').trim();
          if (!/^\d{6}$/.test(p1) || p1 !== p2) {
            CMS.showToast('PINs must match and be 6 numeric digits', 'error');
            return;
          }
          saveBtn.disabled = true;
          saveBtn.textContent = 'Enabling...';
          apiCall('setup_pin', { pin: p1 }).then(function (res) {
            serverEnabled = true;
            savePrefs({ lastKnownEnabled: true });
            setUnlocked(res.sessionToken, res.sessionExpiresAt);
            CMS.closeModal('genericModal');
            CMS.showToast('PIN Lock enabled');
          }).catch(function (e) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Enable PIN Lock';
            CMS.showToast(e.message, 'error');
          });
        };
      });
    }

    if (changeBtn) {
      changeBtn.addEventListener('click', function () {
        CMS.openGenericModal(
          'Change PIN',
          '<input type="password" inputmode="numeric" maxlength="6" id="modalOldPin" class="input" placeholder="Current 6-digit PIN" autocomplete="current-password" style="margin-bottom:8px">' +
          '<input type="password" inputmode="numeric" maxlength="6" id="modalNewPin1" class="input" placeholder="New 6-digit PIN" autocomplete="new-password" style="margin-bottom:8px">' +
          '<input type="password" inputmode="numeric" maxlength="6" id="modalNewPin2" class="input" placeholder="Confirm New PIN" autocomplete="new-password">',
          '<button type="button" class="btn" onclick="CMS.closeModal(\'genericModal\')">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="modalPinChangeSaveBtn">Update PIN</button>'
        );
        var oEl = $('modalOldPin'), n1El = $('modalNewPin1'), n2El = $('modalNewPin2'), btn = $('modalPinChangeSaveBtn');
        sanitizeDigits(oEl); sanitizeDigits(n1El); sanitizeDigits(n2El);
        bindEnterKey(n2El, btn);
        btn.onclick = function () {
          var cur = (oEl.value || '').trim();
          var n1 = (n1El.value || '').trim();
          var n2 = (n2El.value || '').trim();
          if (!/^\d{6}$/.test(cur)) {
            CMS.showToast('Enter your current 6-digit PIN', 'error');
            return;
          }
          if (!/^\d{6}$/.test(n1) || n1 !== n2) {
            CMS.showToast('New PINs must match and be 6 numeric digits', 'error');
            return;
          }
          btn.disabled = true;
          btn.textContent = 'Updating...';
          apiCall('change_pin', { currentPin: cur, newPin: n1 }).then(function (res) {
            activeSessionToken = res.sessionToken || '';
            sessionExpiresAt = Number(res.sessionExpiresAt) || 0;
            saveTabSession(activeSessionToken, sessionExpiresAt, Date.now());
            CMS.closeModal('genericModal');
            CMS.showToast('PIN changed successfully');
          }).catch(function (e) {
            btn.disabled = false;
            btn.textContent = 'Update PIN';
            CMS.showToast(e.message, 'error');
          });
        };
      });
    }

    if (disableBtn) {
      disableBtn.addEventListener('click', function () {
        CMS.openGenericModal(
          'Disable PIN Lock',
          '<p class="muted" style="margin-bottom:10px">Enter your current PIN to turn off PIN Lock.</p>' +
          '<input type="password" inputmode="numeric" maxlength="6" id="modalDisablePin" class="input" placeholder="Current 6-digit PIN" autocomplete="current-password">',
          '<button type="button" class="btn" onclick="CMS.closeModal(\'genericModal\')">Cancel</button>' +
          '<button type="button" class="btn btn-danger" id="modalPinDisableConfirmBtn">Disable PIN Lock</button>'
        );
        var dEl = $('modalDisablePin'), btn = $('modalPinDisableConfirmBtn');
        sanitizeDigits(dEl);
        bindEnterKey(dEl, btn);
        btn.onclick = function () {
          var cur = (dEl.value || '').trim();
          if (!/^\d{6}$/.test(cur)) {
            CMS.showToast('Enter your current 6-digit PIN', 'error');
            return;
          }
          btn.disabled = true;
          btn.textContent = 'Disabling...';
          apiCall('disable_pin', { currentPin: cur }).then(function () {
            serverEnabled = false;
            activeSessionToken = '';
            sessionExpiresAt = 0;
            clearTabSession();
            savePrefs({ lastKnownEnabled: false });
            setUnlocked('', 0);
            CMS.closeModal('genericModal');
            CMS.showToast('PIN Lock disabled');
          }).catch(function (e) {
            btn.disabled = false;
            btn.textContent = 'Disable PIN Lock';
            CMS.showToast(e.message, 'error');
          });
        };
      });
    }
  }

  function canAttemptSilentGoogleRestore() {
    if (!CMS.driveAutoReconnect || !CMS.driveAutoReconnect.attemptSilentReconnect) return false;
    var dm = CMS.state && CMS.state.driveMeta;
    return Boolean(dm && (dm.spreadsheetId || dm.connectedEmail || dm.permanentlyBound));
  }

  function verifyAuthoritativeStatus(forceCheck) {
    if (statusCheckInFlight && !forceCheck) return statusCheckInFlight;

    var prefs = getPrefs();
    if (!isBackendConfigured()) {
      serverEnabled = false;
      lockState = 'unlocked';
      hideLockOverlay();
      refreshSettingsUI();
      return Promise.resolve(true);
    }

    var token = getGoogleAccessToken();
    if (!token) {
      if (prefs.lastKnownEnabled || serverEnabled === true) {
        if (navigator.onLine !== false && canAttemptSilentGoogleRestore()) {
          if (silentRestoreInFlight) return silentRestoreInFlight;
          lockState = 'checking';
          showLockOverlay('checking', 'Restoring Google session...');
          silentRestoreInFlight = CMS.driveAutoReconnect.attemptSilentReconnect('pin_lock').then(function () {
            silentRestoreInFlight = null;
            if (getGoogleAccessToken()) {
              return verifyAuthoritativeStatus(true);
            }
            lockState = 'locked';
            showLockOverlay(navigator.onLine === false ? 'offline' : 'auth_needed');
            refreshSettingsUI();
            return false;
          }).catch(function () {
            silentRestoreInFlight = null;
            lockState = 'locked';
            showLockOverlay(navigator.onLine === false ? 'offline' : 'auth_needed');
            refreshSettingsUI();
            return false;
          });
          return silentRestoreInFlight;
        }
        lockState = 'locked';
        showLockOverlay(navigator.onLine === false ? 'offline' : 'auth_needed');
        refreshSettingsUI();
        return Promise.resolve(false);
      }
      lockState = 'unlocked';
      hideLockOverlay();
      refreshSettingsUI();
      return Promise.resolve(true);
    }

    if (!forceCheck && token === lastCheckedToken && serverEnabled !== null && lockState === 'unlocked' && activeSessionToken) {
      return Promise.resolve(true);
    }

    if (navigator.onLine === false) {
      if (prefs.lastKnownEnabled || serverEnabled === true) {
        lockState = 'locked';
        showLockOverlay('offline');
        return Promise.resolve(false);
      }
      lockState = 'unlocked';
      hideLockOverlay();
      return Promise.resolve(true);
    }

    // Hydrate tab-scoped D1 session if page was refreshed within the inactivity window
    if (!activeSessionToken) {
      var savedSess = loadTabSession();
      if (savedSess && savedSess.token) {
        var idleMs = Date.now() - (Number(savedSess.lastActivityAt) || 0);
        var limitMs = (prefs.autoLockMinutes || 10) * 60 * 1000;
        var notExpired = !savedSess.expiresAt || Date.now() < savedSess.expiresAt;
        if (notExpired && (limitMs <= 0 || idleMs < limitMs)) {
          activeSessionToken = savedSess.token;
          sessionExpiresAt = Number(savedSess.expiresAt) || 0;
          lastActivityAt = Number(savedSess.lastActivityAt) || Date.now();
        } else {
          clearTabSession();
        }
      }
    }

    lockState = 'checking';
    showLockOverlay('checking', 'Verifying PIN Lock status...');

    statusCheckInFlight = apiCall('status', { sessionToken: activeSessionToken || '' }).then(function (res) {
      lastCheckedToken = token;
      serverEnabled = Boolean(res.enabled);
      if (res.emailMasked) verifiedEmailMasked = res.emailMasked;
      savePrefs({ lastKnownEnabled: serverEnabled });
      refreshSettingsUI();

      if (!serverEnabled) {
        setUnlocked('', 0);
        return true;
      }

      if (activeSessionToken && res.sessionValid === true) {
        setUnlocked(activeSessionToken, sessionExpiresAt);
        return true;
      }

      lockState = 'locked';
      activeSessionToken = '';
      clearTabSession();
      showLockOverlay('verify');
      return false;
    }).catch(function (e) {
      if (e.code === 'OFFLINE' || navigator.onLine === false) {
        if (prefs.lastKnownEnabled || serverEnabled === true) {
          lockState = 'locked';
          showLockOverlay('offline', e.message);
          return false;
        }
        lockState = 'unlocked';
        hideLockOverlay();
        return true;
      }
      if (isAuthErrorCode(e.code)) {
        if (prefs.lastKnownEnabled || serverEnabled === true) {
          lockState = 'locked';
          showLockOverlay('auth_needed', e.message);
          return false;
        }
        lockState = 'unlocked';
        hideLockOverlay();
        return true;
      }
      if (prefs.lastKnownEnabled || serverEnabled === true) {
        lockState = 'locked';
        showLockOverlay('verify', e.message);
        return false;
      }
      lockState = 'unlocked';
      hideLockOverlay();
      return true;
    }).finally(function () {
      statusCheckInFlight = null;
    });

    return statusCheckInFlight;
  }

  function initLockCheck() {
    bindSettingsUI();
    return verifyAuthoritativeStatus(true);
  }

  function onAuthReady() {
    if (!isBackendConfigured()) return;
    var tok = getGoogleAccessToken();
    if (!tok) return;
    if (lockState === 'unlocked' && serverEnabled === true && activeSessionToken && tok === lastCheckedToken) {
      return;
    }
    verifyAuthoritativeStatus(true);
  }

  function onAuthSignedOut() {
    lastCheckedToken = '';
    verifiedEmailMasked = '';
    if (serverEnabled === true) {
      lockNow();
    } else {
      serverEnabled = null;
      refreshSettingsUI();
    }
  }

  ['click', 'keydown', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, resetInactivityTimer, { passive: true });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    var prefs = getPrefs();
    if (serverEnabled === true && lockState === 'unlocked') {
      if (prefs.autoLockMinutes > 0 && (Date.now() - lastActivityAt >= prefs.autoLockMinutes * 60 * 1000)) {
        lockNow();
        return;
      }
      if (activeSessionToken && navigator.onLine !== false && getGoogleAccessToken()) {
        apiCall('verify_session', { sessionToken: activeSessionToken }).then(function (res) {
          if (res.enabled && !res.sessionValid) {
            lockNow();
          }
        }).catch(function () {});
      }
    }
  });

  function getCloudMeta() {
    var prefs = getPrefs();
    return {
      enabled: Boolean(serverEnabled === true || prefs.lastKnownEnabled),
      autoLockMinutes: Number(prefs.autoLockMinutes || 10),
      accountEmail: String(verifiedEmailMasked || '').toLowerCase(),
      updatedAt: new Date().toISOString()
    };
  }

  function applyCloudMeta(meta) {
    if (!meta || typeof meta !== 'object') return;
    var patch = {};
    if (typeof meta.enabled === 'boolean' && meta.enabled) {
      patch.lastKnownEnabled = true;
    }
    if (meta.autoLockMinutes) {
      var mins = Number(meta.autoLockMinutes);
      if (mins >= 1) patch.autoLockMinutes = mins;
    }
    if (Object.keys(patch).length) {
      savePrefs(patch);
      refreshSettingsUI();
    }
  }

  CMS.pinLock = {
    init: initLockCheck,
    lockNow: lockNow,
    onAuthReady: onAuthReady,
    onAuthSignedOut: onAuthSignedOut,
    refreshUI: refreshSettingsUI,
    getCloudMeta: getCloudMeta,
    applyCloudMeta: applyCloudMeta,
    isLocked: function () { return lockState !== 'unlocked'; },
    getState: function () { return lockState; }
  };
})();
