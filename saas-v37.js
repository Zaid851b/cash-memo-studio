/* ==========================================================================
   CASH MEMO STUDIO v37.0 (Part 2) — SAAS NAVIGATION, DASHBOARD & ALERTS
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
    reports: 'viewReports',
    party_pricing: 'viewPartyPricing'
  };
  var EXTRA_TITLES = {
    quotations: 'Quotations',
    customers: 'Customers',
    suppliers: 'Suppliers',
    inventory: 'Inventory',
    purchases: 'Purchases',
    expenses: 'Expenses',
    reports: 'Reports',
    party_pricing: 'Party Pricing'
  };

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
        '<td class="text-right"><button type="button" class="btn btn-sm btn-primary q-open" data-no="' + CMS.esc(q.memoNo) + '">Open</button></td></tr>';
    }).join('');
    tb.querySelectorAll('.q-open').forEach(function (b) {
      b.addEventListener('click', function () { CMS.editor.loadBill(b.dataset.no, false); });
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

  function renderInventory() {
    var tb = $('inventoryTableBody');
    if (!tb) return;
    var list = Object.values(CMS.state.catalog || {});
    if (!list.length) {
      tb.innerHTML = '<tr><td colspan="4"><div class="empty-state"><h4>No inventory items</h4><p>Add items in Catalog &amp; Parties to view stock rate cards.</p></div></td></tr>';
      return;
    }
    tb.innerHTML = list.map(function (it) {
      return '<tr><td><strong>' + CMS.esc(it.name) + '</strong></td><td>' + CMS.esc(it.hsn || '—') + '</td><td>' + CMS.esc(it.unit || 'PCS') + '</td><td class="text-right">₹' + CMS.money(it.rate) + '</td></tr>';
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
      '<div class="kpi-card"><div class="kpi-label">Sales Total</div><div class="kpi-value">₹' + CMS.money(sales, 0) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Collected</div><div class="kpi-value">₹' + CMS.money(received, 0) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Outstanding</div><div class="kpi-value">₹' + CMS.money(pending, 0) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Saved Parties</div><div class="kpi-value">' + Object.keys(CMS.state.parties || {}).length + '</div></div>';
  }

  function enhanceDashboard() {
    var kpiGrid = $('dashKpiGrid');
    var dashGrid = document.querySelector('#viewDashboard .dash-grid');
    if (!kpiGrid || !dashGrid) return;
    var memos = Object.values(CMS.state.memos || {}).filter(function (m) { return m && m.memoNo && CMS.getDocType(m) !== 'quotation'; });
    var todayStr = CMS.today();
    var todaySales = 0, monthSales = 0, recvd = 0, due = 0;
    var now = new Date();
    var curMonthKey = CMS.extractMonthKey(todayStr);

    memos.forEach(function (m) {
      var f = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
      recvd = CMS.round2(recvd + f.rec);
      due = CMS.round2(due + f.due);
      if (m.memoDate === todayStr) todaySales = CMS.round2(todaySales + f.net);
      if (CMS.extractMonthKey(m.memoDate) === curMonthKey) monthSales = CMS.round2(monthSales + f.net);
    });

    var extraBar = document.getElementById('dashSaasSummaryRow');
    if (!extraBar) {
      extraBar = document.createElement('div');
      extraBar.id = 'dashSaasSummaryRow';
      extraBar.className = 'kpi-grid-3';
      kpiGrid.parentNode.insertBefore(extraBar, kpiGrid.nextSibling);
    }
    extraBar.innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Today's Sales</div><div class="kpi-value">₹' + CMS.money(todaySales, 0) + '</div><div class="kpi-sub">' + CMS.esc(todayStr) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Monthly Sales</div><div class="kpi-value">₹' + CMS.money(monthSales, 0) + '</div><div class="kpi-sub">' + CMS.esc(curMonthKey || 'Current') + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Estimated Profit (Net)</div><div class="kpi-value">₹' + CMS.money(recvd, 0) + '</div><div class="kpi-sub">Purchases wired in Part 3</div></div>';

    var alertCard = document.getElementById('dashStockAlertsCard');
    if (!alertCard) {
      alertCard = document.createElement('div');
      alertCard.id = 'dashStockAlertsCard';
      alertCard.className = 'card';
      alertCard.style.marginTop = '16px';
      dashGrid.parentNode.insertBefore(alertCard, dashGrid.nextSibling);
    }
    var catalogCount = Object.keys(CMS.state.catalog || {}).length;
    var unpaidCount = memos.filter(function (m) { return m.paymentStatus === 'unpaid' || m.paymentStatus === 'partial'; }).length;
    alertCard.innerHTML =
      '<div class="card-head"><div class="card-title">Low Stock &amp; Receivables Alerts</div><span class="badge badge-warning">' + unpaidCount + ' open dues</span></div>' +
      '<div class="alerts-list">' +
        '<div class="alert-row"><span>Catalog Items Tracked</span><strong>' + catalogCount + ' SKUs</strong></div>' +
        '<div class="alert-row"><span>Pending Receivables</span><strong style="color:var(--danger)">₹' + CMS.money(due, 0) + '</strong></div>' +
      '</div>';
  }

  var origSwitch = CMS.switchView;
  CMS.switchView = function (view) {
    if (EXTRA_VIEWS[view]) {
      if (CMS.pinLock && CMS.pinLock.isLocked()) return;
      ['viewDashboard', 'viewEditor', 'viewKhata', 'viewCatalog', 'viewSettings',
       'viewQuotations', 'viewCustomers', 'viewSuppliers', 'viewInventory', 'viewPurchases', 'viewExpenses', 'viewReports'
      ].forEach(function (id) { var el = $(id); if (el) el.hidden = id !== EXTRA_VIEWS[view]; });
      document.querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
      if ($('topbarTitle')) $('topbarTitle').textContent = EXTRA_TITLES[view];
      if (view === 'quotations') renderQuotations();
      if (view === 'customers') renderCustomers();
      if (view === 'inventory') renderInventory();
      if (view === 'reports') renderReports();
      if (view === 'party_pricing' && CMS.partyPricing && CMS.partyPricing.renderPartyPricingView) CMS.partyPricing.renderPartyPricingView();
      var more = $('mobileMoreSheet');
      if (more) more.hidden = true;
      return;
    }
    if (origSwitch) origSwitch(view);
  };

  var origDash = CMS.refreshDashboard;
  CMS.refreshDashboard = function () {
    if (origDash) origDash();
    enhanceDashboard();
  };

  document.addEventListener('DOMContentLoaded', function () {
    if ($('qCreateNewBtn')) $('qCreateNewBtn').addEventListener('click', function () { CMS.editor.startNewBill('quotation'); });
    if ($('custOpenCatalogBtn')) $('custOpenCatalogBtn').addEventListener('click', function () { CMS.switchView('catalog'); });
    if ($('invOpenCatalogBtn')) $('invOpenCatalogBtn').addEventListener('click', function () { CMS.switchView('catalog'); });
    if ($('repExportCsvBtn')) $('repExportCsvBtn').addEventListener('click', function () { if ($('exportCsvBtn')) $('exportCsvBtn').click(); });

    // Mobile bottom nav: replace 4th/5th slot behavior to open More sheet cleanly for extra routes
    var mobNav = document.querySelector('.mobile-bottom-nav');
    if (mobNav && !$('mobMoreNavBtn')) {
      var moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'mob-nav-btn';
      moreBtn.id = 'mobMoreNavBtn';
      moreBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"/><circle cx="6" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg><span>More</span>';
      var btns = mobNav.querySelectorAll('.mob-nav-btn');
      if (btns.length >= 5) btns[4].replaceWith(moreBtn);
      moreBtn.addEventListener('click', function () {
        var sh = $('mobileMoreSheet');
        if (sh) sh.hidden = !sh.hidden;
      });
    }
    if ($('closeMobileMoreBtn')) {
      $('closeMobileMoreBtn').addEventListener('click', function () {
        var sh = $('mobileMoreSheet');
        if (sh) sh.hidden = true;
      });
    }
    enhanceDashboard();
  });
})();
