/* ==========================================================================
   CASH MEMO STUDIO v35.4 — 80mm THERMAL POS RECEIPT ENGINE (thermal.js)
   Popup-Blocker Safe Iframe Print • GST/Quotation/Partial Payment Support
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  function printViaIframe(fullHtml) {
    var iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);
    var doc = iframe.contentWindow && iframe.contentWindow.document;
    if (!doc) { iframe.remove(); window.print(); return; }
    doc.open();
    doc.write(fullHtml);
    doc.close();
    setTimeout(function () {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {}
      setTimeout(function () { iframe.remove(); }, 1200);
    }, 250);
  }

  function open() {
    var calc = CMS.editor.computeTotals();
    var p = CMS.state.profile;
    var g = CMS.state.gstCfg;
    var memoNo = ($('memoNo').value || 'MEMO-01').trim();
    var memoDate = ($('memoDate').value || '').trim();
    var client = ($('clientName').value || '').trim() || 'Walk-in Customer';
    var mobile = ($('clientMobile').value || '').trim();
    var mode = CMS.state.docMode;
    var isGst = mode === 'gst';
    var isQuote = mode === 'quotation';
    var title = isGst ? 'GST TAX INVOICE' : (isQuote ? 'QUOTATION / ESTIMATE' : (p.docTitle || 'CASH MEMO').toUpperCase());
    var shopHeading = (isGst && g.supplierName) ? g.supplierName : (p.shopName || 'CASH MEMO STUDIO');
    var shopSub = (isGst && g.supplierAddr) ? g.supplierAddr : (p.shopSub || '');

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
      if (Math.abs(calc.roundOff) >= 0.005) {
        taxHtml += '<div style="display:flex;justify-content:space-between"><span>Round Off:</span><span>' + (calc.roundOff > 0 ? '+' : '') + CMS.money(calc.roundOff) + '</span></div>';
      }
    }

    var payHtml = '';
    if (!isQuote && calc.isPartial) {
      payHtml = '<div style="display:flex;justify-content:space-between"><span>Received:</span><span>- ' + CMS.money(calc.advanceVal) + '</span></div>' +
        '<div style="display:flex;justify-content:space-between;font-weight:800"><span>' + (calc.isOverpaid ? 'Jama Credit:' : 'Balance Due:') + '</span><span>Rs.' + CMS.money(calc.isOverpaid ? calc.jamaCredit : calc.balanceDue) + '</span></div>';
    }

    var paperHtml = '<div class="thermal-paper" id="thermalPaperEl">' +
      '<div style="text-align:center">' +
        ((function () { var mb = CMS.getModeBranding ? CMS.getModeBranding(mode) : { showLogo: true, logo: CMS.state.logo }; return (mb.showLogo && CMS.isSafeImageDataUrl(mb.logo)) ? '<div style="margin-bottom:4px"><img src="' + mb.logo + '" alt="Logo" style="max-height:36px;max-width:120px;object-fit:contain"></div>' : ''; })()) +
        '<div style="font-size:15px;font-weight:800">' + CMS.esc(shopHeading.toUpperCase()) + '</div>' +
        (shopSub ? '<div style="font-size:10.5px">' + CMS.esc(shopSub) + '</div>' : '') +
        (isGst && g.supplierGstin ? '<div style="font-size:10.5px">GSTIN: ' + CMS.esc(g.supplierGstin) + '</div>' : '') +
        '<div style="font-weight:800;margin-top:4px;text-decoration:underline">' + CMS.esc(title) + '</div>' +
      '</div><hr>' +
      '<div><strong>No:</strong> ' + CMS.esc(memoNo) + '</div>' +
      '<div><strong>Date:</strong> ' + CMS.esc(memoDate) + '</div>' +
      '<div><strong>Party:</strong> ' + CMS.esc(client) + (mobile ? ' (' + CMS.esc(mobile) + ')' : '') + '</div><hr>' +
      '<table><tbody>' + rowsHtml + '</tbody></table><hr>' +
      '<div style="display:flex;justify-content:space-between"><span>Subtotal:</span><span>' + CMS.money(calc.itemsSubtotal) + '</span></div>' +
      (calc.freightVal > 0 ? '<div style="display:flex;justify-content:space-between"><span>Freight (+):</span><span>' + CMS.money(calc.freightVal) + '</span></div>' : '') +
      (calc.appliedDiscount > 0 ? '<div style="display:flex;justify-content:space-between"><span>Discount (-):</span><span>-' + CMS.money(calc.appliedDiscount) + '</span></div>' : '') +
      taxHtml + '<hr>' +
      '<div style="display:flex;justify-content:space-between;font-size:14.5px;font-weight:800"><span>' + (isQuote ? 'ESTIMATE:' : 'TOTAL:') + '</span><span>Rs.' + CMS.money(calc.netTotal) + '</span></div>' +
      payHtml + '<hr>' +
      '<div style="text-align:center;font-size:10.5px">' + CMS.esc(p.footerText || 'Thank you!') + '</div>' +
    '</div>';

    var foot = '<button type="button" class="btn" id="copyThermalBtn">Copy Text</button>' +
      '<button type="button" class="btn btn-primary" id="printThermalBtn">Print 80mm</button>';
    CMS.openGenericModal('80mm Thermal POS Receipt', paperHtml, foot, 'modal-sm');

    $('copyThermalBtn').addEventListener('click', function () {
      var el = $('thermalPaperEl');
      if (!el) return;
      var txt = el.innerText;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () {
          CMS.showToast('Receipt text copied');
        }).catch(function () {
          CMS.showToast('Copy blocked by browser', 'error');
        });
      } else {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); CMS.showToast('Receipt text copied'); }
        catch (e) { CMS.showToast('Copy not supported', 'error'); }
        ta.remove();
      }
    });

    $('printThermalBtn').addEventListener('click', function () {
      var printDoc = '<!doctype html><html><head><title>80mm Receipt</title><style>body{margin:0;padding:8px;font-family:monospace}.thermal-paper{width:76mm;margin:0 auto;font-size:12px}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}@page{size:80mm auto;margin:2mm}</style></head><body>' + paperHtml + '</body></html>';
      var win = window.open('', '_blank', 'width=360,height=640');
      if (!win) {
        printViaIframe(printDoc);
        return;
      }
      win.document.write(printDoc.replace('</body>', '<script>window.onload=function(){window.print();setTimeout(function(){window.close();},350);}<\/script></body>'));
      win.document.close();
    });
  }

  CMS.thermal = { open: open };
})();
