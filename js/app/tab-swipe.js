/* ==========================================================================
   CASH MEMO STUDIO — TAB-ONLY SWIPE NAVIGATION (tab-swipe.js)
   Allows horizontal touch swipe to switch ONLY within tab groups (never
   switching main sidebar/bottom-nav views).
   ========================================================================== */
(function () {
  'use strict';

  var MIN_SWIPE_X = 48;
  var MAX_SWIPE_TIME = 600;
  var HORIZ_RATIO = 1.45;
  var VERTICAL_CANCEL_RATIO = 1.15;

  function isPinLocked() {
    return Boolean(window.CMS && window.CMS.pinLock && window.CMS.pinLock.isLocked());
  }

  function isAnyBlockingModalOpen() {
    var modals = document.querySelectorAll('.modal-backdrop, .cms-modal-backdrop, #mobileNavDrawer');
    for (var i = 0; i < modals.length; i++) {
      if (!modals[i].hidden && modals[i].offsetParent !== null) return true;
    }
    var designer = document.getElementById('designerDrawer');
    if (designer && !designer.hidden && designer.classList.contains('open')) return true;
    return false;
  }

  function isIgnoredTarget(el) {
    if (!el || !el.closest) return false;
    if (el.closest('input[type="range"], input[type="color"], [contenteditable="true"], .no-tab-swipe')) {
      return true;
    }
    var active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      if (el === active || el.closest('input, textarea') === active) {
        return true;
      }
    }
    return false;
  }

  function hasHorizontalScrollAncestor(el, stopAt) {
    var cur = el;
    while (cur && cur !== stopAt && cur !== document.body) {
      if (cur.classList && (cur.classList.contains('table-wrap') || cur.classList.contains('pill-strip') || cur.classList.contains('settings-tabs'))) {
        if (cur.scrollWidth > cur.clientWidth + 12) {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function getVisibleTabButtons(tabContainer) {
    if (!tabContainer) return [];
    var all = tabContainer.querySelectorAll('button');
    var list = [];
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (!b.disabled && !b.hidden && b.offsetParent !== null) list.push(b);
    }
    return list;
  }

  function pulseAnimation(el, dir) {
    if (!el) return;
    var cls = dir > 0 ? 'cms-swipe-next' : 'cms-swipe-prev';
    el.classList.remove('cms-swipe-next', 'cms-swipe-prev');
    // Force reflow so rapid consecutive swipes still animate
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el.__cmsSwipeTimer);
    el.__cmsSwipeTimer = setTimeout(function () {
      el.classList.remove('cms-swipe-next', 'cms-swipe-prev');
    }, 240);
  }

  function switchTabByDelta(tabContainer, delta, animateTarget) {
    var btns = getVisibleTabButtons(tabContainer);
    if (btns.length < 2) return false;
    var activeIdx = -1;
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].classList.contains('active')) {
        activeIdx = i;
        break;
      }
    }
    if (activeIdx === -1) activeIdx = 0;
    var nextIdx = activeIdx + delta;
    if (nextIdx < 0 || nextIdx >= btns.length) return false;

    var targetBtn = btns[nextIdx];
    targetBtn.click();
    try {
      if (typeof targetBtn.scrollIntoView === 'function') {
        targetBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    } catch (e) {}

    var animEl = typeof animateTarget === 'function' ? animateTarget() : animateTarget;
    pulseAnimation(animEl, delta);
    return true;
  }

  function bindSwipeZone(zoneEl, resolveGroup, options) {
    if (!zoneEl || zoneEl.__cmsTabSwipeBound) return;
    zoneEl.__cmsTabSwipeBound = true;
    var opts = options || {};

    var state = null;

    zoneEl.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) { state = null; return; }
      if (isPinLocked()) { state = null; return; }
      if (!opts.insideDrawer && isAnyBlockingModalOpen()) { state = null; return; }
      if (isIgnoredTarget(e.target)) { state = null; return; }
      if (hasHorizontalScrollAncestor(e.target, zoneEl)) { state = null; return; }

      var group = resolveGroup(e.target);
      if (!group || !group.tabContainer) { state = null; return; }

      var t = e.touches[0];
      state = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        cancelled: false,
        group: group
      };
    }, { passive: true });

    zoneEl.addEventListener('touchmove', function (e) {
      if (!state || state.cancelled || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - state.startX;
      var dy = t.clientY - state.startY;
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * VERTICAL_CANCEL_RATIO) {
        state.cancelled = true;
      }
    }, { passive: true });

    zoneEl.addEventListener('touchend', function (e) {
      if (!state || state.cancelled || !e.changedTouches || !e.changedTouches.length) {
        state = null;
        return;
      }
      var t = e.changedTouches[0];
      var dx = t.clientX - state.startX;
      var dy = t.clientY - state.startY;
      var dt = Date.now() - state.startTime;
      var group = state.group;
      state = null;

      if (dt > MAX_SWIPE_TIME) return;
      if (Math.abs(dx) < MIN_SWIPE_X) return;
      if (Math.abs(dx) < Math.abs(dy) * HORIZ_RATIO) return;

      // Swipe left (dx < 0) => next tab (+1); swipe right (dx > 0) => previous tab (-1)
      var delta = dx < 0 ? 1 : -1;
      switchTabByDelta(group.tabContainer, delta, group.animateTarget);
    }, { passive: true });

    zoneEl.addEventListener('touchcancel', function () {
      state = null;
    }, { passive: true });
  }

  function initTabSwipe() {
    // 1. Bill Editor: Cash Memo | GST Invoice | Quotation (inside editor column only)
    var editorCol = document.querySelector('#viewEditor .editor-col');
    bindSwipeZone(editorCol, function () {
      return {
        tabContainer: document.getElementById('docModeSegment'),
        animateTarget: document.querySelector('#viewEditor .editor-meta-card')
      };
    });

    // 1b. Mobile Editor Switch bar itself (Edit Bill | Live Preview)
    var mobSwitch = document.querySelector('#viewEditor .mobile-editor-switch .segmented');
    bindSwipeZone(mobSwitch, function () {
      return { tabContainer: mobSwitch, animateTarget: null };
    });

    // 2. Khata Ledger: All Documents | Cash Memos | GST Invoices | Quotations
    var viewKhata = document.getElementById('viewKhata');
    bindSwipeZone(viewKhata, function (target) {
      if (target && target.closest && target.closest('#khataTableBody tr')) {
        return null;
      }
      return {
        tabContainer: document.getElementById('khataDocTypePills'),
        animateTarget: viewKhata.querySelector('.table-wrap')
      };
    });

    // 3. Catalog & Parties: Smart Item Catalog | Saved Parties | Party-Wise Rates
    var viewCatalog = document.getElementById('viewCatalog');
    bindSwipeZone(viewCatalog, function () {
      return {
        tabContainer: document.getElementById('catalogSubSwitch'),
        animateTarget: function () {
          var ids = ['catalogItemsPanel', 'catalogPartiesPanel', 'catalogPricingPanel'];
          for (var i = 0; i < ids.length; i++) {
            var p = document.getElementById(ids[i]);
            if (p && !p.hidden) return p;
          }
          return null;
        }
      };
    });

    // 4. Settings: Nested sub-tabs take priority inside their own panels;
    //    Settings top tabs (#settingsTabs) work on the tab strip and outer panels.
    var viewSettings = document.getElementById('viewSettings');
    bindSwipeZone(viewSettings, function (target) {
      var settingsTabs = document.getElementById('settingsTabs');
      if (target && target.closest && target.closest('#settingsTabs')) {
        return {
          tabContainer: settingsTabs,
          animateTarget: function () { return viewSettings.querySelector('.settings-panel:not([hidden])'); }
        };
      }
      if (target && target.closest && target.closest('#stab_shop')) {
        return {
          tabContainer: document.getElementById('bizDetailsTabSegment'),
          animateTarget: function () { return document.querySelector('#stab_shop .biz-subpanel:not([hidden])'); }
        };
      }
      if (target && target.closest && target.closest('#stab_numbering')) {
        return {
          tabContainer: document.getElementById('docSeriesModeSegment'),
          animateTarget: document.getElementById('docSeriesBox')
        };
      }
      if (target && target.closest && target.closest('#stab_branding')) {
        return {
          tabContainer: document.getElementById('brandModeSegment'),
          animateTarget: document.getElementById('stab_branding')
        };
      }
      return {
        tabContainer: settingsTabs,
        animateTarget: function () { return viewSettings.querySelector('.settings-panel:not([hidden])'); }
      };
    });

    // 5. Bill Designer Drawer: Mode tabs (Cash/GST/Quo) & Design tabs (Theme/Layout/Sections)
    var designerBody = document.getElementById('designerDrawerBody');
    bindSwipeZone(designerBody, function (target) {
      if (target && target.closest && target.closest('.des-mode-box')) {
        return {
          tabContainer: document.getElementById('desModeSeg'),
          animateTarget: designerBody
        };
      }
      return {
        tabContainer: document.getElementById('desTabSeg'),
        animateTarget: designerBody
      };
    }, { insideDrawer: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTabSwipe);
  } else {
    initTabSwipe();
  }
})();
