/* ==========================================================================
   CASH MEMO STUDIO — 120FPS HARDWARE-ACCELERATED SWIPE ENGINE (swipe-engine.js)
   ========================================================================== */
(function () {
  'use strict';

  var TAB_ORDER = ['editor', 'summary', 'settings'];
  var WORKSPACE_IDS = {
    editor: 'editorWorkspace',
    summary: 'summaryWorkspace',
    settings: 'settingsWorkspace'
  };
  var NAV_BTN_IDS = {
    editor: 'navEditorBtn',
    summary: 'navSummaryBtn',
    settings: 'navSettingsBtn'
  };

  var startX = 0;
  var startY = 0;
  var currentX = 0;
  var lockState = null; // null | 'horizontal' | 'vertical' | 'ignore'
  var rafId = null;
  var snapTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function getActiveTabKey() {
    if (byId('summaryWorkspace') && !byId('summaryWorkspace').hidden) return 'summary';
    if (byId('settingsWorkspace') && !byId('settingsWorkspace').hidden) return 'settings';
    return 'editor';
  }

  function getWorkspaceEl(key) {
    return byId(WORKSPACE_IDS[key || getActiveTabKey()]);
  }

  function isOverlayOpen() {
    var drawer = byId('leftSidebarDrawer');
    if (drawer && drawer.classList.contains('open')) return true;
    var overlays = [
      'pinModal',
      'changePinModal',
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

  function shouldIgnoreTarget(target) {
    if (!target) return true;
    var tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option') {
      return true;
    }
    if (target.closest && target.closest('.ledger-table-wrap, .sw-quick-pills, [data-no-swipe]')) {
      var scrollable = target.closest('.ledger-table-wrap, .sw-quick-pills');
      if (scrollable && scrollable.scrollWidth > scrollable.clientWidth + 4) {
        return true;
      }
    }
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

  function syncStepperPills(activeKey) {
    var dots = document.querySelectorAll('.ws-step-dot');
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('active', dots[i].getAttribute('data-tab') === activeKey);
    }
  }

  function resetAllTransforms(instant) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    TAB_ORDER.forEach(function (k) {
      var el = getWorkspaceEl(k);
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
        TAB_ORDER.forEach(function (k) {
          var el = getWorkspaceEl(k);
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
    var wsEl = getWorkspaceEl(activeKey);
    if (!wsEl) return;

    var curIdx = TAB_ORDER.indexOf(activeKey);
    var hasPrev = curIdx > 0;
    var hasNext = curIdx < TAB_ORDER.length - 1;
    var dx = currentX - startX;

    // Rubber-band edge resistance on first & last tabs
    var effectiveDx = dx;
    if ((dx > 0 && !hasPrev) || (dx < 0 && !hasNext)) {
      effectiveDx = dx * 0.24;
    } else {
      effectiveDx = dx * 0.88;
    }

    var clampedX = Math.max(-185, Math.min(185, effectiveDx));
    var opacityVal = Math.max(0.86, 1 - Math.abs(clampedX) / 920);

    wsEl.style.transform = 'translate3d(' + clampedX.toFixed(1) + 'px, 0, 0)';
    wsEl.style.opacity = opacityVal.toFixed(3);

    if (Math.abs(dx) >= 48) {
      if (dx < 0 && hasNext) setArmedRailButton(TAB_ORDER[curIdx + 1]);
      else if (dx > 0 && hasPrev) setArmedRailButton(TAB_ORDER[curIdx - 1]);
      else setArmedRailButton(null);
    } else {
      setArmedRailButton(null);
    }
  }

  function triggerTabChange(targetKey, dir) {
    resetAllTransforms(true);
    var btn = byId(NAV_BTN_IDS[targetKey]);
    if (btn) btn.click();

    var nextEl = getWorkspaceEl(targetKey);
    if (nextEl) {
      nextEl.classList.remove('ws-anim-left', 'ws-anim-right');
      void nextEl.offsetWidth;
      nextEl.classList.add(dir === 'left' ? 'ws-anim-right' : 'ws-anim-left');
    }
    syncStepperPills(targetKey);
  }

  function initSwipeEngine() {
    TAB_ORDER.forEach(function (k) {
      var el = getWorkspaceEl(k);
      if (el) el.classList.add('ws-swipe-container');
    });

    // Interactive Segmented Pill Switcher inside .swipe-hint-bar
    var hintBar = document.querySelector('.swipe-hint-bar');
    if (hintBar) {
      hintBar.innerHTML =
        '<div class="ws-pill-stepper" role="tablist" aria-label="Workspace Switcher">' +
        '<button type="button" class="ws-step-dot active" data-tab="editor">📝 Editor</button>' +
        '<button type="button" class="ws-step-dot" data-tab="summary">📊 Khata</button>' +
        '<button type="button" class="ws-step-dot" data-tab="settings">⚙️ Settings</button>' +
        '</div>';

      hintBar.addEventListener('click', function (e) {
        var dot = e.target.closest('.ws-step-dot');
        if (!dot) return;
        var targetKey = dot.getAttribute('data-tab');
        var curIdx = TAB_ORDER.indexOf(getActiveTabKey());
        var nextIdx = TAB_ORDER.indexOf(targetKey);
        if (nextIdx !== -1 && nextIdx !== curIdx) {
          triggerTabChange(targetKey, nextIdx > curIdx ? 'left' : 'right');
        }
      });
    }

    // Keep pill switcher synced with sidebar & action buttons
    ['navEditorBtn', 'navSummaryBtn', 'navSettingsBtn', 'summaryBackEditorBtn', 'backToEditorBtn', 'settingsBackBtn'].forEach(function (id) {
      var el = byId(id);
      if (el) {
        el.addEventListener('click', function () {
          setTimeout(function () { syncStepperPills(getActiveTabKey()); }, 25);
        });
      }
    });

    document.addEventListener('touchstart', function (e) {
      clearTimeout(snapTimer);
      if (!e.touches || e.touches.length !== 1 || isOverlayOpen() || shouldIgnoreTarget(e.target)) {
        lockState = 'ignore';
        return;
      }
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

      // Strict 12px deadzone before locking horizontal vs vertical axis
      if (lockState === null) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.25) {
          lockState = 'horizontal';
          var wsEl = getWorkspaceEl();
          if (wsEl) {
            wsEl.classList.remove('is-snapping', 'ws-anim-left', 'ws-anim-right');
            wsEl.classList.add('is-dragging');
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
        return;
      }
      var endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : currentX;
      var dx = endX - startX;
      var activeKey = getActiveTabKey();
      var curIdx = TAB_ORDER.indexOf(activeKey);

      lockState = null;

      if (dx <= -52 && curIdx < TAB_ORDER.length - 1) {
        triggerTabChange(TAB_ORDER[curIdx + 1], 'left');
      } else if (dx >= 52 && curIdx > 0) {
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
    }, { passive: true, capture: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSwipeEngine);
  } else {
    initSwipeEngine();
  }
})();
