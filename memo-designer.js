/* ==========================================================================
   CASH MEMO STUDIO — ULTRA HIGH-END LIVE MEMO DESIGNER (memo-designer.js)
   ========================================================================== */
(function () {
  'use strict';

  var DESIGN_STORAGE_KEY = 'cashMemoStudio_OutputMemoDesign_v2';
  var CUSTOM_PRESET_KEY = 'cashMemoStudio_SavedCustomPreset_v1';

  var PRESETS = [
    { id: 'royal-gold', name: 'Royal Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27', dot: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corporate', primary: '#064e3b', secondary: '#065f46', accent: '#10b981', dot: '#10b981' },
    { id: 'crimson-exec', name: 'Crimson Executive', primary: '#7f1d1d', secondary: '#991b1b', accent: '#ef4444', dot: '#ef4444' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#6366f1', dot: '#6366f1' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7', dot: '#0284c7' },
    { id: 'amber-bronze', name: 'Bronze Ledger', primary: '#451a03', secondary: '#78350f', accent: '#d97706', dot: '#d97706' },
    { id: 'teal-luxury', name: 'Teal & Champagne', primary: '#134e4a', secondary: '#115e59', accent: '#eab308', dot: '#14b8a6' },
    { id: 'obsidian-gold', name: 'Obsidian Pro', primary: '#090d16', secondary: '#1e293b', accent: '#f59e0b', dot: '#f59e0b' }
  ];

  var defaultDesign = {
    presetId: 'royal-gold',
    primaryColor: '#081b33',
    secondaryColor: '#102c52',
    accentColor: '#c59b27',
    headerStyle: 'ribbon',
    tableStyle: 'zebra',
    totalStyle: 'navy',
    paperTexture: 'plain',
    cornerStyle: 'soft',
    headerAlign: 'center',
    fontFamily: 'modern',
    fontScale: '1',
    watermarkText: '',
    showQr: true,
    showSig: true,
    showSub: true
  };

  var cfg = Object.assign({}, defaultDesign);
  var activePanelTab = 'colors';

  function byId(id) {
    return document.getElementById(id);
  }

  function loadDesignCfg() {
    try {
      var raw = localStorage.getItem(DESIGN_STORAGE_KEY);
      if (raw) {
        cfg = Object.assign({}, defaultDesign, JSON.parse(raw));
      }
    } catch (e) {}
  }

  function saveDesignCfg() {
    try {
      localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  function hexToRgba(hex, alpha) {
    var clean = String(hex || '#081b33').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    if (isNaN(num)) return 'rgba(8,27,51,' + alpha + ')';
    var r = (num >> 16) & 255;
    var g = (num >> 8) & 255;
    var b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function syncWatermarkLayers(sheet) {
    var content = sheet.querySelector('.invoice-content');
    if (!content) return;
    var existing = content.querySelector('.memo-watermark-layer');
    var wmText = String(cfg.watermarkText || '').trim();
    if (!wmText) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      existing = document.createElement('div');
      existing.className = 'memo-watermark-layer';
      existing.innerHTML = '<div class="memo-watermark-text"></div>';
      content.insertBefore(existing, content.firstChild);
    }
    var txtEl = existing.querySelector('.memo-watermark-text');
    if (txtEl) txtEl.textContent = wmText;
  }

  function applyDesignToSheets() {
    var sheets = document.querySelectorAll('.invoice-sheet');
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      sh.style.setProperty('--memo-primary', cfg.primaryColor);
      sh.style.setProperty('--memo-secondary', cfg.secondaryColor || cfg.primaryColor);
      sh.style.setProperty('--memo-accent', cfg.accentColor);
      sh.style.setProperty('--memo-accent-soft', hexToRgba(cfg.accentColor, 0.14));
      sh.style.setProperty('--memo-accent-border', hexToRgba(cfg.accentColor, 0.45));
      sh.style.setProperty('--memo-info-bg-1', hexToRgba(cfg.primaryColor, 0.035));
      sh.style.setProperty('--memo-info-bg-2', hexToRgba(cfg.primaryColor, 0.075));
      sh.style.setProperty('--memo-zebra-bg', hexToRgba(cfg.primaryColor, 0.03));
      sh.style.setProperty('--memo-font-scale', String(cfg.fontScale || '1'));

      sh.classList.remove(
        'memo-font-modern', 'memo-font-classic', 'memo-font-editorial', 'memo-font-industrial', 'memo-font-geometric',
        'memo-style-ribbon', 'memo-style-clean', 'memo-style-banner', 'memo-style-minimal', 'memo-style-classic-frame',
        'memo-tbl-zebra', 'memo-tbl-grid', 'memo-tbl-minimal', 'memo-tbl-executive',
        'memo-total-navy', 'memo-total-gold',
        'memo-paper-plain', 'memo-paper-grid', 'memo-paper-dots',
        'memo-corner-sharp', 'memo-corner-soft', 'memo-corner-pill',
        'memo-align-center', 'memo-align-left', 'memo-align-split',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub'
      );

      sh.classList.add('memo-font-' + cfg.fontFamily);
      sh.classList.add('memo-style-' + cfg.headerStyle);
      sh.classList.add('memo-tbl-' + cfg.tableStyle);
      sh.classList.add('memo-total-' + cfg.totalStyle);
      sh.classList.add('memo-paper-' + cfg.paperTexture);
      sh.classList.add('memo-corner-' + cfg.cornerStyle);
      sh.classList.add('memo-align-' + cfg.headerAlign);

      if (!cfg.showQr) sh.classList.add('hide-memo-qr');
      if (!cfg.showSig) sh.classList.add('hide-memo-sig');
      if (!cfg.showSub) sh.classList.add('hide-memo-sub');

      syncWatermarkLayers(sh);
    }
    window.__currentMemoDesignCfg = Object.assign({}, cfg);
    if (typeof window.__applyGstDesignStyles === 'function') {
      window.__applyGstDesignStyles(window.__currentMemoDesignCfg);
    }
    syncDrawerControls();
  }

  function renderPanelTabContent() {
    var body = byId('mdBody');
    if (!body) return;

    if (activePanelTab === 'colors') {
      var presetButtonsHtml = PRESETS.map(function (p) {
        return '<button type="button" class="md-preset-btn" data-preset="' + p.id + '">' +
          '<span class="md-swatch" style="background:linear-gradient(135deg,' + p.primary + ' 50%,' + p.dot + ' 50%)"></span>' +
          '<span>' + p.name + '</span>' +
          '</button>';
      }).join('');

      body.innerHTML =
        '<div class="md-section">' +
          '<div class="md-sec-title">Signature Color Themes</div>' +
          '<div class="md-preset-grid">' + presetButtonsHtml + '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Custom Color Palette</div>' +
          '<div class="md-color-row">' +
            '<label class="md-color-pick"><span>Primary</span><input type="color" id="mdPrimaryColor"></label>' +
            '<label class="md-color-pick"><span>Accent</span><input type="color" id="mdAccentColor"></label>' +
          '</div>' +
          '<div class="md-sec-title" style="margin-top:11px">Grand Total Bar Style</div>' +
          '<div class="md-opt-grid">' +
            '<button type="button" class="md-opt-btn" data-md-group="totalStyle" data-md-val="navy">Primary Bar</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="totalStyle" data-md-val="gold">Accent Highlight</button>' +
          '</div>' +
        '</div>';
    } else if (activePanelTab === 'layout') {
      body.innerHTML =
        '<div class="md-section">' +
          '<div class="md-sec-title">Memo Header &amp; Frame Style</div>' +
          '<div class="md-opt-grid">' +
            '<button type="button" class="md-opt-btn" data-md-group="headerStyle" data-md-val="ribbon">Slanted Ribbon</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerStyle" data-md-val="banner">Solid Banner</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerStyle" data-md-val="clean">Pill Badge</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerStyle" data-md-val="minimal">Minimal Top</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerStyle" data-md-val="classic-frame" style="grid-column:span 2">Double-Line Framed Sheet</button>' +
          '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Header Alignment</div>' +
          '<div class="md-opt-grid" style="grid-template-columns:repeat(3,1fr)">' +
            '<button type="button" class="md-opt-btn" data-md-group="headerAlign" data-md-val="center">Center</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerAlign" data-md-val="left">Left</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="headerAlign" data-md-val="split">Split</button>' +
          '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Corner Radius &amp; Paper Texture</div>' +
          '<div class="md-opt-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:8px">' +
            '<button type="button" class="md-opt-btn" data-md-group="cornerStyle" data-md-val="sharp">Sharp</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="cornerStyle" data-md-val="soft">Soft</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="cornerStyle" data-md-val="pill">Rounded</button>' +
          '</div>' +
          '<div class="md-opt-grid" style="grid-template-columns:repeat(3,1fr)">' +
            '<button type="button" class="md-opt-btn" data-md-group="paperTexture" data-md-val="plain">Clean Paper</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="paperTexture" data-md-val="grid">Micro Grid</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="paperTexture" data-md-val="dots">Dot Matrix</button>' +
          '</div>' +
        '</div>';
    } else if (activePanelTab === 'typography') {
      body.innerHTML =
        '<div class="md-section">' +
          '<div class="md-sec-title">Output Memo Font Family</div>' +
          '<div class="md-opt-grid">' +
            '<button type="button" class="md-opt-btn" data-md-group="fontFamily" data-md-val="modern">Studio Sans</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontFamily" data-md-val="classic">Classic Serif</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontFamily" data-md-val="editorial">Editorial Mix</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontFamily" data-md-val="industrial">Tech Mono</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontFamily" data-md-val="geometric" style="grid-column:span 2">Clean Geometric Inter</button>' +
          '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Text Size Scale</div>' +
          '<div class="md-opt-grid" style="grid-template-columns:repeat(3,1fr)">' +
            '<button type="button" class="md-opt-btn" data-md-group="fontScale" data-md-val="0.94">Compact</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontScale" data-md-val="1">Normal</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="fontScale" data-md-val="1.07">Large</button>' +
          '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Items Table Style</div>' +
          '<div class="md-opt-grid">' +
            '<button type="button" class="md-opt-btn" data-md-group="tableStyle" data-md-val="zebra">Zebra Rows</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="tableStyle" data-md-val="grid">Full Grid</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="tableStyle" data-md-val="minimal">Clean Lines</button>' +
            '<button type="button" class="md-opt-btn" data-md-group="tableStyle" data-md-val="executive">Executive</button>' +
          '</div>' +
        '</div>';
    } else {
      body.innerHTML =
        '<div class="md-section">' +
          '<div class="md-sec-title">Diagonal Watermark Stamp</div>' +
          '<input type="text" id="mdWatermarkInput" placeholder="e.g. ORIGINAL / ESTIMATE / COPY">' +
          '<div class="file-note">Blank rakhne par watermark nahi dikhega.</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">Show / Hide Elements on Sheet</div>' +
          '<div class="md-toggle-list">' +
            '<label class="md-toggle-row"><span>UPI QR Payment Box</span><input type="checkbox" id="mdShowQr"></label>' +
            '<label class="md-toggle-row"><span>Authorized Signature</span><input type="checkbox" id="mdShowSig"></label>' +
            '<label class="md-toggle-row"><span>Shop Sub-Header Line</span><input type="checkbox" id="mdShowSub"></label>' +
          '</div>' +
        '</div>' +
        '<div class="md-section">' +
          '<div class="md-sec-title">My Saved Custom Style</div>' +
          '<div class="two">' +
            '<button type="button" class="btn btn-primary" id="mdSaveMyStyleBtn" style="margin-top:0">💾 Save My Style</button>' +
            '<button type="button" class="btn btn-secondary" id="mdLoadMyStyleBtn">📥 Load Saved</button>' +
          '</div>' +
          '<button type="button" class="btn btn-ghost" id="mdResetBtn" style="margin-top:8px">↺ Reset to Default Royal Gold</button>' +
        '</div>';
    }

    bindPanelEvents();
    syncDrawerControls();
  }

  function bindPanelEvents() {
    document.querySelectorAll('.md-preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-preset');
        var p = PRESETS.filter(function (x) { return x.id === pid; })[0];
        if (!p) return;
        cfg.presetId = p.id;
        cfg.primaryColor = p.primary;
        cfg.secondaryColor = p.secondary;
        cfg.accentColor = p.accent;
        saveDesignCfg();
        applyDesignToSheets();
      });
    });

    var priInp = byId('mdPrimaryColor');
    if (priInp) {
      priInp.addEventListener('input', function (e) {
        cfg.presetId = 'custom';
        cfg.primaryColor = e.target.value;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    var accInp = byId('mdAccentColor');
    if (accInp) {
      accInp.addEventListener('input', function (e) {
        cfg.presetId = 'custom';
        cfg.accentColor = e.target.value;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    document.querySelectorAll('[data-md-group]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var grp = btn.getAttribute('data-md-group');
        var val = btn.getAttribute('data-md-val');
        cfg[grp] = val;
        saveDesignCfg();
        applyDesignToSheets();
      });
    });

    var wmInp = byId('mdWatermarkInput');
    if (wmInp) {
      wmInp.addEventListener('input', function (e) {
        cfg.watermarkText = e.target.value;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    var qrChk = byId('mdShowQr');
    if (qrChk) {
      qrChk.addEventListener('change', function (e) {
        cfg.showQr = e.target.checked;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    var sigChk = byId('mdShowSig');
    if (sigChk) {
      sigChk.addEventListener('change', function (e) {
        cfg.showSig = e.target.checked;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    var subChk = byId('mdShowSub');
    if (subChk) {
      subChk.addEventListener('change', function (e) {
        cfg.showSub = e.target.checked;
        saveDesignCfg();
        applyDesignToSheets();
      });
    }

    var saveBtn = byId('mdSaveMyStyleBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        try {
          localStorage.setItem(CUSTOM_PRESET_KEY, JSON.stringify(cfg));
          alert('✅ Aapka custom memo style save ho gaya!');
        } catch (e) {}
      });
    }

    var loadBtn = byId('mdLoadMyStyleBtn');
    if (loadBtn) {
      loadBtn.addEventListener('click', function () {
        try {
          var raw = localStorage.getItem(CUSTOM_PRESET_KEY);
          if (!raw) {
            alert('Koi saved custom style nahi mila.');
            return;
          }
          cfg = Object.assign({}, defaultDesign, JSON.parse(raw));
          saveDesignCfg();
          applyDesignToSheets();
          alert('✅ Saved custom style apply ho gaya!');
        } catch (e) {}
      });
    }

    var resetBtn = byId('mdResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        cfg = Object.assign({}, defaultDesign);
        saveDesignCfg();
        applyDesignToSheets();
      });
    }
  }

  function syncDrawerControls() {
    var priInp = byId('mdPrimaryColor');
    var accInp = byId('mdAccentColor');
    if (priInp) priInp.value = cfg.primaryColor;
    if (accInp) accInp.value = cfg.accentColor;

    document.querySelectorAll('.md-preset-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-preset') === cfg.presetId);
    });
    document.querySelectorAll('[data-md-group]').forEach(function (b) {
      var grp = b.getAttribute('data-md-group');
      var val = b.getAttribute('data-md-val');
      b.classList.toggle('active', String(cfg[grp]) === String(val));
    });

    var wmInp = byId('mdWatermarkInput');
    if (wmInp && document.activeElement !== wmInp) wmInp.value = cfg.watermarkText || '';
    if (byId('mdShowQr')) byId('mdShowQr').checked = Boolean(cfg.showQr);
    if (byId('mdShowSig')) byId('mdShowSig').checked = Boolean(cfg.showSig);
    if (byId('mdShowSub')) byId('mdShowSub').checked = Boolean(cfg.showSub);
  }

  function buildDesignerUI() {
    if (byId('memoDesignerDrawer')) return;

    var backdrop = document.createElement('div');
    backdrop.id = 'memoDesignerBackdrop';
    backdrop.className = 'memo-designer-backdrop';
    backdrop.hidden = true;
    document.body.appendChild(backdrop);

    var drawer = document.createElement('aside');
    drawer.id = 'memoDesignerDrawer';
    drawer.className = 'memo-designer-drawer';
    drawer.hidden = true;
    drawer.setAttribute('aria-label', 'Live Memo Design Customizer');

    drawer.innerHTML =
      '<div class="md-head">' +
        '<div><h3>🎨 Ultra Memo Designer</h3><div style="font-size:10.5px;color:#cbd5e1">Live colors, fonts, layout &amp; watermark</div></div>' +
        '<button type="button" class="modal-close" id="mdCloseBtn" title="Close">×</button>' +
      '</div>' +
      '<div class="md-tabs-bar" role="tablist">' +
        '<button type="button" class="md-tab-btn active" data-md-tab="colors">🎨 Colors</button>' +
        '<button type="button" class="md-tab-btn" data-md-tab="layout">📐 Layout</button>' +
        '<button type="button" class="md-tab-btn" data-md-tab="typography">🔤 Fonts</button>' +
        '<button type="button" class="md-tab-btn" data-md-tab="extras">✨ More</button>' +
      '</div>' +
      '<div class="md-body" id="mdBody"></div>';

    document.body.appendChild(drawer);
    renderPanelTabContent();

    function syncRailActiveForDesign(isOpen) {
      var navEd = byId('navEditorBtn');
      var navSum = byId('navSummaryBtn');
      var navSet = byId('navSettingsBtn');
      var navDes = byId('navDesignBtn');
      if (isOpen) {
        if (navEd) navEd.classList.remove('active');
        if (navSum) navSum.classList.remove('active');
        if (navSet) navSet.classList.remove('active');
        if (navDes) navDes.classList.add('active');
      } else {
        if (navDes) navDes.classList.remove('active');
        if (navSum && byId('summaryWorkspace') && !byId('summaryWorkspace').hidden) {
          navSum.classList.add('active');
        } else if (navSet && byId('settingsWorkspace') && !byId('settingsWorkspace').hidden) {
          navSet.classList.add('active');
        } else if (navEd) {
          navEd.classList.add('active');
        }
      }
    }

    function openDrawer(slideDir) {
      // Ensure Editor workspace is visible behind so live A4 sheet updates are visible immediately
      var edWs = byId('editorWorkspace');
      var sumWs = byId('summaryWorkspace');
      var setWs = byId('settingsWorkspace');
      if (edWs) edWs.hidden = false;
      if (sumWs) sumWs.hidden = true;
      if (setWs) setWs.hidden = true;

      // Close left sidebar drawer if open
      var leftDrawer = byId('leftSidebarDrawer');
      var leftBackdrop = byId('leftDrawerBackdrop');
      if (leftDrawer) leftDrawer.classList.remove('open');
      if (leftBackdrop) leftBackdrop.classList.remove('open');

      drawer.hidden = false;
      backdrop.hidden = false;
      syncRailActiveForDesign(true);
      syncDrawerControls();
      window.dispatchEvent(new Event('resize'));
    }

    function closeDrawer(skipRailSync) {
      if (drawer.hidden) return;
      drawer.hidden = true;
      backdrop.hidden = true;
      if (!skipRailSync) {
        syncRailActiveForDesign(false);
      }
    }

    window.__openMemoDesignerDrawer = openDrawer;
    window.__closeMemoDesignerDrawer = closeDrawer;
    window.__isMemoDesignerOpen = function () {
      return Boolean(drawer && !drawer.hidden);
    };

    var navDesignBtn = byId('navDesignBtn');
    if (navDesignBtn) {
      navDesignBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (drawer.hidden) openDrawer('left');
        else closeDrawer(false);
      });
    }

    backdrop.addEventListener('click', function () { closeDrawer(false); });
    byId('mdCloseBtn').addEventListener('click', function () { closeDrawer(false); });

    drawer.querySelectorAll('.md-tab-btn').forEach(function (tBtn) {
      tBtn.addEventListener('click', function () {
        activePanelTab = tBtn.getAttribute('data-md-tab');
        drawer.querySelectorAll('.md-tab-btn').forEach(function (b) {
          b.classList.toggle('active', b === tBtn);
        });
        renderPanelTabContent();
      });
    });
  }

  function initMemoDesigner() {
    loadDesignCfg();
    buildDesignerUI();
    applyDesignToSheets();

    var pagesContainer = byId('pagesContainer');
    if (pagesContainer && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        applyDesignToSheets();
      });
      obs.observe(pagesContainer, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMemoDesigner);
  } else {
    initMemoDesigner();
  }
})();
