/* ==========================================================================
   CASH MEMO STUDIO v37.3 — NAVIGATION SHELL, MOBILE DRAWER & DASHBOARD SUMMARY
   Keeps Mobile Bottom Nav strictly: Home | Bill | Khata | Catalog | Settings
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var EXTRA_VIEWS = {
    quotations: 'viewQuotations',
    customers: 'viewCustomers',
    suppliers: 'viewSuppliers',
    inventory: 'viewInventory',
    purchases: 'viewPurchases',
    expenses: 'viewExpenses',
    reports: 'viewReports'
  };
  var EXTRA_TITLES = {
    quotations: 'Quotations',
    customers: 'Customers',
    suppliers: 'Suppliers',
    inventory: 'Bearing Inventory',
    purchases: 'Purchases',
    expenses: 'Expenses',
    reports: 'Reports & P&L'
  };

  function closeMobileDrawer() {
    var d = $('mobileNavDrawer');
    var b = $('mobileNavBackdrop');
    var wasOpen = Boolean(d && !d.hidden);
    if (d) d.hidden = true;
    if (b) b.hidden = true;
    if (wasOpen && CMS.consumeModalHistory) CMS.consumeModalHistory('mobileNavDrawer');
  }

  function openMobileDrawer() {
    if (CMS.pinLock && CMS.pinLock.isLocked()) return;
    var d = $('mobileNavDrawer');
    var b = $('mobileNavBackdrop');
    var wasHidden = Boolean(d && d.hidden);
    if (d) d.hidden = false;
    if (b) b.hidden = false;
    if (wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('mobileNavDrawer');
  }

  function renderQuotations() {
    var tb = $('quotesTableBody');
    if (!tb) return;
    var quotes = Object.values(CMS.state.memos || {}).filter(function (m) { return m && m.memoNo && CMS.getDocType(m) === 'quotation'; });
    if (!quotes.length) {
      tb.innerHTML = '<tr><td colspan="5"><div class="empty-state"><h4>No quotations yet</h4><p>Create a Quotation in Bill Editor to track estimates here.</p></div></td></tr>';
      return;
    }
    tb.innerHTML = quotes.map(function (q) {
      return '<tr><td><strong>' + CMS.esc(q.memoNo) + '</strong></td><td>' + CMS.esc(q.memoDate || '') + '</td><td>' + CMS.esc(q.clientName || 'Walk-in') + '</td>' +
        '<td class="text-right">₹' + CMS.money(q.netTotal) + '</td>' +
        '<td class="text-right"><div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">' +
          '<button type="button" class="btn btn-sm q-conv-gst" data-no="' + CMS.esc(q.memoNo) + '">→ GST</button>' +
          '<button type="button" class="btn btn-sm q-conv-memo" data-no="' + CMS.esc(q.memoNo) + '">→ Memo</button>' +
          '<button type="button" class="btn btn-sm btn-primary q-open" data-no="' + CMS.esc(q.memoNo) + '">Open</button>' +
        '</div></td></tr>';
    }).join('');
    tb.querySelectorAll('.q-open').forEach(function (b) {
      b.addEventListener('click', function () { CMS.editor.loadBill(b.dataset.no, false); });
    });
    tb.querySelectorAll('.q-conv-gst').forEach(function (b) {
      b.addEventListener('click', function () { CMS.editor.convertQuotationTo(b.dataset.no, 'gst'); });
    });
    tb.querySelectorAll('.q-conv-memo').forEach(function (b) {
      b.addEventListener('click', function () { CMS.editor.convertQuotationTo(b.dataset.no, 'cash_memo'); });
    });
  }

  function renderCustomers() {
    var tb = $('customersTableBody');
    if (!tb) return;
    var list = Object.values(CMS.state.parties || {});
    if (!list.length) {
      tb.innerHTML = '<tr><td colspan="4"><div class="empty-state"><h4>No customers saved</h4><p>Customers appear automatically as bills are saved.</p></div></td></tr>';
      return;
    }
    tb.innerHTML = list.map(function (p) {
      return '<tr><td><strong>' + CMS.esc(p.name) + '</strong></td><td>' + CMS.esc(p.location || '—') + '</td><td>' + CMS.esc(p.mobile || '—') + '</td><td class="mono">' + CMS.esc(p.gstin || '—') + '</td></tr>';
    }).join('');
  }

  function renderReports() {
    var host = $('reportsSummaryGrid');
    if (!host) return;
    var memos = Object.values(CMS.state.memos || {}).filter(function (m) { return m && m.memoNo && CMS.getDocType(m) !== 'quotation'; });
    var sales = 0, received = 0, pending = 0;
    memos.forEach(function (m) {
      var f = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
      sales = CMS.round2(sales + f.net);
      received = CMS.round2(received + f.rec);
      pending = CMS.round2(pending + f.due);
    });
    host.innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Sales Total</div><div class="kpi-value">₹' + CMS.money(sales, 0) + '</div><div class="kpi-sub">Excl. quotations</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Collected</div><div class="kpi-value" style="color:var(--success)">₹' + CMS.money(received, 0) + '</div><div class="kpi-sub">Paid &amp; partial</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Outstanding</div><div class="kpi-value" style="color:var(--danger)">₹' + CMS.money(pending, 0) + '</div><div class="kpi-sub">Pending receivables</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Saved Parties</div><div class="kpi-value">' + Object.keys(CMS.state.parties || {}).length + '</div><div class="kpi-sub">Active directory</div></div>';
  }

  function enhanceDashboard() {
    var kpiGrid = $('dashKpiGrid');
    var dashGrid = document.querySelector('#viewDashboard .dash-grid');
    if (!kpiGrid || !dashGrid) return;
    var hr = new Date().getHours();
    var greet = hr < 12 ? 'Good morning' : (hr < 17 ? 'Good afternoon' : 'Good evening');
    var firmName = (CMS.state.profile && CMS.state.profile.shopName && CMS.state.profile.shopName !== 'YOUR SHOP NAME')
      ? CMS.state.profile.shopName : 'Cash Memo Studio';
    if ($('dashHeroGreeting')) $('dashHeroGreeting').textContent = greet + ', ' + firmName;
    if ($('dashHeroFirm')) $('dashHeroFirm').textContent = CMS.today() + ' • Active Workspace';
    var memos = Object.values(CMS.state.memos || {}).filter(function (m) { return m && m.memoNo && CMS.getDocType(m) !== 'quotation'; });
    var todayStr = CMS.today();
    var todaySales = 0, monthSales = 0, due = 0;
    var curMonthKey = CMS.extractMonthKey(todayStr);

    memos.forEach(function (m) {
      var f = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
      due = CMS.round2(due + f.due);
      if (m.memoDate === todayStr) todaySales = CMS.round2(todaySales + f.net);
      if (CMS.extractMonthKey(m.memoDate) === curMonthKey) monthSales = CMS.round2(monthSales + f.net);
    });

    var pl = (CMS.accounting && CMS.accounting.computeProfitAndLoss) ? CMS.accounting.computeProfitAndLoss(0, 0) : null;
    var thirdLabel = pl ? 'Est. Net Profit' : 'Active Quotes';
    var thirdVal = pl ? ('₹' + CMS.money(pl.netProfit, 0)) : String(Object.values(CMS.state.memos || {}).filter(function (m) { return m && CMS.getDocType(m) === 'quotation'; }).length);
    var thirdSub = pl ? ('Pur ₹' + CMS.money(pl.purchaseCost, 0) + ' • Exp ₹' + CMS.money(pl.operatingExpenses, 0)) : 'Offers pending';

    var extraBar = document.getElementById('dashSaasSummaryRow');
    if (!extraBar) {
      extraBar = document.createElement('div');
      extraBar.id = 'dashSaasSummaryRow';
      extraBar.className = 'kpi-grid-3';
      kpiGrid.parentNode.insertBefore(extraBar, kpiGrid.nextSibling);
    }
    extraBar.innerHTML =
      '<div class="kpi-card kpi-mini"><div class="kpi-label">This Month</div><div class="kpi-value">₹' + CMS.money(monthSales, 0) + '</div><div class="kpi-sub">' + CMS.esc(curMonthKey || 'Current') + '</div></div>' +
      '<div class="kpi-card kpi-mini"><div class="kpi-label">Today\'s Sales</div><div class="kpi-value">₹' + CMS.money(todaySales, 0) + '</div><div class="kpi-sub">' + CMS.esc(todayStr) + '</div></div>' +
      '<div class="kpi-card kpi-mini"><div class="kpi-label">' + thirdLabel + '</div><div class="kpi-value">' + thirdVal + '</div><div class="kpi-sub">' + CMS.esc(thirdSub) + '</div></div>';

    var alertCard = document.getElementById('dashStockAlertsCard');
    if (!alertCard) {
      alertCard = document.createElement('div');
      alertCard.id = 'dashStockAlertsCard';
      alertCard.className = 'card';
      alertCard.style.marginTop = '16px';
      dashGrid.parentNode.insertBefore(alertCard, dashGrid.nextSibling);
    }
    var catalogCount = Object.keys(CMS.state.catalog || {}).length;
    var lowStockCount = 0;
    if (CMS.bearingSuite && CMS.bearingSuite.ledger) {
      lowStockCount = Object.values(CMS.bearingSuite.ledger.getBearings()).filter(function (b) { return Number(b.qty || 0) <= 3; }).length;
    }
    var unpaidCount = memos.filter(function (m) { return m.paymentStatus === 'unpaid' || m.paymentStatus === 'partial'; }).length;
    alertCard.innerHTML =
      '<div class="card-head"><div class="card-title">Alerts &amp; Quick Overview</div><span class="badge badge-warning">' + unpaidCount + ' open dues</span></div>' +
      '<div class="alerts-list">' +
        '<div class="alert-row" style="cursor:pointer" data-jump-view="inventory"><span>Catalog SKUs / Low Stock Bearings</span><strong>' + catalogCount + ' SKUs' + (lowStockCount ? ' • <span style="color:var(--danger)">' + lowStockCount + ' low</span>' : '') + '</strong></div>' +
        '<div class="alert-row" style="cursor:pointer" data-jump-view="khata"><span>Pending Receivables (Khata)</span><strong style="color:var(--danger)">₹' + CMS.money(due, 0) + '</strong></div>' +
      '</div>';
    alertCard.querySelectorAll('[data-jump-view]').forEach(function (el) {
      el.addEventListener('click', function () { CMS.switchView(el.dataset.jumpView); });
    });
  }

  var origSwitch = CMS.switchView;
  CMS.switchView = function (view) {
    closeMobileDrawer();
    if ($('mobStickyMoreMenu')) $('mobStickyMoreMenu').hidden = true;
    if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
    if (EXTRA_VIEWS[view]) {
      if (CMS.pinLock && CMS.pinLock.isLocked()) return;
      if (CMS.editor && CMS.editor.flushSave) CMS.editor.flushSave();
      ['viewDashboard', 'viewEditor', 'viewKhata', 'viewCatalog', 'viewSettings',
       'viewQuotations', 'viewCustomers', 'viewSuppliers', 'viewInventory', 'viewPurchases', 'viewExpenses', 'viewReports'
      ].forEach(function (id) { var el = $(id); if (el) el.hidden = id !== EXTRA_VIEWS[view]; });
      document.querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
      if ($('topbarTitle')) $('topbarTitle').textContent = EXTRA_TITLES[view];
      if (view === 'quotations') renderQuotations();
      if (view === 'customers') renderCustomers();
      if (view === 'reports') renderReports();
      window.scrollTo(0, 0);
      return;
    }
    Object.values(EXTRA_VIEWS).forEach(function (id) {
      var el = $(id);
      if (el) el.hidden = true;
    });
    if (origSwitch) origSwitch(view);
  };

  var origDash = CMS.refreshDashboard;
  CMS.refreshDashboard = function () {
    if (origDash) origDash();
    enhanceDashboard();
  };

  document.addEventListener('DOMContentLoaded', function () {
    if ($('dashHeroNewBillBtn')) $('dashHeroNewBillBtn').addEventListener('click', function () { CMS.editor.startNewBill(); });
    if ($('qCreateNewBtn')) $('qCreateNewBtn').addEventListener('click', function () { CMS.editor.startNewBill('quotation'); });
    if ($('custOpenCatalogBtn')) $('custOpenCatalogBtn').addEventListener('click', function () { CMS.switchView('catalog'); });
    if ($('invOpenCatalogBtn')) $('invOpenCatalogBtn').addEventListener('click', function () { CMS.switchView('catalog'); });
    if ($('repExportCsvBtn')) $('repExportCsvBtn').addEventListener('click', function () { if ($('exportCsvBtn')) $('exportCsvBtn').click(); });

    if ($('mobMenuBtn')) $('mobMenuBtn').addEventListener('click', openMobileDrawer);
    if ($('closeMobNavDrawerBtn')) $('closeMobNavDrawerBtn').addEventListener('click', closeMobileDrawer);
    if ($('mobileNavBackdrop')) $('mobileNavBackdrop').addEventListener('click', closeMobileDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMobileDrawer(); });

    enhanceDashboard();
  });
})();
