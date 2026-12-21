/* ==========================================================================
   CASH MEMO STUDIO v37.3 — EXECUTIVE LIVE INVOICE DESIGNER (designer.js)
   Applies across Cash Memo, GST Tax Invoice & Quotation
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  var PRESETS = [
    { id: 'royal-gold', name: 'Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corp', primary: '#064e3b', secondary: '#065f46', accent: '#10b981' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#6366f1' },
    { id: 'crimson-exec', name: 'Crimson Exec', primary: '#7f1d1d', secondary: '#991b1b', accent: '#dc2626' },
    { id: 'teal-luxury', name: 'Teal & Amber', primary: '#134e4a', secondary: '#115e59', accent: '#d97706' },
    { id: 'charcoal-plat', name: 'Obsidian Gray', primary: '#18181b', secondary: '#27272a', accent: '#a1a1aa' },
    { id: 'plum-copper', name: 'Plum & Copper', primary: '#3b0764', secondary: '#581c87', accent: '#c2410c' }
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
      sh.style.setProperty('--memo-accent-soft', hexToRgba(cfg.accentColor, 0.13));
      sh.style.setProperty('--memo-accent-border', hexToRgba(cfg.accentColor, 0.45));
      sh.style.setProperty('--memo-info-bg-1', hexToRgba(cfg.primaryColor, 0.032));
      sh.style.setProperty('--memo-info-bg-2', hexToRgba(cfg.primaryColor, 0.072));
      sh.style.setProperty('--memo-zebra-bg', hexToRgba(cfg.primaryColor, 0.03));
      sh.style.setProperty('--memo-font-scale', String(cfg.fontScale || '1'));

      sh.classList.remove(
        'memo-font-modern', 'memo-font-classic', 'memo-font-editorial', 'memo-font-industrial',
        'memo-style-ribbon', 'memo-style-banner', 'memo-style-minimal', 'memo-style-classic-frame',
        'memo-tbl-zebra', 'memo-tbl-grid', 'memo-tbl-minimal',
        'memo-total-navy', 'memo-total-gold',
        'memo-corner-sharp', 'memo-corner-soft', 'memo-corner-pill',
        'memo-align-center', 'memo-align-left',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub'
      );
      sh.classList.add(
        'memo-font-' + (cfg.fontFamily || 'modern'),
        'memo-style-' + (cfg.headerStyle || 'ribbon'),
        'memo-tbl-' + (cfg.tableStyle || 'zebra'),
        'memo-total-' + (cfg.totalStyle || 'navy'),
        'memo-corner-' + (cfg.cornerStyle || 'soft'),
        'memo-align-' + (cfg.headerAlign || 'center')
      );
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
    var scaleVal = Math.max(0.9, Math.min(1.12, Number(cfg.fontScale) || 1));

    body.innerHTML =
      '<div class="des-section">' +
        '<div class="des-section-title">Brand Theme Presets</div>' +
        '<div class="des-preset-grid">' + PRESETS.map(function (p) {
          var active = cfg.presetId === p.id;
          return '<button type="button" class="des-preset-chip' + (active ? ' is-active' : '') + '" data-preset="' + p.id + '">' +
            '<span class="des-swatch"><i style="background:' + p.primary + '"></i><i style="background:' + p.accent + '"></i></span>' +
            '<span>' + p.name + '</span></button>';
        }).join('') + '</div>' +
      '</div>' +

      '<div class="des-section">' +
        '<div class="des-section-title">Custom Colors</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Primary <span class="mono muted" id="desPrimaryHex">' + CMS.esc(cfg.primaryColor) + '</span></label><input type="color" id="desPrimary" value="' + CMS.esc(cfg.primaryColor) + '" class="des-color-inp"></div>' +
          '<div class="field"><label>Accent <span class="mono muted" id="desAccentHex">' + CMS.esc(cfg.accentColor) + '</span></label><input type="color" id="desAccent" value="' + CMS.esc(cfg.accentColor) + '" class="des-color-inp"></div>' +
        '</div>' +
      '</div>' +

      '<div class="des-section">' +
        '<div class="des-section-title">Layout &amp; Header</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Header Template</label><select id="desHeaderStyle">' +
            '<option value="ribbon">Ribbon Corporate</option><option value="banner">Solid Banner</option><option value="minimal">Minimal Clean</option><option value="classic-frame">Framed Classic</option></select></div>' +
          '<div class="field"><label>Header Alignment</label><select id="desHeaderAlign">' +
            '<option value="center">Centered</option><option value="left">Left Aligned</option></select></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Table Style</label><select id="desTableStyle"><option value="zebra">Zebra Striped</option><option value="grid">Full Grid</option><option value="minimal">Clean Lines</option></select></div>' +
          '<div class="field"><label>Total Bar</label><select id="desTotalStyle"><option value="navy">Primary Dark</option><option value="gold">Accent Gold</option></select></div>' +
        '</div>' +
      '</div>' +

      '<div class="des-section">' +
        '<div class="des-section-title">Typography &amp; Geometry</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Font Family</label><select id="desFont">' +
            '<option value="modern">Studio Sans</option><option value="classic">Classic Serif</option><option value="editorial">Editorial Mix</option><option value="industrial">Tech Mono</option></select></div>' +
          '<div class="field"><label>Corners</label><select id="desCorner">' +
            '<option value="sharp">Sharp (2px)</option><option value="soft">Soft (8px)</option><option value="pill">Rounded (14px)</option></select></div>' +
        '</div>' +
        '<div class="field">' +
          '<label>Font Scale <span class="mono muted" id="desScaleVal">' + Math.round(scaleVal * 100) + '%</span></label>' +
          '<input type="range" id="desFontScale" min="0.90" max="1.10" step="0.02" value="' + scaleVal.toFixed(2) + '" class="des-range">' +
        '</div>' +
      '</div>' +

      '<div class="des-section">' +
        '<div class="des-section-title">Watermark &amp; Visibility</div>' +
        '<div class="field" style="margin-bottom:12px"><label>Diagonal Watermark (Optional)</label><input type="text" id="desWatermark" value="' + CMS.esc(cfg.watermarkText || '') + '" placeholder="e.g. ORIGINAL / TAX INVOICE"></div>' +
        '<div class="des-toggles">' +
          '<label class="check-label"><input type="checkbox" id="desShowQr" ' + (cfg.showQr ? 'checked' : '') + '> Show UPI QR Box</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSig" ' + (cfg.showSig ? 'checked' : '') + '> Show Authorized Signature</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSub" ' + (cfg.showSub ? 'checked' : '') + '> Show Shop Sub-Header / Address</label>' +
        '</div>' +
        '<div class="muted" style="font-size:11px;margin-top:8px">Tip: Mode-wise Logo, UPI ID &amp; Signature images are managed in <strong>Settings → Logo, QR &amp; Signature</strong>.</div>' +
      '</div>' +

      '<button type="button" class="btn btn-full" id="desResetBtn">Reset Theme to Default</button>';

    $('desHeaderStyle').value = cfg.headerStyle || 'ribbon';
    $('desHeaderAlign').value = cfg.headerAlign || 'center';
    $('desFont').value = cfg.fontFamily || 'modern';
    $('desCorner').value = cfg.cornerStyle || 'soft';
    $('desTableStyle').value = cfg.tableStyle || 'zebra';
    $('desTotalStyle').value = cfg.totalStyle || 'navy';

    body.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = PRESETS.find(function (x) { return x.id === b.dataset.preset; });
        if (!p) return;
        cfg.presetId = p.id; cfg.primaryColor = p.primary; cfg.secondaryColor = p.secondary; cfg.accentColor = p.accent;
        CMS.saveDesign(); applyToSheets(); renderDrawer();
      });
    });
    $('desPrimary').addEventListener('input', function (e) {
      cfg.presetId = 'custom'; cfg.primaryColor = e.target.value; cfg.secondaryColor = e.target.value;
      if ($('desPrimaryHex')) $('desPrimaryHex').textContent = e.target.value;
      CMS.saveDesign(); applyToSheets();
    });
    $('desAccent').addEventListener('input', function (e) {
      cfg.presetId = 'custom'; cfg.accentColor = e.target.value;
      if ($('desAccentHex')) $('desAccentHex').textContent = e.target.value;
      CMS.saveDesign(); applyToSheets();
    });
    $('desHeaderStyle').addEventListener('change', function (e) { cfg.headerStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desHeaderAlign').addEventListener('change', function (e) { cfg.headerAlign = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desFont').addEventListener('change', function (e) { cfg.fontFamily = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desCorner').addEventListener('change', function (e) { cfg.cornerStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    $('desFontScale').addEventListener('input', function (e) {
      cfg.fontScale = String(e.target.value);
      if ($('desScaleVal')) $('desScaleVal').textContent = Math.round(Number(e.target.value) * 100) + '%';
      CMS.saveDesign(); applyToSheets();
    });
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
