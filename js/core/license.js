/* ==========================================================================
   CASH MEMO STUDIO v35 — BUYER ID LICENSING & 7-DAY TRIAL ENGINE (license.js)
   100% Compatible with Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

  var sellerConfig = {
    whatsappNumber: '919408200297',
    upiId: 'bastawala@kotakbank',
    payeeName: 'Bastawala Bearing Stores',
    amountInr: 500
  };

  function normalizeCode(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function getOrCreateBuyerId() {
    var p = CMS.state.profile;
    if (p.buyerDeviceId && /^CMS-[A-Z0-9]{6}$/.test(p.buyerDeviceId)) return p.buyerDeviceId;
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = 'CMS-';
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    p.buyerDeviceId = out;
    CMS.saveProfile();
    return out;
  }

  var LEGACY_CODE_RE = /^PRO-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  var SERVER_CODE_RE = /^CMSL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var _lastReverifyAtMs = 0;

  function isServerCodeFormat(code) {
    return SERVER_CODE_RE.test(normalizeCode(code));
  }

  function getLicenseBackendUrl() {
    var cfg = (window.CMS_CONFIG && window.CMS_CONFIG.LICENSE_BACKEND_URL) || '';
    var u = String(cfg).trim().replace(/\/+$/, '');
    return (u && u.indexOf('https://') === 0 && u.indexOf('REPLACE_WITH') === -1) ? u : '';
  }

  function isValidCode(_code) {
    // All license activations must be verified server-side; never validate codes client-side.
    return false;
  }

  function verifyServerCode(code, buyerId) {
    var backend = getLicenseBackendUrl();
    if (!backend) {
      return Promise.resolve({
        ok: false,
        reason: 'server_unconfigured',
        message: 'Licensing server is not configured yet. Please contact support on WhatsApp.'
      });
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve({
        ok: false,
        reason: 'network_unavailable',
        message: 'Unable to reach licensing server from this browser. Please check your connection.'
      });
    }
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 10000) : null;
    var expectedBuyer = normalizeCode(buyerId || getOrCreateBuyerId());
    return fetch(backend + '/api/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        licenseCode: normalizeCode(code),
        buyerId: expectedBuyer
      }),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data && data.valid === true) {
          var validShape = (
            data.status === 'active' &&
            typeof data.licenseId === 'string' && UUID_RE.test(data.licenseId) &&
            normalizeCode(data.buyerId) === expectedBuyer &&
            typeof data.codeMasked === 'string' && data.codeMasked.indexOf('CMSL-') === 0
          );
          if (!validShape) {
            return {
              ok: false,
              reason: 'invalid_response',
              message: 'Unexpected response from licensing server. Please try again or contact support.'
            };
          }
          return { ok: true, data: data };
        }
        var reason = (data && data.reason) || ('http_' + res.status);
        var msgMap = {
          revoked: 'This license has been revoked. Please contact support on WhatsApp.',
          buyer_mismatch: 'This license is bound to a different Buyer ID. Use recovery or contact support.',
          not_found: 'License code not found. Please double-check the code with support.',
          invalid_signature: 'License verification failed. Please contact support.',
          key_retired: 'This license key has been retired. Please contact support for replacement.',
          invalid_format: 'Invalid license code format. Expected CMSL-XXXX-XXXX-XXXX-XXXX.',
          rate_limited: 'Too many verification attempts. Please wait a minute and try again.'
        };
        return { ok: false, reason: reason, message: msgMap[reason] || ('License verification failed (' + reason + ').') };
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return {
        ok: false,
        reason: 'network_unavailable',
        message: 'Unable to reach the licensing server. Connect to the internet and try again.'
      };
    });
  }

  function applyServerActivation(code, serverData) {
    var p = CMS.state.profile;
    p.licenseActivated = true;
    p.activatedCode = normalizeCode(code);
    p.licenseType = 'server';
    p.licenseStatus = 'active';
    p.licenseId = serverData.licenseId || '';
    p.licenseCodeMasked = serverData.codeMasked || '';
    p.licenseVerifiedAt = new Date().toISOString();
    CMS.saveProfile();
  }

  function applyServerRevocation(reason) {
    var p = CMS.state.profile;
    p.licenseActivated = false;
    p.activatedCode = '';
    p.licenseStatus = reason === 'revoked' ? 'revoked' : 'unverified';
    CMS.saveProfile();
  }

  function evaluate() {
    var p = CMS.state.profile;
    if (p.licenseStatus === 'revoked') {
      return { status: 'revoked', licenseType: p.licenseType || 'server', expired: true, daysLeft: 0 };
    }
    var pendingServerVerify = false;
    if (p.licenseType === 'server' && isServerCodeFormat(p.activatedCode)) {
      if (p.licenseActivated && p.licenseStatus === 'active' && p.licenseVerifiedAt && !isNaN(Date.parse(p.licenseVerifiedAt))) {
        return { status: 'activated', licenseType: 'server', expired: false, daysLeft: 9999 };
      }
      pendingServerVerify = true;
    } else if (p.licenseActivated && p.licenseType !== 'server' && LEGACY_CODE_RE.test(normalizeCode(p.activatedCode))) {
      return { status: 'activated', licenseType: 'legacy', expired: false, daysLeft: 9999 };
    }
    if (!p.trialStartedAt) p.trialStartedAt = new Date().toISOString();
    var nowMs = Date.now();
    if (nowMs > Number(p.maxSeenClockMs || 0)) p.maxSeenClockMs = nowMs;
    CMS.saveProfile();
    var startMs = Date.parse(p.trialStartedAt);
    if (isNaN(startMs)) startMs = nowMs;
    var effectiveNow = Math.max(nowMs, Number(p.maxSeenClockMs || 0));
    var remaining = TRIAL_MS - Math.max(0, effectiveNow - startMs);
    var expired = remaining <= 0;
    var daysLeft = expired ? 0 : Math.max(1, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
    if (pendingServerVerify) {
      return { status: 'unverified', licenseType: 'server', expired: expired, daysLeft: daysLeft };
    }
    return { status: expired ? 'expired' : 'trial', licenseType: '', expired: expired, daysLeft: daysLeft };
  }

  function renderSellerQrAndLinks() {
    var bid = getOrCreateBuyerId();
    var upiUri = 'upi://pay?pa=' + encodeURIComponent(sellerConfig.upiId) +
      '&pn=' + encodeURIComponent(sellerConfig.payeeName) +
      '&am=' + Number(sellerConfig.amountInr).toFixed(2) + '&tn=CASHMEMO500&cu=INR';
    var qrUrl = CMS.generateQrDataUrl(upiUri);
    var waMsg = 'Hello, I paid Rs.' + sellerConfig.amountInr + ' for Cash Memo Studio. My Buyer ID is ' + bid + '. Please share my Lifetime Access Code.';
    var waHref = 'https://wa.me/' + sellerConfig.whatsappNumber + '?text=' + encodeURIComponent(waMsg);

    ['wizBuyerId', 'lockBuyerId', 'settingsBuyerIdText'].forEach(function (id) {
      if ($(id)) $(id).textContent = bid;
    });
    if ($('wizSellerQr') && qrUrl) $('wizSellerQr').src = qrUrl;
    if ($('lockSellerQr') && qrUrl) $('lockSellerQr').src = qrUrl;
    if ($('wizSellerWaLink')) $('wizSellerWaLink').href = waHref;
    if ($('lockSellerWaLink')) $('lockSellerWaLink').href = waHref;
  }

  function refreshUI() {
    var info = evaluate();
    var pill = $('sidebarLicenseBtn');
    var lbl = $('sidebarLicenseLabel');
    var setBadge = $('settingsLicenseBadge');
    var setText = $('settingsLicenseText');
    var setBtn = $('settingsOpenLicenseBtn');

    if (pill && lbl) {
      pill.classList.remove('is-trial', 'is-active');
      if (info.status === 'activated') {
        pill.classList.add('is-active');
        lbl.textContent = info.licenseType === 'server' ? 'Lifetime Pro (Verified)' : 'Lifetime Pro Active';
      } else if (info.status === 'revoked') {
        lbl.textContent = 'License Revoked';
      } else if (info.status === 'unverified') {
        pill.classList.add('is-trial');
        lbl.textContent = 'Verify Pending';
      } else if (info.expired) {
        lbl.textContent = 'Trial Ended • Activate';
      } else {
        pill.classList.add('is-trial');
        lbl.textContent = 'Trial: ' + info.daysLeft + 'd left';
      }
    }
    if (setBadge && setText) {
      if (info.status === 'activated') {
        setBadge.className = 'badge badge-paid';
        setBadge.textContent = info.licenseType === 'server' ? 'Verified' : 'Activated';
        var displayCode = info.licenseType === 'server'
          ? (CMS.state.profile.licenseCodeMasked || 'CMSL-****')
          : (CMS.state.profile.activatedCode || '');
        setText.textContent = info.licenseType === 'server'
          ? 'Lifetime License Verified (' + displayCode + ')'
          : 'Lifetime License Active (Legacy • ' + displayCode + ')';
        if (setBtn) setBtn.hidden = true;
      } else if (info.status === 'revoked') {
        setBadge.className = 'badge badge-unpaid';
        setBadge.textContent = 'Revoked';
        setText.textContent = 'License Revoked — Contact Support';
        if (setBtn) setBtn.hidden = false;
      } else if (info.status === 'unverified') {
        setBadge.className = 'badge badge-warning';
        setBadge.textContent = 'Pending';
        setText.textContent = 'Server Verification Pending (Connect Online)';
        if (setBtn) setBtn.hidden = false;
      } else if (info.expired) {
        setBadge.className = 'badge badge-unpaid';
        setBadge.textContent = 'Expired';
        setText.textContent = '7-Day Free Trial Ended';
        if (setBtn) setBtn.hidden = false;
      } else {
        setBadge.className = 'badge badge-warning';
        setBadge.textContent = info.daysLeft + 'd Left';
        setText.textContent = 'Free Trial Active (' + info.daysLeft + ' days remaining)';
        if (setBtn) setBtn.hidden = false;
      }
    }
    renderSellerQrAndLinks();
  }

  function openLicenseModal(allowDismiss) {
    renderSellerQrAndLinks();
    if ($('closeLicenseModalBtn')) $('closeLicenseModalBtn').hidden = !allowDismiss;
    if ($('licenseCodeInput')) $('licenseCodeInput').value = '';
    if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
    var wasHidden = Boolean($('licenseModal') && $('licenseModal').hidden);
    if ($('licenseModal')) $('licenseModal').hidden = false;
    if (allowDismiss && wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('licenseModal');
  }

  function init() {
    refreshUI();

    if ($('sidebarLicenseBtn')) {
      $('sidebarLicenseBtn').addEventListener('click', function () {
        var info = evaluate();
        if (info.status === 'activated') CMS.showToast('Lifetime Pro License is active.');
        else openLicenseModal(!info.expired);
      });
    }
    if ($('settingsOpenLicenseBtn')) {
      $('settingsOpenLicenseBtn').addEventListener('click', function () {
        var info = evaluate();
        openLicenseModal(!info.expired);
      });
    }
    if ($('closeLicenseModalBtn')) {
      $('closeLicenseModalBtn').addEventListener('click', function () {
        var wasOpen = Boolean($('licenseModal') && !$('licenseModal').hidden);
        $('licenseModal').hidden = true;
        if (wasOpen && CMS.consumeModalHistory) CMS.consumeModalHistory('licenseModal');
      });
    }
    if ($('licenseCodeInput')) { $('licenseCodeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter' && $('verifyLicenseBtn')) $('verifyLicenseBtn').click(); }); }
    if ($('verifyLicenseBtn')) {
      $('verifyLicenseBtn').addEventListener('click', function () {
        var btn = $('verifyLicenseBtn');
        var code = normalizeCode($('licenseCodeInput').value);
        $('licenseErrorMsg').textContent = '';
        if (!code) {
          $('licenseErrorMsg').textContent = 'Please enter your license code.';
          return;
        }
        if (isServerCodeFormat(code)) {
          btn.disabled = true;
          $('licenseErrorMsg').textContent = 'Verifying with licensing server…';
          verifyServerCode(code, getOrCreateBuyerId()).then(function (res) {
            btn.disabled = false;
            if (!res.ok) {
              if (res.reason === 'revoked') {
                applyServerRevocation('revoked');
                refreshUI();
              }
              $('licenseErrorMsg').textContent = res.message;
              return;
            }
            applyServerActivation(code, res.data);
            refreshUI();
            $('licenseModal').hidden = true;
            CMS.showToast('Lifetime Pro Access verified!');
            if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
          });
          return;
        }
        if (!isValidCode(code)) {
          $('licenseErrorMsg').textContent = 'Invalid Seller Access Code. Please verify with support.';
          return;
        }
        CMS.state.profile.licenseActivated = true;
        CMS.state.profile.activatedCode = code;
        CMS.state.profile.licenseType = 'legacy';
        CMS.state.profile.licenseStatus = 'active';
        CMS.state.profile.licenseId = '';
        CMS.state.profile.licenseCodeMasked = '';
        CMS.state.profile.licenseVerifiedAt = '';
        CMS.saveProfile();
        refreshUI();
        $('licenseModal').hidden = true;
        CMS.showToast('Lifetime Pro Access activated!');
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      });
    }

    // First-Time Setup Wizard (guarded against overwriting existing cloud-restored profiles)
    function completeSetup(connectCloud) {
      var curProfile = (CMS.state && CMS.state.profile) || {};
      var hasExistingProfile = Boolean(
        curProfile.setupDone &&
        curProfile.shopName &&
        curProfile.shopName !== 'YOUR SHOP NAME' &&
        curProfile.shopName !== 'My Business'
      );
      if (hasExistingProfile && !(CMS.accountRestore && CMS.accountRestore.allowOnboardingOverwrite)) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        if (CMS.applyProfileToUI) CMS.applyProfileToUI();
        refreshUI();
        CMS.showToast('Existing business profile preserved.');
        return;
      }
      var shop = ($('wizShopName').value || '').trim();
      if (!shop) {
        $('wizErrorMsg').textContent = 'Please enter your Shop / Business Name.';
        return;
      }
      var code = normalizeCode($('wizAccessCode').value);
      if (code) {
        if (isServerCodeFormat(code)) {
          $('wizErrorMsg').textContent = 'CMSL codes require online verification — leave blank now and activate in Settings after setup.';
          return;
        }
        if (!isValidCode(code)) {
          $('wizErrorMsg').textContent = 'Invalid Access Code (leave blank for 7-day free trial).';
          return;
        }
        CMS.state.profile.licenseActivated = true;
        CMS.state.profile.activatedCode = code;
        CMS.state.profile.licenseType = 'legacy';
        CMS.state.profile.licenseStatus = 'active';
        CMS.state.profile.licenseId = '';
        CMS.state.profile.licenseCodeMasked = '';
        CMS.state.profile.licenseVerifiedAt = '';
      }
      var prevShop = String(curProfile.shopName || '').trim();
      var isPlaceholder = !prevShop || prevShop === 'YOUR SHOP NAME' || prevShop === 'My Business';
      if (isPlaceholder || !curProfile.setupDone) {
        CMS.state.profile.shopName = shop;
      }
      var wizSub = ($('wizShopSub').value || '').trim();
      if (wizSub || !curProfile.shopSub) CMS.state.profile.shopSub = wizSub;
      var wizUpi = ($('wizUpiId').value || '').trim();
      if (wizUpi || !curProfile.upiId) CMS.state.profile.upiId = wizUpi;
      if (!curProfile.signSub || isPlaceholder) CMS.state.profile.signSub = 'For, ' + (CMS.state.profile.shopName || shop);
      CMS.state.profile.setupDone = true;
      CMS.state.profile.updatedAt = new Date().toISOString();
      CMS.saveProfile();
      if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
      if (CMS.applyProfileToUI) CMS.applyProfileToUI();
      if (CMS.editor) CMS.editor.renderPreview(false);
      refreshUI();
      CMS.showToast('Workspace ready!');
      if (connectCloud && CMS.drive && CMS.drive.connectAndSync) {
        CMS.drive.connectAndSync(false).catch(function () {});
      }
    }

    if ($('wizFinishBtn')) $('wizFinishBtn').addEventListener('click', function () { completeSetup(false); });
    if ($('wizSkipOfflineBtn')) $('wizSkipOfflineBtn').addEventListener('click', function () { completeSetup(false); });
    if ($('wizConnectDriveBtn')) {
      $('wizConnectDriveBtn').addEventListener('click', function () {
        if (CMS.drive && CMS.drive.connectAndSync) {
          CMS.drive.connectAndSync(true).then(function () {
            $('wizConnectDriveBtn').textContent = '✓ Google Drive Connected';
          }).catch(function (err) {
            CMS.showToast(err.message || 'Drive connection cancelled', 'error');
          });
        }
      });
    }

    function evaluateSetupGate() {
      var p = (CMS.state && CMS.state.profile) || {};
      var hasShop = Boolean(p.shopName && p.shopName !== 'YOUR SHOP NAME' && p.shopName !== 'My Business');
      var hasCloudBinding = Boolean(CMS.state && CMS.state.driveMeta && (CMS.state.driveMeta.spreadsheetId || CMS.state.driveMeta.connectedEmail || CMS.state.driveMeta.permanentlyBound));
      if (p.setupDone || hasShop) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        var info = evaluate();
        if (info.expired) openLicenseModal(false);
        return;
      }
      if (hasCloudBinding && CMS.accountRestore && CMS.accountRestore.isRestoring && CMS.accountRestore.isRestoring()) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        return;
      }
      if ($('setupWizardModal')) {
        $('setupWizardModal').hidden = false;
        setTimeout(renderSellerQrAndLinks, 400);
      }
    }
    CMS.licenseEvaluateSetupGate = evaluateSetupGate;
    if (!CMS.state.profile.setupDone) {
      if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
      setTimeout(evaluateSetupGate, 1800);
    } else {
      var info = evaluate();
      if (info.expired) openLicenseModal(false);
    }

    // Re-verify active server-issued CMSL-* licenses in background when online
    if (window.addEventListener) {
      window.addEventListener('online', function () {
        reverifyActiveServerLicense();
      });
    }
    setTimeout(function () {
      reverifyActiveServerLicense();
    }, 1500);
  }

  function reverifyActiveServerLicense(force) {
    var p = (CMS.state && CMS.state.profile) || {};
    if (!p.licenseActivated || p.licenseType !== 'server' || !isServerCodeFormat(p.activatedCode)) {
      return Promise.resolve({ skipped: true });
    }
    if (!getLicenseBackendUrl()) return Promise.resolve({ skipped: true });
    var nowMs = Date.now();
    if (!force && _lastReverifyAtMs && (nowMs - _lastReverifyAtMs) < 60000) {
      return Promise.resolve({ skipped: true, throttled: true });
    }
    _lastReverifyAtMs = nowMs;
    return verifyServerCode(p.activatedCode, getOrCreateBuyerId()).then(function (res) {
      if (res.ok) {
        applyServerActivation(p.activatedCode, res.data);
        refreshUI();
        return res;
      }
      if (res.reason === 'revoked' || res.reason === 'buyer_mismatch' || res.reason === 'invalid_signature' || res.reason === 'key_retired' || res.reason === 'not_found') {
        applyServerRevocation(res.reason === 'revoked' ? 'revoked' : 'unverified');
        refreshUI();
        if (evaluate().expired) openLicenseModal(false);
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = res.message;
      }
      return res;
    });
  }

  CMS.license = {
    init: init,
    evaluate: evaluate,
    isValidCode: isValidCode,
    isServerCodeFormat: isServerCodeFormat,
    verifyServerCode: verifyServerCode,
    reverifyActiveServerLicense: reverifyActiveServerLicense,
    getOrCreateBuyerId: getOrCreateBuyerId,
    refreshUI: refreshUI,
    openLicenseModal: openLicenseModal
  };
})();
