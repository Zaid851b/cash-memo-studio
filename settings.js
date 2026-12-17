/* ==========================================================================
   CASH MEMO STUDIO v36.0 — SETTINGS, MULTI-FIRM MANAGER, BRANDING & BACKUP
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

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
    var p = {}, g = {};
    if (isEdit) {
      var exp = CMS.firms.exportFirmBackup(editFirmId);
      p = exp.profile || {};
      g = exp.gstCfg || {};
    }
    var num = p.docNumbering || CMS.DEFAULT_DOC_NUMBERING;
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Firm / Business Name *</label><input id="fmName" type="text" placeholder="e.g. ABC Traders" value="' + CMS.esc(isEdit ? existing.name : '') + '"></div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<div class="field"><label>GSTIN (Optional)</label><input id="fmGstin" type="text" style="text-transform:uppercase" placeholder="24ABCDE1234F1Z5" value="' + CMS.esc(g.supplierGstin || '') + '"></div>' +
        '<div class="field"><label>State</label><input id="fmState" type="text" value="' + CMS.esc(g.supplierState || '24 - Gujarat') + '"></div>' +
      '</div>' +
      '<div class="grid-2" style="margin-bottom:10px">' +
        '<div class="field"><label>Phone Number</label><input id="fmPhone" type="tel" placeholder="9876543210" value="' + CMS.esc(p.phone || '') + '"></div>' +
        '<div class="field"><label>Email</label><input id="fmEmail" type="email" placeholder="billing@firm.com" value="' + CMS.esc(p.email || '') + '"></div>' +
      '</div>' +
      '<div class="field" style="margin-bottom:10px"><label>Business Address</label><textarea id="fmAddress" rows="2" placeholder="Shop No, Street, City - Pincode">' + CMS.esc(p.address || g.supplierAddr || '') + '</textarea></div>' +
      '<div class="grid-3" style="margin-bottom:10px">' +
        '<div class="field"><label>Memo Prefix</label><input id="fmMemoPref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.memoPrefix || 'MEMO') + '"></div>' +
        '<div class="field"><label>GST Prefix</label><input id="fmGstPref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.gstPrefix || 'GST') + '"></div>' +
        '<div class="field"><label>Quote Prefix</label><input id="fmQuotePref" type="text" style="text-transform:uppercase" value="' + CMS.esc(num.quotePrefix || 'QUO') + '"></div>' +
      '</div>' +
      (!isEdit ? '<label class="check-label"><input type="checkbox" id="fmSwitchNow" checked> Switch to this firm immediately after creating</label>' : '');
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="fmSaveBtn">' + (isEdit ? 'Save Firm Changes' : 'Create Firm') + '</button>';

    CMS.openGenericModal(isEdit ? ('Edit Firm — ' + existing.name) : 'Create New Firm', body, foot);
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
      '<button type="button" class="btn btn-danger" id="delFirmExecBtn" disabled>Delete Firm</button>';
    CMS.openGenericModal('Delete Firm', body, foot, 'modal-sm');
    $('delFirmConfirmInp').addEventListener('input', function () {
      $('delFirmExecBtn').disabled = this.value.trim().toUpperCase() !== 'DELETE';
    });
    $('delFirmExecBtn').addEventListener('click', function () {
      try {
        CMS.firms.deleteFirm(firmId);
        CMS.closeModal('genericModal');
        renderFirmsList();
        if (CMS.renderFirmSwitcher) CMS.renderFirmSwitcher();
        CMS.showToast('Deleted firm: ' + f.name);
      } catch (err) {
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
    CMS.showToast('Exported backup for ' + payload.firmName + ' (' + payload.recordCounts.memos + ' bills)');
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
    if ($('setMemoPrefix')) $('setMemoPrefix').value = num.memoPrefix || 'MEMO';
    if ($('setGstPrefix')) $('setGstPrefix').value = num.gstPrefix || 'GST';
    if ($('setQuotePrefix')) $('setQuotePrefix').value = num.quotePrefix || 'QUO';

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

    $('clearQrBtn').hidden = !CMS.state.customQr;
    $('clearSigBtn').hidden = !CMS.state.signature;
    if ($('clearLogoBtn')) $('clearLogoBtn').hidden = !CMS.state.logo;
    if ($('settingsLogoPreview')) {
      $('settingsLogoPreview').innerHTML = CMS.isSafeImageDataUrl(CMS.state.logo)
        ? '<img src="' + CMS.state.logo + '" style="max-height:66px;max-width:100%;object-fit:contain" alt="Business Logo">'
        : '<span class="muted">No business logo uploaded</span>';
    }
    $('settingsSigPreview').innerHTML = CMS.isSafeImageDataUrl(CMS.state.signature)
      ? '<img src="' + CMS.state.signature + '" style="max-height:66px;max-width:100%" alt="Signature">'
      : '<span class="muted">No signature uploaded</span>';
    renderFirmsList();
  }

  function init() {
    $('settingsTabs').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.stab;
        $('settingsTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.settings-panel').forEach(function (p) { p.hidden = p.id !== ('stab_' + key); });
        if (key === 'firms') renderFirmsList();
      });
    });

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
      p.docNumbering = {
        memoPrefix: (($('setMemoPrefix') && $('setMemoPrefix').value.trim()) || 'MEMO').toUpperCase(),
        gstPrefix: (($('setGstPrefix') && $('setGstPrefix').value.trim()) || 'GST').toUpperCase(),
        quotePrefix: (($('setQuotePrefix') && $('setQuotePrefix').value.trim()) || 'QUO').toUpperCase(),
        startNo: 1,
        padLength: 3
      };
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
      if ($('gsGstUpiId')) g.gstUpiId = $('gsGstUpiId').value.trim();
      g.creditDays = $('gsCreditDays').value.trim();
      g.paymentTerms = $('gsPayTerms').value.trim();
      g.termsText = $('gsTermsText').value;
      CMS.saveGstCfg();
      CMS.editor.renderPreview(false);
      CMS.showToast('GST & Bank settings saved');
    });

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
      CMS.drive.connectAndSync(true).then(function () { CMS.showToast('Synced ' + CMS.state.profile.shopName + ' to Drive'); })
        .catch(function (e) { CMS.showToast(e.message || 'Sync failed', 'error'); });
    });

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

    // Business Logo, Custom QR & Signature Upload (Firm-Scoped)
    if ($('logoUpload')) {
      $('logoUpload').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function () {
          CMS.compressImageDataUrl(r.result, 360, 180, false).then(function (opt) {
            CMS.saveLogo(opt);
            syncForms(); CMS.editor.renderPreview(false);
            CMS.showToast('Business logo saved for ' + CMS.state.profile.shopName);
          });
        };
        r.readAsDataURL(f);
      });
    }
    if ($('clearLogoBtn')) {
      $('clearLogoBtn').addEventListener('click', function () {
        CMS.saveLogo('');
        if ($('logoUpload')) $('logoUpload').value = '';
        syncForms(); CMS.editor.renderPreview(false);
        CMS.showToast('Business logo removed');
      });
    }

    $('qrUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 360, 360, false).then(function (opt) {
          CMS.saveCustomQr(opt);
          syncForms(); CMS.editor.renderPreview(false);
          CMS.showToast('Custom QR saved');
        });
      };
      r.readAsDataURL(f);
    });
    $('clearQrBtn').addEventListener('click', function () {
      CMS.saveCustomQr('');
      $('qrUpload').value = '';
      syncForms(); CMS.editor.renderPreview(false);
    });

    $('signatureUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 520, 210, true).then(function (opt) {
          CMS.saveSignature(opt);
          syncForms(); CMS.editor.renderPreview(false);
          CMS.showToast('Signature saved');
        });
      };
      r.readAsDataURL(f);
    });
    $('clearSigBtn').addEventListener('click', function () {
      CMS.saveSignature('');
      $('signatureUpload').value = '';
      syncForms(); CMS.editor.renderPreview(false);
    });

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
        CMS.drive.deleteSpreadsheetIfPossible().finally(function () {
          CMS.drive.signOut();
          CMS.firms.wipeAllFirmsData();
          sessionStorage.clear();
          window.location.reload();
        });
      });
    });

    syncForms();
  }

  CMS.settings = { init: init, syncForms: syncForms, renderFirmsList: renderFirmsList, openFirmEditorModal: openFirmEditorModal };
})();
