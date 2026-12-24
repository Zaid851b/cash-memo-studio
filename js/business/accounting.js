/* ==========================================================================
   CASH MEMO STUDIO v37.0 (Part 4) — ACCOUNTING, ADVANCED KHATA, P&L & REPORTS
   Domestic Indian Business Accounting • Debit/Credit Running Balances • CSV/PDF
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  function firmKey(mod) {
    return CMS.firmKey((CMS.state && CMS.state.activeFirmId) || 'firm_default_01', mod);
  }
  function loadArr(mod) {
    try {
      var raw = localStorage.getItem(firmKey(mod));
      var p = raw ? JSON.parse(raw) : [];
      return Array.isArray(p) ? p : [];
    } catch (e) { return []; }
  }
  function saveArr(mod, arr) {
    return CMS.safeSetItem(firmKey(mod), JSON.stringify(arr));
  }

  function getLedgerEntries() { return loadArr('acct_journal_v1'); }
  function saveLedgerEntries(arr) { return saveArr('acct_journal_v1', arr); }
  function getSalesReturns() { return loadArr('sales_returns_v1'); }
  function saveSalesReturns(arr) { return saveArr('sales_returns_v1', arr); }
  function getPayments() { return loadArr('payment_receipts_v1'); }
  function savePayments(arr) { return saveArr('payment_receipts_v1', arr); }

  function appendJournal(entry) {
    var list = getLedgerEntries();
    if (entry.txId && list.some(function (x) { return x.txId === entry.txId; })) return false;
    list.push(Object.assign({
      id: 'JRN-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(Math.random() * 90 + 10),
      ts: new Date().toISOString(),
      date: CMS.today()
    }, entry));
    saveLedgerEntries(list);
    return true;
  }

  function computeCustomerStatement(partyName) {
    var target = String(partyName || '').trim().toUpperCase();
    var partyRec = (CMS.state.parties || {})[target] || {};
    var opening = Number(partyRec.openingBalance || 0);
    var rows = [];
    if (opening !== 0) {
      rows.push({ date: 'Opening', ref: 'OPEN-BAL', type: 'Opening Balance', debit: opening > 0 ? opening : 0, credit: opening < 0 ? Math.abs(opening) : 0 });
    }
    Object.values(CMS.state.memos || {}).forEach(function (m) {
      if (!m || !m.memoNo || CMS.getDocType(m) === 'quotation') return;
      if (String(m.clientName || '').trim().toUpperCase() !== target) return;
      var net = Math.max(0, Number(m.netTotal) || 0);
      rows.push({ date: m.memoDate || '', ref: m.memoNo, type: CMS.getDocType(m) === 'gst' ? 'GST Invoice' : 'Cash Memo', debit: net, credit: 0 });
      if (m.paymentStatus === 'paid') {
        rows.push({ date: m.memoDate || '', ref: m.memoNo + '-PAY', type: 'Payment Received', debit: 0, credit: net });
      } else if (m.paymentStatus === 'partial' && Number(m.advanceAmount) > 0) {
        rows.push({ date: m.memoDate || '', ref: m.memoNo + '-ADV', type: 'Advance / Partial', debit: 0, credit: Math.min(net, Number(m.advanceAmount)) });
      }
    });
    getSalesReturns().forEach(function (sr) {
      if (String(sr.partyName || '').trim().toUpperCase() === target) {
        rows.push({ date: sr.date || '', ref: sr.id, type: 'Sales Return', debit: 0, credit: Number(sr.amount || 0) });
      }
    });
    getPayments().forEach(function (p) {
      if (p.partyType === 'customer' && String(p.partyName || '').trim().toUpperCase() === target) {
        rows.push({ date: p.date || '', ref: p.id, type: 'Receipt (' + (p.mode || 'Cash') + ')', debit: 0, credit: Number(p.amount || 0) });
      }
    });
    var bal = 0;
    rows.forEach(function (r) {
      bal = CMS.round2(bal + (Number(r.debit) || 0) - (Number(r.credit) || 0));
      r.balance = bal;
    });
    return { party: partyName, rows: rows, closingBalance: bal };
  }

  function computeProfitAndLoss(dateFrom, dateTo) {
    var memos = Object.values(CMS.state.memos || {}).filter(function (m) {
      if (!m || !m.memoNo || CMS.getDocType(m) === 'quotation') return false;
      var ts = CMS.parseMemoDate(m.memoDate, m.updatedAt);
      if (dateFrom && ts < dateFrom) return false;
      if (dateTo && ts > dateTo) return false;
      return true;
    });
    var salesRevenue = 0, totalDiscounts = 0, gstCollected = 0;
    memos.forEach(function (m) {
      salesRevenue = CMS.round2(salesRevenue + Math.max(0, Number(m.netTotal) || 0));
      totalDiscounts = CMS.round2(totalDiscounts + Math.max(0, Number(m.discountAmount) || 0));
      if (CMS.getDocType(m) === 'gst') {
        var gd = m.gstDetails || {};
        if (gd.totalGstAmount != null) {
          gstCollected = CMS.round2(gstCollected + Math.max(0, Number(gd.totalGstAmount) || 0));
        } else {
          var rate = Math.max(0, Number(gd.gstRate != null ? gd.gstRate : ((gd.gstBillMeta && gd.gstBillMeta.gstRate) || 0)) || 0);
          var sub = (m.items || []).reduce(function (s, it) {
            return s + Math.max(0, Number(it && it.qty) || 0) * Math.max(0, Number(it && it.rate) || 0);
          }, 0);
          var taxable = Math.max(0, sub + Math.max(0, Number(m.freightCharge) || 0) - Math.max(0, Number(m.discountAmount) || 0));
          gstCollected = CMS.round2(gstCollected + CMS.round2(taxable * rate / 100));
        }
      }
    });
    function inDateRange(dateStr, fallbackIso) {
      if (!dateFrom && !dateTo) return true;
      var ts = CMS.parseMemoDate(dateStr, fallbackIso);
      if (dateFrom && ts < dateFrom) return false;
      if (dateTo && ts > dateTo) return false;
      return true;
    }
    var salesReturns = getSalesReturns().filter(function (r) {
      return inDateRange(r && r.date, r && r.ts);
    }).reduce(function (s, r) { return CMS.round2(s + (Number(r.amount) || 0)); }, 0);
    var netSales = CMS.round2(Math.max(0, salesRevenue - salesReturns));

    var purchases = ((CMS.bearingSuite && CMS.bearingSuite.ledger) ? CMS.bearingSuite.ledger.getPurchases() : []).filter(function (p) {
      return inDateRange(p && p.date, p && p.ts);
    });
    var purchaseCost = purchases.reduce(function (s, p) {
      return CMS.round2(s + (p.isReturn ? -Math.abs(Number(p.total) || 0) : (Number(p.total) || 0)));
    }, 0);
    var expenses = ((CMS.bearingSuite && CMS.bearingSuite.ledger) ? CMS.bearingSuite.ledger.getExpenses() : []).filter(function (e) {
      return inDateRange(e && e.date, e && e.ts);
    });
    var operatingExpenses = expenses.reduce(function (s, e) { return CMS.round2(s + (Number(e.amount) || 0)); }, 0);

    // Stock valuation from active lots
    var bearings = (CMS.bearingSuite && CMS.bearingSuite.ledger) ? Object.values(CMS.bearingSuite.ledger.getBearings()) : [];
    var stockValuation = bearings.reduce(function (s, b) {
      var lotVal = (b.lots || []).reduce(function (ls, l) { return ls + (Math.max(0, Number(l.remainingQty) || 0) * Math.max(0, Number(l.purchasePrice) || 0)); }, 0);
      return CMS.round2(s + lotVal);
    }, 0);

    var cogs = Math.max(0, CMS.round2(purchaseCost));
    var grossProfit = CMS.round2(netSales - cogs);
    var netProfit = CMS.round2(grossProfit - operatingExpenses);

    return {
      salesRevenue: salesRevenue,
      salesReturns: salesReturns,
      netSales: netSales,
      totalDiscounts: totalDiscounts,
      gstCollected: gstCollected,
      purchaseCost: purchaseCost,
      cogs: cogs,
      grossProfit: grossProfit,
      operatingExpenses: operatingExpenses,
      netProfit: netProfit,
      stockValuation: stockValuation,
      isEstimated: true
    };
  }

  function exportReportCsv(filename, headers, rows) {
    var lines = [headers.map(CMS.sanitizeCsvCell)];
    rows.forEach(function (r) { lines.push(r.map(CMS.sanitizeCsvCell)); });
    var blob = new Blob(['\ufeff' + lines.map(function (r) { return r.join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function renderReportsDashboard() {
    var host = $('viewReports');
    if (!host) return;
    var pl = computeProfitAndLoss(0, 0);
    var panel = document.getElementById('accountingV37Panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'accountingV37Panel';
      host.appendChild(panel);
    }
    panel.innerHTML =
      '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><div class="card-title">Profit &amp; Loss Statement (Accrual Revenue Basis)</div>' +
          '<div style="display:flex;gap:6px"><span class="badge badge-warning">Estimated COGS</span>' +
          '<button type="button" class="btn btn-sm" id="plExportCsvBtn">Export CSV</button>' +
          '<button type="button" class="btn btn-sm btn-primary" id="plPrintPdfBtn">Print PDF</button></div></div>' +
        '<div class="totals-summary-box">' +
          '<div class="totals-row"><span>Sales Revenue (Excl. Quotations)</span><strong>₹' + CMS.money(pl.salesRevenue) + '</strong></div>' +
          '<div class="totals-row"><span>GST Collected (on GST Invoices)</span><span>₹' + CMS.money(pl.gstCollected) + '</span></div>' +
          '<div class="totals-row"><span>Less: Sales Returns</span><span>- ₹' + CMS.money(pl.salesReturns) + '</span></div>' +
          '<div class="totals-row"><span>Net Sales Revenue</span><strong>₹' + CMS.money(pl.netSales) + '</strong></div>' +
          '<div class="totals-row"><span>Purchases / Estimated COGS</span><span>- ₹' + CMS.money(pl.cogs) + '</span></div>' +
          '<div class="totals-row"><span>Gross Profit</span><strong>₹' + CMS.money(pl.grossProfit) + '</strong></div>' +
          '<div class="totals-row"><span>Operating Expenses</span><span>- ₹' + CMS.money(pl.operatingExpenses) + '</span></div>' +
          '<div class="totals-row grand"><span>Net Profit (Estimated)</span><span>₹' + CMS.money(pl.netProfit) + '</span></div>' +
        '</div>' +
        '<div class="muted" style="margin-top:8px;font-size:12px">Active Inventory Lot Valuation: <strong>₹' + CMS.money(pl.stockValuation) + '</strong> • Revenue excludes unbilled quotations and is never computed from cash receipts alone.</div>' +
      '</div>';

    if ($('plPrintPdfBtn')) {
      $('plPrintPdfBtn').addEventListener('click', function () {
        document.body.classList.add('printing-report');
        setTimeout(function () {
          window.print();
          setTimeout(function () { document.body.classList.remove('printing-report'); }, 400);
        }, 60);
      });
    }
    if ($('plExportCsvBtn')) {
      $('plExportCsvBtn').addEventListener('click', function () {
        exportReportCsv('Profit_And_Loss_' + new Date().toISOString().slice(0, 10) + '.csv',
          ['Metric', 'Amount_INR'],
          [
            ['Sales Revenue', pl.salesRevenue],
            ['Sales Returns', pl.salesReturns],
            ['Net Sales', pl.netSales],
            ['Purchases / COGS', pl.cogs],
            ['Gross Profit', pl.grossProfit],
            ['Operating Expenses', pl.operatingExpenses],
            ['Net Profit (Estimated)', pl.netProfit],
            ['Stock Valuation', pl.stockValuation]
          ]);
      });
    }
  }

  var prevSwitch = CMS.switchView;
  CMS.switchView = function (view) {
    if (prevSwitch) prevSwitch(view);
    if (view === 'reports') renderReportsDashboard();
  };

  CMS.accounting = {
    getLedgerEntries: getLedgerEntries,
    appendJournal: appendJournal,
    getSalesReturns: getSalesReturns,
    recordSalesReturn: function (partyName, amount, note) {
      var arr = getSalesReturns();
      arr.unshift({ id: 'SRET-' + Date.now().toString(36).toUpperCase(), date: CMS.today(), ts: new Date().toISOString(), partyName: partyName, amount: Number(amount) || 0, note: note || '' });
      saveSalesReturns(arr);
      appendJournal({ txId: 'SR_' + arr[0].id, type: 'SALES_RETURN', party: partyName, credit: Number(amount) || 0, debit: 0, ref: arr[0].id });
      return arr[0];
    },
    getPayments: getPayments,
    recordPaymentReceipt: function (partyType, partyName, amount, mode) {
      var arr = getPayments();
      var r = { id: 'RCPT-' + Date.now().toString(36).toUpperCase(), date: CMS.today(), ts: new Date().toISOString(), partyType: partyType || 'customer', partyName: partyName, amount: Number(amount) || 0, mode: mode || 'UPI' };
      arr.unshift(r);
      savePayments(arr);
      appendJournal({ txId: 'PAY_' + r.id, type: 'PAYMENT', party: partyName, credit: r.partyType === 'customer' ? r.amount : 0, debit: r.partyType === 'supplier' ? r.amount : 0, ref: r.id });
      return r;
    },
    computeCustomerStatement: computeCustomerStatement,
    computeProfitAndLoss: computeProfitAndLoss,
    exportReportCsv: exportReportCsv,
    refreshReports: function () {
      if (typeof document === 'undefined') return;
      try { renderReportsDashboard(); } catch (e) {}
    }
  };
})();
