/* ==========================================================================
   CASH MEMO STUDIO v38.1 — PER-MODE EXECUTIVE INVOICE DESIGNER (designer.js)
   Independent Personal Saved Design for Cash Memo, GST Invoice & Quotation
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var activeTab = 'theme';
  var designerMode = 'cash_memo';

  var MODE_LABELS = {
    cash_memo: 'Cash Memo',
    gst: 'GST Invoice',
    quotation: 'Quotation'
  };

  var PRESETS = [
    { id: 'royal-gold', name: 'Navy & Gold', primary: '#081b33', secondary: '#102c52', accent: '#c59b27' },
    { id: 'emerald-pro', name: 'Emerald Corp', primary: '#064e3b', secondary: '#065f46', accent: '#10b981' },
    { id: 'slate-modern', name: 'Slate Minimal', primary: '#1e293b', secondary: '#334155', accent: '#0284c7' },
    { id: 'indigo-tech', name: 'Royal Indigo', primary: '#1e1b4b', secondary: '#312e81', accent: '#6366f1' },
    { id: 'crimson-exec', name: 'Crimson Exec', primary: '#7f1d1d', secondary: '#991b1b', accent: '#dc2626' },
    { id: 'teal-luxury', name: 'Teal & Amber', primary: '#134e4a', secondary: '#115e59', accent: '#d97706' },
    { id: 'charcoal-plat', name: 'Obsidian Gray', primary: '#18181b', secondary: '#27272a', accent: '#71717a' },
    { id: 'plum-copper', name: 'Plum & Copper', primary: '#3b0764', secondary: '#581c87', accent: '#c2410c' },
    { id: 'midnight-sapphire', name: 'Sapphire Pro', primary: '#0f172a', secondary: '#1d4ed8', accent: '#38bdf8' },
    { id: 'forest-gold', name: 'Forest Gold', primary: '#14532d', secondary: '#166534', accent: '#eab308' },
    { id: 'burgundy-ivory', name: 'Burgundy Rich', primary: '#4c0519', secondary: '#881337', accent: '#f43f5e' },
    { id: 'copper-onyx', name: 'Copper Onyx', primary: '#1c1917', secondary: '#292524', accent: '#ea580c' }
  ];

  function normMode(m) {
    return (m === 'gst' || m === 'quotation') ? m : 'cash_memo';
  }

  function getModeCfg(m) {
    var mode = normMode(m);
    if (CMS.getDesignForMode) return CMS.getDesignForMode(mode);
    return CMS.state.designCfg || {};
  }

  var _designSyncTimer = null;
  function saveCurrentModeCfg(cfg) {
    cfg.updatedAt = new Date().toISOString();
    if (CMS.saveModeDesigns) CMS.saveModeDesigns();
    else CMS.saveDesign();
    if (CMS.drive && CMS.drive.pushIfConnected) {
      clearTimeout(_designSyncTimer);
      _designSyncTimer = setTimeout(function () { CMS.drive.pushIfConnected(); }, 1500);
    }
  }

  function isActiveEditorMode() {
    return normMode(designerMode) === normMode(CMS.state.docMode);
  }

  function applyLiveIfVisible(needsRerender) {
    if (!isActiveEditorMode()) return;
    if (needsRerender) rerenderPreview();
    else applyToSheets();
  }

  function hexToRgba(hex, alpha) {
    var c = String(hex || '#081b33').replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    if (isNaN(n)) return 'rgba(8,27,51,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function applyToSheets() {
    document.querySelectorAll('.invoice-sheet').forEach(function (sh) {
      var sheetMode = normMode(sh.getAttribute('data-doc-mode') || CMS.state.docMode);
      var cfg = getModeCfg(sheetMode);
      var wmOpacity = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));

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
        'memo-font-clean-geometric', 'memo-font-condensed-pro',
        'memo-style-ribbon', 'memo-style-banner', 'memo-style-minimal', 'memo-style-classic-frame',
        'memo-style-split-accent', 'memo-style-dual-tone',
        'memo-tbl-zebra', 'memo-tbl-grid', 'memo-tbl-minimal', 'memo-tbl-bordered-accent',
        'memo-total-navy', 'memo-total-gold', 'memo-total-outline-accent',
        'memo-corner-sharp', 'memo-corner-soft', 'memo-corner-pill',
        'memo-align-center', 'memo-align-left',
        'memo-density-compact', 'memo-density-normal', 'memo-density-spacious',
        'memo-border-subtle', 'memo-border-medium', 'memo-border-bold',
        'memo-paper-white', 'memo-paper-ivory', 'memo-paper-cool-tint', 'memo-paper-cream-ledger',
        'memo-frame-clean', 'memo-frame-double', 'memo-frame-accent-top', 'memo-frame-bordered',
        'memo-pad-tight', 'memo-pad-normal', 'memo-pad-wide',
        'memo-hdr-compact', 'memo-hdr-normal', 'memo-hdr-spacious',
        'memo-hdiv-default', 'memo-hdiv-accent', 'memo-hdiv-primary', 'memo-hdiv-none',
        'memo-badge-default', 'memo-badge-square', 'memo-badge-pill', 'memo-badge-outline',
        'memo-th-upper', 'memo-th-title',
        'memo-sig-solid', 'memo-sig-dashed', 'memo-sig-none',
        'memo-header-nocaps', 'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub', 'hide-memo-stamp'
      );
      sh.classList.add(
        'memo-font-' + (cfg.fontFamily || 'modern'),
        'memo-style-' + (cfg.headerStyle || 'ribbon'),
        'memo-tbl-' + (cfg.tableStyle || 'zebra'),
        'memo-total-' + (cfg.totalStyle || 'navy'),
        'memo-corner-' + (cfg.cornerStyle || 'soft'),
        'memo-align-' + (cfg.headerAlign || 'center'),
        'memo-density-' + (cfg.rowDensity || 'normal'),
        'memo-border-' + (cfg.borderStyle || 'subtle'),
        'memo-paper-' + (cfg.paperBg || 'white'),
        'memo-frame-' + (cfg.pageFrame || 'clean'),
        'memo-pad-' + (cfg.pagePadding || 'normal'),
        'memo-hdr-' + (cfg.headerSize || 'normal'),
        'memo-hdiv-' + (cfg.headerDivider || 'default'),
        'memo-badge-' + (cfg.badgeStyle || 'default'),
        'memo-th-' + (cfg.tableHeaderCase || 'upper'),
        'memo-sig-' + (cfg.sigLineStyle || 'solid')
      );
      if (cfg.headerCaps === false) sh.classList.add('memo-header-nocaps');
      if (!cfg.showQr) sh.classList.add('hide-memo-qr');
      if (!cfg.showSig) sh.classList.add('hide-memo-sig');
      if (!cfg.showSub) sh.classList.add('hide-memo-sub');
      if (cfg.showStamp === false) sh.classList.add('hide-memo-stamp');
      var paperColors = { white: '#ffffff', ivory: '#fbf4df', 'cool-tint': '#e8f2fc', 'cream-ledger': '#f9edc2' };
      var paperHex = paperColors[cfg.paperBg || 'white'] || '#ffffff';
      sh.style.setProperty('--paper-bg', paperHex);
      sh.style.backgroundColor = paperHex;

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
    designerMode = normMode(designerMode);
    var cfg = getModeCfg(designerMode);
    var modeLabel = MODE_LABELS[designerMode];
    var editorModeLabel = MODE_LABELS[normMode(CMS.state.docMode)];
    var editingOtherMode = !isActiveEditorMode();
    var body = $('designerDrawerBody');
    if (!body) return;
    var scaleVal = Math.max(0.9, Math.min(1.12, Number(cfg.fontScale) || 1));
    var wmOp = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));

    var modeBarHtml =
      '<div class="des-mode-box">' +
        '<div class="des-mode-head">' +
          '<span class="des-mode-kicker">Separate Saved Design</span>' +
          '<span class="des-mode-pill">' + CMS.esc(modeLabel) + '</span>' +
        '</div>' +
        '<div class="segmented des-mode-seg" id="desModeSeg">' +
          '<button type="button" class="' + (designerMode === 'cash_memo' ? 'active' : '') + '" data-dmode="cash_memo">Cash Memo</button>' +
          '<button type="button" class="' + (designerMode === 'gst' ? 'active' : '') + '" data-dmode="gst">GST Invoice</button>' +
          '<button type="button" class="' + (designerMode === 'quotation' ? 'active' : '') + '" data-dmode="quotation">Quotation</button>' +
        '</div>' +
        '<div class="des-mode-hint">' +
          (editingOtherMode
            ? 'Editing <strong>' + CMS.esc(modeLabel) + '</strong> design (preview shows <strong>' + CMS.esc(editorModeLabel) + '</strong>). Changes save separately.'
            : 'Changes save ONLY for <strong>' + CMS.esc(modeLabel) + '</strong> — other 2 formats stay untouched.') +
        '</div>' +
      '</div>';

    var tabsHtml =
      '<div class="segmented des-tabs" id="desTabSeg">' +
        '<button type="button" class="' + (activeTab === 'theme' ? 'active' : '') + '" data-dtab="theme">Theme</button>' +
        '<button type="button" class="' + (activeTab === 'layout' ? 'active' : '') + '" data-dtab="layout">Layout</button>' +
        '<button type="button" class="' + (activeTab === 'sections' ? 'active' : '') + '" data-dtab="sections">Sections</button>' +
      '</div>';

    var themeHtml =
      '<div class="des-section">' +
        '<div class="des-section-title">' + CMS.esc(modeLabel) + ' Theme Presets</div>' +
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
        '<div class="des-section-title">Typography &amp; Header Case</div>' +
        '<div class="field" style="margin-bottom:10px"><label>Font Family</label><select id="desFont">' +
          '<option value="modern">Studio Sans (Modern)</option><option value="classic">Classic Serif (Formal)</option><option value="editorial">Editorial Mix (Serif + Sans)</option><option value="industrial">Tech Mono (Compact)</option><option value="clean-geometric">Geometric Rounded</option><option value="condensed-pro">Condensed Pro</option></select></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Text Scale <span class="mono muted" id="desScaleVal">' + Math.round(scaleVal * 100) + '%</span></label>' +
          '<input type="range" id="desFontScale" min="0.90" max="1.10" step="0.02" value="' + scaleVal.toFixed(2) + '" class="des-range"></div>' +
        '<label class="check-label"><input type="checkbox" id="desHeaderCaps" ' + (cfg.headerCaps !== false ? 'checked' : '') + '> Uppercase Shop Header Title</label>' +
      '</div>';

    var gstTitleField = designerMode === 'gst'
      ? '<div class="field"><label>GST Invoice Title Override</label><input type="text" id="desGstTitle" value="' + CMS.esc(cfg.gstTitleText || 'Tax Invoice') + '" placeholder="Tax Invoice"></div>'
      : '<div class="muted" style="font-size:11px;margin-top:4px">' + (designerMode === 'cash_memo' ? 'Cash Memo title can be changed in <strong>Settings → Business Profile</strong>.' : 'Quotation title is tailored automatically for quotation sheets.') + '</div>';

    var layoutHtml =
      '<div class="des-section">' +
        '<div class="des-section-title">Header &amp; Template</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Header Style</label><select id="desHeaderStyle">' +
            '<option value="ribbon">Ribbon Corporate</option><option value="banner">Gradient Banner</option><option value="minimal">Minimal CA Style</option><option value="classic-frame">Framed Double-Border</option><option value="split-accent">Split Accent Stripe</option><option value="dual-tone">Dual-Tone Executive</option></select></div>' +
          '<div class="field"><label>Alignment</label><select id="desHeaderAlign">' +
            '<option value="center">Centered</option><option value="left">Left Split</option></select></div>' +
        '</div>' +
        '<div class="grid-3" style="margin-bottom:10px">' +
          '<div class="field"><label>Header Height</label><select id="desHeaderSize"><option value="compact">Compact</option><option value="normal">Normal</option><option value="spacious">Spacious</option></select></div>' +
          '<div class="field"><label>Header Divider</label><select id="desHeaderDivider"><option value="default">Default</option><option value="accent">Accent Line</option><option value="primary">Primary Line</option><option value="none">No Line</option></select></div>' +
          '<div class="field"><label>Title Badge</label><select id="desBadgeStyle"><option value="default">Default</option><option value="pill">Pill</option><option value="square">Square</option><option value="outline">Outline</option></select></div>' +
        '</div>' +
        gstTitleField +
      '</div>' +
      '<div class="des-section" style="border-bottom:0;margin-bottom:6px">' +
        '<div class="des-section-title">Table, Paper &amp; Borders</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Table Style</label><select id="desTableStyle"><option value="zebra">Zebra Striped</option><option value="grid">Full Grid</option><option value="minimal">Clean Lines</option><option value="bordered-accent">Accent Header Grid</option></select></div>' +
          '<div class="field"><label>Total Bar</label><select id="desTotalStyle"><option value="navy">Primary Dark</option><option value="gold">Accent Gold</option><option value="outline-accent">Accent Outline Box</option></select></div>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Row Density</label><select id="desDensity"><option value="compact">Compact</option><option value="normal">Normal</option><option value="spacious">Spacious</option></select></div>' +
          '<div class="field"><label>Border Weight</label><select id="desBorder"><option value="subtle">Subtle</option><option value="medium">Medium</option><option value="bold">Bold</option></select></div>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Paper Tint</label><select id="desPaperBg"><option value="white">Pure White</option><option value="ivory">Warm Ivory</option><option value="cool-tint">Cool Ice</option><option value="cream-ledger">Classic Ledger</option></select></div>' +
          '<div class="field"><label>Page Frame</label><select id="desPageFrame"><option value="clean">Clean Card</option><option value="double">Double Classic Frame</option><option value="accent-top">Top Accent Bar</option><option value="bordered">Full Crisp Border</option></select></div>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Page Margins</label><select id="desPagePadding"><option value="tight">Tight</option><option value="normal">Normal</option><option value="wide">Wide</option></select></div>' +
          '<div class="field"><label>Table Header Case</label><select id="desThCase"><option value="upper">UPPERCASE</option><option value="title">Title Case</option></select></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Badge &amp; Card Corners</label><select id="desCorner"><option value="sharp">Sharp (2px)</option><option value="soft">Soft (8px)</option><option value="pill">Pill / Rounded</option></select></div>' +
          '<div class="field"><label>Signature Line</label><select id="desSigLine"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="none">Hidden</option></select></div>' +
        '</div>' +
      '</div>';

    var gstSectionsBlock = designerMode === 'gst'
      ? '<div class="des-section">' +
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
        '</div>'
      : '';

    var sectionsHtml =
      gstSectionsBlock +
      '<div class="des-section">' +
        '<div class="des-section-title">' + CMS.esc(modeLabel) + ' Visibility</div>' +
        '<div class="des-toggles">' +
          '<label class="check-label"><input type="checkbox" id="desShowQr" ' + (cfg.showQr ? 'checked' : '') + '> Show UPI QR Box</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSig" ' + (cfg.showSig ? 'checked' : '') + '> Show Authorized Signature</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSub" ' + (cfg.showSub ? 'checked' : '') + '> Show Shop Sub-Header / Address</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowStamp" ' + (cfg.showStamp !== false ? 'checked' : '') + '> Show PAID / UNPAID Status Stamp</label>' +
        '</div>' +
        '<div class="muted" style="font-size:11px;margin-top:8px">Mode-wise Logo, UPI ID &amp; Signature images: <strong>Settings → Logo, QR &amp; Signature</strong>.</div>' +
      '</div>' +
      '<div class="des-section" style="border-bottom:0;margin-bottom:6px">' +
        '<div class="des-section-title">Diagonal Watermark (' + CMS.esc(modeLabel) + ')</div>' +
        '<div class="field" style="margin-bottom:10px"><label>Watermark Text</label><input type="text" id="desWatermark" value="' + CMS.esc(cfg.watermarkText || '') + '" placeholder="e.g. ' + (designerMode === 'gst' ? 'ORIGINAL / TAX INVOICE' : (designerMode === 'quotation' ? 'ESTIMATE / QUOTATION' : 'DUPLICATE / PAID')) + '"></div>' +
        '<div class="field"><label>Opacity <span class="mono muted" id="desWmOpVal">' + Math.round(wmOp * 100) + '%</span></label>' +
          '<input type="range" id="desWmOpacity" min="0.02" max="0.14" step="0.01" value="' + wmOp.toFixed(2) + '" class="des-range"></div>' +
      '</div>';

    body.innerHTML = modeBarHtml + tabsHtml +
      (activeTab === 'theme' ? themeHtml : (activeTab === 'layout' ? layoutHtml : sectionsHtml)) +
      '<div class="des-actions-stack">' +
        '<button type="button" class="btn btn-full" id="desCopyAllBtn">Copy ' + CMS.esc(modeLabel) + ' Design to All 3 Modes</button>' +
        '<button type="button" class="btn btn-full" id="desResetBtn">Reset ' + CMS.esc(modeLabel) + ' Design to Default</button>' +
      '</div>';

    body.querySelectorAll('[data-dmode]').forEach(function (b) {
      b.addEventListener('click', function () {
        designerMode = normMode(b.dataset.dmode);
        renderDrawer();
      });
    });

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
          saveCurrentModeCfg(cfg); applyLiveIfVisible(false); renderDrawer();
        });
      });
      $('desPrimary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.primaryColor = e.target.value; if ($('desPrimaryHex')) $('desPrimaryHex').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desSecondary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.secondaryColor = e.target.value; if ($('desSecondaryHex')) $('desSecondaryHex').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desAccent').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.accentColor = e.target.value; if ($('desAccentHex')) $('desAccentHex').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desFont').addEventListener('change', function (e) { cfg.fontFamily = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desFontScale').addEventListener('input', function (e) { cfg.fontScale = String(e.target.value); if ($('desScaleVal')) $('desScaleVal').textContent = Math.round(Number(e.target.value) * 100) + '%'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desHeaderCaps')) $('desHeaderCaps').addEventListener('change', function (e) { cfg.headerCaps = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
    } else if (activeTab === 'layout') {
      $('desHeaderStyle').value = cfg.headerStyle || 'ribbon';
      $('desHeaderAlign').value = cfg.headerAlign || 'center';
      $('desTableStyle').value = cfg.tableStyle || 'zebra';
      $('desTotalStyle').value = cfg.totalStyle || 'navy';
      $('desDensity').value = cfg.rowDensity || 'normal';
      $('desBorder').value = cfg.borderStyle || 'subtle';
      if ($('desPaperBg')) $('desPaperBg').value = cfg.paperBg || 'white';
      if ($('desPageFrame')) $('desPageFrame').value = cfg.pageFrame || 'clean';
      if ($('desHeaderSize')) $('desHeaderSize').value = cfg.headerSize || 'normal';
      if ($('desHeaderDivider')) $('desHeaderDivider').value = cfg.headerDivider || 'default';
      if ($('desBadgeStyle')) $('desBadgeStyle').value = cfg.badgeStyle || 'default';
      if ($('desPagePadding')) $('desPagePadding').value = cfg.pagePadding || 'normal';
      if ($('desThCase')) $('desThCase').value = cfg.tableHeaderCase || 'upper';
      if ($('desSigLine')) $('desSigLine').value = cfg.sigLineStyle || 'solid';
      $('desCorner').value = cfg.cornerStyle || 'soft';
      $('desHeaderStyle').addEventListener('change', function (e) { cfg.headerStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desHeaderAlign').addEventListener('change', function (e) { cfg.headerAlign = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desHeaderSize')) $('desHeaderSize').addEventListener('change', function (e) { cfg.headerSize = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desHeaderDivider')) $('desHeaderDivider').addEventListener('change', function (e) { cfg.headerDivider = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desBadgeStyle')) $('desBadgeStyle').addEventListener('change', function (e) { cfg.badgeStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desPagePadding')) $('desPagePadding').addEventListener('change', function (e) { cfg.pagePadding = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desThCase')) $('desThCase').addEventListener('change', function (e) { cfg.tableHeaderCase = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desSigLine')) $('desSigLine').addEventListener('change', function (e) { cfg.sigLineStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desGstTitle')) {
        $('desGstTitle').addEventListener('input', function (e) { cfg.gstTitleText = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      }
      $('desTableStyle').addEventListener('change', function (e) { cfg.tableStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desTotalStyle').addEventListener('change', function (e) { cfg.totalStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desDensity').addEventListener('change', function (e) { cfg.rowDensity = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desBorder').addEventListener('change', function (e) { cfg.borderStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desPaperBg')) $('desPaperBg').addEventListener('change', function (e) { cfg.paperBg = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desPageFrame')) $('desPageFrame').addEventListener('change', function (e) { cfg.pageFrame = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desCorner').addEventListener('change', function (e) { cfg.cornerStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
    } else {
      if ($('desShowHsn')) $('desShowHsn').addEventListener('change', function (e) { cfg.showHsnSummary = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowBank')) $('desShowBank').addEventListener('change', function (e) { cfg.showBankDetails = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowTerms')) $('desShowTerms').addEventListener('change', function (e) { cfg.showTerms = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowDecl')) $('desShowDecl').addEventListener('change', function (e) { cfg.showDeclaration = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowUnitCol')) $('desShowUnitCol').addEventListener('change', function (e) { cfg.showUnitCol = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowHsnCol')) $('desShowHsnCol').addEventListener('change', function (e) { cfg.showHsnCol = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowBrandTag')) $('desShowBrandTag').addEventListener('change', function (e) { cfg.showItemBrandTag = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desShowQr').addEventListener('change', function (e) { cfg.showQr = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowSig').addEventListener('change', function (e) { cfg.showSig = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowSub').addEventListener('change', function (e) { cfg.showSub = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desShowStamp')) $('desShowStamp').addEventListener('change', function (e) { cfg.showStamp = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desWatermark').addEventListener('input', function (e) { cfg.watermarkText = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desWmOpacity').addEventListener('input', function (e) { cfg.watermarkOpacity = String(e.target.value); if ($('desWmOpVal')) $('desWmOpVal').textContent = Math.round(Number(e.target.value) * 100) + '%'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
    }

    $('desCopyAllBtn').addEventListener('click', function () {
      var ts = new Date().toISOString();
      var snap = Object.assign({}, getModeCfg(designerMode));
      if (!CMS.state.modeDesigns || typeof CMS.state.modeDesigns !== 'object') {
        CMS.state.modeDesigns = {};
      }
      ['cash_memo', 'gst', 'quotation'].forEach(function (m) {
        CMS.state.modeDesigns[m] = Object.assign({}, CMS.DEFAULT_DESIGN, snap, { updatedAt: ts });
      });
      if (CMS.saveModeDesigns) CMS.saveModeDesigns();
      else CMS.saveDesign();
      rerenderPreview();
      CMS.showToast('Copied ' + modeLabel + ' design to Cash Memo, GST & Quotation');
    });

    $('desResetBtn').addEventListener('click', function () {
      var fresh = Object.assign({}, CMS.DEFAULT_DESIGN, { updatedAt: new Date().toISOString() });
      if (CMS.state.modeDesigns && typeof CMS.state.modeDesigns === 'object') {
        CMS.state.modeDesigns[designerMode] = fresh;
      }
      if (isActiveEditorMode()) CMS.state.designCfg = fresh;
      if (CMS.saveModeDesigns) CMS.saveModeDesigns();
      else CMS.saveDesign();
      applyLiveIfVisible(true);
      renderDrawer();
      CMS.showToast(modeLabel + ' design reset to default');
    });
  }

  function open(modeOverride) {
    designerMode = normMode(modeOverride != null ? modeOverride : CMS.state.docMode);
    renderDrawer();
    var wasHidden = Boolean($('designerDrawer') && $('designerDrawer').hidden);
    $('designerBackdrop').hidden = false;
    $('designerDrawer').hidden = false;
    if (wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('designerDrawer');
  }

  function close() {
    var wasOpen = Boolean($('designerDrawer') && !$('designerDrawer').hidden);
    $('designerBackdrop').hidden = true;
    $('designerDrawer').hidden = true;
    if (wasOpen && CMS.consumeModalHistory) CMS.consumeModalHistory('designerDrawer');
  }

  CMS.designer = { open: open, close: close, applyToSheets: applyToSheets };
})();
