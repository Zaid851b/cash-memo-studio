/* ==========================================================================
   CASH MEMO STUDIO — BILLING & INVOICE EDITOR MODULE (editor.js)
   Handles Cash Memo, GST Tax Invoice, Quotation, Multi-Page Sheets,
   Bulk Paste, Live Preview, WhatsApp PNG Share, 3x HD PNG & PDF Print
   ========================================================================== */
(function () {
  'use strict';

  var FULL_PAGE_ROWS = 13;
  var items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
  var activeKey = '';
  var saveTimer = null;
  var hasUnsaved = false;
  var qrOverrideEdited = false;
  var zoomMode = 'fit';

  var gstMeta = {
    buyerGstin: '',
    buyerState: '',
    buyerPan: '',
    vehicleNo: '',
    transporter: '',
    brokerName: '',
    ewayBillNo: '',
    copyLabel: 'Original For Recipient',
    taxMode: 'cgst_sgst',
    gstRate: '18'
  };

  function $(id) { return document.getElementById(id); }

  function formatDesc(s) {
    s = String(s || '').trim();
    if (!s) return '';
    var pref = (CMS.state.profile.itemPrefix || '').trim();
    if (!pref) return s;
    var clean = pref.replace(/:+$/, '');
    var rx = new RegExp('^' + clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:', 'i');
    return rx.test(s) ? s : (/^[a-z0-9-]+$/i.test(s) ? clean + ': ' + s : s);
  }

  function classifyDesc(txt) {
    var len = String(txt || '').length;
    if (len <= 24) return { cls: '', slots: 1 };
    if (len <= 30) return { cls: 'desc-med', slots: 1 };
    if (len <= 35) return { cls: 'desc-sm', slots: 1 };
    if (len <= 68) return { cls: 'desc-wrap-2', slots: 2 };
    return { cls: 'desc-wrap-3', slots: 3 };
  }

  function computeTotals() {
    var activeItems = items.filter(function (x) {
      return String(x.description || '').trim() !== '' || (x.rate !== '' && x.rate != null);
    });
    var sub = activeItems.reduce(function (s, x) {
      return s + Math.max(0, Number(x.qty) || 0) * Math.max(0, Number(x.rate) || 0);
    }, 0);
    var freight = Math.max(0, Number($('edFreight').value) || 0);
    var discount = Math.max(0, Number($('edDiscount').value) || 0);
    var gross = sub + freight;
    var appliedDisc = Math.min(discount, gross);
    var taxable = Math.max(0, gross - appliedDisc);

    var mode = CMS.state.docMode;
    var isGst = mode === 'gst';
    var ratePct = isGst ? Math.max(0, Number(gstMeta.gstRate) || 0) : 0;
    var taxType = gstMeta.taxMode || 'cgst_sgst';
    var totalGst = isGst ? (taxable * ratePct / 100) : 0;
    var cgst = (isGst && taxType !== 'igst') ? totalGst / 2 : 0;
    var sgst = (isGst && taxType !== 'igst') ? totalGst / 2 : 0;
    var igst = (isGst && taxType === 'igst') ? totalGst : 0;

    var netTotal = Math.max(0, taxable + totalGst);
    var status = $('edPayStatus').value || 'none';
    var adv = Math.max(0, Number($('edAdvance').value) || 0);
    var isPartial = status === 'partial';
    var isOverpaid = isPartial && adv > netTotal;
    var jama = isOverpaid ? (adv - netTotal) : 0;
    var balanceDue = status === 'paid' ? 0 : (isPartial ? Math.max(0, netTotal - adv) : netTotal);

    var extraLines = (freight > 0 ? 1 : 0) + (discount > 0 ? 1 : 0) + (isPartial ? 1 : 0);
    var lastCap = extraLines >= 3 ? 11 : (extraLines > 0 ? 12 : FULL_PAGE_ROWS);

    return {
      activeItems: activeItems,
      itemsSubtotal: sub,
      freightVal: freight,
      discountVal: discount,
      appliedDiscount: appliedDisc,
      taxableAmount: taxable,
      isGst: isGst,
      mode: mode,
      gstRatePct: ratePct,
      gstTaxType: taxType,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      totalGstAmount: totalGst,
      netTotal: netTotal,
      status: status,
      advanceVal: adv,
      isPartial: isPartial,
      isOverpaid: isOverpaid,
      jamaCredit: jama,
      balanceDue: balanceDue,
      lastPageRowCapacity: lastCap
    };
  }

  function paginate(activeItems, lastCap) {
    if (!activeItems.length) return [{ items: [], usedSlots: 0, capacity: lastCap }];
    var enriched = activeItems.map(function (it) {
      var fmt = formatDesc(it.description);
      var lay = classifyDesc(fmt);
      return { raw: it, formatted: fmt, cls: lay.cls, slots: lay.slots };
    });
    var pages = [], cur = [], slots = 0;
    enriched.forEach(function (e) {
      if (slots + e.slots > FULL_PAGE_ROWS && cur.length) {
        pages.push({ items: cur, usedSlots: slots, capacity: FULL_PAGE_ROWS });
        cur = []; slots = 0;
      }
      cur.push(e); slots += e.slots;
    });
    if (cur.length) pages.push({ items: cur, usedSlots: slots, capacity: lastCap });
    var last = pages[pages.length - 1];
    if (last.usedSlots > lastCap) {
      var ov = [], ovSlots = 0;
      while (last.items.length > 1 && last.usedSlots > lastCap) {
        var pop = last.items.pop();
        last.usedSlots -= pop.slots;
        ov.unshift(pop); ovSlots += pop.slots;
      }
      last.capacity = FULL_PAGE_ROWS;
      if (ov.length) pages.push({ items: ov, usedSlots: ovSlots, capacity: lastCap });
    }
    return pages;
  }

  function getUpiQr(payable) {
    if (CMS.state.customQr) return CMS.state.customQr;
    var upi = (CMS.state.profile.upiId || '').trim();
    if (!upi) return '';
    var cleanNo = ($('edMemoNo').value.trim() || 'MEMO').replace(/[^a-zA-Z0-9-]/g, '');
    var parts = [
      'pa=' + encodeURIComponent(upi),
      'pn=' + encodeURIComponent((CMS.state.profile.accountName || CMS.state.profile.shopName || 'Merchant').trim()),
      'tn=' + encodeURIComponent(cleanNo),
      'cu=INR'
    ];
    var lockChk = $('setLockQrAmount');
    if (lockChk && lockChk.checked) {
      var ovInp = $('setQrOverride');
      var amt = (ovInp && ovInp.value !== '') ? Number(ovInp.value) : payable;
      if (!Number.isFinite(amt) || amt < 0) amt = payable;
      parts.push('am=' + amt.toFixed(2));
    }
    return CMS.generateQrDataUrl('upi://pay?' + parts.join('&'), 10);
  }

  function renderItemsForm() {
    var isGst = CMS.state.docMode === 'gst';
    var defHsn = CMS.state.gstCfg.defaultHsn || '84821090';
    var defUnit = CMS.state.gstCfg.defaultUnit || 'PCS';

    $('edItemsList').innerHTML = items.map(function (it, idx) {
      var lineAmt = Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.rate) || 0);
      var rateVal = (it.rate === '' || it.rate == null) ? '' : CMS.esc(it.rate);
      return '<div class="item-card" data-idx="' + idx + '">' +
        '<div class="item-row-top">' +
          '<input type="text" data-f="description" list="dlItems" placeholder="Item / description" value="' + CMS.esc(it.description) + '">' +
          '<button type="button" class="btn btn-icon btn-danger btn-sm item-del-btn" title="Remove item" aria-label="Remove item">×</button>' +
        '</div>' +
        (isGst
          ? '<div class="item-row-nums gst-nums">' +
              '<input type="text" data-f="hsn" placeholder="HSN (' + CMS.esc(defHsn) + ')" value="' + CMS.esc(it.hsn || '') + '">' +
              '<input type="text" data-f="unit" placeholder="' + CMS.esc(defUnit) + '" value="' + CMS.esc(it.unit || '') + '" style="text-transform:uppercase;text-align:center">' +
              '<input type="number" data-f="qty" min="0" step="any" placeholder="Qty" value="' + CMS.esc(it.qty) + '" style="text-align:center">' +
              '<input type="number" data-f="rate" min="0" step="0.01" placeholder="Rate ₹" value="' + rateVal + '">' +
            '</div>'
          : '<div class="item-row-nums">' +
              '<input type="number" data-f="qty" min="0" step="any" placeholder="Qty" value="' + CMS.esc(it.qty) + '" style="text-align:center">' +
              '<input type="number" data-f="rate" min="0" step="0.01" placeholder="Rate ₹" value="' + rateVal + '">' +
              '<div class="item-line-total">₹' + CMS.money(lineAmt) + '</div>' +
            '</div>') +
      '</div>';
    }).join('');

    $('edItemsList').querySelectorAll('.item-card').forEach(function (card) {
      var idx = Number(card.dataset.idx);
      card.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var f = inp.dataset.f;
          if (f === 'description') items[idx].description = inp.value;
          else if (f === 'hsn') items[idx].hsn = inp.value.trim();
          else if (f === 'unit') items[idx].unit = inp.value.trim().toUpperCase();
          else if (f === 'qty') items[idx].qty = inp.value === '' ? '' : Math.max(0, Number(inp.value) || 0);
          else if (f === 'rate') items[idx].rate = inp.value === '' ? '' : Math.max(0, Number(inp.value) || 0);
          var totEl = card.querySelector('.item-line-total');
          if (totEl) totEl.textContent = '₹' + CMS.money(Math.max(0, Number(items[idx].qty) || 0) * Math.max(0, Number(items[idx].rate) || 0));
          renderPreview(true);
        });
      });
      card.querySelector('.item-del-btn').addEventListener('click', function () {
        items.splice(idx, 1);
        if (!items.length) items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
        renderItemsForm();
        renderPreview(true);
      });
    });
  }

  function updateSummaryBox(calc) {
    var html = '<div class="totals-line"><span>Subtotal (' + calc.activeItems.length + ' items)</span><strong>₹' + CMS.money(calc.itemsSubtotal) + '</strong></div>';
    if (calc.freightVal > 0) html += '<div class="totals-line"><span>Freight &amp; Packing</span><strong>+ ₹' + CMS.money(calc.freightVal) + '</strong></div>';
    if (calc.appliedDiscount > 0) html += '<div class="totals-line" style="color:var(--success)"><span>Discount</span><strong>- ₹' + CMS.money(calc.appliedDiscount) + '</strong></div>';
    if (calc.isGst && calc.gstRatePct > 0) {
      if (calc.gstTaxType === 'igst') html += '<div class="totals-line"><span>IGST (' + calc.gstRatePct + '%)</span><strong>+ ₹' + CMS.money(calc.igstAmount) + '</strong></div>';
      else html += '<div class="totals-line"><span>CGST + SGST (' + (calc.gstRatePct / 2) + '% + ' + (calc.gstRatePct / 2) + '%)</span><strong>+ ₹' + CMS.money(calc.totalGstAmount) + '</strong></div>';
    }
    if (calc.isPartial) {
      html += '<div class="totals-line"><span>Received</span><strong>- ₹' + CMS.money(calc.advanceVal) + '</strong></div>';
      html += '<div class="totals-line grand"><span>' + (calc.isOverpaid ? 'Jama Credit' : 'Balance Due') + '</span><span>₹' + CMS.money(calc.isOverpaid ? calc.jamaCredit : calc.balanceDue) + '</span></div>';
    } else {
      html += '<div class="totals-line grand"><span>Grand Total</span><span>₹' + CMS.money(calc.netTotal) + '</span></div>';
    }
    $('edTotalsBox').innerHTML = html;

    // Update mobile split pill & sticky total bar
    var mobTotal = $('mobStickyTotalVal');
    if (mobTotal) mobTotal.textContent = '₹' + CMS.money(calc.netTotal);
    var mobItems = $('mobEditCountPill');
    if (mobItems) mobItems.textContent = calc.activeItems.length;
    var mobPrevTot = $('mobPreviewTotalPill');
    if (mobPrevTot) mobPrevTot.textContent = '₹' + CMS.money(calc.netTotal, 0);
  }

  function renderCashMemoSheets(calc) {
    var p = CMS.state.profile;
    var memoNo = $('edMemoNo').value;
    var memoDate = $('edMemoDate').value;
    var client = $('edClientName').value.trim();
    var loc = $('edLocation').value.trim();
    var mobile = $('edMobile').value.trim();

    var pages = paginate(calc.activeItems, calc.lastPageRowCapacity);
    var totalPages = pages.length;
    var pageSubs = pages.map(function (pg) {
      return pg.items.reduce(function (s, e) { return s + Math.max(0, Number(e.raw.qty) || 0) * Math.max(0, Number(e.raw.rate) || 0); }, 0);
    });
    var qrSrc = getUpiQr(calc.balanceDue);
    var prevSub = 0, runIdx = 0;

    var stampHtml = '';
    if (calc.status === 'paid') stampHtml = '<div><span class="status-stamp paid">PAID</span></div>';
    else if (calc.status === 'unpaid') stampHtml = '<div><span class="status-stamp unpaid">UNPAID</span></div>';
    else if (calc.status === 'partial') stampHtml = '<div><span class="status-stamp ' + (calc.isOverpaid ? 'paid' : 'partial') + '">' + (calc.isOverpaid ? 'JAMA / RECEIVED' : 'PARTIAL') + '</span></div>';

    var termsNote = (CMS.state.termsNote || '').trim();
    var noteHtml = termsNote ? '<div class="memo-terms-note">Note: ' + CMS.esc(termsNote) + '</div>' : '';

    $('pagesContainer').innerHTML = pages.map(function (pg, pIdx) {
      var isLast = pIdx === totalPages - 1;
      var pNum = pIdx + 1;
      var curSub = pageSubs[pIdx];
      var prevPagesTotal = prevSub;
      prevSub += curSub;
      var startI = runIdx;
      runIdx += pg.items.length;

      var rowsHtml = '', used = 0;
      pg.items.forEach(function (e, i) {
        var q = Math.max(0, Number(e.raw.qty) || 0), r = Math.max(0, Number(e.raw.rate) || 0);
        rowsHtml += '<tr><td>' + (startI + i + 1) + '</td><td' + (e.cls ? ' class="' + e.cls + '"' : '') + '>' + CMS.esc(e.formatted) + '</td><td>' + q + '</td><td>' + CMS.money(r) + '</td><td>' + CMS.money(q * r) + '</td></tr>';
        used += e.slots;
      });
      for (var b = 0; b < Math.max(0, pg.capacity - used); b++) rowsHtml += '<tr><td></td><td></td><td></td><td></td><td></td></tr>';

      var tfootHtml = '', footerCount = 2;
      if (!isLast) {
        tfootHtml = '<tr class="sum-sub"><td colspan="3" rowspan="2" class="words-cell"><span class="words-title">Continuation</span><span class="words-value">Continued on Page ' + (pNum + 1) + ' of ' + totalPages + '</span></td><td class="sum-label">PAGE ' + pNum + ' SUBTOTAL:</td><td class="sum-val">₹' + CMS.money(curSub) + '</td></tr>' +
          '<tr class="sum-grand"><td colspan="2" class="sum-val" style="text-align:center">TO BE CONTINUED…</td></tr>';
      } else {
        var sRows = [];
        if (totalPages === 1) sRows.push({ cls: 'sum-sub', label: 'SUBTOTAL:', val: '₹' + CMS.money(calc.itemsSubtotal) });
        else {
          sRows.push({ cls: 'sum-sub', label: 'PAGE ' + pNum + ' SUBTOTAL:', val: '₹' + CMS.money(curSub) });
          sRows.push({ cls: 'sum-sub', label: 'PREV. PAGES:', val: '₹' + CMS.money(prevPagesTotal) });
        }
        if (calc.freightVal > 0) sRows.push({ cls: 'sum-freight', label: 'FREIGHT (+):', val: '+ ₹' + CMS.money(calc.freightVal) });
        if (calc.discountVal > 0) sRows.push({ cls: 'sum-disc', label: 'DISCOUNT (-):', val: '- ₹' + CMS.money(calc.appliedDiscount) });
        var wTitle = 'Amount in Words', wVal = CMS.amountWords(calc.netTotal);
        if (calc.isPartial) {
          sRows.push({ cls: 'sum-adv', label: 'RECEIVED:', val: '- ₹' + CMS.money(calc.advanceVal) });
          if (calc.isOverpaid) { wTitle = 'Jama Credit'; wVal = CMS.amountWords(calc.jamaCredit); sRows.push({ cls: 'sum-grand jama-row', label: 'JAMA CREDIT:', val: '+ ₹' + CMS.money(calc.jamaCredit) }); }
          else { wTitle = 'Balance Due'; wVal = CMS.amountWords(calc.balanceDue); sRows.push({ cls: 'sum-grand', label: 'BALANCE DUE:', val: '₹' + CMS.money(calc.balanceDue) }); }
        } else {
          sRows.push({ cls: 'sum-grand', label: 'TOTAL AMOUNT:', val: '₹' + CMS.money(calc.netTotal) });
        }
        footerCount = sRows.length;
        tfootHtml = sRows.map(function (r, idx) {
          if (idx === 0) return '<tr class="' + r.cls + '"><td colspan="3" rowspan="' + footerCount + '" class="words-cell"><span class="words-title">' + wTitle + '</span><span class="words-value">' + wVal + '</span></td><td class="sum-label">' + r.label + '</td><td class="sum-val">' + r.val + '</td></tr>';
          return '<tr class="' + r.cls + '"><td class="sum-label">' + r.label + '</td><td class="sum-val">' + r.val + '</td></tr>';
        }).join('');
      }

      var payHtml = '';
      if (isLast && calc.status !== 'paid' && (qrSrc || p.upiId)) {
        payHtml = '<div class="payment">' +
          (qrSrc ? '<div class="qr-frame"><img src="' + qrSrc + '" width="74" height="74" alt="UPI QR"></div>' : '') +
          '<div><div class="pay-title">SCAN &amp; PAY VIA UPI</div><div class="pay-sub">GPay, PhonePe, Paytm or any UPI app</div>' +
          (p.upiId ? '<div class="upi-id">UPI: ' + CMS.esc(p.upiId) + '</div>' : '') +
          (p.accountName ? '<div class="account-name">' + CMS.esc(p.accountName.toUpperCase()) + '</div>' : '') +
          '</div></div>';
      } else if (!isLast) {
        payHtml = '<div class="payment cont-note-box"><div><div class="pay-title">CONTINUED ON PAGE ' + (pNum + 1) + ' OF ' + totalPages + '</div><div class="pay-sub">Grand total on final page</div></div></div>';
      }

      var seal = (isLast && calc.status === 'paid') ? '<div class="status-seal paid">PAID</div>' : ((isLast && calc.status === 'unpaid') ? '<div class="status-seal unpaid">UNPAID</div>' : '');

      return '<div class="sheet-scaler"><section class="invoice-sheet" data-page="' + pNum + '">' +
        '<div class="top-accent"><svg viewBox="0 0 794 28" preserveAspectRatio="none"><rect width="794" height="28" fill="#e2e9f2"/><polygon points="0,0 474,0 446,28 0,28" fill="#c59b27"/><polygon points="0,0 462,0 434,28 0,28" fill="#081b33"/></svg></div>' +
        '<div class="invoice-content">' +
          '<div class="header-block"><h1 class="brand">' + CMS.esc((p.shopName || 'YOUR SHOP NAME').toUpperCase()) + '</h1>' +
          (p.shopSub ? '<div class="brand-sub">' + CMS.esc(p.shopSub.toUpperCase()) + '</div>' : '') +
          '<div class="subtitle-wrap"><span class="subtitle-line"></span><div class="subtitle">' + CMS.esc((p.docTitle || 'CASH MEMO').toUpperCase()) + '</div><span class="subtitle-line right"></span></div></div>' +
          '<div class="info-card"><div class="customer"><h3>BILL TO</h3>' +
            '<div class="client">' + (client ? CMS.esc(client.toUpperCase()) : '<span class="blank">----------------------</span>') + '</div>' +
            '<div class="location">' + (loc ? CMS.esc(loc) : '<span class="blank">----------------------</span>') + '</div>' +
            (mobile ? '<div class="cust-mobile">Mobile: ' + CMS.esc(mobile) + '</div>' : '') +
          '</div><div class="meta-box">' +
            (totalPages > 1 ? '<div><span class="page-pill">PAGE ' + pNum + ' OF ' + totalPages + '</span></div>' : '') +
            '<div class="meta-row">Memo No: <strong>' + CMS.esc(memoNo) + '</strong></div>' +
            '<div class="meta-row">Date: <strong>' + CMS.esc(memoDate) + '</strong></div>' + stampHtml +
          '</div></div>' +
          '<div class="table-wrap"><table class="items ' + (pg.capacity === 12 ? 'rows-12' : (pg.capacity === 11 ? 'rows-11' : '')) + ' ' + (isLast && footerCount >= 3 ? 'multi-footer' : '') + '"><colgroup><col><col><col><col><col></colgroup><thead><tr><th>S.NO.</th><th>ITEM DESCRIPTION</th><th>QTY</th><th>RATE (₹)</th><th>AMOUNT (₹)</th></tr></thead><tbody>' + rowsHtml + '</tbody><tfoot>' + tfootHtml + '</tfoot></table></div>' +
          noteHtml + payHtml + seal +
          '<div class="signature"><div class="signature-image">' + (CMS.state.signature ? '<img src="' + CMS.state.signature + '" alt="Signature">' : '') + '</div><div class="signature-line"></div><div class="sign-label">AUTHORIZED SIGNATORY</div><div class="sign-sub">' + CMS.esc(p.signSub || ('For, ' + (p.shopName || 'Shop'))) + '</div></div>' +
          '<div class="footer">' + CMS.esc(p.footerText || 'Thank you for your business!') + '</div>' +
        '</div><div class="bottom-accent"></div></section></div>';
    }).join('');
  }

  function renderGstSheet(calc) {
    var g = CMS.state.gstCfg;
    var p = CMS.state.profile;
    var memoNo = $('edMemoNo').value;
    var memoDate = $('edMemoDate').value;
    var client = $('edClientName').value.trim();
    var loc = $('edLocation').value.trim();
    var mobile = $('edMobile').value.trim();

    var supName = g.supplierName || p.shopName || 'YOUR COMPANY NAME';
    var supAddr = g.supplierAddr || p.shopSub || '';
    var supGstin = g.supplierGstin || '';
    var supState = g.supplierState || '24 - Gujarat';
    var supPan = g.supplierPan || CMS.extractPanFromGstin(supGstin);

    var buyGstin = (gstMeta.buyerGstin || '').trim();
    var buyPan = (gstMeta.buyerPan || '').trim() || CMS.extractPanFromGstin(buyGstin);
    var buyState = (gstMeta.buyerState || '').trim() || CMS.extractStateFromGstin(buyGstin) || supState;

    var totalQty = 0;
    var rowsHtml = calc.activeItems.map(function (it, idx) {
      var q = Number(it.qty) || 0, r = Number(it.rate) || 0;
      totalQty += q;
      return '<tr class="gst-item-row"><td style="text-align:center">' + (idx + 1) + '</td><td><strong>' + CMS.esc(it.description) + '</strong></td>' +
        '<td style="text-align:center">' + CMS.esc((it.unit || g.defaultUnit || 'PCS').toUpperCase()) + '</td>' +
        '<td style="text-align:center">' + CMS.esc(it.hsn || g.defaultHsn || '') + '</td>' +
        '<td style="text-align:right">' + CMS.money(q, 2) + '</td><td style="text-align:right">' + CMS.money(r) + '</td><td style="text-align:right">' + CMS.money(q * r) + '</td></tr>';
    }).join('');
    for (var f = 0; f < Math.max(0, 12 - calc.activeItems.length); f++) rowsHtml += '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';

    var rounded = Math.round(calc.netTotal);
    var roundOff = rounded - calc.netTotal;
    var taxHtml = calc.gstTaxType === 'igst'
      ? '<div class="gst-tax-row"><span>IGST (' + calc.gstRatePct + '%)</span><span>' + CMS.money(calc.igstAmount) + '</span></div>'
      : '<div class="gst-tax-row"><span>CGST (' + (calc.gstRatePct / 2) + '%)</span><span>' + CMS.money(calc.cgstAmount) + '</span></div><div class="gst-tax-row"><span>SGST (' + (calc.gstRatePct / 2) + '%)</span><span>' + CMS.money(calc.sgstAmount) + '</span></div>';

    var qrUrl = (calc.status !== 'paid') ? getUpiQr(calc.balanceDue) : '';
    var termsLines = String(g.termsText || '').split(/\r?\n/).filter(Boolean).map(function (l) { return '<div>' + CMS.esc(l) + '</div>'; }).join('');

    $('pagesContainer').innerHTML = '<div class="sheet-scaler"><section class="gst-sheet-box invoice-sheet">' +
      '<div>' +
        '<div class="gst-top-header"><div class="gst-co-name">' + CMS.esc(supName) + '</div><div class="gst-co-addr">' + CMS.esc(supAddr) + '</div>' + (supGstin ? '<div class="gst-co-gst-line">GSTIN: ' + CMS.esc(supGstin) + '</div>' : '') + '</div>' +
        '<div class="gst-title-bar"><span>' + CMS.esc(g.jurisdiction || 'GST Invoice') + '</span><span class="gst-title-main">TAX INVOICE</span><span style="text-align:right">' + CMS.esc(gstMeta.copyLabel || 'Original For Recipient') + '</span></div>' +
        '<div class="gst-party-meta-grid"><div class="gst-receiver-cell"><div><div class="gst-receiver-head">Details of Receiver (Billed To)</div><div style="font-weight:800">' + CMS.esc(client.toUpperCase()) + '</div><div class="gst-receiver-addr">' + CMS.esc([loc, mobile ? 'Mobile: ' + mobile : ''].filter(Boolean).join('\n')) + '</div></div>' +
          '<div style="margin-top:4px"><div><strong>GSTIN:</strong> ' + CMS.esc(buyGstin) + '</div><div><strong>State:</strong> ' + CMS.esc(buyState) + '</div>' + (buyPan ? '<div><strong>PAN:</strong> ' + CMS.esc(buyPan) + '</div>' : '') + '</div></div>' +
          '<div class="gst-invoice-meta-cell">' +
            '<div class="gst-meta-line"><span>Invoice No</span><span>: ' + CMS.esc(memoNo) + '</span></div>' +
            '<div class="gst-meta-line"><span>Date</span><span>: ' + CMS.esc(memoDate) + '</span></div>' +
            '<div class="gst-meta-line"><span>Vehicle No</span><span>: ' + CMS.esc(gstMeta.vehicleNo || '') + '</span></div>' +
            '<div class="gst-meta-line"><span>Transporter</span><span>: ' + CMS.esc(gstMeta.transporter || '') + '</span></div>' +
            '<div class="gst-meta-line"><span>e-Way Bill</span><span>: ' + CMS.esc(gstMeta.ewayBillNo || '') + '</span></div>' +
          '</div></div>' +
      '</div>' +
      '<div class="gst-table-wrap"><table class="gst-items-table"><thead><tr><th style="width:42px">#</th><th>Description of Goods &amp; Services</th><th style="width:50px">Unit</th><th style="width:76px">HSN/SAC</th><th style="width:68px">Qty</th><th style="width:82px">Rate</th><th style="width:94px">Amount</th></tr></thead><tbody>' +
        rowsHtml + '<tr class="gst-total-bar"><td colspan="4" style="text-align:right">Total</td><td style="text-align:right">' + CMS.money(totalQty, 2) + '</td><td></td><td style="text-align:right">' + CMS.money(calc.itemsSubtotal) + '</td></tr></tbody></table></div>' +
      '<div><div class="gst-bottom-grid"><div class="gst-bottom-left">' +
        '<div class="gst-sub-block"><div class="gst-block-head">Supplier Details</div><div class="gst-kv-row"><span>GSTIN</span><span>: ' + CMS.esc(supGstin) + '</span></div><div class="gst-kv-row"><span>State</span><span>: ' + CMS.esc(supState) + '</span></div>' + (supPan ? '<div class="gst-kv-row"><span>PAN</span><span>: ' + CMS.esc(supPan) + '</span></div>' : '') + '</div>' +
        '<div class="gst-sub-block"><div class="gst-block-head">Bank Details</div><div class="gst-bank-qr-split"><div><div class="gst-kv-row"><span>Bank</span><span>: ' + CMS.esc(g.bankName) + '</span></div><div class="gst-kv-row"><span>Branch</span><span>: ' + CMS.esc(g.bankBranch) + '</span></div><div class="gst-kv-row"><span>A/c No</span><span>: ' + CMS.esc(g.bankAcNo) + '</span></div><div class="gst-kv-row"><span>IFSC</span><span>: ' + CMS.esc(g.bankIfsc) + '</span></div></div>' +
        (qrUrl ? '<div class="gst-pay-qr-mini"><img src="' + qrUrl + '" alt="UPI QR"><div style="font-size:7.5px;font-weight:800">Scan to Pay</div></div>' : '<div></div>') + '</div></div>' +
        '<div class="gst-sub-block" style="font-weight:800">In Words: ' + CMS.esc(CMS.amountWords(rounded)) + '</div>' +
        '<div class="gst-sub-block" style="display:flex;justify-content:space-between;font-weight:700"><span>Credit Days: ' + CMS.esc(g.creditDays || '0') + '</span><span>Terms: ' + CMS.esc(g.paymentTerms || '') + '</span></div>' +
      '</div><div class="gst-bottom-right"><div>' +
        '<div class="gst-tax-row"><span>Subtotal</span><span>' + CMS.money(calc.itemsSubtotal) + '</span></div>' +
        (calc.freightVal > 0 ? '<div class="gst-tax-row"><span>Freight</span><span>' + CMS.money(calc.freightVal) + '</span></div>' : '') +
        (calc.appliedDiscount > 0 ? '<div class="gst-tax-row"><span>Discount</span><span>-' + CMS.money(calc.appliedDiscount) + '</span></div>' : '') +
        '<div class="gst-tax-row"><span>Taxable</span><span>' + CMS.money(calc.taxableAmount) + '</span></div>' + taxHtml +
        '<div class="gst-tax-row"><span>Round Off</span><span>' + CMS.money(roundOff) + '</span></div>' +
      '</div><div class="gst-bill-final-row"><span>Bill Amount</span><span>₹ ' + CMS.money(rounded) + '</span></div></div></div>' +
      '<div class="gst-terms-sign-row"><div class="gst-terms-box">' + termsLines + '</div><div class="gst-auth-box"><div style="font-weight:800">For ' + CMS.esc(g.signatoryFor || supName) + '</div>' + (CMS.state.signature ? '<img class="gst-auth-sig-img" src="' + CMS.state.signature + '" alt="Signature">' : '<div style="height:32px"></div>') + '<div>Authorised Signatory</div></div></div>' +
      '<div class="gst-cert-bar">Certified that the particulars given above are true and correct.</div></div></section></div>';
  }

  function renderQuotationSheet(calc) {
    var p = CMS.state.profile, qm = CMS.state.quoteMeta;
    var rows = calc.activeItems.map(function (it, i) {
      var q = Number(it.qty) || 0, r = Number(it.rate) || 0;
      return '<tr class="gst-item-row"><td style="text-align:center">' + (i + 1) + '</td><td><strong>' + CMS.esc(it.description) + '</strong></td><td style="text-align:right">' + CMS.money(q, 2) + '</td><td style="text-align:right">₹' + CMS.money(r) + '</td><td style="text-align:right">₹' + CMS.money(q * r) + '</td></tr>';
    }).join('');
    $('pagesContainer').innerHTML = '<div class="sheet-scaler"><section class="gst-sheet-box invoice-sheet">' +
      '<div><div class="gst-top-header"><div class="gst-co-name">' + CMS.esc(p.shopName || 'YOUR SHOP') + '</div><div class="gst-co-addr">' + CMS.esc(p.shopSub || '') + '</div></div>' +
      '<div class="gst-title-bar"><span>Validity: ' + CMS.esc(qm.validityDays || '15 Days') + '</span><span class="gst-title-main">QUOTATION / ESTIMATE</span><span style="text-align:right">Valid Offer</span></div>' +
      '<div class="gst-party-meta-grid"><div class="gst-receiver-cell"><div class="gst-receiver-head">Prepared For</div><div style="font-weight:800">' + CMS.esc($('edClientName').value.trim().toUpperCase()) + '</div><div class="gst-receiver-addr">' + CMS.esc([$('edLocation').value.trim(), $('edMobile').value.trim()].filter(Boolean).join('\n')) + '</div></div>' +
      '<div class="gst-invoice-meta-cell"><div class="gst-meta-line"><span>Quote No</span><span>: ' + CMS.esc($('edMemoNo').value) + '</span></div><div class="gst-meta-line"><span>Date</span><span>: ' + CMS.esc($('edMemoDate').value) + '</span></div><div class="gst-meta-line"><span>Validity</span><span>: ' + CMS.esc(qm.validityDays) + '</span></div></div></div></div>' +
      '<div class="gst-table-wrap"><table class="gst-items-table"><thead><tr><th style="width:46px">#</th><th>Description</th><th style="width:78px">Qty</th><th style="width:100px">Rate</th><th style="width:110px">Amount</th></tr></thead><tbody>' +
      rows + '<tr class="gst-total-bar"><td colspan="4" style="text-align:right">Estimated Total</td><td style="text-align:right">₹' + CMS.money(calc.netTotal) + '</td></tr></tbody></table></div>' +
      '<div style="border:1.5px solid #1e293b;padding:10px;font-size:10.5px"><strong>Notes &amp; Validity:</strong> ' + CMS.esc(qm.quoteNote) + '</div></section></div>';
  }

  function fitSheets() {
    var c = $('pagesContainer');
    if (!c) return;
    if (zoomMode === '100') {
      c.style.overflowX = 'auto';
      c.style.alignItems = 'flex-start';
      c.querySelectorAll('.sheet-scaler').forEach(function (sc) {
        sc.style.width = '794px'; sc.style.height = '1058px';
        if (sc.firstElementChild) sc.firstElementChild.style.transform = 'none';
      });
      return;
    }
    c.style.overflowX = 'hidden';
    c.style.alignItems = 'center';
    var avail = c.clientWidth || (c.parentElement ? c.parentElement.clientWidth : 794) || 794;
    var scale = Math.min(1, Math.max(0.32, avail / 794));
    c.querySelectorAll('.sheet-scaler').forEach(function (sc) {
      sc.style.width = Math.round(794 * scale) + 'px';
      sc.style.height = Math.round(1058 * scale) + 'px';
      if (sc.firstElementChild) sc.firstElementChild.style.transform = scale < 1 ? 'scale(' + scale + ')' : 'none';
    });
  }

  function renderPreview(triggerSave) {
    var calc = computeTotals();
    updateSummaryBox(calc);
    if (CMS.state.docMode === 'gst') renderGstSheet(calc);
    else if (CMS.state.docMode === 'quotation') renderQuotationSheet(calc);
    else renderCashMemoSheets(calc);
    if (window.CMSDesigner) CMSDesigner.applyToSheets();
    fitSheets();
    if (triggerSave) scheduleSave();
  }

  function captureSnapshot(syncRemote) {
    var memoNo = $('edMemoNo').value.trim();
    if (!memoNo) return;
    var calc = computeTotals();
    var hasContent = calc.activeItems.length > 0 || $('edClientName').value.trim() || $('edLocation').value.trim() || $('edMobile').value.trim() || calc.freightVal > 0 || calc.discountVal > 0;
    if (!hasContent && !CMS.state.memos[memoNo] && !activeKey) return;

    if (activeKey && activeKey !== memoNo && CMS.state.memos[activeKey] && !CMS.state.memos[memoNo]) {
      delete CMS.state.memos[activeKey];
    }
    CMS.state.memos[memoNo] = {
      docType: CMS.state.docMode,
      gstDetails: { gstRate: Number(gstMeta.gstRate || 18), gstTaxType: gstMeta.taxMode, gstBillMeta: Object.assign({}, gstMeta) },
      memoNo: memoNo,
      memoDate: $('edMemoDate').value,
      clientName: $('edClientName').value,
      location: $('edLocation').value,
      clientMobile: $('edMobile').value,
      items: items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty, rate: x.rate }; }),
      freightCharge: $('edFreight').value,
      discountAmount: $('edDiscount').value,
      paymentStatus: $('edPayStatus').value,
      advanceAmount: $('edAdvance').value,
      netTotal: calc.netTotal,
      updatedAt: new Date().toISOString()
    };
    delete CMS.state.deletedTombstones[memoNo];
    activeKey = memoNo;
    hasUnsaved = false;
    CMS.state.pendingSync = true;
    CMS.saveMemos();
    CMS.saveSyncState();
    CMS.enrichDirectoryFromMemos();
    updateEditingBanner();
    if (window.CMSDrive) {
      CMSDrive.setSyncUi('idle');
      if (syncRemote && CMSDrive.isConnected()) CMSDrive.pushAll().catch(function () {});
    }
  }

  function scheduleSave() {
    hasUnsaved = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { captureSnapshot(true); }, 650);
  }

  function flushSave() {
    if (!hasUnsaved) return;
    clearTimeout(saveTimer);
    captureSnapshot(true);
  }

  function updateEditingBanner() {
    var b = $('edEditingBanner');
    if (!b) return;
    b.hidden = !activeKey;
    if (activeKey) $('edEditingLabel').textContent = 'Editing saved bill: ' + activeKey;
  }

  function setDocMode(mode) {
    CMS.state.docMode = mode;
    try { localStorage.setItem(CMS.KEYS.DOC_MODE, mode); } catch (e) {}
    document.querySelectorAll('#edDocModeSeg button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    $('edGstFieldsBox').hidden = mode !== 'gst';
    $('edQuoteFieldsBox').hidden = mode !== 'quotation';
    if (!activeKey) $('edMemoNo').value = CMS.getNextMemoNo(mode);
    renderItemsForm();
    renderPreview(false);
  }

  function startNewBill(modeOverride) {
    flushSave();
    activeKey = '';
    hasUnsaved = false;
    if (modeOverride) CMS.state.docMode = modeOverride;
    $('edMemoNo').value = CMS.getNextMemoNo(CMS.state.docMode);
    $('edMemoDate').value = CMS.today();
    $('edClientName').value = '';
    $('edLocation').value = '';
    $('edMobile').value = '';
    $('edFreight').value = '';
    $('edDiscount').value = '';
    $('edPayStatus').value = 'none';
    $('edAdvance').value = '';
    $('edAdvanceWrap').hidden = true;
    gstMeta.buyerGstin = ''; gstMeta.buyerState = ''; gstMeta.buyerPan = '';
    gstMeta.vehicleNo = ''; gstMeta.transporter = ''; gstMeta.ewayBillNo = '';
    syncGstInputs();
    items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
    updateEditingBanner();
    setDocMode(CMS.state.docMode);
    if (window.CMSApp) CMSApp.navigate('editor');
  }

  function loadMemo(memoNo, cloneAsNew) {
    var rec = CMS.state.memos[memoNo];
    if (!rec) return;
    flushSave();
    var mode = rec.docType || (/^GST[-_]/i.test(memoNo) ? 'gst' : (/^QUO[-_]/i.test(memoNo) ? 'quotation' : 'cash_memo'));
    CMS.state.docMode = mode;
    if (rec.gstDetails && rec.gstDetails.gstBillMeta) Object.assign(gstMeta, rec.gstDetails.gstBillMeta);
    syncGstInputs();

    activeKey = cloneAsNew ? '' : rec.memoNo;
    $('edMemoNo').value = cloneAsNew ? CMS.getNextMemoNo(mode) : rec.memoNo;
    $('edMemoDate').value = cloneAsNew ? CMS.today() : (rec.memoDate || CMS.today());
    $('edClientName').value = rec.clientName || '';
    $('edLocation').value = rec.location || '';
    $('edMobile').value = rec.clientMobile || '';
    $('edFreight').value = rec.freightCharge || '';
    $('edDiscount').value = rec.discountAmount || '';
    $('edPayStatus').value = cloneAsNew ? 'none' : (rec.paymentStatus || 'none');
    $('edAdvance').value = cloneAsNew ? '' : (rec.advanceAmount || '');
    $('edAdvanceWrap').hidden = $('edPayStatus').value !== 'partial';
    items = Array.isArray(rec.items) && rec.items.length
      ? rec.items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty != null ? x.qty : 1, rate: x.rate != null ? x.rate : '' }; })
      : [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
    updateEditingBanner();
    setDocMode(mode);
    if (window.CMSApp) CMSApp.navigate('editor');
    if (cloneAsNew && window.CMSApp) CMSApp.toast('Cloned into new bill ' + $('edMemoNo').value, 'info');
  }

  function syncGstInputs() {
    $('edGstRate').value = gstMeta.gstRate || '18';
    $('edGstTaxMode').value = gstMeta.taxMode || 'cgst_sgst';
    $('edBuyerGstin').value = gstMeta.buyerGstin || '';
    $('edBuyerState').value = gstMeta.buyerState || '';
    $('edBuyerPan').value = gstMeta.buyerPan || '';
    $('edVehicleNo').value = gstMeta.vehicleNo || '';
    $('edTransporter').value = gstMeta.transporter || '';
    $('edEwayBill').value = gstMeta.ewayBillNo || '';
    $('edCopyLabel').value = gstMeta.copyLabel || 'Original For Recipient';
  }

  function addItemFromCatalog(item) {
    var last = items[items.length - 1];
    if (last && !String(last.description || '').trim() && (last.rate === '' || !Number(last.rate))) {
      last.description = item.name; last.rate = Number(item.rate || 0); last.hsn = item.hsn || ''; last.unit = item.unit || 'PCS';
    } else {
      items.push({ description: item.name, hsn: item.hsn || '', unit: item.unit || 'PCS', qty: 1, rate: Number(item.rate || 0) });
    }
    renderItemsForm();
    renderPreview(true);
    if (window.CMSApp) CMSApp.toast('Added "' + item.name + '" to bill', 'success');
  }

  function applyParty(party) {
    $('edClientName').value = party.name || '';
    $('edLocation').value = party.location || '';
    $('edMobile').value = party.mobile || '';
    if (party.gstin) { gstMeta.buyerGstin = party.gstin; $('edBuyerGstin').value = party.gstin; }
    if (party.state) { gstMeta.buyerState = party.state; $('edBuyerState').value = party.state; }
    if (party.pan) { gstMeta.buyerPan = party.pan; $('edBuyerPan').value = party.pan; }
    renderPreview(true);
  }

  function parseBulkText(txt) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (line) {
      var c = line.replace(/[₹@]/g, ' ').replace(/\/-/g, ' ').replace(/\s+[xX*×]\s+/g, ' ');
      var parts = c.split(/[\t,|]+|\s+/).filter(Boolean);
      if (parts.length >= 3) {
        var r = parseFloat(parts[parts.length - 1].replace(/,/g, ''));
        var q = parseFloat(parts[parts.length - 2].replace(/,/g, ''));
        if (Number.isFinite(r) && Number.isFinite(q)) {
          parts.pop(); parts.pop();
          return { description: parts.join(' '), hsn: '', unit: '', qty: Math.max(0, q), rate: Math.max(0, r) };
        }
      }
      return { description: line, hsn: '', unit: '', qty: 1, rate: '' };
    });
  }

  function renderSheetsToFiles() {
    flushSave();
    if (typeof window.html2canvas !== 'function') return Promise.reject(new Error('PNG export library is loading…'));
    var sheets = Array.prototype.slice.call(document.querySelectorAll('#pagesContainer .invoice-sheet'));
    var cleanNo = ($('edMemoNo').value || 'memo').replace(/[^a-z0-9-_]/gi, '_');
    var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    return ready.then(function () {
      var files = [], chain = Promise.resolve();
      sheets.forEach(function (sheet, i) {
        chain = chain.then(function () {
          var prevT = sheet.style.transform;
          sheet.style.transform = 'none';
          return window.html2canvas(sheet, {
            scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
            width: 794, height: 1058, windowWidth: 794, windowHeight: 1058,
            onclone: function (doc) {
              doc.querySelectorAll('.sheet-scaler').forEach(function (s) { s.style.width = '794px'; s.style.height = '1058px'; });
              doc.querySelectorAll('.invoice-sheet').forEach(function (s) { s.style.transform = 'none'; });
            }
          }).then(function (canvas) {
            sheet.style.transform = prevT;
            var fn = sheets.length > 1 ? cleanNo + '_Page_' + (i + 1) + '.png' : cleanNo + '.png';
            return new Promise(function (res) {
              canvas.toBlob(function (blob) {
                files.push({ file: new File([blob], fn, { type: 'image/png' }), dataUrl: canvas.toDataURL('image/png'), fileName: fn });
                res();
              }, 'image/png');
            });
          });
        });
      });
      return chain.then(function () { fitSheets(); return files; });
    });
  }

  function shareWhatsApp() {
    if (window.CMSApp) CMSApp.toast('Preparing HD image for WhatsApp…', 'info');
    renderSheetsToFiles().then(function (rendered) {
      var rawFiles = rendered.map(function (x) { return x.file; });
      var no = $('edMemoNo').value.trim();
      var digits = $('edMobile').value.replace(/\D/g, '');
      var waNum = digits.length === 10 ? '91' + digits : digits;
      var txt = '*' + (CMS.state.profile.shopName || 'Cash Memo') + '*\nBill No: *' + no + '*\n' + (CMS.state.profile.footerText || '');
      if (navigator.canShare && navigator.canShare({ files: rawFiles })) {
        return navigator.share({ files: rawFiles, title: 'Bill ' + no, text: txt });
      }
      rendered.forEach(function (it) { var a = document.createElement('a'); a.download = it.fileName; a.href = it.dataUrl; a.click(); });
      window.open(waNum ? 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(txt) : 'https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
    }).catch(function (e) { if (e && e.name !== 'AbortError' && window.CMSApp) CMSApp.toast(e.message || 'Share failed', 'error'); });
  }

  function downloadPng() {
    if (window.CMSApp) CMSApp.toast('Rendering 3× HD PNG…', 'info');
    renderSheetsToFiles().then(function (rendered) {
      rendered.forEach(function (it, idx) {
        setTimeout(function () { var a = document.createElement('a'); a.download = it.fileName; a.href = it.dataUrl; a.click(); }, idx * 240);
      });
      if (window.CMSApp) CMSApp.toast('Downloaded ' + rendered.length + ' HD PNG file(s)', 'success');
    }).catch(function (e) { if (window.CMSApp) CMSApp.toast(e.message || 'PNG export failed', 'error'); });
  }

  function init() {
    $('edMemoNo').value = CMS.getNextMemoNo(CMS.state.docMode);
    $('edMemoDate').value = CMS.today();
    syncGstInputs();
    $('edQuoteValidity').value = CMS.state.quoteMeta.validityDays || '15 Days';
    $('edQuoteNote').value = CMS.state.quoteMeta.quoteNote || '';
    $('edTermsNote').value = CMS.state.termsNote || '';

    document.querySelectorAll('#edDocModeSeg button').forEach(function (btn) {
      btn.addEventListener('click', function () { setDocMode(btn.dataset.mode); });
    });

    ['edMemoNo', 'edMemoDate', 'edClientName', 'edLocation', 'edMobile', 'edFreight', 'edDiscount', 'edAdvance'].forEach(function (id) {
      $(id).addEventListener('input', function () { renderPreview(true); });
    });

    $('edPayStatus').addEventListener('change', function () {
      $('edAdvanceWrap').hidden = $('edPayStatus').value !== 'partial';
      renderPreview(true);
      if ($('edPayStatus').value === 'paid' && window.CMSApp) CMSApp.toast('Marked as PAID', 'success');
    });

    $('edAddItemBtn').addEventListener('click', function () {
      items.push({ description: '', hsn: '', unit: '', qty: 1, rate: '' });
      renderItemsForm();
      renderPreview(true);
    });
    $('edClearItemsBtn').addEventListener('click', function () {
      items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
      renderItemsForm();
      renderPreview(true);
    });
    $('edNewBillBtn').addEventListener('click', function () { startNewBill(); });
    $('edBannerNewBtn').addEventListener('click', function () { startNewBill(); });

    // Bulk Paste disclosure
    $('edBulkToggleBtn').addEventListener('click', function () {
      $('edBulkBody').hidden = !$('edBulkBody').hidden;
    });
    $('edBulkAddBtn').addEventListener('click', function () {
      var parsed = parseBulkText($('edBulkText').value);
      if (!parsed.length) return;
      var blank = items.length === 1 && !items[0].description.trim() && !items[0].rate;
      items = blank ? parsed : items.concat(parsed);
      $('edBulkText').value = '';
      $('edBulkBody').hidden = true;
      renderItemsForm();
      renderPreview(true);
      if (window.CMSApp) CMSApp.toast('Added ' + parsed.length + ' items', 'success');
    });
    $('edBulkReplaceBtn').addEventListener('click', function () {
      var parsed = parseBulkText($('edBulkText').value);
      if (!parsed.length) return;
      items = parsed;
      $('edBulkText').value = '';
      $('edBulkBody').hidden = true;
      renderItemsForm();
      renderPreview(true);
    });

    // GST inputs
    $('edGstRate').addEventListener('change', function () { gstMeta.gstRate = this.value; renderPreview(true); });
    $('edGstTaxMode').addEventListener('change', function () { gstMeta.taxMode = this.value; renderPreview(true); });
    $('edCopyLabel').addEventListener('change', function () { gstMeta.copyLabel = this.value; renderPreview(true); });
    $('edBuyerGstin').addEventListener('input', function () {
      gstMeta.buyerGstin = this.value.trim().toUpperCase();
      var st = CMS.extractStateFromGstin(gstMeta.buyerGstin);
      if (st) {
        gstMeta.buyerState = st; $('edBuyerState').value = st;
        var supCode = String(CMS.state.gstCfg.supplierState || '24').slice(0, 2);
        gstMeta.taxMode = (supCode === st.slice(0, 2)) ? 'cgst_sgst' : 'igst';
        $('edGstTaxMode').value = gstMeta.taxMode;
      }
      renderPreview(true);
    });
    [['edBuyerState', 'buyerState'], ['edBuyerPan', 'buyerPan'], ['edVehicleNo', 'vehicleNo'], ['edTransporter', 'transporter'], ['edEwayBill', 'ewayBillNo']].forEach(function (pair) {
      $(pair[0]).addEventListener('input', function () { gstMeta[pair[1]] = this.value.trim(); renderPreview(true); });
    });

    $('edQuoteValidity').addEventListener('input', function () { CMS.state.quoteMeta.validityDays = this.value; CMS.saveQuoteMeta(); renderPreview(true); });
    $('edQuoteNote').addEventListener('input', function () { CMS.state.quoteMeta.quoteNote = this.value; CMS.saveQuoteMeta(); renderPreview(true); });
    $('edTermsNote').addEventListener('input', function () {
      CMS.state.termsNote = this.value.trim();
      try { localStorage.setItem(CMS.KEYS.TERMS_NOTE, CMS.state.termsNote); } catch (e) {}
      renderPreview(false);
    });

    // Output buttons
    $('edSaveBtn').addEventListener('click', function () { captureSnapshot(true); if (window.CMSApp) CMSApp.toast('Bill saved!', 'success'); });
    $('edWhatsappBtn').addEventListener('click', shareWhatsApp);
    $('edPngBtn').addEventListener('click', downloadPng);
    $('edPrintBtn').addEventListener('click', function () { flushSave(); window.print(); });
    $('edThermalBtn').addEventListener('click', function () { if (window.CMSThermal) CMSThermal.open(); });
    $('edDesignBtn').addEventListener('click', function () { if (window.CMSDesigner) CMSDesigner.open(); });

    // Mobile sticky bar buttons
    $('mobStickyWaBtn').addEventListener('click', shareWhatsApp);
    $('mobStickySaveBtn').addEventListener('click', function () { captureSnapshot(true); if (window.CMSApp) CMSApp.toast('Bill saved!', 'success'); });

    // Preview zoom
    $('zoomFitBtn').addEventListener('click', function () { zoomMode = 'fit'; $('zoomFitBtn').classList.add('active'); $('zoom100Btn').classList.remove('active'); fitSheets(); });
    $('zoom100Btn').addEventListener('click', function () { zoomMode = '100'; $('zoom100Btn').classList.add('active'); $('zoomFitBtn').classList.remove('active'); fitSheets(); });

    // Mobile Edit | Preview tabs
    document.body.classList.add('mob-editor-edit');
    $('mobTabEdit').addEventListener('click', function () {
      document.body.classList.remove('mob-editor-preview'); document.body.classList.add('mob-editor-edit');
      $('mobTabEdit').classList.add('active'); $('mobTabPreview').classList.remove('active');
    });
    $('mobTabPreview').addEventListener('click', function () {
      document.body.classList.remove('mob-editor-edit'); document.body.classList.add('mob-editor-preview');
      $('mobTabPreview').classList.add('active'); $('mobTabEdit').classList.remove('active');
      fitSheets();
    });

    window.addEventListener('resize', fitSheets);
    setDocMode(CMS.state.docMode);
  }

  window.CMSEditor = {
    init: init,
    renderPreview: renderPreview,
    fitSheets: fitSheets,
    computeTotals: computeTotals,
    startNewBill: startNewBill,
    loadMemo: loadMemo,
    addItemFromCatalog: addItemFromCatalog,
    applyParty: applyParty,
    flushSave: flushSave,
    getActiveKey: function () { return activeKey; },
    getItems: function () { return items; }
  };
})();
