/* ==========================================================================
   CASH MEMO STUDIO — UNIFIED STATE, STORAGE & UTILITIES (store.js)
   100% Backward Compatible with all existing cashMemoStudio_* localStorage keys
   ========================================================================== */
(function () {
  'use strict';

  var KEYS = {
    ARCHIVE: 'cashMemoStudio_Archive_v3',
    PROFILE: 'cashMemoStudio_BusinessProfile_v3',
    GST_CFG: 'cashMemoStudio_GstFullConfig_v2',
    CATALOG: 'cashMemoStudio_ItemCatalog_v1',
    PARTIES: 'cashMemoStudio_PartyDirectory_v1',
    DESIGN: 'cashMemoStudio_OutputMemoDesign_v2',
    CUSTOM_PRESET: 'cashMemoStudio_SavedCustomPreset_v1',
    DOC_MODE: 'cashMemoStudio_DocMode_v1',
    QUOTE_META: 'cashMemoStudio_QuotationMeta_v1',
    CUSTOM_QR: 'cashMemoStudio_CustomQr_v3',
    SIGNATURE: 'cashMemoStudio_Signature_v3',
    DRIVE_META: 'cashMemoStudio_DriveMeta_v3',
    DRIVE_TOKEN: 'cashMemoStudio_DriveTokenCache_v1',
    DRIVE_SESSION: 'cashMemoStudio_DriveSession_v1',
    DELETED_MEMOS: 'cashMemoStudio_DeletedMemos_v3',
    PENDING_SYNC: 'cashMemoStudio_PendingSync_v3',
    TERMS_NOTE: 'cashMemoStudio_MemoTermsNote_v1',
    SELLER_CONTACT: 'cashMemoStudio_SellerContact_v1',
    THEME: 'cashMemoStudio_ThemeMode_v1',
    INSTALLED: 'cashMemoStudio_AppInstalled_v1'
  };

  var GST_STATE_CODES = {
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
    activatedCode: ''
  };

  var DEFAULT_GST_CFG = {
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
    creditDays: '0',
    paymentTerms: 'CASH / ADVANCE',
    termsText: '1. Our responsibility ceases after goods leave from our premises.\n2. Interest @24% p.a. will be charged if not paid within stipulated time.\n3. We are not responsible for any shortage or leakage in transit.\n4. Subject to local jurisdiction.',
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
    headerAlign: 'center',
    fontFamily: 'modern',
    fontScale: '1',
    watermarkText: '',
    showQr: true,
    showSig: true,
    showSub: true
  };

  var DEFAULT_QUOTE = {
    validityDays: '15 Days',
    quoteNote: 'Prices subject to change after validity period. Taxes extra as applicable.'
  };

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  /* Formatting & Math Helpers */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n, dec) {
    var d = dec == null ? 2 : dec;
    return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function today() {
    var d = new Date();
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return String(d.getDate()).padStart(2, '0') + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }

  function amountWords(v) {
    var small = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
      'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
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
          var q = Math.floor(n / units[i][0]);
          n %= units[i][0];
          a.push(under(q) + (units[i][1] ? ' ' + units[i][1] : ''));
        }
      }
      return a.join(' ').replace(/\s+/g, ' ').trim();
    }
    var paise = Math.round(Math.max(0, Number(v) || 0) * 100);
    var r = Math.floor(paise / 100), p = paise % 100;
    return 'Rupees ' + words(r) + (p ? ' and ' + words(p) + ' Paise' : '') + ' Only';
  }

  function extractPanFromGstin(gstin) {
    var c = String(gstin || '').trim().toUpperCase();
    return (c.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]/.test(c)) ? c.slice(2, 12) : '';
  }

  function extractStateFromGstin(gstin) {
    var c = String(gstin || '').trim().toUpperCase();
    return (c.length >= 2 && GST_STATE_CODES[c.slice(0, 2)]) ? GST_STATE_CODES[c.slice(0, 2)] : '';
  }

  function parseMemoDateToTs(dateStr, fallbackIso) {
    var s = String(dateStr || '').trim();
    var m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
    if (m) {
      var mons = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      if (mons[m[2].toLowerCase()] !== undefined) return new Date(Number(m[3]), mons[m[2].toLowerCase()], Number(m[1])).getTime();
    }
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
    var p = Date.parse(s);
    if (!isNaN(p)) return p;
    var fb = Date.parse(String(fallbackIso || ''));
    return isNaN(fb) ? 0 : fb;
  }

  function extractMonthKey(dateStr) {
    var s = String(dateStr || '').trim();
    var m = s.match(/([A-Za-z]{3})\s+(\d{4})$/);
    if (m) return m[1] + ' ' + m[2];
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      var ms = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var idx = Number(dmy[2]) - 1;
      if (idx >= 0 && idx < 12) return ms[idx] + ' ' + dmy[3];
    }
    return '';
  }

  function generateQrDataUrl(text, scale) {
    if (!text) return '';
    if (typeof window.qrcode === 'function') {
      try {
        var qr = window.qrcode(0, 'L');
        qr.addData(String(text));
        qr.make();
        var cnt = qr.getModuleCount();
        var sc = scale || 10;
        var cvs = document.createElement('canvas');
        cvs.width = cnt * sc;
        cvs.height = cnt * sc;
        var ctx = cvs.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cvs.width, cvs.height);
        ctx.fillStyle = '#081b33';
        for (var r = 0; r < cnt; r++) {
          for (var c = 0; c < cnt; c++) {
            if (qr.isDark(r, c)) ctx.fillRect(c * sc, r * sc, sc, sc);
          }
        }
        return cvs.toDataURL('image/png');
      } catch (e) {}
    }
    return '';
  }

  /* Unified App State */
  var state = {
    profile: Object.assign({}, DEFAULT_PROFILE, readJson(KEYS.PROFILE, {})),
    gstCfg: Object.assign({}, DEFAULT_GST_CFG, readJson(KEYS.GST_CFG, {})),
    design: Object.assign({}, DEFAULT_DESIGN, readJson(KEYS.DESIGN, {})),
    quoteMeta: Object.assign({}, DEFAULT_QUOTE, readJson(KEYS.QUOTE_META, {})),
    driveMeta: Object.assign({ spreadsheetId: '', spreadsheetName: 'Cash_Memo_Studio_Database', connectedEmail: '', permanentlyBound: false }, readJson(KEYS.DRIVE_META, {})),
    memos: (function () {
      var raw = readJson(KEYS.ARCHIVE, {});
      return (raw && raw.memos && typeof raw.memos === 'object') ? raw.memos : (raw && typeof raw === 'object' ? raw : {});
    })(),
    deletedTombstones: readJson(KEYS.DELETED_MEMOS, {}),
    pendingSync: localStorage.getItem(KEYS.PENDING_SYNC) === '1',
    catalog: readJson(KEYS.CATALOG, {}),
    parties: readJson(KEYS.PARTIES, {}),
    customQr: localStorage.getItem(KEYS.CUSTOM_QR) || '',
    signature: localStorage.getItem(KEYS.SIGNATURE) || '',
    termsNote: localStorage.getItem(KEYS.TERMS_NOTE) || '',
    docMode: (function () {
      var m = localStorage.getItem(KEYS.DOC_MODE);
      return (m === 'gst' || m === 'quotation') ? m : 'cash_memo';
    })()
  };

  if (!state.profile.setupDone && (Object.keys(state.memos).length > 0 || state.driveMeta.spreadsheetId)) {
    state.profile.setupDone = true;
    writeJson(KEYS.PROFILE, state.profile);
  }

  function saveProfile() { writeJson(KEYS.PROFILE, state.profile); writeJson(KEYS.DRIVE_META, state.driveMeta); }
  function saveMemos() { writeJson(KEYS.ARCHIVE, state.memos); }
  function saveGstCfg() { writeJson(KEYS.GST_CFG, state.gstCfg); }
  function saveDesign() { writeJson(KEYS.DESIGN, state.design); }
  function saveQuoteMeta() { writeJson(KEYS.QUOTE_META, state.quoteMeta); }
  function saveCatalog() { writeJson(KEYS.CATALOG, state.catalog); }
  function saveParties() { writeJson(KEYS.PARTIES, state.parties); }
  function saveSyncState() {
    writeJson(KEYS.DELETED_MEMOS, state.deletedTombstones);
    try { localStorage.setItem(KEYS.PENDING_SYNC, state.pendingSync ? '1' : '0'); } catch (e) {}
  }

  function enrichDirectoryFromMemos() {
    var catChanged = false, partyChanged = false;
    Object.values(state.memos).forEach(function (m) {
      if (!m || !m.memoNo) return;
      if (m.clientName && String(m.clientName).trim()) {
        var pn = String(m.clientName).trim();
        var pk = pn.toUpperCase();
        var gm = (m.gstDetails && m.gstDetails.gstBillMeta) || {};
        if (!state.parties[pk]) {
          state.parties[pk] = {
            name: pn,
            location: String(m.location || '').trim(),
            mobile: String(m.clientMobile || '').trim(),
            gstin: String(gm.buyerGstin || '').trim().toUpperCase(),
            state: String(gm.buyerState || '').trim(),
            pan: String(gm.buyerPan || '').trim().toUpperCase(),
            updatedAt: m.updatedAt || new Date().toISOString()
          };
          partyChanged = true;
        }
      }
      if (Array.isArray(m.items)) {
        m.items.forEach(function (it) {
          var d = String((it && it.description) || '').trim();
          var r = Number((it && it.rate) || 0);
          if (d && r > 0 && !state.catalog[d.toUpperCase()]) {
            state.catalog[d.toUpperCase()] = {
              name: d,
              hsn: String(it.hsn || '').trim(),
              unit: String(it.unit || 'PCS').trim().toUpperCase(),
              rate: r,
              gst: Number(it.gst || 18),
              updatedAt: m.updatedAt || new Date().toISOString()
            };
            catChanged = true;
          }
        });
      }
    });
    if (catChanged) saveCatalog();
    if (partyChanged) saveParties();
  }

  function incrementMemoNo(str) {
    if (/(\d+)$/.test(str)) {
      return str.replace(/(\d+)$/, function (m) { return String(Number(m) + 1).padStart(m.length, '0'); });
    }
    return str + '-1';
  }

  function defaultStartMemoNo(mode) {
    var yr = new Date().getFullYear();
    if (mode === 'gst') return 'GST-' + yr + '-01';
    if (mode === 'quotation') return 'QUO-' + yr + '-01';
    return 'MEMO-' + yr + '-01';
  }

  function getNextMemoNo(mode) {
    var target = mode || state.docMode || 'cash_memo';
    var entries = Object.values(state.memos).filter(function (m) {
      if (!m || !m.memoNo) return false;
      var rm = m.docType || (/^GST[-_]/i.test(m.memoNo) ? 'gst' : (/^QUO[-_]/i.test(m.memoNo) ? 'quotation' : 'cash_memo'));
      return rm === target;
    }).sort(function (a, b) {
      var td = String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      if (td !== 0) return td;
      var na = Number((String(a.memoNo).match(/(\d+)$/) || [0, 0])[1]);
      var nb = Number((String(b.memoNo).match(/(\d+)$/) || [0, 0])[1]);
      return nb - na;
    });
    var cand = entries.length ? incrementMemoNo(entries[0].memoNo) : defaultStartMemoNo(target);
    var guard = 0;
    while (state.memos[cand] && guard < 1000) { cand = incrementMemoNo(cand); guard++; }
    return cand;
  }

  function loadDemoShowcase() {
    var nowIso = new Date().toISOString();
    var demos = {
      'GST-2026-101': {
        docType: 'gst',
        gstDetails: { gstRate: 18, gstTaxType: 'cgst_sgst', gstBillMeta: { buyerGstin: '24AABCP4821K1Z8', buyerState: '24 - Gujarat', copyLabel: 'Original For Recipient', taxMode: 'cgst_sgst', gstRate: '18' } },
        memoNo: 'GST-2026-101', memoDate: '16 Dec 2026', clientName: 'Patel Industrial Bearings',
        location: 'Chitra GIDC, Bhavnagar, Gujarat', clientMobile: '9825011223',
        items: [
          { description: 'SKF 6205-2Z Deep Groove Bearing', hsn: '84821090', unit: 'PCS', qty: 20, rate: 420 },
          { description: 'FAG 6308 Heavy Duty Bearing', hsn: '84821090', unit: 'PCS', qty: 10, rate: 890 }
        ],
        freightCharge: '350', discountAmount: '0', paymentStatus: 'paid', advanceAmount: '',
        netTotal: 20827, updatedAt: nowIso
      },
      'MEMO-2026-102': {
        docType: 'cash_memo',
        memoNo: 'MEMO-2026-102', memoDate: '15 Dec 2026', clientName: 'Shreeji Hardware & Mill Store',
        location: 'Kumbharwada, Bhavnagar', clientMobile: '9898044556',
        items: [
          { description: 'V-Belt B-52 Fenner Original', qty: 12, rate: 310 },
          { description: 'Grease Gun Heavy Steel', qty: 4, rate: 650 }
        ],
        freightCharge: '150', discountAmount: '100', paymentStatus: 'partial', advanceAmount: '4000',
        netTotal: 6370, updatedAt: nowIso
      },
      'GST-2026-103': {
        docType: 'gst',
        gstDetails: { gstRate: 18, gstTaxType: 'igst', gstBillMeta: { buyerGstin: '27AADCM9012M1Z2', buyerState: '27 - Maharashtra', copyLabel: 'Original For Recipient', taxMode: 'igst', gstRate: '18' } },
        memoNo: 'GST-2026-103', memoDate: '12 Dec 2026', clientName: 'Mehta Engineering Works',
        location: 'Andheri East, Mumbai, Maharashtra', clientMobile: '9820199887',
        items: [{ description: 'NBC Taper Roller 30208', hsn: '84822011', unit: 'PCS', qty: 15, rate: 760 }],
        freightCharge: '600', discountAmount: '0', paymentStatus: 'unpaid', advanceAmount: '',
        netTotal: 14160, updatedAt: nowIso
      },
      'MEMO-2026-104': {
        docType: 'cash_memo',
        memoNo: 'MEMO-2026-104', memoDate: '28 Nov 2026', clientName: 'Khodiyar Agro Machinery',
        location: 'Sihor, Gujarat', clientMobile: '9909977665',
        items: [
          { description: 'Pillow Block UCP-206', qty: 8, rate: 580 },
          { description: 'Oil Seal 35x52x10', qty: 25, rate: 65 }
        ],
        freightCharge: '0', discountAmount: '165', paymentStatus: 'paid', advanceAmount: '',
        netTotal: 6100, updatedAt: nowIso
      }
    };
    Object.assign(state.memos, demos);
    saveMemos();
    enrichDirectoryFromMemos();
  }

  enrichDirectoryFromMemos();

  window.CMS = {
    KEYS: KEYS,
    GST_STATE_CODES: GST_STATE_CODES,
    DEFAULT_DESIGN: DEFAULT_DESIGN,
    state: state,
    esc: esc,
    money: money,
    today: today,
    amountWords: amountWords,
    extractPanFromGstin: extractPanFromGstin,
    extractStateFromGstin: extractStateFromGstin,
    parseMemoDateToTs: parseMemoDateToTs,
    extractMonthKey: extractMonthKey,
    generateQrDataUrl: generateQrDataUrl,
    saveProfile: saveProfile,
    saveMemos: saveMemos,
    saveGstCfg: saveGstCfg,
    saveDesign: saveDesign,
    saveQuoteMeta: saveQuoteMeta,
    saveCatalog: saveCatalog,
    saveParties: saveParties,
    saveSyncState: saveSyncState,
    enrichDirectoryFromMemos: enrichDirectoryFromMemos,
    getNextMemoNo: getNextMemoNo,
    loadDemoShowcase: loadDemoShowcase,
    BUILD_VERSION: 'CMS-BUILD-2026.12.17.06-V35-RECONSTRUCTED'
  };
})();
