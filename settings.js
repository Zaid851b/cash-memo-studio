/* ==========================================================================
   CASH MEMO STUDIO v35 — SETTINGS, BRANDING, BACKUP & WIPE (settings.js)
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  function syncForms() {
    var p = CMS.state.profile, g = CMS.state.gstCfg;
    $('setShopName').value = p.shopName || '';
    $('setShopSub').value = p.shopSub || '';
    $('setDocTitle').value = p.docTitle || 'CASH MEMO';
    $('setUpiId').value = p.upiId || '';
    $('setAccountName').value = p.accountName || '';
    $('setItemPrefix').value = p.itemPrefix || '';
    $('setSignSub').value = p.signSub || '';
    $('setFooterText').value = p.footerText || '';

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
    $('settingsSigPreview').innerHTML = CMS.isSafeImageDataUrl(CMS.state.signature)
      ? '<img src="' + CMS.state.signature + '" style="max-height:66px;max-width:100%" alt="Signature">'
      : '<span class="muted">No signature uploaded</span>';
  }

  function init() {
    $('settingsTabs').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.stab;
        $('settingsTabs').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.settings-panel').forEach(function (p) { p.hidden = p.id !== ('stab_' + key); });
      });
    });

    $('saveBusinessProfileBtn').addEventListener('click', function () {
      var shop = $('setShopName').value.trim();
      if (!shop) { CMS.showToast('Shop name is required', 'error'); return; }
      var p = CMS.state.profile;
      p.shopName = shop;
      p.shopSub = $('setShopSub').value.trim();
      p.docTitle = $('setDocTitle').value.trim() || 'CASH MEMO';
      p.upiId = $('setUpiId').value.trim();
      p.accountName = $('setAccountName').value.trim();
      p.itemPrefix = $('setItemPrefix').value.trim();
      p.signSub = $('setSignSub').value.trim() || ('For, ' + shop);
      p.footerText = $('setFooterText').value.trim() || 'Thank you for your business!';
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
      CMS.drive.connectAndSync(false).then(function () { CMS.showToast('Google Drive connected & synced'); })
        .catch(function (e) { CMS.showToast(e.message || 'Drive connection failed', 'error'); });
    });
    $('settingsSwitchDriveBtn').addEventListener('click', function () {
      if (!confirm('Switch Google Drive account?')) return;
      CMS.drive.signOut();
      CMS.drive.connectAndSync(true).then(function () { CMS.showToast('Switched Google Drive account'); })
        .catch(function (e) { CMS.showToast(e.message || 'Switch cancelled', 'error'); });
    });
    $('syncDriveNowBtn').addEventListener('click', function () {
      CMS.editor.flushSave();
      CMS.drive.connectAndSync(true).then(function () { CMS.showToast('All records synced to Drive'); })
        .catch(function (e) { CMS.showToast(e.message || 'Sync failed', 'error'); });
    });

    // Full JSON Backup & Safe Restore (all modules + backward-compatible with old backups)
    $('exportBackupBtn').addEventListener('click', function () {
      CMS.editor.flushSave();
      var payload = {
        app: 'Cash Memo Studio',
        version: CMS.BUILD_VERSION,
        exportedAt: new Date().toISOString(),
        profile: CMS.state.profile,
        gstCfg: CMS.state.gstCfg,
        designCfg: CMS.state.designCfg,
        quoteMeta: CMS.state.quoteMeta,
        termsNote: CMS.state.termsNote,
        catalog: CMS.state.catalog,
        parties: CMS.state.parties,
        customQr: CMS.state.customQr,
        signature: CMS.state.signature,
        memos: CMS.state.memos
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url;
      a.download = 'CashMemo_Backup_' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      CMS.showToast('Full JSON backup exported');
    });
    $('importBackupBtn').addEventListener('click', function () { $('importBackupInput').click(); });
    $('importBackupInput').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var parsed = JSON.parse(r.result);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid structure');
          var incoming = parsed.memos && typeof parsed.memos === 'object' ? parsed.memos : parsed;
          var count = 0;
          Object.keys(incoming || {}).forEach(function (k) {
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
            var v = incoming[k];
            if (v && typeof v === 'object' && !Array.isArray(v) && (v.memoNo || v.items || v.netTotal != null)) {
              var key = String(v.memoNo || k).trim();
              if (!key) return;
              CMS.state.memos[key] = Object.assign({}, v, { memoNo: key });
              delete CMS.state.deletedTombstones[key];
              count++;
            }
          });
          if (parsed.gstCfg && typeof parsed.gstCfg === 'object') {
            CMS.state.gstCfg = Object.assign({}, CMS.state.gstCfg, parsed.gstCfg);
            CMS.saveGstCfg();
          }
          if (parsed.designCfg && typeof parsed.designCfg === 'object') {
            CMS.state.designCfg = Object.assign({}, CMS.state.designCfg, parsed.designCfg);
            CMS.saveDesign();
          }
          if (parsed.catalog && typeof parsed.catalog === 'object' && !Array.isArray(parsed.catalog)) {
            Object.assign(CMS.state.catalog, parsed.catalog);
            CMS.saveCatalog();
          }
          if (parsed.parties && typeof parsed.parties === 'object' && !Array.isArray(parsed.parties)) {
            Object.assign(CMS.state.parties, parsed.parties);
            CMS.saveParties();
          }
          if (typeof parsed.termsNote === 'string') {
            CMS.state.termsNote = parsed.termsNote;
            CMS.safeSetItem(CMS.KEYS.TERMS_NOTE, parsed.termsNote);
          }
          if (parsed.customQr && CMS.isSafeImageDataUrl(parsed.customQr)) {
            CMS.state.customQr = parsed.customQr;
            CMS.safeSetItem(CMS.KEYS.QR, parsed.customQr);
          }
          if (parsed.signature && CMS.isSafeImageDataUrl(parsed.signature)) {
            CMS.state.signature = parsed.signature;
            CMS.safeSetItem(CMS.KEYS.SIG, parsed.signature);
          }
          CMS.state.pendingSync = true;
          CMS.saveMemos();
          syncForms();
          if (CMS.catalog) CMS.catalog.render();
          if (CMS.designer) CMS.designer.applyToSheets();
          if (CMS.khata) CMS.khata.render();
          if (CMS.refreshDashboard) CMS.refreshDashboard();
          if (CMS.editor) CMS.editor.renderPreview(false);
          CMS.showToast('Restored ' + count + ' bills & settings');
        } catch (err) { CMS.showToast('Invalid JSON backup file (existing data preserved)', 'error'); }
        finally { $('importBackupInput').value = ''; }
      };
      r.readAsText(f);
    });

    // Custom QR & Signature Upload
    $('qrUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 360, 360, false).then(function (opt) {
          CMS.state.customQr = opt;
          CMS.safeSetItem(CMS.KEYS.QR, opt);
          syncForms(); CMS.editor.renderPreview(false);
          CMS.showToast('Custom QR saved');
        });
      };
      r.readAsDataURL(f);
    });
    $('clearQrBtn').addEventListener('click', function () {
      CMS.state.customQr = '';
      try { localStorage.removeItem(CMS.KEYS.QR); } catch (e) {}
      $('qrUpload').value = '';
      syncForms(); CMS.editor.renderPreview(false);
    });
    $('lockQrAmount').addEventListener('change', function () { CMS.editor.renderPreview(true); });
    $('qrAmountOverride').addEventListener('input', function () { CMS.editor.setQrOverrideEdited(this.value.trim() !== ''); CMS.editor.renderPreview(true); });

    $('signatureUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        CMS.compressImageDataUrl(r.result, 520, 210, true).then(function (opt) {
          CMS.state.signature = opt;
          CMS.safeSetItem(CMS.KEYS.SIG, opt);
          syncForms(); CMS.editor.renderPreview(false);
          CMS.showToast('Signature saved');
        });
      };
      r.readAsDataURL(f);
    });
    $('clearSigBtn').addEventListener('click', function () {
      CMS.state.signature = '';
      try { localStorage.removeItem(CMS.KEYS.SIG); } catch (e) {}
      $('signatureUpload').value = '';
      syncForms(); CMS.editor.renderPreview(false);
    });

    // Account Controls
    $('resetDemoMemosBtn').addEventListener('click', function () {
      if (!confirm('Clear all bills, catalog, and party directory? Your shop profile and Drive link remain safe.')) return;
      CMS.state.memos = {}; CMS.state.catalog = {}; CMS.state.parties = {}; CMS.state.deletedTombstones = {};
      CMS.saveMemos(); CMS.saveCatalog(); CMS.saveParties();
      CMS.showToast('Bills & catalog cleared');
      setTimeout(function () { window.location.reload(); }, 500);
    });
    $('signOutDriveBtn').addEventListener('click', function () {
      if (!confirm('Sign out of Google Drive? Local bills remain safe.')) return;
      CMS.drive.signOut();
      CMS.showToast('Signed out of Google Drive');
    });
    $('openWipeDataBtn').addEventListener('click', function () {
      var body = '<p class="muted" style="margin-bottom:10px">This permanently deletes your local bills, profile, signature, and connected Drive database file.</p>' +
        '<div class="field"><label>Type <strong>DELETE</strong> to confirm</label><input id="wipeConfirmInp" type="text" placeholder="DELETE" style="text-transform:uppercase"></div>';
      var foot = '<button type="button" class="btn btn-danger" id="wipeExecuteBtn" disabled>Delete Everything</button>';
      CMS.openGenericModal('Permanent Data Wipe', body, foot, 'modal-sm');
      $('wipeConfirmInp').addEventListener('input', function () {
        $('wipeExecuteBtn').disabled = this.value.trim().toUpperCase() !== 'DELETE';
      });
      $('wipeExecuteBtn').addEventListener('click', function () {
        CMS.drive.deleteSpreadsheetIfPossible().finally(function () {
          CMS.drive.signOut();
          Object.values(CMS.KEYS).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
          sessionStorage.clear();
          window.location.reload();
        });
      });
    });

    syncForms();
  }

  CMS.settings = { init: init, syncForms: syncForms };
})();
