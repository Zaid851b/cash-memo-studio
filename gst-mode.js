/* ==========================================================================
   CASH MEMO STUDIO — COMPLETE GST TAX INVOICE MODE & SEPARATE SETTINGS
   ========================================================================== */
(function () {
  'use strict';

  var GST_PROFILE_KEY = 'cashMemoStudio_GstProfile_v1';
  var DOC_MODE_KEY = 'cashMemoStudio_DocMode_v1';

  var defaultGstProfile = {
    gstShopName: '',
    gstShopSub: '',
    gstDocTitle: 'TAX INVOICE',
    gstin: '',
    stateName: 'GUJARAT (24)',
    jurisdiction: 'Subject to Bhavnagar Jurisdiction',
    copyLabel: 'ORIGINAL FOR RECIPIENT',
    defaultGstRate: '18',
    gstTaxType: 'cgst_sgst',
    bankName: '',
    bankAccountNo: '',
    bankIfsc: '',
    bankBranch: '',
    gstSignSub: '',
    gstFooterText: 'Certified that the particulars given above are true and correct.'
  };

  var gstProfile = Object.assign({}, defaultGstProfile);
  var currentDocMode = 'cash_memo';
  var gstState = {
    buyerGstin: '',
    placeOfSupply: '',
    gstRate: '18',
    copyType: 'ORIGINAL FOR RECIPIENT',
    hsnDefault: ''
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function loadGstData() {
    try {
      var raw = localStorage.getItem(GST_PROFILE_KEY);
      if (raw) gstProfile = Object.assign({}, defaultGstProfile, JSON.parse(raw));
      var modeRaw = localStorage.getItem(DOC_MODE_KEY);
      if (modeRaw === 'gst' || modeRaw === 'cash_memo') currentDocMode = modeRaw;
    } catch (e) {}
    gstState.gstRate = gstProfile.defaultGstRate || '18';
    gstState.copyType = gstProfile.copyLabel || 'ORIGINAL FOR RECIPIENT';
  }

  function saveGstProfile() {
    try {
      localStorage.setItem(GST_PROFILE_KEY, JSON.stringify(gstProfile));
      localStorage.setItem(DOC_MODE_KEY, currentDocMode);
    } catch (e) {}
  }

  function injectEditorGstControls() {
    var panel = byId('editorControlsPanel');
    if (!panel || byId('docModeSwitcherBar')) return;

    var bar = document.createElement('div');
    bar.id = 'docModeSwitcherBar';
    bar.className = 'doc-mode-bar';
    bar.innerHTML =
      '<button type="button" class="doc-mode-btn active" data-doc-mode="cash_memo">🧾 Cash Memo</button>' +
      '<button type="button" class="doc-mode-btn" data-doc-mode="gst">🧾 GST Tax Invoice</button>';

    var headingRow = panel.querySelector('h2');
    if (headingRow && headingRow.parentElement) {
      headingRow.parentElement.parentElement.insertBefore(bar, headingRow.parentElement);
    } else {
      panel.insertBefore(bar, panel.firstChild);
    }

    var gstBox = document.createElement('div');
    gstBox.id = 'gstEditorExtraBox';
    gstBox.className = 'gst-extra-box';
    gstBox.hidden = true;
    gstBox.innerHTML =
      '<div class="section-title" style="margin-bottom:8px;color:#065f46"><span>🧾 GST Invoice Details</span><span class="badge-pill saved">GST MODE</span></div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstBuyerGstin">Buyer GSTIN</label><input id="gstBuyerGstin" type="text" placeholder="e.g. 24ABCDE1234F1Z5" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="gstPlaceOfSupply">Place of Supply</label><input id="gstPlaceOfSupply" type="text" placeholder="e.g. Gujarat (24)"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="gstTaxRateSelect">GST Tax Slab (%)</label>' +
          '<select id="gstTaxRateSelect">' +
            '<option value="0">0% (Exempt)</option>' +
            '<option value="5">5% GST</option>' +
            '<option value="12">12% GST</option>' +
            '<option value="18" selected>18% GST</option>' +
            '<option value="28">28% GST</option>' +
          '</select>' +
        '</div>' +
        '<div class="field"><label for="gstCopySelect">Copy Label</label>' +
          '<select id="gstCopySelect">' +
            '<option value="ORIGINAL FOR RECIPIENT">ORIGINAL FOR RECIPIENT</option>' +
            '<option value="DUPLICATE FOR TRANSPORTER">DUPLICATE FOR TRANSPORTER</option>' +
            '<option value="TRIPLICATE FOR SUPPLIER">TRIPLICATE FOR SUPPLIER</option>' +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div class="field"><label for="gstDefaultHsn">Default HSN / SAC Code (Optional)</label><input id="gstDefaultHsn" type="text" placeholder="e.g. 8482"></div>';

    var groups = panel.querySelectorAll('.editor-card-group');
    if (groups.length > 0) {
      groups[0].parentElement.insertBefore(gstBox, groups[0].nextSibling);
    }

    bar.querySelectorAll('.doc-mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setDocMode(btn.getAttribute('data-doc-mode'));
      });
    });

    ['gstBuyerGstin', 'gstPlaceOfSupply', 'gstDefaultHsn'].forEach(function (id) {
      var el = byId(id);
      if (el) {
        el.addEventListener('input', function () {
          gstState.buyerGstin = (byId('gstBuyerGstin').value || '').trim().toUpperCase();
          gstState.placeOfSupply = (byId('gstPlaceOfSupply').value || '').trim();
          gstState.hsnDefault = (byId('gstDefaultHsn').value || '').trim();
          renderGstSheetOverlays();
        });
      }
    });

    ['gstTaxRateSelect', 'gstCopySelect'].forEach(function (id) {
      var el = byId(id);
      if (el) {
        el.addEventListener('change', function () {
          gstState.gstRate = byId('gstTaxRateSelect').value || '18';
          gstState.copyType = byId('gstCopySelect').value || 'ORIGINAL FOR RECIPIENT';
          renderGstSheetOverlays();
        });
      }
    });
  }

  function injectGstSettingsCard() {
    var grid = document.querySelector('#settingsWorkspace .settings-grid');
    if (!grid || byId('gstSeparateSettingsCard')) return;

    var card = document.createElement('div');
    card.id = 'gstSeparateSettingsCard';
    card.className = 'settings-card gst-settings-card';
    card.innerHTML =
      '<h3>🧾 Separate GST Header, Jurisdiction, Bank Details &amp; Footer</h3>' +
      '<p class="hint">Ye settings sirf <strong>GST Tax Invoice</strong> mode ke liye alag save hongi—aapke Cash Memo ki settings bilkul alag rahengi.</p>' +
      '<div class="two">' +
        '<div class="field"><label for="setGstShopName">GST Business Name (Header)</label><input id="setGstShopName" type="text" placeholder="Same as Shop or GST Registered Name"></div>' +
        '<div class="field"><label for="setGstGstin">Your GSTIN Number</label><input id="setGstGstin" type="text" placeholder="e.g. 24AABCB1234C1Z2" style="text-transform:uppercase"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="setGstShopSub">GST Sub-Header (Address / Phone)</label><input id="setGstShopSub" type="text" placeholder="Address, City, Contact"></div>' +
        '<div class="field"><label for="setGstJurisdiction">Subject To / Jurisdiction</label><input id="setGstJurisdiction" type="text" placeholder="Subject to Bhavnagar Jurisdiction"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="setGstCopyLabel">Default Copy Label</label><input id="setGstCopyLabel" type="text" placeholder="ORIGINAL FOR RECIPIENT"></div>' +
        '<div class="field"><label for="setGstTaxType">CGST+SGST / IGST</label>' +
          '<select id="setGstTaxType">' +
            '<option value="cgst_sgst">CGST + SGST (Intra-State)</option>' +
            '<option value="igst">IGST (Inter-State)</option>' +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div class="section-title" style="margin-top:10px"><span>🏦 Bank Details (For GST Memo Footer)</span></div>' +
      '<div class="two">' +
        '<div class="field"><label for="setBankName">Bank Name</label><input id="setBankName" type="text" placeholder="e.g. Kotak Mahindra Bank"></div>' +
        '<div class="field"><label for="setBankAccNo">Account Number</label><input id="setBankAccNo" type="text" placeholder="e.g. 123456789012"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="setBankIfsc">IFSC Code</label><input id="setBankIfsc" type="text" placeholder="e.g. KKBK0000123" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="setBankBranch">Branch</label><input id="setBankBranch" type="text" placeholder="e.g. Bhavnagar Main"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="field"><label for="setGstSignSub">GST Signatory Sub-Label</label><input id="setGstSignSub" type="text" placeholder="For, GST Business Name"></div>' +
        '<div class="field"><label for="setGstFooter">GST Footer Declaration</label><input id="setGstFooter" type="text" placeholder="Certified that particulars given above are true."></div>' +
      '</div>' +
      '<button type="button" class="btn btn-primary" id="saveGstProfileBtn" style="background:linear-gradient(135deg,#064e3b,#059669)">💾 Save Separate GST Settings</button>';

    grid.appendChild(card);
    populateGstSettingsInputs();

    byId('saveGstProfileBtn').addEventListener('click', function () {
      gstProfile.gstShopName = (byId('setGstShopName').value || '').trim();
      gstProfile.gstin = (byId('setGstGstin').value || '').trim().toUpperCase();
      gstProfile.gstShopSub = (byId('setGstShopSub').value || '').trim();
      gstProfile.jurisdiction = (byId('setGstJurisdiction').value || '').trim();
      gstProfile.copyLabel = (byId('setGstCopyLabel').value || '').trim() || 'ORIGINAL FOR RECIPIENT';
      gstProfile.gstTaxType = byId('setGstTaxType').value || 'cgst_sgst';
      gstProfile.bankName = (byId('setBankName').value || '').trim();
      gstProfile.bankAccountNo = (byId('setBankAccNo').value || '').trim();
      gstProfile.bankIfsc = (byId('setBankIfsc').value || '').trim().toUpperCase();
      gstProfile.bankBranch = (byId('setBankBranch').value || '').trim();
      gstProfile.gstSignSub = (byId('setGstSignSub').value || '').trim();
      gstProfile.gstFooterText = (byId('setGstFooter').value || '').trim() || defaultGstProfile.gstFooterText;

      if (!gstState.copyType) gstState.copyType = gstProfile.copyLabel;
      saveGstProfile();
      renderGstSheetOverlays();
      alert('✅ Separate GST Header, Jurisdiction, Bank & Footer settings saved!');
    });
  }

  function populateGstSettingsInputs() {
    if (!byId('setGstShopName')) return;
    byId('setGstShopName').value = gstProfile.gstShopName || '';
    byId('setGstGstin').value = gstProfile.gstin || '';
    byId('setGstShopSub').value = gstProfile.gstShopSub || '';
    byId('setGstJurisdiction').value = gstProfile.jurisdiction || '';
    byId('setGstCopyLabel').value = gstProfile.copyLabel || 'ORIGINAL FOR RECIPIENT';
    byId('setGstTaxType').value = gstProfile.gstTaxType || 'cgst_sgst';
    byId('setBankName').value = gstProfile.bankName || '';
    byId('setBankAccNo').value = gstProfile.bankAccountNo || '';
    byId('setBankIfsc').value = gstProfile.bankIfsc || '';
    byId('setBankBranch').value = gstProfile.bankBranch || '';
    byId('setGstSignSub').value = gstProfile.gstSignSub || '';
    byId('setGstFooter').value = gstProfile.gstFooterText || defaultGstProfile.gstFooterText;

    if (byId('gstCopySelect')) byId('gstCopySelect').value = gstState.copyType || gstProfile.copyLabel || 'ORIGINAL FOR RECIPIENT';
    if (byId('gstTaxRateSelect')) byId('gstTaxRateSelect').value = gstState.gstRate || gstProfile.defaultGstRate || '18';
  }

  function setDocMode(mode) {
    currentDocMode = mode === 'gst' ? 'gst' : 'cash_memo';
    saveGstProfile();

    document.querySelectorAll('.doc-mode-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-doc-mode') === currentDocMode);
    });

    var gstBox = byId('gstEditorExtraBox');
    if (gstBox) gstBox.hidden = (currentDocMode !== 'gst');

    renderGstSheetOverlays();
  }

  function renderGstSheetOverlays() {
    var sheets = document.querySelectorAll('.invoice-sheet');
    var isGst = currentDocMode === 'gst';

    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      sh.classList.toggle('gst-active-sheet', isGst);
      var content = sh.querySelector('.invoice-content');
      if (!content) continue;

      var existingGstStrip = content.querySelector('.gst-top-strip');
      var existingPartyGst = content.querySelector('.gst-party-meta');
      var existingBankBox = content.querySelector('.gst-bank-box');
      var existingJur = content.querySelector('.gst-jurisdiction-line');

      if (!isGst) {
        if (existingGstStrip) existingGstStrip.remove();
        if (existingPartyGst) existingPartyGst.remove();
        if (existingBankBox) existingBankBox.remove();
        if (existingJur) existingJur.remove();
        var payBoxRestore = content.querySelector('.payment');
        if (payBoxRestore) payBoxRestore.style.display = '';
        continue;
      }

      var brandEl = content.querySelector('.brand');
      var subEl = content.querySelector('.brand-sub');
      var docTitleEl = content.querySelector('.subtitle');
      if (brandEl && gstProfile.gstShopName) brandEl.textContent = gstProfile.gstShopName.toUpperCase();
      if (subEl && gstProfile.gstShopSub) subEl.textContent = gstProfile.gstShopSub.toUpperCase();
      if (docTitleEl) docTitleEl.textContent = (gstProfile.gstDocTitle || 'TAX INVOICE').toUpperCase();

      if (!existingGstStrip) {
        existingGstStrip = document.createElement('div');
        existingGstStrip.className = 'gst-top-strip';
        content.insertBefore(existingGstStrip, content.firstChild);
      }
      var sellerGstinText = gstProfile.gstin ? ('GSTIN: ' + escHtml(gstProfile.gstin)) : 'GSTIN: NOT SET (ADD IN SETTINGS)';
      existingGstStrip.innerHTML =
        '<span>' + sellerGstinText + '</span>' +
        '<span class="gst-copy-tag">' + escHtml(gstState.copyType || gstProfile.copyLabel || 'ORIGINAL FOR RECIPIENT') + '</span>';

      var custDiv = content.querySelector('.info-card .customer');
      if (custDiv) {
        if (!existingPartyGst) {
          existingPartyGst = document.createElement('div');
          existingPartyGst.className = 'gst-party-meta';
          custDiv.appendChild(existingPartyGst);
        }
        var bGstin = gstState.buyerGstin || 'URD / UNREGISTERED';
        var pos = gstState.placeOfSupply || gstProfile.stateName || '—';
        var hsnLbl = gstState.hsnDefault ? (' • HSN: ' + escHtml(gstState.hsnDefault)) : '';
        existingPartyGst.textContent = 'Buyer GSTIN: ' + bGstin + ' • POS: ' + pos + hsnLbl;
      }

      var metaBox = content.querySelector('.info-card .meta-box');
      if (metaBox && gstProfile.jurisdiction) {
        if (!existingJur) {
          existingJur = document.createElement('div');
          existingJur.className = 'gst-jurisdiction-line';
          metaBox.appendChild(existingJur);
        }
        existingJur.textContent = gstProfile.jurisdiction;
      }

      var payBox = content.querySelector('.payment');
      if (payBox) payBox.style.display = 'none';

      if (!existingBankBox) {
        existingBankBox = document.createElement('div');
        existingBankBox.className = 'gst-bank-box';
        content.appendChild(existingBankBox);
      }
      var ratePct = Number(gstState.gstRate || gstProfile.defaultGstRate || 18);
      var taxSummaryText = gstProfile.gstTaxType === 'igst'
        ? ('IGST @ ' + ratePct + '%')
        : ('CGST @ ' + (ratePct / 2) + '% + SGST @ ' + (ratePct / 2) + '%');

      existingBankBox.innerHTML =
        '<div class="gst-bank-title">🏦 Bank Details &amp; Tax Slab (' + escHtml(taxSummaryText) + ')</div>' +
        '<div class="gst-bank-row"><span><strong>Bank:</strong> ' + escHtml(gstProfile.bankName || '—') + '</span><span><strong>A/C:</strong> ' + escHtml(gstProfile.bankAccountNo || '—') + '</span></div>' +
        '<div class="gst-bank-row"><span><strong>IFSC:</strong> ' + escHtml(gstProfile.bankIfsc || '—') + '</span><span><strong>Branch:</strong> ' + escHtml(gstProfile.bankBranch || '—') + '</span></div>';

      var signSubEl = content.querySelector('.signature .sign-sub');
      var footerEl = content.querySelector('.footer');
      if (signSubEl && gstProfile.gstSignSub) signSubEl.textContent = gstProfile.gstSignSub;
      if (footerEl && gstProfile.gstFooterText) footerEl.textContent = gstProfile.gstFooterText;
    }
  }

  function initGstMode() {
    loadGstData();
    injectEditorGstControls();
    injectGstSettingsCard();
    setDocMode(currentDocMode);

    var pagesContainer = byId('pagesContainer');
    if (pagesContainer && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        renderGstSheetOverlays();
      });
      obs.observe(pagesContainer, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGstMode);
  } else {
    initGstMode();
  }
})();
