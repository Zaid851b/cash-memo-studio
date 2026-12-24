/* ==========================================================================
   CASH MEMO STUDIO v35 — BUYER ID LICENSING & 7-DAY TRIAL ENGINE (license.js)
   100% Compatible with Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

  var _sha256 = (function () {
    var K = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];
    function r(n, x) { return (x >>> n) | (x << (32 - n)); }
    return function (s) {
      var b = new TextEncoder().encode(s), l = b.length * 8, p = new Uint8Array(((b.length + 8 >> 6) + 1) * 64);
      p.set(b); p[b.length] = 128;
      var v = new DataView(p.buffer);
      v.setUint32(p.length - 8, Math.floor(l / 4294967296), false);
      v.setUint32(p.length - 4, l >>> 0, false);
      var H = [1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225], w = new Uint32Array(64);
      for (var o = 0; o < p.length; o += 64) {
        for (var i = 0; i < 16; i++) w[i] = v.getUint32(o + i * 4, false);
        for (var i = 16; i < 64; i++) {
          var s0 = r(7, w[i - 15]) ^ r(18, w[i - 15]) ^ (w[i - 15] >>> 3);
          var s1 = r(17, w[i - 2]) ^ r(19, w[i - 2]) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        var a = H[0], c = H[1], d = H[2], e = H[3], f = H[4], g = H[5], h = H[6], k = H[7];
        for (var i = 0; i < 64; i++) {
          var S1 = r(6, f) ^ r(11, f) ^ r(25, f), ch = (f & g) ^ (~f & h), t1 = (k + S1 + ch + K[i] + w[i]) >>> 0;
          var S0 = r(2, a) ^ r(13, a) ^ r(22, a), maj = (a & c) ^ (a & d) ^ (c & d), t2 = (S0 + maj) >>> 0;
          k = h; h = g; g = f; f = (e + t1) >>> 0; e = d; d = c; c = a; a = (t1 + t2) >>> 0;
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + c) >>> 0; H[2] = (H[2] + d) >>> 0; H[3] = (H[3] + e) >>> 0;
        H[4] = (H[4] + f) >>> 0; H[5] = (H[5] + g) >>> 0; H[6] = (H[6] + h) >>> 0; H[7] = (H[7] + k) >>> 0;
      }
      return Array.from(H).map(function (x) { return x.toString(16).padStart(8, '0'); }).join('');
    };
  })();

  var _SEC_PEP = String.fromCharCode(90,66,95,66,65,83,84,65,87,65,76,65,95,66,72,65,86,78,65,71,65,82,95,50,48,50,54,95,75,79,84,65,75,53,48,48,95,35,57,52,48,56,50,48,48,50,57,55);
  var _MASTER_DIGESTS = [
    '55f1eca47d1011b1c24e77788293e44c8cda0e5dfff804cd75cfeaa3febf6ef2',
    '94a95456a7ef0e8db62a953c778987eac26ad1f415893e08401e9296b82fe4ee',
    '0a46affe0126bb313ca7f24d110b5e5214089b94553576d15a649075a922bcef',
    '54d486fcf54d97b67c7d56cd6f176b1c492e509f2e016524f1b8478b11d4d9fe'
  ];

  var sellerConfig = {
    whatsappNumber: '919408200297',
    upiId: 'bastawala@kotakbank',
    payeeName: 'Bastawala Bearing Stores',
    amountInr: 500
  };

  function stretched(txt) {
    var h = _sha256(txt);
    for (var i = 0; i < 250; i++) h = _sha256(h + ':' + txt);
    return h;
  }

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

  function expectedBuyerCode(bid) {
    var clean = normalizeCode(bid);
    if (!clean) return '';
    var d = stretched('BUYER|' + _SEC_PEP + '|' + clean);
    return 'PRO-' + d.slice(0, 4).toUpperCase() + '-' + d.slice(4, 8).toUpperCase();
  }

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

  function isValidCode(code) {
    var clean = normalizeCode(code);
    if (!clean) return false;
    // Never validate CMSL-* server licenses with client-side logic
    if (isServerCodeFormat(clean)) return false;
    if (clean === expectedBuyerCode(getOrCreateBuyerId())) return true;
    var digest = stretched('MASTER|' + _SEC_PEP + '|' + clean);
    return _MASTER_DIGESTS.indexOf(digest) !== -1;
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
    } else if (p.licenseActivated && isValidCode(p.activatedCode)) {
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
    expectedBuyerCode: expectedBuyerCode,
    getOrCreateBuyerId: getOrCreateBuyerId,
    refreshUI: refreshUI,
    openLicenseModal: openLicenseModal
  };
})();
