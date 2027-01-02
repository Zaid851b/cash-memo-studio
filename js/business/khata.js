/* ==========================================================================
   CASH MEMO STUDIO v35.4 — KHATA LEDGER, ANALYTICS & PARTY STATEMENT (khata.js)
   Quotations Excluded from Sales/Receivables • Chronological 6-Month Chart
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var docTypeFilter = 'all';

  function computeBillFinancials(m) {
    var net = Math.max(0, Number(m && m.netTotal) || 0);
    var st = (m && m.paymentStatus) || 'none';
    var rec = 0, due = 0;
    if (st === 'paid') {
      rec = net; due = 0;
    } else if (st === 'unpaid') {
      rec = 0; due = net;
    } else if (st === 'partial') {
      var adv = Math.max(0, Number(m.advanceAmount) || 0);
      rec = Math.min(net, adv);
      due = Math.max(0, net - rec);
    }
    return { net: net, rec: rec, due: due };
  }

  function populateMonths() {
    var sel = $('ledgerMonthFilter');
    if (!sel) return;
    var prev = sel.value || 'all', map = {};
    Object.values(CMS.state.memos).forEach(function (m) {
      if (!m || !m.memoNo) return;
      var mk = CMS.extractMonthKey(m.memoDate);
      if (mk) map[mk] = CMS.parseMemoDate('01 ' + mk, m.updatedAt);
    });
    var sorted = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });
    sel.innerHTML = '<option value="all">All Months</option>' + sorted.map(function (mk) { return '<option value="' + CMS.esc(mk) + '">' + CMS.esc(mk) + '</option>'; }).join('');
    if (prev === 'all' || map[prev]) sel.value = prev;
  }

  function openQuickReader(memoNo) {
    var m = CMS.state.memos[memoNo];
    if (!m) return;
    var isQuote = CMS.getDocType(m) === 'quotation';
    var items = (m.items || []).filter(function (i) { return String(i.description || '').trim(); });
    var rows = items.map(function (it, idx) {
      var q = Math.max(0, Number(it.qty) || 0), r = Math.max(0, Number(it.rate) || 0);
      return '<tr><td>' + (idx + 1) + '</td><td><strong>' + CMS.esc(it.description) + '</strong></td><td>' + q + '</td><td class="text-right">₹' + CMS.money(r) + '</td><td class="text-right">₹' + CMS.money(q * r) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="text-center muted">No items</td></tr>';

    var body = '<div class="totals-summary-box" style="margin-bottom:12px">' +
      '<div class="totals-row"><span>Party</span><strong>' + CMS.esc(m.clientName || 'Walk-in') + '</strong></div>' +
      (m.location ? '<div class="totals-row"><span>Location</span><span>' + CMS.esc(m.location) + '</span></div>' : '') +
      (m.clientMobile ? '<div class="totals-row"><span>Mobile</span><span>' + CMS.esc(m.clientMobile) + '</span></div>' : '') +
      '<div class="totals-row"><span>Date</span><span>' + CMS.esc(m.memoDate || '') + '</span></div>' +
      '<div class="totals-row grand"><span>' + (isQuote ? 'Estimated Total' : 'Net Total') + '</span><span>₹' + CMS.money(m.netTotal) + '</span></div></div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Item</th><th>Qty</th><th class="text-right">Rate</th><th class="text-right">Amt</th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    var foot = (isQuote ? '<button type="button" class="btn btn-primary" id="readerConvertGstBtn">→ GST Invoice</button><button type="button" class="btn" id="readerConvertMemoBtn">→ Cash Memo</button>' : '') +
      (!isQuote && m.paymentStatus !== 'paid' ? '<button type="button" class="btn btn-wa" id="readerMarkPaidBtn">Mark Paid</button>' : '') +
      '<button type="button" class="btn" id="readerCloneBtn">Repeat Bill</button>' +
      '<button type="button" class="btn btn-primary" id="readerEditBtn">Edit Bill</button>';
    CMS.openGenericModal((isQuote ? 'Quotation ' : 'Bill ') + m.memoNo, body, foot);
    if ($('readerConvertGstBtn')) {
      $('readerConvertGstBtn').addEventListener('click', function () { CMS.closeModal('genericModal'); CMS.editor.convertQuotationTo(memoNo, 'gst'); });
    }
    if ($('readerConvertMemoBtn')) {
      $('readerConvertMemoBtn').addEventListener('click', function () { CMS.closeModal('genericModal'); CMS.editor.convertQuotationTo(memoNo, 'cash_memo'); });
    }
    if ($('readerMarkPaidBtn')) {
      $('readerMarkPaidBtn').addEventListener('click', function () {
        m.paymentStatus = 'paid'; m.updatedAt = new Date().toISOString();
        CMS.state.pendingSync = true; CMS.saveMemos();
        CMS.closeModal('genericModal'); render(); CMS.refreshDashboard();
        CMS.drive.pushIfConnected(); CMS.showToast(m.memoNo + ' marked Paid');
      });
    }
    $('readerEditBtn').addEventListener('click', function () { CMS.closeModal('genericModal'); CMS.editor.loadBill(memoNo, false); });
    $('readerCloneBtn').addEventListener('click', function () { CMS.closeModal('genericModal'); CMS.editor.loadBill(memoNo, true); });
  }

  function openPartyStatement(initialParty) {
    // Exclude Quotations from Party Ledger Statement
    var memos = Object.values(CMS.state.memos).filter(function (m) {
      return m && m.memoNo && CMS.getDocType(m) !== 'quotation';
    }).sort(function (a, b) {
      return CMS.parseMemoDate(b.memoDate, b.updatedAt) - CMS.parseMemoDate(a.memoDate, a.updatedAt);
    });
    var map = {};
    memos.forEach(function (m) {
      var name = String(m.clientName || '').trim() || 'Walk-in Customer';
      var key = name.toUpperCase();
      if (!map[key]) map[key] = { name: name, mobile: String(m.clientMobile || '').trim(), bills: [], billed: 0, paid: 0, due: 0 };
      if (!map[key].mobile && m.clientMobile) map[key].mobile = String(m.clientMobile).trim();
      var fin = computeBillFinancials(m);
      map[key].bills.push(m);
      map[key].billed = CMS.round2(map[key].billed + fin.net);
      map[key].paid = CMS.round2(map[key].paid + fin.rec);
      map[key].due = CMS.round2(map[key].due + fin.due);
    });
    if (CMS.accounting) {
      var stmtReceipts = typeof CMS.accounting.getReceipts === 'function' ? CMS.accounting.getReceipts() : [];
      var stmtReturns = typeof CMS.accounting.getSalesReturns === 'function' ? CMS.accounting.getSalesReturns() : [];
      (stmtReceipts || []).forEach(function (r) {
        var rk = String((r && r.partyName) || '').trim().toUpperCase();
        if (!rk || !map[rk]) return;
        var amt = Math.max(0, Number(r.amount) || 0);
        map[rk].paid = CMS.round2(map[rk].paid + amt);
        map[rk].due = Math.max(0, CMS.round2(map[rk].due - amt));
      });
      (stmtReturns || []).forEach(function (sr) {
        var sk = String((sr && sr.partyName) || '').trim().toUpperCase();
        if (!sk || !map[sk]) return;
        var amt = Math.max(0, Number(sr.amount) || 0);
        map[sk].due = Math.max(0, CMS.round2(map[sk].due - amt));
      });
    }
    var keys = Object.keys(map).sort();
    if (!keys.length) { CMS.showToast('No sales bills yet to generate a statement', 'error'); return; }
    var selKey = initialParty && map[initialParty.trim().toUpperCase()] ? initialParty.trim().toUpperCase() : keys[0];

    function renderStmt(k) {
      var p = map[k];
      var opts = keys.map(function (pk) { return '<option value="' + CMS.esc(pk) + '"' + (pk === k ? ' selected' : '') + '>' + CMS.esc(map[pk].name) + '</option>'; }).join('');
      var rows = p.bills.map(function (b) {
        var st = b.paymentStatus || 'none';
        return '<tr><td><strong>' + CMS.esc(b.memoNo) + '</strong></td><td>' + CMS.esc(b.memoDate || '') + '</td><td><span class="badge badge-' + st + '">' + CMS.esc(st === 'none' ? 'STANDARD' : st.toUpperCase()) + '</span></td><td class="text-right">₹' + CMS.money(b.netTotal) + '</td></tr>';
      }).join('');
      var body = '<div class="field" style="margin-bottom:12px"><label>Select Party</label><select id="stmtPartySel">' + opts + '</select></div>' +
        '<div class="grid-3" style="margin-bottom:12px">' +
          '<div class="kpi-card"><div class="kpi-label">Billed</div><div style="font-weight:800">₹' + CMS.money(p.billed) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Received</div><div style="font-weight:800;color:var(--success)">₹' + CMS.money(p.paid) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Pending Due</div><div style="font-weight:800;color:var(--danger)">₹' + CMS.money(p.due) + '</div></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bill No</th><th>Date</th><th>Status</th><th class="text-right">Amount</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      var foot = '<button type="button" class="btn" id="stmtRecPayBtn">+ Receipt</button>' +
        '<button type="button" class="btn" id="stmtSaleRetBtn">+ Sales Return</button>' +
        '<button type="button" class="btn btn-wa" id="stmtWaShareBtn">WhatsApp</button>';
      CMS.openGenericModal('Party Ledger Statement', body, foot, 'modal-lg');
      $('stmtPartySel').addEventListener('change', function () { renderStmt(this.value); });
      if ($('stmtRecPayBtn')) {
        $('stmtRecPayBtn').addEventListener('click', function () { openReceiptModal(p.name); });
      }
      if ($('stmtSaleRetBtn')) {
        $('stmtSaleRetBtn').addEventListener('click', function () { openSalesReturnModal(p.name); });
      }
      $('stmtWaShareBtn').addEventListener('click', function () {
        var digits = String(p.mobile || '').replace(/\D+/g, '');
        if (digits.length === 10) digits = '91' + digits;
        var msg = '*Account Statement: ' + p.name + '*\nTotal Billed: ₹' + CMS.money(p.billed) + '\nReceived: ₹' + CMS.money(p.paid) + '\nPending Due: *₹' + CMS.money(p.due) + '*\nTotal Bills: ' + p.bills.length;
        window.open((digits ? 'https://wa.me/' + digits : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
    }
    renderStmt(selKey);
  }

  function openReceiptModal(defaultParty) {
    var parties = Object.values(CMS.state.parties || {}).map(function (p) { return p.name; }).sort();
    var opts = parties.map(function (n) { return '<option value="' + CMS.esc(n) + '"' + (n === defaultParty ? ' selected' : '') + '>' + CMS.esc(n) + '</option>'; }).join('');
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Party / Customer</label><input id="rcptParty" type="text" list="rcptPartyList" value="' + CMS.esc(defaultParty || '') + '" placeholder="Select or type party"><datalist id="rcptPartyList">' + opts + '</datalist></div>' +
      '<div class="grid-2">' +
        '<div class="field"><label>Amount Received (₹) *</label><input id="rcptAmt" type="number" min="0.01" step="0.01" placeholder="0.00"></div>' +
        '<div class="field"><label>Payment Mode</label><select id="rcptMode"><option value="UPI">UPI</option><option value="Cash">Cash</option><option value="Bank / NEFT">Bank / NEFT</option><option value="Cheque">Cheque</option></select></div>' +
      '</div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="rcptSaveBtn">Save Receipt</button>';
    CMS.openGenericModal('Record Payment Receipt', body, foot, 'modal-sm');
    $('rcptSaveBtn').addEventListener('click', function () {
      var pn = ($('rcptParty').value || '').trim();
      var amt = Number($('rcptAmt').value || 0);
      if (!pn || !Number.isFinite(amt) || amt <= 0) { CMS.showToast('Enter valid party name and amount', 'error'); return; }
      if (CMS.accounting && CMS.accounting.recordPaymentReceipt) {
        CMS.accounting.recordPaymentReceipt('customer', pn, amt, $('rcptMode').value);
      }
      CMS.closeModal('genericModal');
      render();
      if (CMS.refreshDashboard) CMS.refreshDashboard();
      CMS.showToast('Receipt ₹' + CMS.money(amt) + ' saved for ' + pn);
    });
  }

  function openSalesReturnModal(defaultParty) {
    var parties = Object.values(CMS.state.parties || {}).map(function (p) { return p.name; }).sort();
    var opts = parties.map(function (n) { return '<option value="' + CMS.esc(n) + '"' + (n === defaultParty ? ' selected' : '') + '>' + CMS.esc(n) + '</option>'; }).join('');
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Party / Customer</label><input id="sretParty" type="text" list="sretPartyList" value="' + CMS.esc(defaultParty || '') + '" placeholder="Select or type party"><datalist id="sretPartyList">' + opts + '</datalist></div>' +
      '<div class="field" style="margin-bottom:10px"><label>Return / Credit Note Amount (₹) *</label><input id="sretAmt" type="number" min="0.01" step="0.01" placeholder="0.00"></div>' +
      '<div class="field"><label>Reason / Item Note</label><input id="sretNote" type="text" placeholder="e.g. Damaged bearing returned"></div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="sretSaveBtn">Save Sales Return</button>';
    CMS.openGenericModal('Record Sales Return', body, foot, 'modal-sm');
    $('sretSaveBtn').addEventListener('click', function () {
      var pn = ($('sretParty').value || '').trim();
      var amt = Number($('sretAmt').value || 0);
      if (!pn || !Number.isFinite(amt) || amt <= 0) { CMS.showToast('Enter valid party name and return amount', 'error'); return; }
      if (CMS.accounting && CMS.accounting.recordSalesReturn) {
        CMS.accounting.recordSalesReturn(pn, amt, $('sretNote').value.trim());
      }
      CMS.closeModal('genericModal');
      render();
      if (CMS.refreshDashboard) CMS.refreshDashboard();
      CMS.showToast('Sales Return ₹' + CMS.money(amt) + ' saved');
    });
  }

  function deleteBill(memoNo) {
    var rec = CMS.state.memos[memoNo];
    if (!rec) return;
    if (!confirm('Delete bill ' + memoNo + ' (' + (rec.clientName || 'Walk-in') + ')?')) return;
    if (CMS.bearingSuite && CMS.bearingSuite.reverseStockForSale) {
      try { CMS.bearingSuite.reverseStockForSale(memoNo, 'Deleted'); } catch (e) {}
    }
    CMS.state.deletedTombstones[memoNo] = new Date().toISOString();
    delete CMS.state.memos[memoNo];
    CMS.state.pendingSync = true;
    CMS.saveMemos();
    if (CMS.state.activeSavedKey === memoNo) CMS.editor.startNewBill();
    render();
    if (CMS.refreshDashboard) CMS.refreshDashboard();
    CMS.drive.pushIfConnected();
    CMS.showToast('Deleted ' + memoNo);
  }

  function exportCsv() {
    var list = Object.values(CMS.state.memos).filter(function (m) { return m && m.memoNo; })
      .sort(function (a, b) { return CMS.parseMemoDate(b.memoDate, b.updatedAt) - CMS.parseMemoDate(a.memoDate, a.updatedAt); });
    if (!list.length) { CMS.showToast('No bills to export', 'error'); return; }
    var lines = [['Bill No', 'Type', 'Date', 'Party', 'Location', 'Mobile', 'Status', 'Net Total', 'Received', 'Pending Due'].map(CMS.sanitizeCsvCell)];
    list.forEach(function (m) {
      var dt = CMS.getDocType(m);
      var fin = dt === 'quotation' ? { net: Number(m.netTotal || 0), rec: 0, due: 0 } : computeBillFinancials(m);
      lines.push([
        m.memoNo, dt, m.memoDate || '', m.clientName || 'Walk-in', m.location || '', m.clientMobile || '',
        dt === 'quotation' ? 'QUOTATION' : (m.paymentStatus || 'none').toUpperCase(),
        fin.net.toFixed(2), fin.rec.toFixed(2), fin.due.toFixed(2)
      ].map(CMS.sanitizeCsvCell));
    });
    var blob = new Blob(['\ufeff' + lines.map(function (r) { return r.join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url;
    a.download = 'CashMemo_Khata_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    CMS.showToast('CSV exported');
  }

  function render() {
    populateMonths();
    var q = ($('ledgerSearchInput').value || '').trim().toLowerCase();
    var month = $('ledgerMonthFilter').value || 'all';
    var status = $('ledgerStatusFilter').value || 'all';
    var sortBy = $('ledgerSortSelect').value || 'date_desc';

    var filtered = Object.values(CMS.state.memos).filter(function (m) {
      if (!m || !m.memoNo) return false;
      var recType = CMS.getDocType(m);
      if (docTypeFilter !== 'all' && recType !== docTypeFilter) return false;
      if (month !== 'all' && CMS.extractMonthKey(m.memoDate) !== month) return false;
      if (status !== 'all' && (m.paymentStatus || 'none') !== status) return false;
      if (q) {
        var hay = [m.memoNo, m.clientName, m.location, m.clientMobile, m.memoDate].join(' ').toLowerCase();
        var itemHit = (m.items || []).some(function (i) { return String(i.description || '').toLowerCase().indexOf(q) !== -1; });
        if (hay.indexOf(q) === -1 && !itemHit) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (sortBy === 'date_asc') return CMS.parseMemoDate(a.memoDate, a.updatedAt) - CMS.parseMemoDate(b.memoDate, b.updatedAt);
      if (sortBy === 'amount_desc') return (Number(b.netTotal) || 0) - (Number(a.netTotal) || 0);
      if (sortBy === 'amount_asc') return (Number(a.netTotal) || 0) - (Number(b.netTotal) || 0);
      return CMS.parseMemoDate(b.memoDate, b.updatedAt) - CMS.parseMemoDate(a.memoDate, a.updatedAt);
    });

    // IMPORTANT: Quotations are NEVER counted as actual sales, received payments, or receivables
    var sales = 0, received = 0, pending = 0, salesCount = 0, monthsMap = {}, partyMap = {};
    filtered.forEach(function (m) {
      if (CMS.getDocType(m) === 'quotation') return;
      var fin = computeBillFinancials(m);
      salesCount++;
      sales = CMS.round2(sales + fin.net);
      received = CMS.round2(received + fin.rec);
      pending = CMS.round2(pending + fin.due);

      var mk = CMS.extractMonthKey(m.memoDate);
      if (mk) {
        if (!monthsMap[mk]) monthsMap[mk] = { total: 0, ts: CMS.parseMemoDate('01 ' + mk, m.updatedAt) };
        monthsMap[mk].total = CMS.round2(monthsMap[mk].total + fin.net);
      }
      var pn = String(m.clientName || '').trim() || 'Walk-in';
      var pKey = pn.toUpperCase();
      if (!partyMap[pKey]) partyMap[pKey] = { name: pn, total: 0, due: 0, count: 0 };
      partyMap[pKey].total = CMS.round2(partyMap[pKey].total + fin.net);
      partyMap[pKey].due = CMS.round2(partyMap[pKey].due + fin.due);
      partyMap[pKey].count++;
    });

    if (CMS.accounting) {
      var kReceipts = typeof CMS.accounting.getReceipts === 'function' ? CMS.accounting.getReceipts() : [];
      var kReturns = typeof CMS.accounting.getSalesReturns === 'function' ? CMS.accounting.getSalesReturns() : [];
      (kReceipts || []).forEach(function (r) {
        var amt = Math.max(0, Number(r && r.amount) || 0);
        if (amt <= 0) return;
        received = CMS.round2(received + amt);
        pending = Math.max(0, CMS.round2(pending - amt));
        var pk = String((r && r.partyName) || '').trim().toUpperCase();
        if (pk && partyMap[pk]) {
          partyMap[pk].due = Math.max(0, CMS.round2(partyMap[pk].due - amt));
        }
      });
      (kReturns || []).forEach(function (sr) {
        var amt = Math.max(0, Number(sr && sr.amount) || 0);
        if (amt <= 0) return;
        pending = Math.max(0, CMS.round2(pending - amt));
        var pk = String((sr && sr.partyName) || '').trim().toUpperCase();
        if (pk && partyMap[pk]) {
          partyMap[pk].due = Math.max(0, CMS.round2(partyMap[pk].due - amt));
        }
      });
    }

    $('khataKpiGrid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total Billed</div><div class="kpi-value">₹' + CMS.money(sales, 0) + '</div><div class="kpi-sub">' + salesCount + ' sales bill' + (salesCount === 1 ? '' : 's') + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Received</div><div class="kpi-value" style="color:var(--success)">₹' + CMS.money(received, 0) + '</div><div class="kpi-sub">Paid + partial</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pending Due</div><div class="kpi-value" style="color:var(--danger)">₹' + CMS.money(pending, 0) + '</div><div class="kpi-sub">Receivables</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Collection Rate</div><div class="kpi-value">' + ((received + pending) > 0 ? Math.round((received / (received + pending)) * 100) : 100) + '%</div><div class="kpi-sub">Tracked bills</div></div>';

    // Monthly bar chart: ALWAYS latest 6 months in strict chronological order (oldest -> newest)
    var mKeys = Object.keys(monthsMap)
      .sort(function (a, b) { return monthsMap[a].ts - monthsMap[b].ts; })
      .slice(-6);
    var maxM = mKeys.reduce(function (mx, k) { return Math.max(mx, monthsMap[k].total); }, 1);
    $('khataMonthlyChart').innerHTML = mKeys.length
      ? mKeys.map(function (k) {
          var v = monthsMap[k].total, h = Math.max(10, Math.round((v / maxM) * 84));
          return '<div class="bar-col"><span class="bar-val">₹' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) + '</span><div class="bar-fill" style="height:' + h + '%"></div><span class="bar-lbl">' + CMS.esc(k.slice(0, 6)) + '</span></div>';
        }).join('')
      : '<div class="muted" style="margin:auto">Create sales bills to see monthly trends</div>';

    // Party dues
    var topParties = Object.values(partyMap).sort(function (a, b) { return b.due - a.due || b.total - a.total; }).slice(0, 6);
    $('khataPartyDuesList').innerHTML = topParties.length
      ? topParties.map(function (p) {
          return '<div class="cmd-row" data-party-filter="' + CMS.esc(p.name) + '"><span>' + CMS.esc(p.name) + ' <small class="muted">(' + p.count + ')</small></span>' +
            '<strong style="color:' + (p.due > 0 ? 'var(--danger)' : 'var(--success)') + '">' + (p.due > 0 ? 'Due ₹' + CMS.money(p.due, 0) : '₹' + CMS.money(p.total, 0)) + '</strong></div>';
        }).join('')
      : '<div class="muted">No party dues yet</div>';

    $('khataPartyDuesList').querySelectorAll('[data-party-filter]').forEach(function (el) {
      el.addEventListener('click', function () { $('ledgerSearchInput').value = el.dataset.partyFilter; render(); });
    });

    $('khataCountBadge').textContent = filtered.length;
    var tbody = $('khataTableBody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state"><h4>No matching bills</h4><p>Adjust your filters or create a new Cash Memo or GST Invoice.</p></div></td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (m) {
      var st = m.paymentStatus || 'none';
      var dt = CMS.getDocType(m);
      var typeBadge = dt === 'gst'
        ? '<span class="badge badge-info">GST</span>'
        : (dt === 'quotation' ? '<span class="badge badge-quote">QUOTE</span>' : '<span class="badge">MEMO</span>');
      var statusCell = dt === 'quotation'
        ? '<span class="badge badge-quote">ESTIMATE</span>'
        : '<span class="badge badge-' + st + '">' + (st === 'none' ? 'STANDARD' : st.toUpperCase()) + '</span>';
      return '<tr>' +
        '<td><strong>' + CMS.esc(m.memoNo) + '</strong> ' + typeBadge + '</td>' +
        '<td>' + CMS.esc(m.memoDate || '') + '</td>' +
        '<td><strong>' + CMS.esc(m.clientName || 'Walk-in') + '</strong>' + (m.location ? '<div class="muted" style="font-size:11.5px">' + CMS.esc(m.location) + '</div>' : '') + '</td>' +
        '<td>' + statusCell + '</td>' +
        '<td class="text-right"><strong>₹' + CMS.money(m.netTotal) + '</strong></td>' +
        '<td class="text-right"><div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">' +
          ((dt !== 'quotation' && (st === 'unpaid' || st === 'partial')) ? '<button type="button" class="btn btn-sm btn-wa k-rem" data-no="' + CMS.esc(m.memoNo) + '">Remind</button>' : '') +
          '<button type="button" class="btn btn-sm k-view" data-no="' + CMS.esc(m.memoNo) + '">View</button>' +
          '<button type="button" class="btn btn-sm btn-primary k-edit" data-no="' + CMS.esc(m.memoNo) + '">Edit</button>' +
          '<button type="button" class="btn btn-sm btn-danger k-del" data-no="' + CMS.esc(m.memoNo) + '">×</button>' +
        '</div></td></tr>';
    }).join('');
  }

  function init() {
    if ($('khataReceiptBtn')) $('khataReceiptBtn').addEventListener('click', function () { openReceiptModal(''); });
    if ($('khataReturnBtn')) $('khataReturnBtn').addEventListener('click', function () { openSalesReturnModal(''); });
    var khataSearchTimer = null;
    $('ledgerSearchInput').addEventListener('input', function () {
      clearTimeout(khataSearchTimer);
      khataSearchTimer = setTimeout(render, 150);
    });
    var khataTbody = $('khataTableBody');
    if (khataTbody) {
      khataTbody.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button[data-no]') : null;
        if (!btn) return;
        var no = btn.dataset.no;
        if (btn.classList.contains('k-view')) { openQuickReader(no); return; }
        if (btn.classList.contains('k-edit')) { CMS.editor.loadBill(no, false); return; }
        if (btn.classList.contains('k-del')) { deleteBill(no); return; }
        if (btn.classList.contains('k-rem')) {
          var m = CMS.state.memos[no];
          if (!m) return;
          var fin = computeBillFinancials(m);
          var digits = String(m.clientMobile || '').replace(/\D+/g, '');
          if (digits.length === 10) digits = '91' + digits;
          var msg = 'Namaste ' + (m.clientName || 'Sir/Madam') + ',\nReminder from *' + (CMS.state.profile.shopName || 'Cash Memo Studio') + '* for *' + m.memoNo + '*.\nPending Balance: *₹' + CMS.money(fin.due) + '*. Thank you!';
          window.open((digits ? 'https://wa.me/' + digits : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
        }
      });
    }
    $('ledgerMonthFilter').addEventListener('change', render);
    $('ledgerStatusFilter').addEventListener('change', render);
    $('ledgerSortSelect').addEventListener('change', render);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('openPartyStmtBtn').addEventListener('click', function () { openPartyStatement(''); });
    $('khataSyncBtn').addEventListener('click', function () {
      CMS.drive.connectAndSync(false).then(function () { CMS.showToast('Synced with Google Drive'); })
        .catch(function (e) { CMS.showToast(e.message || 'Sync error', 'error'); });
    });
    $('khataDocTypePills').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        docTypeFilter = btn.dataset.dtype;
        $('khataDocTypePills').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        render();
      });
    });
  }

  CMS.khata = { init: init, render: render, openPartyStatement: openPartyStatement, openReceiptModal: openReceiptModal, openSalesReturnModal: openSalesReturnModal, computeBillFinancials: computeBillFinancials };
})();
