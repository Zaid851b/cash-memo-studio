/* ==========================================================================
   CASH MEMO STUDIO ULTRA ENTERPRISE v33 — INTERACTIVE UX & GRAPHICS ENGINE
   ========================================================================== */
(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }

  /* 1. TOAST NOTIFICATION ENGINE */
  window.showUltraToast = function (msg, type) {
    var stack = byId('u33ToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'u33ToastStack';
      document.body.appendChild(stack);
    }
    var t = document.createElement('div');
    t.className = 'u33-toast ' + (type || 'success');
    t.innerHTML = '<span>' + (type === 'error' ? '⚠️' : '✨') + '</span><span>' + msg + '</span>';
    stack.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 300);
    }, 2800);
  };

  /* 2. SUBTLE GOLD/EMERALD CONFETTI BURST */
  window.triggerUltraConfetti = function () {
    var colors = ['#d4a017', '#fbbf24', '#2563eb', '#10b981', '#f8fafc'];
    for (var i = 0; i < 28; i++) {
      var p = document.createElement('div');
      var sz = 6 + Math.random() * 5;
      p.style.cssText =
        'position:fixed;z-index:99999;pointer-events:none;border-radius:2px;' +
        'width:' + sz + 'px;height:' + sz + 'px;' +
        'background:' + colors[i % colors.length] + ';' +
        'left:' + (25 + Math.random() * 50) + 'vw;top:18vh;' +
        'transition:transform 1.1s cubic-bezier(.16,1,.3,1), opacity 1.1s ease;';
      document.body.appendChild(p);
      (function (el) {
        requestAnimationFrame(function () {
          var dx = (Math.random() - 0.5) * 280;
          var dy = 180 + Math.random() * 260;
          var rot = Math.random() * 540;
          el.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) rotate(' + rot + 'deg)';
          el.style.opacity = '0';
        });
        setTimeout(function () { el.remove(); }, 1150);
      })(p);
    }
  };

  /* 3. UPGRADE SIDEBAR EMOJIS TO CRISP VECTOR SVG ICONS */
  function upgradeSidebarIcons() {
    var icons = {
      navEditorBtn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
      navSummaryBtn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
      navGstSetupBtn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg>',
      navDesignBtn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
      navSettingsBtn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
    };
    Object.keys(icons).forEach(function (id) {
      var btn = byId(id);
      if (!btn) return;
      var firstSpan = btn.querySelector('span:first-child');
      if (firstSpan) firstSpan.innerHTML = icons[id];
    });

    var meta = document.querySelector('.left-drawer-meta');
    if (meta && !document.querySelector('.u33-pro-badge')) {
      var b = document.createElement('div');
      b.className = 'u33-pro-badge';
      b.innerHTML = '<span>●</span><span>ULTRA v33 PRO</span>';
      meta.appendChild(b);
    }
  }

  /* 4. HEADER COMMAND BAR (CTRL+K SEARCH + 1-CLICK SHOWCASE DEMO) */
  function injectHeaderControls() {
    var navInner = document.querySelector('.workspace-nav-inner');
    if (!navInner || byId('u33CmdOpenBtn')) return;
    var actions = navInner.querySelector('.ws-header-actions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'ws-header-actions';
      navInner.appendChild(actions);
    }

    var cmdBtn = document.createElement('button');
    cmdBtn.type = 'button';
    cmdBtn.id = 'u33CmdOpenBtn';
    cmdBtn.className = 'u33-hdr-pill';
    cmdBtn.innerHTML = '<span>⌘</span><span class="u33-hide-sm">Quick Search</span><kbd>Ctrl+K</kbd>';
    cmdBtn.addEventListener('click', function (e) { e.stopPropagation(); openCommandPalette(); });

    var demoBtn = document.createElement('button');
    demoBtn.type = 'button';
    demoBtn.id = 'u33DemoBtn';
    demoBtn.className = 'u33-hdr-pill gold';
    demoBtn.title = 'Load sample Indian business bills & Khata for client demo';
    demoBtn.innerHTML = '<span>✨</span><span class="u33-hide-sm">Demo Showcase</span>';
    demoBtn.addEventListener('click', function (e) { e.stopPropagation(); loadCommercialShowcaseData(); });

    actions.insertBefore(demoBtn, actions.firstChild);
    actions.insertBefore(cmdBtn, actions.firstChild);
  }

  /* 5. 1-CLICK SHOWCASE DEMO DATA (FOR SELLING TO BUYERS) */
  function loadCommercialShowcaseData() {
    var existing = {};
    try { existing = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}'); } catch (e) {}
    if (Object.keys(existing).length > 0 && !confirm('Demo Showcase sample bills & Khata add karne hain? (Aapke existing records safe rahenge; Settings -> Reset Demo Memos se kabhi bhi clean kar sakte hain)')) {
      return;
    }

    var nowIso = new Date().toISOString();
    var demoMemos = {
      'GST-2026-101': {
        docType: 'gst',
        gstDetails: { gstRate: 18, gstTaxType: 'cgst_sgst', gstBillMeta: { buyerGstin: '24AABCP4821K1Z8', buyerState: '24 - Gujarat', copyLabel: 'Original For Recipient', taxMode: 'cgst_sgst', gstRate: '18' } },
        memoNo: 'GST-2026-101',
        memoDate: '16 Dec 2026',
        clientName: 'Patel Industrial Bearings',
        location: 'Chitra GIDC, Bhavnagar, Gujarat',
        clientMobile: '9825011223',
        items: [
          { description: 'SKF 6205-2Z Deep Groove Bearing', hsn: '84821090', unit: 'PCS', qty: 20, rate: 420 },
          { description: 'FAG 6308 Heavy Duty Bearing', hsn: '84821090', unit: 'PCS', qty: 10, rate: 890 }
        ],
        freightCharge: '350',
        discountAmount: '0',
        paymentStatus: 'paid',
        advanceAmount: '',
        netTotal: 20827,
        updatedAt: nowIso
      },
      'MEMO-2026-102': {
        docType: 'cash_memo',
        memoNo: 'MEMO-2026-102',
        memoDate: '15 Dec 2026',
        clientName: 'Shreeji Hardware & Mill Store',
        location: 'Kumbharwada, Bhavnagar',
        clientMobile: '9898044556',
        items: [
          { description: 'V-Belt B-52 Fenner Original', qty: 12, rate: 310 },
          { description: 'Grease Gun Heavy Steel', qty: 4, rate: 650 }
        ],
        freightCharge: '150',
        discountAmount: '100',
        paymentStatus: 'partial',
        advanceAmount: '4000',
        netTotal: 6370,
        updatedAt: nowIso
      },
      'GST-2026-103': {
        docType: 'gst',
        gstDetails: { gstRate: 18, gstTaxType: 'igst', gstBillMeta: { buyerGstin: '27AADCM9012M1Z2', buyerState: '27 - Maharashtra', copyLabel: 'Original For Recipient', taxMode: 'igst', gstRate: '18' } },
        memoNo: 'GST-2026-103',
        memoDate: '12 Dec 2026',
        clientName: 'Mehta Engineering Works',
        location: 'Andheri East, Mumbai, Maharashtra',
        clientMobile: '9820199887',
        items: [
          { description: 'NBC Taper Roller 30208', hsn: '84822011', unit: 'PCS', qty: 15, rate: 760 }
        ],
        freightCharge: '600',
        discountAmount: '0',
        paymentStatus: 'unpaid',
        advanceAmount: '',
        netTotal: 14160,
        updatedAt: nowIso
      },
      'MEMO-2026-104': {
        docType: 'cash_memo',
        memoNo: 'MEMO-2026-104',
        memoDate: '28 Nov 2026',
        clientName: 'Khodiyar Agro Machinery',
        location: 'Sihor, Gujarat',
        clientMobile: '9909977665',
        items: [
          { description: 'Pillow Block UCP-206', qty: 8, rate: 580 },
          { description: 'Oil Seal 35x52x10', qty: 25, rate: 65 }
        ],
        freightCharge: '0',
        discountAmount: '165',
        paymentStatus: 'paid',
        advanceAmount: '',
        netTotal: 6100,
        updatedAt: nowIso
      }
    };

    var merged = Object.assign({}, existing, demoMemos);
    localStorage.setItem('cashMemoStudio_Archive_v3', JSON.stringify(merged));
    window.triggerUltraConfetti();
    window.showUltraToast('Demo Showcase Data Loaded! Opening Khata Summary...', 'success');
    setTimeout(function () { window.location.reload(); }, 900);
  }

  /* 6. LIVE FLOATING BILL HUD */
  function initFloatingHud() {
    if (byId('u33FloatingHud')) return;
    var hud = document.createElement('div');
    hud.id = 'u33FloatingHud';
    hud.className = 'u33-floating-hud';
    hud.innerHTML =
      '<div class="u33-hud-meta">' +
        '<span class="u33-hud-mode" id="u33HudMode">CASH MEMO</span>' +
        '<span class="u33-hud-total" id="u33HudTotal">₹0.00</span>' +
        '<span class="u33-hud-items" id="u33HudItems">0 items</span>' +
      '</div>' +
      '<div class="u33-hud-actions">' +
        '<button type="button" class="u33-hud-btn thermal" id="u33HudThermalBtn" title="80mm Thermal POS Receipt"><span>🧾</span><span class="lbl">80mm</span></button>' +
        '<button type="button" class="u33-hud-btn" id="u33HudPdfBtn" title="Print / PDF"><span>🖨️</span><span class="lbl">PDF</span></button>' +
        '<button type="button" class="u33-hud-btn wa" id="u33HudWaBtn" title="Share on WhatsApp"><span>💬</span><span class="lbl">Share</span></button>' +
      '</div>';
    document.body.appendChild(hud);

    byId('u33HudThermalBtn').addEventListener('click', function () {
      if (window.__openThermalReceiptModal) window.__openThermalReceiptModal();
    });
    byId('u33HudPdfBtn').addEventListener('click', function () {
      if (byId('printBtn')) byId('printBtn').click();
    });
    byId('u33HudWaBtn').addEventListener('click', function () {
      if (byId('shareWhatsappBtn')) byId('shareWhatsappBtn').click();
    });

    function syncHud() {
      var ed = byId('editorWorkspace');
      var isEditorVisible = ed && !ed.hidden;
      hud.classList.toggle('hud-hidden', !isEditorVisible);
      if (!isEditorVisible) return;

      var mode = window.__currentDocMode || 'cash_memo';
      byId('u33HudMode').textContent = mode === 'gst' ? 'GST INVOICE' : (mode === 'quotation' ? 'QUOTATION' : 'CASH MEMO');

      var sub = 0, count = 0;
      document.querySelectorAll('#itemEditors .item-editor').forEach(function (row) {
        var d = ((row.querySelector('input[data-f="description"]') || {}).value || '').trim();
        var q = Number((row.querySelector('input[data-f="qty"]') || {}).value || 0);
        var r = Number((row.querySelector('input[data-f="rate"]') || {}).value || 0);
        if (d || r > 0) {
          count++;
          sub += Math.max(0, q) * Math.max(0, r);
        }
      });
      var freight = Math.max(0, Number((byId('freightCharge') || {}).value || 0));
      var disc = Math.max(0, Number((byId('discountAmount') || {}).value || 0));
      var taxable = Math.max(0, sub + freight - disc);
      var gstRate = (mode === 'gst' && window.__getGstLiveState) ? Number(window.__getGstLiveState().gstRate || 0) : 0;
      var grand = taxable + (taxable * gstRate / 100);

      byId('u33HudTotal').textContent = '₹' + grand.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      byId('u33HudItems').textContent = count + (count === 1 ? ' item' : ' items');
    }

    var pc = byId('pagesContainer');
    if (pc && typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncHud).observe(pc, { childList: true, subtree: true });
    }
    document.addEventListener('click', function () { setTimeout(syncHud, 60); });
    setTimeout(syncHud, 250);
  }

  /* 7. INTERACTIVE SVG DONUT GAUGE IN KHATA SUMMARY */
  function renderKhataDonutGauge() {
    var banner = byId('khataProBanner');
    if (!banner) return;
    var existing = byId('u33DonutCard');

    var raw = {};
    try { raw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}'); } catch (e) {}
    var memos = Object.values(raw && raw.memos ? raw.memos : (raw || {})).filter(function (m) { return m && m.memoNo; });

    var paidAmt = 0, dueAmt = 0, totalAmt = 0;
    memos.forEach(function (m) {
      var net = Number(m.netTotal || 0);
      totalAmt += net;
      if (m.paymentStatus === 'paid') paidAmt += net;
      else if (m.paymentStatus === 'unpaid') dueAmt += net;
      else if (m.paymentStatus === 'partial') {
        var adv = Math.max(0, Number(m.advanceAmount || 0));
        paidAmt += Math.min(net, adv);
        if (net > adv) dueAmt += (net - adv);
      }
    });

    var tracked = paidAmt + dueAmt;
    var pct = tracked > 0 ? Math.min(100, Math.round((paidAmt / tracked) * 100)) : (totalAmt > 0 ? 100 : 0);
    var radius = 44;
    var circ = 2 * Math.PI * radius;
    var dashOffset = circ - (pct / 100) * circ;

    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'u33DonutCard';
      existing.className = 'kp-panel';
      banner.style.gridTemplateColumns = 'repeat(auto-fit, minmax(260px, 1fr))';
      banner.appendChild(existing);
    }

    existing.innerHTML =
      '<div class="kp-title"><span>🎯 Cashflow Health</span><span style="font-size:10.5px;color:#10b981">Live Ratio</span></div>' +
      '<div class="u33-donut-panel">' +
        '<div class="u33-donut-wrap">' +
          '<svg width="114" height="114" viewBox="0 0 114 114" style="transform:rotate(-90deg)">' +
            '<circle cx="57" cy="57" r="' + radius + '" fill="none" stroke="rgba(220,38,38,0.18)" stroke-width="11"/>' +
            '<circle cx="57" cy="57" r="' + radius + '" fill="none" stroke="#10b981" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + dashOffset.toFixed(1) + '" style="transition:stroke-dashoffset 0.7s cubic-bezier(.22,1,.36,1)"/>' +
          '</svg>' +
          '<div class="u33-donut-center">' +
            '<div class="u33-donut-pct">' + pct + '%</div>' +
            '<div class="u33-donut-sub">Collected</div>' +
          '</div>' +
        '</div>' +
        '<div class="u33-legend-list">' +
          '<div class="u33-legend-row"><span><span class="u33-dot" style="background:#10b981"></span>Received</span><strong>₹' + Math.round(paidAmt).toLocaleString('en-IN') + '</strong></div>' +
          '<div class="u33-legend-row"><span><span class="u33-dot" style="background:#ef4444"></span>Pending</span><strong>₹' + Math.round(dueAmt).toLocaleString('en-IN') + '</strong></div>' +
          '<div class="u33-legend-row"><span><span class="u33-dot" style="background:#2563eb"></span>Total Bills</span><strong>' + memos.length + '</strong></div>' +
        '</div>' +
      '</div>';
  }

  /* 8. EXECUTIVE COMMAND PALETTE (CTRL+K) */
  function openCommandPalette() {
    var modal = byId('u33CmdModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'u33CmdModal';
      modal.className = 'u33-cmd-backdrop';
      modal.innerHTML =
        '<div class="u33-cmd-box">' +
          '<div class="u33-cmd-input-wrap">' +
            '<span style="font-size:17px;opacity:0.65">⌘</span>' +
            '<input id="u33CmdInput" type="text" placeholder="Search memos, parties, or run any action (Esc to close)..." autocomplete="off">' +
            '<button type="button" class="modal-close" id="u33CmdCloseBtn">×</button>' +
          '</div>' +
          '<div class="u33-cmd-results" id="u33CmdResults"></div>' +
        '</div>';
      document.body.appendChild(modal);

      byId('u33CmdCloseBtn').addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
      byId('u33CmdInput').addEventListener('input', renderCommandResults);
    }
    modal.hidden = false;
    byId('u33CmdInput').value = '';
    renderCommandResults();
    setTimeout(function () { byId('u33CmdInput').focus(); }, 30);
  }

  function renderCommandResults() {
    var res = byId('u33CmdResults');
    if (!res) return;
    var q = (byId('u33CmdInput').value || '').trim().toLowerCase();

    var actions = [
      { title: 'Create Brand New Bill / Khata', sub: 'Alt+N', run: function () { if (byId('nextMemoBtn')) byId('nextMemoBtn').click(); } },
      { title: 'Open 80mm Thermal POS Receipt', sub: 'Thermal Printer', run: function () { if (window.__openThermalReceiptModal) window.__openThermalReceiptModal(); } },
      { title: 'Switch to GST Tax Invoice Mode', sub: 'CGST/SGST/IGST', run: function () { var b = document.querySelector('.doc-mode-btn[data-doc-mode="gst"]'); if (b) b.click(); } },
      { title: 'Switch to Cash Memo Mode', sub: 'Retail Bill', run: function () { var b = document.querySelector('.doc-mode-btn[data-doc-mode="cash_memo"]'); if (b) b.click(); } },
      { title: 'Open Khata Summary & Analytics', sub: 'Alt+2', run: function () { if (byId('navSummaryBtn')) byId('navSummaryBtn').click(); } },
      { title: 'Open Ultra Memo Designer', sub: 'Colors & Fonts', run: function () { if (byId('navDesignBtn')) byId('navDesignBtn').click(); } },
      { title: 'Load Showcase Demo Data', sub: 'For Client Pitch', run: loadCommercialShowcaseData },
      { title: 'Cycle Theme (Studio / Dark Pro / Daylight)', sub: 'Appearance', run: function () { if (byId('themeCycleBtn')) byId('themeCycleBtn').click(); } }
    ];

    var matched = actions.filter(function (a) {
      return !q || a.title.toLowerCase().indexOf(q) !== -1 || a.sub.toLowerCase().indexOf(q) !== -1;
    });

    var raw = {};
    try { raw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}'); } catch (e) {}
    var memos = Object.values(raw && raw.memos ? raw.memos : (raw || {})).filter(function (m) {
      if (!m || !m.memoNo) return false;
      if (!q) return true;
      return String(m.memoNo).toLowerCase().indexOf(q) !== -1 ||
        String(m.clientName || '').toLowerCase().indexOf(q) !== -1;
    }).slice(0, 5);

    var html = '<div class="u33-cmd-group">Quick Actions</div>';
    html += matched.map(function (a, i) {
      return '<div class="u33-cmd-row" data-act="' + i + '"><span>' + a.title + '</span><small>' + a.sub + '</small></div>';
    }).join('');

    if (memos.length) {
      html += '<div class="u33-cmd-group">Recent Saved Bills</div>';
      html += memos.map(function (m) {
        return '<div class="u33-cmd-row" data-memo="' + m.memoNo + '"><span>' + m.memoNo + ' — ' + (m.clientName || 'Walk-in') + '</span><small>₹' + Math.round(m.netTotal || 0).toLocaleString('en-IN') + '</small></div>';
      }).join('');
    }

    res.innerHTML = html;
    res.querySelectorAll('[data-act]').forEach(function (el) {
      el.addEventListener('click', function () {
        byId('u33CmdModal').hidden = true;
        var a = matched[Number(el.getAttribute('data-act'))];
        if (a && a.run) a.run();
      });
    });
    res.querySelectorAll('[data-memo]').forEach(function (el) {
      el.addEventListener('click', function () {
        var no = el.getAttribute('data-memo');
        byId('u33CmdModal').hidden = true;
        if (byId('navSummaryBtn')) byId('navSummaryBtn').click();
        setTimeout(function () {
          var s = byId('ledgerSearchInput');
          if (s) { s.value = no; s.dispatchEvent(new Event('input', { bubbles: true })); }
        }, 80);
      });
    });
  }

  /* 9. GLOBAL KEYBOARD SHORTCUTS */
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape' && byId('u33CmdModal') && !byId('u33CmdModal').hidden) {
      byId('u33CmdModal').hidden = true;
    } else if (e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      if (byId('nextMemoBtn')) byId('nextMemoBtn').click();
    } else if (e.altKey && e.key === '1') {
      if (byId('navEditorBtn')) byId('navEditorBtn').click();
    } else if (e.altKey && e.key === '2') {
      if (byId('navSummaryBtn')) byId('navSummaryBtn').click();
    } else if (e.altKey && e.key === '3') {
      if (byId('navGstSetupBtn')) byId('navGstSetupBtn').click();
    } else if (e.altKey && e.key === '4') {
      if (byId('navSettingsBtn')) byId('navSettingsBtn').click();
    }
  });

  document.addEventListener('DOMContentLoaded', function () {
    upgradeSidebarIcons();
    setTimeout(injectHeaderControls, 140);
    initFloatingHud();

    // Observe Khata Pro Banner to attach SVG Donut Gauge whenever Khata renders
    var sumWs = byId('summaryWorkspace');
    if (sumWs && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        if (byId('khataProBanner') && !byId('u33DonutCard')) {
          renderKhataDonutGauge();
        }
      }).observe(sumWs, { childList: true, subtree: true });
    }
    var navSum = byId('navSummaryBtn');
    if (navSum) {
      navSum.addEventListener('click', function () {
        setTimeout(renderKhataDonutGauge, 120);
      });
    }

    // Celebrate when bill marked Paid
    var paySel = byId('paymentStatus');
    if (paySel) {
      paySel.addEventListener('change', function () {
        if (paySel.value === 'paid') {
          window.triggerUltraConfetti();
          window.showUltraToast('Bill marked PAID!', 'success');
        }
      });
    }
  });
})();
