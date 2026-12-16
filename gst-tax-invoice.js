/* ==========================================================================
   CASH MEMO STUDIO — FULL GST TAX INVOICE RENDERER & CONTROLS (gst-tax-invoice.js)
   v14: Per-Item HSN & Unit, Optional Auto-PAN, Address Field, State Auto-Detect
   ========================================================================== */
(function () {
  'use strict';

  var GST_FULL_KEY = 'cashMemoStudio_GstFullConfig_v2';
  var DOC_MODE_KEY = 'cashMemoStudio_DocMode_v1';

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

  var defaultGstCfg = {
    supplierName: '',
    supplierAddr: '',
    supplierGstin: '',
    supplierState: '24 - Gujarat',
    supplierPan: '',
    supplierCin: '',
    jurisdiction: 'Subject to Bhavnagar Jurisdiction',
    copyLabel: 'Original For Recipient',
    defaultUnit: 'PCS',
    defaultHsn: '84821090',
    taxMode: 'cgst_sgst',
    gstRate: '18',
    bankName: '',
    bankBranch: '',
    bankAcNo: '',
    bankIfsc: '',
    creditDays: '0',
    paymentTerms: 'CASH / ADVANCE',
    termsText: '1. Our responsibility ceases after goods leave from our premises.\n2. Interest: If not paid in stipulated time interest @24% will be charged extra.\n3. We are not responsible for any shortage or leakage of material.\n4. Delivery Ex-Our Works.',
    signatoryFor: ''
  };

  var gstCfg = Object.assign({}, defaultGstCfg);
  var currentMode = 'cash_memo';

  var gstBillMeta = {
    buyerGstin: '',
    buyerState: '',
    buyerPan: '',
    vehicleNo: '',
    transporter: '',
    brokerName: '',
    ewayBillNo: '',
    irnNo: '',
    ackNo: '',
    ackDate: '',
    copyLabel: 'Original For Recipient',
    taxMode: 'cgst_sgst',
    gstRate: '18'
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtNum(n, dec) {
    var d = dec == null ? 2 : dec;
    return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function extractPanFromGstin(gstin) {
    var clean = String(gstin || '').trim().toUpperCase();
    if (clean.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]/.test(clean)) {
      return clean.slice(2, 12);
    }
    return '';
  }

  function extractStateFromGstin(gstin) {
    var clean = String(gstin || '').trim().toUpperCase();
    if (clean.length >= 2 && GST_STATE_CODES[clean.slice(0, 2)]) {
      return GST_STATE_CODES[clean.slice(0, 2)];
    }
    return '';
  }

  function loadGstCfg() {
    try {
      var raw = localStorage.getItem(GST_FULL_KEY);
      if (raw) gstCfg = Object.assign({}, defaultGstCfg, JSON.parse(raw));
      var m = localStorage.getItem(DOC_MODE_KEY);
      if (m === 'gst' || m === 'cash_memo') currentMode = m;
    } catch (e) {}
    gstBillMeta.taxMode = gstCfg.taxMode || 'cgst_sgst';
    gstBillMeta.gstRate = gstCfg.gstRate || '18';
    gstBillMeta.copyLabel = gstCfg.copyLabel || 'Original For Recipient';
    window.__currentDocMode = currentMode;
  }

  function saveGstCfg() {
    try {
      localStorage.setItem(GST_FULL_KEY, JSON.stringify(gstCfg));
      localStorage.setItem(DOC_MODE_KEY, currentMode);
    } catch (e) {}
  }

  window.__getDefaultGstHsn = function () {
    return gstCfg.defaultHsn || '84821090';
  };

  window.__getDefaultGstUnit = function () {
    return gstCfg.defaultUnit || 'PCS';
  };

  window.__getGstLiveState = function () {
    return {
      gstRate: Number(gstBillMeta.gstRate || 18),
      gstTaxType: gstBillMeta.taxMode || 'cgst_sgst',
      gstBillMeta: Object.assign({}, gstBillMeta)
    };
  };

  window.__resetGstDraftFields = function () {
    gstBillMeta.buyerGstin = '';
    gstBillMeta.buyerState = '';
    gstBillMeta.buyerPan = '';
    gstBillMeta.vehicleNo = '';
    gstBillMeta.transporter = '';
    gstBillMeta.brokerName = '';
    gstBillMeta.ewayBillNo = '';
    gstBillMeta.irnNo = '';
    gstBillMeta.ackNo = '';
    gstBillMeta.ackDate = '';
    gstBillMeta.taxMode = gstCfg.taxMode || 'cgst_sgst';
    gstBillMeta.gstRate = gstCfg.gstRate || '18';
    gstBillMeta.copyLabel = gstCfg.copyLabel || 'Original For Recipient';
    syncEditorInputsFromState();
  };

  window.__applySavedRecordGstState = function (mode, savedDetails) {
    currentMode = mode === 'gst' ? 'gst' : 'cash_memo';
    window.__currentDocMode = currentMode;
    saveGstCfg();
    if (savedDetails && savedDetails.gstBillMeta) {
      gstBillMeta = Object.assign({}, gstBillMeta, savedDetails.gstBillMeta);
    }
    syncEditorInputsFromState();
    updateModeButtonsUI();
    if (window.__syncEditorDocModeUI) window.__syncEditorDocModeUI();
  };

  function syncEditorInputsFromState() {
    if (byId('gstInpBuyerGstin')) byId('gstInpBuyerGstin').value = gstBillMeta.buyerGstin || '';
    if (byId('gstInpBuyerState')) byId('gstInpBuyerState').value = gstBillMeta.buyerState || '';
    if (byId('gstInpBuyerPan')) byId('gstInpBuyerPan').value = gstBillMeta.buyerPan || '';
    if (byId('gstInpVehicle')) byId('gstInpVehicle').value = gstBillMeta.vehicleNo || '';
    if (byId('gstInpTransporter')) byId('gstInpTransporter').value = gstBillMeta.transporter || '';
    if (byId('gstInpBroker')) byId('gstInpBroker').value = gstBillMeta.brokerName || '';
    if (byId('gstInpEway')) byId('gstInpEway').value = gstBillMeta.ewayBillNo || '';
    if (byId('gstInpIrn')) byId('gstInpIrn').value = gstBillMeta.irnNo || '';
    if (byId('gstInpAckNo')) byId('gstInpAckNo').value = gstBillMeta.ackNo || '';
    if (byId('gstInpAckDate')) byId('gstInpAckDate').value = gstBillMeta.ackDate || '';
    if (byId('gstInpTaxMode')) byId('gstInpTaxMode').value = gstBillMeta.taxMode || 'cgst_sgst';
    if (byId('gstInpRate')) byId('gstInpRate').value = gstBillMeta.gstRate || '18';
    if (byId('gstInpCopy')) byId('gstInpCopy').value = gstBillMeta.copyLabel || 'Original For Recipient';
  }

  function updateModeButtonsUI() {
    document.querySelectorAll('.doc-mode-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-doc-mode') === currentMode);
    });
    var box = byId('gstEditorExtraBox');
    if (box) box.hidden = (currentMode !== 'gst');
    var stageTitle = document.querySelector('.preview-stage-bar span:first-child');
    if (stageTitle) {
      stageTitle.textContent = currentMode === 'gst'
        ? '🧾 Live GST Tax Invoice Preview'
        : '📄 Live Cash Memo Sheet Preview';
    }
  }

  function buildGstEditorBox() {
    var panel = byId('editorControlsPanel');
    if (!panel || byId('docModeSwitcherBar')) return;

    var bar = document.createElement('div');
    bar.id = 'docModeSwitcherBar';
    bar.className = 'doc-mode-bar';
    bar.innerHTML =
      '<button type="button" class="doc-mode-btn active" data-doc-mode="cash_memo">🧾 Cash Memo</button>' +
      '<button type="button" class="doc-mode-btn" data-doc-mode="gst">🏛️ GST Tax Invoice</button>';

    var headingRow = panel.querySelector('h2');
    if (headingRow && headingRow.parentElement) {
      headingRow.parentElement.parentElement.insertBefore(bar, headingRow.parentElement);
    } else {
      panel.insertBefore(bar, panel.firstChild);
    }

    var box = document.createElement('div');
    box.id = 'gstEditorExtraBox';
    box.className = 'gst-extra-box';
    box.hidden = true;
    box.innerHTML =
      '<div class="section-title" style="margin-bottom:8px"><span>🧾 Receiver Tax &amp; Transport Details</span><span class="badge-pill">GST MODE</span></div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstInpTaxMode">Tax Split (CGST+SGST / IGST)</label>' +
          '<select id="gstInpTaxMode"><option value="cgst_sgst">CGST + SGST (Intra-State)</option><option value="igst">IGST (Inter-State)</option></select>' +
        '</div>' +
        '<div class="field"><label for="gstInpRate">GST Rate (%)</label>' +
          '<select id="gstInpRate"><option value="0">0%</option><option value="5">5% (2.5% + 2.5%)</option><option value="12">12% (6% + 6%)</option><option value="18" selected>18% (9% + 9%)</option><option value="28">28% (14% + 14%)</option></select>' +
        '</div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstInpBuyerGstin">Receiver GSTIN (Optional)</label><input id="gstInpBuyerGstin" type="text" placeholder="24EKZPB4257F1ZX" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="gstInpBuyerState">Receiver State</label><input id="gstInpBuyerState" type="text" placeholder="24 - Gujarat"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstInpBuyerPan">Receiver PAN (Optional)</label><input id="gstInpBuyerPan" type="text" placeholder="Auto from GSTIN / Optional" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="gstInpCopy">Copy Label (Top Right)</label>' +
          '<select id="gstInpCopy"><option value="Original For Recipient">Original For Recipient</option><option value="Duplicate For Transporter">Duplicate For Transporter</option><option value="Triplicate For Supplier">Triplicate For Supplier</option></select>' +
        '</div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstInpVehicle">Vehicle No</label><input id="gstInpVehicle" type="text" placeholder="GJ04D2268" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="gstInpTransporter">Transporter</label><input id="gstInpTransporter" type="text" placeholder="SELF / Transport"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstInpBroker">Broker Name &amp; No</label><input id="gstInpBroker" type="text" placeholder="Broker Name / Mobile"></div>' +
        '<div class="field"><label for="gstInpEway">e-Way Bill No.</label><input id="gstInpEway" type="text" placeholder="e-Way Bill No."></div>' +
      '</div>' +
      '<div class="gst-extra-grid-3">' +
        '<div class="field"><label for="gstInpIrn">IRN No. (Optional)</label><input id="gstInpIrn" type="text" placeholder="e-Invoice IRN"></div>' +
        '<div class="field"><label for="gstInpAckNo">Ack. No. (Optional)</label><input id="gstInpAckNo" type="text" placeholder="Ack No."></div>' +
        '<div class="field"><label for="gstInpAckDate">Ack. Date (Optional)</label><input id="gstInpAckDate" type="text" placeholder="YYYY-MM-DD"></div>' +
      '</div>';

    var groups = panel.querySelectorAll('.editor-card-group');
    if (groups.length > 0) groups[0].parentElement.insertBefore(box, groups[0].nextSibling);

    bar.querySelectorAll('.doc-mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentMode = btn.getAttribute('data-doc-mode') === 'gst' ? 'gst' : 'cash_memo';
        window.__currentDocMode = currentMode;
        saveGstCfg();
        updateModeButtonsUI();
        if (window.__syncEditorDocModeUI) window.__syncEditorDocModeUI();
        if (window.__isCurrentMemoBlankDraft && window.__isCurrentMemoBlankDraft() && byId('memoNo') && window.__getNextAvailableDocNoForMode) {
          byId('memoNo').value = window.__getNextAvailableDocNoForMode(currentMode);
        }
        if (window.__triggerMemoRender) window.__triggerMemoRender(false);
      });
    });

    var mapInputs = [
      ['gstInpBuyerGstin', 'buyerGstin', true],
      ['gstInpBuyerState', 'buyerState', false],
      ['gstInpBuyerPan', 'buyerPan', true],
      ['gstInpVehicle', 'vehicleNo', true],
      ['gstInpTransporter', 'transporter', false],
      ['gstInpBroker', 'brokerName', false],
      ['gstInpEway', 'ewayBillNo', false],
      ['gstInpIrn', 'irnNo', false],
      ['gstInpAckNo', 'ackNo', false],
      ['gstInpAckDate', 'ackDate', false]
    ];
    mapInputs.forEach(function (pair) {
      var el = byId(pair[0]);
      if (el) {
        el.addEventListener('input', function () {
          var v = el.value.trim();
          gstBillMeta[pair[1]] = pair[2] ? v.toUpperCase() : v;

          // Auto-fill Receiver State & PAN when valid GSTIN is typed
          if (pair[1] === 'buyerGstin') {
            var autoState = extractStateFromGstin(gstBillMeta.buyerGstin);
            if (autoState && (!gstBillMeta.buyerState || /^(\d{2}\s*-)/.test(gstBillMeta.buyerState))) {
              gstBillMeta.buyerState = autoState;
              if (byId('gstInpBuyerState')) byId('gstInpBuyerState').value = autoState;
              // Auto-switch CGST+SGST vs IGST based on supplier state code
              var supCode = String(gstCfg.supplierState || '24').slice(0, 2);
              var buyCode = autoState.slice(0, 2);
              if (supCode && buyCode) {
                gstBillMeta.taxMode = (supCode === buyCode) ? 'cgst_sgst' : 'igst';
                if (byId('gstInpTaxMode')) byId('gstInpTaxMode').value = gstBillMeta.taxMode;
              }
            }
          }
          if (window.__triggerMemoRender) window.__triggerMemoRender(true);
        });
      }
    });

    ['gstInpTaxMode', 'gstInpRate', 'gstInpCopy'].forEach(function (id) {
      var el = byId(id);
      if (el) {
        el.addEventListener('change', function () {
          if (id === 'gstInpTaxMode') gstBillMeta.taxMode = el.value;
          if (id === 'gstInpRate') gstBillMeta.gstRate = el.value;
          if (id === 'gstInpCopy') gstBillMeta.copyLabel = el.value;
          if (window.__triggerMemoRender) window.__triggerMemoRender(true);
        });
      }
    });
  }

  function buildGstSettingsCard() {
    var grid = document.querySelector('#settingsWorkspace .settings-grid');
    if (!grid || byId('gstFullSettingsCard')) return;

    var card = document.createElement('div');
    card.id = 'gstFullSettingsCard';
    card.className = 'settings-card';
    card.style.gridColumn = '1 / -1';
    card.innerHTML =
      '<h3>🏛️ GST Tax Invoice Separate Profile, Default HSN/Unit, Bank Details &amp; Terms</h3>' +
      '<p class="hint">Ye saari details sirf <strong>GST Tax Invoice</strong> mode ke liye alag save hongi (Cash Memo profile alag rahega).</p>' +
      '<div class="two">' +
        '<div class="field"><label for="gsSupplierName">Supplier / Company Name</label><input id="gsSupplierName" type="text" placeholder="BASTAWALA BEARING STORES"></div>' +
        '<div class="field"><label for="gsSupplierGstin">Supplier GSTIN</label><input id="gsSupplierGstin" type="text" placeholder="24EKZPB4257F1ZX" style="text-transform:uppercase"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsSupplierState">Supplier State</label><input id="gsSupplierState" type="text" placeholder="24 - Gujarat"></div>' +
        '<div class="field"><label for="gsSupplierPan">Supplier PAN (Optional)</label><input id="gsSupplierPan" type="text" placeholder="Auto from GSTIN / Optional" style="text-transform:uppercase"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsDefaultHsn">Default HSN / SAC Code (For Items)</label><input id="gsDefaultHsn" type="text" placeholder="84821090"></div>' +
        '<div class="field"><label for="gsDefaultUnit">Default Unit (For Items)</label><input id="gsDefaultUnit" type="text" placeholder="PCS / MT" style="text-transform:uppercase"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsSupplierCin">CIN No. (Optional)</label><input id="gsSupplierCin" type="text" placeholder="Optional"></div>' +
        '<div class="field"><label for="gsJurisdiction">Subject To / Jurisdiction</label><input id="gsJurisdiction" type="text" placeholder="Subject to Bhavnagar Jurisdiction"></div>' +
      '</div>' +
      '<div class="field"><label for="gsSupplierAddr">Registered &amp; Works Address + Mobile</label><textarea id="gsSupplierAddr" rows="2" placeholder="Shop No. 9, Taiba Residency, Alka Cinema Road, Vadva, Bhavnagar - 364001"></textarea></div>' +
      '<div class="section-title"><span>🏦 Bank Details (For GST Tax Invoice)</span></div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsBankName">Bank Name</label><input id="gsBankName" type="text" placeholder="KOTAK MAHINDRA BANK"></div>' +
        '<div class="field"><label for="gsBankBranch">Bank Branch</label><input id="gsBankBranch" type="text" placeholder="BHAVNAGAR MAIN"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsBankAc">Bank Account No.</label><input id="gsBankAc" type="text" placeholder="Account Number"></div>' +
        '<div class="field"><label for="gsBankIfsc">IFSC Code</label><input id="gsBankIfsc" type="text" placeholder="KKBK0000841" style="text-transform:uppercase"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gsCreditDays">Credit Days</label><input id="gsCreditDays" type="text" placeholder="0"></div>' +
        '<div class="field"><label for="gsPayTerms">Payment Terms</label><input id="gsPayTerms" type="text" placeholder="CASH / ADVANCE"></div>' +
      '</div>' +
      '<div class="field"><label for="gsTermsText">Terms &amp; Conditions (1 to 4 lines)</label><textarea id="gsTermsText" rows="3"></textarea></div>' +
      '<button type="button" class="btn btn-primary" id="saveGstFullSettingsBtn">💾 Save GST Tax Invoice Settings</button>';

    grid.appendChild(card);

    byId('gsSupplierName').value = gstCfg.supplierName || '';
    byId('gsSupplierGstin').value = gstCfg.supplierGstin || '';
    byId('gsSupplierState').value = gstCfg.supplierState || '24 - Gujarat';
    byId('gsSupplierPan').value = gstCfg.supplierPan || '';
    byId('gsDefaultHsn').value = gstCfg.defaultHsn || '84821090';
    byId('gsDefaultUnit').value = gstCfg.defaultUnit || 'PCS';
    byId('gsSupplierCin').value = gstCfg.supplierCin || '';
    byId('gsJurisdiction').value = gstCfg.jurisdiction || '';
    byId('gsSupplierAddr').value = gstCfg.supplierAddr || '';
    byId('gsBankName').value = gstCfg.bankName || '';
    byId('gsBankBranch').value = gstCfg.bankBranch || '';
    byId('gsBankAc').value = gstCfg.bankAcNo || '';
    byId('gsBankIfsc').value = gstCfg.bankIfsc || '';
    byId('gsCreditDays').value = gstCfg.creditDays || '0';
    byId('gsPayTerms').value = gstCfg.paymentTerms || '';
    byId('gsTermsText').value = gstCfg.termsText || '';

    byId('saveGstFullSettingsBtn').addEventListener('click', function () {
      gstCfg.supplierName = byId('gsSupplierName').value.trim();
      gstCfg.supplierGstin = byId('gsSupplierGstin').value.trim().toUpperCase();
      gstCfg.supplierState = byId('gsSupplierState').value.trim();
      gstCfg.supplierPan = byId('gsSupplierPan').value.trim().toUpperCase();
      gstCfg.defaultHsn = byId('gsDefaultHsn').value.trim() || '84821090';
      gstCfg.defaultUnit = byId('gsDefaultUnit').value.trim().toUpperCase() || 'PCS';
      gstCfg.supplierCin = byId('gsSupplierCin').value.trim().toUpperCase();
      gstCfg.jurisdiction = byId('gsJurisdiction').value.trim();
      gstCfg.supplierAddr = byId('gsSupplierAddr').value.trim();
      gstCfg.bankName = byId('gsBankName').value.trim();
      gstCfg.bankBranch = byId('gsBankBranch').value.trim();
      gstCfg.bankAcNo = byId('gsBankAc').value.trim();
      gstCfg.bankIfsc = byId('gsBankIfsc').value.trim().toUpperCase();
      gstCfg.creditDays = byId('gsCreditDays').value.trim();
      gstCfg.paymentTerms = byId('gsPayTerms').value.trim();
      gstCfg.termsText = byId('gsTermsText').value;
      saveGstCfg();
      if (window.__syncEditorDocModeUI) window.__syncEditorDocModeUI();
      if (window.__triggerMemoRender) window.__triggerMemoRender(false);
      alert('✅ GST Tax Invoice settings saved!');
    });
  }

  function amountInWordsSimple(num) {
    var val = Math.round(Number(num) || 0);
    if (!val) return 'Rupees Zero Only';
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function twoDigit(n) {
      if (n < 20) return ones[n];
      return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    }
    function threeDigit(n) {
      var h = Math.floor(n / 100);
      var rem = n % 100;
      return (h ? ones[h] + ' Hundred ' : '') + twoDigit(rem);
    }
    var parts = [];
    var crore = Math.floor(val / 10000000);
    val %= 10000000;
    var lakh = Math.floor(val / 100000);
    val %= 100000;
    var thousand = Math.floor(val / 1000);
    val %= 1000;
    if (crore) parts.push(threeDigit(crore).trim() + ' Crore');
    if (lakh) parts.push(threeDigit(lakh).trim() + ' Lakh');
    if (thousand) parts.push(threeDigit(thousand).trim() + ' Thousand');
    if (val) parts.push(threeDigit(val).trim());
    return 'Rupees ' + parts.join(' ').trim() + ' Only';
  }

  function generateQrImageForGst(textData, allowCustomQr) {
    if (allowCustomQr) {
      try {
        var customQr = localStorage.getItem('cashMemoStudio_CustomQr_v3');
        if (customQr) return customQr;
      } catch (e) {}
    }
    if (!textData || typeof window.qrcode !== 'function') return '';
    try {
      var qr = window.qrcode(0, 'L');
      qr.addData(textData);
      qr.make();
      var count = qr.getModuleCount();
      var scale = 6;
      var cvs = document.createElement('canvas');
      cvs.width = count * scale;
      cvs.height = count * scale;
      var ctx = cvs.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.fillStyle = '#081b33';
      for (var r = 0; r < count; r++) {
        for (var c = 0; c < count; c++) {
          if (qr.isDark(r, c)) ctx.fillRect(c * scale, r * scale, scale, scale);
        }
      }
      return cvs.toDataURL('image/png');
    } catch (e) {
      return '';
    }
  }

  window.__renderGstTaxInvoicePages = function (calc, memoNo) {
    var container = byId('pagesContainer');
    if (!container) return;

    var clientName = (byId('clientName') ? byId('clientName').value.trim() : '') || '—';
    var receiverAddr = (byId('location') ? byId('location').value.trim() : '') || '';
    var clientMob = (byId('clientMobile') ? byId('clientMobile').value.trim() : '') || '';
    var memoDate = byId('memoDate') ? byId('memoDate').value : '';

    var supName = gstCfg.supplierName || (byId('navBusinessTitle') ? byId('navBusinessTitle').textContent : 'YOUR COMPANY NAME');
    var supAddr = gstCfg.supplierAddr || (byId('navBusinessSub') ? byId('navBusinessSub').textContent : '');
    var supGstin = gstCfg.supplierGstin || '—';
    var supState = gstCfg.supplierState || '24 - Gujarat';
    var supPan = gstCfg.supplierPan || extractPanFromGstin(gstCfg.supplierGstin);
    var supCin = gstCfg.supplierCin || '';

    var buyerGstinVal = (gstBillMeta.buyerGstin || '').trim();
    var buyerPanVal = (gstBillMeta.buyerPan || '').trim() || extractPanFromGstin(buyerGstinVal);
    var buyerStateVal = (gstBillMeta.buyerState || '').trim() || extractStateFromGstin(buyerGstinVal) || supState;

    var defaultHsn = gstCfg.defaultHsn || '84821090';
    var defaultUnit = gstCfg.defaultUnit || 'PCS';

    var activeItems = calc.activeItems || [];
    var totalQty = 0;
    var itemsRowsHtml = activeItems.map(function (it, idx) {
      var q = Number(it.qty) || 0;
      var r = Number(it.rate) || 0;
      var amt = q * r;
      totalQty += q;
      var itemUnit = (it.unit && String(it.unit).trim()) ? String(it.unit).trim().toUpperCase() : defaultUnit;
      var itemHsn = (it.hsn && String(it.hsn).trim()) ? String(it.hsn).trim() : defaultHsn;
      return '<tr class="gst-item-row">' +
        '<td style="text-align:center">' + (idx + 1) + '</td>' +
        '<td><strong>' + esc(it.description || '') + '</strong></td>' +
        '<td style="text-align:center">' + esc(itemUnit) + '</td>' +
        '<td style="text-align:center">' + esc(itemHsn) + '</td>' +
        '<td style="text-align:right">' + fmtNum(q, 3) + '</td>' +
        '<td style="text-align:right">' + fmtNum(r, 2) + '</td>' +
        '<td style="text-align:right">' + fmtNum(amt, 2) + '</td>' +
      '</tr>';
    }).join('');

    var fillerCount = Math.max(0, 12 - activeItems.length);
    var fillerHtml = '';
    for (var f = 0; f < fillerCount; f++) {
      fillerHtml += '<tr class="gst-filler-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
    }

    var taxable = calc.taxableAmount || 0;
    var freight = calc.freightVal || 0;
    var discount = calc.appliedDiscount || 0;
    var ratePct = Number(gstBillMeta.gstRate || 18);
    var isIgst = (gstBillMeta.taxMode === 'igst');
    var taxAmt = taxable * (ratePct / 100);
    var halfTax = taxAmt / 2;
    var subTotalWithTax = taxable + taxAmt;
    var roundedBill = Math.round(subTotalWithTax);
    var roundOff = roundedBill - subTotalWithTax;

    var taxRowsHtml = '';
    if (isIgst) {
      taxRowsHtml += '<div class="gst-tax-row"><span>IGST Amount ' + fmtNum(ratePct, 2) + ' %</span><span>' + fmtNum(taxAmt, 2) + '</span></div>';
    } else {
      taxRowsHtml += '<div class="gst-tax-row"><span>CGST Amount ' + fmtNum(ratePct / 2, 2) + ' %</span><span>' + fmtNum(halfTax, 2) + '</span></div>';
      taxRowsHtml += '<div class="gst-tax-row"><span>SGST Amount ' + fmtNum(ratePct / 2, 2) + ' %</span><span>' + fmtNum(halfTax, 2) + '</span></div>';
    }

    var termsLinesHtml = String(gstCfg.termsText || '')
      .split(/\r?\n/)
      .filter(Boolean)
      .map(function (ln) { return '<div>' + esc(ln) + '</div>'; })
      .join('');

    var savedUpi = '';
    var savedAcc = supName;
    try {
      var profRaw = localStorage.getItem('cashMemoStudio_BusinessProfile_v3');
      if (profRaw) {
        var profObj = JSON.parse(profRaw);
        savedUpi = (profObj.upiId || '').trim();
        if (profObj.accountName) savedAcc = profObj.accountName;
      }
    } catch (e) {}

    var verifyPayload = (gstBillMeta.irnNo ? ('IRN:' + gstBillMeta.irnNo + '|') : '') +
      'GSTIN:' + supGstin +
      '|INV:' + (memoNo || '') +
      '|DATE:' + (memoDate || '') +
      '|TOTAL:' + roundedBill.toFixed(2);
    var verifyQrUrl = generateQrImageForGst(verifyPayload, false);

    var payableAmt = calc.balanceDue != null ? Number(calc.balanceDue) : roundedBill;
    var lockAmtEl = byId('lockQrAmount');
    var overrideAmtEl = byId('qrAmountOverride');
    var upiParts = [
      'pa=' + encodeURIComponent(savedUpi),
      'pn=' + encodeURIComponent(savedAcc),
      'tn=' + encodeURIComponent((memoNo || 'GST').replace(/[^a-zA-Z0-9-]/g, '')),
      'cu=INR'
    ];
    if (lockAmtEl && lockAmtEl.checked) {
      var ovRaw = overrideAmtEl ? overrideAmtEl.value : '';
      var ovNum = ovRaw === '' ? payableAmt : Number(ovRaw);
      if (!Number.isFinite(ovNum) || ovNum < 0) ovNum = payableAmt;
      upiParts.push('am=' + ovNum.toFixed(2));
    }
    var upiString = savedUpi ? ('upi://pay?' + upiParts.join('&')) : '';
    var showPaymentQr = (calc.status !== 'paid') && Boolean(upiString || localStorage.getItem('cashMemoStudio_CustomQr_v3'));
    var paymentQrUrl = showPaymentQr ? generateQrImageForGst(upiString, true) : '';

    var savedSig = '';
    try {
      savedSig = localStorage.getItem('cashMemoStudio_Signature_v3') || '';
    } catch (e) {}

    var receiverAddressBlock = [receiverAddr, clientMob ? ('Mobile: ' + clientMob) : ''].filter(Boolean).join('\n');

    container.innerHTML =
      '<div class="sheet-scaler">' +
        '<section class="gst-sheet-box invoice-sheet">' +
          '<div class="gst-top-section">' +
            '<div class="gst-top-header">' +
              '<div class="gst-company-block">' +
                '<div class="gst-co-name">' + esc(supName) + '</div>' +
                '<div class="gst-co-addr">' + esc(supAddr) + '</div>' +
                (supGstin && supGstin !== '—' ? '<div class="gst-co-gst-line">GSTIN : ' + esc(supGstin) + '</div>' : '') +
              '</div>' +
              '<div class="gst-irn-box">' +
                '<div class="gst-irn-row"><div class="gst-irn-lbl">IRN No.</div><div class="gst-irn-hash">' + esc(gstBillMeta.irnNo || 'N/A (Regular B2B/B2C GST Invoice)') + '</div></div>' +
                '<div class="gst-irn-row"><div class="gst-irn-lbl">Ack. No.</div><div><strong>' + esc(gstBillMeta.ackNo || '—') + '</strong></div></div>' +
                '<div class="gst-irn-row"><div class="gst-irn-lbl">Ack. Date</div><div><strong>' + esc(gstBillMeta.ackDate || memoDate) + '</strong></div></div>' +
              '</div>' +
              '<div class="gst-qr-top-box">' +
                (verifyQrUrl
                  ? '<img src="' + verifyQrUrl + '" alt="e-Invoice Verification QR"><div style="font-size:7px;font-weight:800;color:#334155;margin-top:2px;letter-spacing:.3px">INVOICE QR</div>'
                  : '<div style="font-size:9px;font-weight:800;color:#081b33;padding:24px 4px">TAX INVOICE<br>' + esc(ratePct) + '% GST</div>') +
              '</div>' +
            '</div>' +
            '<div class="gst-title-bar">' +
              '<span class="gst-memo-type-lbl">' + esc(gstCfg.jurisdiction || 'GST Invoice') + '</span>' +
              '<span class="gst-title-main">Tax Invoice</span>' +
              '<span class="gst-copy-label">' + esc(gstBillMeta.copyLabel || 'Original For Recipient') + '</span>' +
            '</div>' +
            '<div class="gst-party-meta-grid">' +
              '<div class="gst-receiver-cell">' +
                '<div>' +
                  '<div class="gst-receiver-head">Details of Receiver (Billed To)</div>' +
                  '<div style="font-weight:800;font-size:11.5px;color:#081b33">' + esc(clientName.toUpperCase()) + '</div>' +
                  (receiverAddressBlock ? '<div class="gst-receiver-addr">' + esc(receiverAddressBlock) + '</div>' : '') +
                '</div>' +
                '<div class="gst-receiver-tax-ids">' +
                  '<div><strong>GSTIN :</strong> ' + esc(buyerGstinVal || 'Unregistered / Consumer') + '</div>' +
                  '<div><strong>STATE :</strong> ' + esc(buyerStateVal) + '</div>' +
                  (buyerPanVal ? '<div><strong>PAN :</strong> ' + esc(buyerPanVal) + '</div>' : '') +
                '</div>' +
              '</div>' +
              '<div class="gst-invoice-meta-cell">' +
                '<div class="gst-meta-line"><span>Invoice No</span><span>: ' + esc(memoNo) + '</span></div>' +
                '<div class="gst-meta-line"><span>Invoice Date</span><span>: ' + esc(memoDate) + '</span></div>' +
                '<div class="gst-meta-line"><span>Vehicle No</span><span>: ' + esc(gstBillMeta.vehicleNo || '—') + '</span></div>' +
                '<div class="gst-meta-line"><span>Transporter</span><span>: ' + esc(gstBillMeta.transporter || '—') + '</span></div>' +
                '<div class="gst-meta-line"><span>Broker Name</span><span>: ' + esc(gstBillMeta.brokerName || '—') + '</span></div>' +
                '<div class="gst-meta-line"><span>e-Way Bill No.</span><span>: ' + esc(gstBillMeta.ewayBillNo || '—') + '</span></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="gst-table-wrap">' +
            '<table class="gst-items-table">' +
              '<thead>' +
                '<tr>' +
                  '<th style="width:44px">Sr. No.</th>' +
                  '<th>Description of Goods &amp; Services</th>' +
                  '<th style="width:52px">Unit</th>' +
                  '<th style="width:78px">HSN / SAC</th>' +
                  '<th style="width:72px">Quantity</th>' +
                  '<th style="width:82px">Rate</th>' +
                  '<th style="width:94px">Amount</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                itemsRowsHtml +
                fillerHtml +
                '<tr class="gst-total-bar">' +
                  '<td colspan="4" style="text-align:right">Total</td>' +
                  '<td style="text-align:right">' + fmtNum(totalQty, 3) + '</td>' +
                  '<td></td>' +
                  '<td style="text-align:right">' + fmtNum(calc.itemsSubtotal || 0, 2) + '</td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +

          '<div class="gst-bottom-section">' +
            '<div class="gst-bottom-grid">' +
              '<div class="gst-bottom-left">' +
                '<div class="gst-sub-block">' +
                  '<div class="gst-block-head">Supplier Details</div>' +
                  '<div class="gst-kv-row"><span>GSTIN</span><span>: ' + esc(supGstin) + '</span></div>' +
                  '<div class="gst-kv-row"><span>State</span><span>: ' + esc(supState) + '</span></div>' +
                  (supPan ? '<div class="gst-kv-row"><span>PAN</span><span>: ' + esc(supPan) + '</span></div>' : '') +
                  (supCin ? '<div class="gst-kv-row"><span>CIN No.</span><span>: ' + esc(supCin) + '</span></div>' : '') +
                '</div>' +
                '<div class="gst-sub-block">' +
                  '<div class="gst-block-head">Bank Detail</div>' +
                  '<div class="gst-bank-qr-split">' +
                    '<div>' +
                      '<div class="gst-kv-row"><span>Bank Name</span><span>: ' + esc(gstCfg.bankName || '—') + '</span></div>' +
                      '<div class="gst-kv-row"><span>Bank Branch</span><span>: ' + esc(gstCfg.bankBranch || '—') + '</span></div>' +
                      '<div class="gst-kv-row"><span>Bank Ac No.</span><span>: ' + esc(gstCfg.bankAcNo || '—') + '</span></div>' +
                      '<div class="gst-kv-row"><span>IFSC Code</span><span>: ' + esc(gstCfg.bankIfsc || '—') + '</span></div>' +
                    '</div>' +
                    (paymentQrUrl
                      ? '<div class="gst-pay-qr-mini"><img src="' + paymentQrUrl + '" alt="UPI Scan to Pay"><div style="font-size:7.5px;font-weight:800;color:#081b33;margin-top:2px">Scan to Pay UPI</div></div>'
                      : (calc.status === 'paid'
                          ? '<div style="border:1.5px solid #16a34a;background:#dcfce7;color:#15803d;font-weight:800;font-size:10px;padding:6px 4px;border-radius:5px;text-align:center">PAID</div>'
                          : '<div></div>')) +
                  '</div>' +
                '</div>' +
                '<div class="gst-sub-block" style="font-weight:800">' +
                  'Bill Amount In Words : ' + esc(amountInWordsSimple(roundedBill)) +
                '</div>' +
                '<div class="gst-sub-block" style="display:flex;justify-content:space-between;font-weight:700">' +
                  '<span>Credit Days : ' + esc(gstCfg.creditDays || '0') + '</span>' +
                  '<span>Payment Terms : ' + esc(gstCfg.paymentTerms || '—') + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="gst-bottom-right">' +
                '<div>' +
                  '<div class="gst-tax-row"><span>Amount</span><span>' + fmtNum(calc.itemsSubtotal || 0, 2) + '</span></div>' +
                  '<div class="gst-tax-row"><span>Loading / Freight</span><span>' + fmtNum(freight, 2) + '</span></div>' +
                  (discount > 0 ? '<div class="gst-tax-row"><span>Discount (-)</span><span>-' + fmtNum(discount, 2) + '</span></div>' : '') +
                  '<div class="gst-tax-row"><span>Taxable Amount</span><span>' + fmtNum(taxable, 2) + '</span></div>' +
                  taxRowsHtml +
                  '<div class="gst-tax-row"><span>Sub Total</span><span>' + fmtNum(subTotalWithTax, 2) + '</span></div>' +
                  '<div class="gst-tax-row"><span>Round Off</span><span>' + fmtNum(roundOff, 2) + '</span></div>' +
                '</div>' +
                '<div class="gst-bill-final-row">' +
                  '<span>Bill Amount</span>' +
                  '<span>₹ ' + fmtNum(roundedBill, 2) + '</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-terms-sign-row">' +
              '<div class="gst-terms-box">' + termsLinesHtml + '</div>' +
              '<div class="gst-esign-box">' +
                '<div class="gst-esign-stamp">eSign</div>' +
                '<div style="font-size:8px;color:#475569;margin-top:4px">Verified GST Tax Invoice</div>' +
              '</div>' +
              '<div class="gst-auth-box">' +
                '<div style="font-weight:800;color:#081b33;font-size:9.5px">For ' + esc(gstCfg.signatoryFor || supName) + '</div>' +
                (savedSig ? '<img class="gst-auth-sig-img" src="' + savedSig + '" alt="Signature">' : '<div style="height:34px"></div>') +
                '<div style="font-weight:700;color:#334155">Authorised Signatory</div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-cert-bar">Certified that the particulars given above are true and correct.</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    if (typeof window.__applyGstDesignStyles === 'function' && window.__currentMemoDesignCfg) {
      window.__applyGstDesignStyles(window.__currentMemoDesignCfg);
    }
  };

  function initGstFullSystem() {
    loadGstCfg();
    buildGstEditorBox();
    buildGstSettingsCard();
    syncEditorInputsFromState();
    updateModeButtonsUI();
    if (window.__syncEditorDocModeUI) window.__syncEditorDocModeUI();
    if (window.__triggerMemoRender) window.__triggerMemoRender(false);
  }

  window.__applyGstDesignStyles = function (designCfg) {
    var box = document.querySelector('.gst-sheet-box');
    if (!box || !designCfg) return;
    box.classList.remove(
      'gst-design-corporate', 'gst-design-emerald', 'gst-design-gold', 'gst-design-minimal',
      'gst-head-center', 'gst-head-left',
      'gst-font-sans', 'gst-font-serif', 'gst-font-mono'
    );
    var styleMap = {
      'ribbon': 'gst-design-corporate',
      'clean': 'gst-design-emerald',
      'banner': 'gst-design-gold',
      'minimal': 'gst-design-minimal',
      'classic-frame': 'gst-design-corporate'
    };
    box.classList.add(styleMap[designCfg.headerStyle] || 'gst-design-corporate');
    box.classList.add(designCfg.headerAlign === 'left' ? 'gst-head-left' : 'gst-head-center');

    var fontMap = {
      'modern': 'gst-font-sans',
      'classic': 'gst-font-serif',
      'editorial': 'gst-font-serif',
      'industrial': 'gst-font-mono',
      'geometric': 'gst-font-sans'
    };
    box.classList.add(fontMap[designCfg.fontFamily] || 'gst-font-sans');

    if (designCfg.primaryColor) box.style.setProperty('--g-primary', designCfg.primaryColor);
    if (designCfg.accentColor) box.style.setProperty('--g-accent', designCfg.accentColor);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGstFullSystem);
  } else {
    initGstFullSystem();
  }
})();
