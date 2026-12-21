/* ==========================================================================
   CASH MEMO STUDIO v37.1 — ADVANCED PARTY-WISE ITEM & RATE MANAGEMENT
   Relational IDs (partyId, itemId, partyItemPricing) • Per-Firm Isolation
   Rate History Audit • Bulk Clone/Adjust • Margin Insights • CSV Export/Import
   Conflict Resolution Modal • Snapshot-Locked Historical Invoices
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var MOD_PARTY_PRICING = 'party_pricing_v1';
  var MOD_ITEM_MASTER = 'item_master_v1';
  var MOD_PARTY_META = 'party_id_map_v1';
  var MOD_RATE_HISTORY = 'party_rate_history_v1';

  var selectedEditorPartyId = '';
  var selectedManagePartyId = '';
  var selectedConditionFilter = 'all';
  var selectedBrandFilter = 'all';

  function firmId() {
    return (CMS.state && CMS.state.activeFirmId) || 'firm_default_01';
  }

  function loadObj(mod) {
    try {
      var raw = localStorage.getItem(CMS.firmKey(firmId(), mod));
      var parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) { return {}; }
  }

  function saveObj(mod, obj) {
    return CMS.safeSetItem(CMS.firmKey(firmId(), mod), JSON.stringify(obj || {}));
  }

  function loadArr(mod) {
    try {
      var raw = localStorage.getItem(CMS.firmKey(firmId(), mod));
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveArr(mod, arr) {
    return CMS.safeSetItem(CMS.firmKey(firmId(), mod), JSON.stringify(arr || []));
  }

  function slugId(prefix, label) {
    var clean = String(label || 'id').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14) || 'rec';
    return prefix + '_' + clean + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeName(s) {
    return String(s || '').trim().toUpperCase();
  }

  function getPartyPricingMap() { return loadObj(MOD_PARTY_PRICING); }
  function savePartyPricingMap(m) { return saveObj(MOD_PARTY_PRICING, m); }

  function getItemMasterMap() { return loadObj(MOD_ITEM_MASTER); }
  function saveItemMasterMap(m) { return saveObj(MOD_ITEM_MASTER, m); }

  function getPartyIdMap() { return loadObj(MOD_PARTY_META); }
  function savePartyIdMap(m) { return saveObj(MOD_PARTY_META, m); }

  function getRateHistory() { return loadArr(MOD_RATE_HISTORY); }
  function saveRateHistory(arr) { return saveArr(MOD_RATE_HISTORY, (arr || []).slice(0, 1000)); }

  function appendRateHistory(entry) {
    var hist = getRateHistory();
    hist.unshift(Object.assign({
      id: 'RH-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(Math.random() * 90 + 10),
      at: new Date().toISOString()
    }, entry));
    saveRateHistory(hist);
  }

  function inferBrand(name) {
    var up = normalizeName(name);
    var brands = ['SKF', 'FAG', 'INA', 'TIMKEN', 'NSK', 'KOYO', 'NTN', 'NACHI', 'RHP', 'STIEBER', 'RINGSPAN', 'KAYDON', 'DODGE', 'SEALMASTER', 'LINK-BELT'];
    for (var i = 0; i < brands.length; i++) {
      if (up.indexOf(brands[i]) !== -1) return brands[i];
    }
    return '';
  }

  function ensurePartyId(partyName, meta) {
    var norm = normalizeName(partyName);
    if (!norm) return '';
    var map = getPartyIdMap();
    var existingKey = Object.keys(map).find(function (pid) {
      return normalizeName(map[pid].normName || map[pid].name) === norm;
    });
    if (existingKey) {
      if (meta && meta.name) map[existingKey].name = String(meta.name).trim();
      if (meta && meta.mobile != null) map[existingKey].mobile = String(meta.mobile || '').trim();
      if (meta && meta.gstin != null) map[existingKey].gstin = String(meta.gstin || '').trim().toUpperCase();
      if (meta && meta.address != null) map[existingKey].address = String(meta.address || '').trim();
      savePartyIdMap(map);
      return existingKey;
    }
    var pid = slugId('party', partyName);
    map[pid] = {
      partyId: pid,
      name: String(partyName || '').trim(),
      normName: norm,
      mobile: (meta && meta.mobile) || '',
      gstin: (meta && meta.gstin) || '',
      address: (meta && meta.address) || '',
      updatedAt: new Date().toISOString()
    };
    savePartyIdMap(map);
    return pid;
  }

  function ensureGlobalItem(opts) {
    var o = opts || {};
    var name = String(o.name || '').trim();
    if (!name) return null;
    var norm = normalizeName(name);
    var items = getItemMasterMap();
    var foundId = Object.keys(items).find(function (id) {
      return normalizeName(items[id].name) === norm;
    });
    var now = new Date().toISOString();
    var defHsn = (CMS.state && CMS.state.gstCfg && CMS.state.gstCfg.defaultHsn) || '84821090';
    var defUnit = (CMS.state && CMS.state.gstCfg && CMS.state.gstCfg.defaultUnit) || 'PCS';

    if (foundId) {
      var rec = items[foundId];
      if (o.hsn) rec.hsn = String(o.hsn).trim();
      if (o.unit) rec.unit = String(o.unit).trim().toUpperCase();
      if (o.brand) rec.brand = String(o.brand).trim().toUpperCase();
      if (o.condition) rec.condition = String(o.condition).trim();
      if (o.defaultRate != null && Number(o.defaultRate) > 0 && !rec.defaultRate) rec.defaultRate = Number(o.defaultRate);
      rec.updatedAt = now;
      items[foundId] = rec;
      saveItemMasterMap(items);
      return rec;
    }

    var itemId = slugId('item', name);
    var newItem = {
      itemId: itemId,
      name: name,
      brand: String(o.brand || inferBrand(name) || '').trim().toUpperCase(),
      condition: String(o.condition || 'New').trim(),
      hsn: String(o.hsn || defHsn || '').trim(),
      unit: String(o.unit || defUnit || 'PCS').trim().toUpperCase(),
      defaultRate: Math.max(0, Number(o.defaultRate) || 0),
      updatedAt: now
    };
    items[itemId] = newItem;
    saveItemMasterMap(items);

    if (CMS.state && CMS.state.catalog && !CMS.state.catalog[norm]) {
      CMS.state.catalog[norm] = {
        itemId: itemId,
        name: name,
        hsn: newItem.hsn,
        unit: newItem.unit,
        rate: newItem.defaultRate
      };
      CMS.saveCatalog();
    }
    return newItem;
  }

  function syncFromCatalogAndParties() {
    var parties = (CMS.state && CMS.state.parties) || {};
    Object.keys(parties).forEach(function (k) {
      var p = parties[k];
      if (p && p.name) ensurePartyId(p.name, p);
    });
    var catalog = (CMS.state && CMS.state.catalog) || {};
    Object.keys(catalog).forEach(function (k) {
      var it = catalog[k];
      if (it && it.name) {
        var rec = ensureGlobalItem({ name: it.name, hsn: it.hsn, unit: it.unit, defaultRate: it.rate });
        if (rec && !it.itemId) it.itemId = rec.itemId;
      }
    });
  }

  function pricingKey(partyId, itemId) {
    return String(partyId) + '::' + String(itemId);
  }

  function getLatestPurchaseCostForItem(itemName) {
    if (!CMS.bearingSuite || !CMS.bearingSuite.ledger) return null;
    var target = normalizeName(itemName);
    var bearings = CMS.bearingSuite.ledger.getBearings();
    var bestCost = null;
    Object.keys(bearings).forEach(function (k) {
      var b = bearings[k];
      if (!b) return;
      var label = normalizeName((b.brand || '') + ' ' + (b.partNo || ''));
      if (label === target || normalizeName(b.partNo) === target || target.indexOf(normalizeName(b.partNo)) !== -1) {
        var lots = Array.isArray(b.lots) ? b.lots : [];
        if (lots.length) {
          var last = lots[lots.length - 1];
          if (Number.isFinite(Number(last.purchasePrice))) bestCost = Number(last.purchasePrice);
        }
      }
    });
    return bestCost;
  }

  function setPartyItemRate(partyId, itemId, sellingRate, notes, opts) {
    var o = opts || {};
    if (!partyId || !itemId) throw new Error('Party and item are required.');
    var rate = Math.max(0, Number(sellingRate) || 0);
    var map = getPartyPricingMap();
    var key = pricingKey(partyId, itemId);
    var existing = map[key];
    if (existing && !o.allowOverwrite && !o.forceUpdate) {
      return { updated: false, conflict: true, existing: existing };
    }
    var now = new Date().toISOString();
    var prevRate = existing ? Number(existing.sellingRate) : null;
    var entry = {
      partyId: partyId,
      itemId: itemId,
      sellingRate: rate,
      notes: notes != null ? String(notes).trim() : (existing ? existing.notes || '' : ''),
      updatedAt: now
    };
    map[key] = entry;
    savePartyPricingMap(map);

    var pName = (getPartyIdMap()[partyId] && getPartyIdMap()[partyId].name) || partyId;
    var iName = (getItemMasterMap()[itemId] && getItemMasterMap()[itemId].name) || itemId;
    appendRateHistory({
      partyId: partyId,
      partyName: pName,
      itemId: itemId,
      itemName: iName,
      oldRate: prevRate,
      newRate: rate,
      source: o.source || (existing ? 'UPDATE' : 'CREATE'),
      ref: o.ref || ''
    });
    return { updated: true, entry: entry };
  }

  function removePartyItemAssociation(partyId, itemId) {
    var map = getPartyPricingMap();
    var key = pricingKey(partyId, itemId);
    if (map[key]) {
      var prev = map[key];
      delete map[key];
      savePartyPricingMap(map);
      var pName = (getPartyIdMap()[partyId] && getPartyIdMap()[partyId].name) || partyId;
      var iName = (getItemMasterMap()[itemId] && getItemMasterMap()[itemId].name) || itemId;
      appendRateHistory({
        partyId: partyId, partyName: pName, itemId: itemId, itemName: iName,
        oldRate: prev.sellingRate, newRate: null, source: 'DELETE'
      });
      return true;
    }
    return false;
  }

  function getPartyItems(partyId, query) {
    if (!partyId) return [];
    var map = getPartyPricingMap();
    var items = getItemMasterMap();
    var q = String(query || '').trim().toLowerCase();
    var out = [];
    Object.keys(map).forEach(function (k) {
      var entry = map[k];
      if (!entry || entry.partyId !== partyId) return;
      var item = items[entry.itemId];
      if (!item) return;
      var cond = item.condition || 'New';
      var brand = item.brand || inferBrand(item.name) || '';
      if (selectedConditionFilter !== 'all' && cond !== selectedConditionFilter) return;
      if (selectedBrandFilter !== 'all' && brand !== selectedBrandFilter) return;
      if (q && [item.name, item.hsn, item.unit, brand, cond, entry.notes].join(' ').toLowerCase().indexOf(q) === -1) return;
      var cost = getLatestPurchaseCostForItem(item.name);
      var marginPct = (cost != null && cost > 0) ? (((Number(entry.sellingRate) - cost) / cost) * 100) : null;
      out.push({
        itemId: item.itemId,
        partyId: partyId,
        name: item.name,
        brand: brand,
        condition: cond,
        hsn: item.hsn || '',
        unit: item.unit || 'PCS',
        defaultRate: Number(item.defaultRate) || 0,
        sellingRate: Number(entry.sellingRate) || 0,
        latestCost: cost,
        marginPct: marginPct,
        notes: entry.notes || '',
        updatedAt: entry.updatedAt || ''
      });
    });
    return out.sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  function getRateForPartyAndItem(partyNameOrId, itemNameOrId) {
    var partyId = partyNameOrId && partyNameOrId.indexOf('party_') === 0 ? partyNameOrId : ensurePartyId(partyNameOrId);
    if (!partyId) return null;
    var items = getItemMasterMap();
    var itemId = (itemNameOrId && items[itemNameOrId]) ? itemNameOrId : null;
    if (!itemId) {
      var norm = normalizeName(itemNameOrId);
      itemId = Object.keys(items).find(function (id) { return normalizeName(items[id].name) === norm; }) || '';
    }
    if (!itemId) return null;
    var entry = getPartyPricingMap()[pricingKey(partyId, itemId)];
    if (!entry) return null;
    var it = items[itemId];
    return {
      partyId: partyId,
      itemId: itemId,
      name: it.name,
      hsn: it.hsn || '',
      unit: it.unit || 'PCS',
      sellingRate: Number(entry.sellingRate) || 0,
      updatedAt: entry.updatedAt || ''
    };
  }

  function bulkAdjustPartyRates(partyId, percentDelta, opts) {
    var o = opts || {};
    var pct = Number(percentDelta);
    if (!partyId || !Number.isFinite(pct)) throw new Error('Valid percentage required.');
    var map = getPartyPricingMap();
    var count = 0;
    Object.keys(map).forEach(function (k) {
      var e = map[k];
      if (!e || e.partyId !== partyId) return;
      var nextRate = CMS.round2(Math.max(0, Number(e.sellingRate) * (1 + pct / 100)));
      setPartyItemRate(partyId, e.itemId, nextRate, e.notes, { forceUpdate: true, source: 'BULK_' + (pct >= 0 ? '+' : '') + pct + '%' });
      count++;
    });
    return count;
  }

  function clonePartyPriceList(sourcePartyId, targetPartyId, percentDelta) {
    if (!sourcePartyId || !targetPartyId || sourcePartyId === targetPartyId) throw new Error('Choose two different parties.');
    var pct = Number(percentDelta) || 0;
    var srcItems = getPartyItems(sourcePartyId, '');
    var count = 0;
    srcItems.forEach(function (it) {
      var rate = CMS.round2(Math.max(0, it.sellingRate * (1 + pct / 100)));
      setPartyItemRate(targetPartyId, it.itemId, rate, it.notes, { forceUpdate: true, source: 'CLONE_FROM_' + sourcePartyId });
      count++;
    });
    return count;
  }

  function exportPartyPricingCsv(partyId) {
    var pName = (getPartyIdMap()[partyId] && getPartyIdMap()[partyId].name) || 'All_Parties';
    var rows = partyId ? getPartyItems(partyId, '') : [];
    var lines = [['Party', 'Item', 'Brand', 'Condition', 'HSN', 'Unit', 'SellingRate', 'LatestLotCost', 'MarginPct', 'Notes'].map(CMS.sanitizeCsvCell)];
    rows.forEach(function (r) {
      lines.push([pName, r.name, r.brand, r.condition, r.hsn, r.unit, r.sellingRate, r.latestCost != null ? r.latestCost : '', r.marginPct != null ? r.marginPct.toFixed(1) : '', r.notes].map(CMS.sanitizeCsvCell));
    });
    var blob = new Blob(['﻿' + lines.map(function (r) { return r.join(','); }).join('
')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Party_Pricing_' + pName.replace(/[^a-zA-Z0-9]+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function importPartyPricingCsvText(csvText, targetPartyId) {
    var lines = String(csvText || '').split(/?
/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 2) return 0;
    var count = 0;
    for (var i = 1; i < lines.length; i++) {
      var cols = lines[i].match(/("([^"]|"")*"|[^,]+)/g) || [];
      var clean = cols.map(function (c) { return c.replace(/^"|"$/g, '').replace(/""/g, '"').trim(); });
      var pName = clean[0];
      var iName = clean[1];
      var rate = Number(clean[6] != null ? clean[6] : clean[2]);
      if (!iName || !Number.isFinite(rate) || rate < 0) continue;
      var pid = targetPartyId || ensurePartyId(pName || 'Party');
      if (!pid) continue;
      var item = ensureGlobalItem({ name: iName, brand: clean[2] || '', condition: clean[3] || 'New', hsn: clean[4] || '', unit: clean[5] || 'PCS', defaultRate: rate });
      setPartyItemRate(pid, item.itemId, rate, clean[9] || '', { forceUpdate: true, source: 'CSV_IMPORT' });
      count++;
    }
    return count;
  }

  function renameParty(partyId, newName) {
    var map = getPartyIdMap();
    if (!map[partyId]) return false;
    map[partyId].name = String(newName || '').trim();
    map[partyId].normName = normalizeName(newName);
    map[partyId].updatedAt = new Date().toISOString();
    savePartyIdMap(map);
    return true;
  }

  function renameItem(itemId, newName) {
    var items = getItemMasterMap();
    if (!items[itemId]) return false;
    items[itemId].name = String(newName || '').trim();
    items[itemId].updatedAt = new Date().toISOString();
    saveItemMasterMap(items);
    return true;
  }

  function deletePartyPricingData(partyId) {
    if (!partyId) return;
    var map = getPartyPricingMap();
    Object.keys(map).forEach(function (k) {
      if (map[k] && map[k].partyId === partyId) delete map[k];
    });
    savePartyPricingMap(map);
    var pmap = getPartyIdMap();
    if (pmap[partyId]) { delete pmap[partyId]; savePartyIdMap(pmap); }
  }

  function exportFirmPricingBundle() {
    return {
      partyPricing: getPartyPricingMap(),
      itemMaster: getItemMasterMap(),
      partyIdMap: getPartyIdMap(),
      rateHistory: getRateHistory()
    };
  }

  function importFirmPricingBundle(bundle, opts) {
    var o = opts || {};
    if (!bundle || typeof bundle !== 'object') return;
    var curPricing = o.replaceExisting ? {} : getPartyPricingMap();
    var curItems = o.replaceExisting ? {} : getItemMasterMap();
    var curParties = o.replaceExisting ? {} : getPartyIdMap();
    var curHist = o.replaceExisting ? [] : getRateHistory();

    if (bundle.itemMaster && typeof bundle.itemMaster === 'object') {
      Object.keys(bundle.itemMaster).forEach(function (k) {
        var inc = bundle.itemMaster[k];
        if (!inc) return;
        var prev = curItems[k];
        if (!prev || Date.parse(inc.updatedAt || 0) >= Date.parse(prev.updatedAt || 0)) curItems[k] = inc;
      });
    }
    if (bundle.partyIdMap && typeof bundle.partyIdMap === 'object') {
      Object.keys(bundle.partyIdMap).forEach(function (k) {
        var inc = bundle.partyIdMap[k];
        if (!inc) return;
        var prev = curParties[k];
        if (!prev || Date.parse(inc.updatedAt || 0) >= Date.parse(prev.updatedAt || 0)) curParties[k] = inc;
      });
    }
    if (bundle.partyPricing && typeof bundle.partyPricing === 'object') {
      Object.keys(bundle.partyPricing).forEach(function (k) {
        var inc = bundle.partyPricing[k];
        if (!inc) return;
        var prev = curPricing[k];
        if (!prev || Date.parse(inc.updatedAt || 0) >= Date.parse(prev.updatedAt || 0)) curPricing[k] = inc;
      });
    }
    if (Array.isArray(bundle.rateHistory)) {
      var seen = {};
      curHist.forEach(function (h) { if (h && h.id) seen[h.id] = true; });
      bundle.rateHistory.forEach(function (h) {
        if (h && h.id && !seen[h.id]) { curHist.push(h); seen[h.id] = true; }
      });
    }
    saveItemMasterMap(curItems);
    savePartyIdMap(curParties);
    savePartyPricingMap(curPricing);
    saveRateHistory(curHist);
  }

  // Editor strip: quick-add, party rate compare modal, apply party rates, clear without leakage
  function renderEditorPartyPricingStrip() {
    var editorCol = document.querySelector('#viewEditor .editor-col');
    if (!editorCol) return;
    var strip = document.getElementById('partyPricingEditorStrip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'partyPricingEditorStrip';
      strip.className = 'card';
      strip.style.padding = '12px 14px';
      var firstCard = editorCol.querySelector('.card');
      if (firstCard && firstCard.nextSibling) editorCol.insertBefore(strip, firstCard.nextSibling);
      else editorCol.appendChild(strip);
    }

    var clientInp = $('clientName');
    var partyName = clientInp ? String(clientInp.value || '').trim() : '';
    if (!partyName) {
      selectedEditorPartyId = '';
      strip.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '<div><strong style="font-size:13px">Party-Wise Pricing</strong> <span class="muted" style="font-size:12px">Walk-in / Global catalog rates active</span></div>' +
          '<button type="button" class="btn btn-sm" id="ppOpenManagerBtn">Manage Party Rates</button>' +
        '</div>';
      if ($('ppOpenManagerBtn')) $('ppOpenManagerBtn').addEventListener('click', function () { CMS.switchView('party_pricing'); });
      return;
    }

    var pid = ensurePartyId(partyName, {
      mobile: $('clientMobile') ? $('clientMobile').value : '',
      gstin: $('gstBuyerGstin') ? $('gstBuyerGstin').value : '',
      address: $('location') ? $('location').value : ''
    });
    var prevPartyChanged = selectedEditorPartyId && selectedEditorPartyId !== pid;
    selectedEditorPartyId = pid;

    var pItems = getPartyItems(pid, '');
    strip.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">' +
        '<div><span class="badge badge-primary">Party Rates</span> <strong style="font-size:13px">' + CMS.esc(partyName) + '</strong> <span class="muted" style="font-size:12px">(' + pItems.length + ' saved items)</span></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          (prevPartyChanged && pItems.length ? '<button type="button" class="btn btn-sm" id="ppApplyToBillBtn">Apply Party Rates to Bill</button>' : '') +
          '<button type="button" class="btn btn-sm btn-primary" id="ppAddPartyItemBtn">+ Add Party Item</button>' +
          '<button type="button" class="btn btn-sm" id="ppClearPartyBtn">Clear</button>' +
        '</div>' +
      '</div>' +
      (pItems.length
        ? '<div style="display:flex;gap:6px;flex-wrap:wrap">' + pItems.slice(0, 8).map(function (it) {
            return '<button type="button" class="btn btn-sm pp-quick-add" data-iid="' + CMS.esc(it.itemId) + '" title="Add ' + CMS.esc(it.name) + ' at ₹' + CMS.money(it.sellingRate) + '">' +
              CMS.esc(it.name) + ' • <strong>₹' + CMS.money(it.sellingRate, 0) + '</strong></button>';
          }).join('') + '</div>'
        : '<div class="muted" style="font-size:12px">No saved items for this party yet. Add a party-specific item or save a bill to auto-record rates.</div>');

    if ($('ppClearPartyBtn')) {
      $('ppClearPartyBtn').addEventListener('click', function () {
        if ($('clientName')) $('clientName').value = '';
        if ($('location')) $('location').value = '';
        if ($('clientMobile')) $('clientMobile').value = '';
        selectedEditorPartyId = '';
        renderEditorPartyPricingStrip();
        if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(true);
      });
    }
    if ($('ppOpenManagerBtn')) $('ppOpenManagerBtn').addEventListener('click', function () { CMS.switchView('party_pricing'); });
    if ($('ppAddPartyItemBtn')) $('ppAddPartyItemBtn').addEventListener('click', function () { openAddPartyItemModal(pid, partyName, true); });
    if ($('ppApplyToBillBtn')) {
      $('ppApplyToBillBtn').addEventListener('click', function () {
        var applied = 0;
        (CMS.state.items || []).forEach(function (row) {
          if (!row || !row.description) return;
          var hit = getRateForPartyAndItem(pid, row.description);
          if (hit) {
            row.rate = hit.sellingRate;
            if (hit.hsn) row.hsn = hit.hsn;
            if (hit.unit) row.unit = hit.unit;
            applied++;
          }
        });
        if (CMS.editor && CMS.editor.renderItemEditors) CMS.editor.renderItemEditors();
        if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(true);
        CMS.showToast('Applied ' + applied + ' party rates to current bill');
      });
    }
    strip.querySelectorAll('.pp-quick-add').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var items = getPartyItems(pid, '');
        var hit = items.find(function (x) { return x.itemId === btn.dataset.iid; });
        if (!hit) return;
        var list = CMS.state.items;
        var last = list[list.length - 1];
        if (last && !String(last.description || '').trim() && !last.rate) {
          last.description = hit.name; last.hsn = hit.hsn; last.unit = hit.unit; last.rate = hit.sellingRate;
        } else {
          list.push({ description: hit.name, hsn: hit.hsn, unit: hit.unit, qty: 1, rate: hit.sellingRate });
        }
        if (CMS.editor && CMS.editor.renderItemEditors) CMS.editor.renderItemEditors();
        if (CMS.editor && CMS.editor.renderPreview) CMS.editor.renderPreview(true);
      });
    });
  }

  function openAddPartyItemModal(partyId, partyName, addToBill) {
    var globalItems = Object.values(getItemMasterMap()).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var opts = '<option value="">-- New Global Item (or type name) --</option>' +
      globalItems.map(function (g) { return '<option value="' + CMS.esc(g.itemId) + '">' + CMS.esc(g.name) + ' (HSN: ' + CMS.esc(g.hsn || '—') + ')</option>'; }).join('');
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Reuse Existing Global Item</label><select id="ppExistingItemSel">' + opts + '</select></div>' +
      '<div class="field" style="margin-bottom:10px"><label>Item Name *</label><input id="ppItemName" type="text" placeholder="e.g. 6205 Bearing"></div>' +
      '<div class="grid-3" style="margin-bottom:10px">' +
        '<div class="field"><label>HSN/SAC</label><input id="ppItemHsn" type="text" placeholder="84821090"></div>' +
        '<div class="field"><label>Unit</label><input id="ppItemUnit" type="text" value="PCS" style="text-transform:uppercase"></div>' +
        '<div class="field"><label>Party Rate (₹) *</label><input id="ppItemRate" type="number" min="0" step="0.01" placeholder="100"></div>' +
      '</div>' +
      '<div class="field"><label>Notes (Optional)</label><input id="ppItemNotes" type="text" placeholder="Contract / bulk rate note"></div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="ppSavePartyItemBtn">Save for ' + CMS.esc(partyName || 'Party') + '</button>';
    CMS.openGenericModal('Add Party Item — ' + (partyName || 'Party'), body, foot);

    $('ppExistingItemSel').addEventListener('change', function () {
      var id = this.value;
      var hit = getItemMasterMap()[id];
      if (hit) {
        $('ppItemName').value = hit.name;
        $('ppItemHsn').value = hit.hsn || '';
        $('ppItemUnit').value = hit.unit || 'PCS';
        if (!$('ppItemRate').value && hit.defaultRate) $('ppItemRate').value = hit.defaultRate;
      }
    });

    $('ppSavePartyItemBtn').addEventListener('click', function () {
      var name = ($('ppItemName').value || '').trim();
      var rate = Number($('ppItemRate').value);
      if (!name || !Number.isFinite(rate) || rate < 0) {
        CMS.showToast('Enter item name and valid rate', 'error');
        return;
      }
      var item = ensureGlobalItem({ name: name, hsn: ($('ppItemHsn').value || '').trim(), unit: ($('ppItemUnit').value || 'PCS').trim().toUpperCase(), defaultRate: rate });
      setPartyItemRate(partyId, item.itemId, rate, ($('ppItemNotes').value || '').trim(), { forceUpdate: true, source: 'MODAL_ADD' });
      CMS.closeModal('genericModal');
      CMS.showToast('Saved "' + item.name + '" at ₹' + CMS.money(rate) + ' for ' + partyName);
      if (addToBill && CMS.state && CMS.editor) {
        CMS.state.items.push({ description: item.name, hsn: item.hsn, unit: item.unit, qty: 1, rate: rate });
        CMS.editor.renderItemEditors();
        CMS.editor.renderPreview(true);
      }
      renderEditorPartyPricingStrip();
      renderPartyPricingView();
    });
  }

  function openClonePriceListModal(sourcePartyId, partyList) {
    var opts = partyList.filter(function (p) { return p.partyId !== sourcePartyId; })
      .map(function (p) { return '<option value="' + CMS.esc(p.partyId) + '">' + CMS.esc(p.name) + '</option>'; }).join('');
    if (!opts) { CMS.showToast('Add another party first to clone price list', 'error'); return; }
    var body =
      '<div class="field" style="margin-bottom:10px"><label>Target Party</label><select id="ppCloneTargetSel">' + opts + '</select></div>' +
      '<div class="field"><label>Rate Adjustment (%)</label><input id="ppClonePct" type="number" step="0.5" value="0" placeholder="e.g. 5 for +5%, -5 for -5%"></div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="ppCloneExecBtn">Clone Rates</button>';
    CMS.openGenericModal('Clone Party Price List', body, foot, 'modal-sm');
    $('ppCloneExecBtn').addEventListener('click', function () {
      var n = clonePartyPriceList(sourcePartyId, $('ppCloneTargetSel').value, Number($('ppClonePct').value) || 0);
      CMS.closeModal('genericModal');
      CMS.showToast('Cloned ' + n + ' party rates');
      renderPartyPricingView();
    });
  }

  function renderPartyPricingView() {
    var host = $('viewPartyPricing');
    if (!host) return;
    syncFromCatalogAndParties();
    var pMap = getPartyIdMap();
    var parties = Object.values(CMS.state.parties || {});
    var partyList = parties.map(function (p) {
      var pid = ensurePartyId(p.name, p);
      return { partyId: pid, name: p.name, mobile: p.mobile || '', gstin: p.gstin || '', location: p.location || '' };
    });
    Object.keys(pMap).forEach(function (pid) {
      if (!partyList.some(function (x) { return x.partyId === pid; })) {
        partyList.push({ partyId: pid, name: pMap[pid].name, mobile: pMap[pid].mobile || '', gstin: pMap[pid].gstin || '', location: pMap[pid].address || '' });
      }
    });
    partyList.sort(function (a, b) { return a.name.localeCompare(b.name); });

    if (!selectedManagePartyId && partyList.length) selectedManagePartyId = partyList[0].partyId;
    var activeParty = partyList.find(function (x) { return x.partyId === selectedManagePartyId; }) || null;
    var q = ($('ppSearchInput') ? $('ppSearchInput').value : '') || '';
    var items = activeParty ? getPartyItems(activeParty.partyId, q) : [];

    var avgMargin = items.length ? (items.filter(function (x) { return x.marginPct != null; }).reduce(function (s, x, _, arr) { return s + x.marginPct / Math.max(1, arr.length); }, 0)) : null;
    var recentHist = getRateHistory().filter(function (h) { return !activeParty || h.partyId === activeParty.partyId; }).slice(0, 6);

    var opts = '<option value="">-- Select Party --</option>' + partyList.map(function (p) {
      return '<option value="' + CMS.esc(p.partyId) + '"' + (p.partyId === selectedManagePartyId ? ' selected' : '') + '>' + CMS.esc(p.name) + '</option>';
    }).join('');

    host.innerHTML =
      '<div class="kpi-grid-3" style="margin-bottom:14px">' +
        '<div class="kpi-card"><div class="kpi-label">Active Party SKUs</div><div class="kpi-value">' + items.length + '</div><div class="kpi-sub">' + CMS.esc(activeParty ? activeParty.name : 'None') + '</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Avg Lot Margin</div><div class="kpi-value">' + (avgMargin != null ? avgMargin.toFixed(1) + '%' : '—') + '</div><div class="kpi-sub">Based on latest lot cost</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Rate Audit Events</div><div class="kpi-value">' + getRateHistory().length + '</div><div class="kpi-sub">Per-firm history log</div></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head" style="flex-wrap:wrap">' +
          '<div><div class="card-title">Party-Wise Item &amp; Rate Management (v37.1 Pro)</div><div class="muted" style="font-size:12px">Firm-isolated selling rates • Never overwrites FIFO purchase cost or historical invoices</div></div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-sm" id="ppBulkAdjBtn" ' + (activeParty ? '' : 'disabled') + '>Bulk % Adjust</button>' +
            '<button type="button" class="btn btn-sm" id="ppCloneBtn" ' + (activeParty ? '' : 'disabled') + '>Clone Price List</button>' +
            '<button type="button" class="btn btn-sm" id="ppExpCsvBtn" ' + (activeParty ? '' : 'disabled') + '>Export CSV</button>' +
            '<button type="button" class="btn btn-sm" id="ppImpCsvBtn" ' + (activeParty ? '' : 'disabled') + '>Import CSV</button>' +
            '<button type="button" class="btn btn-primary btn-sm" id="ppMgmtAddBtn" ' + (activeParty ? '' : 'disabled') + '>+ Add Item</button>' +
          '</div>' +
        '</div>' +
        '<input type="file" id="ppCsvFileInp" accept=".csv,text/csv" hidden>' +
        '<div class="grid-3" style="margin-bottom:14px">' +
          '<div class="field"><label>Select Party</label><select id="ppMgmtPartySel">' + opts + '</select></div>' +
          '<div class="field"><label>Filter Condition</label><select id="ppCondSel"><option value="all">All Conditions</option><option value="New">New</option><option value="New Surplus">New Surplus</option><option value="Used">Used</option><option value="Refurbished">Refurbished</option></select></div>' +
          '<div class="field"><label>Search Items (Name / Brand / HSN)</label><input id="ppMgmtSearch" type="text" placeholder="e.g. 6205, SKF, 8482..." value="' + CMS.esc(q) + '"></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Item</th><th>Brand / Cond.</th><th>HSN</th><th>Unit</th><th class="text-right">Rate (₹)</th><th class="text-right">Margin</th><th>Notes</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        (activeParty
          ? (items.length ? items.map(function (it) {
              var mBadge = it.marginPct == null ? '<span class="muted">—</span>' : ('<span class="badge ' + (it.marginPct >= 10 ? 'badge-paid' : 'badge-warning') + '">' + it.marginPct.toFixed(1) + '%</span>');
              return '<tr><td><strong>' + CMS.esc(it.name) + '</strong></td><td><span class="badge">' + CMS.esc([it.brand, it.condition].filter(Boolean).join(' • ')) + '</span></td>' +
                '<td class="mono">' + CMS.esc(it.hsn || '—') + '</td><td>' + CMS.esc(it.unit) + '</td>' +
                '<td class="text-right"><strong>₹' + CMS.money(it.sellingRate) + '</strong></td><td class="text-right">' + mBadge + '</td>' +
                '<td class="muted">' + CMS.esc(it.notes || '—') + '</td>' +
                '<td class="text-right"><div style="display:inline-flex;gap:5px">' +
                  '<button type="button" class="btn btn-sm pp-edit-rate" data-iid="' + CMS.esc(it.itemId) + '">Edit</button>' +
                  '<button type="button" class="btn btn-sm btn-danger pp-del-assoc" data-iid="' + CMS.esc(it.itemId) + '">Remove</button>' +
                '</div></td></tr>';
            }).join('') : '<tr><td colspan="8"><div class="empty-state"><h4>No items mapped for ' + CMS.esc(activeParty.name) + '</h4><p>Click "+ Add Item" or import CSV to assign custom selling rates.</p></div></td></tr>')
          : '<tr><td colspan="8"><div class="empty-state"><h4>No parties yet</h4><p>Create parties in Catalog &amp; Parties or select a party in the Bill Editor.</p></div></td></tr>') +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:8px">Recent Rate Change Audit Log</div>' +
        '<div class="alerts-list">' + (recentHist.length ? recentHist.map(function (h) {
          return '<div class="alert-row"><span><strong>' + CMS.esc(h.source) + '</strong> • ' + CMS.esc(h.partyName + ' — ' + h.itemName) + ' <small class="muted">(' + CMS.esc((h.at || '').slice(0, 16)) + ')</small></span>' +
            '<strong class="mono">' + (h.oldRate != null ? '₹' + CMS.money(h.oldRate, 0) + ' → ' : '') + (h.newRate != null ? '₹' + CMS.money(h.newRate, 0) : 'REMOVED') + '</strong></div>';
        }).join('') : '<div class="muted">No rate changes logged yet.</div>') + '</div></div>';

    if ($('ppCondSel')) { $('ppCondSel').value = selectedConditionFilter; $('ppCondSel').addEventListener('change', function () { selectedConditionFilter = this.value; renderPartyPricingView(); }); }
    if ($('ppMgmtPartySel')) $('ppMgmtPartySel').addEventListener('change', function () { selectedManagePartyId = this.value; renderPartyPricingView(); });
    if ($('ppMgmtSearch')) $('ppMgmtSearch').addEventListener('input', function () { if ($('ppSearchInput')) $('ppSearchInput').value = this.value; renderPartyPricingView(); });
    if ($('ppMgmtAddBtn') && activeParty) $('ppMgmtAddBtn').addEventListener('click', function () { openAddPartyItemModal(activeParty.partyId, activeParty.name, false); });
    if ($('ppCloneBtn') && activeParty) $('ppCloneBtn').addEventListener('click', function () { openClonePriceListModal(activeParty.partyId, partyList); });
    if ($('ppExpCsvBtn') && activeParty) $('ppExpCsvBtn').addEventListener('click', function () { exportPartyPricingCsv(activeParty.partyId); });
    if ($('ppImpCsvBtn') && activeParty) {
      $('ppImpCsvBtn').addEventListener('click', function () { $('ppCsvFileInp').click(); });
      $('ppCsvFileInp').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function () {
          var n = importPartyPricingCsvText(r.result, activeParty.partyId);
          CMS.showToast('Imported ' + n + ' party rates from CSV');
          renderPartyPricingView();
        };
        r.readAsText(f);
      });
    }
    if ($('ppBulkAdjBtn') && activeParty) {
      $('ppBulkAdjBtn').addEventListener('click', function () {
        var pct = prompt('Adjust ALL saved rates for ' + activeParty.name + ' by % (e.g. 5 or -5):');
        if (pct === null) return;
        var n = bulkAdjustPartyRates(activeParty.partyId, Number(pct));
        CMS.showToast('Adjusted ' + n + ' rates by ' + pct + '%');
        renderPartyPricingView();
      });
    }
    host.querySelectorAll('.pp-edit-rate').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!activeParty) return;
        var cur = getRateForPartyAndItem(activeParty.partyId, btn.dataset.iid);
        var nextRate = prompt('New selling rate (₹) for ' + activeParty.name + ' — ' + (cur ? cur.name : btn.dataset.iid) + ':', cur ? String(cur.sellingRate) : '0');
        if (nextRate === null) return;
        var val = Number(nextRate);
        if (!Number.isFinite(val) || val < 0) { CMS.showToast('Invalid rate', 'error'); return; }
        setPartyItemRate(activeParty.partyId, btn.dataset.iid, val, cur ? cur.notes : '', { forceUpdate: true, source: 'MANUAL_EDIT' });
        CMS.showToast('Party rate updated');
        renderPartyPricingView();
        renderEditorPartyPricingStrip();
      });
    });
    host.querySelectorAll('.pp-del-assoc').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!activeParty) return;
        if (!confirm('Remove this item rate from ' + activeParty.name + '? Global item and other parties stay intact.')) return;
        removePartyItemAssociation(activeParty.partyId, btn.dataset.iid);
        CMS.showToast('Removed party-item pricing');
        renderPartyPricingView();
        renderEditorPartyPricingStrip();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    syncFromCatalogAndParties();
    renderEditorPartyPricingStrip();

    var clientInp = $('clientName');
    if (clientInp) {
      clientInp.addEventListener('input', function () { renderEditorPartyPricingStrip(); });
      clientInp.addEventListener('change', function () { renderEditorPartyPricingStrip(); });
    }

    if (CMS.editor && CMS.editor.captureSnapshot) {
      var origCapture = CMS.editor.captureSnapshot;
      CMS.editor.captureSnapshot = function (syncRemote) {
        var partyName = ($('clientName') && $('clientName').value || '').trim();
        var memoNo = ($('memoNo') && $('memoNo').value || '').trim();
        var ok = origCapture(syncRemote);
        if (ok && partyName && CMS.state.docMode !== 'quotation') {
          var pid = ensurePartyId(partyName, {
            mobile: $('clientMobile') ? $('clientMobile').value : '',
            gstin: $('gstBuyerGstin') ? $('gstBuyerGstin').value : '',
            address: $('location') ? $('location').value : ''
          });
          (CMS.state.items || []).forEach(function (it) {
            var desc = String((it && it.description) || '').trim();
            var rate = Number((it && it.rate) || 0);
            if (!desc || !Number.isFinite(rate) || rate <= 0) return;
            var item = ensureGlobalItem({ name: desc, hsn: it.hsn, unit: it.unit, defaultRate: rate });
            var res = setPartyItemRate(pid, item.itemId, rate, '', { allowOverwrite: false, source: 'BILL_SAVE', ref: memoNo });
            if (res && res.conflict && Number(res.existing.sellingRate) !== rate) {
              CMS.showToast('Saved rate ₹' + CMS.money(res.existing.sellingRate) + ' kept for ' + partyName + ' (open Party Pricing to update)');
            }
          });
          renderEditorPartyPricingStrip();
        }
        return ok;
      };
    }
  });

  CMS.partyPricing = {
    ensurePartyId: ensurePartyId,
    ensureGlobalItem: ensureGlobalItem,
    setPartyItemRate: setPartyItemRate,
    removePartyItemAssociation: removePartyItemAssociation,
    getPartyItems: getPartyItems,
    getRateForPartyAndItem: getRateForPartyAndItem,
    bulkAdjustPartyRates: bulkAdjustPartyRates,
    clonePartyPriceList: clonePartyPriceList,
    exportPartyPricingCsv: exportPartyPricingCsv,
    importPartyPricingCsvText: importPartyPricingCsvText,
    getRateHistory: getRateHistory,
    renameParty: renameParty,
    renameItem: renameItem,
    deletePartyPricingData: deletePartyPricingData,
    exportFirmPricingBundle: exportFirmPricingBundle,
    importFirmPricingBundle: importFirmPricingBundle,
    renderEditorPartyPricingStrip: renderEditorPartyPricingStrip,
    renderPartyPricingView: renderPartyPricingView,
    openAddPartyItemModal: openAddPartyItemModal
  };
})();
