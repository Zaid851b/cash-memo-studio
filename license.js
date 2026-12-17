/* ==========================================================================
   CASH MEMO STUDIO — BUYER ID LICENSING & 7-DAY TRIAL ENGINE (license.js)
   100% Compatible with Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html
   ========================================================================== */
(function () {
  'use strict';

  var TRIAL_DAYS = 7;
  var TRIAL_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;

  var _sha256 = (function () {
    var K = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221,
      3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580,
      3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986,
      2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895,
      666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037,
      2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344,
      430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779,
      1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298];
    function r(n, x) { return (x >>> n) | (x << (32 - n)); }
    return function (s) {
      var b = new TextEncoder().encode(s), l = b.length * 8, p = new Uint8Array(((b.length + 8 >> 6) + 1) * 64);
      p.set(b); p[b.length] = 128;
      var v = new DataView(p.buffer);
      v.setUint32(p.length - 8, Math.floor(l / 4294967296), false);
      v.setUint32(p.length - 4, l >>> 0, false);
      var H = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
      var w = new Uint32Array(64);
      for (var o = 0; o < p.length; o += 64) {
        for (var i = 0; i < 16; i++) w[i] = v.getUint32(o + i * 4, false);
        for (var i = 16; i < 64; i++) {
          var s0 = r(7, w[i - 15]) ^ r(18, w[i - 15]) ^ (w[i - 15] >>> 3);
          var s1 = r(17, w[i - 2]) ^ r(19, w[i - 2]) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        var a = H[0], c = H[1], d = H[2], e = H[3], f = H[4], g = H[5], h = H[6], k = H[7];
        for (var i = 0; i < 64; i++) {
          var S1 = r(6, f) ^ r(11, f) ^ r(25, f), ch = (f & g) ^ (~f & h);
          var t1 = (k + S1 + ch + K[i] + w[i]) >>> 0;
          var S0 = r(2, a) ^ r(13, a) ^ r(22, a), maj = (a & c) ^ (a & d) ^ (c & d);
          var t2 = (S0 + maj) >>> 0;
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

  function normalize(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function getBuyerId() {
    var p = CMS.state.profile;
    if (p.buyerDeviceId && /^CMS-[A-Z0-9]{6}$/.test(p.buyerDeviceId)) return p.buyerDeviceId;
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = 'CMS-';
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    p.buyerDeviceId = out;
    CMS.saveProfile();
    return out;
  }

  function expectedBuyerCode(bid) {
    var clean = normalize(bid);
    if (!clean) return '';
    var d = stretched('BUYER|' + _SEC_PEP + '|' + clean);
    return 'PRO-' + d.slice(0, 4).toUpperCase() + '-' + d.slice(4, 8).toUpperCase();
  }

  function isValidCode(code) {
    var clean = normalize(code);
    if (!clean) return false;
    if (clean === expectedBuyerCode(getBuyerId())) return true;
    var md = stretched('MASTER|' + _SEC_PEP + '|' + clean);
    for (var i = 0; i < _MASTER_DIGESTS.length; i++) {
      if (_MASTER_DIGESTS[i] === md) return true;
    }
    return false;
  }

  function evaluate() {
    var p = CMS.state.profile;
    if (p.licenseActivated && isValidCode(p.activatedCode)) {
      return { status: 'activated', expired: false, daysLeft: 9999 };
    }
    if (!p.trialStartedAt) p.trialStartedAt = new Date().toISOString();
    var nowMs = Date.now();
    if (nowMs > Number(p.maxSeenClockMs || 0)) p.maxSeenClockMs = nowMs;
    CMS.saveProfile();

    var startMs = Date.parse(p.trialStartedAt);
    if (isNaN(startMs)) startMs = nowMs;
    var effNow = Math.max(nowMs, Number(p.maxSeenClockMs || 0));
    var rem = TRIAL_MS - Math.max(0, effNow - startMs);
    var expired = rem <= 0;
    return {
      status: expired ? 'expired' : 'trial',
      expired: expired,
      daysLeft: expired ? 0 : Math.max(1, Math.ceil(rem / (24 * 60 * 60 * 1000)))
    };
  }

  function getSellerUpiQr() {
    var uri = 'upi://pay?pa=' + encodeURIComponent(sellerConfig.upiId) +
      '&pn=' + encodeURIComponent(sellerConfig.payeeName) +
      '&am=' + Number(sellerConfig.amountInr || 500).toFixed(2) +
      '&tn=CASHMEMO500&cu=INR';
    return CMS.generateQrDataUrl(uri, 6);
  }

  function getWhatsAppLink(expired) {
    var bid = getBuyerId();
    var msg = expired
      ? 'Hello, mera 7-day trial complete ho gaya hai. Maine ₹500 payment kar diya hai. Mera Buyer ID: ' + bid + ' hai, mujhe Seller Access Code bhej dein.'
      : 'Hello, maine ₹500 payment kar diya hai (Cash Memo Studio). Mera Buyer ID: ' + bid + ' hai. Mujhe mera unique Access Code bhej dein.';
    return 'https://wa.me/' + sellerConfig.whatsappNumber + '?text=' + encodeURIComponent(msg);
  }

  function activate(code) {
    if (!isValidCode(code)) return false;
    CMS.state.profile.licenseActivated = true;
    CMS.state.profile.activatedCode = normalize(code);
    CMS.saveProfile();
    refreshUI();
    if (window.CMSDrive && CMSDrive.isConnected()) CMSDrive.pushAll().catch(function () {});
    return true;
  }

  function refreshUI() {
    var info = evaluate();
    var sbBtn = document.getElementById('sidebarLicenseBtn');
    var setBadge = document.getElementById('settingsLicenseBadge');
    var setDetail = document.getElementById('settingsLicenseDetail');
    var setUpgradeBtn = document.getElementById('settingsActivateBtn');

    if (info.status === 'activated') {
      if (sbBtn) { sbBtn.classList.add('licensed'); sbBtn.innerHTML = '<span>Pro License Active</span><span>✓</span>'; }
      if (setBadge) { setBadge.className = 'badge badge-success'; setBadge.textContent = 'Activated'; }
      if (setDetail) setDetail.textContent = 'Lifetime Pro License Active (' + CMS.state.profile.activatedCode + ')';
      if (setUpgradeBtn) setUpgradeBtn.hidden = true;
    } else if (info.expired) {
      if (sbBtn) { sbBtn.classList.remove('licensed'); sbBtn.innerHTML = '<span>Trial Ended • Activate</span><span>→</span>'; }
      if (setBadge) { setBadge.className = 'badge badge-danger'; setBadge.textContent = 'Trial Expired'; }
      if (setDetail) setDetail.textContent = '7-Day Free Trial Ended — Enter Seller Access Code to unlock';
      if (setUpgradeBtn) setUpgradeBtn.hidden = false;
    } else {
      if (sbBtn) { sbBtn.classList.remove('licensed'); sbBtn.innerHTML = '<span>Trial: ' + info.daysLeft + 'd left</span><span>Upgrade</span>'; }
      if (setBadge) { setBadge.className = 'badge badge-warning'; setBadge.textContent = info.daysLeft + 'd Left'; }
      if (setDetail) setDetail.textContent = '7-Day Free Trial Active (' + info.daysLeft + ' day' + (info.daysLeft === 1 ? '' : 's') + ' remaining)';
      if (setUpgradeBtn) setUpgradeBtn.hidden = false;
    }
  }

  function openModal(allowDismiss) {
    var modal = document.getElementById('licenseModal');
    if (!modal) return;
    var bid = getBuyerId();
    var qr = getSellerUpiQr();
    var closeBtn = document.getElementById('licenseCloseBtn');
    if (closeBtn) closeBtn.hidden = !allowDismiss;
    var bidEl = document.getElementById('licBuyerId');
    if (bidEl) bidEl.textContent = bid;
    var qrImg = document.getElementById('licQrImg');
    if (qrImg && qr) qrImg.src = qr;
    var waLink = document.getElementById('licWaLink');
    if (waLink) waLink.href = getWhatsAppLink(!allowDismiss);
    var title = document.getElementById('licTitle');
    if (title) title.textContent = allowDismiss ? 'Activate Lifetime Pro (₹500)' : '7-Day Trial Completed — Activate Pro';
    var inp = document.getElementById('licCodeInput');
    if (inp) inp.value = '';
    var err = document.getElementById('licErrMsg');
    if (err) err.textContent = '';
    modal.hidden = false;
    if (window.CMSApp) CMSApp.pushModalState('licenseModal');
  }

  function enforceGate() {
    if (!CMS.state.profile.setupDone) return false;
    var info = evaluate();
    refreshUI();
    if (info.expired) {
      openModal(false);
      return true;
    }
    return false;
  }

  window.CMSLicense = {
    getBuyerId: getBuyerId,
    isValidCode: isValidCode,
    evaluate: evaluate,
    activate: activate,
    refreshUI: refreshUI,
    openModal: openModal,
    enforceGate: enforceGate,
    getSellerUpiQr: getSellerUpiQr,
    getWhatsAppLink: getWhatsAppLink
  };
})();
