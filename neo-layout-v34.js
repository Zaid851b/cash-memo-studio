/* ==========================================================================
   CASH MEMO STUDIO NEO v34 — MOBILE-FIRST LAYOUT & NAVIGATION ENGINE
   Native Bottom Dock • Mobile Edit/Preview Split • Collapsible Bulk Card
   Keyboard-Aware HUD • Auto-Synced Workspace State
   ========================================================================== */
(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }

  var DOCK_ITEMS = [
    {
      targetId: 'navEditorBtn',
      label: 'Bill',
      icon: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
    },
    {
      targetId: 'navSummaryBtn',
      label: 'Khata',
      icon: '<svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>'
    },
    {
      targetId: 'navGstSetupBtn',
      label: 'GST',
      icon: '<svg viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg>'
    },
    {
      targetId: 'navDesignBtn',
      label: 'Design',
      icon: '<svg viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6z"/></svg>'
    },
    {
      targetId: 'navSettingsBtn',
      label: 'Settings',
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>'
    }
  ];

  /* 1. BUILD NATIVE MOBILE BOTTOM DOCK */
  function buildBottomDock() {
    if (byId('neoBottomDock')) return;
    var dock = document.createElement('nav');
    dock.id = 'neoBottomDock';
    dock.setAttribute('aria-label', 'Mobile Bottom Navigation');

    DOCK_ITEMS.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'neo-dock-btn';
      btn.setAttribute('data-dock-target', item.targetId);
      btn.innerHTML = item.icon + '<span>' + item.label + '</span>';
      btn.addEventListener('click', function () {
        var realBtn = byId(item.targetId);
        if (realBtn) realBtn.click();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        syncDockActiveState();
      });
      dock.appendChild(btn);
    });

    document.body.appendChild(dock);
  }

  function syncDockActiveState() {
    var dock = byId('neoBottomDock');
    if (!dock) return;
    var buttons = dock.querySelectorAll('.neo-dock-btn');
    var editorActive = false;

    buttons.forEach(function (btn) {
      var tid = btn.getAttribute('data-dock-target');
      var realBtn = byId(tid);
      var isActive = !!(realBtn && realBtn.classList.contains('active'));
      btn.classList.toggle('active', isActive);
      if (tid === 'navEditorBtn' && isActive) editorActive = true;
    });

    // Show mobile Edit/Preview switcher ONLY when Editor workspace is visible
    var splitBar = byId('neoMobileSplitBar');
    var edWs = byId('editorWorkspace');
    if (splitBar && edWs) {
      var isEdVisible = !edWs.hidden && getComputedStyle(edWs).display !== 'none' && editorActive;
      splitBar.hidden = !isEdVisible;
    }
  }

  /* 2. MOBILE SPLIT SWITCHER: EDIT BILL <-> LIVE PREVIEW */
  function setMobileEditorMode(mode) {
    document.body.classList.remove('neo-mob-mode-edit', 'neo-mob-mode-preview');
    document.body.classList.add(mode === 'preview' ? 'neo-mob-mode-preview' : 'neo-mob-mode-edit');

    var bEdit = byId('neoTabEditBill');
    var bPrev = byId('neoTabLivePreview');
    if (bEdit) bEdit.classList.toggle('active', mode !== 'preview');
    if (bPrev) bPrev.classList.toggle('active', mode === 'preview');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function buildMobileSplitBar() {
    if (byId('neoMobileSplitBar')) return;
    var edWs = byId('editorWorkspace');
    if (!edWs) return;

    var bar = document.createElement('div');
    bar.id = 'neoMobileSplitBar';
    bar.innerHTML =
      '<button type="button" class="neo-split-btn active" id="neoTabEditBill">' +
      '  <span>✏️ Edit Bill</span><span class="neo-split-pill" id="neoSplitItemPill">0</span>' +
      '</button>' +
      '<button type="button" class="neo-split-btn" id="neoTabLivePreview">' +
      '  <span>📄 Live Preview</span><span class="neo-split-pill" id="neoSplitTotalPill">₹0</span>' +
      '</button>';

    edWs.parentNode.insertBefore(bar, edWs);

    byId('neoTabEditBill').addEventListener('click', function () {
      setMobileEditorMode('edit');
    });
    byId('neoTabLivePreview').addEventListener('click', function () {
      setMobileEditorMode('preview');
    });

    // Add quick Export/Share bar inside Preview container for mobile 1-tap actions
    var pages = byId('pagesContainer');
    if (pages && !byId('neoPreviewQuickBar')) {
      var qbar = document.createElement('div');
      qbar.id = 'neoPreviewQuickBar';
      qbar.innerHTML =
        '<button type="button" class="btn btn-whatsapp" id="neoQWa">💬 WhatsApp</button>' +
        '<button type="button" class="btn btn-primary" id="neoQPng">🖼️ HD PNG</button>' +
        '<button type="button" class="btn btn-outline" id="neoQPdf">🖨️ PDF Print</button>' +
        '<button type="button" class="btn btn-secondary" id="neoQThermal">🧾 80mm POS</button>';
      pages.insertBefore(qbar, pages.firstChild);

      byId('neoQWa').addEventListener('click', function () {
        var b = byId('shareWhatsappBtn'); if (b) b.click();
      });
      byId('neoQPng').addEventListener('click', function () {
        var b = byId('downloadBtn'); if (b) b.click();
      });
      byId('neoQPdf').addEventListener('click', function () {
        var b = byId('printBtn'); if (b) b.click();
      });
      byId('neoQThermal').addEventListener('click', function () {
        if (window.openThermalPosModal) window.openThermalPosModal();
        else {
          var tb = byId('u33ThermalBtn'); if (tb) tb.click();
        }
      });
    }

    setMobileEditorMode('edit');
  }

  /* 3. COLLAPSIBLE BULK PASTE CARD (Keeps Mobile Editor Clean) */
  function enhanceBulkPasteCollapse() {
    var bulk = byId('bulkPaste');
    if (!bulk) return;
    var box = bulk.closest('.bulk-box');
    if (!box || box.getAttribute('data-neo-collapsed')) return;
    box.setAttribute('data-neo-collapsed', '1');

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'neo-collapse-toggle';
    toggle.innerHTML = '<span>⚡ Quick Bulk Paste Items (Optional)</span><span class="neo-chev">▾</span>';

    box.parentNode.insertBefore(toggle, box);
    box.style.display = 'none';

    toggle.addEventListener('click', function () {
      var isOpen = box.style.display !== 'none';
      box.style.display = isOpen ? 'none' : 'block';
      toggle.classList.toggle('open', !isOpen);
    });
  }

  /* 4. SYNC LIVE STATS INTO SPLIT BAR PILLS */
  function syncSplitPills() {
    var itemPill = byId('neoSplitItemPill');
    var totalPill = byId('neoSplitTotalPill');
    if (!itemPill && !totalPill) return;

    var badge = byId('itemCountBadge');
    if (badge && itemPill) {
      var m = (badge.textContent || '').match(/(\d+)/);
      itemPill.textContent = m ? m[1] + ' items' : '0';
    }

    // Grab live grand total from v33 HUD or rendered memo sheet
    var hudAmt = document.querySelector('#u33FloatingHud .u33-hud-amt, #u33HudTotal');
    if (hudAmt && totalPill && hudAmt.textContent.trim()) {
      totalPill.textContent = hudAmt.textContent.trim();
    }
  }

  /* 5. KEYBOARD-OPEN DETECTION (Hide Bottom Dock while typing on mobile) */
  function initKeyboardAwareness() {
    document.addEventListener('focusin', function (e) {
      if (window.innerWidth > 960) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        document.body.classList.add('neo-kb-open');
      }
    });
    document.addEventListener('focusout', function () {
      setTimeout(function () {
        var active = document.activeElement;
        var tag = (active && active.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          document.body.classList.remove('neo-kb-open');
        }
      }, 120);
    });
  }

  /* 6. BOOTSTRAP & OBSERVE WORKSPACE CHANGES */
  function initNeoV34() {
    buildBottomDock();
    buildMobileSplitBar();
    enhanceBulkPasteCollapse();
    initKeyboardAwareness();
    syncDockActiveState();
    syncSplitPills();

    // Observe active class changes on sidebar nav buttons
    var navList = document.querySelector('.left-nav-list');
    if (navList && window.MutationObserver) {
      var obs = new MutationObserver(function () {
        syncDockActiveState();
      });
      obs.observe(navList, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }

    // Periodic lightweight sync for live total/items in mobile split pill
    setInterval(function () {
      syncDockActiveState();
      syncSplitPills();
    }, 650);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(initNeoV34, 150);
    });
  } else {
    setTimeout(initNeoV34, 150);
  }
})();
