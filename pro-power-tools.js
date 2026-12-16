/* ==========================================================================
   CASH MEMO STUDIO — PRO POWER TOOLS: CALCULATOR, NOTES & SPOTLIGHT (pro-power-tools.js)
   ========================================================================== */
(function () {
  'use strict';

  var TERMS_NOTE_KEY = 'cashMemoStudio_MemoTermsNote_v1';
  var calcExpr = '';

  function byId(id) {
    return document.getElementById(id);
  }

  /* 1. BUILT-IN BILLING CALCULATOR */
  function openCalculatorModal() {
    var modal = byId('proCalcModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proCalcModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card" style="max-width:340px">' +
          '<div class="pro-modal-head">' +
            '<h3>🧮 Quick Billing Calculator</h3>' +
            '<button type="button" class="modal-close" id="closeCalcModalBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<div class="calc-display" id="proCalcDisplay">0</div>' +
            '<div class="calc-grid" id="proCalcGrid">' +
              '<button type="button" class="calc-key op" data-k="C">C</button>' +
              '<button type="button" class="calc-key op" data-k="BS">⌫</button>' +
              '<button type="button" class="calc-key op" data-k="%">%</button>' +
              '<button type="button" class="calc-key op" data-k="/">÷</button>' +
              '<button type="button" class="calc-key" data-k="7">7</button>' +
              '<button type="button" class="calc-key" data-k="8">8</button>' +
              '<button type="button" class="calc-key" data-k="9">9</button>' +
              '<button type="button" class="calc-key op" data-k="*">×</button>' +
              '<button type="button" class="calc-key" data-k="4">4</button>' +
              '<button type="button" class="calc-key" data-k="5">5</button>' +
              '<button type="button" class="calc-key" data-k="6">6</button>' +
              '<button type="button" class="calc-key op" data-k="-">−</button>' +
              '<button type="button" class="calc-key" data-k="1">1</button>' +
              '<button type="button" class="calc-key" data-k="2">2</button>' +
              '<button type="button" class="calc-key" data-k="3">3</button>' +
              '<button type="button" class="calc-key op" data-k="+">+</button>' +
              '<button type="button" class="calc-key" data-k="0">0</button>' +
              '<button type="button" class="calc-key" data-k="00">00</button>' +
              '<button type="button" class="calc-key" data-k=".">.</button>' +
              '<button type="button" class="calc-key eq" data-k="=">=</button>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" id="calcCopyResultBtn" style="margin-top:10px">📋 Copy Result</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('closeCalcModalBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });

      byId('proCalcGrid').addEventListener('click', function (e) {
        var btn = e.target.closest('.calc-key');
        if (!btn) return;
        var k = btn.getAttribute('data-k');
        var disp = byId('proCalcDisplay');
        if (k === 'C') {
          calcExpr = '';
          disp.textContent = '0';
          return;
        }
        if (k === 'BS') {
          calcExpr = calcExpr.slice(0, -1);
          disp.textContent = calcExpr || '0';
          return;
        }
        if (k === '=') {
          try {
            var sanitized = calcExpr.replace(/%/g, '/100').replace(/[^0-9+\-*/.()]/g, '');
            if (!sanitized) return;
            var res = Function('"use strict";return (' + sanitized + ')')();
            if (Number.isFinite(res)) {
              calcExpr = String(Math.round(res * 100) / 100);
              disp.textContent = calcExpr;
            }
          } catch (err) {
            disp.textContent = 'Error';
            calcExpr = '';
          }
          return;
        }
        calcExpr += k;
        disp.textContent = calcExpr;
      });

      byId('calcCopyResultBtn').addEventListener('click', function () {
        var val = byId('proCalcDisplay').textContent || '0';
        if (navigator.clipboard) navigator.clipboard.writeText(val);
        byId('calcCopyResultBtn').textContent = '✅ Copied: ' + val;
        setTimeout(function () { byId('calcCopyResultBtn').textContent = '📋 Copy Result'; }, 1000);
      });
    }
    modal.hidden = false;
  }

  /* 2. CUSTOM TERMS / TRANSPORT / REMARKS NOTE ON OUTPUT MEMO */
  function applyTermsNoteToSheets() {
    var note = '';
    try { note = localStorage.getItem(TERMS_NOTE_KEY) || ''; } catch (e) {}
    note = note.trim();

    document.querySelectorAll('.invoice-sheet .invoice-content').forEach(function (content) {
      var el = content.querySelector('.memo-terms-note');
      if (!note) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('div');
        el.className = 'memo-terms-note';
        content.appendChild(el);
      }
      el.textContent = 'Note: ' + note;
    });
  }

  function openTermsNoteModal() {
    var modal = byId('proTermsModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proTermsModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card" style="max-width:410px">' +
          '<div class="pro-modal-head">' +
            '<h3>📝 Memo Terms / Transport / LR Note</h3>' +
            '<button type="button" class="modal-close" id="closeTermsModalBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<div class="field">' +
              '<label for="proTermsInput">Custom Note on Output Memo (Optional)</label>' +
              '<input type="text" id="proTermsInput" placeholder="e.g. Goods once sold will not be taken back • LR No: 4521">' +
            '</div>' +
            '<div class="two" style="margin-top:10px">' +
              '<button type="button" class="btn btn-secondary" id="clearTermsBtn">Clear Note</button>' +
              '<button type="button" class="btn btn-primary" id="saveTermsBtn" style="margin-top:0">Apply on Memo</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('closeTermsModalBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });

      byId('saveTermsBtn').addEventListener('click', function () {
        var val = (byId('proTermsInput').value || '').trim();
        try { localStorage.setItem(TERMS_NOTE_KEY, val); } catch (e) {}
        applyTermsNoteToSheets();
        modal.hidden = true;
      });

      byId('clearTermsBtn').addEventListener('click', function () {
        byId('proTermsInput').value = '';
        try { localStorage.removeItem(TERMS_NOTE_KEY); } catch (e) {}
        applyTermsNoteToSheets();
        modal.hidden = true;
      });
    }
    try { byId('proTermsInput').value = localStorage.getItem(TERMS_NOTE_KEY) || ''; } catch (e) {}
    modal.hidden = false;
  }

  /* 3. SPOTLIGHT QUICK COMMAND & MEMO FINDER */
  function openSpotlightModal() {
    var modal = byId('proSpotlightModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'proSpotlightModal';
      modal.className = 'pro-modal-backdrop';
      modal.innerHTML =
        '<div class="pro-modal-card" style="max-width:440px">' +
          '<div class="pro-modal-head">' +
            '<h3>🔍 Quick Jump &amp; Actions</h3>' +
            '<button type="button" class="modal-close" id="closeSpotlightBtn">×</button>' +
          '</div>' +
          '<div class="pro-modal-body">' +
            '<input type="text" id="spotlightSearchInput" placeholder="Search memo no, client name, or action…">' +
            '<div id="spotlightResults" style="margin-top:10px"></div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('closeSpotlightBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
      byId('spotlightSearchInput').addEventListener('input', renderSpotlightResults);
    }
    modal.hidden = false;
    byId('spotlightSearchInput').value = '';
    renderSpotlightResults();
    setTimeout(function () { byId('spotlightSearchInput').focus(); }, 50);
  }

  function renderSpotlightResults() {
    var resEl = byId('spotlightResults');
    if (!resEl) return;
    var q = (byId('spotlightSearchInput').value || '').trim().toLowerCase();

    var quickActions = [
      { label: '➕ Create Brand New Cash Memo', run: function () { if (byId('nextMemoBtn')) byId('nextMemoBtn').click(); } },
      { label: '📊 Open Khata Summary & Analytics', run: function () { if (byId('navSummaryBtn')) byId('navSummaryBtn').click(); } },
      { label: '🎨 Customize Memo Colors & Fonts', run: function () { if (byId('navDesignBtn')) byId('navDesignBtn').click(); } },
      { label: '📦 Open Item Price Book', run: function () { if (window.__openSmartCatalogModal) window.__openSmartCatalogModal(); } },
      { label: '🧮 Open Billing Calculator', run: openCalculatorModal },
      { label: '⚙️ Open Shop Profile & Drive Settings', run: function () { if (byId('navSettingsBtn')) byId('navSettingsBtn').click(); } }
    ];

    var matchedActions = quickActions.filter(function (a) {
      return !q || a.label.toLowerCase().indexOf(q) !== -1;
    });

    resEl.innerHTML = matchedActions.map(function (a, idx) {
      return '<div class="cmd-item" data-act="' + idx + '"><span>' + a.label + '</span><span>↵</span></div>';
    }).join('');

    resEl.querySelectorAll('.cmd-item').forEach(function (item) {
      item.addEventListener('click', function () {
        var act = matchedActions[Number(item.getAttribute('data-act'))];
        byId('proSpotlightModal').hidden = true;
        if (act && act.run) act.run();
      });
    });
  }

  function injectEditorToolbar() {
    var panel = byId('editorControlsPanel');
    if (!panel || byId('proEditorToolbar')) return;

    var bar = document.createElement('div');
    bar.id = 'proEditorToolbar';
    bar.className = 'pro-editor-toolbar';
    bar.innerHTML =
      '<button type="button" class="pro-tool-chip" id="toolCatalogBtn"><span>📦</span><span>Rate Book</span></button>' +
      '<button type="button" class="pro-tool-chip" id="toolCalcBtn"><span>🧮</span><span>Calculator</span></button>' +
      '<button type="button" class="pro-tool-chip" id="toolTermsBtn"><span>📝</span><span>Memo Note</span></button>' +
      '<button type="button" class="pro-tool-chip" id="toolSpotBtn"><span>🔍</span><span>Quick Jump</span></button>';

    var firstGroup = panel.querySelector('.editor-card-group');
    if (firstGroup) {
      panel.insertBefore(bar, firstGroup);
    } else {
      panel.appendChild(bar);
    }

    byId('toolCatalogBtn').addEventListener('click', function () {
      if (window.__openSmartCatalogModal) window.__openSmartCatalogModal();
    });
    byId('toolCalcBtn').addEventListener('click', openCalculatorModal);
    byId('toolTermsBtn').addEventListener('click', openTermsNoteModal);
    byId('toolSpotBtn').addEventListener('click', openSpotlightModal);
  }

  function initProPowerTools() {
    injectEditorToolbar();
    applyTermsNoteToSheets();

    var pagesContainer = byId('pagesContainer');
    if (pagesContainer && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        applyTermsNoteToSheets();
      });
      obs.observe(pagesContainer, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProPowerTools);
  } else {
    initProPowerTools();
  }
})();
