/* ==========================================================================
   CASH MEMO STUDIO v35 — SMART CATALOG & PARTY DIRECTORY (catalog.js)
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
    if (pd) pd.innerHTML = Object.values(CMS.state.parties).slice(0, 80).map(function (p) { return '<option value="' + CMS.esc(p.name) + '"></option>'; }).join('');
    if (idl) idl.innerHTML = Object.values(CMS.state.catalog).slice(0, 100).map(function (c) { return '<option value="' + CMS.esc(c.name) + '"></option>'; }).join('');
  }

  function addItemToEditor(item) {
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
    $('clientName').value = party.name || '';
    $('location').value = party.location || '';
    $('clientMobile').value = party.mobile || '';
    if (party.gstin) {
      CMS.state.gstBillMeta.buyerGstin = party.gstin;
      $('gstBuyerGstin').value = party.gstin;
      var st = party.state || CMS.extractStateFromGstin(party.gstin);
      if (st) { CMS.state.gstBillMeta.buyerState = st; $('gstBuyerState').value = st; }
    }
    if (party.pan) { CMS.state.gstBillMeta.buyerPan = party.pan; $('gstBuyerPan').value = party.pan; }
    CMS.editor.renderPreview(true);
    CMS.showToast('Selected party: ' + party.name);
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
    enrichFromMemos();
    var cq = ($('catSearchInput').value || '').trim().toLowerCase();
    var cList = Object.values(CMS.state.catalog).filter(function (i) {
      return !cq || i.name.toLowerCase().indexOf(cq) !== -1 || (i.hsn || '').toLowerCase().indexOf(cq) !== -1;
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    $('catalogTableBody').innerHTML = cList.length ? cList.map(function (it) {
      var k = it.name.toUpperCase();
      return '<tr><td><strong>' + CMS.esc(it.name) + '</strong></td><td>' + CMS.esc(it.hsn || '—') + '</td><td>' + CMS.esc(it.unit || 'PCS') + '</td><td class="text-right"><strong>₹' + CMS.money(it.rate) + '</strong></td>' +
        '<td class="text-right"><button type="button" class="btn btn-sm btn-primary cat-add-bill" data-k="' + CMS.esc(k) + '">+ Bill</button> ' +
        '<button type="button" class="btn btn-sm btn-danger cat-del" data-k="' + CMS.esc(k) + '">×</button></td></tr>';
    }).join('') : '<tr><td colspan="5"><div class="empty-state"><h4>Catalog is empty</h4><p>Add frequent products above or load Demo Data from the Dashboard.</p></div></td></tr>';

    $('catalogTableBody').querySelectorAll('.cat-add-bill').forEach(function (b) {
      b.addEventListener('click', function () { addItemToEditor(CMS.state.catalog[b.dataset.k]); CMS.switchView('editor'); });
    });
    $('catalogTableBody').querySelectorAll('.cat-del').forEach(function (b) {
      b.addEventListener('click', function () { delete CMS.state.catalog[b.dataset.k]; CMS.saveCatalog(); render(); });
    });

    var pq = ($('partySearchInput').value || '').trim().toLowerCase();
    var pList = Object.values(CMS.state.parties).filter(function (p) {
      return !pq || [p.name, p.location, p.mobile, p.gstin].join(' ').toLowerCase().indexOf(pq) !== -1;
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    $('partiesTableBody').innerHTML = pList.length ? pList.map(function (p) {
      var k = p.name.toUpperCase();
      return '<tr><td><strong>' + CMS.esc(p.name) + '</strong></td><td>' + CMS.esc(p.location || '—') + '</td><td>' + CMS.esc(p.mobile || '—') + '</td><td class="mono">' + CMS.esc(p.gstin || '—') + '</td>' +
        '<td class="text-right"><button type="button" class="btn btn-sm btn-primary p-use" data-k="' + CMS.esc(k) + '">Bill</button> ' +
        '<button type="button" class="btn btn-sm btn-danger p-del" data-k="' + CMS.esc(k) + '">×</button></td></tr>';
    }).join('') : '<tr><td colspan="5"><div class="empty-state"><h4>No saved parties</h4><p>Parties auto-save as you create bills, or add them above.</p></div></td></tr>';

    $('partiesTableBody').querySelectorAll('.p-use').forEach(function (b) {
      b.addEventListener('click', function () { applyPartyToEditor(CMS.state.parties[b.dataset.k]); CMS.switchView('editor'); });
    });
    $('partiesTableBody').querySelectorAll('.p-del').forEach(function (b) {
      b.addEventListener('click', function () { delete CMS.state.parties[b.dataset.k]; CMS.saveParties(); render(); });
    });
  }

  function init() {
    $('catalogSubSwitch').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.dataset.ctab;
        $('catalogSubSwitch').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        $('catalogItemsPanel').hidden = tab !== 'items';
        $('catalogPartiesPanel').hidden = tab !== 'parties';
      });
    });
    $('catSaveNewBtn').addEventListener('click', function () {
      var name = $('catAddName').value.trim(), rate = Math.max(0, Number($('catAddRate').value) || 0);
      if (!name) { CMS.showToast('Enter an item name', 'error'); return; }
      CMS.state.catalog[name.toUpperCase()] = { name: name, hsn: $('catAddHsn').value.trim(), unit: ($('catAddUnit').value.trim() || 'PCS').toUpperCase(), rate: rate };
      CMS.saveCatalog();
      $('catAddName').value = ''; $('catAddRate').value = '';
      render(); CMS.showToast('Saved to catalog');
    });
    $('partySaveNewBtn').addEventListener('click', function () {
      var name = $('partyAddName').value.trim();
      if (!name) { CMS.showToast('Enter party name', 'error'); return; }
      var gstin = $('partyAddGstin').value.trim().toUpperCase();
      CMS.state.parties[name.toUpperCase()] = { name: name, mobile: $('partyAddMobile').value.trim(), location: $('partyAddLocation').value.trim(), gstin: gstin, state: CMS.extractStateFromGstin(gstin), pan: CMS.extractPanFromGstin(gstin) };
      CMS.saveParties();
      $('partyAddName').value = ''; $('partyAddMobile').value = ''; $('partyAddLocation').value = ''; $('partyAddGstin').value = '';
      render(); CMS.showToast('Party saved');
    });
    $('catSearchInput').addEventListener('input', render);
    $('partySearchInput').addEventListener('input', render);
    $('openCatalogPickerBtn').addEventListener('click', openCatalogPicker);
    $('pickPartyBtn').addEventListener('click', openPartyPicker);
    enrichFromMemos();
  }

  CMS.catalog = { init: init, render: render, openCatalogPicker: openCatalogPicker, openPartyPicker: openPartyPicker };
})();
