/* ==========================================================================
   CASH MEMO STUDIO ULTRA v33 — 80mm / 58mm THERMAL POS RECEIPT ENGINE
   ========================================================================== */
(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) {
    return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function buildThermalHtml() {
    var shop = (byId('navBusinessTitle') ? byId('navBusinessTitle').textContent : 'CASH MEMO STUDIO').trim();
    var sub = (byId('navBusinessSub') ? byId('navBusinessSub').textContent : '').trim();
    var memoNo = (byId('memoNo') ? byId('memoNo').value : 'MEMO-01').trim();
    var memoDate = (byId('memoDate') ? byId('memoDate').value : '').trim();
    var client = (byId('clientName') ? byId('clientName').value : '').trim() || 'Walk-in Customer';
    var mobile = (byId('clientMobile') ? byId('clientMobile').value : '').trim();
    var isGst = (window.__currentDocMode === 'gst');
    var gstState = (window.__getGstLiveState && window.__getGstLiveState()) || { gstRate: 0, gstTaxType: 'cgst_sgst' };

    var items = [];
    var subtotal = 0;
    document.querySelectorAll('#itemEditors .item-editor').forEach(function (row) {
      var d = (row.querySelector('input[data-f="description"]') || {}).value || '';
      var q = Number((row.querySelector('input[data-f="qty"]') || {}).value || 0);
      var r = Number((row.querySelector('input[data-f="rate"]') || {}).value || 0);
      if (!d.trim() && !r) return;
      var amt = Math.max(0, q) * Math.max(0, r);
      subtotal += amt;
      items.push({ d: d.trim() || 'Item', q: q, r: r, amt: amt });
    });

    var freight = Math.max(0, Number((byId('freightCharge') || {}).value || 0));
    var disc = Math.max(0, Number((byId('discountAmount') || {}).value || 0));
    var taxable = Math.max(0, subtotal + freight - disc);
    var gstPct = isGst ? Math.max(0, Number(gstState.gstRate || 0)) : 0;
    var taxAmt = isGst ? (taxable * gstPct / 100) : 0;
    var grand = taxable + taxAmt;

    var rowsHtml = items.length ? items.map(function (it) {
      return '<tr><td colspan="3" style="font-weight:700">' + esc(it.d) + '</td></tr>' +
        '<tr><td>' + it.q + ' x ' + fmt(it.r) + '</td><td></td><td style="text-align:right;font-weight:700">' + fmt(it.amt) + '</td></tr>';
    }).join('') : '<tr><td colspan="3" style="text-align:center">No items added</td></tr>';

    var taxHtml = '';
    if (isGst && gstPct > 0) {
      if (gstState.gstTaxType === 'igst') {
        taxHtml = '<div style="display:flex;justify-content:space-between"><span>IGST (' + gstPct + '%):</span><span>' + fmt(taxAmt) + '</span></div>';
      } else {
        taxHtml = '<div style="display:flex;justify-content:space-between"><span>CGST (' + (gstPct / 2) + '%):</span><span>' + fmt(taxAmt / 2) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between"><span>SGST (' + (gstPct / 2) + '%):</span><span>' + fmt(taxAmt / 2) + '</span></div>';
      }
    }

    return '<div class="u33-thermal-paper" id="u33ThermalReceiptBody">' +
      '<div style="text-align:center">' +
        '<div style="font-size:15px;font-weight:900;letter-spacing:0.3px">' + esc(shop) + '</div>' +
        (sub ? '<div style="font-size:10.5px;margin-top:2px">' + esc(sub) + '</div>' : '') +
        '<div style="font-weight:800;margin-top:5px;text-decoration:underline">' + (isGst ? 'GST TAX INVOICE' : 'CASH MEMO RECEIPT') + '</div>' +
      '</div>' +
      '<hr>' +
      '<div><strong>No:</strong> ' + esc(memoNo) + '</div>' +
      '<div><strong>Date:</strong> ' + esc(memoDate) + '</div>' +
      '<div><strong>Party:</strong> ' + esc(client) + (mobile ? ' (' + esc(mobile) + ')' : '') + '</div>' +
      '<hr>' +
      '<table><thead><tr><th>Item / Qty x Rate</th><th></th><th style="text-align:right">Amt</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<hr>' +
      '<div style="display:flex;justify-content:space-between"><span>Subtotal:</span><span>' + fmt(subtotal) + '</span></div>' +
      (freight > 0 ? '<div style="display:flex;justify-content:space-between"><span>Freight (+):</span><span>' + fmt(freight) + '</span></div>' : '') +
      (disc > 0 ? '<div style="display:flex;justify-content:space-between"><span>Discount (-):</span><span>-' + fmt(disc) + '</span></div>' : '') +
      taxHtml +
      '<hr>' +
      '<div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900"><span>TOTAL:</span><span>Rs.' + fmt(grand) + '</span></div>' +
      '<hr>' +
      '<div style="text-align:center;font-size:10.5px;margin-top:4px">Thank you! Visit Again.</div>' +
    '</div>';
  }

  function openThermalModal() {
    var modal = byId('u33ThermalModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'u33ThermalModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card" style="max-width:400px">' +
          '<div class="pro-modal-head">' +
            '<h3>🧾 80mm Thermal POS Receipt</h3>' +
            '<button type="button" class="modal-close" id="u33CloseThermalBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<div id="u33ThermalPreviewMount"></div>' +
            '<div class="two" style="margin-top:14px">' +
              '<button type="button" class="btn btn-secondary" id="u33CopyThermalBtn">📋 Copy Text</button>' +
              '<button type="button" class="btn btn-primary" id="u33PrintThermalBtn" style="margin-top:0">🖨️ Print 80mm</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('u33CloseThermalBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });

      byId('u33PrintThermalBtn').addEventListener('click', function () {
        var html = byId('u33ThermalPreviewMount').innerHTML;
        var win = window.open('', '_blank', 'width=360,height=640');
        if (!win) { window.print(); return; }
        win.document.write('<!doctype html><html><head><title>80mm Receipt</title><style>body{margin:0;padding:8px;font-family:monospace}.u33-thermal-paper{width:76mm;margin:0 auto;border:0;box-shadow:none;padding:0;font-size:12px}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}@page{size:80mm auto;margin:2mm}</style></head><body>' + html + '<script>window.onload=function(){window.print();setTimeout(function(){window.close();},400);}<\/script></body></html>');
        win.document.close();
      });

      byId('u33CopyThermalBtn').addEventListener('click', function () {
        var el = byId('u33ThermalReceiptBody');
        if (el && navigator.clipboard) {
          navigator.clipboard.writeText(el.innerText);
          if (window.showUltraToast) window.showUltraToast('Thermal receipt text copied!', 'success');
        }
      });
    }
    byId('u33ThermalPreviewMount').innerHTML = buildThermalHtml();
    modal.hidden = false;
  }

  window.__openThermalReceiptModal = openThermalModal;

  document.addEventListener('DOMContentLoaded', function () {
    var printBtn = byId('printBtn');
    if (printBtn && !byId('u33ThermalBtnInline')) {
      var tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.id = 'u33ThermalBtnInline';
      tBtn.className = 'btn btn-outline';
      tBtn.innerHTML = '<span>🧾 80mm Thermal POS Receipt</span>';
      tBtn.addEventListener('click', openThermalModal);
      printBtn.parentNode.insertBefore(tBtn, printBtn.nextSibling);
    }
  });
})();
