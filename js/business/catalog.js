/* ==========================================================================
   CASH MEMO STUDIO v35.4 — SMART CATALOG & PARTY DIRECTORY (catalog.js)
   Edit & Delete Support • Party History Shortcut • Clean Memo Enrichment
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;

  function enrichFromMemos() {
    var catChanged = false, partyChanged = false;
    Object.values(CMS.state.memos).forEach(function (m) {
      if (!m) return;
      if (m.clientName && m.clientName.trim()) {
        var pk = m.clientName.trim().toUpperCase();
        var gm = (m.gstDetails && m.gstDetails.gstBillMeta) || {};
        if (!CMS.state.parties[pk]) {
          CMS.state.parties[pk] = {
            name: m.clientName.trim(),
            location: (m.location || '').trim(),
            mobile: (m.clientMobile || '').trim(),
            gstin: (gm.buyerGstin || '').trim().toUpperCase(),
            state: (gm.buyerState || '').trim(),
            pan: (gm.buyerPan || '').trim().toUpperCase()
          };
          partyChanged = true;
        }
      }
      (m.items || []).forEach(function (it) {
        var d = String((it && it.description) || '').trim();
        var r = Number((it && it.rate) || 0);
        if (d && r > 0 && !CMS.state.catalog[d.toUpperCase()]) {
          CMS.state.catalog[d.toUpperCase()] = { name: d, hsn: (it.hsn || '').trim(), unit: (it.unit || 'PCS').trim().toUpperCase(), rate: r };
          catChanged = true;
        }
      });
    });
    if (catChanged) CMS.saveCatalog();
    if (partyChanged) CMS.saveParties();
    syncDatalists();
  }

  function syncDatalists() {
    var pd = $('partyNameDatalist'), idl = $('itemDescDatalist');
    if (pd) pd.innerHTML = Object.values(CMS.state.parties).slice(0, 120).map(function (p) { return '<option value="' + CMS.esc(p.name) + '"></option>'; }).join('');
    if (idl) idl.innerHTML = Object.values(CMS.state.catalog).slice(0, 150).map(function (c) { return '<option value="' + CMS.esc(c.name) + '"></option>'; }).join('');
  }

  function addItemToEditor(item) {
    if (!item) return;
    var list = CMS.state.items;
    var last = list[list.length - 1];
    if (last && !String(last.description || '').trim() && !last.rate) {
      last.description = item.name; last.hsn = item.hsn || ''; last.unit = item.unit || 'PCS'; last.rate = Number(item.rate) || 0;
    } else {
      list.push({ description: item.name, hsn: item.hsn || '', unit: item.unit || 'PCS', qty: 1, rate: Number(item.rate) || 0 });
    }
    CMS.editor.renderItemEditors();
    CMS.editor.renderPreview(true);
    CMS.showToast('Added "' + item.name + '" to bill');
  }

  function applyPartyToEditor(party) {
    if (!party) return;
    $('clientName').value = party.name || '';
    $('location').value = party.location || '';
    $('clientMobile').value = party.mobile || '';
    var gstin = (party.gstin || '').trim().toUpperCase();
    var st = party.state || CMS.extractStateFromGstin(gstin) || '';
    var pan = party.pan || CMS.extractPanFromGstin(gstin) || '';
    CMS.state.gstBillMeta.buyerGstin = gstin;
    CMS.state.gstBillMeta.buyerState = st;
    CMS.state.gstBillMeta.buyerPan = pan;
    if ($('gstBuyerGstin')) $('gstBuyerGstin').value = gstin;
    if ($('gstBuyerState')) $('gstBuyerState').value = st;
    if ($('gstBuyerPan')) $('gstBuyerPan').value = pan;
    if (st) {
      var supCode = String(CMS.state.gstCfg.supplierState || '24').slice(0, 2);
      CMS.state.gstBillMeta.taxMode = (supCode === st.slice(0, 2)) ? 'cgst_sgst' : 'igst';
      if ($('gstTaxMode')) $('gstTaxMode').value = CMS.state.gstBillMeta.taxMode;
    }
    if (CMS.partyPricing && CMS.partyPricing.updateEditorItemDatalist) {
      CMS.partyPricing.updateEditorItemDatalist();
    }
    CMS.editor.renderPreview(true);
    CMS.showToast('Selected party: ' + party.name);
  }

  function openEditCatalogModal(key) {
    var it = CMS.state.catalog[key];
    if (!it) return;
    var body = '<div class="field" style="margin-bottom:10px"><label>Item Name</label><input id="edCatName" type="text" value="' + CMS.esc(it.name) + '"></div>' +
      '<div class="grid-3">' +
        '<div class="field"><label>Rate ₹</label><input id="edCatRate" type="number" min="0" step="0.01" value="' + CMS.esc(it.rate) + '"></div>' +
        '<div class="field"><label>HSN/SAC</label><input id="edCatHsn" type="text" value="' + CMS.esc(it.hsn || '') + '"></div>' +
        '<div class="field"><label>Unit</label><input id="edCatUnit" type="text" value="' + CMS.esc(it.unit || 'PCS') + '" style="text-transform:uppercase"></div>' +
      '</div>';
    var foot = '<button type="button" class="btn btn-primary" id="edCatSaveBtn">Save Changes</button>';
    CMS.openGenericModal('Edit Catalog Item', body, foot, 'modal-sm');
    $('edCatSaveBtn').addEventListener('click', function () {
      var newName = $('edCatName').value.trim();
      if (!newName) { CMS.showToast('Item name required', 'error'); return; }
      var newKey = newName.toUpperCase();
      if (!CMS.state.catalogTombstones) CMS.state.catalogTombstones = {};
      if (newKey !== key) {
        CMS.state.catalogTombstones[key] = new Date().toISOString();
        delete CMS.state.catalog[key];
      }
      delete CMS.state.catalogTombstones[newKey];
      CMS.state.catalog[newKey] = Object.assign({}, it, {
        itemId: it.itemId || ('itm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7)),
        name: newName,
        rate: Math.max(0, Number($('edCatRate').value) || 0),
        hsn: $('edCatHsn').value.trim(),
        unit: ($('edCatUnit').value.trim() || 'PCS').toUpperCase()
      });
      CMS.saveCatalog();
      CMS.closeModal('genericModal');
      render();
      CMS.showToast('Catalog item updated');
    });
  }

  function openEditPartyModal(key) {
    var p = CMS.state.parties[key];
    if (!p) return;
    var body = '<div class="grid-2">' +
      '<div class="field"><label>Party Name</label><input id="edPartyName" type="text" value="' + CMS.esc(p.name) + '"></div>' +
      '<div class="field"><label>Mobile</label><input id="edPartyMobile" type="tel" value="' + CMS.esc(p.mobile || '') + '"></div>' +
      '<div class="field"><label>Location</label><input id="edPartyLocation" type="text" value="' + CMS.esc(p.location || '') + '"></div>' +
      '<div class="field"><label>GSTIN</label><input id="edPartyGstin" type="text" value="' + CMS.esc(p.gstin || '') + '" style="text-transform:uppercase"></div>' +
    '</div>';
    var foot = '<button type="button" class="btn btn-primary" id="edPartySaveBtn">Save Changes</button>';
    CMS.openGenericModal('Edit Party', body, foot);
    $('edPartySaveBtn').addEventListener('click', function () {
      var newName = $('edPartyName').value.trim();
      if (!newName) { CMS.showToast('Party name required', 'error'); return; }
      var gstin = $('edPartyGstin').value.trim().toUpperCase();
      if (gstin && !CMS.isValidGstin(gstin)) {
        CMS.showToast('GSTIN format looks invalid (15 characters expected)', 'error');
      }
      var newKey = newName.toUpperCase();
      if (!CMS.state.partyTombstones) CMS.state.partyTombstones = {};
      if (newKey !== key) {
        CMS.state.partyTombstones[key] = new Date().toISOString();
        delete CMS.state.parties[key];
      }
      delete CMS.state.partyTombstones[newKey];
      CMS.state.parties[newKey] = Object.assign({}, p, {
        partyId: p.partyId || ('pty_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7)),
        name: newName,
        mobile: $('edPartyMobile').value.trim(),
        location: $('edPartyLocation').value.trim(),
        gstin: gstin,
        state: CMS.extractStateFromGstin(gstin) || p.state || '',
        pan: CMS.extractPanFromGstin(gstin) || p.pan || ''
      });
      CMS.saveParties();
      CMS.closeModal('genericModal');
      render();
      CMS.showToast('Party updated');
    });
  }

  function openCatalogPicker() {
    var items = Object.values(CMS.state.catalog).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var body = '<input id="pickCatSearch" type="text" placeholder="Search items..." style="margin-bottom:10px"><div id="pickCatList"></div>';
    CMS.openGenericModal('Add from Smart Catalog', body);
    function draw() {
      var q = ($('pickCatSearch').value || '').trim().toLowerCase();
      var filt = items.filter(function (x) { return !q || x.name.toLowerCase().indexOf(q) !== -1 || (x.hsn || '').toLowerCase().indexOf(q) !== -1; });
      $('pickCatList').innerHTML = filt.length ? filt.map(function (it) {
        return '<div class="cmd-row" data-ckey="' + CMS.esc(it.name.toUpperCase()) + '"><span>' + CMS.esc(it.name) + ' <small class="muted">' + CMS.esc(it.hsn || '') + '</small></span><strong>₹' + CMS.money(it.rate) + '</strong></div>';
      }).join('') : '<div class="empty-state"><p>No saved items found.</p></div>';
      $('pickCatList').querySelectorAll('[data-ckey]').forEach(function (row) {
        row.addEventListener('click', function () {
          var it = CMS.state.catalog[row.dataset.ckey];
          if (it) addItemToEditor(it);
        });
      });
    }
    $('pickCatSearch').addEventListener('input', draw);
    draw();
  }

  function openPartyPicker() {
    var list = Object.values(CMS.state.parties).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var body = '<input id="pickPartySearch" type="text" placeholder="Search party name, mobile, GSTIN..." style="margin-bottom:10px"><div id="pickPartyList"></div>';
    CMS.openGenericModal('Select Saved Party', body);
    function draw() {
      var q = ($('pickPartySearch').value || '').trim().toLowerCase();
      var filt = list.filter(function (p) { return !q || [p.name, p.location, p.mobile, p.gstin].join(' ').toLowerCase().indexOf(q) !== -1; });
      $('pickPartyList').innerHTML = filt.length ? filt.map(function (p) {
        return '<div class="cmd-row" data-pkey="' + CMS.esc(p.name.toUpperCase()) + '"><div><div>' + CMS.esc(p.name) + '</div><small class="muted">' + CMS.esc([p.location, p.mobile, p.gstin].filter(Boolean).join(' • ')) + '</small></div><span>Use →</span></div>';
      }).join('') : '<div class="empty-state"><p>No saved parties yet.</p></div>';
      $('pickPartyList').querySelectorAll('[data-pkey]').forEach(function (row) {
        row.addEventListener('click', function () {
          var p = CMS.state.parties[row.dataset.pkey];
          if (p) { applyPartyToEditor(p); CMS.closeModal('genericModal'); }
        });
      });
    }
    $('pickPartySearch').addEventListener('input', draw);
    draw();
  }

  function render() {
    syncDatalists();
    var cq = ($('catSearchInput').value || '').trim().toLowerCase();
    var cList = Object.values(CMS.state.catalog).filter(function (i) {
      return i && i.name && (!cq || i.name.toLowerCase().indexOf(cq) !== -1 || (i.hsn || '').toLowerCase().indexOf(cq) !== -1);
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    $('catalogTableBody').innerHTML = cList.length ? cList.map(function (it) {
      var k = it.name.toUpperCase();
      return '<tr><td><strong>' + CMS.esc(it.name) + '</strong></td><td>' + CMS.esc(it.hsn || '—') + '</td><td>' + CMS.esc(it.unit || 'PCS') + '</td><td class="text-right"><strong>₹' + CMS.money(it.rate) + '</strong></td>' +
        '<td class="text-right"><div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">' +
        '<button type="button" class="btn btn-sm btn-primary cat-add-bill" data-k="' + CMS.esc(k) + '">+ Bill</button>' +
        '<button type="button" class="btn btn-sm cat-edit" data-k="' + CMS.esc(k) + '">Edit</button>' +
        '<button type="button" class="btn btn-sm btn-danger cat-del" data-k="' + CMS.esc(k) + '">×</button></div></td></tr>';
    }).join('') : '<tr><td colspan="5"><div class="empty-state"><h4>Catalog is empty</h4><p>Add frequent products above or load Demo Data from the Dashboard.</p></div></td></tr>';

    var pq = ($('partySearchInput').value || '').trim().toLowerCase();
    var pList = Object.values(CMS.state.parties).filter(function (p) {
      return p && p.name && (!pq || [p.name, p.location, p.mobile, p.gstin].join(' ').toLowerCase().indexOf(pq) !== -1);
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    $('partiesTableBody').innerHTML = pList.length ? pList.map(function (p) {
      var k = p.name.toUpperCase();
      return '<tr><td><strong>' + CMS.esc(p.name) + '</strong></td><td>' + CMS.esc(p.location || '—') + '</td><td>' + CMS.esc(p.mobile || '—') + '</td><td class="mono">' + CMS.esc(p.gstin || '—') + '</td>' +
        '<td class="text-right"><div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">' +
        '<button type="button" class="btn btn-sm btn-primary p-use" data-k="' + CMS.esc(k) + '">Bill</button>' +
        '<button type="button" class="btn btn-sm p-hist" data-k="' + CMS.esc(k) + '">Ledger</button>' +
        '<button type="button" class="btn btn-sm p-edit" data-k="' + CMS.esc(k) + '">Edit</button>' +
        '<button type="button" class="btn btn-sm btn-danger p-del" data-k="' + CMS.esc(k) + '">×</button></div></td></tr>';
    }).join('') : '<tr><td colspan="5"><div class="empty-state"><h4>No saved parties</h4><p>Parties auto-save as you create bills, or add them above.</p></div></td></tr>';
    if (CMS.partyPricing && CMS.partyPricing.render) {
      CMS.partyPricing.render('partyPricingPanel');
    }
  }

  function init() {
    $('catalogSubSwitch').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.dataset.ctab;
        $('catalogSubSwitch').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        $('catalogItemsPanel').hidden = tab !== 'items';
        $('catalogPartiesPanel').hidden = tab !== 'parties';
        if ($('catalogPricingPanel')) $('catalogPricingPanel').hidden = tab !== 'pricing';
        if (tab === 'pricing' && CMS.partyPricing && CMS.partyPricing.render) {
          CMS.partyPricing.render('partyPricingPanel');
        }
      });
    });
    $('catSaveNewBtn').addEventListener('click', function () {
      var name = $('catAddName').value.trim(), rate = Math.max(0, Number($('catAddRate').value) || 0);
      if (!name) { CMS.showToast('Enter an item name', 'error'); return; }
      var prevCat = CMS.state.catalog[name.toUpperCase()] || {};
      if (CMS.state.catalogTombstones) delete CMS.state.catalogTombstones[name.toUpperCase()];
      CMS.state.catalog[name.toUpperCase()] = Object.assign({}, prevCat, {
        itemId: prevCat.itemId || ('itm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7)),
        name: name, hsn: $('catAddHsn').value.trim(), unit: ($('catAddUnit').value.trim() || 'PCS').toUpperCase(), rate: rate
      });
      CMS.saveCatalog();
      $('catAddName').value = ''; $('catAddRate').value = '';
      render(); CMS.showToast('Saved to catalog');
    });
    $('partySaveNewBtn').addEventListener('click', function () {
      var name = $('partyAddName').value.trim();
      if (!name) { CMS.showToast('Enter party name', 'error'); return; }
      var gstin = $('partyAddGstin').value.trim().toUpperCase();
      if (gstin && !CMS.isValidGstin(gstin)) {
        CMS.showToast('GSTIN format looks invalid (15 characters expected)', 'error');
      }
      var prevP = CMS.state.parties[name.toUpperCase()] || {};
      if (CMS.state.partyTombstones) delete CMS.state.partyTombstones[name.toUpperCase()];
      CMS.state.parties[name.toUpperCase()] = Object.assign({}, prevP, {
        partyId: prevP.partyId || ('pty_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7)),
        name: name, mobile: $('partyAddMobile').value.trim(), location: $('partyAddLocation').value.trim(), gstin: gstin, state: CMS.extractStateFromGstin(gstin), pan: CMS.extractPanFromGstin(gstin)
      });
      CMS.saveParties();
      $('partyAddName').value = ''; $('partyAddMobile').value = ''; $('partyAddLocation').value = ''; $('partyAddGstin').value = '';
      render(); CMS.showToast('Party saved');
    });
    var catSearchTimer = null;
    $('catSearchInput').addEventListener('input', function () {
      clearTimeout(catSearchTimer);
      catSearchTimer = setTimeout(render, 150);
    });
    var partySearchTimer = null;
    $('partySearchInput').addEventListener('input', function () {
      clearTimeout(partySearchTimer);
      partySearchTimer = setTimeout(render, 150);
    });
    if ($('catalogTableBody')) {
      $('catalogTableBody').addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('button[data-k]') : null;
        if (!b) return;
        var k = b.dataset.k;
        if (b.classList.contains('cat-add-bill')) { addItemToEditor(CMS.state.catalog[k]); CMS.switchView('editor'); return; }
        if (b.classList.contains('cat-edit')) { openEditCatalogModal(k); return; }
        if (b.classList.contains('cat-del')) {
          var it = CMS.state.catalog[k];
          if (it && it.itemId && CMS.state.partyPricing) {
            Object.keys(CMS.state.partyPricing).forEach(function (pk) {
              if (CMS.state.partyPricing[pk] && CMS.state.partyPricing[pk].itemId === it.itemId) {
                delete CMS.state.partyPricing[pk];
              }
            });
            if (CMS.savePartyPricing) CMS.savePartyPricing();
          }
          if (!CMS.state.catalogTombstones) CMS.state.catalogTombstones = {};
          CMS.state.catalogTombstones[k] = new Date().toISOString();
          delete CMS.state.catalog[k];
          CMS.saveCatalog();
          render();
          CMS.showToast('Item deleted');
        }
      });
    }
    if ($('partiesTableBody')) {
      $('partiesTableBody').addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('button[data-k]') : null;
        if (!b) return;
        var k = b.dataset.k;
        if (b.classList.contains('p-use')) { applyPartyToEditor(CMS.state.parties[k]); CMS.switchView('editor'); return; }
        if (b.classList.contains('p-hist')) {
          var p = CMS.state.parties[k];
          if (p && CMS.khata) CMS.khata.openPartyStatement(p.name);
          return;
        }
        if (b.classList.contains('p-edit')) { openEditPartyModal(k); return; }
        if (b.classList.contains('p-del')) {
          var pd = CMS.state.parties[k];
          if (pd && pd.partyId && CMS.state.partyPricing) {
            Object.keys(CMS.state.partyPricing).forEach(function (pk) {
              if (CMS.state.partyPricing[pk] && CMS.state.partyPricing[pk].partyId === pd.partyId) {
                delete CMS.state.partyPricing[pk];
              }
            });
            if (CMS.savePartyPricing) CMS.savePartyPricing();
          }
          if (!CMS.state.partyTombstones) CMS.state.partyTombstones = {};
          CMS.state.partyTombstones[k] = new Date().toISOString();
          delete CMS.state.parties[k];
          CMS.saveParties();
          render();
          CMS.showToast('Party deleted');
        }
      });
    }
    $('openCatalogPickerBtn').addEventListener('click', openCatalogPicker);
    $('pickPartyBtn').addEventListener('click', openPartyPicker);
    enrichFromMemos();
  }

  CMS.catalog = { init: init, render: render, syncDatalists: syncDatalists, enrichFromMemos: enrichFromMemos, openCatalogPicker: openCatalogPicker, openPartyPicker: openPartyPicker };
})();
