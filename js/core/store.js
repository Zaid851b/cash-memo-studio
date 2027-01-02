/* ==========================================================================
   CASH MEMO STUDIO v36.0 — MULTI-FIRM CORE STORE, ISOLATION & MIGRATION
   Strict firm_id-based storage isolation • Safe v35.5 migration • Firm CRUD
   ========================================================================== */
(function () {
  'use strict';

  var KEYS = {
    // Legacy v35.5 single-firm keys (preserved for safe migration & backward compatibility)
    ARCHIVE: 'cashMemoStudio_Archive_v3',
    PROFILE: 'cashMemoStudio_BusinessProfile_v3',
    DRIVE_META: 'cashMemoStudio_DriveMeta_v3',
    DRIVE_TOKEN: 'cashMemoStudio_DriveTokenCache_v1',
    DELETED: 'cashMemoStudio_DeletedMemos_v3',
    PENDING_SYNC: 'cashMemoStudio_PendingSync_v3',
    SIG: 'cashMemoStudio_Signature_v3',
    QR: 'cashMemoStudio_CustomQr_v3',
    LOGO: 'cashMemoStudio_BusinessLogo_v1',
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
    QR_LOCK_PREF: 'cashMemoStudio_QrLockPref_v1',
    // Multi-Firm v36.0 Registry & Global License Keys
    FIRMS_REGISTRY: 'cashMemoStudio_FirmsRegistry_v1',
    MIGRATED_FLAG: 'cashMemoStudio_MultiFirmMigrated_v1',
    GLOBAL_LICENSE: 'cashMemoStudio_GlobalLicense_v1'
  };

  var FIRM_MODULES = [
    'memos', 'deletedTombstones', 'catalogTombstones', 'partyTombstones', 'pendingSync', 'profile', 'driveMeta',
    'driveToken', 'gstCfg', 'designCfg', 'modeDesigns', 'catalog', 'parties', 'quoteMeta',
    'docMode', 'logo', 'signature', 'customQr', 'modeBranding', 'theme',
    'termsNote', 'qrLockDefault', 'partyPricing',
    'bearing_items_v1', 'suppliers_v1', 'purchases_v1', 'expenses_v1',
    'stock_history_v1', 'applied_tx_ids_v1', 'sale_allocations_v1',
    'acct_journal_v1', 'sales_returns_v1', 'payment_receipts_v1'
  ];

  function sanitizePlainMap(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    Object.keys(obj).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = sanitizeDeep(obj[k]);
    });
    return out;
  }

  function sanitizeDeep(val) {
    if (Array.isArray(val)) return val.map(sanitizeDeep);
    if (val && typeof val === 'object') {
      var out = {};
      Object.keys(val).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        out[k] = sanitizeDeep(val[k]);
      });
      return out;
    }
    return val;
  }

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

  function getIndianFy(dateObj, format) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var yr = d.getFullYear();
    var m = d.getMonth(); // 0 = Jan, 3 = April
    var fyStart = m >= 3 ? yr : (yr - 1);
    var fyEnd = fyStart + 1;
    if (format === 'fy_short') return String(fyStart).slice(-2) + '-' + String(fyEnd).slice(-2);
    if (format === 'fy_long') return fyStart + '-' + String(fyEnd).slice(-2);
    if (format === 'cal_year') return String(yr);
    return '';
  }

  function defaultModeSeries(mode, fallbackPrefix) {
    var pref = fallbackPrefix || (mode === 'gst' ? 'GST' : (mode === 'quotation' ? 'QUO' : 'MEMO'));
    return {
      prefix: String(pref).trim().toUpperCase(),
      yearFormat: 'fy_short',
      separator: '/',
      nextNumber: 1,
      padLength: 3
    };
  }

  var DEFAULT_DOC_NUMBERING = {
    memoPrefix: 'MEMO',
    gstPrefix: 'GST',
    quotePrefix: 'QUO',
    startNo: 1,
    padLength: 3,
    modes: {
      cash_memo: defaultModeSeries('cash_memo', 'MEMO'),
      gst: defaultModeSeries('gst', 'GST'),
      quotation: defaultModeSeries('quotation', 'QUO')
    }
  };

  function normalizeDocNumbering(raw) {
    var r = (raw && typeof raw === 'object') ? raw : {};
    var memoP = String(r.memoPrefix || 'MEMO').trim().toUpperCase();
    var gstP = String(r.gstPrefix || 'GST').trim().toUpperCase();
    var quoP = String(r.quotePrefix || 'QUO').trim().toUpperCase();
    var baseStart = Math.max(1, parseInt(r.startNo, 10) || 1);
    var basePad = Math.max(1, Math.min(6, parseInt(r.padLength, 10) || 3));
    var rm = (r.modes && typeof r.modes === 'object') ? r.modes : {};

    function normMode(mode, defPref) {
      var src = (rm[mode] && typeof rm[mode] === 'object') ? rm[mode] : {};
      var yf = src.yearFormat;
      if (['fy_short', 'fy_long', 'cal_year', 'none'].indexOf(yf) === -1) {
        yf = 'fy_short';
      }
      var sep = src.separator != null ? String(src.separator) : '/';
      if (['-', '/', '_', ''].indexOf(sep) === -1) sep = '/';
      return {
        prefix: src.prefix != null ? String(src.prefix).trim().toUpperCase() : defPref,
        yearFormat: yf,
        separator: sep,
        nextNumber: Math.max(1, parseInt(src.nextNumber, 10) || baseStart),
        padLength: Math.max(1, Math.min(6, parseInt(src.padLength, 10) || basePad))
      };
    }

    var modes = {
      cash_memo: normMode('cash_memo', memoP),
      gst: normMode('gst', gstP),
      quotation: normMode('quotation', quoP)
    };
    return {
      memoPrefix: modes.cash_memo.prefix || 'MEMO',
      gstPrefix: modes.gst.prefix || 'GST',
      quotePrefix: modes.quotation.prefix || 'QUO',
      startNo: baseStart,
      padLength: basePad,
      modes: modes
    };
  }

  function defaultModeBranding(legacyLogo, legacyQr, legacySig, profile, gstCfg) {
    var lLogo = isSafeImageDataUrl(legacyLogo) ? legacyLogo : '';
    var lQr = isSafeImageDataUrl(legacyQr) ? legacyQr : '';
    var lSig = isSafeImageDataUrl(legacySig) ? legacySig : '';
    var pUpi = (profile && profile.upiId) ? String(profile.upiId).trim() : '';
    var gUpi = (gstCfg && gstCfg.gstUpiId) ? String(gstCfg.gstUpiId).trim() : '';
    return {
      cash_memo: { showLogo: true, logo: lLogo, showQr: true, customQr: lQr, upiId: pUpi, showSig: true, signature: lSig },
      gst:       { showLogo: true, logo: lLogo, showQr: true, customQr: '',  upiId: gUpi, showSig: true, signature: lSig },
      quotation: { showLogo: true, logo: lLogo, showQr: false, customQr: '', upiId: '',   showSig: true, signature: lSig }
    };
  }

  function normalizeModeBranding(raw, legacyLogo, legacyQr, legacySig, profile, gstCfg) {
    var def = defaultModeBranding(legacyLogo, legacyQr, legacySig, profile, gstCfg);
    if (!raw || typeof raw !== 'object') return def;
    var out = {};
    ['cash_memo', 'gst', 'quotation'].forEach(function (m) {
      var src = (raw[m] && typeof raw[m] === 'object') ? raw[m] : {};
      out[m] = {
        showLogo: typeof src.showLogo === 'boolean' ? src.showLogo : def[m].showLogo,
        logo: typeof src.logo === 'string' ? (isSafeImageDataUrl(src.logo) ? src.logo : '') : def[m].logo,
        showQr: typeof src.showQr === 'boolean' ? src.showQr : def[m].showQr,
        customQr: typeof src.customQr === 'string' ? (isSafeImageDataUrl(src.customQr) ? src.customQr : '') : def[m].customQr,
        upiId: typeof src.upiId === 'string' ? src.upiId.trim() : def[m].upiId,
        showSig: typeof src.showSig === 'boolean' ? src.showSig : def[m].showSig,
        signature: typeof src.signature === 'string' ? (isSafeImageDataUrl(src.signature) ? src.signature : '') : def[m].signature
      };
    });
    return out;
  }

  var DEFAULT_PROFILE = {
    setupDone: false,
    shopName: 'YOUR SHOP NAME',
    shopSub: 'CITY - PINCODE • MOBILE',
    phone: '',
    email: '',
    address: '',
    docTitle: 'CASH MEMO',
    upiId: '',
    accountName: '',
    itemPrefix: '',
    signSub: '',
    footerText: 'Thank you for your business!',
    docNumbering: Object.assign({}, DEFAULT_DOC_NUMBERING),
    freeUsageCount: 0,
    freeUsageKeys: [],
    playEntitlement: null,
    trialStartedAt: '',
    maxSeenClockMs: 0,
    buyerDeviceId: '',
    licenseActivated: false,
    activatedCode: '',
    licenseType: '',
    licenseStatus: '',
    licenseVerifiedAt: '',
    licenseId: '',
    licenseCodeMasked: '',
    entitlementProof: '',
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
    tableHeaderTextColor: '#ffffff',
    bodyTextColor: '#0f172a',
    autoContrast: true,
    topRibbonStyle: 'diagonal',
    headerStyle: 'ribbon',
    tableStyle: 'zebra',
    totalStyle: 'navy',
    cornerStyle: 'soft',
    headerAlign: 'center',
    fontFamily: 'modern',
    fontScale: '1',
    shopNameSize: '30',
    shopLetterSpacing: '0',
    bodySizePreset: 'normal',
    boldAmounts: false,
    rowDensity: 'normal',
    borderStyle: 'subtle',
    paperBg: 'white',
    pageFrame: 'clean',
    pagePadding: 'normal',
    headerSize: 'normal',
    headerDivider: 'default',
    badgeStyle: 'default',
    tableHeaderCase: 'upper',
    sigLineStyle: 'solid',
    headerCaps: true,
    minTableRows: '12',
    logoPos: 'center',
    logoSize: '52',
    qrSize: '80',
    sigSize: '60',
    sigOffsetY: '0',
    footerGap: '20',
    gstTitleText: 'Tax Invoice',
    footerTextOverride: '',
    termsNoteOverride: '',
    signatoryLabelOverride: '',
    itemColLabel: '',
    billNoLabel: '',
    watermarkText: '',
    watermarkOpacity: '0.045',
    showHsnSummary: true,
    showBankDetails: true,
    showTerms: true,
    showDeclaration: true,
    showUnitCol: true,
    showHsnCol: true,
    showItemBrandTag: true,
    showQr: true,
    showSig: true,
    showSub: true,
    showStamp: true,
    showWords: true,
    showSnoCol: true,
    showClientContact: true,
    showFooterLine: true
  };

  function normalizeDocMode(mode) {
    return (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
  }

  function normalizeModeDesigns(raw, legacyDesignCfg) {
    var hasLegacyMinRows = Boolean(legacyDesignCfg && typeof legacyDesignCfg === 'object' && !Array.isArray(legacyDesignCfg) && legacyDesignCfg.minTableRows != null && legacyDesignCfg.minTableRows !== '');
    var base = Object.assign({}, DEFAULT_DESIGN, (legacyDesignCfg && typeof legacyDesignCfg === 'object' && !Array.isArray(legacyDesignCfg)) ? sanitizePlainMap(legacyDesignCfg) : {});
    var src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var out = {};
    ['cash_memo', 'gst', 'quotation'].forEach(function (m) {
      var mSrc = (src[m] && typeof src[m] === 'object' && !Array.isArray(src[m])) ? sanitizePlainMap(src[m]) : null;
      out[m] = mSrc ? Object.assign({}, DEFAULT_DESIGN, base, mSrc) : Object.assign({}, base);
      var hasModeMinRows = Boolean(mSrc && mSrc.minTableRows != null && mSrc.minTableRows !== '');
      if (m === 'cash_memo' && !hasModeMinRows && !hasLegacyMinRows) {
        out[m].minTableRows = '15';
      }
    });
    return out;
  }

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
        if (typeof document !== 'undefined' && document.getElementById('toastHost')) showToast(msg, 'error');
      }
      return false;
    }
  }

  function safeRemoveItem(key) {
    try { localStorage.removeItem(key); return true; } catch (e) { return false; }
  }

  function $(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }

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
    if (/^GST[-_/]/i.test(no)) return 'gst';
    if (/^QUO[-_/]/i.test(no)) return 'quotation';
    return 'cash_memo';
  }

  function showToast(msg, type) {
    var host = $('toastHost');
    if (!host) return;
    var el = document.createElement('div');
    var isErr = type === 'error';
    el.className = 'toast ' + (isErr ? 'toast-error' : 'toast-success');
    var icon = document.createElement('span');
    icon.className = 'cms-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = isErr
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
      : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    var txt = document.createElement('span');
    txt.textContent = msg;
    el.appendChild(icon);
    el.appendChild(txt);
    host.appendChild(el);
    try {
      if (!isErr && navigator && typeof navigator.vibrate === 'function') navigator.vibrate(10);
    } catch (e) {}
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 250);
    }, isErr ? 3800 : 2600);
  }

  function showUndoToast(msg, onUndo) {
    var host = $('toastHost');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast toast-success';
    var txt = document.createElement('span');
    txt.textContent = msg;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-primary';
    btn.style.cssText = 'padding:3px 10px;font-size:12px;margin-left:4px';
    btn.textContent = 'Undo';
    var done = false;
    btn.addEventListener('click', function () {
      if (done) return;
      done = true;
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 180);
      if (typeof onUndo === 'function') onUndo();
    });
    el.appendChild(txt);
    el.appendChild(btn);
    host.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      if (done) return;
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 250);
    }, 4200);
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

  var qrDataUrlCache = Object.create(null);
  var qrDataUrlCacheKeys = [];

  function generateQrDataUrl(text) {
    if (!text) return '';
    if (qrDataUrlCache[text]) return qrDataUrlCache[text];
    if (typeof window.qrcode !== 'function') return '';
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
      var url = cvs.toDataURL('image/png');
      if (url) {
        if (qrDataUrlCacheKeys.length >= 32) {
          var oldest = qrDataUrlCacheKeys.shift();
          delete qrDataUrlCache[oldest];
        }
        qrDataUrlCache[text] = url;
        qrDataUrlCacheKeys.push(text);
      }
      return url;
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

  /* ==========================================================================
     MULTI-FIRM STORAGE ISOLATION ENGINE (firm_id namespaced data access layer)
     ========================================================================== */
  var LOCAL_VAULT_ID = 'vault:local';
  var ACTIVE_VAULT_KEY = 'cms_active_vault_id_v1';
  var VAULT_REGISTRY_PREFIX = 'cms_vault_registry_v1::';
  var VAULT_ARCHIVE_KEY = 'cms_local_vault_archive_v1';

  function normalizeVaultEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function getVaultIdForEmail(email) {
    var em = normalizeVaultEmail(email);
    return em ? ('vault:drive:' + em) : LOCAL_VAULT_ID;
  }

  function vaultStorageSlug(vaultId) {
    return String(vaultId || LOCAL_VAULT_ID).replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  function registryKeyForVault(vaultId) {
    var v = String(vaultId || LOCAL_VAULT_ID);
    return (v === LOCAL_VAULT_ID) ? KEYS.FIRMS_REGISTRY : (VAULT_REGISTRY_PREFIX + v);
  }

  var currentVaultId = (function () {
    try {
      var saved = localStorage.getItem(ACTIVE_VAULT_KEY);
      if (saved && (saved === LOCAL_VAULT_ID || saved.indexOf('vault:drive:') === 0)) {
        return String(saved);
      }
    } catch (e) {}
    return LOCAL_VAULT_ID;
  })();

  function setCurrentVaultId(vaultId) {
    var v = (vaultId && (vaultId === LOCAL_VAULT_ID || vaultId.indexOf('vault:drive:') === 0))
      ? String(vaultId)
      : LOCAL_VAULT_ID;
    currentVaultId = v;
    safeSetItem(ACTIVE_VAULT_KEY, v);
    return v;
  }

  function firmKey(firmId, mod, vaultIdOverride) {
    var v = vaultIdOverride || currentVaultId || LOCAL_VAULT_ID;
    var fid = String(firmId || 'firm_default_01');
    if (v === LOCAL_VAULT_ID) {
      return 'cms_firm_' + fid + '__' + mod;
    }
    return 'cms_v_' + vaultStorageSlug(v) + '__firm_' + fid + '__' + mod;
  }

  function generateFirmId(name) {
    var slug = String(name || 'firm').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14) || 'firm';
    var rand = Math.random().toString(36).slice(2, 7);
    return 'firm_' + slug + '_' + Date.now().toString(36).slice(-4) + rand;
  }

  var CANONICAL_SHEET_NAME = 'Cash_Memo_Studio_Database';
  var EXTRA_CLONE_MODS = [
    'bearing_items_v1', 'suppliers_v1', 'purchases_v1', 'expenses_v1',
    'stock_history_v1', 'applied_tx_ids_v1', 'sale_allocations_v1',
    'acct_journal_v1', 'sales_returns_v1', 'payment_receipts_v1'
  ];

  function makeSafeSheetName(name, firmId, isLegacyDefault) {
    if (isLegacyDefault !== false || !firmId || firmId === 'firm_default_01') {
      return CANONICAL_SHEET_NAME;
    }
    var slug = String(name || 'Firm').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'Firm';
    var suffix = String(firmId).slice(-6);
    return 'Cash_Memo_Studio_Firm_' + slug + '_' + suffix;
  }

  function readExtraFirmModules(firmId, vaultIdOverride) {
    var out = {};
    EXTRA_CLONE_MODS.forEach(function (mod) {
      var raw = null;
      try { raw = localStorage.getItem(firmKey(firmId, mod, vaultIdOverride)); } catch (e) {}
      if (raw !== null) out[mod] = raw;
    });
    return out;
  }

  function writeExtraFirmModules(firmId, extraMods, vaultIdOverride) {
    if (!extraMods || typeof extraMods !== 'object') return true;
    var ok = true;
    EXTRA_CLONE_MODS.forEach(function (mod) {
      if (Object.prototype.hasOwnProperty.call(extraMods, mod) && extraMods[mod] !== null && extraMods[mod] !== undefined) {
        ok = safeSetItem(firmKey(firmId, mod, vaultIdOverride), String(extraMods[mod])) && ok;
      }
    });
    return ok;
  }

  function loadGlobalLicense(fallbackProfile) {
    var saved = safeJsonParse(localStorage.getItem(KEYS.GLOBAL_LICENSE), null, KEYS.GLOBAL_LICENSE);
    if (saved && typeof saved === 'object') return saved;
    var fp = fallbackProfile || {};
    var lic = {
      freeUsageCount: Math.max(0, Number(fp.freeUsageCount || 0) || 0),
      freeUsageKeys: Array.isArray(fp.freeUsageKeys) ? fp.freeUsageKeys.slice(0, 200) : [],
      playEntitlement: fp.playEntitlement && typeof fp.playEntitlement === 'object' ? Object.assign({}, fp.playEntitlement) : null,
      playRevokedAt: fp.playRevokedAt || '',
      maxSeenClockMs: Number(fp.maxSeenClockMs || 0),
      buyerDeviceId: fp.buyerDeviceId || '',
      licenseActivated: Boolean(fp.licenseActivated),
      activatedCode: fp.activatedCode || '',
      licenseType: fp.licenseType || '',
      licenseStatus: fp.licenseStatus || '',
      licenseVerifiedAt: fp.licenseVerifiedAt || '',
      licenseId: fp.licenseId || '',
      licenseCodeMasked: fp.licenseCodeMasked || '',
      entitlementProof: fp.entitlementProof || ''
    };
    safeSetItem(KEYS.GLOBAL_LICENSE, JSON.stringify(lic));
    return lic;
  }

  function saveGlobalLicenseFromProfile(prof) {
    if (!prof) return;
    var prev = safeJsonParse(localStorage.getItem(KEYS.GLOBAL_LICENSE), {}, KEYS.GLOBAL_LICENSE) || {};
    var mergedKeys = [];
    var seen = {};
    (Array.isArray(prev.freeUsageKeys) ? prev.freeUsageKeys : []).concat(Array.isArray(prof.freeUsageKeys) ? prof.freeUsageKeys : []).forEach(function (k) {
      var s = String(k || '').trim();
      if (s && !seen[s]) { seen[s] = true; mergedKeys.push(s); }
    });
    var sanitizedPlay = (prof.playEntitlement && typeof prof.playEntitlement === 'object' && (prof.playEntitlement.planType !== 'lifetime' || prof.playEntitlement.productId === 'cms_pro_lifetime_v2'))
      ? Object.assign({}, prof.playEntitlement)
      : null;
    var lic = {
      freeUsageCount: Math.max(0, Number(prev.freeUsageCount || 0) || 0, Number(prof.freeUsageCount || 0) || 0, mergedKeys.length),
      freeUsageKeys: mergedKeys.slice(-200),
      playEntitlement: sanitizedPlay,
      playRevokedAt: (Date.parse(prof.playRevokedAt || '') || 0) >= (Date.parse(prev.playRevokedAt || '') || 0) ? (prof.playRevokedAt || prev.playRevokedAt || '') : (prev.playRevokedAt || ''),
      maxSeenClockMs: Math.max(Number(prev.maxSeenClockMs || 0), Number(prof.maxSeenClockMs || 0)),
      buyerDeviceId: prof.buyerDeviceId || '',
      licenseActivated: false,
      activatedCode: '',
      licenseType: '',
      licenseStatus: '',
      licenseVerifiedAt: '',
      licenseId: '',
      licenseCodeMasked: '',
      entitlementProof: ''
    };
    safeSetItem(KEYS.GLOBAL_LICENSE, JSON.stringify(lic));
  }

  function applyGlobalLicenseToProfile(prof) {
    var lic = loadGlobalLicense(prof);
    // Lifetime and CMSL grandfathered licenses are retired; strip any cached CMSL/lifetime fields
    prof.licenseActivated = false;
    prof.activatedCode = '';
    prof.licenseType = '';
    prof.licenseStatus = '';
    prof.licenseVerifiedAt = '';
    prof.licenseId = '';
    prof.licenseCodeMasked = '';
    prof.entitlementProof = '';
    if (lic.buyerDeviceId && /^CMS-[A-Z0-9]{6}$/.test(lic.buyerDeviceId)) prof.buyerDeviceId = lic.buyerDeviceId;
    var mergedKeys = [];
    var seen = {};
    (Array.isArray(lic.freeUsageKeys) ? lic.freeUsageKeys : []).concat(Array.isArray(prof.freeUsageKeys) ? prof.freeUsageKeys : []).forEach(function (k) {
      var s = String(k || '').trim();
      if (s && !seen[s]) { seen[s] = true; mergedKeys.push(s); }
    });
    prof.freeUsageKeys = mergedKeys.slice(-200);
    prof.freeUsageCount = Math.max(0, Number(prof.freeUsageCount || 0) || 0, Number(lic.freeUsageCount || 0) || 0, prof.freeUsageKeys.length);
    var localRevokedTs = Date.parse(prof.playRevokedAt || '') || 0;
    var globalRevokedTs = Date.parse(lic.playRevokedAt || '') || 0;
    if (globalRevokedTs > localRevokedTs) prof.playRevokedAt = lic.playRevokedAt;
    var effectiveRevokedTs = Math.max(localRevokedTs, globalRevokedTs);
    if (lic.playEntitlement && typeof lic.playEntitlement === 'object') {
      var lpTs = Date.parse((prof.playEntitlement && prof.playEntitlement.lastVerifiedAt) || '') || 0;
      var gpTs = Date.parse(lic.playEntitlement.lastVerifiedAt || '') || 0;
      if (!prof.playEntitlement || gpTs >= lpTs) prof.playEntitlement = Object.assign({}, lic.playEntitlement);
    }
    if (prof.playEntitlement && ((effectiveRevokedTs >= (Date.parse(prof.playEntitlement.lastVerifiedAt || '') || 0)) || (prof.playEntitlement.planType === 'lifetime' && prof.playEntitlement.productId !== 'cms_pro_lifetime_v2'))) {
      prof.playEntitlement = null;
    }
    prof.maxSeenClockMs = Math.max(Number(prof.maxSeenClockMs || 0), Number(lic.maxSeenClockMs || 0));
    return prof;
  }

  function writeFirmBundle(firmId, bundle, vaultIdOverride) {
    var ok = true;
    ok = safeSetItem(firmKey(firmId, 'memos', vaultIdOverride), JSON.stringify(bundle.memos || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'deletedTombstones', vaultIdOverride), JSON.stringify(bundle.deletedTombstones || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'catalogTombstones', vaultIdOverride), JSON.stringify(bundle.catalogTombstones || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'partyTombstones', vaultIdOverride), JSON.stringify(bundle.partyTombstones || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'pendingSync', vaultIdOverride), bundle.pendingSync ? '1' : '0') && ok;
    ok = safeSetItem(firmKey(firmId, 'profile', vaultIdOverride), JSON.stringify(bundle.profile || Object.assign({}, DEFAULT_PROFILE))) && ok;
    ok = safeSetItem(firmKey(firmId, 'driveMeta', vaultIdOverride), JSON.stringify(bundle.driveMeta || { spreadsheetId: '', spreadsheetName: makeSafeSheetName((bundle.profile && bundle.profile.shopName) || 'Firm', firmId, false), connectedEmail: '', permanentlyBound: false })) && ok;
    ok = safeSetItem(firmKey(firmId, 'gstCfg', vaultIdOverride), JSON.stringify(bundle.gstCfg || Object.assign({}, DEFAULT_GST))) && ok;
    var docModeForDesign = normalizeDocMode(bundle.docMode);
    var normalizedModeDesigns = normalizeModeDesigns(bundle.modeDesigns, bundle.designCfg);
    var activeDesignCfg = normalizedModeDesigns[docModeForDesign] || normalizedModeDesigns.cash_memo;
    ok = safeSetItem(firmKey(firmId, 'modeDesigns', vaultIdOverride), JSON.stringify(normalizedModeDesigns)) && ok;
    ok = safeSetItem(firmKey(firmId, 'designCfg', vaultIdOverride), JSON.stringify(activeDesignCfg)) && ok;
    ok = safeSetItem(firmKey(firmId, 'catalog', vaultIdOverride), JSON.stringify(bundle.catalog || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'parties', vaultIdOverride), JSON.stringify(bundle.parties || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'partyPricing', vaultIdOverride), JSON.stringify(bundle.partyPricing || {})) && ok;
    ok = safeSetItem(firmKey(firmId, 'quoteMeta', vaultIdOverride), JSON.stringify(bundle.quoteMeta || { validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' })) && ok;
    ok = safeSetItem(firmKey(firmId, 'docMode', vaultIdOverride), bundle.docMode || 'cash_memo') && ok;
    if (bundle.logo && isSafeImageDataUrl(bundle.logo)) ok = safeSetItem(firmKey(firmId, 'logo', vaultIdOverride), bundle.logo) && ok;
    else safeRemoveItem(firmKey(firmId, 'logo', vaultIdOverride));
    if (bundle.signature && isSafeImageDataUrl(bundle.signature)) ok = safeSetItem(firmKey(firmId, 'signature', vaultIdOverride), bundle.signature) && ok;
    else safeRemoveItem(firmKey(firmId, 'signature', vaultIdOverride));
    if (bundle.customQr && isSafeImageDataUrl(bundle.customQr)) ok = safeSetItem(firmKey(firmId, 'customQr', vaultIdOverride), bundle.customQr) && ok;
    else safeRemoveItem(firmKey(firmId, 'customQr', vaultIdOverride));
    if (bundle.modeBranding && typeof bundle.modeBranding === 'object') {
      ok = safeSetItem(firmKey(firmId, 'modeBranding', vaultIdOverride), JSON.stringify(bundle.modeBranding)) && ok;
    }
    if (bundle.theme === 'dark' || bundle.theme === 'light') {
      ok = safeSetItem(firmKey(firmId, 'theme', vaultIdOverride), bundle.theme) && ok;
    }
    ok = safeSetItem(firmKey(firmId, 'termsNote', vaultIdOverride), bundle.termsNote || '') && ok;
    ok = safeSetItem(firmKey(firmId, 'qrLockDefault', vaultIdOverride), bundle.qrLockDefault ? '1' : '0') && ok;
    return ok;
  }

  function readFirmBundle(firmId, vaultIdOverride) {
    var memos = safeJsonParse(localStorage.getItem(firmKey(firmId, 'memos', vaultIdOverride)), {}, firmKey(firmId, 'memos', vaultIdOverride));
    if (!memos || typeof memos !== 'object' || Array.isArray(memos)) memos = {};
    // Enforce strict firm_id stamp on every loaded memo
    Object.keys(memos).forEach(function (k) {
      if (memos[k] && typeof memos[k] === 'object') {
        if (!memos[k].firmId) memos[k].firmId = firmId;
      }
    });
    var rawProfile = safeJsonParse(localStorage.getItem(firmKey(firmId, 'profile', vaultIdOverride)), {}, firmKey(firmId, 'profile', vaultIdOverride));
    var profile = Object.assign({}, DEFAULT_PROFILE, rawProfile);
    profile.docNumbering = normalizeDocNumbering(rawProfile && rawProfile.docNumbering);
    applyGlobalLicenseToProfile(profile);

    var driveMeta = Object.assign(
      { spreadsheetId: '', spreadsheetName: makeSafeSheetName(profile.shopName, firmId, firmId === 'firm_default_01'), connectedEmail: '', permanentlyBound: false },
      safeJsonParse(localStorage.getItem(firmKey(firmId, 'driveMeta', vaultIdOverride)), {}, firmKey(firmId, 'driveMeta', vaultIdOverride))
    );
    var gstCfg = Object.assign({}, DEFAULT_GST, safeJsonParse(localStorage.getItem(firmKey(firmId, 'gstCfg', vaultIdOverride)), {}, firmKey(firmId, 'gstCfg', vaultIdOverride)));
    var rawDesignCfg = safeJsonParse(localStorage.getItem(firmKey(firmId, 'designCfg', vaultIdOverride)), null, firmKey(firmId, 'designCfg', vaultIdOverride));
    var rawModeDesigns = safeJsonParse(localStorage.getItem(firmKey(firmId, 'modeDesigns', vaultIdOverride)), null, firmKey(firmId, 'modeDesigns', vaultIdOverride));
    var modeDesigns = normalizeModeDesigns(rawModeDesigns, rawDesignCfg);
    var catalog = safeJsonParse(localStorage.getItem(firmKey(firmId, 'catalog', vaultIdOverride)), {}, firmKey(firmId, 'catalog', vaultIdOverride));
    if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) catalog = {};
    var parties = safeJsonParse(localStorage.getItem(firmKey(firmId, 'parties', vaultIdOverride)), {}, firmKey(firmId, 'parties', vaultIdOverride));
    var partyPricing = safeJsonParse(localStorage.getItem(firmKey(firmId, 'partyPricing', vaultIdOverride)), {}, firmKey(firmId, 'partyPricing', vaultIdOverride));
    if (!partyPricing || typeof partyPricing !== 'object' || Array.isArray(partyPricing)) partyPricing = {};
    if (!parties || typeof parties !== 'object' || Array.isArray(parties)) parties = {};
    var deletedTombstones = safeJsonParse(localStorage.getItem(firmKey(firmId, 'deletedTombstones', vaultIdOverride)), {}, firmKey(firmId, 'deletedTombstones', vaultIdOverride));
    if (!deletedTombstones || typeof deletedTombstones !== 'object' || Array.isArray(deletedTombstones)) deletedTombstones = {};
    var catalogTombstones = safeJsonParse(localStorage.getItem(firmKey(firmId, 'catalogTombstones', vaultIdOverride)), {}, firmKey(firmId, 'catalogTombstones', vaultIdOverride));
    if (!catalogTombstones || typeof catalogTombstones !== 'object' || Array.isArray(catalogTombstones)) catalogTombstones = {};
    var partyTombstones = safeJsonParse(localStorage.getItem(firmKey(firmId, 'partyTombstones', vaultIdOverride)), {}, firmKey(firmId, 'partyTombstones', vaultIdOverride));
    if (!partyTombstones || typeof partyTombstones !== 'object' || Array.isArray(partyTombstones)) partyTombstones = {};
    var quoteMeta = Object.assign({ validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' }, safeJsonParse(localStorage.getItem(firmKey(firmId, 'quoteMeta', vaultIdOverride)), {}, firmKey(firmId, 'quoteMeta', vaultIdOverride)));
    var docMode = localStorage.getItem(firmKey(firmId, 'docMode', vaultIdOverride)) || 'cash_memo';
    if (['cash_memo', 'gst', 'quotation'].indexOf(docMode) === -1) docMode = 'cash_memo';
    var designCfg = modeDesigns[docMode] || modeDesigns.cash_memo;
    var rawLogo = localStorage.getItem(firmKey(firmId, 'logo', vaultIdOverride)) || '';
    var rawQr = localStorage.getItem(firmKey(firmId, 'customQr', vaultIdOverride)) || '';
    var rawSig = localStorage.getItem(firmKey(firmId, 'signature', vaultIdOverride)) || '';

    var rawModeBranding = safeJsonParse(localStorage.getItem(firmKey(firmId, 'modeBranding', vaultIdOverride)), null, firmKey(firmId, 'modeBranding', vaultIdOverride));
    var modeBranding = normalizeModeBranding(rawModeBranding, rawLogo, rawQr, rawSig, profile, gstCfg);
    var firmTheme = localStorage.getItem(firmKey(firmId, 'theme', vaultIdOverride)) || localStorage.getItem(KEYS.THEME) || 'light';
    if (firmTheme !== 'dark' && firmTheme !== 'light') firmTheme = 'light';

    return {
      firmId: firmId,
      memos: memos,
      profile: profile,
      driveMeta: driveMeta,
      gstCfg: gstCfg,
      designCfg: designCfg,
      modeDesigns: modeDesigns,
      catalog: catalog,
      parties: parties,
      partyPricing: partyPricing,
      deletedTombstones: deletedTombstones,
      catalogTombstones: catalogTombstones,
      partyTombstones: partyTombstones,
      quoteMeta: quoteMeta,
      docMode: docMode,
      logo: isSafeImageDataUrl(rawLogo) ? rawLogo : '',
      customQr: isSafeImageDataUrl(rawQr) ? rawQr : '',
      signature: isSafeImageDataUrl(rawSig) ? rawSig : '',
      modeBranding: modeBranding,
      theme: firmTheme,
      themeUpdatedAt: localStorage.getItem(firmKey(firmId, 'themeUpdatedAt', vaultIdOverride)) || '',
      termsNote: localStorage.getItem(firmKey(firmId, 'termsNote', vaultIdOverride)) || '',
      termsNoteUpdatedAt: localStorage.getItem(firmKey(firmId, 'termsNoteUpdatedAt', vaultIdOverride)) || '',
      qrLockDefault: localStorage.getItem(firmKey(firmId, 'qrLockDefault', vaultIdOverride)) === '1',
      qrLockDefaultUpdatedAt: localStorage.getItem(firmKey(firmId, 'qrLockDefaultUpdatedAt', vaultIdOverride)) || '',
      pendingSync: localStorage.getItem(firmKey(firmId, 'pendingSync', vaultIdOverride)) === '1'
    };
  }

  /* ==========================================================================
     SAFE, REPEATABLE v35.5 -> v36.0 SINGLE-FIRM TO MULTI-FIRM MIGRATION
     Never deletes original legacy keys; verifies counts before committing.
     ========================================================================== */
  function initOrMigrateRegistry() {
    var reg = safeJsonParse(localStorage.getItem(KEYS.FIRMS_REGISTRY), null, KEYS.FIRMS_REGISTRY);
    if (reg && Array.isArray(reg.firms) && reg.firms.length > 0) {
      // Ensure activeFirmId and defaultFirmId point to valid firms
      var ids = reg.firms.map(function (f) { return f.firmId; });
      if (ids.indexOf(reg.defaultFirmId) === -1) reg.defaultFirmId = reg.firms[0].firmId;
      if (ids.indexOf(reg.activeFirmId) === -1) reg.activeFirmId = reg.defaultFirmId;
      return reg;
    }

    // Detect legacy v35.5 single-firm data
    var rawArchive = safeJsonParse(localStorage.getItem(KEYS.ARCHIVE), {}, KEYS.ARCHIVE);
    var legacyMemos = (rawArchive && rawArchive.memos && typeof rawArchive.memos === 'object' && !Array.isArray(rawArchive.memos))
      ? rawArchive.memos
      : (rawArchive && typeof rawArchive === 'object' && !Array.isArray(rawArchive) ? rawArchive : {});
    var legacyProfile = Object.assign({}, DEFAULT_PROFILE, safeJsonParse(localStorage.getItem(KEYS.PROFILE), {}, KEYS.PROFILE));
    legacyProfile.docNumbering = Object.assign({}, DEFAULT_DOC_NUMBERING, legacyProfile.docNumbering || {});
    var legacyDrive = Object.assign({ spreadsheetId: '', spreadsheetName: 'Cash_Memo_Studio_Database', connectedEmail: '', permanentlyBound: false }, safeJsonParse(localStorage.getItem(KEYS.DRIVE_META), {}, KEYS.DRIVE_META));
    var legacyGst = Object.assign({}, DEFAULT_GST, safeJsonParse(localStorage.getItem(KEYS.GST_CFG), {}, KEYS.GST_CFG));
    var rawLegacyDesign = safeJsonParse(localStorage.getItem(KEYS.DESIGN), null, KEYS.DESIGN);
    var legacyDesign = Object.assign({}, DEFAULT_DESIGN, rawLegacyDesign || {});
    var legacyCatalog = safeJsonParse(localStorage.getItem(KEYS.CATALOG), {}, KEYS.CATALOG);
    if (!legacyCatalog || typeof legacyCatalog !== 'object' || Array.isArray(legacyCatalog)) legacyCatalog = {};
    var legacyParties = safeJsonParse(localStorage.getItem(KEYS.PARTIES), {}, KEYS.PARTIES);
    if (!legacyParties || typeof legacyParties !== 'object' || Array.isArray(legacyParties)) legacyParties = {};
    var legacyDeleted = safeJsonParse(localStorage.getItem(KEYS.DELETED), {}, KEYS.DELETED);
    if (!legacyDeleted || typeof legacyDeleted !== 'object' || Array.isArray(legacyDeleted)) legacyDeleted = {};
    var legacyQuote = Object.assign({ validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' }, safeJsonParse(localStorage.getItem(KEYS.QUOTE_META), {}, KEYS.QUOTE_META));
    var legacyDocMode = localStorage.getItem(KEYS.DOC_MODE) || 'cash_memo';
    if (['cash_memo', 'gst', 'quotation'].indexOf(legacyDocMode) === -1) legacyDocMode = 'cash_memo';

    if (!legacyProfile.setupDone && (Object.keys(legacyMemos).length > 0 || legacyDrive.spreadsheetId)) {
      legacyProfile.setupDone = true;
    }
    saveGlobalLicenseFromProfile(legacyProfile);

    var initialFirmId = 'firm_default_01';
    var stampedMemos = {};
    Object.keys(legacyMemos).forEach(function (k) {
      if (legacyMemos[k] && typeof legacyMemos[k] === 'object') {
        stampedMemos[k] = Object.assign({}, legacyMemos[k], { firmId: initialFirmId });
      }
    });

    var initialBundle = {
      memos: stampedMemos,
      deletedTombstones: legacyDeleted,
      pendingSync: localStorage.getItem(KEYS.PENDING_SYNC) === '1',
      profile: legacyProfile,
      driveMeta: legacyDrive,
      gstCfg: legacyGst,
      designCfg: normalizeModeDesigns(null, rawLegacyDesign)[legacyDocMode] || legacyDesign,
      modeDesigns: normalizeModeDesigns(null, rawLegacyDesign),
      catalog: legacyCatalog,
      parties: legacyParties,
      quoteMeta: legacyQuote,
      docMode: legacyDocMode,
      logo: isSafeImageDataUrl(localStorage.getItem(KEYS.LOGO) || '') ? localStorage.getItem(KEYS.LOGO) : '',
      signature: isSafeImageDataUrl(localStorage.getItem(KEYS.SIG) || '') ? localStorage.getItem(KEYS.SIG) : '',
      customQr: isSafeImageDataUrl(localStorage.getItem(KEYS.QR) || '') ? localStorage.getItem(KEYS.QR) : '',
      termsNote: localStorage.getItem(KEYS.TERMS_NOTE) || '',
      qrLockDefault: localStorage.getItem(KEYS.QR_LOCK_PREF) === '1'
    };

    writeFirmBundle(initialFirmId, initialBundle);

    // Verify migrated record counts before finalizing registry
    var verifyMemos = safeJsonParse(localStorage.getItem(firmKey(initialFirmId, 'memos')), {}, null);
    var migratedOk = Object.keys(verifyMemos).length === Object.keys(stampedMemos).length;

    var now = new Date().toISOString();
    var firmName = (legacyProfile.shopName && legacyProfile.shopName !== 'YOUR SHOP NAME')
      ? legacyProfile.shopName
      : (legacyGst.supplierName || 'Primary Business');

    var newReg = {
      version: 1,
      activeFirmId: initialFirmId,
      defaultFirmId: initialFirmId,
      migratedAt: now,
      migrationVerified: migratedOk,
      firms: [{
        firmId: initialFirmId,
        name: firmName,
        gstin: legacyGst.supplierGstin || '',
        state: legacyGst.supplierState || '24 - Gujarat',
        isLegacyDefault: true,
        createdAt: now,
        updatedAt: now
      }]
    };
    safeSetItem(KEYS.FIRMS_REGISTRY, JSON.stringify(newReg));
    if (migratedOk) safeSetItem(KEYS.MIGRATED_FLAG, '1');
    return newReg;
  }

  function loadOrInitVaultRegistry(vaultId) {
    var v = String(vaultId || LOCAL_VAULT_ID);
    if (v === LOCAL_VAULT_ID) {
      return initOrMigrateRegistry();
    }
    var regKey = registryKeyForVault(v);
    var reg = safeJsonParse(localStorage.getItem(regKey), null, regKey);
    if (reg && Array.isArray(reg.firms) && reg.firms.length > 0) {
      return reg;
    }
    var em = v.replace(/^vault:drive:/, '');
    var now = new Date().toISOString();
    // One-time seamless upgrade migration: if legacy local registry already has a firm bound to this email, clone it into this vault
    var legacyReg = safeJsonParse(localStorage.getItem(KEYS.FIRMS_REGISTRY), null, KEYS.FIRMS_REGISTRY);
    var legacyVault = loadFirmVault();
    var vaultPtr = legacyVault[em] || null;
    if (legacyReg && Array.isArray(legacyReg.firms)) {
      var boundFirms = legacyReg.firms.filter(function (f) {
        var fEm = normalizeVaultEmail(f.connectedEmail);
        if (!fEm) {
          try {
            var lb = readFirmBundle(f.firmId, LOCAL_VAULT_ID);
            fEm = normalizeVaultEmail(lb && lb.driveMeta && lb.driveMeta.connectedEmail);
          } catch (e) {}
        }
        return fEm === em || (vaultPtr && vaultPtr.firmId === f.firmId && vaultPtr.isConfigured);
      });
      if (boundFirms.length > 0) {
        var migratedFirms = [];
        boundFirms.forEach(function (bf) {
          var lb = readFirmBundle(bf.firmId, LOCAL_VAULT_ID);
          if (lb && lb.driveMeta) {
            lb.driveMeta.connectedEmail = em;
            lb.driveMeta.permanentlyBound = true;
            if (!lb.driveMeta.spreadsheetId && vaultPtr && vaultPtr.firmId === bf.firmId && vaultPtr.spreadsheetId) {
              lb.driveMeta.spreadsheetId = vaultPtr.spreadsheetId;
            }
            if (!lb.driveMeta.spreadsheetName && bf.isLegacyDefault) {
              lb.driveMeta.spreadsheetName = 'Cash_Memo_Studio_Database';
            }
          }
          writeFirmBundle(bf.firmId, lb, v);
          writeExtraFirmModules(bf.firmId, readExtraFirmModules(bf.firmId, LOCAL_VAULT_ID), v);
          migratedFirms.push(Object.assign({}, bf, { connectedEmail: em }));
        });
        migratedFirms.sort(function (a, b) {
          var aScore = (a.isLegacyDefault ? 10 : 0) + (!a.isAccountPlaceholder ? 5 : 0);
          var bScore = (b.isLegacyDefault ? 10 : 0) + (!b.isAccountPlaceholder ? 5 : 0);
          return bScore - aScore;
        });
        var migratedReg = {
          version: 1,
          vaultId: v,
          activeFirmId: migratedFirms[0].firmId,
          defaultFirmId: migratedFirms[0].firmId,
          firms: migratedFirms,
          migratedAt: now
        };
        safeSetItem(regKey, JSON.stringify(migratedReg));
        return migratedReg;
      }
    }
    var placeholderId = generateFirmId('Primary Business');
    var placeholderProfile = Object.assign({}, DEFAULT_PROFILE, { updatedAt: now });
    applyGlobalLicenseToProfile(placeholderProfile);
    var placeholderBundle = {
      memos: {},
      deletedTombstones: {},
      catalogTombstones: {},
      partyTombstones: {},
      pendingSync: false,
      profile: placeholderProfile,
      driveMeta: {
        spreadsheetId: '',
        spreadsheetName: makeSafeSheetName('Primary Business', placeholderId, false),
        connectedEmail: em,
        permanentlyBound: true
      },
      gstCfg: Object.assign({}, DEFAULT_GST),
      modeDesigns: normalizeModeDesigns(null, DEFAULT_DESIGN),
      designCfg: Object.assign({}, DEFAULT_DESIGN),
      catalog: {},
      parties: {},
      partyPricing: {},
      quoteMeta: { validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' },
      docMode: 'cash_memo',
      logo: '',
      signature: '',
      customQr: '',
      termsNote: '',
      qrLockDefault: false
    };
    writeFirmBundle(placeholderId, placeholderBundle, v);
    var newVaultReg = {
      version: 1,
      vaultId: v,
      activeFirmId: placeholderId,
      defaultFirmId: placeholderId,
      firms: [{
        firmId: placeholderId,
        name: 'Primary Business',
        gstin: '',
        state: '24 - Gujarat',
        connectedEmail: em,
        spreadsheetId: '',
        isLegacyDefault: false,
        isAccountPlaceholder: true,
        createdAt: now,
        updatedAt: now
      }]
    };
    safeSetItem(regKey, JSON.stringify(newVaultReg));
    return newVaultReg;
  }

  var registry = loadOrInitVaultRegistry(currentVaultId);
  // On reload / pull-to-refresh, honor the active vault's activeFirmId first (never revert zd -> zdk!)
  var startupFirmValid = registry.activeFirmId && registry.firms.some(function (f) { return f.firmId === registry.activeFirmId; });
  var startupFirmId = startupFirmValid ? registry.activeFirmId : (registry.defaultFirmId || registry.firms[0].firmId);
  registry.activeFirmId = startupFirmId;
  safeSetItem(registryKeyForVault(currentVaultId), JSON.stringify(registry));

  var initialData = readFirmBundle(startupFirmId, currentVaultId);

  function saveRegistry() {
    return safeSetItem(registryKeyForVault(currentVaultId), JSON.stringify(registry));
  }

  var FIRM_VAULT_KEY = 'cms_firm_vault_by_email_v1';
  var pendingLocalMerge = null;

  function loadFirmVault() {
    var v = safeJsonParse(localStorage.getItem(FIRM_VAULT_KEY), {}, FIRM_VAULT_KEY);
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  }

  function saveFirmVault(vault) {
    safeSetItem(FIRM_VAULT_KEY, JSON.stringify(vault || {}));
  }

  function recordFirmVaultEntry(email, firmId, opts) {
    var em = String(email || '').trim().toLowerCase();
    var fid = String(firmId || '').trim();
    if (!em || !fid) return;
    var o = opts || {};
    var f = registry.firms.find(function (x) { return x.firmId === fid; });
    var isActive = Boolean(window.CMS && window.CMS.state && window.CMS.state.activeFirmId === fid);
    var bundle = isActive ? null : readFirmBundle(fid);
    var prof = isActive ? (window.CMS.state.profile || {}) : ((bundle && bundle.profile) || {});
    var dm = isActive ? (window.CMS.state.driveMeta || {}) : ((bundle && bundle.driveMeta) || {});
    var memos = isActive ? (window.CMS.state.memos || {}) : ((bundle && bundle.memos) || {});
    var shopName = String(prof.shopName || (f && f.name) || '').trim();
    var memoCount = Object.keys(memos).length;
    var sid = String(dm.spreadsheetId || (f && f.spreadsheetId) || '').trim();
    var sname = String(dm.spreadsheetName || ((f && f.isLegacyDefault) ? 'Cash_Memo_Studio_Database' : '') || '').trim();
    var isConfigured = Boolean((shopName && shopName !== 'YOUR SHOP NAME' && shopName !== 'My Business' && shopName !== 'Primary Business') || memoCount > 0 || (f && f.isLegacyDefault));

    var vault = loadFirmVault();
    var prev = vault[em];
    // Never overwrite an already-configured non-empty vault entry with a blank placeholder
    if (prev && prev.firmId && prev.firmId !== fid && !isConfigured && !o.force) {
      return;
    }
    vault[em] = {
      firmId: fid,
      shopName: shopName || (prev && prev.shopName) || '',
      spreadsheetId: sid || ((prev && prev.firmId === fid) ? (prev.spreadsheetId || '') : ''),
      spreadsheetName: sname || ((prev && prev.firmId === fid) ? (prev.spreadsheetName || '') : ''),
      memoCount: memoCount,
      isLegacyDefault: Boolean(f && f.isLegacyDefault),
      isConfigured: isConfigured,
      updatedAt: new Date().toISOString()
    };
    saveFirmVault(vault);
  }

  function syncFirmMetaInRegistry(firmId) {
    var f = registry.firms.find(function (x) { return x.firmId === firmId; });
    if (!f) return;
    if (window.CMS && window.CMS.state && window.CMS.state.activeFirmId === firmId) {
      var curName = String(f.name || '').trim();
      var isDefaultName = !curName || curName === 'Primary Business' || curName === 'YOUR SHOP NAME' || curName === 'Business';
      if (!f.customProfileName && isDefaultName && window.CMS.state.profile.shopName && window.CMS.state.profile.shopName !== 'YOUR SHOP NAME') {
        f.name = String(window.CMS.state.profile.shopName).trim();
        f.isAccountPlaceholder = false;
      }
      f.gstin = (window.CMS.state.gstCfg.supplierGstin || '').trim();
      f.state = (window.CMS.state.gstCfg.supplierState || '').trim();
      var dm = window.CMS.state.driveMeta || {};
      if (dm.connectedEmail) f.connectedEmail = String(dm.connectedEmail).trim().toLowerCase();
      if (dm.spreadsheetId) f.spreadsheetId = String(dm.spreadsheetId).trim();
      f.updatedAt = new Date().toISOString();
      saveRegistry();
      if (f.connectedEmail) {
        recordFirmVaultEntry(f.connectedEmail, firmId);
      }
    }
  }

  function hydrateStateForFirm(firmId) {
    var data = readFirmBundle(firmId);
    var st = window.CMS.state;
    st.activeFirmId = firmId;
    st.memos = data.memos;
    st.profile = data.profile;
    st.driveMeta = data.driveMeta;
    st.gstCfg = data.gstCfg;
    st.modeDesigns = data.modeDesigns;
    st.designCfg = data.modeDesigns[normalizeDocMode(data.docMode)] || data.designCfg;
    st.catalog = data.catalog;
    st.parties = data.parties;
    st.partyPricing = data.partyPricing || {};
    st.deletedTombstones = data.deletedTombstones;
    st.catalogTombstones = data.catalogTombstones || {};
    st.partyTombstones = data.partyTombstones || {};
    st.quoteMeta = data.quoteMeta;
    st.docMode = data.docMode;
    st.logo = data.logo;
    st.customQr = data.customQr;
    st.signature = data.signature;
    st.modeBranding = data.modeBranding;
    st.theme = data.theme;
    st.termsNote = data.termsNote;
    st.qrLockDefault = data.qrLockDefault;
    st.pendingSync = data.pendingSync;
    st.activeSavedKey = '';
    st.isEditingExisting = false;
    st.items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
    st.gstBillMeta = {
      buyerGstin: '', buyerState: '', buyerPan: '', vehicleNo: '',
      transporter: '', brokerName: '', ewayBillNo: '',
      copyLabel: data.gstCfg.copyLabel || 'Original For Recipient',
      taxMode: data.gstCfg.taxMode || 'cgst_sgst',
      gstRate: data.gstCfg.gstRate || '18'
    };
    return data;
  }

  window.CMS = {
    BUILD_VERSION: 'CMS-BUILD-2027.01.02.19-V38.2.100-PRO',
    KEYS: KEYS,
    GST_STATES: GST_STATES,
    DEFAULT_PROFILE: DEFAULT_PROFILE,
    DEFAULT_GST: DEFAULT_GST,
    DEFAULT_DESIGN: DEFAULT_DESIGN,
    DEFAULT_DOC_NUMBERING: DEFAULT_DOC_NUMBERING,
    state: {
      activeFirmId: startupFirmId,
      memos: initialData.memos,
      profile: initialData.profile,
      driveMeta: initialData.driveMeta,
      gstCfg: initialData.gstCfg,
      modeDesigns: initialData.modeDesigns,
      designCfg: initialData.modeDesigns[normalizeDocMode(initialData.docMode)] || initialData.designCfg,
      catalog: initialData.catalog,
      parties: initialData.parties,
      partyPricing: initialData.partyPricing || {},
      deletedTombstones: initialData.deletedTombstones,
      catalogTombstones: initialData.catalogTombstones || {},
      partyTombstones: initialData.partyTombstones || {},
      quoteMeta: initialData.quoteMeta,
      docMode: initialData.docMode,
      logo: initialData.logo,
      customQr: initialData.customQr,
      signature: initialData.signature,
      modeBranding: initialData.modeBranding,
      theme: initialData.theme,
      termsNote: initialData.termsNote,
      qrLockDefault: initialData.qrLockDefault,
      pendingSync: initialData.pendingSync,
      corruptedKeys: corruptedKeys,
      activeSavedKey: '',
      isEditingExisting: false,
      items: [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }],
      gstBillMeta: {
        buyerGstin: '', buyerState: '', buyerPan: '', vehicleNo: '',
        transporter: '', brokerName: '', ewayBillNo: '',
        copyLabel: initialData.gstCfg.copyLabel || 'Original For Recipient',
        taxMode: initialData.gstCfg.taxMode || 'cgst_sgst',
        gstRate: initialData.gstCfg.gstRate || '18'
      }
    },
    $: $, esc: esc, round2: round2, money: money, today: today, amountWords: amountWords,
    parseMemoDate: parseMemoDate, extractMonthKey: extractMonthKey,
    isValidGstin: isValidGstin, extractPanFromGstin: extractPanFromGstin, extractStateFromGstin: extractStateFromGstin,
    isSafeImageDataUrl: isSafeImageDataUrl, sanitizeCsvCell: sanitizeCsvCell, getDocType: getDocType,
    safeSetItem: safeSetItem, safeRemoveItem: safeRemoveItem,
    showToast: showToast, showUndoToast: showUndoToast, openGenericModal: openGenericModal, closeModal: closeModal,
    generateQrDataUrl: generateQrDataUrl, compressImageDataUrl: compressImageDataUrl,
    firmKey: firmKey,
    FIRM_MODULES: FIRM_MODULES,
    sanitizeDeep: sanitizeDeep,
    sanitizePlainMap: sanitizePlainMap,
    getIndianFy: getIndianFy,
    normalizeDocNumbering: normalizeDocNumbering,
    normalizeModeBranding: normalizeModeBranding,
    normalizeModeDesigns: normalizeModeDesigns,
    getDesignForMode: function (mode) {
      var m = normalizeDocMode(mode != null ? mode : this.state.docMode);
      if (!this.state.modeDesigns || typeof this.state.modeDesigns !== 'object') {
        this.state.modeDesigns = normalizeModeDesigns(null, this.state.designCfg);
      }
      if (!this.state.modeDesigns[m] || typeof this.state.modeDesigns[m] !== 'object') {
        this.state.modeDesigns[m] = Object.assign({}, DEFAULT_DESIGN, this.state.designCfg || {});
      }
      return this.state.modeDesigns[m];
    },
    syncActiveDesign: function () {
      var m = normalizeDocMode(this.state.docMode);
      this.state.designCfg = this.getDesignForMode(m);
      return this.state.designCfg;
    },
    saveModeDesigns: function () {
      var fid = this.state.activeFirmId;
      if (!this.state.modeDesigns || typeof this.state.modeDesigns !== 'object') {
        this.state.modeDesigns = normalizeModeDesigns(null, this.state.designCfg);
      }
      var activeCfg = this.syncActiveDesign();
      var ok1 = safeSetItem(firmKey(fid, 'modeDesigns'), JSON.stringify(this.state.modeDesigns));
      var ok2 = safeSetItem(firmKey(fid, 'designCfg'), JSON.stringify(activeCfg));
      return ok1 && ok2;
    },
    getModeBranding: function (mode) {
      var m = (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
      if (!this.state.modeBranding || !this.state.modeBranding[m]) {
        this.state.modeBranding = normalizeModeBranding(this.state.modeBranding, this.state.logo, this.state.customQr, this.state.signature, this.state.profile, this.state.gstCfg);
      }
      return this.state.modeBranding[m];
    },
    saveModeBranding: function () {
      var fid = this.state.activeFirmId;
      if (this.state.modeBranding && typeof this.state.modeBranding === 'object') {
        this.state.modeBranding.updatedAt = new Date().toISOString();
      }
      return safeSetItem(firmKey(fid, 'modeBranding'), JSON.stringify(this.state.modeBranding || {}));
    },
    saveTheme: function (mode, opts) {
      var t = mode === 'dark' ? 'dark' : 'light';
      this.state.theme = t;
      if (!opts || opts.touchUpdatedAt !== false) {
        this.state.themeUpdatedAt = (opts && opts.updatedAt) || new Date().toISOString();
      } else if (opts && opts.updatedAt) {
        this.state.themeUpdatedAt = opts.updatedAt;
      }
      safeSetItem(KEYS.THEME, t);
      if (this.state.themeUpdatedAt) {
        safeSetItem(firmKey(this.state.activeFirmId, 'themeUpdatedAt'), this.state.themeUpdatedAt);
      }
      return safeSetItem(firmKey(this.state.activeFirmId, 'theme'), t);
    },
    saveDriveMeta: function () {
      var fid = this.state.activeFirmId;
      var ok = safeSetItem(firmKey(fid, 'driveMeta'), JSON.stringify(this.state.driveMeta));
      syncFirmMetaInRegistry(fid);
      return ok;
    },
    saveProfile: function (opts) {
      var fid = this.state.activeFirmId;
      if (!opts || opts.touchUpdatedAt !== false) {
        this.state.profile.updatedAt = new Date().toISOString();
      }
      saveGlobalLicenseFromProfile(this.state.profile);
      var ok1 = safeSetItem(firmKey(fid, 'profile'), JSON.stringify(this.state.profile));
      var ok2 = safeSetItem(firmKey(fid, 'driveMeta'), JSON.stringify(this.state.driveMeta));
      syncFirmMetaInRegistry(fid);
      return ok1 && ok2;
    },
    saveMemos: function () {
      var fid = this.state.activeFirmId;
      // Enforce firmId stamp on every memo before saving
      Object.keys(this.state.memos).forEach(function (k) {
        if (window.CMS.state.memos[k] && typeof window.CMS.state.memos[k] === 'object') {
          window.CMS.state.memos[k].firmId = fid;
        }
      });
      var ok1 = safeSetItem(firmKey(fid, 'memos'), JSON.stringify(this.state.memos));
      var ok2 = safeSetItem(firmKey(fid, 'deletedTombstones'), JSON.stringify(this.state.deletedTombstones));
      var ok3 = safeSetItem(firmKey(fid, 'pendingSync'), this.state.pendingSync ? '1' : '0');
      return ok1 && ok2 && ok3;
    },
    saveGstCfg: function () {
      var fid = this.state.activeFirmId;
      if (this.state.gstCfg && typeof this.state.gstCfg === 'object') {
        this.state.gstCfg.updatedAt = new Date().toISOString();
      }
      if (this.state.quoteMeta && typeof this.state.quoteMeta === 'object' && !this.state.quoteMeta.updatedAt) {
        this.state.quoteMeta.updatedAt = new Date().toISOString();
      }
      var ok1 = safeSetItem(firmKey(fid, 'gstCfg'), JSON.stringify(this.state.gstCfg));
      var ok2 = safeSetItem(firmKey(fid, 'docMode'), this.state.docMode);
      var ok3 = safeSetItem(firmKey(fid, 'quoteMeta'), JSON.stringify(this.state.quoteMeta));
      syncFirmMetaInRegistry(fid);
      return ok1 && ok2 && ok3;
    },
    saveDesign: function () {
      var m = normalizeDocMode(this.state.docMode);
      if (!this.state.modeDesigns || typeof this.state.modeDesigns !== 'object') {
        this.state.modeDesigns = normalizeModeDesigns(null, this.state.designCfg);
      }
      if (this.state.designCfg && typeof this.state.designCfg === 'object') {
        this.state.modeDesigns[m] = this.state.designCfg;
      }
      return this.saveModeDesigns();
    },
    saveCatalog: function () {
      var fid = this.state.activeFirmId;
      safeSetItem(firmKey(fid, 'catalogTombstones'), JSON.stringify(this.state.catalogTombstones || {}));
      return safeSetItem(firmKey(fid, 'catalog'), JSON.stringify(this.state.catalog));
    },
    saveParties: function () {
      var fid = this.state.activeFirmId;
      safeSetItem(firmKey(fid, 'partyTombstones'), JSON.stringify(this.state.partyTombstones || {}));
      return safeSetItem(firmKey(fid, 'parties'), JSON.stringify(this.state.parties));
    },
    savePartyPricing: function () {
      return safeSetItem(firmKey(this.state.activeFirmId, 'partyPricing'), JSON.stringify(this.state.partyPricing || {}));
    },
    saveLogo: function (dataUrl) {
      var fid = this.state.activeFirmId;
      this.state.logo = isSafeImageDataUrl(dataUrl) ? dataUrl : '';
      return this.state.logo ? safeSetItem(firmKey(fid, 'logo'), this.state.logo) : safeRemoveItem(firmKey(fid, 'logo'));
    },
    saveSignature: function (dataUrl) {
      var fid = this.state.activeFirmId;
      this.state.signature = isSafeImageDataUrl(dataUrl) ? dataUrl : '';
      return this.state.signature ? safeSetItem(firmKey(fid, 'signature'), this.state.signature) : safeRemoveItem(firmKey(fid, 'signature'));
    },
    saveCustomQr: function (dataUrl) {
      var fid = this.state.activeFirmId;
      this.state.customQr = isSafeImageDataUrl(dataUrl) ? dataUrl : '';
      return this.state.customQr ? safeSetItem(firmKey(fid, 'customQr'), this.state.customQr) : safeRemoveItem(firmKey(fid, 'customQr'));
    },
    saveTermsNote: function (txt, opts) {
      var fid = this.state.activeFirmId;
      this.state.termsNote = String(txt || '');
      if (!opts || opts.touchUpdatedAt !== false) {
        this.state.termsNoteUpdatedAt = (opts && opts.updatedAt) || new Date().toISOString();
      } else if (opts && opts.updatedAt) {
        this.state.termsNoteUpdatedAt = opts.updatedAt;
      }
      if (this.state.termsNoteUpdatedAt) {
        safeSetItem(firmKey(fid, 'termsNoteUpdatedAt'), this.state.termsNoteUpdatedAt);
      }
      return this.state.termsNote ? safeSetItem(firmKey(fid, 'termsNote'), this.state.termsNote) : safeRemoveItem(firmKey(fid, 'termsNote'));
    },
    saveQrLockPref: function (locked, opts) {
      var fid = this.state.activeFirmId;
      this.state.qrLockDefault = Boolean(locked);
      if (!opts || opts.touchUpdatedAt !== false) {
        this.state.qrLockDefaultUpdatedAt = (opts && opts.updatedAt) || new Date().toISOString();
      } else if (opts && opts.updatedAt) {
        this.state.qrLockDefaultUpdatedAt = opts.updatedAt;
      }
      if (this.state.qrLockDefaultUpdatedAt) {
        safeSetItem(firmKey(fid, 'qrLockDefaultUpdatedAt'), this.state.qrLockDefaultUpdatedAt);
      }
      return safeSetItem(firmKey(fid, 'qrLockDefault'), this.state.qrLockDefault ? '1' : '0');
    },
    firms: {
      list: function () {
        return registry.firms.map(function (f) {
          var memos = safeJsonParse(localStorage.getItem(firmKey(f.firmId, 'memos')), {}, null);
          var parties = safeJsonParse(localStorage.getItem(firmKey(f.firmId, 'parties')), {}, null);
          return Object.assign({}, f, {
            isActive: f.firmId === window.CMS.state.activeFirmId,
            isDefault: f.firmId === registry.defaultFirmId,
            billCount: Object.keys(memos || {}).length,
            partyCount: Object.keys(parties || {}).length
          });
        });
      },
      getActive: function () {
        var fid = window.CMS.state.activeFirmId;
        return registry.firms.find(function (f) { return f.firmId === fid; }) || registry.firms[0];
      },
      getById: function (firmId) {
        return registry.firms.find(function (f) { return f.firmId === firmId; }) || null;
      },
      getDefaultId: function () { return registry.defaultFirmId; },
      cloneActiveAsNewFirm: function (desiredName) {
        if (window.CMS.state && window.CMS.state.__restoreInProgress) {
          throw new Error('Cannot clone firm while a backup restore is in progress.');
        }
        var baseName = String(desiredName || (window.CMS.state.profile && window.CMS.state.profile.shopName) || 'Offline Profile').trim();
        if (!baseName || baseName === 'YOUR SHOP NAME') baseName = 'Offline Profile';
        var existingNames = registry.firms.map(function (f) { return String(f.name || '').trim().toLowerCase(); });
        var finalName = baseName;
        if (existingNames.indexOf(finalName.toLowerCase()) !== -1) {
          var n = 1;
          while (existingNames.indexOf((baseName + ' (' + n + ')').toLowerCase()) !== -1) n++;
          finalName = baseName + ' (' + n + ')';
        }
        var srcFirmId = window.CMS.state.activeFirmId;
        var newFirmId = generateFirmId(finalName);
        var st = window.CMS.state;
        var clonedMemos = {};
        Object.keys(st.memos || {}).forEach(function (k) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
          clonedMemos[k] = Object.assign({}, sanitizeDeep(st.memos[k]), { firmId: newFirmId });
        });
        var clonedProfile = Object.assign({}, sanitizeDeep(st.profile || {}), {
          shopName: finalName,
          setupDone: true,
          updatedAt: new Date().toISOString()
        });
        var clonedGst = Object.assign({}, sanitizeDeep(st.gstCfg || {}));
        var bundle = {
          memos: clonedMemos,
          deletedTombstones: sanitizePlainMap(st.deletedTombstones || {}),
          catalogTombstones: sanitizePlainMap(st.catalogTombstones || {}),
          partyTombstones: sanitizePlainMap(st.partyTombstones || {}),
          pendingSync: true,
          profile: clonedProfile,
          driveMeta: {
            spreadsheetId: '',
            spreadsheetName: makeSafeSheetName(finalName, newFirmId, false),
            connectedEmail: '',
            permanentlyBound: false
          },
          gstCfg: clonedGst,
          modeDesigns: normalizeModeDesigns(st.modeDesigns, st.designCfg),
          designCfg: Object.assign({}, sanitizeDeep(st.designCfg || DEFAULT_DESIGN)),
          catalog: sanitizePlainMap(st.catalog || {}),
          parties: sanitizePlainMap(st.parties || {}),
          partyPricing: sanitizePlainMap(st.partyPricing || {}),
          quoteMeta: sanitizePlainMap(st.quoteMeta || {}),
          docMode: st.docMode || 'cash_memo',
          logo: isSafeImageDataUrl(st.logo || '') ? st.logo : '',
          signature: isSafeImageDataUrl(st.signature || '') ? st.signature : '',
          customQr: isSafeImageDataUrl(st.customQr || '') ? st.customQr : '',
          modeBranding: st.modeBranding ? sanitizeDeep(st.modeBranding) : null,
          theme: st.theme || 'light',
          termsNote: st.termsNote || '',
          qrLockDefault: Boolean(st.qrLockDefault)
        };
        var ok = writeFirmBundle(newFirmId, bundle);
        // Copy remaining firm-scoped modules (bearing, FIFO, accounting) while NEVER leaking driveToken
        ok = writeExtraFirmModules(newFirmId, readExtraFirmModules(srcFirmId)) && ok;
        safeRemoveItem(firmKey(newFirmId, 'driveToken'));
        if (!ok) {
          FIRM_MODULES.forEach(function (mod) { safeRemoveItem(firmKey(newFirmId, mod)); });
          throw new Error('Failed to clone offline firm safely (storage full or unavailable).');
        }
        var meta = {
          firmId: newFirmId,
          name: finalName,
          gstin: clonedGst.supplierGstin || '',
          state: clonedGst.supplierState || '24 - Gujarat',
          phone: clonedProfile.phone || '',
          email: clonedProfile.email || '',
          address: clonedProfile.address || '',
          createdAt: new Date().toISOString(),
          isLegacyDefault: false
        };
        registry.firms.push(meta);
        saveRegistry();
        return meta;
      },
      clearActiveFirmBusinessModules: function (preserveLicenseProfile) {
        if (window.CMS.state && window.CMS.state.__restoreInProgress) {
          throw new Error('Cannot clear firm modules while a backup restore is in progress.');
        }
        var fid = window.CMS.state.activeFirmId;
        var keepMods = { driveMeta: 1, driveToken: 1 };
        FIRM_MODULES.forEach(function (mod) {
          if (keepMods[mod]) return;
          safeRemoveItem(firmKey(fid, mod));
        });
        var lp = preserveLicenseProfile || {};
        window.CMS.state.memos = {};
        window.CMS.state.deletedTombstones = {};
        window.CMS.state.catalogTombstones = {};
        window.CMS.state.partyTombstones = {};
        window.CMS.state.catalog = {};
        window.CMS.state.parties = {};
        window.CMS.state.partyPricing = {};
        window.CMS.state.modeDesigns = normalizeModeDesigns(null, DEFAULT_DESIGN);
        window.CMS.state.designCfg = Object.assign({}, DEFAULT_DESIGN);
        window.CMS.state.quoteMeta = { validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' };
        window.CMS.state.docMode = 'cash_memo';
        window.CMS.state.logo = '';
        window.CMS.state.signature = '';
        window.CMS.state.customQr = '';
        window.CMS.state.modeBranding = normalizeModeBranding(null, '', '', '', DEFAULT_PROFILE, DEFAULT_GST);
        window.CMS.state.termsNote = '';
        window.CMS.state.qrLockDefault = false;
        window.CMS.state.theme = 'light';
        window.CMS.state.pendingSync = false;
        window.CMS.state.profile = Object.assign({}, DEFAULT_PROFILE, {
          updatedAt: '',
          trialStartedAt: lp.trialStartedAt || '',
          maxSeenClockMs: lp.maxSeenClockMs || 0,
          buyerDeviceId: lp.buyerDeviceId || '',
          licenseActivated: Boolean(lp.licenseActivated),
          activatedCode: lp.activatedCode || '',
          licenseType: lp.licenseType || '',
          licenseStatus: lp.licenseStatus || '',
          licenseId: lp.licenseId || '',
          licenseCodeMasked: lp.licenseCodeMasked || '',
          licenseVerifiedAt: lp.licenseVerifiedAt || ''
        });
        window.CMS.state.gstCfg = Object.assign({}, DEFAULT_GST);
        return true;
      },

      createFirm: function (opts) {
        var o = opts || {};
        var name = String(o.name || o.shopName || '').trim();
        if (!name) throw new Error('Firm name is required');
        var firmId = o.firmId || generateFirmId(name);
        if (registry.firms.some(function (f) { return f.firmId === firmId; })) {
          firmId = generateFirmId(name);
        }
        var now = new Date().toISOString();
        var gstin = String(o.gstin || '').trim().toUpperCase();
        var state = String(o.state || extractStateFromGstin(gstin) || '24 - Gujarat').trim();
        var phone = String(o.phone || '').trim();
        var email = String(o.email || '').trim();
        var address = String(o.address || '').trim();
        var shopSub = [address, phone].filter(Boolean).join(' • ') || 'CITY - PINCODE • MOBILE';

        var isPlaceholder = Boolean(o.isAccountPlaceholder);
        var boundEmail = String(o.connectedEmail || '').trim().toLowerCase();
        var newProfile = isPlaceholder
          ? Object.assign({}, DEFAULT_PROFILE, {
              docNumbering: normalizeDocNumbering(o.docNumbering),
              updatedAt: now
            })
          : Object.assign({}, DEFAULT_PROFILE, {
              setupDone: true,
              shopName: name,
              shopSub: shopSub,
              phone: phone,
              email: email,
              address: address,
              signSub: 'For, ' + name,
              docNumbering: normalizeDocNumbering(o.docNumbering),
              updatedAt: now
            });
        applyGlobalLicenseToProfile(newProfile);

        var newGst = isPlaceholder
          ? Object.assign({}, DEFAULT_GST)
          : Object.assign({}, DEFAULT_GST, {
              supplierName: name,
              supplierAddr: [address, phone ? 'Ph: ' + phone : '', email ? 'Email: ' + email : ''].filter(Boolean).join('\n'),
              supplierGstin: gstin,
              supplierState: state,
              supplierPan: extractPanFromGstin(gstin),
              bankName: String(o.bankName || '').trim(),
              bankBranch: String(o.bankBranch || '').trim(),
              bankAcNo: String(o.bankAcNo || '').trim(),
              bankIfsc: String(o.bankIfsc || '').trim().toUpperCase(),
              gstRate: String(o.gstRate || '18')
            });

        var bundle = {
          memos: {},
          deletedTombstones: {},
          pendingSync: false,
          profile: newProfile,
          driveMeta: {
            spreadsheetId: '',
            spreadsheetName: makeSafeSheetName(name, firmId, false),
            connectedEmail: boundEmail,
            permanentlyBound: Boolean(boundEmail)
          },
          gstCfg: newGst,
          modeDesigns: normalizeModeDesigns(null, DEFAULT_DESIGN),
          designCfg: Object.assign({}, DEFAULT_DESIGN),
          catalog: {},
          parties: {},
          quoteMeta: { validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' },
          docMode: 'cash_memo',
          logo: isSafeImageDataUrl(o.logo || '') ? o.logo : '',
          signature: isSafeImageDataUrl(o.signature || '') ? o.signature : '',
          customQr: '',
          termsNote: '',
          qrLockDefault: false
        };

        writeFirmBundle(firmId, bundle);
        var meta = {
          firmId: firmId,
          name: name,
          gstin: gstin,
          state: state,
          connectedEmail: boundEmail,
          spreadsheetId: '',
          isLegacyDefault: false,
          isAccountPlaceholder: isPlaceholder,
          createdAt: now,
          updatedAt: now
        };
        registry.firms.push(meta);
        if (o.setAsDefault) registry.defaultFirmId = firmId;
        saveRegistry();
        return meta;
      },
      updateFirmMeta: function (firmId, updates) {
        var f = registry.firms.find(function (x) { return x.firmId === firmId; });
        if (!f) return false;
        var u = updates || {};
        if (u.profileNameOnly === true) {
          if (u.name && String(u.name).trim()) {
            f.name = String(u.name).trim();
            f.customProfileName = true;
            f.updatedAt = new Date().toISOString();
            saveRegistry();
            if (window.CMS && window.CMS.renderFirmSwitcher) window.CMS.renderFirmSwitcher();
          }
          return true;
        }
        var bundle = readFirmBundle(firmId);
        if (u.name && String(u.name).trim()) {
          f.name = String(u.name).trim();
          bundle.profile.shopName = f.name;
          bundle.gstCfg.supplierName = f.name;
        }
        if (u.address != null) {
          bundle.profile.address = String(u.address).trim();
          bundle.gstCfg.supplierAddr = String(u.address).trim();
        }
        if (u.phone != null) bundle.profile.phone = String(u.phone).trim();
        if (u.email != null) bundle.profile.email = String(u.email).trim();
        if (u.address != null || u.phone != null) {
          bundle.profile.shopSub = [bundle.profile.address, bundle.profile.phone].filter(Boolean).join(' • ') || bundle.profile.shopSub;
        }
        if (u.gstin != null) {
          f.gstin = String(u.gstin).trim().toUpperCase();
          bundle.gstCfg.supplierGstin = f.gstin;
          if (f.gstin) bundle.gstCfg.supplierPan = extractPanFromGstin(f.gstin);
        }
        if (u.state != null) {
          f.state = String(u.state).trim();
          bundle.gstCfg.supplierState = f.state;
        }
        if (u.docNumbering && typeof u.docNumbering === 'object') {
          bundle.profile.docNumbering = normalizeDocNumbering(Object.assign({}, bundle.profile.docNumbering || {}, u.docNumbering));
        }
        f.updatedAt = new Date().toISOString();
        bundle.profile.updatedAt = f.updatedAt;
        writeFirmBundle(firmId, bundle);
        saveRegistry();
        if (window.CMS.state.activeFirmId === firmId) {
          hydrateStateForFirm(firmId);
        }
        return true;
      },
      setDefaultFirm: function (firmId) {
        if (!registry.firms.some(function (f) { return f.firmId === firmId; })) return false;
        registry.defaultFirmId = firmId;
        saveRegistry();
        return true;
      },
      deleteFirm: function (firmId, opts) {
        var o = opts || {};
        if (window.CMS.state && window.CMS.state.__restoreInProgress) {
          throw new Error('Cannot delete a firm while a backup restore is in progress.');
        }
        if (registry.firms.length <= 1) {
          throw new Error('Cannot delete the only remaining firm. Create another firm first.');
        }
        var idx = registry.firms.findIndex(function (f) { return f.firmId === firmId; });
        if (idx === -1) return false;
        // Remove all firm-scoped keys (including v37 backup history / auto snapshot)
        FIRM_MODULES.forEach(function (mod) { safeRemoveItem(firmKey(firmId, mod)); });
        safeRemoveItem('cms_backup_history_v37_' + firmId);
        safeRemoveItem('cms_auto_backup_v37_' + firmId);
        try { sessionStorage.removeItem('cms_draft_v36_1_' + firmId); } catch (e) {}
        if (!o.skipIdbClear && window.CMS.securitySuite && window.CMS.securitySuite.deleteIdbSnapshotsForFirm) {
          Promise.resolve(window.CMS.securitySuite.deleteIdbSnapshotsForFirm(firmId)).catch(function (err) {
            if (typeof document !== 'undefined' && document.getElementById('toastHost')) {
              showToast('Warning: could not clear old snapshots (' + ((err && err.message) || 'IDB error') + ')', 'error');
            }
          });
        }
        registry.firms.splice(idx, 1);
        if (registry.defaultFirmId === firmId) registry.defaultFirmId = registry.firms[0].firmId;
        var needSwitch = window.CMS.state.activeFirmId === firmId;
        if (needSwitch) registry.activeFirmId = registry.defaultFirmId;
        saveRegistry();
        if (needSwitch) {
          this.switchFirm(registry.activeFirmId, { skipFlush: true });
        }
        return true;
      },
      switchFirm: function (firmId, opts) {
        var o = opts || {};
        if (!o.allowDuringRestore && window.CMS.state && window.CMS.state.__restoreInProgress) {
          throw new Error('Cannot switch firms while a backup restore is in progress.');
        }
        var target = registry.firms.find(function (f) { return f.firmId === firmId; });
        if (!target) throw new Error('Firm not found: ' + firmId);
        if (!o.skipFlush && window.CMS.editor && window.CMS.editor.flushSave) {
          window.CMS.editor.flushSave();
        }
        registry.activeFirmId = firmId;
        saveRegistry();
        hydrateStateForFirm(firmId);
        if (!o.skipDriveHook && window.CMS.drive && window.CMS.drive.onFirmSwitch) window.CMS.drive.onFirmSwitch();
        if (window.CMS.applyTheme) window.CMS.applyTheme(window.CMS.state.theme || 'light', true);
        if (window.CMS.applyProfileToUI) window.CMS.applyProfileToUI();
        if (window.CMS.settings && window.CMS.settings.syncForms) window.CMS.settings.syncForms();
        if (window.CMS.designer && window.CMS.designer.applyToSheets) window.CMS.designer.applyToSheets();
        if (window.CMS.catalog && window.CMS.catalog.render) window.CMS.catalog.render();
        if (window.CMS.partyPricing && window.CMS.partyPricing.render) window.CMS.partyPricing.render();
        if (window.CMS.khata && window.CMS.khata.render) window.CMS.khata.render();
        if (window.CMS.bearingSuite && window.CMS.bearingSuite.refreshViews) window.CMS.bearingSuite.refreshViews();
        if (window.CMS.accounting && window.CMS.accounting.refreshReports) window.CMS.accounting.refreshReports();
        if (window.CMS.refreshDashboard) window.CMS.refreshDashboard();
        if (window.CMS.editor && window.CMS.editor.onFirmSwitch) window.CMS.editor.onFirmSwitch();
        return target;
      },
      switchAccountWorkspace: function (newEmail, prevEmail) {
        var newEm = String(newEmail || '').trim().toLowerCase();
        var prevEm = String(prevEmail || '').trim().toLowerCase();
        if (!newEm) return { switched: false, reason: 'missing_email' };
        if (window.CMS.editor && window.CMS.editor.flushSave) {
          try { window.CMS.editor.flushSave(); } catch (e) {}
        }
        var curId = window.CMS.state.activeFirmId;
        var curMeta = registry.firms.find(function (f) { return f.firmId === curId; });
        if (curMeta) {
          var curDm = window.CMS.state.driveMeta || {};
          var tagPrev = prevEm || String(curDm.connectedEmail || curMeta.connectedEmail || '').trim().toLowerCase();
          if (tagPrev && tagPrev !== newEm && currentVaultId !== LOCAL_VAULT_ID) {
            curMeta.connectedEmail = tagPrev;
            if (curDm.spreadsheetId) curMeta.spreadsheetId = String(curDm.spreadsheetId).trim();
            saveRegistry();
            recordFirmVaultEntry(tagPrev, curId);
          }
        }
        var targetVaultId = getVaultIdForEmail(newEm);
        var prevVaultId = currentVaultId;
        if (prevVaultId === LOCAL_VAULT_ID && targetVaultId !== LOCAL_VAULT_ID) {
          // Collect non-empty offline work from vault:local before switching to vault:drive:<email>
          saveRegistry();
          var collected = [];
          registry.firms.forEach(function (f) {
            var b = (f.firmId === curId) ? {
              memos: window.CMS.state.memos || {},
              deletedTombstones: window.CMS.state.deletedTombstones || {},
              catalogTombstones: window.CMS.state.catalogTombstones || {},
              partyTombstones: window.CMS.state.partyTombstones || {},
              pendingSync: Boolean(window.CMS.state.pendingSync),
              profile: window.CMS.state.profile || {},
              driveMeta: window.CMS.state.driveMeta || {},
              gstCfg: window.CMS.state.gstCfg || {},
              modeDesigns: window.CMS.state.modeDesigns,
              designCfg: window.CMS.state.designCfg,
              catalog: window.CMS.state.catalog || {},
              parties: window.CMS.state.parties || {},
              partyPricing: window.CMS.state.partyPricing || {},
              quoteMeta: window.CMS.state.quoteMeta || {},
              docMode: window.CMS.state.docMode || 'cash_memo',
              logo: window.CMS.state.logo || '',
              signature: window.CMS.state.signature || '',
              customQr: window.CMS.state.customQr || '',
              modeBranding: window.CMS.state.modeBranding || null,
              theme: window.CMS.state.theme || 'light',
              termsNote: window.CMS.state.termsNote || '',
              qrLockDefault: Boolean(window.CMS.state.qrLockDefault)
            } : readFirmBundle(f.firmId, LOCAL_VAULT_ID);
            var bShop = String((b.profile && b.profile.shopName) || f.name || '').trim();
            var bEm = normalizeVaultEmail((b.driveMeta && b.driveMeta.connectedEmail) || f.connectedEmail || '');
            var isPlaceholderShop = !bShop || bShop === 'YOUR SHOP NAME' || bShop === 'My Business' || bShop === 'Primary Business';
            var hasWork = Object.keys(b.memos || {}).length > 0 || Object.keys(b.catalog || {}).length > 0 || Object.keys(b.parties || {}).length > 0 || (!f.isAccountPlaceholder && !isPlaceholderShop);
            if (bEm && bEm !== newEm) {
              // Pre-v38.2.85 firm already bound to another Drive email (e.g. zdk): seal it into its own Drive vault
              var ownerVaultId = getVaultIdForEmail(bEm);
              writeFirmBundle(f.firmId, sanitizeDeep(b), ownerVaultId);
              var ownerRegKey = registryKeyForVault(ownerVaultId);
              var ownerReg = safeJsonParse(localStorage.getItem(ownerRegKey), null, ownerRegKey);
              if (!ownerReg || !Array.isArray(ownerReg.firms)) {
                ownerReg = { version: 1, vaultId: ownerVaultId, activeFirmId: f.firmId, defaultFirmId: f.firmId, firms: [] };
              }
              if (!ownerReg.firms.some(function (x) { return x.firmId === f.firmId; })) {
                ownerReg.firms.push(Object.assign({}, f, { connectedEmail: bEm }));
              }
              safeSetItem(ownerRegKey, JSON.stringify(ownerReg));
              recordFirmVaultEntry(bEm, f.firmId);
            } else if (hasWork && !bEm) {
              collected.push({
                name: isPlaceholderShop ? 'Offline Profile' : bShop,
                bundle: sanitizeDeep(b),
                extraMods: readExtraFirmModules(f.firmId, LOCAL_VAULT_ID)
              });
            }
          });
          pendingLocalMerge = collected.length ? { targetEmail: newEm, firms: collected } : null;
        } else if (prevVaultId !== targetVaultId) {
          // Case C (Drive <-> Drive switch): flush outgoing Drive vault, zero carry-over
          saveRegistry();
          pendingLocalMerge = null;
        }

        if (prevVaultId !== targetVaultId) {
          setCurrentVaultId(targetVaultId);
          registry = loadOrInitVaultRegistry(targetVaultId);
        }

        var vault = loadFirmVault();
        var vaultEntry = vault[newEm] || null;
        var candidates = [];
        registry.firms.forEach(function (f) {
          var fEm = String(f.connectedEmail || '').trim().toLowerCase();
          var b = null;
          if (!fEm) {
            try {
              b = readFirmBundle(f.firmId, targetVaultId);
              fEm = String((b && b.driveMeta && b.driveMeta.connectedEmail) || '').trim().toLowerCase();
              if (fEm) f.connectedEmail = fEm;
            } catch (e) {}
          }
          var matchesVault = Boolean(vaultEntry && vaultEntry.firmId === f.firmId);
          if (fEm === newEm || matchesVault || targetVaultId.indexOf('vault:drive:') === 0) {
            if (!b) {
              try { b = readFirmBundle(f.firmId, targetVaultId); } catch (e) { b = {}; }
            }
            var bShop = String((b && b.profile && b.profile.shopName) || f.name || '').trim();
            var bMemos = Object.keys((b && b.memos) || {}).length;
            var bSid = String((b && b.driveMeta && b.driveMeta.spreadsheetId) || f.spreadsheetId || '').trim();
            var isNonPlaceholder = !f.isAccountPlaceholder && bShop && bShop !== 'YOUR SHOP NAME' && bShop !== 'My Business' && bShop !== 'Primary Business';
            var score = 0;
            if (matchesVault && vaultEntry.isConfigured) score += 1000;
            if (f.isLegacyDefault) score += 500;
            if (isNonPlaceholder) score += 200;
            if (f.firmId === registry.activeFirmId && isNonPlaceholder) score += 150;
            if (bMemos > 0) score += 100 + Math.min(bMemos, 99);
            if (bSid) score += 50;
            candidates.push({ firm: f, score: score });
          }
        });
        candidates.sort(function (a, b) { return b.score - a.score; });
        var existing = candidates.length ? candidates[0].firm : null;
        if (existing) {
          this.switchFirm(existing.firmId, { skipFlush: true, skipDriveHook: true });
          var exDm = window.CMS.state.driveMeta || {};
          exDm.connectedEmail = newEm;
          exDm.permanentlyBound = true;
          if (!exDm.spreadsheetId && vaultEntry && vaultEntry.firmId === existing.firmId && vaultEntry.spreadsheetId) {
            exDm.spreadsheetId = vaultEntry.spreadsheetId;
          }
          if (!exDm.spreadsheetName && vaultEntry && vaultEntry.firmId === existing.firmId && vaultEntry.spreadsheetName) {
            exDm.spreadsheetName = vaultEntry.spreadsheetName;
          }
          if (existing.isLegacyDefault && !exDm.spreadsheetName) {
            exDm.spreadsheetName = 'Cash_Memo_Studio_Database';
          }
          window.CMS.state.driveMeta = exDm;
          existing.connectedEmail = newEm;
          if (exDm.spreadsheetId) existing.spreadsheetId = String(exDm.spreadsheetId).trim();
          saveRegistry();
          recordFirmVaultEntry(newEm, existing.firmId);
          return {
            switched: prevVaultId !== targetVaultId || existing.firmId !== curId,
            reattached: !existing.isAccountPlaceholder,
            vaultId: targetVaultId,
            firmId: existing.firmId,
            hasPendingLocalMerge: Boolean(pendingLocalMerge && pendingLocalMerge.firms.length)
          };
        }
        var freshMeta = this.createFirm({
          name: 'Primary Business',
          connectedEmail: newEm,
          isAccountPlaceholder: true
        });
        this.switchFirm(freshMeta.firmId, { skipFlush: true, skipDriveHook: true });
        return {
          switched: true,
          reattached: false,
          vaultId: targetVaultId,
          firmId: freshMeta.firmId,
          hasPendingLocalMerge: Boolean(pendingLocalMerge && pendingLocalMerge.firms.length)
        };
      },
      getVaultId: function () {
        return currentVaultId;
      },
      archiveAndClearLocalVault: function (reason) {
        var now = new Date().toISOString();
        var oldReg = safeJsonParse(localStorage.getItem(KEYS.FIRMS_REGISTRY), null, KEYS.FIRMS_REGISTRY);
        if (oldReg && Array.isArray(oldReg.firms)) {
          try {
            var arch = safeJsonParse(localStorage.getItem(VAULT_ARCHIVE_KEY), [], VAULT_ARCHIVE_KEY);
            if (!Array.isArray(arch)) arch = [];
            arch.push({ archivedAt: now, reason: String(reason || 'merged'), firmIds: oldReg.firms.map(function (f) { return f.firmId; }) });
            safeSetItem(VAULT_ARCHIVE_KEY, JSON.stringify(arch.slice(-10)));
          } catch (e) {}
          oldReg.firms.forEach(function (f) {
            FIRM_MODULES.forEach(function (mod) {
              safeRemoveItem(firmKey(f.firmId, mod, LOCAL_VAULT_ID));
            });
          });
        }
        var cleanProfile = Object.assign({}, DEFAULT_PROFILE, { updatedAt: now });
        applyGlobalLicenseToProfile(cleanProfile);
        var cleanBundle = {
          memos: {},
          deletedTombstones: {},
          catalogTombstones: {},
          partyTombstones: {},
          pendingSync: false,
          profile: cleanProfile,
          driveMeta: { spreadsheetId: '', spreadsheetName: 'Cash_Memo_Studio_Database', connectedEmail: '', permanentlyBound: false },
          gstCfg: Object.assign({}, DEFAULT_GST),
          modeDesigns: normalizeModeDesigns(null, DEFAULT_DESIGN),
          designCfg: Object.assign({}, DEFAULT_DESIGN),
          catalog: {},
          parties: {},
          partyPricing: {},
          quoteMeta: { validityDays: '15 Days', quoteNote: 'Prices subject to change after validity period.' },
          docMode: 'cash_memo',
          logo: '',
          signature: '',
          customQr: '',
          termsNote: '',
          qrLockDefault: false
        };
        writeFirmBundle('firm_default_01', cleanBundle, LOCAL_VAULT_ID);
        var resetReg = {
          version: 1,
          activeFirmId: 'firm_default_01',
          defaultFirmId: 'firm_default_01',
          firms: [{
            firmId: 'firm_default_01',
            name: 'Primary Business',
            gstin: '',
            state: '24 - Gujarat',
            isLegacyDefault: true,
            isAccountPlaceholder: true,
            createdAt: now,
            updatedAt: now
          }]
        };
        safeSetItem(KEYS.FIRMS_REGISTRY, JSON.stringify(resetReg));
        if (currentVaultId === LOCAL_VAULT_ID) {
          registry = resetReg;
          this.switchFirm('firm_default_01', { skipFlush: true, skipDriveHook: true });
        }
        return true;
      },
      resolvePendingLocalMerge: function (opts) {
        var o = opts || {};
        var em = normalizeVaultEmail(o.email);
        if (!pendingLocalMerge || normalizeVaultEmail(pendingLocalMerge.targetEmail) !== em) {
          return { merged: false };
        }
        var localFirms = pendingLocalMerge.firms || [];
        pendingLocalMerge = null;
        if (!localFirms.length) return { merged: false };

        var targetHasConfigured = registry.firms.some(function (f) {
          return !f.isAccountPlaceholder && f.name && f.name !== 'Primary Business' && f.name !== 'YOUR SHOP NAME';
        });
        var targetHasData = Boolean(o.remoteHasData || targetHasConfigured);
        var now = new Date().toISOString();

        if (!targetHasData) {
          // Case A: Empty Drive account -> seed vault:local into active firm and archive/clear vault:local
          var first = localFirms[0];
          var activeFid = window.CMS.state.activeFirmId;
          var activeMeta = registry.firms.find(function (f) { return f.firmId === activeFid; });
          var curDm = Object.assign({}, window.CMS.state.driveMeta || {}, {
            connectedEmail: em,
            permanentlyBound: true
          });
          var seededBundle = Object.assign({}, sanitizeDeep(first.bundle), {
            driveMeta: curDm,
            pendingSync: true
          });
          if (seededBundle.memos) {
            Object.keys(seededBundle.memos).forEach(function (mk) {
              if (seededBundle.memos[mk] && typeof seededBundle.memos[mk] === 'object') {
                seededBundle.memos[mk].firmId = activeFid;
              }
            });
          }
          writeFirmBundle(activeFid, seededBundle, currentVaultId);
          writeExtraFirmModules(activeFid, first.extraMods, currentVaultId);
          if (activeMeta) {
            activeMeta.name = first.name || (seededBundle.profile && seededBundle.profile.shopName) || 'Primary Business';
            activeMeta.isAccountPlaceholder = false;
            activeMeta.connectedEmail = em;
            activeMeta.updatedAt = now;
            saveRegistry();
          }
          this.switchFirm(activeFid, { skipFlush: true, skipDriveHook: true });
          recordFirmVaultEntry(em, activeFid);
          this.archiveAndClearLocalVault('case_a_seeded');
          return { merged: true, caseType: 'A', firmId: activeFid };
        }

        // Case B: Drive account already has cloud data -> keep cloud firm intact, append local firm(s) cleanly
        var existingNames = registry.firms.map(function (f) { return String(f.name || '').trim().toLowerCase(); });
        var remShop = String(o.remoteShopName || '').trim().toLowerCase();
        if (remShop && existingNames.indexOf(remShop) === -1) existingNames.push(remShop);
        var addedFirmIds = [];
        var self = this;
        localFirms.forEach(function (lf) {
          var baseName = String(lf.name || 'Offline Profile').trim();
          var finalName = baseName;
          if (existingNames.indexOf(finalName.toLowerCase()) !== -1) {
            var n = 1;
            while (existingNames.indexOf((baseName + ' (' + n + ')').toLowerCase()) !== -1) n++;
            finalName = baseName + ' (' + n + ')';
          }
          existingNames.push(finalName.toLowerCase());
          var newFid = generateFirmId(finalName);
          var newBundle = sanitizeDeep(lf.bundle || {});
          var stampedMemos = {};
          Object.keys(newBundle.memos || {}).forEach(function (mk) {
            if (newBundle.memos[mk] && typeof newBundle.memos[mk] === 'object') {
              stampedMemos[mk] = Object.assign({}, newBundle.memos[mk], { firmId: newFid });
            }
          });
          newBundle.memos = stampedMemos;
          newBundle.profile = Object.assign({}, newBundle.profile || DEFAULT_PROFILE, {
            shopName: finalName,
            setupDone: true,
            updatedAt: now
          });
          applyGlobalLicenseToProfile(newBundle.profile);
          newBundle.driveMeta = {
            spreadsheetId: '',
            spreadsheetName: makeSafeSheetName(finalName, newFid, false),
            connectedEmail: em,
            permanentlyBound: true
          };
          newBundle.pendingSync = true;
          writeFirmBundle(newFid, newBundle, currentVaultId);
          writeExtraFirmModules(newFid, lf.extraMods, currentVaultId);
          registry.firms.push({
            firmId: newFid,
            name: finalName,
            gstin: (newBundle.gstCfg && newBundle.gstCfg.supplierGstin) || '',
            state: (newBundle.gstCfg && newBundle.gstCfg.supplierState) || '24 - Gujarat',
            connectedEmail: em,
            spreadsheetId: '',
            isLegacyDefault: false,
            isAccountPlaceholder: false,
            createdAt: now,
            updatedAt: now
          });
          addedFirmIds.push(newFid);
        });
        saveRegistry();
        if (window.CMS && window.CMS.renderFirmSwitcher) window.CMS.renderFirmSwitcher();
        self.archiveAndClearLocalVault('case_b_appended');
        return { merged: true, caseType: 'B', addedFirmIds: addedFirmIds };
      },
      switchToLocalVault: function () {
        if (window.CMS.editor && window.CMS.editor.flushSave) {
          try { window.CMS.editor.flushSave(); } catch (e) {}
        }
        saveRegistry();
        pendingLocalMerge = null;
        if (currentVaultId !== LOCAL_VAULT_ID) {
          setCurrentVaultId(LOCAL_VAULT_ID);
          registry = loadOrInitVaultRegistry(LOCAL_VAULT_ID);
        }
        var targetId = (registry.activeFirmId && registry.firms.some(function (f) { return f.firmId === registry.activeFirmId; }))
          ? registry.activeFirmId
          : (registry.defaultFirmId || registry.firms[0].firmId);
        this.switchFirm(targetId, { skipFlush: true, skipDriveHook: true });
        return { vaultId: LOCAL_VAULT_ID, firmId: targetId };
      },
      exportFirmBackup: function (firmId) {
        var fid = firmId || window.CMS.state.activeFirmId;
        var meta = registry.firms.find(function (f) { return f.firmId === fid; });
        var bundle = (fid === window.CMS.state.activeFirmId) ? {
          profile: window.CMS.state.profile,
          gstCfg: window.CMS.state.gstCfg,
          modeDesigns: normalizeModeDesigns(window.CMS.state.modeDesigns, window.CMS.state.designCfg),
          designCfg: window.CMS.state.designCfg,
          quoteMeta: window.CMS.state.quoteMeta,
          docMode: window.CMS.state.docMode,
          termsNote: window.CMS.state.termsNote,
          qrLockDefault: window.CMS.state.qrLockDefault,
          catalog: window.CMS.state.catalog,
          parties: window.CMS.state.parties,
          partyPricing: window.CMS.state.partyPricing || {},
          logo: window.CMS.state.logo,
          customQr: window.CMS.state.customQr,
          signature: window.CMS.state.signature,
          modeBranding: window.CMS.state.modeBranding,
          theme: window.CMS.state.theme,
          memos: window.CMS.state.memos
        } : readFirmBundle(fid);

        return {
          app: 'Cash Memo Studio',
          backupType: 'cash_memo_studio_firm_backup',
          schemaVersion: 2,
          version: window.CMS.BUILD_VERSION,
          firmId: fid,
          firmName: (meta && meta.name) || (bundle.profile && bundle.profile.shopName) || 'Business',
          exportedAt: new Date().toISOString(),
          recordCounts: {
            memos: Object.keys(bundle.memos || {}).length,
            parties: Object.keys(bundle.parties || {}).length,
            catalog: Object.keys(bundle.catalog || {}).length,
            partyPricing: Object.keys(bundle.partyPricing || {}).length
          },
          excludedCategories: [
            'bearing_items_v1', 'suppliers_v1', 'purchases_v1', 'expenses_v1',
            'stock_history_v1', 'applied_tx_ids_v1', 'sale_allocations_v1',
            'acct_journal_v1', 'sales_returns_v1', 'payment_receipts_v1'
          ],
          profile: bundle.profile,
          gstCfg: bundle.gstCfg,
          modeDesigns: bundle.modeDesigns,
          designCfg: bundle.designCfg,
          quoteMeta: bundle.quoteMeta,
          docMode: bundle.docMode,
          termsNote: bundle.termsNote,
          qrLockDefault: bundle.qrLockDefault,
          catalog: bundle.catalog,
          parties: bundle.parties,
          partyPricing: bundle.partyPricing || {},
          logo: bundle.logo,
          customQr: bundle.customQr,
          signature: bundle.signature,
          modeBranding: bundle.modeBranding,
          theme: bundle.theme,
          memos: bundle.memos
        };
      },
      validateFirmBackup: function (parsed) {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { valid: false, error: 'Invalid JSON structure.' };
        }
        var incomingMemos = parsed.memos && typeof parsed.memos === 'object' && !Array.isArray(parsed.memos) ? parsed.memos : null;
        if (!incomingMemos && !parsed.profile && !parsed.gstCfg) {
          return { valid: false, error: 'File does not look like a Cash Memo Studio backup.' };
        }
        var isMultiFirmBackup = parsed.backupType === 'cash_memo_studio_firm_backup' && Boolean(parsed.firmId);
        var memoCount = incomingMemos ? Object.keys(incomingMemos).length : 0;
        return {
          valid: true,
          isMultiFirmBackup: isMultiFirmBackup,
          firmId: parsed.firmId || '',
          firmName: parsed.firmName || (parsed.profile && parsed.profile.shopName) || 'Legacy Backup',
          exportedAt: parsed.exportedAt || '',
          memoCount: memoCount,
          partyCount: parsed.parties ? Object.keys(parsed.parties).length : 0,
          catalogCount: parsed.catalog ? Object.keys(parsed.catalog).length : 0
        };
      },
      importFirmBackup: function (parsed, options) {
        var opts = options || {};
        var check = this.validateFirmBackup(parsed);
        if (!check.valid) throw new Error(check.error);

        var targetFirmId = opts.targetFirmId || window.CMS.state.activeFirmId;
        if (opts.createNewFirm) {
          var created = this.createFirm({
            name: opts.newFirmName || check.firmName || 'Restored Firm',
            gstin: (parsed.gstCfg && parsed.gstCfg.supplierGstin) || '',
            state: (parsed.gstCfg && parsed.gstCfg.supplierState) || '24 - Gujarat'
          });
          targetFirmId = created.firmId;
        } else if (check.isMultiFirmBackup && check.firmId !== targetFirmId && !opts.allowCrossFirm) {
          var err = new Error('Backup belongs to "' + check.firmName + '" (' + check.firmId + '), not the active firm.');
          err.code = 'FIRM_MISMATCH';
          err.backupInfo = check;
          throw err;
        }

        var existing = readFirmBundle(targetFirmId);
        var incoming = parsed.memos && typeof parsed.memos === 'object' ? sanitizePlainMap(parsed.memos) : {};
        var count = 0;
        var memosOut = opts.replaceExisting ? {} : Object.assign({}, existing.memos);
        var tombsOut = opts.replaceExisting ? {} : Object.assign({}, existing.deletedTombstones);
        if (parsed.deletedTombstones && typeof parsed.deletedTombstones === 'object' && !Array.isArray(parsed.deletedTombstones)) {
          tombsOut = Object.assign(tombsOut, sanitizePlainMap(parsed.deletedTombstones));
        }
        var catTombsOut = opts.replaceExisting ? {} : Object.assign({}, existing.catalogTombstones || {});
        if (parsed.catalogTombstones && typeof parsed.catalogTombstones === 'object' && !Array.isArray(parsed.catalogTombstones)) {
          catTombsOut = Object.assign(catTombsOut, sanitizePlainMap(parsed.catalogTombstones));
        }
        var partyTombsOut = opts.replaceExisting ? {} : Object.assign({}, existing.partyTombstones || {});
        if (parsed.partyTombstones && typeof parsed.partyTombstones === 'object' && !Array.isArray(parsed.partyTombstones)) {
          partyTombsOut = Object.assign(partyTombsOut, sanitizePlainMap(parsed.partyTombstones));
        }

        Object.keys(incoming).forEach(function (k) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
          var v = incoming[k];
          if (v && typeof v === 'object' && !Array.isArray(v) && (v.memoNo || v.items || v.netTotal != null)) {
            var key = String(v.memoNo || k).trim();
            if (!key) return;
            memosOut[key] = Object.assign({}, sanitizeDeep(v), { memoNo: key, firmId: targetFirmId });
            delete tombsOut[key];
            count++;
          }
        });

        var mergedProfile = parsed.profile && typeof parsed.profile === 'object' && !Array.isArray(parsed.profile)
          ? Object.assign({}, existing.profile, sanitizePlainMap(parsed.profile))
          : existing.profile;
        mergedProfile.docNumbering = normalizeDocNumbering(mergedProfile.docNumbering);
        applyGlobalLicenseToProfile(mergedProfile);
        mergedProfile.setupDone = true;

        var existingModeDesigns = normalizeModeDesigns(existing.modeDesigns, existing.designCfg);
        var importedDocMode = normalizeDocMode(parsed.docMode || existing.docMode);
        var mergedModeDesigns;
        if (parsed.modeDesigns && typeof parsed.modeDesigns === 'object' && !Array.isArray(parsed.modeDesigns)) {
          mergedModeDesigns = {};
          ['cash_memo', 'gst', 'quotation'].forEach(function (m) {
            var remM = (parsed.modeDesigns[m] && typeof parsed.modeDesigns[m] === 'object') ? sanitizePlainMap(parsed.modeDesigns[m]) : null;
            mergedModeDesigns[m] = remM
              ? Object.assign({}, DEFAULT_DESIGN, opts.replaceExisting ? {} : existingModeDesigns[m], remM)
              : Object.assign({}, opts.replaceExisting ? DEFAULT_DESIGN : existingModeDesigns[m]);
          });
        } else if (parsed.designCfg && typeof parsed.designCfg === 'object') {
          var legacyInc = sanitizePlainMap(parsed.designCfg);
          mergedModeDesigns = opts.replaceExisting
            ? normalizeModeDesigns(null, legacyInc)
            : Object.assign({}, existingModeDesigns);
          if (!opts.replaceExisting) {
            mergedModeDesigns[importedDocMode] = Object.assign({}, DEFAULT_DESIGN, existingModeDesigns[importedDocMode], legacyInc);
          }
        } else {
          mergedModeDesigns = existingModeDesigns;
        }

        var bundle = {
          memos: memosOut,
          deletedTombstones: tombsOut,
          catalogTombstones: catTombsOut,
          partyTombstones: partyTombsOut,
          pendingSync: true,
          profile: mergedProfile,
          driveMeta: existing.driveMeta,
          gstCfg: parsed.gstCfg && typeof parsed.gstCfg === 'object' && !Array.isArray(parsed.gstCfg) ? Object.assign({}, existing.gstCfg, sanitizePlainMap(parsed.gstCfg)) : existing.gstCfg,
          modeDesigns: mergedModeDesigns,
          designCfg: mergedModeDesigns[importedDocMode],
          catalog: parsed.catalog && typeof parsed.catalog === 'object' && !Array.isArray(parsed.catalog)
            ? Object.assign(opts.replaceExisting ? {} : existing.catalog, sanitizePlainMap(parsed.catalog))
            : existing.catalog,
          parties: parsed.parties && typeof parsed.parties === 'object' && !Array.isArray(parsed.parties)
            ? Object.assign(opts.replaceExisting ? {} : existing.parties, sanitizePlainMap(parsed.parties))
            : existing.parties,
          partyPricing: parsed.partyPricing && typeof parsed.partyPricing === 'object' && !Array.isArray(parsed.partyPricing)
            ? Object.assign(opts.replaceExisting ? {} : (existing.partyPricing || {}), sanitizePlainMap(parsed.partyPricing))
            : (existing.partyPricing || {}),
          quoteMeta: parsed.quoteMeta && typeof parsed.quoteMeta === 'object' && !Array.isArray(parsed.quoteMeta) ? Object.assign({}, existing.quoteMeta, sanitizePlainMap(parsed.quoteMeta)) : existing.quoteMeta,
          docMode: parsed.docMode || existing.docMode,
          logo: (opts.replaceExisting && opts.replaceBranding)
            ? ((parsed.logo && isSafeImageDataUrl(parsed.logo)) ? parsed.logo : '')
            : ((parsed.logo && isSafeImageDataUrl(parsed.logo)) ? parsed.logo : existing.logo),
          customQr: (opts.replaceExisting && opts.replaceBranding)
            ? ((parsed.customQr && isSafeImageDataUrl(parsed.customQr)) ? parsed.customQr : '')
            : ((parsed.customQr && isSafeImageDataUrl(parsed.customQr)) ? parsed.customQr : existing.customQr),
          signature: (opts.replaceExisting && opts.replaceBranding)
            ? ((parsed.signature && isSafeImageDataUrl(parsed.signature)) ? parsed.signature : '')
            : ((parsed.signature && isSafeImageDataUrl(parsed.signature)) ? parsed.signature : existing.signature),
          modeBranding: parsed.modeBranding
            ? normalizeModeBranding(
                sanitizeDeep(parsed.modeBranding),
                (opts.replaceExisting && opts.replaceBranding) ? ((parsed.logo && isSafeImageDataUrl(parsed.logo)) ? parsed.logo : '') : existing.logo,
                (opts.replaceExisting && opts.replaceBranding) ? ((parsed.customQr && isSafeImageDataUrl(parsed.customQr)) ? parsed.customQr : '') : existing.customQr,
                (opts.replaceExisting && opts.replaceBranding) ? ((parsed.signature && isSafeImageDataUrl(parsed.signature)) ? parsed.signature : '') : existing.signature,
                mergedProfile,
                existing.gstCfg
              )
            : ((opts.replaceExisting && opts.replaceBranding)
                ? normalizeModeBranding(null, '', '', '', mergedProfile, existing.gstCfg)
                : existing.modeBranding),
          theme: (parsed.theme === 'dark' || parsed.theme === 'light') ? parsed.theme : existing.theme,
          termsNote: typeof parsed.termsNote === 'string' ? parsed.termsNote : existing.termsNote,
          qrLockDefault: typeof parsed.qrLockDefault === 'boolean' ? parsed.qrLockDefault : existing.qrLockDefault
        };

        var writeOk = writeFirmBundle(targetFirmId, bundle);
        if (!writeOk) {
          throw new Error('Failed to save restored firm bundle (storage full or unavailable).');
        }
        if (!opts.skipSwitch && (targetFirmId === window.CMS.state.activeFirmId || opts.switchToTarget)) {
          this.switchFirm(targetFirmId, { skipFlush: true, allowDuringRestore: Boolean(opts.allowDuringRestore) });
        }
        return { firmId: targetFirmId, count: count, writeOk: true };
      },
      wipeAllFirmsData: function (opts) {
        var o = opts || {};
        if (!o.allowDuringRestore && window.CMS.state && window.CMS.state.__restoreInProgress) {
          throw new Error('Cannot wipe data while a backup restore is in progress.');
        }
        registry.firms.forEach(function (f) {
          FIRM_MODULES.forEach(function (mod) { safeRemoveItem(firmKey(f.firmId, mod)); });
          safeRemoveItem('cms_backup_history_v37_' + f.firmId);
          safeRemoveItem('cms_auto_backup_v37_' + f.firmId);
        });
        if (!o.skipIdbClear && window.CMS.securitySuite && window.CMS.securitySuite.deleteAllIdbSnapshots) {
          Promise.resolve(window.CMS.securitySuite.deleteAllIdbSnapshots()).catch(function () {});
        }
        Object.values(KEYS).forEach(function (k) { safeRemoveItem(k); });
      }
    }
  };
})();
