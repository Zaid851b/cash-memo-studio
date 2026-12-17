/* ==========================================================================
   CASH MEMO STUDIO — LIVE MEMO DESIGNER DRAWER (designer.js)
   ========================================================================== */
(function () {
  'use strict';

  var PRESETS = [
    { id: 'royal-gold', name: 'Royal Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corporate', primary: '#064e3b', secondary: '#065f46', accent: '#10b981' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#4f46e5' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7' },
    { id: 'crimson-exec', name: 'Crimson Executive', primary: '#7f1d1d', secondary: '#991b1b', accent: '#ef4444' },
    { id: 'obsidian-gold', name: 'Obsidian Pro', primary: '#090d16', secondary: '#1e293b', accent: '#f59e0b' }
  ];

  function $(id) { return document.getElementById(id); }

  function hexToRgba(hex, alpha) {
    var c = String(hex || '#081b33').replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    if (isNaN(n)) return 'rgba(8,27,51,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function applyToSheets() {
    var cfg = CMS.state.design;
    document.querySelectorAll('.invoice-sheet').forEach(function (sh) {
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
        'memo-font-modern', 'memo-font-classic', 'memo-font-editorial', 'memo-font-industrial',
        'memo-style-ribbon', 'memo-style-banner', 'memo-style-minimal', 'memo-style-classic-frame',
        'memo-tbl-zebra', 'memo-tbl-grid', 'memo-tbl-minimal',
        'memo-total-navy', 'memo-total-gold',
        'memo-align-center', 'memo-align-left',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub'
      );
      sh.classList.add('memo-font-' + (cfg.fontFamily || 'modern'));
      sh.classList.add('memo-style-' + (cfg.headerStyle || 'ribbon'));
      sh.classList.add('memo-tbl-' + (cfg.tableStyle || 'zebra'));
      sh.classList.add('memo-total-' + (cfg.totalStyle || 'navy'));
      sh.classList.add('memo-align-' + (cfg.headerAlign || 'center'));
      if (!cfg.showQr) sh.classList.add('hide-memo-qr');
      if (!cfg.showSig) sh.classList.add('hide-memo-sig');
      if (!cfg.showSub) sh.classList.add('hide-memo-sub');

      var content = sh.querySelector('.invoice-content');
      if (content) {
        var wm = content.querySelector('.memo-watermark-layer');
        var txt = (cfg.watermarkText || '').trim();
        if (!txt && wm) wm.remove();
        else if (txt) {
          if (!wm) {
            wm = document.createElement('div');
            wm.className = 'memo-watermark-layer';
            wm.innerHTML = '<div class="memo-watermark-text"></div>';
            content.insertBefore(wm, content.firstChild);
          }
          wm.querySelector('.memo-watermark-text').textContent = txt;
        }
      }
    });
  }

  function renderControls() {
    var cfg = CMS.state.design;
    $('desPresetsGrid').innerHTML = PRESETS.map(function (p) {
      var active = cfg.presetId === p.id ? ' btn-primary' : '';
      return '<button type="button" class="btn btn-sm' + active + ' des-preset-btn" data-id="' + p.id + '" style="justify-content:flex-start">' +
        '<span style="width:14px;height:14px;border-radius:99px;background:linear-gradient(135deg,' + p.primary + ' 50%,' + p.accent + ' 50%);flex:none;border:1px solid rgba(0,0,0,0.2)"></span>' +
        '<span>' + p.name + '</span></button>';
    }).join('');

    $('desPresetsGrid').querySelectorAll('.des-preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = PRESETS.filter(function (x) { return x.id === btn.dataset.id; })[0];
        if (!found) return;
        cfg.presetId = found.id; cfg.primaryColor = found.primary; cfg.secondaryColor = found.secondary; cfg.accentColor = found.accent;
        CMS.saveDesign(); applyToSheets(); renderControls();
      });
    });

    $('desPrimaryColor').value = cfg.primaryColor;
    $('desAccentColor').value = cfg.accentColor;
    $('desHeaderStyle').value = cfg.headerStyle || 'ribbon';
    $('desHeaderAlign').value = cfg.headerAlign || 'center';
    $('desFontFamily').value = cfg.fontFamily || 'modern';
    $('desTableStyle').value = cfg.tableStyle || 'zebra';
    $('desTotalStyle').value = cfg.totalStyle || 'navy';
    $('desWatermark').value = cfg.watermarkText || '';
    $('desShowQr').checked = Boolean(cfg.showQr);
    $('desShowSig').checked = Boolean(cfg.showSig);
    $('desShowSub').checked = Boolean(cfg.showSub);
  }

  function open() {
    renderControls();
    $('designerBackdrop').hidden = false;
    $('designerDrawer').hidden = false;
    CMSApp.pushModalState('designerDrawer');
  }

  function close() {
    $('designerBackdrop').hidden = true;
    $('designerDrawer').hidden = true;
  }

  function init() {
    $('desCloseBtn').addEventListener('click', close);
    $('designerBackdrop').addEventListener('click', close);

    $('desPrimaryColor').addEventListener('input', function () { CMS.state.design.presetId = 'custom'; CMS.state.design.primaryColor = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desAccentColor').addEventListener('input', function () { CMS.state.design.presetId = 'custom'; CMS.state.design.accentColor = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desHeaderStyle').addEventListener('change', function () { CMS.state.design.headerStyle = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desHeaderAlign').addEventListener('change', function () { CMS.state.design.headerAlign = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desFontFamily').addEventListener('change', function () { CMS.state.design.fontFamily = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desTableStyle').addEventListener('change', function () { CMS.state.design.tableStyle = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desTotalStyle').addEventListener('change', function () { CMS.state.design.totalStyle = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desWatermark').addEventListener('input', function () { CMS.state.design.watermarkText = this.value; CMS.saveDesign(); applyToSheets(); });
    $('desShowQr').addEventListener('change', function () { CMS.state.design.showQr = this.checked; CMS.saveDesign(); applyToSheets(); });
    $('desShowSig').addEventListener('change', function () { CMS.state.design.showSig = this.checked; CMS.saveDesign(); applyToSheets(); });
    $('desShowSub').addEventListener('change', function () { CMS.state.design.showSub = this.checked; CMS.saveDesign(); applyToSheets(); });

    $('desSavePresetBtn').addEventListener('click', function () {
      try { localStorage.setItem(CMS.KEYS.CUSTOM_PRESET, JSON.stringify(CMS.state.design)); } catch (e) {}
      CMSApp.toast('Custom preset saved', 'success');
    });
    $('desResetBtn').addEventListener('click', function () {
      Object.assign(CMS.state.design, CMS.DEFAULT_DESIGN);
      CMS.saveDesign(); applyToSheets(); renderControls();
      CMSApp.toast('Reset to default design', 'info');
    });
  }

  window.CMSDesigner = { init: init, open: open, close: close, applyToSheets: applyToSheets };
})();
