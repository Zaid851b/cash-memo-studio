/* ==========================================================================
   CASH MEMO STUDIO — 80mm THERMAL POS RECEIPT ENGINE (thermal.js)
   ========================================================================== */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function buildReceiptHtml() {
    var p = CMS.state.profile;
    var calc = CMSEditor.computeTotals();
    var no = $('edMemoNo').value.trim() || 'MEMO-01';
    var dt = $('edMemoDate').value.trim();
    var client = $('edClientName').value.trim() || 'Walk-in Customer';
    var mob = $('edMobile').value.trim();

    var rows = calc.activeItems.length
      ? calc.activeItems.map(function (it) {
          var q = Number(it.qty) || 0, r = Number(it.rate) || 0;
          return '<tr><td colspan="2" style="font-weight:700">' + CMS.esc(it.description || 'Item') + '</td></tr>' +
            '<tr><td>' + q + ' x ' + CMS.money(r) + '</td><td style="text-align:right;font-weight:700">' + CMS.money(q * r) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="2" style="text-align:center">No items</td></tr>';

    var taxHtml = '';
    if (calc.isGst && calc.gstRatePct > 0) {
      taxHtml = calc.gstTaxType === 'igst'
        ? '<div style="display:flex;justify-content:space-between"><span>IGST (' + calc.gstRatePct + '%):</span><span>' + CMS.money(calc.igstAmount) + '</span></div>'
        : '<div style="display:flex;justify-content:space-between"><span>CGST (' + (calc.gstRatePct / 2) + '%):</span><span>' + CMS.money(calc.cgstAmount) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between"><span>SGST (' + (calc.gstRatePct / 2) + '%):</span><span>' + CMS.money(calc.sgstAmount) + '</span></div>';
    }

    return '<div class="thermal-paper" id="thermalPaperEl">' +
      '<div style="text-align:center"><div style="font-size:15px;font-weight:900">' + CMS.esc((p.shopName || 'CASH MEMO STUDIO').toUpperCase()) + '</div>' +
      (p.shopSub ? '<div style="font-size:10.5px;margin-top:2px">' + CMS.esc(p.shopSub) + '</div>' : '') +
      '<div style="font-weight:800;margin-top:4px;text-decoration:underline">' + (calc.isGst ? 'GST TAX INVOICE' : 'CASH MEMO RECEIPT') + '</div></div>' +
      '<hr><div><strong>No:</strong> ' + CMS.esc(no) + '</div><div><strong>Date:</strong> ' + CMS.esc(dt) + '</div>' +
      '<div><strong>Party:</strong> ' + CMS.esc(client) + (mob ? ' (' + CMS.esc(mob) + ')' : '') + '</div><hr>' +
      '<table><thead><tr><th>Item / Qty x Rate</th><th style="text-align:right">Amt</th></tr></thead><tbody>' + rows + '</tbody></table><hr>' +
      '<div style="display:flex;justify-content:space-between"><span>Subtotal:</span><span>' + CMS.money(calc.itemsSubtotal) + '</span></div>' +
      (calc.freightVal > 0 ? '<div style="display:flex;justify-content:space-between"><span>Freight:</span><span>' + CMS.money(calc.freightVal) + '</span></div>' : '') +
      (calc.appliedDiscount > 0 ? '<div style="display:flex;justify-content:space-between"><span>Discount:</span><span>-' + CMS.money(calc.appliedDiscount) + '</span></div>' : '') +
      taxHtml + '<hr>' +
      '<div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900"><span>TOTAL:</span><span>Rs.' + CMS.money(calc.netTotal) + '</span></div>' +
      '<hr><div style="text-align:center;font-size:10.5px">' + CMS.esc(p.footerText || 'Thank you! Visit Again.') + '</div></div>';
  }

  function open() {
    $('thermalMount').innerHTML = buildReceiptHtml();
    $('thermalModal').hidden = false;
    CMSApp.pushModalState('thermalModal');
  }

  function init() {
    $('thermalCloseBtn').addEventListener('click', function () { $('thermalModal').hidden = true; });
    $('thermalCopyBtn').addEventListener('click', function () {
      var el = $('thermalPaperEl');
      if (el && navigator.clipboard) {
        navigator.clipboard.writeText(el.innerText);
        CMSApp.toast('Receipt text copied', 'success');
      }
    });
    $('thermalPrintBtn').addEventListener('click', function () {
      var html = $('thermalMount').innerHTML;
      var w = window.open('', '_blank', 'width=360,height=640');
      if (!w) { window.print(); return; }
      w.document.write('<!doctype html><html><head><title>80mm Receipt</title><style>body{margin:0;padding:8px;font-family:monospace}.thermal-paper{width:76mm;margin:0 auto;font-size:12px}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}@page{size:80mm auto;margin:2mm}</style></head><body>' + html + '<script>window.onload=function(){window.print();setTimeout(function(){window.close();},400);}<\/script></body></html>');
      w.document.close();
    });
  }

  window.CMSThermal = { init: init, open: open };
})();
