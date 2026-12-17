/* ==========================================================================
   CASH MEMO STUDIO v35.4 — CORE STORE, UTILITIES & BACKWARD-COMPATIBLE PERSISTENCE
   ========================================================================== */
(function () {
  'use strict';

  var KEYS = {
    ARCHIVE: 'cashMemoStudio_Archive_v3',
    PROFILE: 'cashMemoStudio_BusinessProfile_v3',
    DRIVE_META: 'cashMemoStudio_DriveMeta_v3',
    DRIVE_TOKEN: 'cashMemoStudio_DriveTokenCache_v1',
    DELETED: 'cashMemoStudio_DeletedMemos_v3',
    PENDING_SYNC: 'cashMemoStudio_PendingSync_v3',
    SIG: 'cashMemoStudio_Signature_v3',
    QR: 'cashMemoStudio_CustomQr_v3',
    GST_CFG: 'cashMemoStudio_GstFullConfig_v2',
    DOC_MODE: 'cashMemoStudio_DocMode_v1',
    QUOTE_META: 'cashMemoStudio_QuotationMeta_v1',
    CATALOG: 'cashMemoStudio_ItemCatalog_v1',
    PARTIES: 'cashMemoStudio_PartyDirectory_v1',
    DESIGN: 'cashMemoStudio_OutputMemoDesign_v2',
    CUSTOM_DESIGN: 'cashMemoStudio_SavedCustomPreset_v1',
    TERMS_NOTE: 'cashMemoStudio_MemoTermsNote_v1',
    SELLER: 'cashMemoStudio_SellerContact_v1',
    THEME: 'cashMemoStudio_ThemeMode_v1',
    INSTALLED: 'cashMemoStudio_AppInstalled_v1',
    QR_LOCK_PREF: 'cashMemoStudio_QrLockPref_v1'
  };

  var GST_STATES = {
    '01': '01 - Jammu & Kashmir', '02': '02 - Himachal Pradesh', '03': '03 - Punjab',
    '04': '04 - Chandigarh', '05': '05 - Uttarakhand', '06': '06 - Haryana',
    '07': '07 - Delhi', '08': '08 - Rajasthan', '09': '09 - Uttar Pradesh',
    '10': '10 - Bihar', '11': '11 - Sikkim', '12': '12 - Arunachal Pradesh',
    '13': '13 - Nagaland', '14': '14 - Manipur', '15': '15 - Mizoram',
    '16': '16 - Tripura', '17': '17 - Meghalaya', '18': '18 - Assam',
    '19': '19 - West Bengal', '20': '20 - Jharkhand', '21': '21 - Odisha',
    '22': '22 - Chhattisgarh', '23': '23 - Madhya Pradesh', '24': '24 - Gujarat',
    '26': '26 - Dadra & Nagar Haveli and Daman & Diu', '27': '27 - Maharashtra',
    '29': '29 - Karnataka', '30': '30 - Goa', '31': '31 - Lakshadweep',
    '32': '32 - Kerala', '33': '33 - Tamil Nadu', '34': '34 - Puducherry',
    '35': '35 - Andaman & Nicobar Islands', '36': '36 - Telangana',
    '37': '37 - Andhra Pradesh', '38': '38 - Ladakh'
  };

  var DEFAULT_PROFILE = {
    setupDone: false,
    shopName: 'YOUR SHOP NAME',
    shopSub: 'CITY - PINCODE • MOBILE',
    docTitle: 'CASH MEMO',
    upiId: '',
    accountName: '',
    itemPrefix: '',
    signSub: '',
    footerText: 'Thank you for your business!',
    trialStartedAt: '',
    maxSeenClockMs: 0,
    buyerDeviceId: '',
    licenseActivated: false,
    activatedCode: '',
    updatedAt: ''
  };

  var DEFAULT_GST = {
    supplierName: '',
    supplierAddr: '',
    supplierGstin: '',
    supplierState: '24 - Gujarat',
    supplierPan: '',
    supplierCin: '',
    jurisdiction: 'Subject to Local Jurisdiction',
    copyLabel: 'Original For Recipient',
    defaultUnit: 'PCS',
    defaultHsn: '',
    taxMode: 'cgst_sgst',
    gstRate: '18',
    bankName: '',
    bankBranch: '',
    bankAcNo: '',
    bankIfsc: '',
    gstUpiId: '',
    creditDays: '0',
    paymentTerms: 'CASH / ADVANCE',
    termsText: '1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction.\n3. Delivery Ex-Our Works.',
    signatoryFor: ''
  };

  var DEFAULT_DESIGN = {
    presetId: 'royal-gold',
    primaryColor: '#081b33',
    secondaryColor: '#102c52',
    accentColor: '#c59b27',
    headerStyle: 'ribbon',
    tableStyle: 'zebra',
    totalStyle: 'navy',
    cornerStyle: 'soft',
    headerAlign: 'center',
    fontFamily: 'modern',
    fontScale: '1',
    watermarkText: '',
    showQr: true,
    showSig: true,
    showSub: true
  };

  var corruptedKeys = [];
  var lastStorageWarningAt = 0;

  function safeJsonParse(raw, fallback, storageKey) {
    if (!raw) return fallback;
    try {
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) {
      if (storageKey) {
        corruptedKeys.push(storageKey);
        try {
          if (!localStorage.getItem(storageKey + '_corrupt_backup')) {
            localStorage.setItem(storageKey + '_corrupt_backup', raw);
          }
        } catch (err) {}
      }
      return fallback;
    }
  }

  function safeSetItem(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      var isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      var now = Date.now();
      if (now - lastStorageWarningAt > 3500) {
        lastStorageWarningAt = now;
        var msg = isQuota
          ? 'Browser storage full! Export a JSON backup in Settings or clear old images.'
          : 'Unable to save locally (browser storage restricted). Export a backup.';
        if (document.getElementById('toastHost')) showToast(msg, 'error');
      }
      return false;
    }
  }

  function safeRemoveItem(key) {
    try { localStorage.removeItem(key); return true; } catch (e) { return false; }
  }

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function round2(n) {
    var v = Number(n) || 0;
    return Math.round((v + Number.EPSILON) * 100) / 100;
  }

  function money(n, dec) {
    var d = dec == null ? 2 : dec;
    var val = Number(n || 0);
    if (!Number.isFinite(val)) val = 0;
    if (Math.abs(val) < 0.0005) val = 0;
    return val.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function today() {
    var d = new Date();
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return String(d.getDate()).padStart(2, '0') + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }

  function amountWords(v) {
    var small = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function under(n) {
      var a = [];
      if (n >= 100) { a.push(small[Math.floor(n / 100)] + ' Hundred'); n %= 100; }
      if (n >= 20) { a.push(tens[Math.floor(n / 10)]); if (n % 10) a.push(small[n % 10]); }
      else if (n > 0) a.push(small[n]);
      return a.join(' ');
    }
    function words(n) {
      n = Math.floor(Math.abs(n));
      if (!n) return 'Zero';
      var a = [], units = [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [1, '']];
      for (var i = 0; i < units.length; i++) {
        if (n >= units[i][0]) {
          var chunk = Math.floor(n / units[i][0]);
          if (i === 0 && chunk >= 100) a.push(words(chunk) + ' ' + units[i][1]);
          else a.push(under(chunk) + (units[i][1] ? ' ' + units[i][1] : ''));
          n %= units[i][0];
        }
      }
      return a.join(' ').replace(/\s+/g, ' ').trim();
    }
    var paise = Math.round(Math.max(0, Number(v) || 0) * 100);
    var r = Math.floor(paise / 100), p = paise % 100;
    return 'Rupees ' + words(r) + (p ? ' and ' + words(p) + ' Paise' : '') + ' Only';
  }

  function parseMemoDate(dateStr, fallbackIso) {
    var s = String(dateStr || '').trim();
    var m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
    if (m) {
      var map = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      if (map[m[2].toLowerCase()] !== undefined) return new Date(Number(m[3]), map[m[2].toLowerCase()], Number(m[1])).getTime();
    }
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
    var parsed = Date.parse(s);
    if (!isNaN(parsed)) return parsed;
    var fb = Date.parse(String(fallbackIso || ''));
    return isNaN(fb) ? 0 : fb;
  }

  function extractMonthKey(dateStr) {
    var s = String(dateStr || '').trim();
    var m = s.match(/([A-Za-z]{3})\s+(\d{4})$/);
    if (m) {
      var mon = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
      return mon + ' ' + m[2];
    }
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var idx = Number(dmy[2]) - 1;
      if (idx >= 0 && idx < 12) return names[idx] + ' ' + dmy[3];
    }
    return '';
  }

  function isValidGstin(gstin) {
    var c = String(gstin || '').trim().toUpperCase();
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(c)) return false;
    return Boolean(GST_STATES[c.slice(0, 2)]);
  }

  function extractPanFromGstin(gstin) {
    var c = String(gstin || '').trim().toUpperCase();
    return (c.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]/.test(c)) ? c.slice(2, 12) : '';
  }

  function extractStateFromGstin(gstin) {
    var c = String(gstin || '').trim().toUpperCase();
    return (c.length >= 2 && GST_STATES[c.slice(0, 2)]) ? GST_STATES[c.slice(0, 2)] : '';
  }

  function isSafeImageDataUrl(url) {
    var s = String(url || '').trim();
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s);
  }

  function sanitizeCsvCell(val) {
    var s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function getDocType(m) {
    if (!m) return 'cash_memo';
    if (m.docType === 'gst' || m.docType === 'quotation' || m.docType === 'cash_memo') return m.docType;
    var no = String(m.memoNo || '');
    if (/^GST[-_]/i.test(no)) return 'gst';
    if (/^QUO[-_]/i.test(no)) return 'quotation';
    return 'cash_memo';
  }

  function showToast(msg, type) {
    var host = $('toastHost');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type === 'error' ? 'toast-error' : 'toast-success');
    el.textContent = msg;
    host.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 250);
    }, type === 'error' ? 3800 : 2600);
  }

  function openGenericModal(title, bodyHtml, footHtml, sizeClass) {
    var backdrop = $('genericModal');
    var panel = $('genericModalPanel');
    if (!backdrop || !panel) return;
    panel.className = 'modal-panel' + (sizeClass ? ' ' + sizeClass : '');
    $('genericModalTitle').textContent = title;
    $('genericModalBody').innerHTML = bodyHtml || '';
    var foot = $('genericModalFoot');
    if (footHtml) {
      foot.innerHTML = footHtml;
      foot.hidden = false;
    } else {
      foot.innerHTML = '';
      foot.hidden = true;
    }
    backdrop.hidden = false;
    if (window.CMS && window.CMS.pushModalHistory) window.CMS.pushModalHistory('genericModal');
  }

  function closeModal(id) {
    var el = $(id);
    if (el) el.hidden = true;
  }

  function generateQrDataUrl(text) {
    if (!text || typeof window.qrcode !== 'function') return '';
    try {
      var qr = window.qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      var count = qr.getModuleCount(), scale = 8, size = count * scale;
      var cvs = document.createElement('canvas');
      cvs.width = size; cvs.height = size;
      var ctx = cvs.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#081b33';
      for (var r = 0; r < count; r++) {
        for (var c = 0; c < count; c++) {
          if (qr.isDark(r, c)) ctx.fillRect(c * scale, r * scale, scale, scale);
        }
      }
      return cvs.toDataURL('image/png');
    } catch (e) { return ''; }
  }

  function compressImageDataUrl(dataUrl, maxW, maxH, removePaperBg) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var ratio = Math.min(1, maxW / img.width, maxH / img.height);
          var w = Math.max(1, Math.round(img.width * ratio)), h = Math.max(1, Math.round(img.height * ratio));
          var cvs = document.createElement('canvas');
          cvs.width = w; cvs.height = h;
          var ctx = cvs.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          if (removePaperBg) {
            var imgData = ctx.getImageData(0, 0, w, h), d = imgData.data;
            for (var p = 0; p < d.length; p += 4) {
              var lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
              if (lum > 205) d[p + 3] = 0;
              else { d[p] = 10; d[p + 1] = 28; d[p + 2] = 62; }
            }
            ctx.putImageData(imgData, 0, 0);
          }
          resolve(cvs.toDataURL('image/png'));
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  // Load initial state from existing backward-compatible localStorage keys
  var rawArchive = safeJsonParse(localStorage.getItem(KEYS.ARCHIVE), {}, KEYS.ARCHIVE);
  var memos = (rawArchive && rawArchive.memos && typeof rawArchive.memos === 'object' && !Array.isArray(rawArchive.memos))
    ? rawArchive.memos
    : (rawArchive && typeof rawArchive === 'object' && !Array.isArray(rawArchive) ? rawArchive : {});
  var profile = Object.assign({}, DEFAULT_PROFILE, safeJsonParse(localStorage.getItem(KEYS.PROFILE), {}, KEYS.PROFILE));
  var driveMeta = Object.assign({ spreadsheetId: '', spreadsheetName: 'Cash_Memo_Studio_Database', connectedEmail: '', permanentlyBound: false }, safeJsonParse(localStorage.getItem(KEYS.DRIVE_META), {}, KEYS.DRIVE_META));
  var gstCfg = Object.assign({}, DEFAULT_GST, safeJsonParse(localStorage.getItem(KEYS.GST_CFG), {}, KEYS.GST_CFG));
  var designCfg = Object.assign({}, DEFAULT_DESIGN, safeJsonParse(localStorage.getItem(KEYS.DESIGN), {}, KEYS.DESIGN));
  var catalog = safeJsonParse(localStorage.getItem(KEYS.CATALOG), {}, KEYS.CATALOG);
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) catalog = {};
  var parties = safeJsonParse(localStorage.getItem(KEYS.PARTIES), {}, KEYS.PARTIES);
  if (!parties || typeof parties !== 'object' || Array.isArray(parties)) parties = {};
  var deletedTombstones = safeJsonParse(localStorage.getItem(KEYS.DELETED), {}, KEYS.DELETED);
  if (!deletedTombstones || typeof deletedTombstones !== 'object' || Array.isArray(deletedTombstones)) deletedTombstones = {};
  var quoteMeta = Object.assign({ validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' }, safeJsonParse(localStorage.getItem(KEYS.QUOTE_META), {}, KEYS.QUOTE_META));
  var docMode = localStorage.getItem(KEYS.DOC_MODE) || 'cash_memo';
  if (['cash_memo', 'gst', 'quotation'].indexOf(docMode) === -1) docMode = 'cash_memo';

  if (!profile.setupDone && (Object.keys(memos).length > 0 || driveMeta.spreadsheetId)) {
    profile.setupDone = true;
    safeSetItem(KEYS.PROFILE, JSON.stringify(profile));
  }

  var rawQr = localStorage.getItem(KEYS.QR) || '';
  var rawSig = localStorage.getItem(KEYS.SIG) || '';

  window.CMS = {
    BUILD_VERSION: 'CMS-BUILD-2026.12.17.08-V35.5',
    KEYS: KEYS,
    GST_STATES: GST_STATES,
    DEFAULT_PROFILE: DEFAULT_PROFILE,
    DEFAULT_GST: DEFAULT_GST,
    DEFAULT_DESIGN: DEFAULT_DESIGN,
    state: {
      memos: memos,
      profile: profile,
      driveMeta: driveMeta,
      gstCfg: gstCfg,
      designCfg: designCfg,
      catalog: catalog,
      parties: parties,
      deletedTombstones: deletedTombstones,
      quoteMeta: quoteMeta,
      docMode: docMode,
      customQr: isSafeImageDataUrl(rawQr) ? rawQr : '',
      signature: isSafeImageDataUrl(rawSig) ? rawSig : '',
      termsNote: localStorage.getItem(KEYS.TERMS_NOTE) || '',
      qrLockDefault: localStorage.getItem(KEYS.QR_LOCK_PREF) === '1',
      pendingSync: localStorage.getItem(KEYS.PENDING_SYNC) === '1',
      corruptedKeys: corruptedKeys,
      activeSavedKey: '',
      items: [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }],
      gstBillMeta: {
        buyerGstin: '', buyerState: '', buyerPan: '', vehicleNo: '',
        transporter: '', brokerName: '', ewayBillNo: '',
        copyLabel: gstCfg.copyLabel || 'Original For Recipient',
        taxMode: gstCfg.taxMode || 'cgst_sgst',
        gstRate: gstCfg.gstRate || '18'
      }
    },
    $: $, esc: esc, round2: round2, money: money, today: today, amountWords: amountWords,
    parseMemoDate: parseMemoDate, extractMonthKey: extractMonthKey,
    isValidGstin: isValidGstin, extractPanFromGstin: extractPanFromGstin, extractStateFromGstin: extractStateFromGstin,
    isSafeImageDataUrl: isSafeImageDataUrl, sanitizeCsvCell: sanitizeCsvCell, getDocType: getDocType,
    safeSetItem: safeSetItem, safeRemoveItem: safeRemoveItem,
    showToast: showToast, openGenericModal: openGenericModal, closeModal: closeModal,
    generateQrDataUrl: generateQrDataUrl, compressImageDataUrl: compressImageDataUrl,
    saveProfile: function () {
      this.state.profile.updatedAt = new Date().toISOString();
      var ok1 = safeSetItem(KEYS.PROFILE, JSON.stringify(this.state.profile));
      var ok2 = safeSetItem(KEYS.DRIVE_META, JSON.stringify(this.state.driveMeta));
      return ok1 && ok2;
    },
    saveMemos: function () {
      var ok1 = safeSetItem(KEYS.ARCHIVE, JSON.stringify(this.state.memos));
      var ok2 = safeSetItem(KEYS.DELETED, JSON.stringify(this.state.deletedTombstones));
      var ok3 = safeSetItem(KEYS.PENDING_SYNC, this.state.pendingSync ? '1' : '0');
      return ok1 && ok2 && ok3;
    },
    saveGstCfg: function () {
      var ok1 = safeSetItem(KEYS.GST_CFG, JSON.stringify(this.state.gstCfg));
      var ok2 = safeSetItem(KEYS.DOC_MODE, this.state.docMode);
      var ok3 = safeSetItem(KEYS.QUOTE_META, JSON.stringify(this.state.quoteMeta));
      return ok1 && ok2 && ok3;
    },
    saveDesign: function () {
      return safeSetItem(KEYS.DESIGN, JSON.stringify(this.state.designCfg));
    },
    saveCatalog: function () {
      return safeSetItem(KEYS.CATALOG, JSON.stringify(this.state.catalog));
    },
    saveParties: function () {
      return safeSetItem(KEYS.PARTIES, JSON.stringify(this.state.parties));
    }
  };
})();
