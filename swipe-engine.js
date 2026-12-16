/* ==========================================================================
   CASH MEMO STUDIO — FULL-SCREEN 4-TAB 120FPS SWIPE ENGINE (swipe-engine.js)
   Order: Editor (Memo) -> Khata Summary -> Settings -> Design Memo
   ========================================================================== */
(function () {
  'use strict';

  var TAB_ORDER = ['editor', 'summary', 'gst_setup', 'design', 'settings'];
  var WORKSPACE_IDS = {
    editor: 'editorWorkspace',
    summary: 'summaryWorkspace',
    gst_setup: 'gstSetupWorkspace',
    settings: 'settingsWorkspace',
    design: 'editorWorkspace'
  };
  var NAV_BTN_IDS = {
    editor: 'navEditorBtn',
    summary: 'navSummaryBtn',
    gst_setup: 'navGstSetupBtn',
    settings: 'navSettingsBtn',
    design: 'navDesignBtn'
  };

  var startX = 0;
  var startY = 0;
  var currentX = 0;
  var lockState = null; // null | 'horizontal' | 'vertical' | 'ignore'
  var rafId = null;
  var snapTimer = null;
  var touchOriginEl = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function isDesignDrawerOpen() {
    var d = byId('memoDesignerDrawer');
    return Boolean(d && !d.hidden);
  }

  function getActiveTabKey() {
    if (isDesignDrawerOpen()) return 'design';
    if (byId('summaryWorkspace') && !byId('summaryWorkspace').hidden) return 'summary';
    if (byId('gstSetupWorkspace') && !byId('gstSetupWorkspace').hidden) return 'gst_setup';
    if (byId('settingsWorkspace') && !byId('settingsWorkspace').hidden) return 'settings';
    return 'editor';
  }

  function getDragTargetEl(key) {
    var active = key || getActiveTabKey();
    if (active === 'design') return byId('memoDesignerDrawer');
    return byId(WORKSPACE_IDS[active]);
  }

  function isBlockingOverlayOpen() {
    var drawer = byId('leftSidebarDrawer');
    if (drawer && drawer.classList.contains('open')) return true;
    var overlays = [
      'firstSetupModal',
      'licenseLockModal',
      'deleteAllConfirmModal',
      'installAppModal',
      'appUpdateModal'
    ];
    for (var i = 0; i < overlays.length; i++) {
      var el = byId(overlays[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function canInnerScrollHorizontally(target, dx) {
    if (!target || !target.closest) return false;
    var scrollable = target.closest('.ledger-table-wrap, .sw-quick-pills, [data-no-swipe]');
    if (!scrollable) return false;
    if (scrollable.hasAttribute('data-no-swipe')) return true;
    var maxScrollLeft = scrollable.scrollWidth - scrollable.clientWidth;
    if (maxScrollLeft <= 4) return false;
    if (dx < 0 && scrollable.scrollLeft < maxScrollLeft - 2) return true;
    if (dx > 0 && scrollable.scrollLeft > 2) return true;
    return false;
  }

  function setArmedRailButton(targetKey) {
    TAB_ORDER.forEach(function (k) {
      var btn = byId(NAV_BTN_IDS[k]);
      if (btn) {
        btn.classList.toggle('swipe-armed', Boolean(targetKey && k === targetKey && !btn.classList.contains('active')));
      }
    });
  }

  function resetAllTransforms(instant) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    var targets = [
      byId('editorWorkspace'),
      byId('summaryWorkspace'),
      byId('settingsWorkspace'),
      byId('memoDesignerDrawer')
    ];
    targets.forEach(function (el) {
      if (!el) return;
      el.classList.remove('is-dragging');
      if (instant) {
        el.classList.remove('is-snapping');
        el.style.transform = '';
        el.style.opacity = '';
      } else {
        el.classList.add('is-snapping');
        el.style.transform = 'translate3d(0, 0, 0)';
        el.style.opacity = '1';
      }
    });
    setArmedRailButton(null);
    if (!instant) {
      clearTimeout(snapTimer);
      snapTimer = setTimeout(function () {
        targets.forEach(function (el) {
          if (!el) return;
          el.classList.remove('is-snapping');
          el.style.transform = '';
          el.style.opacity = '';
        });
      }, 290);
    }
  }

  function renderDragFrame() {
    rafId = null;
    if (lockState !== 'horizontal') return;

    var activeKey = getActiveTabKey();
    var targetEl = getDragTargetEl(activeKey);
    if (!targetEl) return;

    var curIdx = TAB_ORDER.indexOf(activeKey);
    var hasPrev = curIdx > 0;
    var hasNext = curIdx < TAB_ORDER.length - 1;
    var dx = currentX - startX;

    // Rubber-band edge resistance on first ('editor') & last ('design') tabs
    var effectiveDx = dx;
    if ((dx > 0 && !hasPrev) || (dx < 0 && !hasNext)) {
      effectiveDx = dx * 0.24;
    } else {
      effectiveDx = dx * 0.88;
    }

    var clampedX = Math.max(-185, Math.min(185, effectiveDx));
    var opacityVal = Math.max(0.86, 1 - Math.abs(clampedX) / 920);

    targetEl.style.transform = 'translate3d(' + clampedX.toFixed(1) + 'px, 0, 0)';
    targetEl.style.opacity = opacityVal.toFixed(3);

    if (Math.abs(dx) >= 44) {
      if (dx < 0 && hasNext) setArmedRailButton(TAB_ORDER[curIdx + 1]);
      else if (dx > 0 && hasPrev) setArmedRailButton(TAB_ORDER[curIdx - 1]);
      else setArmedRailButton(null);
    } else {
      setArmedRailButton(null);
    }
  }

  function triggerTabChange(targetKey, dir) {
    resetAllTransforms(true);
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    if (targetKey === 'design') {
      if (typeof window.__openMemoDesignerDrawer === 'function') {
        window.__openMemoDesignerDrawer(dir);
      } else if (byId('navDesignBtn')) {
        byId('navDesignBtn').click();
      }
      return;
    }

    if (isDesignDrawerOpen() && typeof window.__closeMemoDesignerDrawer === 'function') {
      window.__closeMemoDesignerDrawer(true);
    }

    var btn = byId(NAV_BTN_IDS[targetKey]);
    if (btn) btn.click();

    var nextEl = byId(WORKSPACE_IDS[targetKey]);
    if (nextEl) {
      nextEl.classList.remove('ws-anim-left', 'ws-anim-right');
      void nextEl.offsetWidth;
      nextEl.classList.add(dir === 'left' ? 'ws-anim-right' : 'ws-anim-left');
    }
  }

  function initSwipeEngine() {
    ['editorWorkspace', 'summaryWorkspace', 'settingsWorkspace', 'memoDesignerDrawer'].forEach(function (id) {
      var el = byId(id);
      if (el) el.classList.add('ws-swipe-container');
    });

    function isKeyboardOrCursorActive(target) {
      var ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !ae.readOnly && !ae.disabled) {
        return true;
      }
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
        return true;
      }
      if (window.visualViewport && window.innerHeight && (window.innerHeight - window.visualViewport.height) > 120) {
        return true;
      }
      return false;
    }

    document.addEventListener('touchstart', function (e) {
      clearTimeout(snapTimer);
      if (!e.touches || e.touches.length !== 1 || isBlockingOverlayOpen() || isKeyboardOrCursorActive(e.target)) {
        lockState = 'ignore';
        touchOriginEl = null;
        return;
      }
      touchOriginEl = e.target;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      currentX = startX;
      lockState = null;
    }, { passive: true, capture: true });

    document.addEventListener('touchmove', function (e) {
      if (lockState === 'ignore' || lockState === 'vertical' || !e.touches || e.touches.length !== 1) return;

      var x = e.touches[0].clientX;
      var y = e.touches[0].clientY;
      var dx = x - startX;
      var dy = y - startY;

      if (lockState === null) {
        if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          if (canInnerScrollHorizontally(touchOriginEl, dx)) {
            lockState = 'ignore';
            return;
          }
          lockState = 'horizontal';
          if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
            document.activeElement.blur();
          }
          var targetEl = getDragTargetEl();
          if (targetEl) {
            targetEl.classList.remove('is-snapping', 'ws-anim-left', 'ws-anim-right');
            targetEl.classList.add('is-dragging');
          }
        } else {
          lockState = 'vertical';
          return;
        }
      }

      if (lockState === 'horizontal') {
        if (e.cancelable) e.preventDefault();
        currentX = x;
        if (!rafId) {
          rafId = requestAnimationFrame(renderDragFrame);
        }
      }
    }, { passive: false, capture: true });

    document.addEventListener('touchend', function (e) {
      if (lockState !== 'horizontal') {
        lockState = null;
        touchOriginEl = null;
        return;
      }
      var endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : currentX;
      var dx = endX - startX;
      var activeKey = getActiveTabKey();
      var curIdx = TAB_ORDER.indexOf(activeKey);

      lockState = null;
      touchOriginEl = null;

      if (dx <= -48 && curIdx < TAB_ORDER.length - 1) {
        triggerTabChange(TAB_ORDER[curIdx + 1], 'left');
      } else if (dx >= 48 && curIdx > 0) {
        triggerTabChange(TAB_ORDER[curIdx - 1], 'right');
      } else {
        resetAllTransforms(false);
      }
    }, { passive: true, capture: true });

    document.addEventListener('touchcancel', function () {
      if (lockState === 'horizontal') {
        resetAllTransforms(false);
      }
      lockState = null;
      touchOriginEl = null;
    }, { passive: true, capture: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSwipeEngine);
  } else {
    initSwipeEngine();
  }
})();
