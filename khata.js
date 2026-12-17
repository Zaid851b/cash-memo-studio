/* ==========================================================================
   CASH MEMO STUDIO — DASHBOARD, KHATA LEDGER & ANALYTICS (khata.js)
   ========================================================================== */
(function () {
  'use strict';

  var docFilter = 'all';
  var statusFilter = 'all';

  function $(id) { return document.getElementById(id); }

  function getAllMemos() {
    return Object.values(CMS.state.memos).filter(function (m) { return m && m.memoNo; });
  }

  function calcStats(list) {
    var sales = 0, received = 0, due = 0, qty = 0, monthTotals = {}, parties = {};
    list.forEach(function (m) {
      var net = Number(m.netTotal) || 0;
      sales += net;
      var rec = 0;
      if (m.paymentStatus === 'paid') rec = net;
      else if (m.paymentStatus === 'partial') rec = Math.min(net, Math.max(0, Number(m.advanceAmount) || 0));
      received += rec;
      if (m.paymentStatus === 'unpaid') due += net;
      else if (m.paymentStatus === 'partial' && net > rec) due += (net - rec);

      var mk = CMS.extractMonthKey(m.memoDate) || 'Recent';
      monthTotals[mk] = (monthTotals[mk] || 0) + net;

      var pn = (m.clientName || '').trim() || 'Walk-in Client';
      if (!parties[pn]) parties[pn] = { name: pn, total: 0, paid: 0, due: 0, count: 0, bills: [] };
      parties[pn].total += net;
      parties[pn].paid += rec;
      if (m.paymentStatus === 'unpaid') parties[pn].due += net;
      else if (m.paymentStatus === 'partial' && net > rec) parties[pn].due += (net - rec);
      parties[pn].count += 1;
      parties[pn].bills.push(m);

      if (Array.isArray(m.items)) {
        m.items.forEach(function (it) { qty += Math.max(0, Number(it.qty) || 0); });
      }
    });
    return { sales: sales, received: received, due: due, qty: qty, monthTotals: monthTotals, parties: parties };
  }

  function renderDashboard() {
    var all = getAllMemos().sort(function (a, b) {
      return CMS.parseMemoDateToTs(b.memoDate, b.updatedAt) - CMS.parseMemoDateToTs(a.memoDate, a.updatedAt);
    });
    var st = calcStats(all);

    $('dashKpiSales').textContent = '₹' + CMS.money(st.sales, 0);
    $('dashKpiSalesMeta').textContent = all.length + ' total bill' + (all.length === 1 ? '' : 's');
    $('dashKpiReceived').textContent = '₹' + CMS.money(st.received, 0);
    $('dashKpiDue').textContent = '₹' + CMS.money(st.due, 0);
    $('dashKpiQty').textContent = st.qty + ' pcs';

    // Monthly bar chart
    var mKeys = Object.keys(st.monthTotals).slice(-6);
    var maxV = mKeys.reduce(function (mx, k) { return Math.max(mx, st.monthTotals[k]); }, 1);
    $('dashBarChart').innerHTML = mKeys.length
      ? mKeys.map(function (mk) {
          var v = st.monthTotals[mk], h = Math.max(10, Math.round((v / maxV) * 86));
          var shortV = v >= 1000 ? '₹' + (v / 1000).toFixed(1) + 'k' : '₹' + Math.round(v);
          return '<div class="bar-col" title="' + CMS.esc(mk) + ': ₹' + CMS.money(v) + '"><div class="bar-val">' + shortV + '</div><div class="bar-fill" style="height:' + h + '%"></div><div class="bar-lbl">' + CMS.esc(mk.slice(0, 6)) + '</div></div>';
        }).join('')
      : '<div class="empty-state" style="width:100%;padding:20px"><p>Create a bill or load demo data to view sales trends.</p></div>';

    // Collection Donut
    var tracked = st.received + st.due;
    var pct = tracked > 0 ? Math.min(100, Math.round((st.received / tracked) * 100)) : (st.sales > 0 ? 100 : 0);
    var r = 44, circ = 2 * Math.PI * r, offset = circ - (pct / 100) * circ;
    $('dashDonutMount').innerHTML =
      '<div class="donut-wrap">' +
        '<div class="donut-svg-box"><svg width="112" height="112" viewBox="0 0 112 112" style="transform:rotate(-90deg)">' +
          '<circle cx="56" cy="56" r="' + r + '" fill="none" stroke="var(--danger-soft)" stroke-width="11"/>' +
          '<circle cx="56" cy="56" r="' + r + '" fill="none" stroke="var(--success)" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
        '</svg><div class="donut-center"><div class="donut-pct">' + pct + '%</div><div class="donut-sub">Collected</div></div></div>' +
        '<div class="donut-legend">' +
          '<div class="donut-legend-row"><span><span class="legend-dot" style="background:var(--success)"></span>Received</span><strong>₹' + CMS.money(st.received, 0) + '</strong></div>' +
          '<div class="donut-legend-row"><span><span class="legend-dot" style="background:var(--danger)"></span>Pending</span><strong>₹' + CMS.money(st.due, 0) + '</strong></div>' +
          '<div class="donut-legend-row"><span><span class="legend-dot" style="background:var(--accent)"></span>Parties</span><strong>' + Object.keys(st.parties).length + '</strong></div>' +
        '</div>' +
      '</div>';

    // Top Pending Parties
    var topParties = Object.values(st.parties).sort(function (a, b) { return b.due - a.due || b.total - a.total; }).slice(0, 5);
    $('dashPartyList').innerHTML = topParties.length
      ? topParties.map(function (p) {
          return '<div class="donut-legend-row" style="padding:7px 0;border-bottom:1px solid var(--border);cursor:pointer" data-p="' + CMS.esc(p.name) + '">' +
            '<div><strong>' + CMS.esc(p.name) + '</strong><div class="muted" style="font-size:11px">' + p.count + ' bills</div></div>' +
            '<div style="font-weight:700;color:' + (p.due > 0 ? 'var(--danger)' : 'var(--success)') + '">' + (p.due > 0 ? 'Due ₹' + CMS.money(p.due, 0) : 'Clear') + '</div></div>';
        }).join('')
      : '<div class="muted" style="font-size:12.5px;padding:10px 0">No parties yet.</div>';

    $('dashPartyList').querySelectorAll('[data-p]').forEach(function (el) {
      el.addEventListener('click', function () {
        $('khSearch').value = el.dataset.p;
        if (window.CMSApp) CMSApp.navigate('khata');
      });
    });

    // Recent Bills
    var recent = all.slice(0, 6);
    $('dashRecentTbody').innerHTML = recent.length
      ? recent.map(function (m) {
          var badgeCls = m.paymentStatus === 'paid' ? 'badge-success' : (m.paymentStatus === 'unpaid' ? 'badge-danger' : (m.paymentStatus === 'partial' ? 'badge-warning' : ''));
          return '<tr>' +
            '<td data-label="Bill No"><strong>' + CMS.esc(m.memoNo) + '</strong></td>' +
            '<td data-label="Date">' + CMS.esc(m.memoDate || '') + '</td>' +
            '<td data-label="Customer">' + CMS.esc((m.clientName || '').trim() || 'Walk-in') + '</td>' +
            '<td data-label="Status"><span class="badge ' + badgeCls + '">' + CMS.esc((m.paymentStatus || 'standard').toUpperCase()) + '</span></td>' +
            '<td data-label="Amount" class="text-right"><strong>₹' + CMS.money(m.netTotal) + '</strong></td>' +
            '<td class="text-right no-label"><button type="button" class="btn btn-sm dash-open-btn" data-no="' + CMS.esc(m.memoNo) + '">Edit</button></td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="6"><div class="empty-state"><h3>No bills yet</h3><p>Create your first Cash Memo or GST Tax Invoice, or load sample data to explore.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button type="button" class="btn btn-primary btn-sm" id="dashEmptyNewBtn">+ New Bill</button><button type="button" class="btn btn-sm" id="dashEmptyDemoBtn">Load Demo Data</button></div></div></td></tr>';

    $('dashRecentTbody').querySelectorAll('.dash-open-btn').forEach(function (b) {
      b.addEventListener('click', function () { CMSEditor.loadMemo(b.dataset.no, false); });
    });
    if ($('dashEmptyNewBtn')) $('dashEmptyNewBtn').addEventListener('click', function () { CMSEditor.startNewBill(); });
    if ($('dashEmptyDemoBtn')) $('dashEmptyDemoBtn').addEventListener('click', function () { CMS.loadDemoShowcase(); CMSApp.refreshAllViews(); CMSApp.toast('Demo showcase data loaded', 'success'); });
  }

  function populateMonths() {
    var sel = $('khMonthFilter'), prev = sel.value || 'all', map = {};
    getAllMemos().forEach(function (m) {
      var mk = CMS.extractMonthKey(m.memoDate);
      if (mk) map[mk] = CMS.parseMemoDateToTs('01 ' + mk, m.updatedAt);
    });
    var sorted = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });
    sel.innerHTML = '<option value="all">All Months</option>' + sorted.map(function (mk) { return '<option value="' + CMS.esc(mk) + '">' + CMS.esc(mk) + '</option>'; }).join('');
    if (prev === 'all' || map[prev]) sel.value = prev;
  }

  function renderKhata() {
    populateMonths();
    var q = ($('khSearch').value || '').trim().toLowerCase();
    var month = $('khMonthFilter').value || 'all';
    var sort = $('khSort').value || 'date_desc';

    var list = getAllMemos().filter(function (m) {
      var recType = m.docType || (/^GST[-_]/i.test(m.memoNo) ? 'gst' : 'cash_memo');
      if (docFilter !== 'all' && recType !== docFilter) return false;
      var st = m.paymentStatus || 'none';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (month !== 'all' && CMS.extractMonthKey(m.memoDate) !== month) return false;
      if (q) {
        var hit = String(m.memoNo).toLowerCase().indexOf(q) !== -1 ||
          String(m.clientName || '').toLowerCase().indexOf(q) !== -1 ||
          String(m.location || '').toLowerCase().indexOf(q) !== -1 ||
          String(m.clientMobile || '').toLowerCase().indexOf(q) !== -1 ||
          (Array.isArray(m.items) && m.items.some(function (it) { return String(it.description || '').toLowerCase().indexOf(q) !== -1; }));
        if (!hit) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (sort === 'date_asc') return CMS.parseMemoDateToTs(a.memoDate, a.updatedAt) - CMS.parseMemoDateToTs(b.memoDate, b.updatedAt);
      if (sort === 'amt_desc') return (Number(b.netTotal) || 0) - (Number(a.netTotal) || 0);
      if (sort === 'amt_asc') return (Number(a.netTotal) || 0) - (Number(b.netTotal) || 0);
      return CMS.parseMemoDateToTs(b.memoDate, b.updatedAt) - CMS.parseMemoDateToTs(a.memoDate, a.updatedAt);
    });

    var st = calcStats(list);
    $('khKpiSales').textContent = '₹' + CMS.money(st.sales, 0);
    $('khKpiRec').textContent = '₹' + CMS.money(st.received, 0);
    $('khKpiDue').textContent = '₹' + CMS.money(st.due, 0);
    $('khCountBadge').textContent = list.length + ' Bills';

    $('khTbody').innerHTML = list.length
      ? list.map(function (m) {
          var s = m.paymentStatus || 'none';
          var badgeCls = s === 'paid' ? 'badge-success' : (s === 'unpaid' ? 'badge-danger' : (s === 'partial' ? 'badge-warning' : ''));
          var isGst = (m.docType === 'gst' || /^GST[-_]/i.test(m.memoNo));
          return '<tr>' +
            '<td data-label="Bill No"><strong>' + CMS.esc(m.memoNo) + '</strong> <span class="badge ' + (isGst ? 'badge-accent' : '') + '">' + (isGst ? 'GST' : 'MEMO') + '</span></td>' +
            '<td data-label="Date">' + CMS.esc(m.memoDate || '') + '</td>' +
            '<td data-label="Customer"><strong>' + CMS.esc((m.clientName || '').trim() || 'Walk-in') + '</strong>' + (m.location ? '<div class="muted" style="font-size:11.5px">' + CMS.esc(m.location) + '</div>' : '') + '</td>' +
            '<td data-label="Status"><span class="badge ' + badgeCls + '">' + CMS.esc(s === 'none' ? 'STANDARD' : s.toUpperCase()) + '</span></td>' +
            '<td data-label="Total" class="text-right"><strong>₹' + CMS.money(m.netTotal) + '</strong></td>' +
            '<td class="text-right no-label"><div style="display:flex;gap:5px;justify-content:flex-end;flex-wrap:wrap">' +
              ((s === 'unpaid' || s === 'partial') ? '<button type="button" class="btn btn-sm btn-whatsapp kh-remind" data-no="' + CMS.esc(m.memoNo) + '">Remind</button>' : '') +
              ((s !== 'paid') ? '<button type="button" class="btn btn-sm kh-paid" data-no="' + CMS.esc(m.memoNo) + '">Mark Paid</button>' : '') +
              '<button type="button" class="btn btn-sm kh-clone" data-no="' + CMS.esc(m.memoNo) + '">Repeat</button>' +
              '<button type="button" class="btn btn-sm btn-primary kh-edit" data-no="' + CMS.esc(m.memoNo) + '">Edit</button>' +
              '<button type="button" class="btn btn-sm btn-danger kh-del" data-no="' + CMS.esc(m.memoNo) + '">×</button>' +
            '</div></td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="6"><div class="empty-state"><h3>No matching records</h3><p>Adjust your search or filters, or create a new bill.</p></div></td></tr>';

    $('khTbody').querySelectorAll('.kh-edit').forEach(function (b) { b.addEventListener('click', function () { CMSEditor.loadMemo(b.dataset.no, false); }); });
    $('khTbody').querySelectorAll('.kh-clone').forEach(function (b) { b.addEventListener('click', function () { CMSEditor.loadMemo(b.dataset.no, true); }); });
    $('khTbody').querySelectorAll('.kh-paid').forEach(function (b) {
      b.addEventListener('click', function () {
        var rec = CMS.state.memos[b.dataset.no];
        if (!rec) return;
        rec.paymentStatus = 'paid';
        rec.updatedAt = new Date().toISOString();
        CMS.saveMemos();
        CMS.state.pendingSync = true; CMS.saveSyncState();
        if (CMSDrive.isConnected()) CMSDrive.pushAll().catch(function () {});
        CMSApp.refreshAllViews();
        CMSApp.toast(b.dataset.no + ' marked PAID', 'success');
      });
    });
    $('khTbody').querySelectorAll('.kh-remind').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = CMS.state.memos[b.dataset.no]; if (!m) return;
        var net = Number(m.netTotal) || 0;
        var adv = m.paymentStatus === 'partial' ? Math.max(0, Number(m.advanceAmount) || 0) : 0;
        var due = Math.max(0, net - adv);
        var dig = String(m.clientMobile || '').replace(/\D+/g, '');
        if (dig.length === 10) dig = '91' + dig;
        var msg = 'Namaste ' + ((m.clientName || '').trim() || 'Sir/Madam') + ',\nReminder from *' + (CMS.state.profile.shopName || 'Cash Memo Studio') + '* for Bill *' + m.memoNo + '* (' + (m.memoDate || '') + ').\nPending Balance: *₹' + CMS.money(due) + '*.\nThank you!';
        window.open((dig ? 'https://wa.me/' + dig : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
    });
    $('khTbody').querySelectorAll('.kh-del').forEach(function (b) {
      b.addEventListener('click', function () {
        var no = b.dataset.no;
        if (!confirm('Delete bill ' + no + ' permanently?')) return;
        CMS.state.deletedTombstones[no] = new Date().toISOString();
        delete CMS.state.memos[no];
        CMS.saveMemos();
        CMS.state.pendingSync = true; CMS.saveSyncState();
        if (CMSDrive.isConnected()) CMSDrive.pushAll().catch(function () {});
        CMSApp.refreshAllViews();
        CMSApp.toast('Deleted ' + no, 'info');
      });
    });
  }

  function exportCsv() {
    var memos = getAllMemos();
    if (!memos.length) { CMSApp.toast('No records to export', 'error'); return; }
    var rows = [['Memo No', 'Type', 'Date', 'Client', 'Location', 'Mobile', 'Status', 'Net Total']];
    memos.forEach(function (m) {
      rows.push([m.memoNo, m.docType || 'cash_memo', m.memoDate || '', m.clientName || '', m.location || '', m.clientMobile || '', (m.paymentStatus || 'none').toUpperCase(), Number(m.netTotal || 0).toFixed(2)]
        .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }));
    });
    var blob = new Blob(['\ufeff' + rows.map(function (r) { return r.join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = 'CashMemo_Khata_' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function openPartyStatementModal() {
    var modal = $('statementModal');
    var st = calcStats(getAllMemos());
    var keys = Object.keys(st.parties).sort();
    var body = $('statementBody');
    if (!keys.length) {
      body.innerHTML = '<div class="empty-state"><h3>No party statements yet</h3><p>Bills created for customers will automatically build party statements here.</p></div>';
      modal.hidden = false;
      return;
    }
    function renderParty(name) {
      var p = st.parties[name];
      body.innerHTML =
        '<div class="field" style="margin-bottom:12px"><label>Select Party</label><select id="stmtSel">' +
          keys.map(function (k) { return '<option value="' + CMS.esc(k) + '"' + (k === name ? ' selected' : '') + '>' + CMS.esc(k) + '</option>'; }).join('') +
        '</select></div>' +
        '<div class="grid-3" style="margin-bottom:14px">' +
          '<div class="kpi-card"><div class="kpi-label">Billed</div><div class="kpi-val" style="font-size:17px">₹' + CMS.money(p.total, 0) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Received</div><div class="kpi-val success" style="font-size:17px">₹' + CMS.money(p.paid, 0) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Pending</div><div class="kpi-val danger" style="font-size:17px">₹' + CMS.money(p.due, 0) + '</div></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bill</th><th>Date</th><th>Status</th><th class="text-right">Amount</th></tr></thead><tbody>' +
          p.bills.map(function (b) { return '<tr><td><strong>' + CMS.esc(b.memoNo) + '</strong></td><td>' + CMS.esc(b.memoDate || '') + '</td><td>' + CMS.esc((b.paymentStatus || 'none').toUpperCase()) + '</td><td class="text-right">₹' + CMS.money(b.netTotal) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
        '<button type="button" class="btn btn-whatsapp btn-block" id="stmtWaBtn" style="margin-top:14px">Share Statement on WhatsApp</button>';
      $('stmtSel').addEventListener('change', function () { renderParty(this.value); });
      $('stmtWaBtn').addEventListener('click', function () {
        var txt = '*Account Statement: ' + p.name + '*\nTotal Billed: ₹' + CMS.money(p.total) + '\nReceived: ₹' + CMS.money(p.paid) + '\nPending Due: *₹' + CMS.money(p.due) + '*\nBills: ' + p.bills.length;
        window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
      });
    }
    renderParty(keys[0]);
    modal.hidden = false;
    CMSApp.pushModalState('statementModal');
  }

  function init() {
    $('khSearch').addEventListener('input', renderKhata);
    $('khMonthFilter').addEventListener('change', renderKhata);
    $('khSort').addEventListener('change', renderKhata);
    $('khExportCsvBtn').addEventListener('click', exportCsv);
    $('khStatementBtn').addEventListener('click', openPartyStatementModal);
    $('khSyncBtn').addEventListener('click', function () {
      CMSDrive.connectAndSync(false, false).then(function () { CMSApp.toast('Synced with Google Drive', 'success'); }).catch(function (e) { CMSApp.toast(e.message || 'Sync cancelled', 'error'); });
    });
    document.querySelectorAll('#khStatusPills .filter-pill').forEach(function (p) {
      p.addEventListener('click', function () {
        statusFilter = p.dataset.st;
        document.querySelectorAll('#khStatusPills .filter-pill').forEach(function (x) { x.classList.toggle('active', x === p); });
        renderKhata();
      });
    });
    document.querySelectorAll('#khDocPills .filter-pill').forEach(function (p) {
      p.addEventListener('click', function () {
        docFilter = p.dataset.dt;
        document.querySelectorAll('#khDocPills .filter-pill').forEach(function (x) { x.classList.toggle('active', x === p); });
        renderKhata();
      });
    });
    $('statementCloseBtn').addEventListener('click', function () { $('statementModal').hidden = true; });
  }

  window.CMSKhata = {
    init: init,
    renderDashboard: renderDashboard,
    renderKhata: renderKhata,
    openPartyStatementModal: openPartyStatementModal
  };
})();
