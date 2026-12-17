/* ==========================================================================
   CASH MEMO STUDIO — SMART CATALOG & PARTY DIRECTORY (catalog.js)
   ========================================================================== */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function renderDatalists() {
    var dlItems = $('dlItems'), dlClients = $('dlClients');
    if (dlItems) {
      dlItems.innerHTML = Object.values(CMS.state.catalog).slice(0, 100).map(function (c) {
        return '<option value="' + CMS.esc(c.name) + '"></option>';
      }).join('');
    }
    if (dlClients) {
      dlClients.innerHTML = Object.values(CMS.state.parties).slice(0, 100).map(function (p) {
        return '<option value="' + CMS.esc(p.name) + '"></option>';
      }).join('');
    }
  }

  function renderCatalog() {
    var q = ($('catSearch').value || '').trim().toLowerCase();
    var list = Object.values(CMS.state.catalog).filter(function (it) {
      return !q || String(it.name || '').toLowerCase().indexOf(q) !== -1 || String(it.hsn || '').toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });

    $('catTbody').innerHTML = list.length
      ? list.map(function (it) {
          var key = String(it.name || '').toUpperCase();
          return '<tr>' +
            '<td data-label="Item"><strong>' + CMS.esc(it.name) + '</strong></td>' +
            '<td data-label="HSN">' + CMS.esc(it.hsn || '—') + '</td>' +
            '<td data-label="Unit">' + CMS.esc(it.unit || 'PCS') + '</td>' +
            '<td data-label="Rate" class="text-right"><strong>₹' + CMS.money(it.rate) + '</strong></td>' +
            '<td class="text-right no-label"><div style="display:flex;gap:6px;justify-content:flex-end">' +
              '<button type="button" class="btn btn-sm btn-primary cat-use" data-k="' + CMS.esc(key) + '">+ Bill</button>' +
              '<button type="button" class="btn btn-sm btn-danger cat-del" data-k="' + CMS.esc(key) + '">×</button>' +
            '</div></td></tr>';
        }).join('')
      : '<tr><td colspan="5"><div class="empty-state"><h3>Catalog is empty</h3><p>Save frequently billed products with default rates and HSN codes.</p></div></td></tr>';

    $('catTbody').querySelectorAll('.cat-use').forEach(function (b) {
      b.addEventListener('click', function () {
        var it = CMS.state.catalog[b.dataset.k];
        if (it) { CMSEditor.addItemFromCatalog(it); CMSApp.navigate('editor'); }
      });
    });
    $('catTbody').querySelectorAll('.cat-del').forEach(function (b) {
      b.addEventListener('click', function () {
        delete CMS.state.catalog[b.dataset.k];
        CMS.saveCatalog();
        renderAll();
      });
    });
  }

  function renderParties() {
    var q = ($('partySearch').value || '').trim().toLowerCase();
    var list = Object.values(CMS.state.parties).filter(function (p) {
      return !q || String(p.name || '').toLowerCase().indexOf(q) !== -1 || String(p.mobile || '').indexOf(q) !== -1 || String(p.gstin || '').toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });

    $('partyTbody').innerHTML = list.length
      ? list.map(function (p) {
          var key = String(p.name || '').toUpperCase();
          return '<tr>' +
            '<td data-label="Party"><strong>' + CMS.esc(p.name) + '</strong>' + (p.location ? '<div class="muted" style="font-size:11.5px">' + CMS.esc(p.location) + '</div>' : '') + '</td>' +
            '<td data-label="Mobile">' + CMS.esc(p.mobile || '—') + '</td>' +
            '<td data-label="GSTIN" class="mono">' + CMS.esc(p.gstin || '—') + '</td>' +
            '<td class="text-right no-label"><div style="display:flex;gap:6px;justify-content:flex-end">' +
              '<button type="button" class="btn btn-sm btn-primary party-use" data-k="' + CMS.esc(key) + '">Use in Bill</button>' +
              '<button type="button" class="btn btn-sm btn-danger party-del" data-k="' + CMS.esc(key) + '">×</button>' +
            '</div></td></tr>';
        }).join('')
      : '<tr><td colspan="4"><div class="empty-state"><h3>No saved parties yet</h3><p>Add customers here or they will auto-save whenever you create a bill.</p></div></td></tr>';

    $('partyTbody').querySelectorAll('.party-use').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = CMS.state.parties[b.dataset.k];
        if (p) { CMSEditor.applyParty(p); CMSApp.navigate('editor'); CMSApp.toast('Loaded party: ' + p.name, 'success'); }
      });
    });
    $('partyTbody').querySelectorAll('.party-del').forEach(function (b) {
      b.addEventListener('click', function () {
        delete CMS.state.parties[b.dataset.k];
        CMS.saveParties();
        renderAll();
      });
    });
  }

  function openQuickPicker(type) {
    var modal = $('quickPickerModal');
    $('qpTitle').textContent = type === 'party' ? 'Select Saved Party' : 'Add Item from Catalog';
    $('qpSearch').value = '';
    function renderList() {
      var q = $('qpSearch').value.trim().toLowerCase();
      if (type === 'party') {
        var list = Object.values(CMS.state.parties).filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) !== -1; });
        $('qpList').innerHTML = list.length ? list.map(function (p) {
          return '<div class="cmd-item" data-k="' + CMS.esc(p.name.toUpperCase()) + '"><span>' + CMS.esc(p.name) + '</span><small>' + CMS.esc(p.mobile || p.location || '') + '</small></div>';
        }).join('') : '<div class="muted" style="padding:16px;text-align:center">No saved parties found.</div>';
        $('qpList').querySelectorAll('.cmd-item').forEach(function (row) {
          row.addEventListener('click', function () {
            CMSEditor.applyParty(CMS.state.parties[row.dataset.k]);
            modal.hidden = true;
          });
        });
      } else {
        var clist = Object.values(CMS.state.catalog).filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1; });
        $('qpList').innerHTML = clist.length ? clist.map(function (c) {
          return '<div class="cmd-item" data-k="' + CMS.esc(c.name.toUpperCase()) + '"><span>' + CMS.esc(c.name) + '</span><small>₹' + CMS.money(c.rate) + '</small></div>';
        }).join('') : '<div class="muted" style="padding:16px;text-align:center">No catalog items found.</div>';
        $('qpList').querySelectorAll('.cmd-item').forEach(function (row) {
          row.addEventListener('click', function () {
            CMSEditor.addItemFromCatalog(CMS.state.catalog[row.dataset.k]);
            modal.hidden = true;
          });
        });
      }
    }
    $('qpSearch').oninput = renderList;
    renderList();
    modal.hidden = false;
    CMSApp.pushModalState('quickPickerModal');
    setTimeout(function () { $('qpSearch').focus(); }, 40);
  }

  function renderAll() {
    renderDatalists();
    renderCatalog();
    renderParties();
  }

  function init() {
    $('catAddBtn').addEventListener('click', function () {
      var name = $('catNewName').value.trim();
      var rate = Math.max(0, Number($('catNewRate').value) || 0);
      if (!name) { CMSApp.toast('Enter item name', 'error'); return; }
      CMS.state.catalog[name.toUpperCase()] = {
        name: name, hsn: $('catNewHsn').value.trim(), unit: ($('catNewUnit').value.trim() || 'PCS').toUpperCase(),
        rate: rate, updatedAt: new Date().toISOString()
      };
      CMS.saveCatalog();
      $('catNewName').value = ''; $('catNewRate').value = ''; $('catNewHsn').value = '';
      renderAll();
      CMSApp.toast('Item saved to catalog', 'success');
    });

    $('partyAddBtn').addEventListener('click', function () {
      var name = $('partyNewName').value.trim();
      if (!name) { CMSApp.toast('Enter party name', 'error'); return; }
      var gstin = $('partyNewGstin').value.trim().toUpperCase();
      CMS.state.parties[name.toUpperCase()] = {
        name: name, mobile: $('partyNewMobile').value.trim(), location: $('partyNewLoc').value.trim(),
        gstin: gstin, state: CMS.extractStateFromGstin(gstin), pan: CMS.extractPanFromGstin(gstin),
        updatedAt: new Date().toISOString()
      };
      CMS.saveParties();
      $('partyNewName').value = ''; $('partyNewMobile').value = ''; $('partyNewLoc').value = ''; $('partyNewGstin').value = '';
      renderAll();
      CMSApp.toast('Party saved', 'success');
    });

    $('catSearch').addEventListener('input', renderCatalog);
    $('partySearch').addEventListener('input', renderParties);

    document.querySelectorAll('#catSubSeg button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('#catSubSeg button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        $('catPanelItems').hidden = btn.dataset.sub !== 'items';
        $('catPanelParties').hidden = btn.dataset.sub !== 'parties';
      });
    });

    $('edPickPartyBtn').addEventListener('click', function () { openQuickPicker('party'); });
    $('edPickCatalogBtn').addEventListener('click', function () { openQuickPicker('catalog'); });
    $('qpCloseBtn').addEventListener('click', function () { $('quickPickerModal').hidden = true; });

    renderAll();
  }

  window.CMSCatalog = { init: init, renderAll: renderAll, openQuickPicker: openQuickPicker };
})();
