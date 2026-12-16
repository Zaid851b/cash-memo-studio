/* ==========================================================================
   CASH MEMO STUDIO — LIVE EFFECTS, ROLLING COUNTERS & SMART UX (live-ux-engine.js)
   ========================================================================== */
(function () {
  'use strict';

  var THEME_KEY = 'cashMemoStudio_ThemeMode_v1';
  var THEMES = [
    { id: 'light', label: '☀️ Studio' },
    { id: 'dark', label: '🌙 Dark Pro' },
    { id: 'contrast', label: '🔆 Daylight' }
  ];
  var currentZoomMode = 'fit';

  function byId(id) {
    return document.getElementById(id);
  }

  /* 1. THEME SWITCHER (Studio Light / Dark Pro / High-Contrast Daylight) */
  function applyThemeMode(themeId) {
    document.body.classList.remove('theme-dark', 'theme-contrast');
    if (themeId === 'dark') document.body.classList.add('theme-dark');
    else if (themeId === 'contrast') document.body.classList.add('theme-contrast');
    try { localStorage.setItem(THEME_KEY, themeId); } catch (e) {}

    var btn = byId('themeCycleBtn');
    if (btn) {
      var found = THEMES.filter(function (t) { return t.id === themeId; })[0] || THEMES[0];
      btn.textContent = found.label;
    }
  }

  function initThemeSwitcher() {
    var navInner = document.querySelector('.workspace-nav-inner');
    if (!navInner || byId('themeCycleBtn')) return;

    var rightWrap = document.createElement('div');
    rightWrap.className = 'ws-header-actions';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'themeCycleBtn';
    btn.className = 'theme-cycle-btn';
    btn.title = 'Switch Theme (Studio / Dark Pro / Daylight)';
    btn.textContent = '☀️ Studio';

    rightWrap.appendChild(btn);
    navInner.appendChild(rightWrap);

    var saved = 'light';
    try { saved = localStorage.getItem(THEME_KEY) || 'light'; } catch (e) {}
    applyThemeMode(saved);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var cur = 'light';
      if (document.body.classList.contains('theme-dark')) cur = 'dark';
      else if (document.body.classList.contains('theme-contrast')) cur = 'contrast';
      var nextIdx = (THEMES.findIndex(function (t) { return t.id === cur; }) + 1) % THEMES.length;
      applyThemeMode(THEMES[nextIdx].id);
    });
  }

  /* 2. SMART AUTOCOMPLETE DATALISTS FROM SAVED KHATA RECORDS */
  function refreshSmartAutocomplete() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}'); } catch (e) { raw = {}; }
    var memos = raw && raw.memos ? raw.memos : (raw || {});

    var clients = {};
    var locations = {};
    var mobiles = {};
    var itemDescs = {};

    Object.keys(memos).forEach(function (k) {
      var m = memos[k];
      if (!m || typeof m !== 'object') return;
      if (m.clientName && String(m.clientName).trim()) clients[String(m.clientName).trim()] = true;
      if (m.location && String(m.location).trim()) locations[String(m.location).trim()] = true;
      if (m.clientMobile && String(m.clientMobile).trim()) mobiles[String(m.clientMobile).trim()] = true;
      if (Array.isArray(m.items)) {
        m.items.forEach(function (it) {
          if (it && it.description && String(it.description).trim()) {
            itemDescs[String(it.description).trim()] = true;
          }
        });
      }
    });

    function ensureDatalist(id, valuesObj, inputIds) {
      var dl = byId(id);
      if (!dl) {
        dl = document.createElement('datalist');
        dl.id = id;
        document.body.appendChild(dl);
      }
      dl.innerHTML = Object.keys(valuesObj).slice(0, 80).map(function (val) {
        return '<option value="' + val.replace(/"/g, '&quot;') + '"></option>';
      }).join('');

      (inputIds || []).forEach(function (inpId) {
        var inp = byId(inpId);
        if (inp) inp.setAttribute('list', id);
      });
    }

    ensureDatalist('cmsClientList', clients, ['clientName']);
    ensureDatalist('cmsLocationList', locations, ['location']);
    ensureDatalist('cmsMobileList', mobiles, ['clientMobile']);
    ensureDatalist('cmsItemDescList', itemDescs, []);

    var descInputs = document.querySelectorAll('#itemEditors input[data-f="description"]');
    for (var i = 0; i < descInputs.length; i++) {
      descInputs[i].setAttribute('list', 'cmsItemDescList');
    }
  }

  /* 3. LIVE A4 SHEET UPDATE PULSE FLASH */
  function triggerLiveSheetPulse() {
    var sheets = document.querySelectorAll('.invoice-sheet');
    for (var i = 0; i < sheets.length; i++) {
      sheets[i].classList.remove('live-updated-flash');
      void sheets[i].offsetWidth;
      sheets[i].classList.add('live-updated-flash');
    }
  }

  /* 4. ROLLING / COUNT-UP KPI NUMBERS IN KHATA SUMMARY */
  function animateKpiNumbers() {
    var nums = document.querySelectorAll('#swKpiStrip .kpi-num');
    for (var i = 0; i < nums.length; i++) {
      (function (el) {
        if (el.dataset.animatedDone === '1') return;
        el.dataset.animatedDone = '1';
        var txt = el.textContent.trim();
        var match = txt.match(/^([^\d\-]*)([\d,]+(?:\.\d+)?)(.*)$/);
        if (!match) return;
        var prefix = match[1];
        var rawNum = parseFloat(match[2].replace(/,/g, ''));
        var suffix = match[3];
        var hasDecimals = match[2].indexOf('.') !== -1;
        if (!Number.isFinite(rawNum) || rawNum <= 0) return;

        var duration = 360;
        var startTs = performance.now();
        function step(now) {
          var t = Math.min(1, (now - startTs) / duration);
          var ease = 1 - Math.pow(1 - t, 3);
          var cur = rawNum * ease;
          var formatted = hasDecimals
            ? cur.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : Math.round(cur).toLocaleString('en-IN');
          el.textContent = prefix + formatted + suffix;
          if (t < 1) requestAnimationFrame(step);
          else el.textContent = txt;
        }
        requestAnimationFrame(step);
      })(nums[i]);
    }
  }

  /* 5. PREVIEW ZOOM CONTROLS (FIT WIDTH / 100%) + PAGE JUMP */
  function applyPreviewZoomMode(mode) {
    currentZoomMode = mode;
    var container = byId('pagesContainer');
    var fitBtn = byId('zoomFitBtn');
    var fullBtn = byId('zoom100Btn');
    if (fitBtn) fitBtn.classList.toggle('active', mode === 'fit');
    if (fullBtn) fullBtn.classList.toggle('active', mode === '100');

    if (!container) return;
    if (mode === '100') {
      container.style.overflowX = 'auto';
      container.style.alignItems = 'flex-start';
      container.querySelectorAll('.sheet-scaler').forEach(function (sc) {
        sc.style.width = '794px';
        sc.style.height = '1058px';
        if (sc.firstElementChild) sc.firstElementChild.style.transform = 'none';
      });
    } else {
      container.style.overflowX = 'hidden';
      container.style.alignItems = 'center';
      window.dispatchEvent(new Event('resize'));
    }
  }

  function initPreviewZoomBar() {
    var stageBar = document.querySelector('.preview-stage-bar');
    if (!stageBar || byId('zoomFitBtn')) return;

    stageBar.innerHTML =
      '<span>📄 Live Cash Memo Sheet</span>' +
      '<div class="preview-zoom-controls">' +
        '<button type="button" class="zoom-pill-btn active" id="zoomFitBtn">Fit</button>' +
        '<button type="button" class="zoom-pill-btn" id="zoom100Btn">100%</button>' +
        '<button type="button" class="zoom-pill-btn" id="jumpPreviewBtn" title="Scroll to Sheet">⬇ Sheet</button>' +
      '</div>';

    byId('zoomFitBtn').addEventListener('click', function () { applyPreviewZoomMode('fit'); });
    byId('zoom100Btn').addEventListener('click', function () { applyPreviewZoomMode('100'); });
    byId('jumpPreviewBtn').addEventListener('click', function () {
      var pc = byId('pagesContainer');
      if (pc) pc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* 6. MOBILE STICKY QUICK-ACTION DOCK */
  function initMobileStickyDock() {
    return;
    if (byId('mobileStickyDock')) return;
    var dock = document.createElement('nav');
    dock.id = 'mobileStickyDock';
    dock.className = 'mobile-sticky-dock';
    dock.setAttribute('aria-label', 'Quick Mobile Actions');
    dock.innerHTML =
      '<button type="button" class="mobile-dock-btn" id="dockAddItemBtn"><span>➕</span><span>Add Item</span></button>' +
      '<button type="button" class="mobile-dock-btn" id="dockKhataBtn"><span>📊</span><span>Khata</span></button>' +
      '<button type="button" class="mobile-dock-btn dock-gold" id="dockPreviewBtn"><span>📄</span><span>Preview</span></button>' +
      '<button type="button" class="mobile-dock-btn dock-green" id="dockShareBtn"><span>💬</span><span>WhatsApp</span></button>';

    document.body.appendChild(dock);

    byId('dockAddItemBtn').addEventListener('click', function () {
      if (byId('editorWorkspace') && byId('editorWorkspace').hidden && byId('navEditorBtn')) {
        byId('navEditorBtn').click();
      }
      if (byId('addItem')) byId('addItem').click();
      setTimeout(function () {
        refreshSmartAutocomplete();
        var rows = document.querySelectorAll('#itemEditors input[data-f="description"]');
        if (rows.length) rows[rows.length - 1].focus();
      }, 40);
    });

    byId('dockKhataBtn').addEventListener('click', function () {
      var inSummary = byId('summaryWorkspace') && !byId('summaryWorkspace').hidden;
      if (inSummary && byId('navEditorBtn')) byId('navEditorBtn').click();
      else if (byId('navSummaryBtn')) byId('navSummaryBtn').click();
    });

    byId('dockPreviewBtn').addEventListener('click', function () {
      if (byId('editorWorkspace') && byId('editorWorkspace').hidden && byId('navEditorBtn')) {
        byId('navEditorBtn').click();
      }
      setTimeout(function () {
        var pc = byId('pagesContainer');
        if (pc) pc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });

    byId('dockShareBtn').addEventListener('click', function () {
      if (byId('shareWhatsappBtn')) byId('shareWhatsappBtn').click();
    });
  }

  /* 7. ERROR SHAKE, SHIMMER & SUCCESS PULSE HOOKS */
  function attachFeedbackEffects() {
    var pinBtn = byId('pinSubmitBtn');
    if (pinBtn) {
      pinBtn.addEventListener('click', function () {
        setTimeout(function () {
          var err = byId('pinErrorMsg');
          var card = document.querySelector('#pinModal .pin-card');
          if (err && err.textContent.trim() && card) {
            card.classList.remove('anim-shake');
            void card.offsetWidth;
            card.classList.add('anim-shake');
          }
        }, 30);
      });
    }

    var licBtn = byId('activateLicenseCodeBtn');
    if (licBtn) {
      licBtn.addEventListener('click', function () {
        setTimeout(function () {
          var err = byId('licenseCodeErrorMsg');
          var card = document.querySelector('#licenseLockModal .license-lock-card');
          if (err && err.textContent.trim() && card) {
            card.classList.remove('anim-shake');
            void card.offsetWidth;
            card.classList.add('anim-shake');
          }
        }, 30);
      });
    }

    ['syncSheetBtn', 'swRefreshSheetBtn', 'saveBusinessProfileBtn'].forEach(function (id) {
      var b = byId(id);
      if (b) {
        b.addEventListener('click', function () {
          b.classList.remove('anim-success-pulse');
          void b.offsetWidth;
          b.classList.add('anim-success-pulse');
        });
      }
    });

    ['downloadBtn', 'shareWhatsappBtn'].forEach(function (id) {
      var b = byId(id);
      if (b) {
        b.addEventListener('click', function () {
          var pc = byId('pagesContainer');
          if (pc) {
            pc.classList.add('is-shimmer-loading');
            setTimeout(function () { pc.classList.remove('is-shimmer-loading'); }, 1200);
          }
        });
      }
    });
  }

  function initLiveUxEngine() {
    initThemeSwitcher();
    initPreviewZoomBar();
    initMobileStickyDock();
    attachFeedbackEffects();
    refreshSmartAutocomplete();

    var kpiStrip = byId('swKpiStrip');
    if (kpiStrip && typeof MutationObserver !== 'undefined') {
      var kpiObs = new MutationObserver(function () {
        animateKpiNumbers();
      });
      kpiObs.observe(kpiStrip, { childList: true });
    }

    var pagesContainer = byId('pagesContainer');
    if (pagesContainer && typeof MutationObserver !== 'undefined') {
      var sheetObs = new MutationObserver(function () {
        triggerLiveSheetPulse();
        refreshSmartAutocomplete();
        if (currentZoomMode === '100') {
          applyPreviewZoomMode('100');
        }
      });
      sheetObs.observe(pagesContainer, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLiveUxEngine);
  } else {
    initLiveUxEngine();
  }
})();
