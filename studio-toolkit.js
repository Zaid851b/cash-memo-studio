/* ==========================================================================
   CASH MEMO STUDIO — PARTY DIRECTORY, CLONE BILL & KHATA FILTERS (studio-toolkit.js)
   Modular Pro Add-On (File #20)
   ========================================================================== */
(function () {
  'use strict';

  var PARTY_DIR_KEY = 'cashMemoStudio_PartyDirectory_v1';
  var partyDirectory = {};
  var activeKhataDocFilter = 'all'; // 'all' | 'cash_memo' | 'gst'

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function loadPartyDirectory() {
    try {
      var raw = localStorage.getItem(PARTY_DIR_KEY);
      if (raw) partyDirectory = JSON.parse(raw) || {};
    } catch (e) {
      partyDirectory = {};
    }
    // Auto-enrich party book from existing saved memos
    try {
      var archRaw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}');
      var memos = archRaw && archRaw.memos ? archRaw.memos : (archRaw || {});
      var changed = false;
      Object.keys(memos).forEach(function (k) {
        var m = memos[k];
        if (!m || !m.clientName) return;
        var name = String(m.clientName).trim();
        if (!name) return;
        var key = name.toUpperCase();
        var gstMeta = (m.gstDetails && m.gstDetails.gstBillMeta) ? m.gstDetails.gstBillMeta : {};
        var existing = partyDirectory[key] || {};
        partyDirectory[key] = {
          name: name,
          location: String(m.location || existing.location || '').trim(),
          mobile: String(m.clientMobile || existing.mobile || '').trim(),
          gstin: String(gstMeta.buyerGstin || existing.gstin || '').trim().toUpperCase(),
          state: String(gstMeta.buyerState || existing.state || '').trim(),
          pan: String(gstMeta.buyerPan || existing.pan || '').trim().toUpperCase(),
          updatedAt: m.updatedAt || existing.updatedAt || new Date().toISOString()
        };
        changed = true;
      });
      if (changed) savePartyDirectory();
    } catch (e) {}
  }

  function savePartyDirectory() {
    try {
      localStorage.setItem(PARTY_DIR_KEY, JSON.stringify(partyDirectory));
    } catch (e) {}
  }

  function applyPartyToEditor(party) {
    if (!party) return;
    if (byId('clientName')) {
      byId('clientName').value = party.name || '';
      byId('clientName').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (byId('location')) {
      byId('location').value = party.location || '';
      byId('location').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (byId('clientMobile')) {
      byId('clientMobile').value = party.mobile || '';
      byId('clientMobile').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (party.gstin && byId('gstInpBuyerGstin')) {
      byId('gstInpBuyerGstin').value = party.gstin;
      byId('gstInpBuyerGstin').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (party.state && byId('gstInpBuyerState')) {
      byId('gstInpBuyerState').value = party.state;
      byId('gstInpBuyerState').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (party.pan && byId('gstInpBuyerPan')) {
      byId('gstInpBuyerPan').value = party.pan;
      byId('gstInpBuyerPan').dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function openPartyDirectoryModal() {
    loadPartyDirectory();
    var modal = byId('proPartyDirModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proPartyDirModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card">' +
          '<div class="pro-modal-head">' +
            '<h3>👥 Saved Parties &amp; Buyers Book</h3>' +
            '<button type="button" class="modal-close" id="closePartyDirModalBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<input type="text" id="partyDirSearchInp" placeholder="Search party name, GSTIN, city, or mobile…">' +
            '<div class="cat-list" id="partyDirListContainer"></div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('closePartyDirModalBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
      byId('partyDirSearchInp').addEventListener('input', renderPartyDirList);
    }
    modal.hidden = false;
    if (byId('partyDirSearchInp')) byId('partyDirSearchInp').value = '';
    renderPartyDirList();
  }

  function renderPartyDirList() {
    var listEl = byId('partyDirListContainer');
    if (!listEl) return;
    var q = (byId('partyDirSearchInp') ? byId('partyDirSearchInp').value : '').trim().toLowerCase();
    var entries = Object.values(partyDirectory).filter(function (p) {
      if (!q) return true;
      return String(p.name || '').toLowerCase().indexOf(q) !== -1 ||
        String(p.location || '').toLowerCase().indexOf(q) !== -1 ||
        String(p.mobile || '').toLowerCase().indexOf(q) !== -1 ||
        String(p.gstin || '').toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    if (!entries.length) {
      listEl.innerHTML = '<div class="saved-empty">Koi saved party nahi mili. Bill banate hi parties yahan auto-save ho jayengi!</div>';
      return;
    }

    listEl.innerHTML = entries.map(function (p) {
      var key = String(p.name || '').toUpperCase();
      var subParts = [p.location, p.mobile ? ('Ph: ' + p.mobile) : '', p.gstin ? ('GST: ' + p.gstin) : ''].filter(Boolean);
      return '<div class="cat-row">' +
        '<div class="cat-row-info">' +
          '<div class="cat-row-title">' + esc(p.name) + '</div>' +
          '<div class="cat-row-meta">' + esc(subParts.join(' • ') || 'Saved Party') + '</div>' +
        '</div>' +
        '<button type="button" class="tbl-btn edit party-pick-btn" data-pkey="' + esc(key) + '">Use Party</button>' +
      '</div>';
    }).join('');

    listEl.querySelectorAll('.party-pick-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var party = partyDirectory[btn.getAttribute('data-pkey')];
        if (party) {
          applyPartyToEditor(party);
          if (byId('proPartyDirModal')) byId('proPartyDirModal').hidden = true;
        }
      });
    });
  }

  /* 2. Inject "👥 Parties" button next to Client / Receiver Name in Editor */
  function injectPartyPickerButton() {
    var clientInp = byId('clientName');
    if (!clientInp || byId('openPartyBookInlineBtn')) return;
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:5px;align-items:center';
    clientInp.parentNode.insertBefore(wrap, clientInp);
    wrap.appendChild(clientInp);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'openPartyBookInlineBtn';
    btn.className = 'mini-btn';
    btn.title = 'Select Saved Party';
    btn.style.cssText = 'height:38px;padding:0 9px;font-size:12px';
    btn.textContent = '👥';
    btn.addEventListener('click', openPartyDirectoryModal);
    wrap.appendChild(btn);
  }

  /* 3. Inject Quick "⚙️ GST & Bank Setup" button inside GST Editor Extra Box */
  function injectGstSetupShortcut() {
    var gstBox = byId('gstEditorExtraBox');
    if (!gstBox || byId('jumpToGstSetupBtn')) return;
    var titleRow = gstBox.querySelector('.section-title');
    if (!titleRow) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'jumpToGstSetupBtn';
    btn.className = 'tbl-btn';
    btn.style.cssText = 'font-size:11px;padding:3px 8px;font-weight:800';
    btn.textContent = '⚙️ GST & Bank Setup';
    btn.addEventListener('click', function () {
      if (window.__switchAppWorkspace) window.__switchAppWorkspace('gst_setup');
      else if (byId('navGstSetupBtn')) byId('navGstSetupBtn').click();
    });
    titleRow.appendChild(btn);
  }

  /* 4. Enhance Khata Summary: Doc-Type Filter Pills (All / Cash Memo / GST) + Clone/Repeat Bill Button */
  function enhanceKhataSummary() {
    var quickPills = byId('swQuickStatusPills');
    if (quickPills && !byId('swDocTypeFilterBar')) {
      var docBar = document.createElement('div');
      docBar.id = 'swDocTypeFilterBar';
      docBar.className = 'sw-quick-pills';
      docBar.style.marginTop = '8px';
      docBar.innerHTML =
        '<button type="button" class="sw-filter-pill active" data-dtype="all">📂 All Types</button>' +
        '<button type="button" class="sw-filter-pill" data-dtype="cash_memo">🧾 Cash Memos</button>' +
        '<button type="button" class="sw-filter-pill" data-dtype="gst">🏛️ GST Invoices</button>';
      quickPills.parentNode.insertBefore(docBar, quickPills);

      docBar.querySelectorAll('.sw-filter-pill').forEach(function (pill) {
        pill.addEventListener('click', function () {
          activeKhataDocFilter = pill.getAttribute('data-dtype') || 'all';
          docBar.querySelectorAll('.sw-filter-pill').forEach(function (p) {
            p.classList.toggle('active', p === pill);
          });
          applyDocFilterAndCloneButtons();
        });
      });
    }
    applyDocFilterAndCloneButtons();
  }

  function applyDocFilterAndCloneButtons() {
    var tbody = byId('swLedgerTbody');
    if (!tbody) return;
    var archRaw = {};
    try {
      var parsed = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}');
      archRaw = parsed && parsed.memos ? parsed.memos : (parsed || {});
    } catch (e) {}

    var rows = tbody.querySelectorAll('tr');
    rows.forEach(function (tr) {
      var editBtn = tr.querySelector('.edit-row-btn');
      if (!editBtn) return;
      var memoNo = editBtn.getAttribute('data-no');
      var rec = archRaw[memoNo];
      var isGstRec = rec
        ? (rec.docType === 'gst' || /^GST[-_]/i.test(String(memoNo)))
        : /^GST[-_]/i.test(String(memoNo));

      // Filter row visibility by selected Doc Type pill
      if (activeKhataDocFilter === 'gst' && !isGstRec) {
        tr.style.display = 'none';
      } else if (activeKhataDocFilter === 'cash_memo' && isGstRec) {
        tr.style.display = 'none';
      } else {
        tr.style.display = '';
      }

      // Add Doc Type badge next to Memo No if missing
      var firstTd = tr.querySelector('td');
      if (firstTd && !firstTd.querySelector('.doc-type-mini-tag')) {
        var tag = document.createElement('span');
        tag.className = 'doc-type-mini-tag';
        tag.style.cssText = isGstRec
          ? 'display:inline-block;margin-left:5px;font-size:9px;font-weight:800;padding:1px 5px;border-radius:4px;background:#dbeafe;color:#1e40af'
          : 'display:inline-block;margin-left:5px;font-size:9px;font-weight:800;padding:1px 5px;border-radius:4px;background:#fef3c7;color:#92400e';
        tag.textContent = isGstRec ? 'GST' : 'MEMO';
        firstTd.appendChild(tag);
      }

      // Add "📋 Repeat" (Clone to New Bill) button in Actions group if missing
      var btnGroup = tr.querySelector('.tbl-btn-group');
      if (btnGroup && !btnGroup.querySelector('.clone-row-btn')) {
        var cloneBtn = document.createElement('button');
        cloneBtn.type = 'button';
        cloneBtn.className = 'tbl-btn clone-row-btn';
        cloneBtn.title = 'Duplicate into a New Bill';
        cloneBtn.textContent = '📋 Repeat';
        cloneBtn.addEventListener('click', function () {
          var src = archRaw[memoNo];
          if (!src) return;
          var targetMode = (src.docType === 'gst' || /^GST[-_]/i.test(String(memoNo))) ? 'gst' : 'cash_memo';
          if (window.__applySavedRecordGstState) {
            window.__applySavedRecordGstState(targetMode, src.gstDetails || {});
          }
          if (byId('nextMemoBtn')) byId('nextMemoBtn').click();
          setTimeout(function () {
            if (byId('clientName')) { byId('clientName').value = src.clientName || ''; }
            if (byId('location')) { byId('location').value = src.location || ''; }
            if (byId('clientMobile')) { byId('clientMobile').value = src.clientMobile || ''; }
            if (byId('freightCharge')) { byId('freightCharge').value = src.freightCharge || ''; }
            if (byId('discountAmount')) { byId('discountAmount').value = src.discountAmount || ''; }
            // Populate items via bulk or direct rows
            var srcItems = Array.isArray(src.items) ? src.items : [];
            if (srcItems.length && byId('clearItems') && byId('addItem')) {
              byId('clearItems').click();
              srcItems.forEach(function (it, idx) {
                if (idx > 0) byId('addItem').click();
                var editors = document.querySelectorAll('#itemEditors .item-editor');
                var row = editors[idx];
                if (!row) return;
                var dInp = row.querySelector('input[data-f="description"]');
                var hInp = row.querySelector('input[data-f="hsn"]');
                var uInp = row.querySelector('input[data-f="unit"]');
                var qInp = row.querySelector('input[data-f="qty"]');
                var rInp = row.querySelector('input[data-f="rate"]');
                if (dInp) { dInp.value = it.description || ''; dInp.dispatchEvent(new Event('input', { bubbles: true })); }
                if (hInp && it.hsn) { hInp.value = it.hsn; hInp.dispatchEvent(new Event('input', { bubbles: true })); }
                if (uInp && it.unit) { uInp.value = it.unit; uInp.dispatchEvent(new Event('input', { bubbles: true })); }
                if (qInp) { qInp.value = it.qty != null ? it.qty : 1; qInp.dispatchEvent(new Event('input', { bubbles: true })); }
                if (rInp) { rInp.value = it.rate != null ? it.rate : ''; rInp.dispatchEvent(new Event('input', { bubbles: true })); }
              });
            }
            if (window.__triggerMemoRender) window.__triggerMemoRender(true);
          }, 40);
        });
        btnGroup.insertBefore(cloneBtn, btnGroup.firstChild);
      }
    });
  }

  function initStudioToolkit() {
    loadPartyDirectory();
    injectPartyPickerButton();
    setTimeout(injectGstSetupShortcut, 150);

    var tbody = byId('swLedgerTbody');
    if (tbody && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        applyDocFilterAndCloneButtons();
      });
      obs.observe(tbody, { childList: true });
    }

    var navSum = byId('navSummaryBtn');
    if (navSum) {
      navSum.addEventListener('click', function () {
        setTimeout(enhanceKhataSummary, 60);
      });
    }
    enhanceKhataSummary();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStudioToolkit);
  } else {
    initStudioToolkit();
  }
})();
