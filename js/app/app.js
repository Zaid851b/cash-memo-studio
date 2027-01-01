/* ==========================================================================
   CASH MEMO STUDIO v35 — ROUTER, DASHBOARD, COMMAND PALETTE & PWA (app.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var TITLES = { dashboard: 'Dashboard', editor: 'Bill Editor', khata: 'Khata Ledger', catalog: 'Catalog & Parties', settings: 'Settings' };
  var deferredPrompt = null;
  var swRegistration = null;
  var swUpdateReloadRequested = false;
  var swReloading = false;
  var storagePersistRequested = false;
  var handlingPopState = false;
  var ignoringSyntheticPop = false;
  var pendingShortcutHash = '';
  var pinUnlockObserver = null;
  var SHORTCUT_HASHES = {
    'cash-memo': function () {
      switchView('editor');
      var btn = document.querySelector('#docModeSegment button[data-mode="cash_memo"]');
      if (btn) btn.click();
    },
    'gst-invoice': function () {
      switchView('editor');
      var btn = document.querySelector('#docModeSegment button[data-mode="gst"]');
      if (btn) btn.click();
    },
    'khata': function () { switchView('khata'); },
    'catalog': function () { switchView('catalog'); }
  };

  function watchPinUnlockForShortcut() {
    if (pinUnlockObserver || typeof MutationObserver !== 'function') return;
    var overlay = $('cmsPinLockOverlay');
    if (!overlay) return;
    pinUnlockObserver = new MutationObserver(function () {
      if (CMS.pinLock && CMS.pinLock.isLocked()) return;
      pinUnlockObserver.disconnect();
      pinUnlockObserver = null;
      if (pendingShortcutHash) {
        var h = pendingShortcutHash;
        pendingShortcutHash = '';
        applyShortcutRoute(h);
      }
    });
    pinUnlockObserver.observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  }

  function applyShortcutRoute(rawHash) {
    var key = String(rawHash || '').replace(/^#/, '').trim().toLowerCase();
    if (!key || !SHORTCUT_HASHES[key]) return false;
    if (CMS.pinLock && CMS.pinLock.isLocked()) {
      pendingShortcutHash = key;
      watchPinUnlockForShortcut();
      return false;
    }
    SHORTCUT_HASHES[key]();
    return true;
  }

  function registerBackgroundSync(reg) {
    try {
      if (reg && reg.sync && typeof reg.sync.register === 'function') {
        reg.sync.register('cms-drive-sync-queue').catch(function () {});
      }
    } catch (e) {}
  }

  function registerPeriodicSync(reg) {
    try {
      if (!reg || !reg.periodicSync || typeof reg.periodicSync.register !== 'function') return;
      if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return;
      navigator.permissions.query({ name: 'periodic-background-sync' }).then(function (status) {
        if (status && status.state === 'granted') {
          reg.periodicSync.register('cms-periodic-sync', { minInterval: 24 * 60 * 60 * 1000 }).catch(function () {});
        }
      }).catch(function () {});
    } catch (e) {}
  }

  function showSwUpdateToast(waitingWorker) {
    var host = $('toastHost');
    if (!host || !waitingWorker || waitingWorker.state === 'redundant' || $('cmsSwUpdateToast')) return;
    if (waitingWorker.state === 'activated') {
      swUpdateReloadRequested = true;
      location.reload();
      return;
    }
    var el = document.createElement('div');
    el.id = 'cmsSwUpdateToast';
    el.className = 'toast toast-success show';
    el.setAttribute('role', 'status');
    el.innerHTML =
      '<span>App update ready</span>' +
      '<button type="button" class="btn btn-sm btn-primary" id="cmsSwUpdateNowBtn" style="padding:4px 10px;font-size:12px">Update</button>' +
      '<button type="button" class="btn btn-sm btn-ghost" id="cmsSwUpdateLaterBtn" aria-label="Dismiss update" style="color:#cbd5e1;padding:4px 6px">×</button>';
    host.appendChild(el);
    var updateBtn = $('cmsSwUpdateNowBtn');
    var laterBtn = $('cmsSwUpdateLaterBtn');
    var fallbackTimer = null;
    function finishReload() {
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
      if (el && el.parentNode) el.remove();
      if (!swReloading) {
        swReloading = true;
        location.reload();
      }
    }
    if (waitingWorker.addEventListener) {
      waitingWorker.addEventListener('statechange', function () {
        if (swUpdateReloadRequested && waitingWorker.state === 'activated') {
          finishReload();
        }
      });
    }
    if (updateBtn) {
      updateBtn.addEventListener('click', function () {
        updateBtn.disabled = true;
        updateBtn.textContent = 'Updating...';
        try { if (CMS.editor && CMS.editor.flushSave) CMS.editor.flushSave(); } catch (e) {}
        if (!waitingWorker || waitingWorker.state === 'redundant' || waitingWorker.state === 'activated') {
          finishReload();
          return;
        }
        swUpdateReloadRequested = true;
        try {
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        } catch (e) {
          finishReload();
          return;
        }
        fallbackTimer = setTimeout(finishReload, 1500);
      });
    }
    if (laterBtn) {
      laterBtn.addEventListener('click', function () {
        swUpdateReloadRequested = false;
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
        el.remove();
      });
    }
  }

  function renderFirmSwitcher() {
    if (!CMS.firms) return;
    var active = CMS.firms.getActive();
    var activeName = (CMS.state.profile.shopName && CMS.state.profile.shopName !== 'YOUR SHOP NAME')
      ? CMS.state.profile.shopName
      : (active ? active.name : 'Primary Business');
    var pillLbl = $('topFirmLabel');
    if (pillLbl) pillLbl.textContent = activeName;
    var mobLbl = $('mobileFirmLabel');
    if (mobLbl) mobLbl.textContent = activeName;
  }

  function openFirmSwitcherModal() {
    if (CMS.pinLock && CMS.pinLock.isLocked()) return;
    if (!CMS.firms) return;
    var list = CMS.firms.list();
    var body = '<div class="firm-switcher-list">' + list.map(function (f) {
      return '<div class="cmd-row firm-pick-row' + (f.isActive ? ' is-active' : '') + '" data-pick-firm="' + CMS.esc(f.firmId) + '">' +
        '<div><strong>' + CMS.esc(f.name) + '</strong>' +
          (f.isActive ? ' <span class="badge badge-primary">Active</span>' : '') +
          (f.isDefault ? ' <span class="badge badge-paid">Default</span>' : '') +
          '<div class="muted" style="font-size:11.5px">' + CMS.esc([f.gstin || 'No GSTIN', f.billCount + ' bills', f.partyCount + ' parties'].join(' • ')) + '</div>' +
        '</div>' +
        '<span>' + (f.isActive ? '✓' : 'Switch →') + '</span>' +
      '</div>';
    }).join('') + '</div>';
    var foot = '<button type="button" class="btn" id="swManageFirmsBtn">Manage Profiles</button>' +
      '<button type="button" class="btn btn-primary" id="swAddFirmBtn">+ New Firm</button>';
    CMS.openGenericModal('Switch Active Profile', body, foot, 'modal-sm');
    document.querySelectorAll('[data-pick-firm]').forEach(function (row) {
      row.addEventListener('click', function () {
        var fid = row.dataset.pickFirm;
        if (fid !== CMS.state.activeFirmId) {
          var target = CMS.firms.switchFirm(fid);
          CMS.showToast('Switched to ' + target.name);
        }
        CMS.closeModal('genericModal');
      });
    });
    $('swManageFirmsBtn').addEventListener('click', function () {
      CMS.closeModal('genericModal');
      switchView('settings');
      var tabBtn = document.querySelector('#settingsTabs button[data-stab="firms"]');
      if (tabBtn) tabBtn.click();
    });
    $('swAddFirmBtn').addEventListener('click', function () {
      CMS.closeModal('genericModal');
      if (CMS.settings && CMS.settings.openFirmEditorModal) CMS.settings.openFirmEditorModal('');
    });
  }

  function applyProfileToUI() {
    var name = (CMS.state.profile.shopName || 'CASH MEMO STUDIO').trim();
    var sub = (CMS.state.profile.shopSub || 'Billing & Khata Cloud').trim();
    var parts = name.split(/\s+/).filter(Boolean);
    var mono = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
    $('brandMonogram').textContent = mono || 'CM';
    $('sidebarShopName').textContent = name.toUpperCase();
    $('sidebarShopSub').textContent = sub;
    document.title = name + ' — Cash Memo Studio';
    renderFirmSwitcher();
    CMS.settings.syncForms();
    CMS.drive.updateSyncBadge('idle');
  }

  function refreshDashboard() {
    var list = Object.values(CMS.state.memos).filter(function (m) { return m && m.memoNo; })
      .sort(function (a, b) { return CMS.parseMemoDate(b.memoDate, b.updatedAt) - CMS.parseMemoDate(a.memoDate, a.updatedAt); });
    // Exclude Quotations from Dashboard sales, collected, and pending receivables
    var sales = 0, received = 0, pending = 0, gstCount = 0, salesCount = 0, untrackedSales = 0;
    var todayStr = CMS.today();
    var todaySales = 0;
    list.forEach(function (m) {
      var dt = CMS.getDocType(m);
      if (dt === 'quotation') return;
      var fin = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
      salesCount++;
      sales = CMS.round2(sales + fin.net);
      received = CMS.round2(received + fin.rec);
      pending = CMS.round2(pending + fin.due);
      if ((m.paymentStatus || 'none') === 'none') untrackedSales = CMS.round2(untrackedSales + fin.net);
      if (m.memoDate === todayStr) todaySales = CMS.round2(todaySales + fin.net);
      if (dt === 'gst') gstCount++;
    });

    $('dashKpiGrid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total Sales</div><div class="kpi-value">₹' + CMS.money(sales, 0) + '</div><div class="kpi-sub">' + salesCount + ' sales bill' + (salesCount === 1 ? '' : 's') + ' • Today ₹' + CMS.money(todaySales, 0) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Collected</div><div class="kpi-value" style="color:var(--success)">₹' + CMS.money(received, 0) + '</div><div class="kpi-sub">Paid &amp; partial</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pending Khata</div><div class="kpi-value" style="color:var(--danger)">₹' + CMS.money(pending, 0) + '</div><div class="kpi-sub">Receivables due</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">GST Invoices</div><div class="kpi-value">' + gstCount + '</div><div class="kpi-sub">Out of ' + salesCount + ' sales bills</div></div>';

    var tracked = received + pending;
    var pct = tracked > 0 ? Math.round((received / tracked) * 100) : 0;
    var centerLbl = tracked > 0 ? 'Collected' : (untrackedSales > 0 ? 'Standard' : 'No dues');
    var centerVal = tracked > 0 ? (pct + '%') : (untrackedSales > 0 ? '—' : '0%');
    var r = 42, circ = 2 * Math.PI * r, off = circ - (pct / 100) * circ;
    $('dashCashflowBox').innerHTML =
      '<div class="donut-row"><div class="donut-box">' +
        '<svg width="108" height="108" viewBox="0 0 108 108" style="transform:rotate(-90deg)">' +
          '<circle cx="54" cy="54" r="' + r + '" fill="none" stroke="var(--border)" stroke-width="10"/>' +
          '<circle cx="54" cy="54" r="' + r + '" fill="none" stroke="' + (tracked > 0 ? 'var(--primary)' : 'var(--border-strong)') + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/>' +
        '</svg><div class="donut-center"><strong>' + centerVal + '</strong><span>' + centerLbl + '</span></div></div>' +
        '<div style="flex:1;display:flex;flex-direction:column;gap:8px;font-size:13px">' +
          '<div class="totals-row"><span>Received</span><strong style="color:var(--success)">₹' + CMS.money(received, 0) + '</strong></div>' +
          '<div class="totals-row"><span>Pending</span><strong style="color:var(--danger)">₹' + CMS.money(pending, 0) + '</strong></div>' +
          (untrackedSales > 0 ? '<div class="totals-row"><span>Standard (No Status)</span><strong>₹' + CMS.money(untrackedSales, 0) + '</strong></div>' : '') +
          '<div class="totals-row"><span>Saved Parties</span><strong>' + Object.keys(CMS.state.parties).length + '</strong></div>' +
        '</div></div>';

    var demoBtn = $('dashLoadDemoBtn');
    if (demoBtn) demoBtn.hidden = list.length > 0;

    var tbody = $('dashRecentBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state"><h4>No bills yet</h4><p>Create your first Cash Memo or GST Invoice, or load Demo Data to preview the workspace.</p></div></td></tr>';
      return;
    }
    tbody.innerHTML = list.slice(0, 6).map(function (m) {
      var st = m.paymentStatus || 'none';
      var dt = CMS.getDocType(m);
      var tBadge = dt === 'gst'
        ? '<span class="badge badge-info" style="font-size:10px;padding:1px 6px">GST</span>'
        : (dt === 'quotation' ? '<span class="badge badge-quote" style="font-size:10px;padding:1px 6px">QUOTE</span>' : '<span class="badge" style="font-size:10px;padding:1px 6px">MEMO</span>');
      var stBadge = dt === 'quotation'
        ? '<span class="badge badge-quote">ESTIMATE</span>'
        : '<span class="badge badge-' + st + '">' + (st === 'none' ? 'STANDARD' : st.toUpperCase()) + '</span>';
      return '<tr style="cursor:pointer" data-open-bill="' + CMS.esc(m.memoNo) + '"><td><strong>' + CMS.esc(m.memoNo) + '</strong> ' + tBadge + '</td><td>' + CMS.esc(m.clientName || 'Walk-in') + '</td><td>' + CMS.esc(m.memoDate || '') + '</td><td>' + stBadge + '</td><td class="text-right"><strong>₹' + CMS.money(m.netTotal) + '</strong></td></tr>';
    }).join('');
    tbody.querySelectorAll('[data-open-bill]').forEach(function (tr) {
      tr.addEventListener('click', function () { CMS.editor.loadBill(tr.dataset.openBill, false); });
    });
  }

  function loadDemoData() {
    var now = new Date().toISOString();
    var demo = {
      'GST-2026-101': { docType: 'gst', gstDetails: { gstRate: 18, gstTaxType: 'cgst_sgst', gstBillMeta: { buyerGstin: '24AABCP4821K1Z8', buyerState: '24 - Gujarat', copyLabel: 'Original For Recipient', taxMode: 'cgst_sgst', gstRate: '18' } }, memoNo: 'GST-2026-101', memoDate: '16 Dec 2026', clientName: 'Patel Industrial Bearings', location: 'Chitra GIDC, Bhavnagar', clientMobile: '9825011223', items: [{ description: 'SKF 6205-2Z Bearing', hsn: '84821090', unit: 'PCS', qty: 20, rate: 420 }, { description: 'FAG 6308 Bearing', hsn: '84821090', unit: 'PCS', qty: 10, rate: 890 }], freightCharge: '350', discountAmount: '0', paymentStatus: 'paid', advanceAmount: '', netTotal: 20827, updatedAt: now },
      'MEMO-2026-102': { docType: 'cash_memo', memoNo: 'MEMO-2026-102', memoDate: '15 Dec 2026', clientName: 'Shreeji Hardware & Mill Store', location: 'Kumbharwada, Bhavnagar', clientMobile: '9898044556', items: [{ description: 'V-Belt B-52 Fenner', qty: 12, rate: 310 }, { description: 'Heavy Steel Grease Gun', qty: 4, rate: 650 }], freightCharge: '150', discountAmount: '100', paymentStatus: 'partial', advanceAmount: '4000', netTotal: 6370, updatedAt: now },
      'GST-2026-103': { docType: 'gst', gstDetails: { gstRate: 18, gstTaxType: 'igst', gstBillMeta: { buyerGstin: '27AADCM9012M1Z2', buyerState: '27 - Maharashtra', copyLabel: 'Original For Recipient', taxMode: 'igst', gstRate: '18' } }, memoNo: 'GST-2026-103', memoDate: '12 Dec 2026', clientName: 'Mehta Engineering Works', location: 'Andheri East, Mumbai', clientMobile: '9820199887', items: [{ description: 'NBC Taper Roller 30208', hsn: '84822011', unit: 'PCS', qty: 15, rate: 760 }], freightCharge: '600', discountAmount: '0', paymentStatus: 'unpaid', advanceAmount: '', netTotal: 14160, updatedAt: now }
    };
    Object.assign(CMS.state.memos, demo);
    CMS.saveMemos();
    CMS.catalog.enrichFromMemos();
    CMS.catalog.render();
    CMS.khata.render();
    refreshDashboard();
    CMS.showToast('Demo bills & Khata loaded');
  }

  function switchView(view) {
    if (CMS.pinLock && CMS.pinLock.isLocked()) return;
    var map = { dashboard: 'viewDashboard', editor: 'viewEditor', khata: 'viewKhata', catalog: 'viewCatalog', settings: 'viewSettings' };
    if (!map[view]) view = 'editor';
    CMS.editor.flushSave();
    Object.keys(map).forEach(function (k) { $(map[k]).hidden = k !== view; });
    document.querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
    $('topbarTitle').textContent = TITLES[view] || 'Cash Memo Studio';
    if ($('mobStickyMoreMenu')) $('mobStickyMoreMenu').hidden = true;
    if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
    if (view === 'dashboard') refreshDashboard();
    else if (view === 'khata') CMS.khata.render();
    else if (view === 'catalog') CMS.catalog.render();
    else if (view === 'editor') setTimeout(CMS.editor.fitPreviewSheets, 30);
    window.scrollTo(0, 0);
  }

  // Single Unified Command Palette (Ctrl+K)
  function openCmdPalette() {
    if (CMS.pinLock && CMS.pinLock.isLocked()) return;
    var wasHidden = Boolean($('cmdPaletteModal') && $('cmdPaletteModal').hidden);
    $('cmdPaletteModal').hidden = false;
    $('cmdSearchInput').value = '';
    renderCmdResults();
    if (wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('cmdPaletteModal');
    setTimeout(function () { $('cmdSearchInput').focus(); }, 30);
  }

  function renderCmdResults() {
    var q = ($('cmdSearchInput').value || '').trim().toLowerCase();
    var actions = [
      { label: 'New Cash Memo', sub: 'Editor', run: function () { CMS.editor.startNewBill('cash_memo'); } },
      { label: 'New GST Tax Invoice', sub: 'CGST/SGST/IGST', run: function () { CMS.editor.startNewBill('gst'); } },
      { label: 'Record Payment Receipt', sub: 'Khata', run: function () { if (CMS.khata && CMS.khata.openReceiptModal) CMS.khata.openReceiptModal(''); } },
      { label: 'Record Sales Return', sub: 'Credit Note', run: function () { if (CMS.khata && CMS.khata.openSalesReturnModal) CMS.khata.openSalesReturnModal(''); } },
      { label: 'Open 80mm Thermal POS Receipt', sub: 'Print', run: function () { CMS.thermal.open(); } },
      { label: 'Open Live Memo Designer', sub: 'Theme & Layout', run: function () { switchView('editor'); CMS.designer.open(); } },
      { label: 'Open Khata Ledger', sub: 'Analytics', run: function () { switchView('khata'); } },
      { label: 'Switch Active Profile / My Profiles', sub: 'Multi-Firm', run: openFirmSwitcherModal },
      { label: 'Load Demo Showcase Data', sub: 'Sample Bills', run: loadDemoData }
    ].filter(function (a) { return !q || a.label.toLowerCase().indexOf(q) !== -1; });

    var bills = Object.values(CMS.state.memos).filter(function (m) {
      return m && m.memoNo && (!q || (m.memoNo + ' ' + (m.clientName || '')).toLowerCase().indexOf(q) !== -1);
    }).slice(0, 5);

    var html = '<div class="cmd-group">Quick Actions</div>' + actions.map(function (a, i) {
      return '<div class="cmd-row" data-act="' + i + '"><span>' + a.label + '</span><small class="muted">' + a.sub + '</small></div>';
    }).join('');
    if (bills.length) {
      html += '<div class="cmd-group">Saved Bills</div>' + bills.map(function (m) {
        return '<div class="cmd-row" data-bill="' + CMS.esc(m.memoNo) + '"><span>' + CMS.esc(m.memoNo) + ' — ' + CMS.esc(m.clientName || 'Walk-in') + '</span><strong>₹' + CMS.money(m.netTotal, 0) + '</strong></div>';
      }).join('');
    }
    $('cmdResultsHost').innerHTML = html;
    $('cmdResultsHost').querySelectorAll('[data-act]').forEach(function (el) {
      el.addEventListener('click', function () { $('cmdPaletteModal').hidden = true; actions[Number(el.dataset.act)].run(); });
    });
    $('cmdResultsHost').querySelectorAll('[data-bill]').forEach(function (el) {
      el.addEventListener('click', function () { $('cmdPaletteModal').hidden = true; CMS.editor.loadBill(el.dataset.bill, false); });
    });
  }

  function applyTheme(mode, skipSave) {
    var dark = mode === 'dark';
    document.body.classList.toggle('theme-dark', dark);
    if ($('themeToggleBtn')) $('themeToggleBtn').textContent = dark ? '☀️' : '🌙';
    if (!skipSave && CMS.saveTheme) CMS.saveTheme(dark ? 'dark' : 'light');
  }

  CMS.applyTheme = applyTheme;
  CMS.switchView = switchView;
  CMS.applyProfileToUI = applyProfileToUI;
  CMS.refreshDashboard = refreshDashboard;
  CMS.renderFirmSwitcher = renderFirmSwitcher;
  CMS.openFirmSwitcherModal = openFirmSwitcherModal;
  window.__onQrReady = function () { if (CMS.editor) CMS.editor.renderPreview(false); if (CMS.license) CMS.license.refreshUI(); };
  window.addEventListener('online', function () {
    if (CMS.drive) { CMS.drive.updateSyncBadge('idle'); CMS.drive.pushIfConnected(); }
  });
  window.addEventListener('offline', function () {
    if (CMS.drive) CMS.drive.updateSyncBadge('idle');
    if (swRegistration && CMS.state && CMS.state.pendingSync) registerBackgroundSync(swRegistration);
  });
  window.addEventListener('hashchange', function () {
    applyShortcutRoute(location.hash);
  });
  window.addEventListener('beforeunload', function () {
    if (CMS.editor) CMS.editor.flushSave();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && CMS.editor) CMS.editor.flushSave();
  });
  function requestPersistentStorageOnce() {
    if (storagePersistRequested) return;
    storagePersistRequested = true;
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('cms_storage_persist_asked_v1') === '1') return;
    } catch (e) {}
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') return;
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('cms_storage_persist_asked_v1', '1');
    } catch (e) {}
    var checkAlready = typeof navigator.storage.persisted === 'function'
      ? navigator.storage.persisted().catch(function () { return false; })
      : Promise.resolve(false);
    checkAlready.then(function (already) {
      if (already) return false;
      return navigator.storage.persist();
    }).catch(function () {});
  }

  function isOverlayVisible(id) {
    var el = $(id);
    return Boolean(el && !el.hidden);
  }

  function isLicenseModalDismissible() {
    if (!isOverlayVisible('licenseModal')) return false;
    var closeBtn = $('closeLicenseModalBtn');
    return Boolean(closeBtn && !closeBtn.hidden);
  }

  function closeTopmostOverlay() {
    if (CMS.pinLock && CMS.pinLock.isLocked()) return false;
    if (isOverlayVisible('mobileNavDrawer')) {
      var d = $('mobileNavDrawer');
      var b = $('mobileNavBackdrop');
      if (d) d.hidden = true;
      if (b) b.hidden = true;
      if (CMS.consumeModalHistory) CMS.consumeModalHistory('mobileNavDrawer');
      return true;
    }
    if (isOverlayVisible('designerDrawer')) {
      if (CMS.designer && CMS.designer.close) CMS.designer.close();
      return true;
    }
    if (isOverlayVisible('cmdPaletteModal')) { CMS.closeModal('cmdPaletteModal'); return true; }
    if (isOverlayVisible('bulkModal')) { CMS.closeModal('bulkModal'); return true; }
    if (isOverlayVisible('genericModal')) { CMS.closeModal('genericModal'); return true; }
    if ($('mobStickyMoreMenu') && !$('mobStickyMoreMenu').hidden) {
      $('mobStickyMoreMenu').hidden = true;
      if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
      return true;
    }
    if (isLicenseModalDismissible()) { CMS.closeModal('licenseModal'); return true; }
    return false;
  }

  CMS.pushModalHistory = function (layerName) {
    try {
      if (!window.history || typeof history.pushState !== 'function') return;
      var tag = String(layerName || 'modal');
      if (history.state && history.state.cmsModal && history.state.cmsOverlay === tag) return;
      history.pushState({ cmsModal: true, cmsOverlay: tag }, '');
    } catch (e) {}
  };

  CMS.consumeModalHistory = function (layerName) {
    try {
      if (handlingPopState) return;
      if (!window.history || typeof history.back !== 'function') return;
      if (!history.state || !history.state.cmsModal) return;
      if (layerName && history.state.cmsOverlay !== layerName) return;
      ignoringSyntheticPop = true;
      setTimeout(function () { ignoringSyntheticPop = false; }, 150);
      history.back();
    } catch (e) {
      ignoringSyntheticPop = false;
    }
  };

  var _origCloseModal = CMS.closeModal;
  if (typeof _origCloseModal === 'function') {
    CMS.closeModal = function (id) {
      var wasOpen = isOverlayVisible(id);
      _origCloseModal(id);
      if (wasOpen && id) CMS.consumeModalHistory(id);
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (CMS.pinLock) CMS.pinLock.init();
    applyTheme(CMS.state.theme || localStorage.getItem(CMS.KEYS.THEME) || 'light', true);

    // Navigation bindings
    document.querySelectorAll('[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchView(btn.dataset.view); });
    });
    $('topNewBillBtn').addEventListener('click', function () { CMS.editor.startNewBill(); });
    if ($('topFirmSwitcherBtn')) $('topFirmSwitcherBtn').addEventListener('click', openFirmSwitcherModal);
    if ($('mobileFirmSwitcherBtn')) $('mobileFirmSwitcherBtn').addEventListener('click', openFirmSwitcherModal);
    if ($('sidebarBrandSwitcher')) $('sidebarBrandSwitcher').addEventListener('click', openFirmSwitcherModal);
    $('themeToggleBtn').addEventListener('click', function () {
      if (CMS.uiPolish && CMS.uiPolish.applyThemeMode) return;
      applyTheme(document.body.classList.contains('theme-dark') ? 'light' : 'dark');
    });
    $('topSyncPill').addEventListener('click', function () {
      if (CMS.uiPolish && CMS.uiPolish.openOrToggleSyncPopover) {
        CMS.uiPolish.openOrToggleSyncPopover($('topSyncPill'));
        return;
      }
      CMS.drive.connectAndSync(false).then(function () { CMS.showToast('Synced with Google Drive'); })
        .catch(function (e) { CMS.showToast(e.message || 'Drive sync cancelled', 'error'); });
    });

    // Dashboard actions
    $('dashLoadDemoBtn').addEventListener('click', loadDemoData);
    $('dashViewAllKhataBtn').addEventListener('click', function () { switchView('khata'); });
    $('qaNewMemo').addEventListener('click', function () { CMS.editor.startNewBill('cash_memo'); });
    $('qaNewGst').addEventListener('click', function () { CMS.editor.startNewBill('gst'); });
    $('qaOpenCatalog').addEventListener('click', function () { switchView('catalog'); });
    $('qaSyncDrive').addEventListener('click', function () { $('topSyncPill').click(); });

    // Modals & Drawers close handlers
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () { CMS.closeModal(btn.dataset.closeModal); });
    });
    ['bulkModal', 'genericModal', 'cmdPaletteModal'].forEach(function (id) {
      $(id).addEventListener('click', function (e) { if (e.target === $(id)) CMS.closeModal(id); });
    });
    $('closeDesignerBtn').addEventListener('click', CMS.designer.close);
    $('designerBackdrop').addEventListener('click', CMS.designer.close);

    // Command Palette
    $('openCmdPaletteBtn').addEventListener('click', openCmdPalette);
    $('cmdSearchInput').addEventListener('input', renderCmdResults);
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdPalette(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if ($('viewEditor') && !$('viewEditor').hidden && CMS.editor && CMS.editor.saveBillToKhata) {
          e.preventDefault();
          CMS.editor.saveBillToKhata();
        }
      }
      else if (e.key === 'Escape') {
        closeTopmostOverlay();
      }
    });

    // Android Back Button closes exactly ONE topmost safe overlay (never bypasses PIN or expired license)
    window.addEventListener('popstate', function () {
      if (ignoringSyntheticPop) {
        ignoringSyntheticPop = false;
        return;
      }
      handlingPopState = true;
      try {
        closeTopmostOverlay();
      } finally {
        handlingPopState = false;
      }
    });

    // Mobile keyboard-aware bottom dock hiding (only for text-entry fields, not checkboxes/selects/dates)
    function isKeyboardInput(el) {
      if (!el) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT') {
        var t = (el.type || 'text').toLowerCase();
        return /^(text|number|tel|email|search|url|password)$/.test(t);
      }
      return false;
    }
    document.addEventListener('focusin', function (e) {
      if (window.innerWidth <= 960 && isKeyboardInput(e.target)) document.body.classList.add('kb-open');
    });
    document.addEventListener('focusout', function () {
      setTimeout(function () {
        var ae = document.activeElement;
        if (!isKeyboardInput(ae)) document.body.classList.remove('kb-open');
      }, 120);
    });

    // PWA Install
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferredPrompt = e;
      if ($('sidebarInstallBtn')) $('sidebarInstallBtn').hidden = false;
    });
    if ($('sidebarInstallBtn')) {
      $('sidebarInstallBtn').addEventListener('click', function () {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () { deferredPrompt = null; $('sidebarInstallBtn').hidden = true; });
      });
    }

    // Initialize all modules
    CMS.settings.init();
    CMS.catalog.init();
    CMS.khata.init();
    CMS.editor.init();
    CMS.license.init();
    if (CMS.driveAutoReconnect) CMS.driveAutoReconnect.init();
    applyProfileToUI();
    refreshDashboard();
    if ($('settingsBuildVersion') && CMS.BUILD_VERSION) {
      $('settingsBuildVersion').textContent = 'Build: ' + CMS.BUILD_VERSION;
    }
    (function dismissAppSplash() {
      var splash = $('cmsAppSplash');
      if (!splash) return;
      var hide = function () {
        splash.classList.add('is-hidden');
        setTimeout(function () { if (splash.parentNode) splash.remove(); }, 320);
      };
      if (CMS.pinLock && CMS.pinLock.isLocked()) {
        hide();
      } else {
        setTimeout(hide, 360);
      }
    })();
    setTimeout(requestPersistentStorageOnce, 1500);
    if (CMS.state.corruptedKeys && CMS.state.corruptedKeys.length) {
      CMS.showToast('Recovered from corrupted browser storage. Export a backup in Settings.', 'error');
    }
    if ('launchQueue' in window && typeof window.launchQueue.setConsumer === 'function') {
      try {
        window.launchQueue.setConsumer(function (launchParams) {
          if (!launchParams || !launchParams.targetURL) return;
          try {
            var targetUrl = new URL(launchParams.targetURL, location.href);
            if (targetUrl.hash) applyShortcutRoute(targetUrl.hash);
          } catch (e) {}
        });
      } catch (e) {}
    }
    if (location.hash) applyShortcutRoute(location.hash);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (swUpdateReloadRequested && !swReloading) {
          swReloading = true;
          var toastEl = $('cmsSwUpdateToast');
          if (toastEl && toastEl.parentNode) toastEl.remove();
          location.reload();
        }
      });
      navigator.serviceWorker.addEventListener('message', function (event) {
        var data = event.data;
        if (!data || !data.type) return;
        if (data.type === 'CMS_SYNC_REQUESTED' || data.type === 'CMS_PERIODIC_SYNC') {
          if (CMS.drive && CMS.drive.pushIfConnected && navigator.onLine !== false && !(CMS.pinLock && CMS.pinLock.isLocked())) {
            CMS.drive.pushIfConnected();
          }
        }
      });
      var swRegPromise = window.__cmsSwRegPromise || navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      swRegPromise.then(function (reg) {
        if (!reg) return;
        swRegistration = reg;
        if (CMS.state && CMS.state.pendingSync) registerBackgroundSync(reg);
        registerPeriodicSync(reg);
        if (reg.waiting && navigator.serviceWorker.controller) {
          showSwUpdateToast(reg.waiting);
        }
        reg.addEventListener('updatefound', function () {
          var next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', function () {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              showSwUpdateToast(reg.waiting || next);
            }
          });
        });
      }).catch(function () {});
    }
  });
})();
