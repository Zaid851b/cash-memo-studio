/* ==========================================================================
   CASH MEMO STUDIO — SETTINGS, SETUP WIZARD, PWA & BACKUP (settings.js)
   ========================================================================== */
(function () {
  'use strict';

  var deferredInstall = null;
  function $(id) { return document.getElementById(id); }

  function populateForms() {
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
    $('gsJurisdiction').value = g.jurisdiction || '';
    $('gsSupplierAddr').value = g.supplierAddr || '';
    $('gsBankName').value = g.bankName || '';
    $('gsBankBranch').value = g.bankBranch || '';
    $('gsBankAc').value = g.bankAcNo || '';
    $('gsBankIfsc').value = g.bankIfsc || '';
    $('gsCreditDays').value = g.creditDays || '0';
    $('gsPayTerms').value = g.paymentTerms || '';
    $('gsTermsText').value = g.termsText || '';

    updateBrandPreviews();
  }

  function updateBrandPreviews() {
    $('setSigPreview').innerHTML = CMS.state.signature
      ? '<img src="' + CMS.state.signature + '" alt="Signature">'
      : '<span class="muted" style="font-size:12px">No signature uploaded</span>';
    $('setClearSigBtn').hidden = !CMS.state.signature;
    $('setClearQrBtn').hidden = !CMS.state.customQr;
  }

  function processImage(dataUrl, maxW, maxH, removeBg) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var ratio = Math.min(1, maxW / img.width, maxH / img.height);
          var w = Math.round(img.width * ratio), h = Math.round(img.height * ratio);
          var cvs = document.createElement('canvas'); cvs.width = w; cvs.height = h;
          var ctx = cvs.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
          if (removeBg) {
            var idata = ctx.getImageData(0, 0, w, h), d = idata.data;
            for (var i = 0; i < d.length; i += 4) {
              var lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              if (lum > 205) d[i + 3] = 0;
              else { d[i] = 10; d[i + 1] = 28; d[i + 2] = 62; }
            }
            ctx.putImageData(idata, 0, 0);
          }
          resolve(cvs.toDataURL('image/png'));
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function initWizard() {
    if (CMS.state.profile.setupDone) return;
    $('wizBuyerId').textContent = CMSLicense.getBuyerId();
    var qr = CMSLicense.getSellerUpiQr();
    if (qr) $('wizSellerQr').src = qr;
    $('wizSellerWa').href = CMSLicense.getWhatsAppLink(false);
    $('setupWizardModal').hidden = false;
  }

  function completeWizard(useDrive) {
    var name = $('wizShopName').value.trim();
    if (!name) { $('wizErr').textContent = 'Please enter your Shop / Business Name.'; return; }
    var code = $('wizAccessCode').value.trim();
    if (code && !CMSLicense.isValidCode(code)) {
      $('wizErr').textContent = 'Invalid Access Code. Leave blank for 7-day free trial.';
      return;
    }
    var p = CMS.state.profile;
    p.shopName = name;
    p.shopSub = $('wizShopSub').value.trim();
    p.upiId = $('wizUpiId').value.trim();
    p.accountName = $('wizAccountName').value.trim();
    p.signSub = 'For, ' + name;
    p.setupDone = true;
    if (code) { p.licenseActivated = true; p.activatedCode = code.toUpperCase(); }
    CMS.saveProfile();
    $('setupWizardModal').hidden = true;
    CMSApp.applyBrandHeader();
    populateForms();
    CMSLicense.refreshUI();
    CMSEditor.renderPreview(false);
    if (useDrive) {
      CMSDrive.connectAndSync(true, false).then(function () { CMSApp.toast('Setup complete & Google Drive synced!', 'success'); }).catch(function () {});
    } else {
      CMSApp.toast('Welcome to Cash Memo Studio!', 'success');
    }
  }

  function init() {
    populateForms();

    // Settings sub-navigation
    document.querySelectorAll('#settingsNav button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.dataset.stab;
        document.querySelectorAll('#settingsNav button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        ['shop', 'gst', 'cloud', 'branding', 'account'].forEach(function (k) {
          var p = $('setTab_' + k);
          if (p) p.hidden = k !== tab;
        });
      });
    });

    // Save Business Profile
    $('setSaveShopBtn').addEventListener('click', function () {
      var name = $('setShopName').value.trim();
      if (!name) { CMSApp.toast('Shop Name is required', 'error'); return; }
      var p = CMS.state.profile;
      p.shopName = name;
      p.shopSub = $('setShopSub').value.trim();
      p.docTitle = $('setDocTitle').value.trim() || 'CASH MEMO';
      p.upiId = $('setUpiId').value.trim();
      p.accountName = $('setAccountName').value.trim();
      p.itemPrefix = $('setItemPrefix').value.trim();
      p.signSub = $('setSignSub').value.trim() || ('For, ' + name);
      p.footerText = $('setFooterText').value.trim() || 'Thank you for your business!';
      CMS.saveProfile();
      CMSApp.applyBrandHeader();
      CMSEditor.renderPreview(false);
      if (CMSDrive.isConnected()) CMSDrive.pushAll().catch(function () {});
      CMSApp.toast('Business profile saved', 'success');
    });

    // Save GST & Bank
    $('setSaveGstBtn').addEventListener('click', function () {
      var g = CMS.state.gstCfg;
      g.supplierName = $('gsSupplierName').value.trim();
      g.supplierGstin = $('gsSupplierGstin').value.trim().toUpperCase();
      g.supplierState = $('gsSupplierState').value.trim();
      g.supplierPan = $('gsSupplierPan').value.trim().toUpperCase();
      g.defaultHsn = $('gsDefaultHsn').value.trim();
      g.defaultUnit = ($('gsDefaultUnit').value.trim() || 'PCS').toUpperCase();
      g.jurisdiction = $('gsJurisdiction').value.trim();
      g.supplierAddr = $('gsSupplierAddr').value.trim();
      g.bankName = $('gsBankName').value.trim();
      g.bankBranch = $('gsBankBranch').value.trim();
      g.bankAcNo = $('gsBankAc').value.trim();
      g.bankIfsc = $('gsBankIfsc').value.trim().toUpperCase();
      g.creditDays = $('gsCreditDays').value.trim();
      g.paymentTerms = $('gsPayTerms').value.trim();
      g.termsText = $('gsTermsText').value;
      CMS.saveGstCfg();
      CMSEditor.renderPreview(false);
      CMSApp.toast('GST & Bank profile saved', 'success');
    });

    // Cloud Sync & JSON Backup
    $('setConnectDriveBtn').addEventListener('click', function () {
      CMSDrive.connectAndSync(true, false).then(function () { CMSApp.toast('Google Drive synced!', 'success'); }).catch(function (e) { CMSApp.toast(e.message || 'Drive sync failed', 'error'); });
    });
    $('setSwitchDriveBtn').addEventListener('click', function () {
      CMSDrive.connectAndSync(true, true).then(function () { CMSApp.toast('Switched Google Drive account', 'success'); }).catch(function (e) { CMSApp.toast(e.message || 'Cancelled', 'error'); });
    });
    $('setSignOutDriveBtn').addEventListener('click', function () {
      if (!confirm('Disconnect Google Drive? Local records remain safe.')) return;
      CMSDrive.signOut();
      CMSApp.toast('Disconnected from Google Drive', 'info');
    });

    $('setExportJsonBtn').addEventListener('click', function () {
      CMSEditor.flushSave();
      var blob = new Blob([JSON.stringify({ app: 'Cash Memo Studio', exportedAt: new Date().toISOString(), profile: CMS.state.profile, gstCfg: CMS.state.gstCfg, memos: CMS.state.memos }, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = 'CashMemo_Backup_' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      CMSApp.toast('JSON backup exported', 'success');
    });
    $('setImportJsonBtn').addEventListener('click', function () { $('setImportJsonInp').click(); });
    $('setImportJsonInp').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var parsed = JSON.parse(rd.result);
          var inc = parsed && parsed.memos ? parsed.memos : parsed;
          var cnt = 0;
          Object.keys(inc).forEach(function (k) {
            if (inc[k] && typeof inc[k] === 'object') { CMS.state.memos[inc[k].memoNo || k] = inc[k]; cnt++; }
          });
          CMS.saveMemos(); CMS.enrichDirectoryFromMemos(); CMSApp.refreshAllViews();
          CMSApp.toast('Imported ' + cnt + ' bills', 'success');
        } catch (err) { CMSApp.toast('Invalid JSON backup file', 'error'); }
        finally { $('setImportJsonInp').value = ''; }
      };
      rd.readAsText(f);
    });

    // Branding QR & Signature
    $('setQrUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        processImage(rd.result, 360, 360, false).then(function (opt) {
          CMS.state.customQr = opt;
          try { localStorage.setItem(CMS.KEYS.CUSTOM_QR, opt); } catch (er) {}
          updateBrandPreviews(); CMSEditor.renderPreview(false);
          CMSApp.toast('Custom QR saved', 'success');
        });
      };
      rd.readAsDataURL(f);
    });
    $('setClearQrBtn').addEventListener('click', function () {
      CMS.state.customQr = ''; try { localStorage.removeItem(CMS.KEYS.CUSTOM_QR); } catch (e) {}
      updateBrandPreviews(); CMSEditor.renderPreview(false);
    });
    $('setLockQrAmount').addEventListener('change', function () { CMSEditor.renderPreview(false); });
    $('setQrOverride').addEventListener('input', function () { CMSEditor.renderPreview(false); });

    $('setSigUpload').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        processImage(rd.result, 520, 210, true).then(function (opt) {
          CMS.state.signature = opt;
          try { localStorage.setItem(CMS.KEYS.SIGNATURE, opt); } catch (er) {}
          updateBrandPreviews(); CMSEditor.renderPreview(false);
          CMSApp.toast('Signature uploaded (background cleaned)', 'success');
        });
      };
      rd.readAsDataURL(f);
    });
    $('setClearSigBtn').addEventListener('click', function () {
      CMS.state.signature = ''; try { localStorage.removeItem(CMS.KEYS.SIGNATURE); } catch (e) {}
      updateBrandPreviews(); CMSEditor.renderPreview(false);
    });

    // License & Account actions
    $('settingsActivateBtn').addEventListener('click', function () { CMSLicense.openModal(!CMSLicense.evaluate().expired); });
    $('setResetDemoBtn').addEventListener('click', function () {
      if (!confirm('Clear all saved memos, catalog & party directory? Shop profile & Drive link remain safe.')) return;
      CMS.state.memos = {}; CMS.state.catalog = {}; CMS.state.parties = {};
      CMS.saveMemos(); CMS.saveCatalog(); CMS.saveParties();
      CMSApp.refreshAllViews();
      CMSApp.toast('Demo memos cleared', 'info');
    });

    // Type-DELETE full wipe modal
    $('setWipeAllBtn').addEventListener('click', function () {
      $('wipeTypeInput').value = '';
      $('wipeConfirmBtn').disabled = true;
      $('wipeModal').hidden = false;
      CMSApp.pushModalState('wipeModal');
    });
    $('wipeCancelBtn').addEventListener('click', function () { $('wipeModal').hidden = true; });
    $('wipeTypeInput').addEventListener('input', function () {
      $('wipeConfirmBtn').disabled = this.value.trim().toUpperCase() !== 'DELETE';
    });
    $('wipeConfirmBtn').addEventListener('click', function () {
      CMSDrive.deleteRemoteFile().finally(function () {
        CMSDrive.signOut();
        Object.keys(localStorage).forEach(function (k) { if (k.indexOf('cashMemoStudio_') === 0) localStorage.removeItem(k); });
        sessionStorage.clear();
        window.location.reload();
      });
    });

    // Wizard actions
    $('wizConnectBtn').addEventListener('click', function () {
      CMSDrive.connectAndSync(true, false).then(function () {
        $('wizDriveBadge').hidden = false;
        CMSApp.toast('Google Drive connected!', 'success');
      }).catch(function (e) { $('wizErr').textContent = e.message || 'Sign-in cancelled.'; });
    });
    $('wizStartDriveBtn').addEventListener('click', function () { completeWizard(true); });
    $('wizStartOfflineBtn').addEventListener('click', function () { completeWizard(false); });

    // License modal bindings
    $('licenseCloseBtn').addEventListener('click', function () { $('licenseModal').hidden = true; });
    $('licActivateBtn').addEventListener('click', function () {
      var code = $('licCodeInput').value.trim();
      if (!CMSLicense.activate(code)) {
        $('licErrMsg').textContent = 'Invalid Access Code. Verify your code on WhatsApp (+91 94082 00297).';
        return;
      }
      $('licenseModal').hidden = true;
      CMSApp.toast('Lifetime Pro License Activated!', 'success');
    });

    // PWA Install
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstall = e;
      $('setInstallAppBtn').hidden = false;
    });
    $('setInstallAppBtn').addEventListener('click', function () {
      if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; }
      else CMSApp.toast('Use browser menu → Add to Home Screen', 'info');
    });

    $('setBuildVer').textContent = CMS.BUILD_VERSION;
    initWizard();
  }

  window.CMSSettings = { init: init, populateForms: populateForms };
})();
