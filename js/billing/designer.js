/* ==========================================================================
   CASH MEMO STUDIO v37.4 — TABBED EXECUTIVE INVOICE DESIGNER (designer.js)
   Full Customization across Cash Memo, GST Tax Invoice & Quotation
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var activeTab = 'theme';

  var PRESETS = [
    { id: 'royal-gold', name: 'Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corp', primary: '#064e3b', secondary: '#065f46', accent: '#10b981' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#6366f1' },
    { id: 'crimson-exec', name: 'Crimson Exec', primary: '#7f1d1d', secondary: '#991b1b', accent: '#dc2626' },
    { id: 'teal-luxury', name: 'Teal & Amber', primary: '#134e4a', secondary: '#115e59', accent: '#d97706' },
    { id: 'charcoal-plat', name: 'Obsidian Gray', primary: '#18181b', secondary: '#27272a', accent: '#71717a' },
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
    var cfg = CMS.state.designCfg || {};
    var wmOpacity = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));
    document.querySelectorAll('.invoice-sheet').forEach(function (sh) {
      sh.style.setProperty('--memo-primary', cfg.primaryColor || '#081b33');
      sh.style.setProperty('--memo-secondary', cfg.secondaryColor || cfg.primaryColor || '#102c52');
      sh.style.setProperty('--memo-accent', cfg.accentColor || '#c59b27');
      sh.style.setProperty('--memo-accent-soft', hexToRgba(cfg.accentColor, 0.13));
      sh.style.setProperty('--memo-accent-border', hexToRgba(cfg.accentColor, 0.45));
      sh.style.setProperty('--memo-info-bg-1', hexToRgba(cfg.primaryColor, 0.032));
      sh.style.setProperty('--memo-info-bg-2', hexToRgba(cfg.primaryColor, 0.072));
      sh.style.setProperty('--memo-zebra-bg', hexToRgba(cfg.primaryColor, 0.03));
      sh.style.setProperty('--memo-font-scale', String(cfg.fontScale || '1'));
      sh.style.setProperty('--memo-wm-opacity', String(wmOpacity));

      sh.classList.remove(
        'memo-font-modern', 'memo-font-classic', 'memo-font-editorial', 'memo-font-industrial',
        'memo-style-ribbon', 'memo-style-banner', 'memo-style-minimal', 'memo-style-classic-frame',
        'memo-tbl-zebra', 'memo-tbl-grid', 'memo-tbl-minimal',
        'memo-total-navy', 'memo-total-gold',
        'memo-corner-sharp', 'memo-corner-soft', 'memo-corner-pill',
        'memo-align-center', 'memo-align-left',
        'memo-density-compact', 'memo-density-normal', 'memo-density-spacious',
        'memo-border-subtle', 'memo-border-medium', 'memo-border-bold',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub'
      );
      sh.classList.add(
        'memo-font-' + (cfg.fontFamily || 'modern'),
        'memo-style-' + (cfg.headerStyle || 'ribbon'),
        'memo-tbl-' + (cfg.tableStyle || 'zebra'),
        'memo-total-' + (cfg.totalStyle || 'navy'),
        'memo-corner-' + (cfg.cornerStyle || 'soft'),
        'memo-align-' + (cfg.headerAlign || 'center'),
        'memo-density-' + (cfg.rowDensity || 'normal'),
        'memo-border-' + (cfg.borderStyle || 'subtle')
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
          var wmEl = existing.querySelector('.memo-watermark-text');
          wmEl.textContent = wm;
          wmEl.style.opacity = String(wmOpacity);
        }
      }
    });
  }

  function rerenderPreview() {
    if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(false);
    else applyToSheets();
  }

  function renderDrawer() {
    var cfg = CMS.state.designCfg;
    var body = $('designerDrawerBody');
    if (!body) return;
    var scaleVal = Math.max(0.9, Math.min(1.12, Number(cfg.fontScale) || 1));
    var wmOp = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));

    var tabsHtml =
      '<div class="segmented des-tabs" id="desTabSeg">' +
        '<button type="button" class="' + (activeTab === 'theme' ? 'active' : '') + '" data-dtab="theme">Theme</button>' +
        '<button type="button" class="' + (activeTab === 'layout' ? 'active' : '') + '" data-dtab="layout">Layout</button>' +
        '<button type="button" class="' + (activeTab === 'sections' ? 'active' : '') + '" data-dtab="sections">Sections</button>' +
      '</div>';

    var themeHtml =
      '<div class="des-section">' +
        '<div class="des-section-title">Executive Theme Presets</div>' +
        '<div class="des-preset-grid">' + PRESETS.map(function (p) {
          var active = cfg.presetId === p.id;
          return '<button type="button" class="des-preset-chip' + (active ? ' is-active' : '') + '" data-preset="' + p.id + '">' +
            '<span class="des-swatch"><i style="background:' + p.primary + '"></i><i style="background:' + p.accent + '"></i></span>' +
            '<span>' + p.name + '</span></button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="des-section">' +
        '<div class="des-section-title">Custom Brand Colors</div>' +
        '<div class="grid-3">' +
          '<div class="field"><label>Primary</label><input type="color" id="desPrimary" value="' + CMS.esc(cfg.primaryColor || '#081b33') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desPrimaryHex">' + CMS.esc(cfg.primaryColor || '#081b33') + '</span></div>' +
          '<div class="field"><label>Secondary</label><input type="color" id="desSecondary" value="' + CMS.esc(cfg.secondaryColor || cfg.primaryColor || '#102c52') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desSecondaryHex">' + CMS.esc(cfg.secondaryColor || cfg.primaryColor || '#102c52') + '</span></div>' +
          '<div class="field"><label>Accent</label><input type="color" id="desAccent" value="' + CMS.esc(cfg.accentColor || '#c59b27') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desAccentHex">' + CMS.esc(cfg.accentColor || '#c59b27') + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="des-section" style="border-bottom:0;margin-bottom:6px">' +
        '<div class="des-section-title">Typography</div>' +
        '<div class="field" style="margin-bottom:10px"><label>Font Family</label><select id="desFont">' +
          '<option value="modern">Studio Sans (Modern)</option><option value="classic">Classic Serif (Formal)</option><option value="editorial">Editorial Mix (Serif + Sans)</option><option value="industrial">Tech Mono (Compact)</option></select></div>' +
        '<div class="field"><label>Text Scale <span class="mono muted" id="desScaleVal">' + Math.round(scaleVal * 100) + '%</span></label>' +
          '<input type="range" id="desFontScale" min="0.90" max="1.10" step="0.02" value="' + scaleVal.toFixed(2) + '" class="des-range"></div>' +
      '</div>';

    var layoutHtml =
      '<div class="des-section">' +
        '<div class="des-section-title">Header &amp; Template</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Header Style</label><select id="desHeaderStyle">' +
            '<option value="ribbon">Ribbon Corporate</option><option value="banner">Gradient Banner</option><option value="minimal">Minimal CA Style</option><option value="classic-frame">Framed Double-Border</option></select></div>' +
          '<div class="field"><label>Alignment</label><select id="desHeaderAlign">' +
            '<option value="center">Centered</option><option value="left">Left Split</option></select></div>' +
        '</div>' +
        '<div class="field"><label>GST Invoice Title Override</label><input type="text" id="desGstTitle" value="' + CMS.esc(cfg.gstTitleText || 'Tax Invoice') + '" placeholder="Tax Invoice"></div>' +
      '</div>' +
      '<div class="des-section" style="border-bottom:0;margin-bottom:6px">' +
        '<div class="des-section-title">Table, Density &amp; Borders</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Table Style</label><select id="desTableStyle"><option value="zebra">Zebra Striped</option><option value="grid">Full Grid</option><option value="minimal">Clean Lines</option></select></div>' +
          '<div class="field"><label>Total Bar</label><select id="desTotalStyle"><option value="navy">Primary Dark</option><option value="gold">Accent Gold</option></select></div>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Row Density</label><select id="desDensity"><option value="compact">Compact</option><option value="normal">Normal</option><option value="spacious">Spacious</option></select></div>' +
          '<div class="field"><label>Border Weight</label><select id="desBorder"><option value="subtle">Subtle</option><option value="medium">Medium</option><option value="bold">Bold</option></select></div>' +
        '</div>' +
        '<div class="field"><label>Badge &amp; Card Corners</label><select id="desCorner">' +
          '<option value="sharp">Sharp (2px)</option><option value="soft">Soft (8px)</option><option value="pill">Pill / Rounded</option></select></div>' +
      '</div>';

    var sectionsHtml =
      '<div class="des-section">' +
        '<div class="des-section-title">GST Invoice Sections</div>' +
        '<div class="des-toggles">' +
          '<label class="check-label"><input type="checkbox" id="desShowHsn" ' + (cfg.showHsnSummary !== false ? 'checked' : '') + '> Show HSN/SAC Tax Summary Strip</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowBank" ' + (cfg.showBankDetails !== false ? 'checked' : '') + '> Show Bank &amp; Payment Details</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowTerms" ' + (cfg.showTerms !== false ? 'checked' : '') + '> Show Terms &amp; Conditions</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowDecl" ' + (cfg.showDeclaration !== false ? 'checked' : '') + '> Show Certified Declaration Line</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowUnitCol" ' + (cfg.showUnitCol !== false ? 'checked' : '') + '> Show Unit Column</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowHsnCol" ' + (cfg.showHsnCol !== false ? 'checked' : '') + '> Show HSN/SAC Column</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowBrandTag" ' + (cfg.showItemBrandTag !== false ? 'checked' : '') + '> Show Brand Tag (from Bearing/Catalog)</label>' +
        '</div>' +
      '</div>' +
      '<div class="des-section">' +
        '<div class="des-section-title">Branding Visibility</div>' +
        '<div class="des-toggles">' +
          '<label class="check-label"><input type="checkbox" id="desShowQr" ' + (cfg.showQr ? 'checked' : '') + '> Show UPI QR Box</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSig" ' + (cfg.showSig ? 'checked' : '') + '> Show Authorized Signature</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSub" ' + (cfg.showSub ? 'checked' : '') + '> Show Shop Sub-Header / Address</label>' +
        '</div>' +
        '<div class="muted" style="font-size:11px;margin-top:8px">Mode-wise Logo, UPI ID &amp; Signature images: <strong>Settings → Logo, QR &amp; Signature</strong>.</div>' +
      '</div>' +
      '<div class="des-section" style="border-bottom:0;margin-bottom:6px">' +
        '<div class="des-section-title">Diagonal Watermark</div>' +
        '<div class="field" style="margin-bottom:10px"><label>Watermark Text</label><input type="text" id="desWatermark" value="' + CMS.esc(cfg.watermarkText || '') + '" placeholder="e.g. ORIGINAL / TAX INVOICE"></div>' +
        '<div class="field"><label>Opacity <span class="mono muted" id="desWmOpVal">' + Math.round(wmOp * 100) + '%</span></label>' +
          '<input type="range" id="desWmOpacity" min="0.02" max="0.14" step="0.01" value="' + wmOp.toFixed(2) + '" class="des-range"></div>' +
      '</div>';

    body.innerHTML = tabsHtml +
      (activeTab === 'theme' ? themeHtml : (activeTab === 'layout' ? layoutHtml : sectionsHtml)) +
      '<button type="button" class="btn btn-full" id="desResetBtn" style="margin-top:10px">Reset Theme to Default</button>';

    body.querySelectorAll('[data-dtab]').forEach(function (b) {
      b.addEventListener('click', function () { activeTab = b.dataset.dtab; renderDrawer(); });
    });

    if (activeTab === 'theme') {
      $('desFont').value = cfg.fontFamily || 'modern';
      body.querySelectorAll('[data-preset]').forEach(function (b) {
        b.addEventListener('click', function () {
          var p = PRESETS.find(function (x) { return x.id === b.dataset.preset; });
          if (!p) return;
          cfg.presetId = p.id; cfg.primaryColor = p.primary; cfg.secondaryColor = p.secondary; cfg.accentColor = p.accent;
          CMS.saveDesign(); applyToSheets(); renderDrawer();
        });
      });
      $('desPrimary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.primaryColor = e.target.value; if ($('desPrimaryHex')) $('desPrimaryHex').textContent = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desSecondary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.secondaryColor = e.target.value; if ($('desSecondaryHex')) $('desSecondaryHex').textContent = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desAccent').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.accentColor = e.target.value; if ($('desAccentHex')) $('desAccentHex').textContent = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desFont').addEventListener('change', function (e) { cfg.fontFamily = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desFontScale').addEventListener('input', function (e) { cfg.fontScale = String(e.target.value); if ($('desScaleVal')) $('desScaleVal').textContent = Math.round(Number(e.target.value) * 100) + '%'; CMS.saveDesign(); applyToSheets(); });
    } else if (activeTab === 'layout') {
      $('desHeaderStyle').value = cfg.headerStyle || 'ribbon';
      $('desHeaderAlign').value = cfg.headerAlign || 'center';
      $('desTableStyle').value = cfg.tableStyle || 'zebra';
      $('desTotalStyle').value = cfg.totalStyle || 'navy';
      $('desDensity').value = cfg.rowDensity || 'normal';
      $('desBorder').value = cfg.borderStyle || 'subtle';
      $('desCorner').value = cfg.cornerStyle || 'soft';
      $('desHeaderStyle').addEventListener('change', function (e) { cfg.headerStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desHeaderAlign').addEventListener('change', function (e) { cfg.headerAlign = e.target.value; CMS.saveDesign(); rerenderPreview(); });
      $('desGstTitle').addEventListener('input', function (e) { cfg.gstTitleText = e.target.value; CMS.saveDesign(); rerenderPreview(); });
      $('desTableStyle').addEventListener('change', function (e) { cfg.tableStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desTotalStyle').addEventListener('change', function (e) { cfg.totalStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desDensity').addEventListener('change', function (e) { cfg.rowDensity = e.target.value; CMS.saveDesign(); rerenderPreview(); });
      $('desBorder').addEventListener('change', function (e) { cfg.borderStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desCorner').addEventListener('change', function (e) { cfg.cornerStyle = e.target.value; CMS.saveDesign(); applyToSheets(); });
    } else {
      $('desShowHsn').addEventListener('change', function (e) { cfg.showHsnSummary = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowBank').addEventListener('change', function (e) { cfg.showBankDetails = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowTerms').addEventListener('change', function (e) { cfg.showTerms = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowDecl').addEventListener('change', function (e) { cfg.showDeclaration = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowUnitCol').addEventListener('change', function (e) { cfg.showUnitCol = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowHsnCol').addEventListener('change', function (e) { cfg.showHsnCol = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowBrandTag').addEventListener('change', function (e) { cfg.showItemBrandTag = e.target.checked; CMS.saveDesign(); rerenderPreview(); });
      $('desShowQr').addEventListener('change', function (e) { cfg.showQr = e.target.checked; CMS.saveDesign(); applyToSheets(); });
      $('desShowSig').addEventListener('change', function (e) { cfg.showSig = e.target.checked; CMS.saveDesign(); applyToSheets(); });
      $('desShowSub').addEventListener('change', function (e) { cfg.showSub = e.target.checked; CMS.saveDesign(); applyToSheets(); });
      $('desWatermark').addEventListener('input', function (e) { cfg.watermarkText = e.target.value; CMS.saveDesign(); applyToSheets(); });
      $('desWmOpacity').addEventListener('input', function (e) { cfg.watermarkOpacity = String(e.target.value); if ($('desWmOpVal')) $('desWmOpVal').textContent = Math.round(Number(e.target.value) * 100) + '%'; CMS.saveDesign(); applyToSheets(); });
    }

    $('desResetBtn').addEventListener('click', function () {
      CMS.state.designCfg = Object.assign({}, CMS.DEFAULT_DESIGN);
      CMS.saveDesign(); rerenderPreview(); renderDrawer();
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
