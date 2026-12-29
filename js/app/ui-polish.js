/* ==========================================================================
   CASH MEMO STUDIO — BATCH 1 UI/UX POLISH (ui-polish.js)
   - Sliding Active Tab Indicator Pill (.segmented)
   - System / Light / Dark Theme & Brand Accent Picker
   - Offline / Online Smart Status Pill
   - Google Drive Sync Status Popover
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS || {};
  var THEME_PREF_KEY = 'cms_theme_pref_v1';
  var ACCENT_PREF_KEY = 'cms_accent_pref_v1';

  var ACCENTS = {
    teal:    { label: 'Teal',    light: '#0f766e', lightHover: '#0d9488', dark: '#2dd4bf', darkBtn: '#0d9488', darkHover: '#14b8a6', rgbL: '15, 118, 110',  rgbD: '45, 212, 191' },
    blue:    { label: 'Blue',    light: '#1d4ed8', lightHover: '#2563eb', dark: '#60a5fa', darkBtn: '#2563eb', darkHover: '#3b82f6', rgbL: '29, 78, 216',   rgbD: '96, 165, 250' },
    indigo:  { label: 'Indigo',  light: '#4338ca', lightHover: '#4f46e5', dark: '#818cf8', darkBtn: '#4f46e5', darkHover: '#6366f1', rgbL: '67, 56, 202',   rgbD: '129, 140, 248' },
    emerald: { label: 'Emerald', light: '#047857', lightHover: '#059669', dark: '#34d399', darkBtn: '#059669', darkHover: '#10b981', rgbL: '4, 120, 87',    rgbD: '52, 211, 153' },
    amber:   { label: 'Amber',   light: '#b45309', lightHover: '#d97706', dark: '#fbbf24', darkBtn: '#d97706', darkHover: '#f59e0b', rgbL: '180, 83, 9',    rgbD: '251, 191, 36' }
  };

  /* ---------------- 1. SLIDING TAB INDICATOR ---------------- */
  function syncSegIndicator(seg) {
    if (!seg || seg.offsetParent === null) return;
    var active = seg.querySelector('button.active');
    var ind = seg.querySelector(':scope > .cms-seg-indicator');
    if (!active) {
      if (ind) ind.style.opacity = '0';
      return;
    }
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'cms-seg-indicator';
      ind.setAttribute('aria-hidden', 'true');
      seg.insertBefore(ind, seg.firstChild);
      seg.classList.add('cms-has-indicator');
    }
    var segRect = seg.getBoundingClientRect();
    var btnRect = active.getBoundingClientRect();
    if (!segRect.width || !btnRect.width) return;
    var left = btnRect.left - segRect.left - (seg.clientLeft || 0) + seg.scrollLeft;
    var top = btnRect.top - segRect.top - (seg.clientTop || 0);
    ind.style.opacity = '1';
    ind.style.width = btnRect.width + 'px';
    ind.style.height = btnRect.height + 'px';
    ind.style.transform = 'translate3d(' + left + 'px, ' + top + 'px, 0)';
  }

  function initSegmentedIndicators() {
    var segs = document.querySelectorAll('.segmented');
    segs.forEach(function (seg) {
      if (seg.__cmsIndBound) return;
      seg.__cmsIndBound = true;
      syncSegIndicator(seg);
      seg.addEventListener('click', function () {
        requestAnimationFrame(function () { syncSegIndicator(seg); });
      });
      if (typeof MutationObserver === 'function') {
        var obs = new MutationObserver(function () {
          requestAnimationFrame(function () { syncSegIndicator(seg); });
        });
        obs.observe(seg, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
      }
      if (typeof ResizeObserver === 'function') {
        var ro = new ResizeObserver(function () { syncSegIndicator(seg); });
        ro.observe(seg);
      }
    });
    window.addEventListener('resize', function () {
      document.querySelectorAll('.segmented').forEach(syncSegIndicator);
    }, { passive: true });
    document.addEventListener('click', function () {
      requestAnimationFrame(function () {
        document.querySelectorAll('.segmented').forEach(syncSegIndicator);
      });
    }, { passive: true });
  }

  /* ---------------- 2. THEME (SYSTEM / LIGHT / DARK) & ACCENT ---------------- */
  var mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function getSavedThemeMode() {
    try {
      var v = localStorage.getItem(THEME_PREF_KEY);
      if (v === 'light' || v === 'dark' || v === 'system') return v;
    } catch (e) {}
    return document.body.classList.contains('theme-dark') ? 'dark' : 'system';
  }

  function getSavedAccent() {
    try {
      var v = localStorage.getItem(ACCENT_PREF_KEY);
      if (v && ACCENTS[v]) return v;
    } catch (e) {}
    return 'teal';
  }

  var _appearanceSyncTimer = null;
  function queueAppearanceSync() {
    if (window.CMS && window.CMS.drive && window.CMS.drive.pushIfConnected) {
      clearTimeout(_appearanceSyncTimer);
      _appearanceSyncTimer = setTimeout(function () { window.CMS.drive.pushIfConnected(); }, 900);
    }
  }

  function applyAccent(key, skipSave) {
    var k = ACCENTS[key] ? key : 'teal';
    var a = ACCENTS[k];
    var isDark = document.body.classList.contains('theme-dark');
    var targets = [document.documentElement, document.body];
    var rgb = isDark ? a.rgbD : a.rgbL;
    targets.forEach(function (el) {
      el.style.setProperty('--primary', isDark ? a.dark : a.light);
      el.style.setProperty('--primary-btn', isDark ? a.darkBtn : a.light);
      el.style.setProperty('--primary-hover', isDark ? a.darkHover : a.lightHover);
      el.style.setProperty('--primary-soft', 'rgba(' + rgb + ', ' + (isDark ? '0.14' : '0.10') + ')');
      el.style.setProperty('--primary-border', 'rgba(' + rgb + ', ' + (isDark ? '0.32' : '0.25') + ')');
    });
    if (!skipSave) {
      try {
        localStorage.setItem(ACCENT_PREF_KEY, k);
        localStorage.setItem('cms_ui_accent_updated_v1', new Date().toISOString());
      } catch (e) {}
      queueAppearanceSync();
    }
    document.querySelectorAll('#cmsAccentPicker [data-accent]').forEach(function (sw) {
      sw.classList.toggle('active', sw.dataset.accent === k);
    });
  }

  function applyThemeMode(mode, skipSave) {
    var m = (mode === 'light' || mode === 'dark' || mode === 'system') ? mode : 'system';
    var effectiveDark = m === 'dark' || (m === 'system' && Boolean(mediaQuery && mediaQuery.matches));
    document.body.classList.toggle('theme-dark', effectiveDark);
    var btn = document.getElementById('themeToggleBtn');
    if (btn) btn.textContent = effectiveDark ? '☀️' : '🌙';
    if (!skipSave) {
      try { localStorage.setItem(THEME_PREF_KEY, m); } catch (e) {}
      if (CMS.saveTheme) CMS.saveTheme(effectiveDark ? 'dark' : 'light');
      queueAppearanceSync();
    }
    document.querySelectorAll('#cmsThemeModeSeg button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tmode === m);
    });
    var seg = document.getElementById('cmsThemeModeSeg');
    if (seg) requestAnimationFrame(function () { syncSegIndicator(seg); });
    applyAccent(getSavedAccent(), true);
  }

  function syncAppearanceFromStorage() {
    applyThemeMode(getSavedThemeMode(), true);
  }

  function initAppearanceControls() {
    var savedMode = getSavedThemeMode();
    applyThemeMode(savedMode, true);

    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', function () {
        if (getSavedThemeMode() === 'system') applyThemeMode('system', true);
      });
    }

    var seg = document.getElementById('cmsThemeModeSeg');
    if (seg) {
      seg.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          applyThemeMode(b.dataset.tmode);
        });
      });
    }

    var picker = document.getElementById('cmsAccentPicker');
    if (picker) {
      picker.querySelectorAll('[data-accent]').forEach(function (sw) {
        sw.addEventListener('click', function () {
          applyAccent(sw.dataset.accent);
          if (CMS.showToast) CMS.showToast('Theme accent updated');
        });
      });
    }

    // Keep topbar toggle button in sync with 3-way preference
    var topBtn = document.getElementById('themeToggleBtn');
    if (topBtn && !topBtn.__cmsPolished) {
      topBtn.__cmsPolished = true;
      topBtn.addEventListener('click', function () {
        var next = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
        applyThemeMode(next);
      });
    }
  }

  /* ---------------- 3. OFFLINE / ONLINE SMART PILL ---------------- */
  var netHideTimer = null;
  function showNetPill(state) {
    var pill = document.getElementById('cmsNetStatusPill');
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'cmsNetStatusPill';
      pill.className = 'cms-net-pill';
      pill.setAttribute('role', 'status');
      document.body.appendChild(pill);
    }
    clearTimeout(netHideTimer);
    if (state === 'offline') {
      pill.className = 'cms-net-pill is-offline show';
      pill.innerHTML = '<span class="cms-net-dot"></span><span>Offline — Bills saved locally</span>';
    } else {
      pill.className = 'cms-net-pill is-online show';
      pill.innerHTML = '<span class="cms-net-dot"></span><span>Back online • Ready to sync</span>';
      netHideTimer = setTimeout(function () {
        pill.classList.remove('show');
      }, 2600);
    }
  }

  function initNetworkPill() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showNetPill('offline');
    }
    window.addEventListener('offline', function () { showNetPill('offline'); });
    window.addEventListener('online', function () { showNetPill('online'); });
  }

  /* ---------------- 4. SYNC STATUS POPOVER ---------------- */
  var syncPopoverEl = null;

  function closeSyncPopover() {
    if (syncPopoverEl) {
      syncPopoverEl.hidden = true;
    }
  }

  function formatSyncAgo(iso) {
    if (!iso) return 'Not synced yet';
    var ts = Date.parse(iso);
    if (!ts || isNaN(ts)) return String(iso);
    var sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 60) return 'Just now';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
    if (sec < 86400) return Math.floor(sec / 3600) + 'h ago';
    return new Date(ts).toLocaleDateString();
  }

  function openOrToggleSyncPopover(anchorBtn) {
    var dm = (CMS.state && CMS.state.driveMeta) || {};
    var isConnected = Boolean(dm.spreadsheetId || dm.connectedEmail || dm.permanentlyBound);
    if (!isConnected) {
      if (CMS.drive && CMS.drive.connectAndSync) {
        CMS.drive.connectAndSync(false)
          .then(function () { if (CMS.showToast) CMS.showToast('Synced with Google Drive'); })
          .catch(function (e) { if (CMS.showToast) CMS.showToast((e && e.message) || 'Drive sync cancelled', 'error'); });
      }
      return;
    }

    if (!syncPopoverEl) {
      syncPopoverEl = document.createElement('div');
      syncPopoverEl.id = 'cmsSyncPopover';
      syncPopoverEl.className = 'cms-sync-popover';
      syncPopoverEl.hidden = true;
      document.body.appendChild(syncPopoverEl);
      document.addEventListener('click', function (e) {
        if (!syncPopoverEl || syncPopoverEl.hidden) return;
        if (syncPopoverEl.contains(e.target) || (anchorBtn && anchorBtn.contains(e.target))) return;
        closeSyncPopover();
      });
    }

    if (!syncPopoverEl.hidden) {
      closeSyncPopover();
      return;
    }

    var esc = CMS.esc || function (s) { return String(s || '').replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
    var email = dm.connectedEmail || 'Google Drive Connected';
    var pending = Boolean(CMS.state && CMS.state.pendingSync);
    var lastAt = formatSyncAgo(dm.lastSyncedAt || dm.lastSyncAt);

    syncPopoverEl.innerHTML =
      '<div class="cms-sp-head">' +
        '<div><div class="cms-sp-title">Google Drive Sync</div><div class="cms-sp-sub">' + esc(email) + '</div></div>' +
        '<span class="badge ' + (pending ? 'badge-warning' : 'badge-paid') + '">' + (pending ? 'Pending' : 'Synced') + '</span>' +
      '</div>' +
      '<div class="cms-sp-meta">Last synced: <strong>' + esc(lastAt) + '</strong></div>' +
      '<div class="cms-sp-actions">' +
        '<button type="button" class="btn btn-sm btn-primary" id="cmsSpSyncNowBtn" style="flex:1">Sync Now</button>' +
        '<button type="button" class="btn btn-sm" id="cmsSpSettingsBtn">Settings</button>' +
      '</div>';

    syncPopoverEl.hidden = false;
    var rect = anchorBtn.getBoundingClientRect();
    syncPopoverEl.style.top = Math.round(rect.bottom + 8) + 'px';
    syncPopoverEl.style.right = Math.max(12, Math.round(window.innerWidth - rect.right)) + 'px';

    var nowBtn = document.getElementById('cmsSpSyncNowBtn');
    var setBtn = document.getElementById('cmsSpSettingsBtn');
    if (nowBtn) {
      nowBtn.addEventListener('click', function () {
        closeSyncPopover();
        if (CMS.drive && CMS.drive.connectAndSync) {
          CMS.drive.connectAndSync(false)
            .then(function () { if (CMS.showToast) CMS.showToast('Synced with Google Drive'); })
            .catch(function (e) { if (CMS.showToast) CMS.showToast((e && e.message) || 'Drive sync cancelled', 'error'); });
        }
      });
    }
    if (setBtn) {
      setBtn.addEventListener('click', function () {
        closeSyncPopover();
        if (CMS.switchView) CMS.switchView('settings');
        var tab = document.querySelector('#settingsTabs button[data-stab="cloud"]');
        if (tab) tab.click();
      });
    }
  }

  function init() {
    initSegmentedIndicators();
    initAppearanceControls();
    initNetworkPill();
  }

  CMS.uiPolish = {
    syncSegIndicator: syncSegIndicator,
    applyThemeMode: applyThemeMode,
    applyAccent: applyAccent,
    syncAppearanceFromStorage: syncAppearanceFromStorage,
    openOrToggleSyncPopover: openOrToggleSyncPopover
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
