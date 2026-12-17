/* ==========================================================================
   CASH MEMO STUDIO — MAIN ROUTER, COMMAND PALETTE & ANDROID UX (app.js)
   ========================================================================== */
(function () {
  'use strict';

  var currentView = 'editor';
  var VIEW_TITLES = {
    dashboard: 'Dashboard',
    editor: 'Bill Editor',
    khata: 'Khata Ledger',
    catalog: 'Catalog & Parties',
    settings: 'Settings'
  };

  function $(id) { return document.getElementById(id); }

  function toast(msg, type) {
    var stack = $('toastStack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.innerHTML = '<span class="toast-dot"></span><span>' + CMS.esc(msg) + '</span>';
    stack.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 220);
    }, 2600);
  }

  function applyBrandHeader() {
    var name = (CMS.state.profile.shopName || 'Cash Memo Studio').trim();
    var sub = (CMS.state.profile.shopSub || 'Billing & Khata').trim();
    var parts = name.split(/\s+/).filter(Boolean);
    var mono = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
    $('sbBrandMark').textContent = mono || 'CM';
    $('sbBrandName').textContent = name;
    $('sbBrandSub').textContent = sub;
    document.title = name + ' — Cash Memo Studio';
  }

  function navigate(view) {
    if (!VIEW_TITLES[view]) view = 'editor';
    if (currentView === 'editor' && view !== 'editor' && window.CMSEditor) CMSEditor.flushSave();
    currentView = view;
    Object.keys(VIEW_TITLES).forEach(function (v) {
      var panel = $('view_' + v);
      if (panel) panel.hidden = v !== view;
    });
    document.querySelectorAll('[data-nav]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.nav === view);
    });
    $('topbarTitle').textContent = VIEW_TITLES[view];
    $('mobStickyTotal').hidden = view !== 'editor';

    if (view === 'dashboard' && window.CMSKhata) CMSKhata.renderDashboard();
    if (view === 'khata' && window.CMSKhata) CMSKhata.renderKhata();
    if (view === 'catalog' && window.CMSCatalog) CMSCatalog.renderAll();
    if (view === 'editor' && window.CMSEditor) CMSEditor.fitSheets();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function refreshAllViews() {
    applyBrandHeader();
    if (window.CMSKhata) { CMSKhata.renderDashboard(); CMSKhata.renderKhata(); }
    if (window.CMSCatalog) CMSCatalog.renderAll();
    if (window.CMSEditor) CMSEditor.renderPreview(false);
    if (window.CMSDrive) CMSDrive.setSyncUi('idle');
    if (window.CMSLicense) CMSLicense.refreshUI();
  }

  /* Theme (Light / Dark) */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem(CMS.KEYS.THEME, t); } catch (e) {}
    $('themeToggleBtn').setAttribute('aria-label', t === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
  }

  /* Command Palette (Ctrl+K) */
  function openCommandPalette() {
    $('cmdModal').hidden = false;
    $('cmdInput').value = '';
    renderCommandResults();
    pushModalState('cmdModal');
    setTimeout(function () { $('cmdInput').focus(); }, 30);
  }

  function renderCommandResults() {
    var q = ($('cmdInput').value || '').trim().toLowerCase();
    var actions = [
      { label: 'New Cash Memo', hint: 'Editor', run: function () { CMSEditor.startNewBill('cash_memo'); } },
      { label: 'New GST Tax Invoice', hint: 'CGST/SGST/IGST', run: function () { CMSEditor.startNewBill('gst'); } },
      { label: 'New Quotation / Estimate', hint: 'Quote', run: function () { CMSEditor.startNewBill('quotation'); } },
      { label: 'Open Memo Designer', hint: 'Colors & Layout', run: function () { navigate('editor'); CMSDesigner.open(); } },
      { label: 'Open 80mm Thermal POS Receipt', hint: 'Print', run: function () { CMSThermal.open(); } },
      { label: 'View Party Account Statement', hint: 'Khata', run: function () { CMSKhata.openPartyStatementModal(); } },
      { label: 'Load Demo Showcase Data', hint: 'Sample Bills', run: function () { CMS.loadDemoShowcase(); refreshAllViews(); toast('Demo showcase data loaded', 'success'); } },
      { label: 'Toggle Light / Dark Mode', hint: 'Theme', run: function () { $('themeToggleBtn').click(); } }
    ].filter(function (a) { return !q || a.label.toLowerCase().indexOf(q) !== -1; });

    var memos = Object.values(CMS.state.memos).filter(function (m) {
      if (!m || !m.memoNo) return false;
      return !q || m.memoNo.toLowerCase().indexOf(q) !== -1 || String(m.clientName || '').toLowerCase().indexOf(q) !== -1;
    }).slice(0, 5);

    var html = '<div class="cmd-group-lbl">Actions</div>' + actions.map(function (a, i) {
      return '<div class="cmd-item" data-act="' + i + '"><span>' + CMS.esc(a.label) + '</span><small>' + CMS.esc(a.hint) + '</small></div>';
    }).join('');

    if (memos.length) {
      html += '<div class="cmd-group-lbl">Saved Bills</div>' + memos.map(function (m) {
        return '<div class="cmd-item" data-memo="' + CMS.esc(m.memoNo) + '"><span>' + CMS.esc(m.memoNo) + ' — ' + CMS.esc(m.clientName || 'Walk-in') + '</span><small>₹' + CMS.money(m.netTotal, 0) + '</small></div>';
      }).join('');
    }
    $('cmdResults').innerHTML = html;
    $('cmdResults').querySelectorAll('[data-act]').forEach(function (el) {
      el.addEventListener('click', function () { $('cmdModal').hidden = true; actions[Number(el.dataset.act)].run(); });
    });
    $('cmdResults').querySelectorAll('[data-memo]').forEach(function (el) {
      el.addEventListener('click', function () { $('cmdModal').hidden = true; CMSEditor.loadMemo(el.dataset.memo, false); });
    });
  }

  /* Android Back-Button History Handling for Modals & Drawers */
  var MODAL_IDS = ['cmdModal', 'thermalModal', 'statementModal', 'quickPickerModal', 'wipeModal', 'designerDrawer'];
  function pushModalState(id) {
    try { history.pushState({ cmsModal: id }, ''); } catch (e) {}
  }

  window.addEventListener('popstate', function () {
    for (var i = 0; i < MODAL_IDS.length; i++) {
      var el = $(MODAL_IDS[i]);
      if (el && !el.hidden) {
        if (MODAL_IDS[i] === 'designerDrawer') CMSDesigner.close();
        else el.hidden = true;
        return;
      }
    }
  });

  /* Keyboard Awareness on Mobile */
  function initKeyboardWatch() {
    function syncKb() {
      var open = false;
      if (window.visualViewport && window.innerHeight && (window.innerHeight - window.visualViewport.height) > 130) open = true;
      document.body.classList.toggle('kb-open', open);
    }
    if (window.visualViewport) window.visualViewport.addEventListener('resize', syncKb);
    document.addEventListener('focusin', function (e) {
      if (window.innerWidth <= 860 && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) document.body.classList.add('kb-open');
    });
    document.addEventListener('focusout', function () {
      setTimeout(function () {
        var ae = document.activeElement;
        if (!ae || !/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) document.body.classList.remove('kb-open');
      }, 120);
    });
  }

  function boot() {
    applyTheme(localStorage.getItem(CMS.KEYS.THEME) || 'light');
    applyBrandHeader();

    CMSEditor.init();
    CMSKhata.init();
    CMSCatalog.init();
    CMSDesigner.init();
    CMSThermal.init();
    CMSSettings.init();
    CMSDrive.setSyncUi('idle');
    CMSLicense.refreshUI();
    CMSLicense.enforceGate();

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { navigate(btn.dataset.nav); });
    });
    $('topbarNewBtn').addEventListener('click', function () { CMSEditor.startNewBill(); });
    $('topbarSyncBtn').addEventListener('click', function () {
      CMSDrive.connectAndSync(false, false).then(function () { toast('Google Drive synced', 'success'); }).catch(function (e) { toast(e.message || 'Sign in to sync Drive', 'info'); });
    });
    $('topbarSearchBtn').addEventListener('click', openCommandPalette);
    $('cmdCloseBtn').addEventListener('click', function () { $('cmdModal').hidden = true; });
    $('cmdModal').addEventListener('click', function (e) { if (e.target === $('cmdModal')) $('cmdModal').hidden = true; });
    $('cmdInput').addEventListener('input', renderCommandResults);

    $('themeToggleBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });
    $('sidebarLicenseBtn').addEventListener('click', function () {
      var ev = CMSLicense.evaluate();
      if (ev.status === 'activated') toast('Lifetime Pro License Active (' + CMS.state.profile.activatedCode + ')', 'success');
      else CMSLicense.openModal(!ev.expired);
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandPalette(); }
      else if (e.key === 'Escape') {
        MODAL_IDS.forEach(function (id) {
          if (id === 'designerDrawer') CMSDesigner.close();
          else if ($(id)) $(id).hidden = true;
        });
      }
    });

    initKeyboardWatch();
    navigate('editor');
  }

  window.onQrLibReady = function () {
    if (window.CMSEditor) CMSEditor.renderPreview(false);
  };

  window.CMSApp = {
    navigate: navigate,
    refreshAllViews: refreshAllViews,
    applyBrandHeader: applyBrandHeader,
    toast: toast,
    pushModalState: pushModalState
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
