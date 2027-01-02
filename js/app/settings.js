/* ==========================================================================
   CASH MEMO STUDIO v36.0 — SETTINGS, MULTI-FIRM MANAGER, BRANDING & BACKUP
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var activeSeriesMode = 'cash_memo';
  var activeBrandMode = 'cash_memo';
  var MODE_LABELS = { cash_memo: 'Cash Memo', gst: 'GST Invoice', quotation: 'Quotation' };

  function renderFirmsList() {
    var host = $('firmsListHost');
    if (!host || !CMS.firms) return;
    var list = CMS.firms.list();
    host.innerHTML = list.map(function (f) {
      return '<div class="firm-card' + (f.isActive ? ' is-active' : '') + '">' +
        '<div class="firm-card-main">' +
          '<div class="firm-card-title-row">' +
            '<strong>' + CMS.esc(f.name) + '</strong>' +
            (f.isActive ? '<span class="badge badge-primary">Active</span>' : '') +
            (f.isDefault ? '<span class="badge badge-paid">Default</span>' : '') +
          '</div>' +
          '<div class="muted" style="font-size:12px;margin-top:3px">' +
            CMS.esc([f.gstin ? 'GSTIN: ' + f.gstin : 'Unregistered', f.state || '', f.billCount + ' bills', f.partyCount + ' parties'].filter(Boolean).join(' • ')) +
          '</div>' +
        '</div>' +
        '<div class="firm-card-actions">' +
          (!f.isActive ? '<button type="button" class="btn btn-sm btn-primary firm-switch-btn" data-fid="' + CMS.esc(f.firmId) + '">Switch</button>' : '') +
          (!f.isDefault ? '<button type="button" class="btn btn-sm firm-default-btn" data-fid="' + CMS.esc(f.firmId) + '">Set Default</button>' : '') +
          '<button type="button" class="btn btn-sm firm-edit-btn" data-fid="' + CMS.esc(f.firmId) + '">Edit</button>' +
          '<button type="button" class="btn btn-sm firm-backup-btn" data-fid="' + CMS.esc(f.firmId) + '">Backup</button>' +
          (list.length > 1 ? '<button type="button" class="btn btn-sm btn-danger firm-del-btn" data-fid="' + CMS.esc(f.firmId) + '">Delete</button>' : '') +
        '</div>' +
      '</div>';
    }).join('');

    host.querySelectorAll('.firm-switch-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var target = CMS.firms.switchFirm(b.dataset.fid);
        CMS.showToast('Switched to ' + target.name);
        renderFirmsList();
      });
    });
    host.querySelectorAll('.firm-default-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        CMS.firms.setDefaultFirm(b.dataset.fid);
        CMS.showToast('Default startup firm updated');
        renderFirmsList();
      });
    });
    host.querySelectorAll('.firm-edit-btn').forEach(function (b) {
      b.addEventListener('click', function () { openFirmEditorModal(b.dataset.fid); });
    });
    host.querySelectorAll('.firm-backup-btn').forEach(function (b) {
      b.addEventListener('click', function () { downloadFirmBackup(b.dataset.fid); });
    });
    host.querySelectorAll('.firm-del-btn').forEach(function (b) {
      b.addEventListener('click', function () { openDeleteFirmModal(b.dataset.fid); });
    });
  }

  function openFirmEditorModal(editFirmId) {
    var existing = editFirmId ? CMS.firms.getById(editFirmId) : null;
    var isEdit = Boolean(existing);
    if (isEdit) {
      var editBody = '<div class="field" style="margin-bottom:10px"><label for="fmName">Profile Name *</label><input id="fmName" type="text" placeholder="e.g. Primary Profile" value="' + CMS.esc(existing.name) + '"></div>';
      var editFoot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
        '<button type="button" class="btn btn-primary" id="fmSaveBtn">Save Profile Name</button>';
      CMS.openGenericModal('Edit Profile Name', editBody, editFoot, 'modal-sm');
      $('fmSaveBtn').addEventListener('click', function () {
        var name = $('fmName').value.trim();
        if (!name) { CMS.showToast('Profile name is required', 'error'); return; }
        CMS.firms.updateFirmMeta(editFirmId, { name: name, profileNameOnly: true });
        CMS.closeModal('genericModal');
        renderFirmsList();
        if (CMS.renderFirmSwitcher) CMS.renderFirmSwitcher();
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
        CMS.showToast('Profile name updated');
      });
      return;
    }

    var p = {}, g = {};
    var num = p.docNumbering || CMS.DEFAULT_DOC_NUMBERING;
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Profile Name *</label><input id="fmName" type="text" placeholder="e.g. Office Profile" value=""></div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<div class="field"><label>GSTIN (Optional)</label><input id="fmGstin" type="text" style="text-transform:uppercase" placeholder="24ABCDE1234F1Z5" value=""></div>' +
        '<div class="field"><label>State</label><input id="fmState" type="text" value="24 - Gujarat"></div>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<div class="field"><label>Phone Number</label><input id="fmPhone" type="tel" placeholder="9876543210" value=""></div>' +
        '<div class="field"><label>Email</label><input id="fmEmail" type="email" placeholder="billing@firm.com" value=""></div>' +
      '</div>' +
      '<div class="field" style="margin-bottom:10px"><label>Business Address</label><textarea id="fmAddress" rows="2" placeholder="Shop No, Street, City - Pincode"></textarea></div>' +
      '<div class="grid-3" style="margin-bottom:10px">' +
        '<div class="field"><label>Memo Prefix</label><input id="fmMemoPref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.memoPrefix || 'MEMO') + '"></div>' +
        '<div class="field"><label>GST Prefix</label><input id="fmGstPref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.gstPrefix || 'GST') + '"></div>' +
        '<div class="field"><label>Quote Prefix</label><input id="fmQuotePref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.quotePrefix || 'QUO') + '"></div>' +
      '</div>' +
      '<label class="check-label"><input type="checkbox" id="fmSwitchNow" checked> Switch to this profile immediately after creating</label>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="fmSaveBtn">Create Profile</button>';

    CMS.openGenericModal('Create New Profile', body, foot);
    $('fmGstin').addEventListener('input', function () {
      var st = CMS.extractStateFromGstin(this.value);
      if (st) $('fmState').value = st;
    });
    $('fmSaveBtn').addEventListener('click', function () {
      var name = $('fmName').value.trim();
      if (!name) { CMS.showToast('Firm name is required', 'error'); return; }
      var gstin = $('fmGstin').value.trim().toUpperCase();
      if (gstin && !CMS.isValidGstin(gstin)) {
        CMS.showToast('GSTIN format looks invalid (check 15 characters)', 'error');
      }
      var docNumbering = {
        memoPrefix: ($('fmMemoPref').value.trim() || 'MEMO').toUpperCase(),
        gstPrefix: ($('fmGstPref').value.trim() || 'GST').toUpperCase(),
        quotePrefix: ($('fmQuotePref').value.trim() || 'QUO').toUpperCase(),
        startNo: 1,
        padLength: 3
      };
      try {
        if (isEdit) {
          CMS.firms.updateFirmMeta(editFirmId, {
            name: name, gstin: gstin, state: $('fmState').value.trim(),
            phone: $('fmPhone').value.trim(), email: $('fmEmail').value.trim(),
            address: $('fmAddress').value.trim(), docNumbering: docNumbering
          });
          CMS.applyProfileToUI();
          CMS.showToast('Firm details updated');
        } else {
          var created = CMS.firms.createFirm({
            name: name, gstin: gstin, state: $('fmState').value.trim(),
            phone: $('fmPhone').value.trim(), email: $('fmEmail').value.trim(),
            address: $('fmAddress').value.trim(), docNumbering: docNumbering
          });
          if ($('fmSwitchNow') && $('fmSwitchNow').checked) {
            CMS.firms.switchFirm(created.firmId);
          }
          CMS.showToast('Created firm: ' + created.name);
        }
        CMS.closeModal('genericModal');
        renderFirmsList();
        if (CMS.renderFirmSwitcher) CMS.renderFirmSwitcher();
      } catch (err) {
        CMS.showToast(err.message || 'Failed to save firm', 'error');
      }
    });
  }

  function openDeleteFirmModal(firmId) {
    var f = CMS.firms.getById(firmId);
    if (!f) return;
    var body = '<p class="muted" style="margin-bottom:10px">This will permanently delete <strong>' + CMS.esc(f.name) + '</strong> and all of its local invoices, customers, products, Khata records, logo, and settings. Other firms are not affected.</p>' +
      '<div class="field"><label>Type <strong>DELETE</strong> to confirm</label><input id="delFirmConfirmInp" type="text" placeholder="DELETE" style="text-transform:uppercase"></div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-danger" id="delFirmExecBtn" disabled>Delete Profile</button>';
    CMS.openGenericModal('Delete Profile', body, foot, 'modal-sm');
    $('delFirmConfirmInp').addEventListener('input', function () {
      $('delFirmExecBtn').disabled = this.value.trim().toUpperCase() !== 'DELETE';
    });
    $('delFirmExecBtn').addEventListener('click', function () {
      var btn = $('delFirmExecBtn');
      btn.disabled = true;
      try {
        CMS.firms.deleteFirm(firmId, { skipIdbClear: true });
        var cleanup = (CMS.securitySuite && CMS.securitySuite.deleteIdbSnapshotsForFirm)
          ? Promise.resolve(CMS.securitySuite.deleteIdbSnapshotsForFirm(firmId))
          : Promise.resolve(0);
        cleanup.then(function () {
          CMS.closeModal('genericModal');
          renderFirmsList();
          if (CMS.renderFirmSwitcher) CMS.renderFirmSwitcher();
          CMS.showToast('Deleted firm: ' + f.name);
        }).catch(function (err) {
          CMS.closeModal('genericModal');
          renderFirmsList();
          if (CMS.renderFirmSwitcher) CMS.renderFirmSwitcher();
          CMS.showToast('Deleted firm, but failed to clear old IndexedDB snapshots: ' + ((err && err.message) || 'IDB error'), 'error');
        });
      } catch (err) {
        btn.disabled = false;
        CMS.showToast(err.message || 'Could not delete firm', 'error');
      }
    });
  }

  function downloadFirmBackup(firmId) {
    if (CMS.editor) CMS.editor.flushSave();
    var payload = CMS.firms.exportFirmBackup(firmId);
    var safeName = String(payload.firmName || 'Firm').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28) || 'Firm';
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url;
    a.download = 'CashMemo_' + safeName + '_Backup_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    CMS.showToast('Exported JSON backup for ' + payload.firmName + ' (' + payload.recordCounts.memos + ' bills). Use .cmsenc for inventory & accounting.');
  }

  function updateSeriesLivePreview() {
    if (!$('serLivePreview')) return;
    var tempCfg = {
      prefix: ($('serPrefix') ? $('serPrefix').value : 'MEMO').trim().toUpperCase(),
      yearFormat: $('serYearFormat') ? $('serYearFormat').value : 'fy_short',
      separator: $('serSeparator') ? $('serSeparator').value : '/',
      nextNumber: Math.max(1, parseInt($('serNextNumber') ? $('serNextNumber').value : '1', 10) || 1),
      padLength: Math.max(1, Math.min(6, parseInt($('serPadLength') ? $('serPadLength').value : '3', 10) || 3))
    };
    var sample = CMS.editor && CMS.editor.getNextDocNo
      ? CMS.editor.getNextDocNo(activeSeriesMode, tempCfg)
      : (tempCfg.prefix + '-' + String(tempCfg.nextNumber).padStart(tempCfg.padLength, '0'));
    $('serLivePreview').textContent = 'Next: ' + sample;
  }

  function syncSeriesForm() {
    var norm = CMS.normalizeDocNumbering(CMS.state.profile && CMS.state.profile.docNumbering);
    CMS.state.profile.docNumbering = norm;
    var cfg = norm.modes[activeSeriesMode] || norm.modes.cash_memo;
    if ($('docSeriesModeSegment')) {
      $('docSeriesModeSegment').querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('active', b.dataset.smode === activeSeriesMode);
      });
    }
    if ($('serPrefix')) $('serPrefix').value = cfg.prefix || '';
    if ($('serYearFormat')) $('serYearFormat').value = cfg.yearFormat || 'fy_short';
    if ($('serSeparator')) $('serSeparator').value = cfg.separator != null ? cfg.separator : '/';
    if ($('serNextNumber')) $('serNextNumber').value = String(cfg.nextNumber || 1);
    if ($('serPadLength')) $('serPadLength').value = String(cfg.padLength || 3);
    updateSeriesLivePreview();
  }

  function saveSeriesForMode(mode, cfg) {
    var m = (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
    var norm = CMS.normalizeDocNumbering(CMS.state.profile && CMS.state.profile.docNumbering);
    norm.modes[m] = {
      prefix: String(cfg.prefix != null ? cfg.prefix : '').trim().toUpperCase(),
      yearFormat: cfg.yearFormat || 'fy_short',
      separator: cfg.separator != null ? String(cfg.separator) : '/',
      nextNumber: Math.max(1, parseInt(cfg.nextNumber, 10) || 1),
      padLength: Math.max(1, Math.min(6, parseInt(cfg.padLength, 10) || 3))
    };
    norm.memoPrefix = norm.modes.cash_memo.prefix || 'MEMO';
    norm.gstPrefix = norm.modes.gst.prefix || 'GST';
    norm.quotePrefix = norm.modes.quotation.prefix || 'QUO';
    CMS.state.profile.docNumbering = norm;
    CMS.saveProfile();
    syncSeriesForm();
    if (CMS.editor && CMS.editor.refreshDraftDocNo) CMS.editor.refreshDraftDocNo();
    CMS.drive.pushIfConnected();
  }

  function openSeriesQuickModal(mode) {
    var m = (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
    var norm = CMS.normalizeDocNumbering(CMS.state.profile && CMS.state.profile.docNumbering);
    var cfg = norm.modes[m];
    var body =
      '<div class="totals-summary-box" style="margin-bottom:12px"><div class="totals-row"><span>Active Firm</span><strong>' + CMS.esc(CMS.state.profile.shopName || 'Business') + '</strong></div>' +
      '<div class="totals-row"><span>Next Preview</span><strong class="mono" id="qmSerPreview"></strong></div></div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<div class="field"><label>Prefix</label><input id="qmSerPrefix" type="text" style="text-transform:uppercase" value="' + CMS.esc(cfg.prefix || '') + '"></div>' +
        '<div class="field"><label>Year / Indian FY</label><select id="qmSerFy">' +
          '<option value="fy_short">Indian FY (26-27)</option>' +
          '<option value="fy_long">Indian FY Full (2026-27)</option>' +
          '<option value="cal_year">Calendar Year (2026)</option>' +
          '<option value="none">No Year (Custom)</option>' +
        '</select></div>' +
      '</div>' +
      '<div class="grid-3">' +
        '<div class="field"><label>Separator</label><select id="qmSerSep"><option value="-">Hyphen (-)</option><option value="/">Slash (/)</option><option value="_">Underscore (_)</option><option value="">None</option></select></div>' +
        '<div class="field"><label>Next Number</label><input id="qmSerNext" type="number" min="1" step="1" value="' + CMS.esc(cfg.nextNumber || 1) + '"></div>' +
        '<div class="field"><label>Digits</label><select id="qmSerPad"><option value="1">1 (1)</option><option value="2">2 (01)</option><option value="3">3 (001)</option><option value="4">4 (0001)</option><option value="5">5 (00001)</option></select></div>' +
      '</div>';
    var foot = '<button type="button" class="btn" id="qmSerResetBtn">Reset to 1</button>' +
      '<button type="button" class="btn btn-primary" id="qmSerSaveBtn">Save Series</button>';
    CMS.openGenericModal((MODE_LABELS[m] || 'Bill') + ' Series Settings', body, foot, 'modal-sm');
    $('qmSerFy').value = cfg.yearFormat || 'fy_short';
    $('qmSerSep').value = cfg.separator != null ? cfg.separator : '/';
    $('qmSerPad').value = String(cfg.padLength || 3);

    function drawPrev() {
      var temp = {
        prefix: $('qmSerPrefix').value.trim().toUpperCase(),
        yearFormat: $('qmSerFy').value,
        separator: $('qmSerSep').value,
        nextNumber: Math.max(1, parseInt($('qmSerNext').value, 10) || 1),
        padLength: Math.max(1, Math.min(6, parseInt($('qmSerPad').value, 10) || 3))
      };
      $('qmSerPreview').textContent = CMS.editor.getNextDocNo(m, temp);
    }
    ['qmSerPrefix', 'qmSerFy', 'qmSerSep', 'qmSerNext', 'qmSerPad'].forEach(function (id) {
      $(id).addEventListener('input', drawPrev);
      $(id).addEventListener('change', drawPrev);
    });
    drawPrev();
    $('qmSerResetBtn').addEventListener('click', function () { $('qmSerNext').value = '1'; drawPrev(); });
    $('qmSerSaveBtn').addEventListener('click', function () {
      saveSeriesForMode(m, {
        prefix: $('qmSerPrefix').value,
        yearFormat: $('qmSerFy').value,
        separator: $('qmSerSep').value,
        nextNumber: $('qmSerNext').value,
        padLength: $('qmSerPad').value
      });
      CMS.closeModal('genericModal');
      CMS.showToast((MODE_LABELS[m] || 'Bill') + ' series updated');
    });
  }

  function syncBrandingForm() {
    var mb = CMS.getModeBranding ? CMS.getModeBranding(activeBrandMode) : { showLogo: true, logo: '', showQr: true, customQr: '', upiId: '', showSig: true, signature: '' };
    var lbl = MODE_LABELS[activeBrandMode] || 'Cash Memo';
    if ($('brandModeSegment')) {
      $('brandModeSegment').querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('active', b.dataset.bmode === activeBrandMode);
      });
    }
    if ($('brandActiveModeBadge')) $('brandActiveModeBadge').textContent = lbl;
    if ($('logoUploadLabel')) $('logoUploadLabel').textContent = 'Upload Logo for ' + lbl;
    if ($('brandModeUpiLabel')) $('brandModeUpiLabel').textContent = 'UPI ID for ' + lbl + ' (Auto QR)';
    if ($('sigUploadLabel')) $('sigUploadLabel').textContent = 'Upload Signature for ' + lbl;

    if ($('brandShowLogo')) $('brandShowLogo').checked = Boolean(mb.showLogo);
    if ($('brandShowQr')) $('brandShowQr').checked = Boolean(mb.showQr);
    if ($('brandShowSig')) $('brandShowSig').checked = Boolean(mb.showSig);
    if ($('brandModeUpi')) $('brandModeUpi').value = mb.upiId || '';

    if ($('clearLogoBtn')) $('clearLogoBtn').hidden = !mb.logo;
    if ($('clearQrBtn')) $('clearQrBtn').hidden = !mb.customQr;
    if ($('clearSigBtn')) $('clearSigBtn').hidden = !mb.signature;

    if ($('settingsLogoPreview')) {
      $('settingsLogoPreview').innerHTML = CMS.isSafeImageDataUrl(mb.logo)
        ? '<img src="' + mb.logo + '" style="max-height:66px;max-width:100%;object-fit:contain" alt="Logo">'
        : '<span class="muted">No logo uploaded for ' + CMS.esc(lbl) + '</span>';
    }
    if ($('settingsQrPreview')) {
      $('settingsQrPreview').innerHTML = CMS.isSafeImageDataUrl(mb.customQr)
        ? '<img src="' + mb.customQr + '" style="max-height:66px;max-width:100%;object-fit:contain" alt="Custom QR">'
        : '<span class="muted">' + (mb.upiId ? 'Auto UPI QR: ' + CMS.esc(mb.upiId) : 'No custom QR or UPI ID set for ' + CMS.esc(lbl)) + '</span>';
    }
    if ($('settingsSigPreview')) {
      $('settingsSigPreview').innerHTML = CMS.isSafeImageDataUrl(mb.signature)
        ? '<img src="' + mb.signature + '" style="max-height:66px;max-width:100%" alt="Signature">'
        : '<span class="muted">No signature uploaded for ' + CMS.esc(lbl) + '</span>';
    }
  }

  function syncForms() {
    var p = CMS.state.profile, g = CMS.state.gstCfg;
    var num = p.docNumbering || CMS.DEFAULT_DOC_NUMBERING;
    $('setShopName').value = p.shopName || '';
    $('setShopSub').value = p.shopSub || '';
    if ($('setShopPhone')) $('setShopPhone').value = p.phone || '';
    if ($('setShopEmail')) $('setShopEmail').value = p.email || '';
    $('setDocTitle').value = p.docTitle || 'CASH MEMO';
    $('setUpiId').value = p.upiId || '';
    $('setAccountName').value = p.accountName || '';
    $('setItemPrefix').value = p.itemPrefix || '';
    $('setSignSub').value = p.signSub || '';
    $('setFooterText').value = p.footerText || '';
    syncSeriesForm();

    $('gsSupplierName').value = g.supplierName || '';
    $('gsSupplierGstin').value = g.supplierGstin || '';
    $('gsSupplierState').value = g.supplierState || '24 - Gujarat';
    $('gsSupplierPan').value = g.supplierPan || '';
    $('gsDefaultHsn').value = g.defaultHsn || '';
    $('gsDefaultUnit').value = g.defaultUnit || 'PCS';
    $('gsSupplierAddr').value = g.supplierAddr || '';
    $('gsBankName').value = g.bankName || '';
    $('gsBankBranch').value = g.bankBranch || '';
    $('gsBankAc').value = g.bankAcNo || '';
    $('gsBankIfsc').value = g.bankIfsc || '';
    if ($('gsGstUpiId')) $('gsGstUpiId').value = g.gstUpiId || '';
    $('gsCreditDays').value = g.creditDays || '0';
    $('gsPayTerms').value = g.paymentTerms || '';
    $('gsTermsText').value = g.termsText || '';

    var qm = CMS.state.quoteMeta || {};
    if ($('setQuoteValidity')) $('setQuoteValidity').value = qm.validityDays || '15 Days';
    if ($('setQuoteNote')) $('setQuoteNote').value = qm.quoteNote || '';
    if ($('setQuoteTerms')) $('setQuoteTerms').value = CMS.state.termsNote || '';
    if ($('lockQrAmount')) {
      $('lockQrAmount').checked = Boolean(CMS.state.qrLockDefault);
      if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !CMS.state.qrLockDefault;
    }

    syncBrandingForm();
    renderFirmsList();
  }

  function init() {
    $('settingsTabs').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.stab;
        $('settingsTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.settings-panel').forEach(function (p) { p.hidden = p.id !== ('stab_' + key); });
        if (key === 'firms') renderFirmsList();
        else if (key === 'numbering') syncSeriesForm();
        else if (key === 'branding') syncBrandingForm();
      });
    });

    if ($('bizDetailsTabSegment')) {
      $('bizDetailsTabSegment').querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var btab = btn.dataset.btab;
          $('bizDetailsTabSegment').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
          document.querySelectorAll('.biz-subpanel').forEach(function (sp) { sp.hidden = sp.id !== ('bizTab_' + btab); });
        });
      });
    }

    if ($('addNewFirmBtn')) {
      $('addNewFirmBtn').addEventListener('click', function () { openFirmEditorModal(''); });
    }

    $('saveBusinessProfileBtn').addEventListener('click', function () {
      var shop = $('setShopName').value.trim();
      if (!shop) { CMS.showToast('Shop name is required', 'error'); return; }
      var p = CMS.state.profile;
      p.shopName = shop;
      p.shopSub = $('setShopSub').value.trim();
      if ($('setShopPhone')) p.phone = $('setShopPhone').value.trim();
      if ($('setShopEmail')) p.email = $('setShopEmail').value.trim();
      p.docTitle = $('setDocTitle').value.trim() || 'CASH MEMO';
      p.upiId = $('setUpiId').value.trim();
      p.accountName = $('setAccountName').value.trim();
      p.itemPrefix = $('setItemPrefix').value.trim();
      p.signSub = $('setSignSub').value.trim() || ('For, ' + shop);
      p.footerText = $('setFooterText').value.trim() || 'Thank you for your business!';
      p.docNumbering = CMS.normalizeDocNumbering(p.docNumbering);
      if (CMS.getModeBranding) {
        CMS.getModeBranding('cash_memo').upiId = p.upiId;
        CMS.saveModeBranding();
      }
      CMS.saveProfile();
      CMS.applyProfileToUI();
      CMS.editor.renderPreview(false);
      CMS.drive.pushIfConnected();
      CMS.showToast('Business profile saved');
    });

    $('saveGstConfigBtn').addEventListener('click', function () {
      var g = CMS.state.gstCfg;
      g.supplierName = $('gsSupplierName').value.trim();
      var supGstin = $('gsSupplierGstin').value.trim().toUpperCase();
      if (supGstin && !CMS.isValidGstin(supGstin)) {
        CMS.showToast('Supplier GSTIN format looks invalid (check 15 characters)', 'error');
      }
      g.supplierGstin = supGstin;
      g.supplierState = $('gsSupplierState').value.trim() || CMS.extractStateFromGstin(supGstin) || '24 - Gujarat';
      g.supplierPan = $('gsSupplierPan').value.trim().toUpperCase() || CMS.extractPanFromGstin(supGstin);
      g.defaultHsn = $('gsDefaultHsn').value.trim();
      g.defaultUnit = ($('gsDefaultUnit').value.trim() || 'PCS').toUpperCase();
      g.supplierAddr = $('gsSupplierAddr').value.trim();
      g.bankName = $('gsBankName').value.trim();
      g.bankBranch = $('gsBankBranch').value.trim();
      g.bankAcNo = $('gsBankAc').value.trim();
      g.bankIfsc = $('gsBankIfsc').value.trim().toUpperCase();
      if ($('gsGstUpiId')) {
        g.gstUpiId = $('gsGstUpiId').value.trim();
        if (CMS.getModeBranding) {
          CMS.getModeBranding('gst').upiId = g.gstUpiId;
          CMS.saveModeBranding();
        }
      }
      g.creditDays = $('gsCreditDays').value.trim();
      g.paymentTerms = $('gsPayTerms').value.trim();
      g.termsText = $('gsTermsText').value;
      CMS.saveGstCfg();
      CMS.editor.renderPreview(false);
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      CMS.showToast('GST & Bank settings saved');
    });

    if ($('saveQuoteSettingsBtn')) {
      $('saveQuoteSettingsBtn').addEventListener('click', function () {
        var qm = CMS.state.quoteMeta || {};
        qm.validityDays = ($('setQuoteValidity') ? $('setQuoteValidity').value : '').trim() || '15 Days';
        qm.quoteNote = ($('setQuoteNote') ? $('setQuoteNote').value : '').trim();
        qm.updatedAt = new Date().toISOString();
        CMS.state.quoteMeta = qm;
        if ($('setQuoteTerms')) {
          if (CMS.saveTermsNote) CMS.saveTermsNote($('setQuoteTerms').value);
          else {
            CMS.state.termsNote = $('setQuoteTerms').value;
            CMS.state.termsNoteUpdatedAt = new Date().toISOString();
            CMS.safeSetItem(CMS.firmKey(CMS.state.activeFirmId, 'termsNote'), CMS.state.termsNote);
          }
        }
        CMS.saveGstCfg();
        if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
        CMS.showToast('Quotation settings saved');
      });
    }

    $('settingsConnectDriveBtn').addEventListener('click', function () {
      CMS.drive.connectAndSync(false).then(function () { CMS.showToast('Google Drive connected & synced for ' + CMS.state.profile.shopName); })
        .catch(function (e) { CMS.showToast(e.message || 'Drive connection failed', 'error'); });
    });
    $('settingsSwitchDriveBtn').addEventListener('click', function () {
      if (!confirm('Switch Google Drive account for this firm?')) return;
      CMS.drive.signOut();
      CMS.drive.connectAndSync(true).then(function () { CMS.showToast('Switched Google Drive account'); })
        .catch(function (e) { CMS.showToast(e.message || 'Switch cancelled', 'error'); });
    });
    $('syncDriveNowBtn').addEventListener('click', function () {
      CMS.editor.flushSave();
      var counts = (CMS.drive.getRowCounts) ? CMS.drive.getRowCounts() : { localActiveRows: Object.keys(CMS.state.memos || {}).length };
      if (counts.localActiveRows === 0 && typeof CMS.drive.pullFromDrive === 'function') {
        CMS.drive.pullFromDrive(false).then(function (r) {
          var pulledCount = (r && typeof r.rowCount === 'number') ? r.rowCount : Object.keys(CMS.state.memos || {}).length;
          if (pulledCount > 0) {
            CMS.showToast('Restored ' + pulledCount + ' bill(s) from Drive (' + (CMS.state.profile.shopName || 'Active Firm') + ')');
            return;
          }
          return CMS.drive.connectAndSync(false).then(function () {
            CMS.showToast('Synced ' + CMS.state.profile.shopName + ' to Drive');
          });
        }).catch(function (e) { CMS.showToast((e && e.message) || 'Sync failed', 'error'); });
        return;
      }
      CMS.drive.connectAndSync(false).then(function () { CMS.showToast('Synced ' + CMS.state.profile.shopName + ' to Drive'); })
        .catch(function (e) { CMS.showToast(e.message || 'Sync failed', 'error'); });
    });
    if ($('pullDriveNowBtn')) {
      $('pullDriveNowBtn').addEventListener('click', function () {
        CMS.editor.flushSave();
        if (typeof CMS.drive.pullFromDrive !== 'function') return;
        CMS.drive.pullFromDrive(false).then(function (r) {
          var n = (r && typeof r.rowCount === 'number') ? r.rowCount : Object.keys(CMS.state.memos || {}).length;
          var d = r && r.diag;
          var detail = d
            ? ' • Merged ' + d.mergedCount + ' into ' + d.activeFirmId + ' (local: ' + d.totalLocalMemos + ', remote firms: ' + ((d.remoteMemoFirmIds && d.remoteMemoFirmIds.length) ? d.remoteMemoFirmIds.join(',') : 'none') + ')'
            : '';
          CMS.showToast('Pulled ' + n + ' row(s) from Drive' + detail);
        }).catch(function (e) {
          CMS.showToast((e && e.message) || 'Pull from Drive failed', 'error');
        });
      });
    }

    // Firm-Wise JSON Backup & Validated Restore
    $('exportBackupBtn').addEventListener('click', function () {
      downloadFirmBackup(CMS.state.activeFirmId);
    });
    $('importBackupBtn').addEventListener('click', function () { $('importBackupInput').click(); });
    $('importBackupInput').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var parsed = JSON.parse(r.result);
          var info = CMS.firms.validateFirmBackup(parsed);
          if (!info.valid) throw new Error(info.error);

          var activeFirm = CMS.firms.getActive();
          if (info.isMultiFirmBackup && info.firmId !== CMS.state.activeFirmId) {
            var matchingFirm = CMS.firms.getById(info.firmId);
            var body = '<p style="margin-bottom:10px">This backup belongs to <strong>' + CMS.esc(info.firmName) + '</strong> (' + info.memoCount + ' bills, ' + info.partyCount + ' parties, ' + info.catalogCount + ' items), but your active firm is <strong>' + CMS.esc(activeFirm.name) + '</strong>.</p>' +
              '<p class="muted" style="font-size:12.5px">To prevent accidental data mixing, choose how you want to restore it:</p>';
            var foot =
              (matchingFirm ? '<button type="button" class="btn btn-primary" id="impMatchFirmBtn">Restore into ' + CMS.esc(matchingFirm.name) + '</button>' : '') +
              '<button type="button" class="btn btn-primary" id="impNewFirmBtn">Import as New Firm</button>' +
              '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>';
            CMS.openGenericModal('Firm Backup Mismatch Guard', body, foot);
            if ($('impMatchFirmBtn')) {
              $('impMatchFirmBtn').addEventListener('click', function () {
                var res = CMS.firms.importFirmBackup(parsed, { targetFirmId: matchingFirm.firmId, switchToTarget: true });
                CMS.closeModal('genericModal');
                CMS.showToast('Restored ' + res.count + ' bills into ' + matchingFirm.name);
              });
            }
            $('impNewFirmBtn').addEventListener('click', function () {
              var res = CMS.firms.importFirmBackup(parsed, { createNewFirm: true, switchToTarget: true });
              CMS.closeModal('genericModal');
              CMS.showToast('Created new firm & restored ' + res.count + ' bills');
            });
          } else {
            var res = CMS.firms.importFirmBackup(parsed, { targetFirmId: CMS.state.activeFirmId, switchToTarget: true });
            CMS.showToast('Restored ' + res.count + ' bills & settings into ' + activeFirm.name);
          }
        } catch (err) {
          CMS.showToast((err && err.message) || 'Invalid JSON backup file (existing data preserved)', 'error');
        } finally {
          $('importBackupInput').value = '';
        }
      };
      r.readAsText(f);
    });

    // Per-Firm, Per-Mode Indian FY Document Series Controls
    if ($('docSeriesModeSegment')) {
      $('docSeriesModeSegment').querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeSeriesMode = btn.dataset.smode;
          syncSeriesForm();
        });
      });
    }
    ['serPrefix', 'serYearFormat', 'serSeparator', 'serNextNumber', 'serPadLength'].forEach(function (id) {
      if ($(id)) {
        $(id).addEventListener('input', updateSeriesLivePreview);
        $(id).addEventListener('change', updateSeriesLivePreview);
      }
    });
    if ($('saveDocSeriesBtn')) {
      $('saveDocSeriesBtn').addEventListener('click', function () {
        saveSeriesForMode(activeSeriesMode, {
          prefix: $('serPrefix').value,
          yearFormat: $('serYearFormat').value,
          separator: $('serSeparator').value,
          nextNumber: $('serNextNumber').value,
          padLength: $('serPadLength').value
        });
        CMS.showToast((MODE_LABELS[activeSeriesMode] || 'Mode') + ' numbering series saved for ' + CMS.state.profile.shopName);
      });
    }
    if ($('resetSeriesOneBtn')) {
      $('resetSeriesOneBtn').addEventListener('click', function () {
        if ($('serNextNumber')) $('serNextNumber').value = '1';
        updateSeriesLivePreview();
      });
    }

    // Per-Firm, Per-Mode Logo, QR & Signature Controls (Cash Memo / GST / Quotation)
    if ($('brandModeSegment')) {
      $('brandModeSegment').querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeBrandMode = btn.dataset.bmode;
          syncBrandingForm();
        });
      });
    }
    if ($('brandShowLogo')) {
      $('brandShowLogo').addEventListener('change', function () {
        CMS.getModeBranding(activeBrandMode).showLogo = Boolean(this.checked);
        CMS.saveModeBranding();
        CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      });
    }
    if ($('brandShowQr')) {
      $('brandShowQr').addEventListener('change', function () {
        CMS.getModeBranding(activeBrandMode).showQr = Boolean(this.checked);
        CMS.saveModeBranding();
        CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      });
    }
    if ($('brandShowSig')) {
      $('brandShowSig').addEventListener('change', function () {
        CMS.getModeBranding(activeBrandMode).showSig = Boolean(this.checked);
        CMS.saveModeBranding();
        CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      });
    }
    var _brandUpiSyncTimer = null;
    if ($('brandModeUpi')) {
      $('brandModeUpi').addEventListener('input', function () {
        var val = this.value.trim();
        CMS.getModeBranding(activeBrandMode).upiId = val;
        if (activeBrandMode === 'cash_memo') {
          CMS.state.profile.upiId = val;
          if ($('setUpiId')) $('setUpiId').value = val;
          CMS.saveProfile();
        } else if (activeBrandMode === 'gst') {
          CMS.state.gstCfg.gstUpiId = val;
          if ($('gsGstUpiId')) $('gsGstUpiId').value = val;
          CMS.saveGstCfg();
        }
        CMS.saveModeBranding();
        syncBrandingForm();
        CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) {
          clearTimeout(_brandUpiSyncTimer);
          _brandUpiSyncTimer = setTimeout(function () { CMS.drive.pushIfConnected(); }, 900);
        }
      });
    }
    if ($('logoUpload')) {
      $('logoUpload').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function () {
          CMS.compressImageDataUrl(r.result, 360, 180, false).then(function (opt) {
            CMS.getModeBranding(activeBrandMode).logo = opt;
            CMS.getModeBranding(activeBrandMode).showLogo = true;
            CMS.saveModeBranding();
            if (activeBrandMode === 'cash_memo') CMS.saveLogo(opt);
            $('logoUpload').value = '';
            syncBrandingForm(); CMS.editor.renderPreview(false);
            if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
            CMS.showToast('Logo saved for ' + MODE_LABELS[activeBrandMode]);
          });
        };
        r.readAsDataURL(f);
      });
    }
    if ($('clearLogoBtn')) {
      $('clearLogoBtn').addEventListener('click', function () {
        CMS.getModeBranding(activeBrandMode).logo = '';
        CMS.saveModeBranding();
        if (activeBrandMode === 'cash_memo') CMS.saveLogo('');
        if ($('logoUpload')) $('logoUpload').value = '';
        syncBrandingForm(); CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
        CMS.showToast('Logo removed for ' + MODE_LABELS[activeBrandMode]);
      });
    }
    if ($('copyLogoAllModesBtn')) {
      $('copyLogoAllModesBtn').addEventListener('click', function () {
        var src = CMS.getModeBranding(activeBrandMode).logo || '';
        ['cash_memo', 'gst', 'quotation'].forEach(function (m) { CMS.getModeBranding(m).logo = src; });
        CMS.saveModeBranding();
        CMS.saveLogo(src);
        syncBrandingForm(); CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
        CMS.showToast('Logo applied to Cash Memo, GST & Quotation');
      });
    }

    $('qrUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 360, 360, false).then(function (opt) {
          CMS.getModeBranding(activeBrandMode).customQr = opt;
          CMS.getModeBranding(activeBrandMode).showQr = true;
          CMS.saveModeBranding();
          if (activeBrandMode === 'cash_memo') CMS.saveCustomQr(opt);
          $('qrUpload').value = '';
          syncBrandingForm(); CMS.editor.renderPreview(false);
          if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
          CMS.showToast('Custom QR saved for ' + MODE_LABELS[activeBrandMode]);
        });
      };
      r.readAsDataURL(f);
    });
    $('clearQrBtn').addEventListener('click', function () {
      CMS.getModeBranding(activeBrandMode).customQr = '';
      CMS.saveModeBranding();
      if (activeBrandMode === 'cash_memo') CMS.saveCustomQr('');
      $('qrUpload').value = '';
      syncBrandingForm(); CMS.editor.renderPreview(false);
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      CMS.showToast('Custom QR removed for ' + MODE_LABELS[activeBrandMode]);
    });

    $('signatureUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 520, 210, true).then(function (opt) {
          CMS.getModeBranding(activeBrandMode).signature = opt;
          CMS.getModeBranding(activeBrandMode).showSig = true;
          CMS.saveModeBranding();
          if (activeBrandMode === 'cash_memo') CMS.saveSignature(opt);
          $('signatureUpload').value = '';
          syncBrandingForm(); CMS.editor.renderPreview(false);
          if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
          CMS.showToast('Signature saved for ' + MODE_LABELS[activeBrandMode]);
        });
      };
      r.readAsDataURL(f);
    });
    $('clearSigBtn').addEventListener('click', function () {
      CMS.getModeBranding(activeBrandMode).signature = '';
      CMS.saveModeBranding();
      if (activeBrandMode === 'cash_memo') CMS.saveSignature('');
      $('signatureUpload').value = '';
      syncBrandingForm(); CMS.editor.renderPreview(false);
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      CMS.showToast('Signature removed for ' + MODE_LABELS[activeBrandMode]);
    });
    if ($('copySigAllModesBtn')) {
      $('copySigAllModesBtn').addEventListener('click', function () {
        var src = CMS.getModeBranding(activeBrandMode).signature || '';
        ['cash_memo', 'gst', 'quotation'].forEach(function (m) { CMS.getModeBranding(m).signature = src; });
        CMS.saveModeBranding();
        CMS.saveSignature(src);
        syncBrandingForm(); CMS.editor.renderPreview(false);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
        CMS.showToast('Signature applied to Cash Memo, GST & Quotation');
      });
    }

    // Account Controls (Firm-Scoped Reset, Global Wipe)
    $('resetDemoMemosBtn').addEventListener('click', function () {
      var fname = CMS.state.profile.shopName || 'this firm';
      if (!confirm('Clear all bills, catalog, and parties for "' + fname + '"? Other firms and your profile remain safe.')) return;
      CMS.state.memos = {}; CMS.state.catalog = {}; CMS.state.parties = {}; CMS.state.deletedTombstones = {};
      CMS.saveMemos(); CMS.saveCatalog(); CMS.saveParties();
      CMS.catalog.render(); CMS.khata.render(); CMS.refreshDashboard(); CMS.editor.onFirmSwitch();
      CMS.showToast('Cleared bills & catalog for ' + fname);
    });
    $('signOutDriveBtn').addEventListener('click', function () {
      if (!confirm('Sign out of Google Drive for this firm? Local bills remain safe.')) return;
      CMS.drive.signOut();
      CMS.showToast('Signed out of Google Drive');
    });
    $('openWipeDataBtn').addEventListener('click', function () {
      var body = '<p class="muted" style="margin-bottom:10px">This permanently deletes ALL firms, local bills, profiles, logos, signatures, and connected Drive database links.</p>' +
        '<div class="field"><label>Type <strong>DELETE</strong> to confirm</label><input id="wipeConfirmInp" type="text" placeholder="DELETE" style="text-transform:uppercase"></div>';
      var foot = '<button type="button" class="btn btn-danger" id="wipeExecuteBtn" disabled>Delete Everything</button>';
      CMS.openGenericModal('Permanent Data Wipe (All Firms)', body, foot, 'modal-sm');
      $('wipeConfirmInp').addEventListener('input', function () {
        $('wipeExecuteBtn').disabled = this.value.trim().toUpperCase() !== 'DELETE';
      });
      $('wipeExecuteBtn').addEventListener('click', function () {
        if (CMS.state && CMS.state.__restoreInProgress) {
          CMS.showToast('Cannot wipe data while a backup restore is in progress.', 'error');
          return;
        }
        var btn = $('wipeExecuteBtn');
        btn.disabled = true;
        CMS.drive.deleteSpreadsheetIfPossible({ confirmed: true }).finally(function () {
          if (CMS.state && CMS.state.__restoreInProgress) {
            btn.disabled = false;
            CMS.showToast('Global wipe aborted because a restore is in progress.', 'error');
            return;
          }
          CMS.drive.signOut();
          var idbClear = (CMS.securitySuite && CMS.securitySuite.deleteAllIdbSnapshots)
            ? Promise.resolve(CMS.securitySuite.deleteAllIdbSnapshots()).catch(function () {})
            : Promise.resolve();
          idbClear.finally(function () {
            if (CMS.state && CMS.state.__restoreInProgress) {
              btn.disabled = false;
              CMS.showToast('Global wipe aborted because a restore is in progress.', 'error');
              return;
            }
            CMS.firms.wipeAllFirmsData({ skipIdbClear: true });
            sessionStorage.clear();
            window.location.reload();
          });
        });
      });
    });

    syncForms();
  }

  CMS.settings = { init: init, syncForms: syncForms, renderFirmsList: renderFirmsList, openFirmEditorModal: openFirmEditorModal, openSeriesQuickModal: openSeriesQuickModal };
})();
