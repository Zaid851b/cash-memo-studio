/* ==========================================================================
   CASH MEMO STUDIO v38.3 — PER-MODE EXECUTIVE INVOICE DESIGNER (designer.js)
   4 Tabs: Theme • Typography • Layout • Sections (Per-Mode Saved Design)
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

  function hexToRgb(hex) {
    var c = String(hex || '#081b33').replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    if (isNaN(n)) return [8, 27, 51];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function hexToRgba(hex, alpha) {
    var rgb = hexToRgb(hex);
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
  }

  function getAutoContrastInk(hex) {
    var rgb = hexToRgb(hex);
    var lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return lum > 0.56 ? '#0f172a' : '#ffffff';
  }

  function applyToSheets() {
    var paperColors = { white: '#ffffff', ivory: '#fbf4df', 'cool-tint': '#e8f2fc', 'cream-ledger': '#f9edc2' };
    document.querySelectorAll('.invoice-sheet').forEach(function (sh) {
      var sheetMode = normMode(sh.getAttribute('data-doc-mode') || CMS.state.docMode);
      var cfg = getModeCfg(sheetMode);
      var wmOpacity = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));
      var thInk = cfg.autoContrast !== false
        ? getAutoContrastInk(cfg.primaryColor || '#081b33')
        : (cfg.tableHeaderTextColor || '#ffffff');
      var bodyInk = cfg.bodyTextColor || '#0f172a';
      var paperHex = paperColors[cfg.paperBg || 'white'] || '#ffffff';

      sh.style.setProperty('--memo-primary', cfg.primaryColor || '#081b33');
      sh.style.setProperty('--memo-secondary', cfg.secondaryColor || cfg.primaryColor || '#102c52');
      sh.style.setProperty('--memo-accent', cfg.accentColor || '#c59b27');
      sh.style.setProperty('--memo-th-ink', thInk);
      sh.style.setProperty('--memo-body-ink', bodyInk);
      sh.style.setProperty('--memo-accent-soft', hexToRgba(cfg.accentColor, 0.13));
      sh.style.setProperty('--memo-accent-border', hexToRgba(cfg.accentColor, 0.45));
      sh.style.setProperty('--memo-info-bg-1', hexToRgba(cfg.primaryColor, 0.032));
      sh.style.setProperty('--memo-info-bg-2', hexToRgba(cfg.primaryColor, 0.072));
      sh.style.setProperty('--memo-zebra-bg', hexToRgba(cfg.primaryColor, 0.03));
      sh.style.setProperty('--memo-font-scale', String(cfg.fontScale || '1'));
      sh.style.setProperty('--memo-wm-opacity', String(wmOpacity));
      sh.style.setProperty('--memo-shop-size', (Number(cfg.shopNameSize) || 30) + 'px');
      sh.style.setProperty('--memo-shop-ls', (Number(cfg.shopLetterSpacing) || 0) + 'px');
      sh.style.setProperty('--memo-logo-size', (Number(cfg.logoSize) || 52) + 'px');
      sh.style.setProperty('--memo-qr-size', (Number(cfg.qrSize) || 80) + 'px');
      sh.style.setProperty('--memo-sig-size', (Number(cfg.sigSize) || 60) + 'px');
      sh.style.setProperty('--memo-sig-offset', (Number(cfg.sigOffsetY) || 0) + 'px');
      sh.style.setProperty('--memo-footer-gap', (Number(cfg.footerGap) || 20) + 'px');
      sh.style.setProperty('--paper-bg', paperHex);
      sh.style.backgroundColor = paperHex;

      sh.classList.remove(
        'memo-font-modern', 'memo-font-geometric', 'memo-font-classic', 'memo-font-technical', 'memo-font-mono',
        'memo-font-editorial', 'memo-font-industrial', 'memo-font-clean-geometric', 'memo-font-condensed-pro',
        'memo-bsize-compact', 'memo-bsize-normal', 'memo-bsize-large', 'memo-bold-amounts',
        'memo-ribbon-diagonal', 'memo-ribbon-full', 'memo-ribbon-double', 'memo-ribbon-minimal', 'memo-ribbon-none',
        'memo-logo-center', 'memo-logo-left', 'memo-logo-right', 'memo-logo-hidden',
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
        'memo-header-nocaps',
        'hide-memo-qr', 'hide-memo-sig', 'hide-memo-sub', 'hide-memo-stamp',
        'hide-memo-words', 'hide-memo-sno', 'hide-memo-contact', 'hide-memo-footer'
      );
      sh.classList.add(
        'memo-font-' + (cfg.fontFamily || 'modern'),
        'memo-bsize-' + (cfg.bodySizePreset || 'normal'),
        'memo-ribbon-' + (cfg.topRibbonStyle || 'diagonal'),
        'memo-logo-' + (cfg.logoPos || 'center'),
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
      if (cfg.boldAmounts) sh.classList.add('memo-bold-amounts');
      if (cfg.headerCaps === false) sh.classList.add('memo-header-nocaps');
      if (!cfg.showQr) sh.classList.add('hide-memo-qr');
      if (!cfg.showSig) sh.classList.add('hide-memo-sig');
      if (!cfg.showSub) sh.classList.add('hide-memo-sub');
      if (cfg.showStamp === false) sh.classList.add('hide-memo-stamp');
      if (cfg.showWords === false) sh.classList.add('hide-memo-words');
      if (cfg.showSnoCol === false) sh.classList.add('hide-memo-sno');
      if (cfg.showClientContact === false) sh.classList.add('hide-memo-contact');
      if (cfg.showFooterLine === false) sh.classList.add('hide-memo-footer');

      var content = sh.querySelector('.invoice-content') || sh;
      if (content) {
        var oldWm = content.querySelector('.memo-watermark-layer');
        if (oldWm) oldWm.remove();
        var wmText = (cfg.watermarkText || '').trim();
        if (wmText) {
          var wmLayer = document.createElement('div');
          wmLayer.className = 'memo-watermark-layer';
          wmLayer.innerHTML = '<div class="memo-watermark-text" style="opacity:' + wmOpacity + '">' + CMS.esc(wmText) + '</div>';
          content.insertBefore(wmLayer, content.firstChild);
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
    var modeLabel = MODE_LABELS[designerMode] || 'Cash Memo';
    var editorModeLabel = MODE_LABELS[normMode(CMS.state.docMode)] || 'Cash Memo';
    var editingOtherMode = designerMode !== normMode(CMS.state.docMode);

    var body = $('designerDrawerBody');
    if (!body) return;
    var scaleVal = Math.max(0.9, Math.min(1.12, Number(cfg.fontScale) || 1));
    var wmOp = Math.max(0.02, Math.min(0.14, Number(cfg.watermarkOpacity) || 0.045));
    var shopSize = Math.max(18, Math.min(34, Number(cfg.shopNameSize) || 30));
    var shopLs = Math.max(0, Math.min(4, Number(cfg.shopLetterSpacing) || 0));
    var minRows = Math.max(4, Math.min(16, Number(cfg.minTableRows) || (designerMode === 'cash_memo' ? 15 : 12)));
    var logoSize = Math.max(32, Math.min(96, Number(cfg.logoSize) || 52));
    var qrSize = Math.max(64, Math.min(120, Number(cfg.qrSize) || 80));
    var sigSize = Math.max(36, Math.min(84, Number(cfg.sigSize) || 60));
    var sigOff = Math.max(-15, Math.min(15, Number(cfg.sigOffsetY) || 0));
    var fGap = Math.max(8, Math.min(36, Number(cfg.footerGap) || 20));
    var thInkVal = cfg.autoContrast !== false ? getAutoContrastInk(cfg.primaryColor || '#081b33') : (cfg.tableHeaderTextColor || '#ffffff');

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
        '<button type="button" class="' + (activeTab === 'typography' ? 'active' : '') + '" data-dtab="typography">Typography</button>' +
        '<button type="button" class="' + (activeTab === 'layout' ? 'active' : '') + '" data-dtab="layout">Layout</button>' +
        '<button type="button" class="' + (activeTab === 'sections' ? 'active' : '') + '" data-dtab="sections">Sections</button>' +
      '</div>';

    var themeHtml =
      '<details class="des-acc" open>' +
        '<summary>' + CMS.esc(modeLabel) + ' Theme Presets</summary>' +
        '<div class="des-preset-grid">' + PRESETS.map(function (p) {
          var active = cfg.presetId === p.id;
          return '<button type="button" class="des-preset-chip' + (active ? ' is-active' : '') + '" data-preset="' + p.id + '">' +
            '<span class="des-swatch"><i style="background:' + p.primary + '"></i><i style="background:' + p.accent + '"></i></span>' +
            '<span>' + p.name + '</span></button>';
        }).join('') + '</div>' +
      '</details>' +
      '<details class="des-acc" open>' +
        '<summary>Brand, Text &amp; Ribbon Colors</summary>' +
        '<div class="grid-3" style="margin-bottom:10px">' +
          '<div class="field"><label>Primary</label><input type="color" id="desPrimary" value="' + CMS.esc(cfg.primaryColor || '#081b33') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desPrimaryHex">' + CMS.esc(cfg.primaryColor || '#081b33') + '</span></div>' +
          '<div class="field"><label>Secondary</label><input type="color" id="desSecondary" value="' + CMS.esc(cfg.secondaryColor || cfg.primaryColor || '#102c52') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desSecondaryHex">' + CMS.esc(cfg.secondaryColor || cfg.primaryColor || '#102c52') + '</span></div>' +
          '<div class="field"><label>Accent</label><input type="color" id="desAccent" value="' + CMS.esc(cfg.accentColor || '#c59b27') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desAccentHex">' + CMS.esc(cfg.accentColor || '#c59b27') + '</span></div>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Table Header Text</label><input type="color" id="desThText" value="' + CMS.esc(thInkVal) + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desThTextHex">' + CMS.esc(thInkVal) + '</span></div>' +
          '<div class="field"><label>Body Text</label><input type="color" id="desBodyText" value="' + CMS.esc(cfg.bodyTextColor || '#0f172a') + '" class="des-color-inp"><span class="mono muted" style="font-size:10px" id="desBodyTextHex">' + CMS.esc(cfg.bodyTextColor || '#0f172a') + '</span></div>' +
        '</div>' +
        '<label class="check-label" style="margin-bottom:10px"><input type="checkbox" id="desAutoContrast" ' + (cfg.autoContrast !== false ? 'checked' : '') + '> Auto Contrast Check on Primary Color</label>' +
        '<div class="field"><label>Top Accent Bar / Ribbon Style</label><select id="desTopRibbon">' +
          '<option value="diagonal">Diagonal Ribbon</option>' +
          '<option value="full">Full Top Bar</option>' +
          '<option value="double">Double Stripe</option>' +
          '<option value="minimal">Minimal Thin Line</option>' +
          '<option value="none">None</option>' +
        '</select></div>' +
      '</details>';

    var bSize = cfg.bodySizePreset || 'normal';
    var typographyHtml =
      '<details class="des-acc" open>' +
        '<summary>Font Family &amp; Shop Header</summary>' +
        '<div class="field" style="margin-bottom:10px"><label>Font Family Preset</label><select id="desFont">' +
          '<option value="modern">Modern Corporate (Inter)</option>' +
          '<option value="geometric">Geometric Clean (Poppins)</option>' +
          '<option value="classic">Classic Ledger (Georgia Serif)</option>' +
          '<option value="technical">Sharp Technical (Roboto)</option>' +
          '<option value="mono">Compact Mono (JetBrains Mono)</option>' +
        '</select></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Shop / Company Name Size <span class="mono muted" id="desShopSizeVal">' + shopSize + 'px</span></label>' +
          '<input type="range" id="desShopSize" min="18" max="34" step="1" value="' + shopSize + '" class="des-range"></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Shop Name Letter Spacing <span class="mono muted" id="desShopLsVal">' + shopLs + 'px</span></label>' +
          '<input type="range" id="desShopLs" min="0" max="4" step="0.5" value="' + shopLs + '" class="des-range"></div>' +
        '<label class="check-label"><input type="checkbox" id="desHeaderCaps" ' + (cfg.headerCaps !== false ? 'checked' : '') + '> Uppercase Shop Header Title</label>' +
      '</details>' +
      '<details class="des-acc" open>' +
        '<summary>Table, Body &amp; Numeric Style</summary>' +
        '<div class="field" style="margin-bottom:10px"><label>Table &amp; Body Font Size</label>' +
          '<div class="segmented" id="desBodySizeSeg">' +
            '<button type="button" class="' + (bSize === 'compact' ? 'active' : '') + '" data-bsize="compact">Compact</button>' +
            '<button type="button" class="' + (bSize === 'normal' ? 'active' : '') + '" data-bsize="normal">Normal</button>' +
            '<button type="button" class="' + (bSize === 'large' ? 'active' : '') + '" data-bsize="large">Large</button>' +
          '</div></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Overall Text Scale <span class="mono muted" id="desScaleVal">' + Math.round(scaleVal * 100) + '%</span></label>' +
          '<input type="range" id="desFontScale" min="0.90" max="1.10" step="0.02" value="' + scaleVal.toFixed(2) + '" class="des-range"></div>' +
        '<label class="check-label"><input type="checkbox" id="desBoldAmounts" ' + (cfg.boldAmounts ? 'checked' : '') + '> Bold Amounts (Rate, Amount &amp; Totals)</label>' +
      '</details>';

    var gstTitleField = designerMode === 'gst'
      ? '<div class="field"><label>GST Invoice Title Override</label><input type="text" id="desGstTitle" value="' + CMS.esc(cfg.gstTitleText || 'Tax Invoice') + '" placeholder="Tax Invoice"></div>'
      : '<div class="muted" style="font-size:11px;margin-top:4px">' + (designerMode === 'cash_memo' ? 'Cash Memo title can be changed in <strong>Settings → Business Details</strong>.' : 'Quotation title is tailored automatically for quotation sheets.') + '</div>';

    var layoutHtml =
      '<details class="des-acc" open>' +
        '<summary>Header, Logo &amp; Alignment</summary>' +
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
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<div class="field"><label>Logo Position</label><select id="desLogoPos">' +
            '<option value="center">Top Center</option><option value="left">Left of Shop Name</option><option value="right">Right of Shop Name</option><option value="hidden">Hidden</option></select></div>' +
          '<div class="field"><label>Logo Size <span class="mono muted" id="desLogoSizeVal">' + logoSize + 'px</span></label>' +
            '<input type="range" id="desLogoSize" min="32" max="96" step="2" value="' + logoSize + '" class="des-range"></div>' +
        '</div>' +
        gstTitleField +
      '</details>' +
      '<details class="des-acc" open>' +
        '<summary>Table, Paper &amp; Borders</summary>' +
        '<div class="field" style="margin-bottom:10px"><label>Minimum Table Rows (Empty Filler) <span class="mono muted" id="desMinRowsVal">' + minRows + '</span></label>' +
          '<input type="range" id="desMinRows" min="4" max="16" step="1" value="' + minRows + '" class="des-range"></div>' +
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
      '</details>' +
      '<details class="des-acc" open>' +
        '<summary>QR, Signature &amp; Footer Spacing</summary>' +
        '<div class="field" style="margin-bottom:10px"><label>UPI QR Code Size <span class="mono muted" id="desQrSizeVal">' + qrSize + 'px</span></label>' +
          '<input type="range" id="desQrSize" min="64" max="120" step="2" value="' + qrSize + '" class="des-range"></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Signature Size <span class="mono muted" id="desSigSizeVal">' + sigSize + 'px</span></label>' +
          '<input type="range" id="desSigSize" min="36" max="84" step="2" value="' + sigSize + '" class="des-range"></div>' +
        '<div class="field" style="margin-bottom:10px"><label>Signature Vertical Offset <span class="mono muted" id="desSigOffVal">' + (sigOff > 0 ? '+' : '') + sigOff + 'px</span></label>' +
          '<input type="range" id="desSigOff" min="-15" max="15" step="1" value="' + sigOff + '" class="des-range"></div>' +
        '<div class="field"><label>Footer Spacing (Gap above UPI/Sig) <span class="mono muted" id="desFooterGapVal">' + fGap + 'px</span></label>' +
          '<input type="range" id="desFooterGap" min="8" max="36" step="2" value="' + fGap + '" class="des-range"></div>' +
      '</details>';

    var gstSectionsBlock = designerMode === 'gst'
      ? '<details class="des-acc" open>' +
          '<summary>GST Invoice Sections</summary>' +
          '<div class="des-toggles">' +
            '<label class="check-label"><input type="checkbox" id="desShowHsn" ' + (cfg.showHsnSummary !== false ? 'checked' : '') + '> Show HSN/SAC Tax Summary Strip</label>' +
            '<label class="check-label"><input type="checkbox" id="desShowBank" ' + (cfg.showBankDetails !== false ? 'checked' : '') + '> Show Bank &amp; Payment Details</label>' +
            '<label class="check-label"><input type="checkbox" id="desShowDecl" ' + (cfg.showDeclaration !== false ? 'checked' : '') + '> Show Certified Declaration Line</label>' +
            '<label class="check-label"><input type="checkbox" id="desShowUnitCol" ' + (cfg.showUnitCol !== false ? 'checked' : '') + '> Show Unit Column</label>' +
            '<label class="check-label"><input type="checkbox" id="desShowHsnCol" ' + (cfg.showHsnCol !== false ? 'checked' : '') + '> Show HSN/SAC Column</label>' +
            '<label class="check-label"><input type="checkbox" id="desShowBrandTag" ' + (cfg.showItemBrandTag !== false ? 'checked' : '') + '> Show Brand Tag (from Bearing/Catalog)</label>' +
          '</div>' +
        '</details>'
      : '';

    var sectionsHtml =
      gstSectionsBlock +
      '<details class="des-acc" open>' +
        '<summary>' + CMS.esc(modeLabel) + ' Visibility Toggles</summary>' +
        '<div class="des-toggles">' +
          '<label class="check-label"><input type="checkbox" id="desShowWords" ' + (cfg.showWords !== false ? 'checked' : '') + '> Show Amount in Words</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSno" ' + (cfg.showSnoCol !== false ? 'checked' : '') + '> Show S.No. Column</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowContact" ' + (cfg.showClientContact !== false ? 'checked' : '') + '> Show Client Mobile &amp; Location</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowFooterLine" ' + (cfg.showFooterLine !== false ? 'checked' : '') + '> Show Bottom Thank-You Line</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowTerms" ' + (cfg.showTerms !== false ? 'checked' : '') + '> Show Terms &amp; Conditions / Note</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowQr" ' + (cfg.showQr ? 'checked' : '') + '> Show UPI QR Box</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSig" ' + (cfg.showSig ? 'checked' : '') + '> Show Authorized Signature</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowSub" ' + (cfg.showSub ? 'checked' : '') + '> Show Shop Sub-Header / Address</label>' +
          '<label class="check-label"><input type="checkbox" id="desShowStamp" ' + (cfg.showStamp !== false ? 'checked' : '') + '> Show PAID / UNPAID Status Stamp</label>' +
        '</div>' +
      '</details>' +
      '<details class="des-acc" open>' +
        '<summary>Custom Texts &amp; Labels (' + CMS.esc(modeLabel) + ')</summary>' +
        '<div class="field" style="margin-bottom:8px"><label>Footer Thank-You Text</label><input type="text" id="desFooterText" value="' + CMS.esc(cfg.footerTextOverride || '') + '" placeholder="Thank you for your business!"></div>' +
        '<div class="field" style="margin-bottom:8px"><label>Custom Terms / Note</label><textarea id="desTermsNote" rows="2" placeholder="e.g. Goods once sold will not be taken back.">' + CMS.esc(cfg.termsNoteOverride || '') + '</textarea></div>' +
        '<div class="field" style="margin-bottom:8px"><label>Signatory Label</label><input type="text" id="desSigLabel" value="' + CMS.esc(cfg.signatoryLabelOverride || '') + '" placeholder="AUTHORIZED SIGNATORY"></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Item Column Header</label><input type="text" id="desItemColLabel" value="' + CMS.esc(cfg.itemColLabel || '') + '" placeholder="ITEM CODE / DESCRIPTION"></div>' +
          '<div class="field"><label>Bill Number Label</label><input type="text" id="desBillNoLabel" value="' + CMS.esc(cfg.billNoLabel || '') + '" placeholder="' + (designerMode === 'gst' ? 'Invoice No' : (designerMode === 'quotation' ? 'Quote No' : 'Memo No')) + '"></div>' +
        '</div>' +
      '</details>' +
      '<details class="des-acc">' +
        '<summary>Diagonal Watermark (' + CMS.esc(modeLabel) + ')</summary>' +
        '<div class="field" style="margin-bottom:10px"><label>Watermark Text</label><input type="text" id="desWatermark" value="' + CMS.esc(cfg.watermarkText || '') + '" placeholder="e.g. ' + (designerMode === 'gst' ? 'ORIGINAL / TAX INVOICE' : (designerMode === 'quotation' ? 'ESTIMATE / QUOTATION' : 'DUPLICATE / PAID')) + '"></div>' +
        '<div class="field"><label>Opacity <span class="mono muted" id="desWmOpVal">' + Math.round(wmOp * 100) + '%</span></label>' +
          '<input type="range" id="desWmOpacity" min="0.02" max="0.14" step="0.01" value="' + wmOp.toFixed(2) + '" class="des-range"></div>' +
      '</details>';

    var tabContent = activeTab === 'theme' ? themeHtml
      : (activeTab === 'typography' ? typographyHtml
      : (activeTab === 'layout' ? layoutHtml : sectionsHtml));

    body.innerHTML = modeBarHtml + tabsHtml + tabContent +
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
      $('desTopRibbon').value = cfg.topRibbonStyle || 'diagonal';
      body.querySelectorAll('[data-preset]').forEach(function (b) {
        b.addEventListener('click', function () {
          var p = PRESETS.find(function (x) { return x.id === b.dataset.preset; });
          if (!p) return;
          cfg.presetId = p.id; cfg.primaryColor = p.primary; cfg.secondaryColor = p.secondary; cfg.accentColor = p.accent;
          if (cfg.autoContrast !== false) cfg.tableHeaderTextColor = getAutoContrastInk(p.primary);
          saveCurrentModeCfg(cfg); applyLiveIfVisible(false); renderDrawer();
        });
      });
      $('desPrimary').addEventListener('input', function (e) {
        cfg.presetId = 'custom'; cfg.primaryColor = e.target.value;
        if ($('desPrimaryHex')) $('desPrimaryHex').textContent = e.target.value;
        if (cfg.autoContrast !== false) {
          var autoInk = getAutoContrastInk(e.target.value);
          cfg.tableHeaderTextColor = autoInk;
          if ($('desThText')) $('desThText').value = autoInk;
          if ($('desThTextHex')) $('desThTextHex').textContent = autoInk;
        }
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desSecondary').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.secondaryColor = e.target.value; if ($('desSecondaryHex')) $('desSecondaryHex').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desAccent').addEventListener('input', function (e) { cfg.presetId = 'custom'; cfg.accentColor = e.target.value; if ($('desAccentHex')) $('desAccentHex').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desThText').addEventListener('input', function (e) {
        cfg.autoContrast = false;
        if ($('desAutoContrast')) $('desAutoContrast').checked = false;
        cfg.tableHeaderTextColor = e.target.value;
        if ($('desThTextHex')) $('desThTextHex').textContent = e.target.value;
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desBodyText').addEventListener('input', function (e) {
        cfg.bodyTextColor = e.target.value;
        if ($('desBodyTextHex')) $('desBodyTextHex').textContent = e.target.value;
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desAutoContrast').addEventListener('change', function (e) {
        cfg.autoContrast = e.target.checked;
        if (cfg.autoContrast) {
          var autoInk = getAutoContrastInk(cfg.primaryColor || '#081b33');
          cfg.tableHeaderTextColor = autoInk;
          if ($('desThText')) $('desThText').value = autoInk;
          if ($('desThTextHex')) $('desThTextHex').textContent = autoInk;
        }
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desTopRibbon').addEventListener('change', function (e) {
        cfg.topRibbonStyle = e.target.value;
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
    } else if (activeTab === 'typography') {
      var curFont = cfg.fontFamily || 'modern';
      if (curFont === 'editorial' || curFont === 'clean-geometric') curFont = 'geometric';
      if (curFont === 'condensed-pro') curFont = 'technical';
      if (curFont === 'industrial') curFont = 'mono';
      $('desFont').value = curFont;
      $('desFont').addEventListener('change', function (e) { cfg.fontFamily = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShopSize').addEventListener('input', function (e) {
        cfg.shopNameSize = String(e.target.value);
        if ($('desShopSizeVal')) $('desShopSizeVal').textContent = e.target.value + 'px';
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desShopLs').addEventListener('input', function (e) {
        cfg.shopLetterSpacing = String(e.target.value);
        if ($('desShopLsVal')) $('desShopLsVal').textContent = e.target.value + 'px';
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desFontScale').addEventListener('input', function (e) {
        cfg.fontScale = String(e.target.value);
        if ($('desScaleVal')) $('desScaleVal').textContent = Math.round(Number(e.target.value) * 100) + '%';
        saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
      });
      $('desHeaderCaps').addEventListener('change', function (e) { cfg.headerCaps = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desBoldAmounts').addEventListener('change', function (e) { cfg.boldAmounts = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      body.querySelectorAll('#desBodySizeSeg button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          cfg.bodySizePreset = btn.dataset.bsize;
          body.querySelectorAll('#desBodySizeSeg button').forEach(function (x) { x.classList.toggle('active', x === btn); });
          saveCurrentModeCfg(cfg); applyLiveIfVisible(false);
        });
      });
    } else if (activeTab === 'layout') {
      $('desHeaderStyle').value = cfg.headerStyle || 'ribbon';
      $('desHeaderAlign').value = cfg.headerAlign || 'center';
      $('desTableStyle').value = cfg.tableStyle || 'zebra';
      $('desTotalStyle').value = cfg.totalStyle || 'navy';
      $('desDensity').value = cfg.rowDensity || 'normal';
      $('desBorder').value = cfg.borderStyle || 'subtle';
      $('desLogoPos').value = cfg.logoPos || 'center';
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
      if ($('desGstTitle')) $('desGstTitle').addEventListener('input', function (e) { cfg.gstTitleText = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desLogoPos').addEventListener('change', function (e) { cfg.logoPos = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desLogoSize').addEventListener('input', function (e) { cfg.logoSize = String(e.target.value); if ($('desLogoSizeVal')) $('desLogoSizeVal').textContent = e.target.value + 'px'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desMinRows').addEventListener('input', function (e) { cfg.minTableRows = String(e.target.value); if ($('desMinRowsVal')) $('desMinRowsVal').textContent = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desTableStyle').addEventListener('change', function (e) { cfg.tableStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desTotalStyle').addEventListener('change', function (e) { cfg.totalStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desDensity').addEventListener('change', function (e) { cfg.rowDensity = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desBorder').addEventListener('change', function (e) { cfg.borderStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desPaperBg')) $('desPaperBg').addEventListener('change', function (e) { cfg.paperBg = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      if ($('desPageFrame')) $('desPageFrame').addEventListener('change', function (e) { cfg.pageFrame = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desCorner').addEventListener('change', function (e) { cfg.cornerStyle = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desQrSize').addEventListener('input', function (e) { cfg.qrSize = String(e.target.value); if ($('desQrSizeVal')) $('desQrSizeVal').textContent = e.target.value + 'px'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desSigSize').addEventListener('input', function (e) { cfg.sigSize = String(e.target.value); if ($('desSigSizeVal')) $('desSigSizeVal').textContent = e.target.value + 'px'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desSigOff').addEventListener('input', function (e) { var v = Number(e.target.value); cfg.sigOffsetY = String(v); if ($('desSigOffVal')) $('desSigOffVal').textContent = (v > 0 ? '+' : '') + v + 'px'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desFooterGap').addEventListener('input', function (e) { cfg.footerGap = String(e.target.value); if ($('desFooterGapVal')) $('desFooterGapVal').textContent = e.target.value + 'px'; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
    } else {
      if ($('desShowHsn')) $('desShowHsn').addEventListener('change', function (e) { cfg.showHsnSummary = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowBank')) $('desShowBank').addEventListener('change', function (e) { cfg.showBankDetails = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowDecl')) $('desShowDecl').addEventListener('change', function (e) { cfg.showDeclaration = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowUnitCol')) $('desShowUnitCol').addEventListener('change', function (e) { cfg.showUnitCol = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowHsnCol')) $('desShowHsnCol').addEventListener('change', function (e) { cfg.showHsnCol = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      if ($('desShowBrandTag')) $('desShowBrandTag').addEventListener('change', function (e) { cfg.showItemBrandTag = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });

      $('desShowWords').addEventListener('change', function (e) { cfg.showWords = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowSno').addEventListener('change', function (e) { cfg.showSnoCol = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desShowContact').addEventListener('change', function (e) { cfg.showClientContact = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowFooterLine').addEventListener('change', function (e) { cfg.showFooterLine = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowTerms').addEventListener('change', function (e) { cfg.showTerms = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desShowQr').addEventListener('change', function (e) { cfg.showQr = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowSig').addEventListener('change', function (e) { cfg.showSig = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowSub').addEventListener('change', function (e) { cfg.showSub = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });
      $('desShowStamp').addEventListener('change', function (e) { cfg.showStamp = e.target.checked; saveCurrentModeCfg(cfg); applyLiveIfVisible(false); });

      $('desFooterText').addEventListener('input', function (e) { cfg.footerTextOverride = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desTermsNote').addEventListener('input', function (e) { cfg.termsNoteOverride = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desSigLabel').addEventListener('input', function (e) { cfg.signatoryLabelOverride = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desItemColLabel').addEventListener('input', function (e) { cfg.itemColLabel = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });
      $('desBillNoLabel').addEventListener('input', function (e) { cfg.billNoLabel = e.target.value; saveCurrentModeCfg(cfg); applyLiveIfVisible(true); });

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
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      CMS.showToast('Copied ' + modeLabel + ' design to Cash Memo, GST & Quotation');
    });

    $('desResetBtn').addEventListener('click', function () {
      var fresh = Object.assign({}, CMS.DEFAULT_DESIGN, { updatedAt: new Date().toISOString() });
      if (designerMode === 'cash_memo') fresh.minTableRows = '15';
      if (CMS.state.modeDesigns && typeof CMS.state.modeDesigns === 'object') {
        CMS.state.modeDesigns[designerMode] = fresh;
      }
      if (isActiveEditorMode()) CMS.state.designCfg = fresh;
      if (CMS.saveModeDesigns) CMS.saveModeDesigns();
      else CMS.saveDesign();
      applyLiveIfVisible(true);
      renderDrawer();
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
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
