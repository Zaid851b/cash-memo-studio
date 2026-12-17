/* ==========================================================================
   CASH MEMO STUDIO v35 — 80mm THERMAL POS RECEIPT ENGINE (thermal.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  function open() {
    var calc = CMS.editor.computeTotals();
    var p = CMS.state.profile;
    var memoNo = ($('memoNo').value || 'MEMO-01').trim();
    var memoDate = ($('memoDate').value || '').trim();
    var client = ($('clientName').value || '').trim() || 'Walk-in Customer';
    var mobile = ($('clientMobile').value || '').trim();
    var isGst = CMS.state.docMode === 'gst';

    var rowsHtml = calc.activeItems.length ? calc.activeItems.map(function (it) {
      var q = Math.max(0, Number(it.qty) || 0), r = Math.max(0, Number(it.rate) || 0);
      return '<tr><td colspan="2"><strong>' + CMS.esc(it.description || 'Item') + '</strong></td></tr>' +
        '<tr><td>' + q + ' x ' + CMS.money(r) + '</td><td style="text-align:right"><strong>' + CMS.money(q * r) + '</strong></td></tr>';
    }).join('') : '<tr><td colspan="2" style="text-align:center">No items</td></tr>';

    var taxHtml = '';
    if (isGst && calc.gstRatePct > 0) {
      if (calc.gstTaxType === 'igst') {
        taxHtml = '<div style="display:flex;justify-content:space-between"><span>IGST (' + calc.gstRatePct + '%):</span><span>' + CMS.money(calc.igstAmount) + '</span></div>';
      } else {
        taxHtml = '<div style="display:flex;justify-content:space-between"><span>CGST (' + (calc.gstRatePct / 2) + '%):</span><span>' + CMS.money(calc.cgstAmount) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between"><span>SGST (' + (calc.gstRatePct / 2) + '%):</span><span>' + CMS.money(calc.sgstAmount) + '</span></div>';
      }
    }

    var paperHtml = '<div class="thermal-paper" id="thermalPaperEl">' +
      '<div style="text-align:center">' +
        '<div style="font-size:15px;font-weight:800">' + CMS.esc((p.shopName || 'CASH MEMO STUDIO').toUpperCase()) + '</div>' +
        (p.shopSub ? '<div style="font-size:10.5px">' + CMS.esc(p.shopSub) + '</div>' : '') +
        '<div style="font-weight:800;margin-top:4px;text-decoration:underline">' + (isGst ? 'GST TAX INVOICE' : 'CASH MEMO') + '</div>' +
      '</div><hr>' +
      '<div><strong>No:</strong> ' + CMS.esc(memoNo) + '</div>' +
      '<div><strong>Date:</strong> ' + CMS.esc(memoDate) + '</div>' +
      '<div><strong>Party:</strong> ' + CMS.esc(client) + (mobile ? ' (' + CMS.esc(mobile) + ')' : '') + '</div><hr>' +
      '<table><tbody>' + rowsHtml + '</tbody></table><hr>' +
      '<div style="display:flex;justify-content:space-between"><span>Subtotal:</span><span>' + CMS.money(calc.itemsSubtotal) + '</span></div>' +
      (calc.freightVal > 0 ? '<div style="display:flex;justify-content:space-between"><span>Freight (+):</span><span>' + CMS.money(calc.freightVal) + '</span></div>' : '') +
      (calc.appliedDiscount > 0 ? '<div style="display:flex;justify-content:space-between"><span>Discount (-):</span><span>-' + CMS.money(calc.appliedDiscount) + '</span></div>' : '') +
      taxHtml + '<hr>' +
      '<div style="display:flex;justify-content:space-between;font-size:14.5px;font-weight:800"><span>TOTAL:</span><span>Rs.' + CMS.money(calc.netTotal) + '</span></div><hr>' +
      '<div style="text-align:center;font-size:10.5px">' + CMS.esc(p.footerText || 'Thank you!') + '</div>' +
    '</div>';

    var foot = '<button type="button" class="btn" id="copyThermalBtn">Copy Text</button>' +
      '<button type="button" class="btn btn-primary" id="printThermalBtn">Print 80mm</button>';
    CMS.openGenericModal('80mm Thermal POS Receipt', paperHtml, foot, 'modal-sm');

    $('copyThermalBtn').addEventListener('click', function () {
      var el = $('thermalPaperEl');
      if (el && navigator.clipboard) {
        navigator.clipboard.writeText(el.innerText);
        CMS.showToast('Receipt text copied');
      }
    });
    $('printThermalBtn').addEventListener('click', function () {
      var win = window.open('', '_blank', 'width=360,height=640');
      if (!win) { window.print(); return; }
      win.document.write('<!doctype html><html><head><title>80mm Receipt</title><style>body{margin:0;padding:8px;font-family:monospace}.thermal-paper{width:76mm;margin:0 auto;font-size:12px}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}@page{size:80mm auto;margin:2mm}</style></head><body>' + paperHtml + '<script>window.onload=function(){window.print();setTimeout(function(){window.close();},350);}<\/script></body></html>');
      win.document.close();
    });
  }

  CMS.thermal = { open: open };
})();
