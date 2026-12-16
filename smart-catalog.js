/* ==========================================================================
   CASH MEMO STUDIO — SMART ITEM RATE BOOK & CATALOG (smart-catalog.js)
   ========================================================================== */
(function () {
  'use strict';

  var CATALOG_KEY = 'cashMemoStudio_ItemCatalog_v1';
  var catalog = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function loadCatalog() {
    try {
      var raw = localStorage.getItem(CATALOG_KEY);
      if (raw) catalog = JSON.parse(raw) || {};
    } catch (e) {
      catalog = {};
    }
    // Auto-enrich catalog from historical memos if empty or new items exist
    try {
      var archRaw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}');
      var memos = archRaw && archRaw.memos ? archRaw.memos : (archRaw || {});
      var changed = false;
      Object.keys(memos).forEach(function (k) {
        var m = memos[k];
        if (!m || !Array.isArray(m.items)) return;
        m.items.forEach(function (it) {
          var desc = String((it && it.description) || '').trim();
          var rate = Number((it && it.rate) || 0);
          if (desc && rate > 0 && !catalog[desc.toUpperCase()]) {
            catalog[desc.toUpperCase()] = {
              name: desc,
              hsn: (it && it.hsn) ? String(it.hsn).trim() : '',
              unit: (it && it.unit) ? String(it.unit).trim().toUpperCase() : 'PCS',
              rate: rate,
              updatedAt: m.updatedAt || new Date().toISOString()
            };
            changed = true;
          }
        });
      });
      if (changed) saveCatalog();
    } catch (e) {}
  }

  function saveCatalog() {
    try {
      localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog));
    } catch (e) {}
  }

  function addItemToActiveMemo(name, rate, hsn, unit) {
    var editors = document.querySelectorAll('#itemEditors .item-editor');
    var targetRow = null;

    // Check if last row is blank
    if (editors.length > 0) {
      var last = editors[editors.length - 1];
      var dInp = last.querySelector('input[data-f="description"]');
      var rInp = last.querySelector('input[data-f="rate"]');
      if (dInp && !dInp.value.trim() && (!rInp || !rInp.value.trim())) {
        targetRow = last;
      }
    }

    if (!targetRow && byId('addItem')) {
      byId('addItem').click();
      editors = document.querySelectorAll('#itemEditors .item-editor');
      targetRow = editors[editors.length - 1];
    }

    if (targetRow) {
      var descInput = targetRow.querySelector('input[data-f="description"]');
      var hsnInput = targetRow.querySelector('input[data-f="hsn"]');
      var unitInput = targetRow.querySelector('input[data-f="unit"]');
      var rateInput = targetRow.querySelector('input[data-f="rate"]');
      if (hsnInput && hsn) { hsnInput.value = hsn; hsnInput.dispatchEvent(new Event('input', { bubbles: true })); }
      if (unitInput && unit) { unitInput.value = unit; unitInput.dispatchEvent(new Event('input', { bubbles: true })); }
      if (descInput) {
        descInput.value = name;
        descInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (rateInput && Number(rate) > 0) {
        rateInput.value = Number(rate);
        rateInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  function renderCatalogList() {
    var listEl = byId('catListContainer');
    var searchInp = byId('catSearchInput');
    if (!listEl) return;

    var q = (searchInp ? searchInp.value : '').trim().toLowerCase();
    var entries = Object.values(catalog).filter(function (item) {
      if (!q) return true;
      return String(item.name || '').toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    if (!entries.length) {
      listEl.innerHTML = '<div class="saved-empty">Koi item nahi mila. Upar se naya item aur rate save karein!</div>';
      return;
    }

    listEl.innerHTML = entries.map(function (it) {
      var key = String(it.name || '').toUpperCase();
      return '<div class="cat-row">' +
        '<div class="cat-row-info">' +
          '<div class="cat-row-title">' + it.name.replace(/</g, '&lt;') + '</div>' +
          '<div class="cat-row-meta">Saved Rate: <strong>₹' + Number(it.rate || 0).toLocaleString('en-IN') + '</strong></div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex:none">' +
          '<button type="button" class="tbl-btn edit cat-use-btn" data-key="' + key.replace(/"/g, '&quot;') + '">+ Bill</button>' +
          '<button type="button" class="tbl-btn del cat-del-btn" data-key="' + key.replace(/"/g, '&quot;') + '">×</button>' +
        '</div>' +
      '</div>';
    }).join('');

    listEl.querySelectorAll('.cat-use-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var item = catalog[btn.getAttribute('data-key')];
        if (!item) return;
        addItemToActiveMemo(item.name, item.rate, item.hsn || '', item.unit || '');
        btn.textContent = '✓ Added';
        setTimeout(function () { btn.textContent = '+ Bill'; }, 700);
      });
    });

    listEl.querySelectorAll('.cat-del-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-key');
        delete catalog[k];
        saveCatalog();
        renderCatalogList();
      });
    });
  }

  function openCatalogModal() {
    loadCatalog();
    var modal = byId('proCatalogModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proCatalogModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card">' +
          '<div class="pro-modal-head">' +
            '<h3>📦 Item Price Book &amp; Rate Master</h3>' +
            '<button type="button" class="modal-close" id="closeCatalogModalBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<div class="editor-card-group" style="margin-bottom:10px">' +
              '<div class="md-sec-title">Save New Item &amp; Default Rate</div>' +
              '<div style="display:grid;grid-template-columns:1.5fr 1fr auto;gap:6px">' +
                '<input type="text" id="catNewName" placeholder="Item / Bearing Code">' +
                '<input type="number" id="catNewRate" min="0" step="0.01" placeholder="Rate ₹">' +
                '<button type="button" class="mini-btn" id="catSaveItemBtn">Save</button>' +
              '</div>' +
            '</div>' +
            '<input type="text" id="catSearchInput" placeholder="Search saved items…">' +
            '<div class="cat-list" id="catListContainer"></div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('closeCatalogModalBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
      byId('catSearchInput').addEventListener('input', renderCatalogList);

      byId('catSaveItemBtn').addEventListener('click', function () {
        var name = (byId('catNewName').value || '').trim();
        var rate = Math.max(0, Number(byId('catNewRate').value) || 0);
        if (!name) return;
        catalog[name.toUpperCase()] = { name: name, rate: rate, updatedAt: new Date().toISOString() };
        saveCatalog();
        byId('catNewName').value = '';
        byId('catNewRate').value = '';
        renderCatalogList();
      });
    }
    modal.hidden = false;
    renderCatalogList();
  }

  window.__openSmartCatalogModal = openCatalogModal;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadCatalog);
  } else {
    loadCatalog();
  }
})();
