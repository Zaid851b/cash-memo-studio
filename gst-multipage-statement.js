/* ==========================================================================
   CASH MEMO STUDIO — MULTI-PAGE GST, PARTY LEDGER STATEMENT & QUOTATION MODE
   (gst-multipage-statement.js — File #22)
   ========================================================================== */
(function () {
  'use strict';

  var QUOTE_META_KEY = 'cashMemoStudio_QuotationMeta_v1';
  var quoteMeta = {
    validityDays: '15 Days',
    quoteNote: 'Prices subject to change after validity period. Taxes extra as applicable.'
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

  function loadQuoteMeta() {
    try {
      var raw = localStorage.getItem(QUOTE_META_KEY);
      if (raw) quoteMeta = Object.assign({}, quoteMeta, JSON.parse(raw));
    } catch (e) {}
  }

  function saveQuoteMeta() {
    try {
      localStorage.setItem(QUOTE_META_KEY, JSON.stringify(quoteMeta));
    } catch (e) {}
  }

  function getSavedMemosMap() {
    try {
      var raw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}');
      return raw && raw.memos ? raw.memos : (raw || {});
    } catch (e) {
      return {};
    }
  }

  /* 1. QUOTATION / PROFORMA MODE SUPPORT */
  function upgradeModeBarWithQuotation() {
    var bar = byId('docModeSwitcherBar');
    if (!bar || byId('quoteModeBtn')) return;
    bar.style.gridTemplateColumns = '1fr 1fr 1fr';
    var qBtn = document.createElement('button');
    qBtn.type = 'button';
    qBtn.id = 'quoteModeBtn';
    qBtn.className = 'doc-mode-btn';
    qBtn.setAttribute('data-doc-mode', 'quotation');
    qBtn.textContent = '📋 Quotation';
    bar.appendChild(qBtn);

    var extraBox = document.createElement('div');
    extraBox.id = 'quoteEditorExtraBox';
    extraBox.className = 'gst-extra-box';
    extraBox.hidden = true;
    extraBox.innerHTML =
      '<div class="section-title" style="margin-bottom:8px"><span>📋 Quotation / Estimate Settings</span><span class="badge-pill">QUOTE MODE</span></div>' +
      '<div class="field"><label for="quoteValidityInp">Quote Validity</label><input id="quoteValidityInp" type="text" placeholder="e.g. 15 Days / 30 Days"></div>' +
      '<div class="field"><label for="quoteRemarksInp">Quotation Remarks / Terms</label><input id="quoteRemarksInp" type="text" placeholder="Delivery & validity terms"></div>';

    var gstBox = byId('gstEditorExtraBox');
    if (gstBox && gstBox.parentNode) {
      gstBox.parentNode.insertBefore(extraBox, gstBox.nextSibling);
    }

    if (byId('quoteValidityInp')) {
      byId('quoteValidityInp').value = quoteMeta.validityDays || '15 Days';
      byId('quoteValidityInp').addEventListener('input', function () {
        quoteMeta.validityDays = this.value;
        saveQuoteMeta();
        if (window.__triggerMemoRender) window.__triggerMemoRender(true);
      });
    }
    if (byId('quoteRemarksInp')) {
      byId('quoteRemarksInp').value = quoteMeta.quoteNote || '';
      byId('quoteRemarksInp').addEventListener('input', function () {
        quoteMeta.quoteNote = this.value;
        saveQuoteMeta();
        if (window.__triggerMemoRender) window.__triggerMemoRender(true);
      });
    }

    function syncQuoteUi() {
      var isQuote = (window.__currentDocMode === 'quotation');
      if (byId('quoteEditorExtraBox')) byId('quoteEditorExtraBox').hidden = !isQuote;
      qBtn.classList.toggle('active', isQuote);
      if (isQuote && byId('editorMainHeading')) {
        byId('editorMainHeading').textContent = 'New Quotation / Estimate';
      }
      var stageTitle = document.querySelector('.preview-stage-bar span:first-child');
      if (stageTitle && isQuote) {
        stageTitle.textContent = '📋 Live Quotation Preview';
      }
    }

    qBtn.addEventListener('click', function () {
      window.__currentDocMode = 'quotation';
      try { localStorage.setItem('cashMemoStudio_DocMode_v1', 'quotation'); } catch (e) {}
      document.querySelectorAll('.doc-mode-btn').forEach(function (b) {
        b.classList.toggle('active', b === qBtn);
      });
      if (byId('gstEditorExtraBox')) byId('gstEditorExtraBox').hidden = true;
      syncQuoteUi();
      if (byId('memoNo') && (!byId('memoNo').value.trim() || /^MEMO-|^GST-/i.test(byId('memoNo').value.trim()))) {
        byId('memoNo').value = 'QUO-' + new Date().getFullYear() + '-01';
      }
      if (window.__triggerMemoRender) window.__triggerMemoRender(false);
    });

    // Hook into existing mode buttons so switching back to Cash Memo or GST hides Quotation box
    bar.querySelectorAll('.doc-mode-btn:not(#quoteModeBtn)').forEach(function (otherBtn) {
      otherBtn.addEventListener('click', function () {
        setTimeout(syncQuoteUi, 10);
      });
    });

    var origRender = window.__triggerMemoRender;
    if (typeof origRender === 'function' && !window.__quoteRenderWrapped) {
      window.__quoteRenderWrapped = true;
      window.__triggerMemoRender = function (triggerSave) {
        if (window.__currentDocMode === 'quotation') {
          renderQuotationSheet(triggerSave);
          return;
        }
        return origRender(triggerSave);
      };
    }
  }

  function renderQuotationSheet(triggerSave) {
    var container = byId('pagesContainer');
    if (!container) return;
    var shopName = (byId('navBusinessTitle') ? byId('navBusinessTitle').textContent : 'YOUR BUSINESS NAME');
    var shopSub = (byId('navBusinessSub') ? byId('navBusinessSub').textContent : '');
    var memoNo = (byId('memoNo') ? byId('memoNo').value.trim() : '') || 'QUO-01';
    var memoDate = (byId('memoDate') ? byId('memoDate').value.trim() : '');
    var clientName = (byId('clientName') ? byId('clientName').value.trim() : '');
    var clientLoc = (byId('location') ? byId('location').value.trim() : '');
    var clientMob = (byId('clientMobile') ? byId('clientMobile').value.trim() : '');

    var rows = [];
    var subtotal = 0;
    document.querySelectorAll('#itemEditors .item-editor').forEach(function (row, idx) {
      var desc = (row.querySelector('input[data-f="description"]') ? row.querySelector('input[data-f="description"]').value : '').trim();
      var qty = Number(row.querySelector('input[data-f="qty"]') ? row.querySelector('input[data-f="qty"]').value : 0) || 0;
      var rate = Number(row.querySelector('input[data-f="rate"]') ? row.querySelector('input[data-f="rate"]').value : 0) || 0;
      if (!desc && !rate) return;
      var amt = qty * rate;
      subtotal += amt;
      rows.push(
        '<tr class="gst-item-row">' +
          '<td style="text-align:center">' + (rows.length + 1) + '</td>' +
          '<td><strong>' + esc(desc) + '</strong></td>' +
          '<td style="text-align:right">' + fmtNum(qty, 2) + '</td>' +
          '<td style="text-align:right">₹ ' + fmtNum(rate, 2) + '</td>' +
          '<td style="text-align:right">₹ ' + fmtNum(amt, 2) + '</td>' +
        '</tr>'
      );
    });

    var freight = Number(byId('freightCharge') ? byId('freightCharge').value : 0) || 0;
    var disc = Number(byId('discountAmount') ? byId('discountAmount').value : 0) || 0;
    var grandTotal = Math.max(0, subtotal + freight - disc);

    if (byId('itemCountBadge')) {
      byId('itemCountBadge').textContent = rows.length + ' Item' + (rows.length === 1 ? '' : 's') + ' • Quotation';
    }

    container.innerHTML =
      '<div class="sheet-scaler">' +
        '<section class="gst-sheet-box invoice-sheet">' +
          '<div class="gst-top-section">' +
            '<div class="gst-top-header">' +
              '<div class="gst-company-block">' +
                '<div class="gst-co-name">' + esc(shopName) + '</div>' +
                '<div class="gst-co-addr">' + esc(shopSub) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-title-bar">' +
              '<span class="gst-memo-type-lbl">Validity: ' + esc(quoteMeta.validityDays || '15 Days') + '</span>' +
              '<span class="gst-title-main">QUOTATION / ESTIMATE</span>' +
              '<span class="gst-copy-label">Valid Offer</span>' +
            '</div>' +
            '<div class="gst-party-meta-grid">' +
              '<div class="gst-receiver-cell">' +
                '<div class="gst-receiver-head">Prepared For (Party Details)</div>' +
                '<div style="font-weight:800;font-size:12px">' + esc(clientName.toUpperCase()) + '</div>' +
                '<div class="gst-receiver-addr">' + esc([clientLoc, clientMob ? ('Mobile: ' + clientMob) : ''].filter(Boolean).join('\n')) + '</div>' +
              '</div>' +
              '<div class="gst-invoice-meta-cell">' +
                '<div class="gst-meta-line"><span>Quotation No</span><span>: ' + esc(memoNo) + '</span></div>' +
                '<div class="gst-meta-line"><span>Date</span><span>: ' + esc(memoDate) + '</span></div>' +
                '<div class="gst-meta-line"><span>Valid For</span><span>: ' + esc(quoteMeta.validityDays || '15 Days') + '</span></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="gst-table-wrap">' +
            '<table class="gst-items-table">' +
              '<thead><tr><th style="width:48px">Sr.</th><th>Item / Description</th><th style="width:80px">Qty</th><th style="width:105px">Rate</th><th style="width:115px">Amount</th></tr></thead>' +
              '<tbody>' +
                rows.join('') +
                '<tr class="gst-total-bar"><td colspan="4" style="text-align:right">Estimated Total</td><td style="text-align:right">₹ ' + fmtNum(grandTotal, 2) + '</td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<div class="gst-bottom-section" style="padding-top:8px">' +
            '<div style="border:1.5px solid #1e293b;padding:8px;font-size:10px;line-height:1.4">' +
              '<strong>Notes &amp; Validity:</strong> ' + esc(quoteMeta.quoteNote || '') +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    window.dispatchEvent(new Event('resize'));
    if (triggerSave && typeof window.__triggerMemoRender === 'function') {
      // already updated preview
    }
  }

  /* 2. PARTY LEDGER STATEMENT VIEW (Party-Wise Account Statement) */
  function openPartyStatementModal(partyNameFilter) {
    var modal = byId('proPartyStatementModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proPartyStatementModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card" style="max-width:640px">' +
          '<div class="pro-modal-head">' +
            '<h3>📒 Party Ledger Statement</h3>' +
            '<button type="button" class="modal-close" id="closePartyStmtBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body" id="partyStmtBody"></div>' +
        '</div>';
      document.body.appendChild(modal);
      byId('closePartyStmtBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
    }

    var memos = Object.values(getSavedMemosMap()).filter(function (m) { return m && m.memoNo; });
    var parties = {};
    memos.forEach(function (m) {
      var pName = String(m.clientName || '').trim() || 'Walk-in Client';
      var key = pName.toUpperCase();
      if (!parties[key]) parties[key] = { name: pName, bills: [], billed: 0, paid: 0, due: 0 };
      var net = Number(m.netTotal || 0);
      var rec = m.paymentStatus === 'paid' ? net : (m.paymentStatus === 'partial' ? Math.max(0, Number(m.advanceAmount || 0)) : 0);
      var due = Math.max(0, net - rec);
      parties[key].bills.push(m);
      parties[key].billed += net;
      parties[key].paid += rec;
      parties[key].due += due;
    });

    var partyKeys = Object.keys(parties).sort();
    var selectedKey = partyNameFilter ? String(partyNameFilter).trim().toUpperCase() : (partyKeys[0] || '');
    if (selectedKey && !parties[selectedKey] && partyKeys.length) selectedKey = partyKeys[0];

    function renderStatementFor(k) {
      var p = parties[k];
      var bodyEl = byId('partyStmtBody');
      if (!bodyEl) return;
      if (!p) {
        bodyEl.innerHTML = '<div class="saved-empty">Koi party bill record nahi mila.</div>';
        return;
      }

      var optionsHtml = partyKeys.map(function (pk) {
        return '<option value="' + esc(pk) + '"' + (pk === k ? ' selected' : '') + '>' + esc(parties[pk].name) + '</option>';
      }).join('');

      var rowsHtml = p.bills.map(function (b) {
        return '<tr>' +
          '<td><strong>' + esc(b.memoNo) + '</strong></td>' +
          '<td>' + esc(b.memoDate || '') + '</td>' +
          '<td>' + esc((b.paymentStatus || 'none').toUpperCase()) + '</td>' +
          '<td style="text-align:right">₹ ' + fmtNum(b.netTotal, 2) + '</td>' +
        '</tr>';
      }).join('');

      bodyEl.innerHTML =
        '<div class="field"><label for="stmtPartySelect">Select Party / Account</label><select id="stmtPartySelect">' + optionsHtml + '</select></div>' +
        '<div class="stmt-summary-grid">' +
          '<div class="stmt-stat-box"><div class="stmt-stat-lbl">Total Billed</div><div class="stmt-stat-val">₹ ' + fmtNum(p.billed, 2) + '</div></div>' +
          '<div class="stmt-stat-box"><div class="stmt-stat-lbl">Total Received</div><div class="stmt-stat-val" style="color:#15803d">₹ ' + fmtNum(p.paid, 2) + '</div></div>' +
          '<div class="stmt-stat-box"><div class="stmt-stat-lbl">Pending Due</div><div class="stmt-stat-val" style="color:#dc2626">₹ ' + fmtNum(p.due, 2) + '</div></div>' +
        '</div>' +
        '<div class="ledger-table-wrap"><table class="reader-items-tbl" style="margin:0"><thead><tr><th>Bill No</th><th>Date</th><th>Status</th><th style="text-align:right">Amount</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
        '<button type="button" class="btn btn-whatsapp" id="sharePartyStmtWaBtn" style="margin-top:12px">💬 Share Statement on WhatsApp</button>';

      if (byId('stmtPartySelect')) {
        byId('stmtPartySelect').addEventListener('change', function () {
          renderStatementFor(this.value);
        });
      }
      if (byId('sharePartyStmtWaBtn')) {
        byId('sharePartyStmtWaBtn').addEventListener('click', function () {
          var txt = '*Account Statement: ' + p.name + '*\n' +
            'Total Billed: ₹' + fmtNum(p.billed, 2) + '\n' +
            'Total Received: ₹' + fmtNum(p.paid, 2) + '\n' +
            'Pending Balance: *₹' + fmtNum(p.due, 2) + '*\n' +
            'Bills Count: ' + p.bills.length;
          window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener,noreferrer');
        });
      }
    }

    modal.hidden = false;
    renderStatementFor(selectedKey);
  }

  function injectStatementButtonInKhata() {
    var topActions = document.querySelector('#summaryWorkspace .sw-top-actions');
    if (!topActions || byId('swPartyStatementBtn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'swPartyStatementBtn';
    btn.className = 'btn btn-secondary';
    btn.style.cssText = 'width:auto;margin:0;padding:9px 13px;font-weight:800';
    btn.textContent = '📒 Party Ledger';
    btn.addEventListener('click', function () { openPartyStatementModal(''); });
    topActions.insertBefore(btn, topActions.firstChild);
  }

  function initGstMultipageAndStatement() {
    loadQuoteMeta();
    setTimeout(upgradeModeBarWithQuotation, 180);
    injectStatementButtonInKhata();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGstMultipageAndStatement);
  } else {
    initGstMultipageAndStatement();
  }
})();
