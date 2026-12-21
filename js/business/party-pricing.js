/* ==========================================================================
   CASH MEMO STUDIO v37.0 — PARTY-WISE ITEM & RATE MANAGEMENT
   Strict relational IDs (partyId + itemId) • Firm-isolated storage
   Zero impact on global catalog default rates, historical invoices, or FIFO costs
   ========================================================================== */
(function () {
  'use strict';

  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  function genId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normKey(s) {
    return String(s || '').trim().toUpperCase();
  }

  function getPricingMap() {
    if (!CMS.state.partyPricing || typeof CMS.state.partyPricing !== 'object' || Array.isArray(CMS.state.partyPricing)) {
      CMS.state.partyPricing = {};
    }
    return CMS.state.partyPricing;
  }

  function savePricingMap() {
    if (typeof CMS.savePartyPricing === 'function') {
      return CMS.savePartyPricing();
    }
    var fid = CMS.state.activeFirmId || 'firm_default_01';
    try {
      localStorage.setItem(CMS.firmKey(fid, 'partyPricing'), JSON.stringify(getPricingMap()));
      return true;
    } catch (e) {
      return false;
    }
  }

  function assocKey(partyId, itemId) {
    return String(partyId) + '__' + String(itemId);
  }

  function ensurePartyId(partyKey) {
    var parties = CMS.state.parties || {};
    var p = parties[partyKey];
    if (!p) return null;
    if (!p.partyId) {
      p.partyId = genId('pty');
      if (typeof CMS.saveParties === 'function') CMS.saveParties();
    }
    return p.partyId;
  }

  function ensureItemId(itemKey) {
    var catalog = CMS.state.catalog || {};
    var it = catalog[itemKey];
    if (!it) return null;
    if (!it.itemId) {
      it.itemId = genId('itm');
      if (typeof CMS.saveCatalog === 'function') CMS.saveCatalog();
    }
    return it.itemId;
  }

  function ensureStableIdsAndPricing() {
    var pChanged = false;
    var cChanged = false;
    var parties = CMS.state.parties || {};
    Object.keys(parties).forEach(function (k) {
      if (parties[k] && typeof parties[k] === 'object' && !parties[k].partyId) {
        parties[k].partyId = genId('pty');
        pChanged = true;
      }
    });
    var catalog = CMS.state.catalog || {};
    Object.keys(catalog).forEach(function (k) {
      if (catalog[k] && typeof catalog[k] === 'object' && !catalog[k].itemId) {
        catalog[k].itemId = genId('itm');
        cChanged = true;
      }
    });
    if (pChanged && typeof CMS.saveParties === 'function') CMS.saveParties();
    if (cChanged && typeof CMS.saveCatalog === 'function') CMS.saveCatalog();
    getPricingMap();
  }

  function getPartyById(partyId) {
    if (!partyId) return null;
    var parties = CMS.state.parties || {};
    var keys = Object.keys(parties);
    for (var i = 0; i < keys.length; i++) {
      var p = parties[keys[i]];
      if (p && p.partyId === partyId) return p;
    }
    return null;
  }

  function getPartyByName(name) {
    var nk = normKey(name);
    if (!nk) return null;
    var parties = CMS.state.parties || {};
    if (parties[nk]) {
      ensurePartyId(nk);
      return parties[nk];
    }
    var keys = Object.keys(parties);
    for (var i = 0; i < keys.length; i++) {
      var p = parties[keys[i]];
      if (p && normKey(p.name) === nk) {
        ensurePartyId(keys[i]);
        return p;
      }
    }
    return null;
  }

  function getItemById(itemId) {
    if (!itemId) return null;
    var catalog = CMS.state.catalog || {};
    var keys = Object.keys(catalog);
    for (var i = 0; i < keys.length; i++) {
      var it = catalog[keys[i]];
      if (it && it.itemId === itemId) return it;
    }
    return null;
  }

  function getItemByName(name) {
    var nk = normKey(name);
    if (!nk) return null;
    var catalog = CMS.state.catalog || {};
    if (catalog[nk]) {
      ensureItemId(nk);
      return catalog[nk];
    }
    var keys = Object.keys(catalog);
    for (var i = 0; i < keys.length; i++) {
      var it = catalog[keys[i]];
      if (it && normKey(it.name) === nk) {
        ensureItemId(keys[i]);
        return it;
      }
    }
    return null;
  }

  function getRateForPartyItem(partyId, itemId) {
    if (!partyId || !itemId) return null;
    var rec = getPricingMap()[assocKey(partyId, itemId)];
    if (!rec || rec.sellingRate === undefined || rec.sellingRate === null || isNaN(Number(rec.sellingRate))) {
      return null;
    }
    return Number(rec.sellingRate);
  }

  function getPartyItems(partyId) {
    if (!partyId) return [];
    var map = getPricingMap();
    var out = [];
    Object.keys(map).forEach(function (k) {
      var rec = map[k];
      if (!rec || rec.partyId !== partyId) return;
      var it = getItemById(rec.itemId);
      if (!it) return;
      out.push({
        itemId: rec.itemId,
        partyId: rec.partyId,
        name: it.name || '',
        hsn: it.hsn || '',
        unit: it.unit || 'PCS',
        globalRate: Number(it.rate) || 0,
        sellingRate: Number(rec.sellingRate) || 0,
        updatedAt: rec.updatedAt || '',
        notes: rec.notes || ''
      });
    });
    out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    return out;
  }

  function setRate(partyId, itemId, sellingRate, notes) {
    if (!partyId || !itemId) return false;
    var rateNum = Number(sellingRate);
    if (isNaN(rateNum) || rateNum < 0) return false;
    var map = getPricingMap();
    var k = assocKey(partyId, itemId);
    map[k] = {
      partyId: partyId,
      itemId: itemId,
      sellingRate: CMS.round2 ? CMS.round2(rateNum) : Math.round(rateNum * 100) / 100,
      updatedAt: new Date().toISOString(),
      notes: notes !== undefined ? String(notes || '').trim() : ((map[k] && map[k].notes) || '')
    };
    savePricingMap();
    return true;
  }

  function deleteAssociation(partyId, itemId) {
    var map = getPricingMap();
    var k = assocKey(partyId, itemId);
    if (map[k]) {
      delete map[k];
      savePricingMap();
      return true;
    }
    return false;
  }

  function addNewItemForParty(partyId, data) {
    if (!partyId || !data || !String(data.name || '').trim()) return null;
    var cleanName = String(data.name).trim();
    var nk = normKey(cleanName);
    var catalog = CMS.state.catalog || {};
    var item = getItemByName(cleanName);
    if (!item) {
      item = {
        itemId: genId('itm'),
        name: cleanName,
        hsn: String(data.hsn || '').trim(),
        unit: String(data.unit || 'PCS').trim().toUpperCase(),
        rate: Number(data.rate) || 0
      };
      catalog[nk] = item;
      if (typeof CMS.saveCatalog === 'function') CMS.saveCatalog();
    } else if (!item.itemId) {
      item.itemId = genId('itm');
      if (typeof CMS.saveCatalog === 'function') CMS.saveCatalog();
    }
    setRate(partyId, item.itemId, Number(data.rate) || 0, data.notes || '');
    if (CMS.catalog && typeof CMS.catalog.syncDatalists === 'function') CMS.catalog.syncDatalists();
    return item;
  }

  function getActiveEditorParty() {
    var el = $('clientName');
    var name = el ? String(el.value || '').trim() : '';
    if (!name) return null;
    return getPartyByName(name);
  }

  function updateEditorItemDatalist() {
    var idl = $('itemDescDatalist');
    if (!idl) return;
    var party = getActiveEditorParty();
    if (party && party.partyId) {
      var pItems = getPartyItems(party.partyId);
      if (pItems.length > 0) {
        idl.innerHTML = pItems.map(function (it) {
          return '<option value="' + CMS.esc(it.name) + '">₹' + CMS.esc(it.sellingRate) + ' (' + CMS.esc(it.unit) + ')</option>';
        }).join('');
        return;
      }
    }
    // Fallback to global catalog when walk-in or party has no saved items
    idl.innerHTML = Object.values(CMS.state.catalog || {}).slice(0, 150).map(function (c) {
      return '<option value="' + CMS.esc(c.name) + '"></option>';
    }).join('');
  }

  function applyPartyRatesToCurrentInvoice(partyId) {
    if (!partyId || !CMS.state || !Array.isArray(CMS.state.items)) return 0;
    var changed = 0;
    CMS.state.items.forEach(function (row) {
      if (!row || !String(row.description || '').trim()) return;
      var it = getItemByName(row.description);
      if (!it || !it.itemId) return;
      var r = getRateForPartyItem(partyId, it.itemId);
      if (r !== null && Number(row.rate) !== r) {
        row.rate = r;
        if (!row.hsn && it.hsn) row.hsn = it.hsn;
        if (!row.unit && it.unit) row.unit = it.unit;
        changed++;
      }
    });
    if (changed > 0 && CMS.editor) {
      if (CMS.editor.renderItemEditors) CMS.editor.renderItemEditors();
      if (CMS.editor.renderPreview) CMS.editor.renderPreview(true);
    }
    return changed;
  }

  function openAddItemModal(partyId, onSaved) {
    var party = getPartyById(partyId);
    if (!party) {
      if (CMS.showToast) CMS.showToast('Please select a saved party first.', 'error');
      return;
    }
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Party</label><input type="text" value="' + CMS.esc(party.name) + '" disabled></div>' +
      '<div class="field" style="margin-bottom:10px"><label>Item / Bearing Name</label><input id="ppNewName" type="text" placeholder="e.g. 6205 Bearing" list="itemDescDatalist"></div>' +
      '<div class="grid-3">' +
        '<div class="field"><label>HSN/SAC</label><input id="ppNewHsn" type="text" placeholder="8482"></div>' +
        '<div class="field"><label>Unit</label><input id="ppNewUnit" type="text" value="PCS"></div>' +
        '<div class="field"><label>Selling Rate (₹)</label><input id="ppNewRate" type="number" step="0.01" min="0" placeholder="0.00"></div>' +
      '</div>' +
      '<div class="field" style="margin-top:10px"><label>Notes (optional)</label><input id="ppNewNotes" type="text" placeholder="e.g. Special bulk rate"></div>';
    var foot = '<button type="button" class="btn" id="ppCancelBtn">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="ppSaveBtn">Save Party Item</button>';
    CMS.openGenericModal('Add Item for ' + party.name, body, foot, 'modal-sm');
    var nameEl = $('ppNewName');
    if (nameEl) {
      nameEl.addEventListener('change', function () {
        var existing = getItemByName(nameEl.value);
        if (existing) {
          if ($('ppNewHsn') && !$('ppNewHsn').value) $('ppNewHsn').value = existing.hsn || '';
          if ($('ppNewUnit')) $('ppNewUnit').value = existing.unit || 'PCS';
        }
      });
    }
    $('ppCancelBtn').addEventListener('click', function () { CMS.closeModal('genericModal'); });
    $('ppSaveBtn').addEventListener('click', function () {
      var nm = String($('ppNewName').value || '').trim();
      var rt = Number($('ppNewRate').value || 0);
      if (!nm) { CMS.showToast('Item name is required', 'error'); return; }
      if (isNaN(rt) || rt < 0) { CMS.showToast('Enter a valid selling rate', 'error'); return; }
      var item = addNewItemForParty(partyId, {
        name: nm,
        hsn: $('ppNewHsn').value,
        unit: $('ppNewUnit').value,
        rate: rt,
        notes: $('ppNewNotes').value
      });
      CMS.closeModal('genericModal');
      CMS.showToast('Saved "' + nm + '" at ₹' + rt + ' for ' + party.name);
      updateEditorItemDatalist();
      if (typeof onSaved === 'function') onSaved(item, rt);
    });
  }

  function renderPanel(containerId) {
    ensureStableIdsAndPricing();
    var container = $(containerId || 'partyPricingPanel');
    if (!container) return;
    var parties = Object.values(CMS.state.parties || {}).sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    var selectedPartyId = container.dataset.selectedPartyId || (parties[0] && parties[0].partyId) || '';
    if (selectedPartyId && !getPartyById(selectedPartyId)) {
      selectedPartyId = (parties[0] && parties[0].partyId) || '';
    }
    container.dataset.selectedPartyId = selectedPartyId;
    var searchVal = container.dataset.searchQuery || '';

    var partyOpts = parties.length
      ? parties.map(function (p) {
          return '<option value="' + CMS.esc(p.partyId) + '"' + (p.partyId === selectedPartyId ? ' selected' : '') + '>' + CMS.esc(p.name) + '</option>';
        }).join('')
      : '<option value="">No parties saved yet</option>';

    var items = selectedPartyId ? getPartyItems(selectedPartyId) : [];
    var q = normKey(searchVal);
    if (q) {
      items = items.filter(function (it) {
        return normKey(it.name).indexOf(q) !== -1 || normKey(it.hsn).indexOf(q) !== -1 || normKey(it.notes).indexOf(q) !== -1;
      });
    }

    var rowsHtml = '';
    if (!selectedPartyId) {
      rowsHtml = '<tr><td colspan="6" style="text-align:center;padding:24px;" class="muted">Create or select a party to manage party-wise selling rates.</td></tr>';
    } else if (!items.length) {
      rowsHtml = '<tr><td colspan="6" style="text-align:center;padding:24px;" class="muted">No items saved for this party yet. Click <strong>+ Add Item</strong> to add one.</td></tr>';
    } else {
      rowsHtml = items.map(function (it) {
        var diff = it.globalRate > 0 ? CMS.round2(it.sellingRate - it.globalRate) : 0;
        var diffTag = it.globalRate > 0 && Math.abs(diff) >= 0.01
          ? '<div style="font-size:10.5px;color:' + (diff < 0 ? 'var(--success)' : 'var(--warning)') + '">Global ₹' + CMS.money(it.globalRate) + ' (' + (diff > 0 ? '+' : '') + CMS.money(diff) + ')</div>'
          : (it.globalRate > 0 ? '<div class="muted" style="font-size:10.5px">Same as global</div>' : '');
        return '<tr>' +
          '<td><strong>' + CMS.esc(it.name) + '</strong>' + (it.notes ? '<div class="muted" style="font-size:11px">' + CMS.esc(it.notes) + '</div>' : '') + '</td>' +
          '<td>' + CMS.esc(it.hsn || '—') + '</td>' +
          '<td>' + CMS.esc(it.unit || 'PCS') + '</td>' +
          '<td style="text-align:right;font-weight:700;">₹' + CMS.money(it.sellingRate) + diffTag + '</td>' +
          '<td style="text-align:right;" class="muted">' + (it.updatedAt ? it.updatedAt.slice(0, 10) : '—') + '</td>' +
          '<td style="text-align:right;white-space:nowrap;">' +
            '<button type="button" class="btn btn-sm" data-pp-edit="' + CMS.esc(it.itemId) + '">Edit</button> ' +
            '<button type="button" class="btn btn-sm btn-danger" data-pp-del="' + CMS.esc(it.itemId) + '">Remove</button>' +
          '</td>' +
        '</tr>';
      }).join('');
    }

    var prevSrch = $('ppSearchInput');
    var restoreSearchFocus = prevSrch && document.activeElement === prevSrch;
    var caretStart = restoreSearchFocus ? prevSrch.selectionStart : null;
    var caretEnd = restoreSearchFocus ? prevSrch.selectionEnd : null;

    container.innerHTML =
      '<div class="card" style="padding:16px;">' +
        '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:14px;">' +
          '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;">' +
            '<div class="field" style="min-width:220px;"><label>Select Party</label><select id="ppPartySelect">' + partyOpts + '</select></div>' +
            '<div class="field" style="min-width:200px;"><label>Search Item / HSN</label><input id="ppSearchInput" type="search" value="' + CMS.esc(searchVal) + '" placeholder="e.g. 6205 or 8482"></div>' +
          '</div>' +
          '<button type="button" class="btn btn-primary" id="ppAddNewBtn"' + (selectedPartyId ? '' : ' disabled') + '>+ Add Item</button>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table">' +
          '<thead><tr><th>Item Name</th><th>HSN/SAC</th><th>Unit</th><th style="text-align:right;">Party Rate</th><th style="text-align:right;">Updated</th><th style="text-align:right;">Actions</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>' +
      '</div>';

    var sel = $('ppPartySelect');
    if (sel) sel.addEventListener('change', function () {
      container.dataset.selectedPartyId = sel.value;
      renderPanel(containerId);
    });
    var srch = $('ppSearchInput');
    if (srch) {
      if (restoreSearchFocus) {
        srch.focus();
        try { if (caretStart !== null && caretEnd !== null) srch.setSelectionRange(caretStart, caretEnd); } catch (e) {}
      }
      srch.addEventListener('input', function () {
        container.dataset.searchQuery = srch.value;
        renderPanel(containerId);
      });
    }
    var addBtn = $('ppAddNewBtn');
    if (addBtn) addBtn.addEventListener('click', function () {
      openAddItemModal(selectedPartyId, function () { renderPanel(containerId); });
    });
    container.querySelectorAll('[data-pp-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var itemId = btn.dataset.ppEdit;
        var it = getItemById(itemId);
        var cur = getRateForPartyItem(selectedPartyId, itemId);
        if (!it) return;
        var body = '<div class="field" style="margin-bottom:10px"><label>Item</label><input type="text" value="' + CMS.esc(it.name) + '" disabled></div>' +
          '<div class="field"><label>Selling Rate (₹)</label><input id="ppEditRateVal" type="number" step="0.01" min="0" value="' + CMS.esc(cur != null ? cur : 0) + '"></div>';
        var foot = '<button type="button" class="btn" id="ppEditCancel">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="ppEditSave">Update Rate</button>';
        CMS.openGenericModal('Edit Party Rate', body, foot, 'modal-sm');
        $('ppEditCancel').addEventListener('click', function () { CMS.closeModal('genericModal'); });
        $('ppEditSave').addEventListener('click', function () {
          var v = Number($('ppEditRateVal').value);
          if (isNaN(v) || v < 0) { CMS.showToast('Invalid rate', 'error'); return; }
          setRate(selectedPartyId, itemId, v);
          CMS.closeModal('genericModal');
          CMS.showToast('Updated rate for ' + it.name);
          renderPanel(containerId);
        });
      });
    });
    container.querySelectorAll('[data-pp-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var itemId = btn.dataset.ppDel;
        var it = getItemById(itemId);
        var ok = confirm('Remove "' + (it ? it.name : 'this item') + '" from this party\'s pricing list?\n(The global catalog item and other parties\' rates will NOT be deleted.)');
        if (!ok) return;
        deleteAssociation(selectedPartyId, itemId);
        CMS.showToast('Removed party-specific rate');
        renderPanel(containerId);
      });
    });
  }

  function saveRatesFromInvoice(partyInfo, items) {
    if (!partyInfo || !String(partyInfo.name || '').trim() || !Array.isArray(items) || !items.length) return 0;
    ensureStableIdsAndPricing();
    var pName = String(partyInfo.name).trim();
    var pk = normKey(pName);
    var parties = CMS.state.parties || {};
    var party = getPartyByName(pName);
    if (!party) {
      var gstin = String(partyInfo.gstin || '').trim().toUpperCase();
      party = {
        partyId: genId('pty'),
        name: pName,
        location: String(partyInfo.location || '').trim(),
        mobile: String(partyInfo.mobile || '').trim(),
        gstin: gstin,
        state: String(partyInfo.state || (CMS.extractStateFromGstin ? CMS.extractStateFromGstin(gstin) : '') || '').trim(),
        pan: String(partyInfo.pan || (CMS.extractPanFromGstin ? CMS.extractPanFromGstin(gstin) : '') || '').trim()
      };
      parties[pk] = party;
      if (typeof CMS.saveParties === 'function') CMS.saveParties();
    } else if (!party.partyId) {
      party.partyId = genId('pty');
      if (typeof CMS.saveParties === 'function') CMS.saveParties();
    }

    var savedCount = 0;
    var catalog = CMS.state.catalog || {};
    var catChanged = false;
    items.forEach(function (row) {
      var desc = String((row && row.description) || '').trim();
      var rate = Number(row && row.rate);
      if (!desc || !Number.isFinite(rate) || rate <= 0) return;
      var ik = normKey(desc);
      var item = getItemByName(desc);
      if (!item) {
        item = {
          itemId: genId('itm'),
          name: desc,
          hsn: String((row && row.hsn) || '').trim(),
          unit: String((row && row.unit) || 'PCS').trim().toUpperCase(),
          rate: CMS.round2 ? CMS.round2(rate) : rate
        };
        catalog[ik] = item;
        catChanged = true;
      } else if (!item.itemId) {
        item.itemId = genId('itm');
        catChanged = true;
      }
      var existingRate = getRateForPartyItem(party.partyId, item.itemId);
      var roundedRate = CMS.round2 ? CMS.round2(rate) : Math.round(rate * 100) / 100;
      if (existingRate === null || Math.abs(existingRate - roundedRate) >= 0.005) {
        setRate(party.partyId, item.itemId, roundedRate);
        savedCount++;
      }
    });
    if (catChanged && typeof CMS.saveCatalog === 'function') CMS.saveCatalog();
    if (CMS.catalog && typeof CMS.catalog.syncDatalists === 'function') CMS.catalog.syncDatalists();
    updateEditorItemDatalist();
    return savedCount;
  }

  CMS.partyPricing = {
    ensureStableIdsAndPricing: ensureStableIdsAndPricing,
    getPartyById: getPartyById,
    getPartyByName: getPartyByName,
    getItemById: getItemById,
    getItemByName: getItemByName,
    getRateForPartyItem: getRateForPartyItem,
    getPartyItems: getPartyItems,
    setRate: setRate,
    deleteAssociation: deleteAssociation,
    addNewItemForParty: addNewItemForParty,
    saveRatesFromInvoice: saveRatesFromInvoice,
    applyPartyRatesToCurrentInvoice: applyPartyRatesToCurrentInvoice,
    updateEditorItemDatalist: updateEditorItemDatalist,
    openAddItemModal: openAddItemModal,
    render: renderPanel
  };

  function bootPartyPricing() {
    ensureStableIdsAndPricing();
    if ($('partyPricingPanel')) renderPanel('partyPricingPanel');
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootPartyPricing);
  } else {
    bootPartyPricing();
  }
})();
