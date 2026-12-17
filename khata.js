/* ==========================================================================
   CASH MEMO STUDIO v35 — KHATA LEDGER, ANALYTICS & PARTY STATEMENT (khata.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var docTypeFilter = 'all';

  function populateMonths() {
    var sel = $('ledgerMonthFilter');
    if (!sel) return;
    var prev = sel.value || 'all', map = {};
    Object.values(CMS.state.memos).forEach(function (m) {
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
    var items = (m.items || []).filter(function (i) { return String(i.description || '').trim(); });
    var rows = items.map(function (it, idx) {
      var q = Number(it.qty) || 0, r = Number(it.rate) || 0;
      return '<tr><td>' + (idx + 1) + '</td><td><strong>' + CMS.esc(it.description) + '</strong></td><td>' + q + '</td><td class="text-right">₹' + CMS.money(r) + '</td><td class="text-right">₹' + CMS.money(q * r) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="text-center muted">No items</td></tr>';

    var body = '<div class="totals-summary-box" style="margin-bottom:12px">' +
      '<div class="totals-row"><span>Party</span><strong>' + CMS.esc(m.clientName || 'Walk-in') + '</strong></div>' +
      (m.location ? '<div class="totals-row"><span>Location</span><span>' + CMS.esc(m.location) + '</span></div>' : '') +
      (m.clientMobile ? '<div class="totals-row"><span>Mobile</span><span>' + CMS.esc(m.clientMobile) + '</span></div>' : '') +
      '<div class="totals-row"><span>Date</span><span>' + CMS.esc(m.memoDate || '') + '</span></div>' +
      '<div class="totals-row grand"><span>Net Total</span><span>₹' + CMS.money(m.netTotal) + '</span></div></div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Item</th><th>Qty</th><th class="text-right">Rate</th><th class="text-right">Amt</th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    var foot = (m.paymentStatus !== 'paid' ? '<button type="button" class="btn btn-wa" id="readerMarkPaidBtn">Mark Paid</button>' : '') +
      '<button type="button" class="btn" id="readerCloneBtn">Repeat Bill</button>' +
      '<button type="button" class="btn btn-primary" id="readerEditBtn">Edit Bill</button>';
    CMS.openGenericModal('Bill ' + m.memoNo, body, foot);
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
    var memos = Object.values(CMS.state.memos).filter(function (m) { return m && m.memoNo; });
    var map = {};
    memos.forEach(function (m) {
      var name = String(m.clientName || '').trim() || 'Walk-in Customer';
      var key = name.toUpperCase();
      if (!map[key]) map[key] = { name: name, bills: [], billed: 0, paid: 0, due: 0 };
      var net = Number(m.netTotal) || 0;
      var rec = m.paymentStatus === 'paid' ? net : (m.paymentStatus === 'partial' ? Math.max(0, Number(m.advanceAmount) || 0) : 0);
      map[key].bills.push(m); map[key].billed += net; map[key].paid += Math.min(net, rec); map[key].due += Math.max(0, net - rec);
    });
    var keys = Object.keys(map).sort();
    if (!keys.length) { CMS.showToast('No bills yet to generate a statement', 'error'); return; }
    var selKey = initialParty && map[initialParty.toUpperCase()] ? initialParty.toUpperCase() : keys[0];

    function renderStmt(k) {
      var p = map[k];
      var opts = keys.map(function (pk) { return '<option value="' + CMS.esc(pk) + '"' + (pk === k ? ' selected' : '') + '>' + CMS.esc(map[pk].name) + '</option>'; }).join('');
      var rows = p.bills.map(function (b) {
        return '<tr><td><strong>' + CMS.esc(b.memoNo) + '</strong></td><td>' + CMS.esc(b.memoDate || '') + '</td><td><span class="badge badge-' + (b.paymentStatus || 'none') + '">' + CMS.esc((b.paymentStatus || 'standard').toUpperCase()) + '</span></td><td class="text-right">₹' + CMS.money(b.netTotal) + '</td></tr>';
      }).join('');
      var body = '<div class="field" style="margin-bottom:12px"><label>Select Party</label><select id="stmtPartySel">' + opts + '</select></div>' +
        '<div class="grid-3" style="margin-bottom:12px">' +
          '<div class="kpi-card"><div class="kpi-label">Billed</div><div style="font-weight:800">₹' + CMS.money(p.billed) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Received</div><div style="font-weight:800;color:var(--success)">₹' + CMS.money(p.paid) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Pending Due</div><div style="font-weight:800;color:var(--danger)">₹' + CMS.money(p.due) + '</div></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bill No</th><th>Date</th><th>Status</th><th class="text-right">Amount</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      var foot = '<button type="button" class="btn btn-wa" id="stmtWaShareBtn">Share on WhatsApp</button>';
      CMS.openGenericModal('Party Ledger Statement', body, foot, 'modal-lg');
      $('stmtPartySel').addEventListener('change', function () { renderStmt(this.value); });
      $('stmtWaShareBtn').addEventListener('click', function () {
        var msg = '*Account Statement: ' + p.name + '*\nTotal Billed: ₹' + CMS.money(p.billed) + '\nReceived: ₹' + CMS.money(p.paid) + '\nPending Due: *₹' + CMS.money(p.due) + '*\nTotal Bills: ' + p.bills.length;
        window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
    }
    renderStmt(selKey);
  }

  function deleteBill(memoNo) {
    var rec = CMS.state.memos[memoNo];
    if (!rec) return;
    if (!confirm('Delete bill ' + memoNo + ' (' + (rec.clientName || 'Walk-in') + ')?')) return;
    CMS.state.deletedTombstones[memoNo] = new Date().toISOString();
    delete CMS.state.memos[memoNo];
    CMS.state.pendingSync = true;
    CMS.saveMemos();
    if (CMS.state.activeSavedKey === memoNo) CMS.editor.startNewBill();
    render();
    CMS.drive.pushIfConnected();
    CMS.showToast('Deleted ' + memoNo);
  }

  function exportCsv() {
    var list = Object.values(CMS.state.memos).filter(function (m) { return m && m.memoNo; });
    if (!list.length) { CMS.showToast('No bills to export', 'error'); return; }
    var lines = [['Bill No', 'Type', 'Date', 'Party', 'Location', 'Mobile', 'Status', 'Net Total']];
    list.forEach(function (m) {
      lines.push([m.memoNo, m.docType || 'cash_memo', m.memoDate || '', m.clientName || 'Walk-in', m.location || '', m.clientMobile || '', (m.paymentStatus || 'none').toUpperCase(), Number(m.netTotal || 0).toFixed(2)]
        .map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }));
    });
    var blob = new Blob(['\ufeff' + lines.map(function (r) { return r.join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'CashMemo_Khata_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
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
      var recType = m.docType || (/^GST[-_]/i.test(m.memoNo) ? 'gst' : (/^QUO[-_]/i.test(m.memoNo) ? 'quotation' : 'cash_memo'));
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

    var sales = 0, received = 0, pending = 0, monthsMap = {}, partyMap = {};
    filtered.forEach(function (m) {
      var net = Number(m.netTotal) || 0;
      sales += net;
      var rec = m.paymentStatus === 'paid' ? net : (m.paymentStatus === 'partial' ? Math.min(net, Math.max(0, Number(m.advanceAmount) || 0)) : 0);
      var due = m.paymentStatus === 'unpaid' ? net : (m.paymentStatus === 'partial' ? Math.max(0, net - rec) : 0);
      received += rec; pending += due;

      var mk = CMS.extractMonthKey(m.memoDate) || 'Recent';
      monthsMap[mk] = (monthsMap[mk] || 0) + net;
      var pn = String(m.clientName || '').trim() || 'Walk-in';
      if (!partyMap[pn]) partyMap[pn] = { name: pn, total: 0, due: 0, count: 0 };
      partyMap[pn].total += net; partyMap[pn].due += due; partyMap[pn].count++;
    });

    $('khataKpiGrid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total Billed</div><div class="kpi-value">₹' + CMS.money(sales, 0) + '</div><div class="kpi-sub">' + filtered.length + ' documents</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Received</div><div class="kpi-value" style="color:var(--success)">₹' + CMS.money(received, 0) + '</div><div class="kpi-sub">Paid + partial</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pending Due</div><div class="kpi-value" style="color:var(--danger)">₹' + CMS.money(pending, 0) + '</div><div class="kpi-sub">Receivables</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Collection Rate</div><div class="kpi-value">' + ((received + pending) > 0 ? Math.round((received / (received + pending)) * 100) : 100) + '%</div><div class="kpi-sub">Tracked bills</div></div>';

    // Monthly bar chart
    var mKeys = Object.keys(monthsMap).slice(-6);
    var maxM = mKeys.reduce(function (mx, k) { return Math.max(mx, monthsMap[k]); }, 1);
    $('khataMonthlyChart').innerHTML = mKeys.length
      ? mKeys.map(function (k) {
          var v = monthsMap[k], h = Math.max(10, Math.round((v / maxM) * 84));
          return '<div class="bar-col"><span class="bar-val">₹' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) + '</span><div class="bar-fill" style="height:' + h + '%"></div><span class="bar-lbl">' + CMS.esc(k.slice(0, 6)) + '</span></div>';
        }).join('')
      : '<div class="muted" style="margin:auto">Create bills to see monthly trends</div>';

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
      var isGst = (m.docType === 'gst' || /^GST[-_]/i.test(m.memoNo));
      return '<tr>' +
        '<td><strong>' + CMS.esc(m.memoNo) + '</strong> <span class="badge ' + (isGst ? 'badge-info' : '') + '">' + (isGst ? 'GST' : 'MEMO') + '</span></td>' +
        '<td>' + CMS.esc(m.memoDate || '') + '</td>' +
        '<td><strong>' + CMS.esc(m.clientName || 'Walk-in') + '</strong>' + (m.location ? '<div class="muted" style="font-size:11.5px">' + CMS.esc(m.location) + '</div>' : '') + '</td>' +
        '<td><span class="badge badge-' + st + '">' + (st === 'none' ? 'STANDARD' : st.toUpperCase()) + '</span></td>' +
        '<td class="text-right"><strong>₹' + CMS.money(m.netTotal) + '</strong></td>' +
        '<td class="text-right"><div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">' +
          ((st === 'unpaid' || st === 'partial') ? '<button type="button" class="btn btn-sm btn-wa k-rem" data-no="' + CMS.esc(m.memoNo) + '">Remind</button>' : '') +
          '<button type="button" class="btn btn-sm k-view" data-no="' + CMS.esc(m.memoNo) + '">View</button>' +
          '<button type="button" class="btn btn-sm btn-primary k-edit" data-no="' + CMS.esc(m.memoNo) + '">Edit</button>' +
          '<button type="button" class="btn btn-sm btn-danger k-del" data-no="' + CMS.esc(m.memoNo) + '">×</button>' +
        '</div></td></tr>';
    }).join('');

    tbody.querySelectorAll('.k-view').forEach(function (b) { b.addEventListener('click', function () { openQuickReader(b.dataset.no); }); });
    tbody.querySelectorAll('.k-edit').forEach(function (b) { b.addEventListener('click', function () { CMS.editor.loadBill(b.dataset.no, false); }); });
    tbody.querySelectorAll('.k-del').forEach(function (b) { b.addEventListener('click', function () { deleteBill(b.dataset.no); }); });
    tbody.querySelectorAll('.k-rem').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = CMS.state.memos[b.dataset.no];
        if (!m) return;
        var net = Number(m.netTotal) || 0, adv = m.paymentStatus === 'partial' ? Math.max(0, Number(m.advanceAmount) || 0) : 0;
        var due = Math.max(0, net - adv);
        var digits = String(m.clientMobile || '').replace(/\D+/g, '');
        if (digits.length === 10) digits = '91' + digits;
        var msg = 'Namaste ' + (m.clientName || 'Sir/Madam') + ',\nReminder from *' + (CMS.state.profile.shopName || 'Cash Memo Studio') + '* for *' + m.memoNo + '*.\nPending Balance: *₹' + CMS.money(due) + '*. Thank you!';
        window.open((digits ? 'https://wa.me/' + digits : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
    });
  }

  function init() {
    $('ledgerSearchInput').addEventListener('input', render);
    $('ledgerMonthFilter').addEventListener('change', render);
    $('ledgerStatusFilter').addEventListener('change', render);
    $('ledgerSortSelect').addEventListener('change', render);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('openPartyStmtBtn').addEventListener('click', function () { openPartyStatement(''); });
    $('khataSyncBtn').addEventListener('click', function () {
      CMS.drive.connectAndSync(true).then(function () { CMS.showToast('Synced with Google Drive'); })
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

  CMS.khata = { init: init, render: render, openPartyStatement: openPartyStatement };
})();
