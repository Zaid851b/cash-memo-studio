/* ==========================================================================
   CASH MEMO STUDIO v35 — LIVE MEMO DESIGNER (designer.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  
  var DESIGN_IDENTITIES = [
    { id: 'corporate', name: '1. Premium Corporate', preset: 'royal-gold', headerStyle: 'ribbon', fontFamily: 'modern', tableStyle: 'zebra', totalStyle: 'navy' },
    { id: 'minimal', name: '2. Modern Minimal', preset: 'slate-modern', headerStyle: 'minimal', fontFamily: 'modern', tableStyle: 'minimal', totalStyle: 'navy' },
    { id: 'classic', name: '3. Classic Commercial', preset: 'royal-gold', headerStyle: 'classic-frame', fontFamily: 'classic', tableStyle: 'grid', totalStyle: 'navy' },
    { id: 'industrial', name: '4. Industrial Professional', preset: 'emerald-pro', headerStyle: 'banner', fontFamily: 'industrial', tableStyle: 'grid', totalStyle: 'navy' },
    { id: 'executive', name: '5. Elegant Executive', preset: 'teal-luxury', headerStyle: 'minimal', fontFamily: 'editorial', tableStyle: 'zebra', totalStyle: 'gold' }
  ];
  CMS.DESIGN_IDENTITIES = DESIGN_IDENTITIES;

  var PRESETS = [
    { id: 'royal-gold', name: 'Royal Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corporate', primary: '#064e3b', secondary: '#065f46', accent: '#10b981' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#6366f1' },
    { id: 'crimson-exec', name: 'Crimson Executive', primary: '#7f1d1d', secondary: '#991b1b', accent: '#ef4444' },
    { id: 'teal-luxury', name: 'Teal & Gold', primary: '#134e4a', secondary: '#115e59', accent: '#d97706' }
  ];

  function hexToRgba(hex, alpha) {
    var c = String(hex || '#081b33').replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    if (isNaN(n)) return 'rgba(8,27,51,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function applyToSheets() {
    var cfg = CMS.state.designCfg;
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
        'memo-corner-sharp', 'memo-corner-soft', 'memo-corner-pill',
        'memo-align-center', 'memo-align-left',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub',
        'memo-design-corporate', 'memo-design-minimal', 'memo-design-classic', 'memo-design-industrial', 'memo-design-executive'
      );
      sh.classList.add('memo-font-' + cfg.fontFamily, 'memo-style-' + cfg.headerStyle, 'memo-tbl-' + cfg.tableStyle, 'memo-total-' + cfg.totalStyle, 'memo-corner-' + cfg.cornerStyle, 'memo-align-' + cfg.headerAlign);
      if (!cfg.showQr) sh.classList.add('hide-memo-qr');
      if (!cfg.showSig) sh.classList.add('hide-memo-sig');
      if (!cfg.showSub) sh.classList.add('hide-memo-sub');

      var content = sh.querySelector('.invoice-content') || sh;
      if (content) {
        var existing = content.querySelector('.memo-watermark-layer');
        var wm = String(cfg.watermarkText || '').trim();
        if (!wm) { if (existing) existing.remove(); }
        else {
          if (!existing) {
            existing = document.createElement('div');
            existing.className = 'memo-watermark-layer';
            existing.innerHTML = '<div class="memo-watermark-text"></div>';
            content.insertBefore(existing, content.firstChild);
          }
          existing.querySelector('.memo-watermark-text').textContent = wm;
        }
      }
    });
  }

  function renderDrawer() {
    var cfg = CMS.state.designCfg;
    var body = $('designerDrawerBody');
    if (!body) return;
    body.innerHTML =
      '<div class="field" style="margin-bottom:14px"><label>Color Presets</label>' +
        '<div class="grid-2">' + PRESETS.map(function (p) {
          return '<button type="button" class="btn btn-sm ' + (cfg.presetId === p.id ? 'btn-primary' : '') + '" data-preset="' + p.id + '">' +
            '<span style="width:12px;height:12px;border-radius:50%;background:' + p.primary + ';border:2px solid ' + p.accent + '"></span>' + p.name + '</button>';
        }).join('') + '</div></div>' +
      '<div class="grid-2" style="margin-bottom:14px">' +
        '<div class="field"><label>Primary Color</label><input type="color" id="desPrimary" value="' + CMS.esc(cfg.primaryColor) + '" style="height:40px;padding:4px"></div>' +
        '<div class="field"><label>Accent Color</label><input type="color" id="desAccent" value="' + CMS.esc(cfg.accentColor) + '" style="height:40px;padding:4px"></div>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:14px">' +
        '<div class="field"><label>Header Style</label><select id="desHeaderStyle">' +
          '<option value="ribbon">Slanted Ribbon</option><option value="banner">Solid Banner</option><option value="minimal">Minimal Top</option><option value="classic-frame">Framed Sheet</option></select></div>' +
        '<div class="field"><label>Font Family</label><select id="desFont">' +
          '<option value="modern">Studio Sans</option><option value="classic">Classic Serif</option><option value="editorial">Editorial Mix</option><option value="industrial">Tech Mono</option></select></div>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:14px">' +
        '<div class="field"><label>Table Style</label><select id="desTableStyle"><option value="zebra">Zebra Rows</option><option value="grid">Full Grid</option><option value="minimal">Clean Lines</option></select></div>' +
        '<div class="field"><label>Total Bar</label><select id="desTotalStyle"><option value="navy">Primary Dark</option><option value="gold">Accent Highlight</option></select></div>' +
      '</div>' +
      '<div class="field" style="margin-bottom:14px"><label>Diagonal Watermark (Optional)</label><input type="text" id="desWatermark" value="' + CMS.esc(cfg.watermarkText || '') + '" placeholder="e.g. ORIGINAL / COPY"></div>' +
      '<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">' +
        '<label class="check-label"><input type="checkbox" id="desShowQr" ' + (cfg.showQr ? 'checked' : '') + '> Show UPI QR Box</label>' +
        '<label class="check-label"><input type="checkbox" id="desShowSig" ' + (cfg.showSig ? 'checked' : '') + '> Show Authorized Signature</label>' +
        '<label class="check-label"><input type="checkbox" id="desShowSub" ' + (cfg.showSub ? 'checked' : '') + '> Show Shop Sub-Header</label>' +
      '</div>' +
      '<button type="button" class="btn btn-full btn-ghost" id="desResetBtn">Reset to Default</button>';

    $('desHeaderStyle').value = cfg.headerStyle;
    $('desFont').value = cfg.fontFamily;
    $('desTableStyle').value = cfg.tableStyle;
    $('desTotalStyle').value = cfg.totalStyle;

    body.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = PRESETS.find(function (x) { return x.id === b.dataset.preset; });
        if (!p) return;
        cfg.presetId = p.id; cfg.primaryColor = p.primary; cfg.secondaryColor = p.secondary; cfg.accentColor = p.accent;
        CMS.saveDesign(); applyToSheets(); renderDrawer();
      });
    });
    $('desPrimary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.primaryColor = e.target.value; cfg.secondaryColor = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desAccent').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.accentColor = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desHeaderStyle').addEventListener('change', function (e) { cfg.headerStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desFont').addEventListener('change', function (e) { cfg.fontFamily = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desTableStyle').addEventListener('change', function (e) { cfg.tableStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desTotalStyle').addEventListener('change', function (e) { cfg.totalStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desWatermark').addEventListener('input', function (e) { cfg.watermarkText = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desShowQr').addEventListener('change', function (e) { cfg.showQr = e.target.checked; CMS.saveDesign(); applyToSheets(); });
    $('desShowSig').addEventListener('change', function (e) { cfg.showSig = e.target.checked; CMS.saveDesign(); applyToSheets(); });
    $('desShowSub').addEventListener('change', function (e) { cfg.showSub = e.target.checked; CMS.saveDesign(); applyToSheets(); });
    $('desResetBtn').addEventListener('click', function () {
      CMS.state.designCfg = Object.assign({}, CMS.DEFAULT_DESIGN);
      CMS.saveDesign(); applyToSheets(); renderDrawer();
      CMS.showToast('Design reset to default');
    });
  }

  function open() {
    renderDrawer();
    $('designerBackdrop').hidden = false;
    $('designerDrawer').hidden = false;
  }

  function close() {
    $('designerBackdrop').hidden = true;
    $('designerDrawer').hidden = true;
  }

  CMS.designer = { open: open, close: close, applyToSheets: applyToSheets };
})();
