/* ==========================================================================
   CASH MEMO STUDIO — BATCH 2 & 3 AURA UI/UX ENGINE (aura-ux.js)
   - Quick Party & Top Item Chips (Bill Editor)
   - Post-Save Quick Share Strip + Paid Celebration
   - Preview Zoom Controls + Floating Total Pill
   - Search Clear (x) + Khata 1-Tap Quick Filter Chips + Quick Peek Timeline
   - Dashboard Ambient Hero Pulse, Animated KPI Count-Up & 7-Day SVG Chart
   - Party Profile Quick Sheet
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  function esc(s) {
    return CMS.esc ? CMS.esc(s) : String(s || '');
  }

  /* ---------------- 1. SEARCH CLEAR BUTTONS (x) ---------------- */
  function attachSearchClear(inputId) {
    var inp = $(inputId);
    if (!inp || inp.__cmsClearBound) return;
    inp.__cmsClearBound = true;
    var wrap = document.createElement('div');
    wrap.className = 'cms-search-wrap';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cms-search-clear';
    btn.setAttribute('aria-label', 'Clear search');
    btn.textContent = '×';
    btn.hidden = !inp.value;
    wrap.appendChild(btn);

    function sync() { btn.hidden = !inp.value; }
    inp.addEventListener('input', sync);
    btn.addEventListener('click', function () {
      inp.value = '';
      sync();
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.focus();
    });
  }

  /* ---------------- 2. BILL EDITOR QUICK CHIPS & POST-SAVE STRIP ---------------- */
  function getTopParties(limit) {
    var counts = {};
    var latest = {};
    Object.values(CMS.state.memos || {}).forEach(function (m) {
      if (!m || !m.clientName) return;
      var k = m.clientName.trim().toUpperCase();
      if (!k) return;
      counts[k] = (counts[k] || 0) + 1;
      latest[k] = m;
    });
    Object.values(CMS.state.parties || {}).forEach(function (p) {
      if (!p || !p.name) return;
      var k = p.name.trim().toUpperCase();
      if (!counts[k]) counts[k] = 0.5;
      if (!latest[k]) latest[k] = { clientName: p.name, location: p.location || '', clientMobile: p.mobile || '', buyerGstin: p.gstin || '' };
    });
    return Object.keys(counts)
      .sort(function (a, b) { return counts[b] - counts[a]; })
      .slice(0, limit || 4)
      .map(function (k) { return latest[k]; });
  }

  function getTopItems(limit) {
    var counts = {};
    var meta = {};
    Object.values(CMS.state.memos || {}).forEach(function (m) {
      if (!m || !Array.isArray(m.items)) return;
      m.items.forEach(function (it) {
        var d = String(it && it.description || '').trim();
        if (!d) return;
        var k = d.toUpperCase();
        counts[k] = (counts[k] || 0) + 1;
        meta[k] = { description: d, rate: it.rate, hsn: it.hsn || '', unit: it.unit || '' };
      });
    });
    Object.values(CMS.state.catalog || {}).forEach(function (c) {
      if (!c || !c.name) return;
      var k = c.name.trim().toUpperCase();
      if (!counts[k]) counts[k] = 0.5;
      if (!meta[k]) meta[k] = { description: c.name, rate: c.rate, hsn: c.hsn || '', unit: c.unit || '' };
    });
    return Object.keys(counts)
      .sort(function (a, b) { return counts[b] - counts[a]; })
      .slice(0, limit || 5)
      .map(function (k) { return meta[k]; });
  }

  function renderEditorQuickChips() {
    var clientInp = $('clientName');
    if (clientInp) {
      var pHost = $('cmsPartyQuickChips');
      if (!pHost) {
        pHost = document.createElement('div');
        pHost.id = 'cmsPartyQuickChips';
        pHost.className = 'cms-quick-chips';
        clientInp.parentNode.appendChild(pHost);
      }
      var parties = getTopParties(4);
      if (!parties.length) {
        pHost.hidden = true;
      } else {
        pHost.hidden = false;
        pHost.innerHTML = parties.map(function (p, idx) {
          return '<button type="button" class="cms-chip-btn" data-pchip="' + idx + '">' + esc(p.clientName) + '</button>';
        }).join('');
        pHost.querySelectorAll('[data-pchip]').forEach(function (b) {
          b.addEventListener('click', function () {
            var p = parties[Number(b.dataset.pchip)];
            if (!p) return;
            clientInp.value = p.clientName || '';
            clientInp.dispatchEvent(new Event('input', { bubbles: true }));
            if ($('location') && p.location) {
              $('location').value = p.location;
              $('location').dispatchEvent(new Event('input', { bubbles: true }));
            }
            if ($('clientMobile') && p.clientMobile) {
              $('clientMobile').value = p.clientMobile;
              $('clientMobile').dispatchEvent(new Event('input', { bubbles: true }));
            }
            if ($('gstBuyerGstin') && p.buyerGstin) {
              $('gstBuyerGstin').value = p.buyerGstin;
              $('gstBuyerGstin').dispatchEvent(new Event('input', { bubbles: true }));
            }
            if ($('applyPartyRatesBtn')) $('applyPartyRatesBtn').click();
            if (CMS.showToast) CMS.showToast('Selected ' + p.clientName);
          });
        });
      }
    }

    var itemEditors = $('itemEditors');
    if (itemEditors) {
      var iHost = $('cmsItemQuickChips');
      if (!iHost) {
        iHost = document.createElement('div');
        iHost.id = 'cmsItemQuickChips';
        iHost.className = 'cms-quick-chips';
        iHost.style.marginBottom = '10px';
        itemEditors.parentNode.insertBefore(iHost, itemEditors);
      }
      var items = getTopItems(5);
      if (!items.length) {
        iHost.hidden = true;
      } else {
        iHost.hidden = false;
        iHost.innerHTML = '<span class="cms-chip-label">Quick add:</span>' + items.map(function (it, idx) {
          return '<button type="button" class="cms-chip-btn" data-ichip="' + idx + '">+ ' + esc(it.description) + '</button>';
        }).join('');
        iHost.querySelectorAll('[data-ichip]').forEach(function (b) {
          b.addEventListener('click', function () {
            var it = items[Number(b.dataset.ichip)];
            if (!it || !CMS.state || !Array.isArray(CMS.state.items)) return;
            var arr = CMS.state.items;
            var target = { description: it.description, hsn: it.hsn || '', unit: it.unit || '', qty: 1, rate: it.rate != null ? it.rate : '' };
            if (arr.length === 1 && !String(arr[0].description || '').trim() && !arr[0].rate) {
              arr[0] = target;
            } else {
              arr.push(target);
            }
            if (CMS.editor && CMS.editor.renderItemEditors && CMS.editor.renderPreview) {
              CMS.editor.renderItemEditors();
              CMS.editor.renderPreview(true);
            }
            if (CMS.showToast) CMS.showToast('Added ' + it.description);
          });
        });
      }
    }
  }

  function initPostSaveStrip() {
    var actions = $('editorDraftActions');
    if (!actions || $('cmsPostSaveStrip')) return;
    var strip = document.createElement('div');
    strip.id = 'cmsPostSaveStrip';
    strip.className = 'cms-post-save-strip';
    strip.hidden = true;
    strip.innerHTML =
      '<div class="cms-ps-badge" id="cmsPsBadge">Saved ✓</div>' +
      '<div class="cms-ps-btns">' +
        '<button type="button" class="btn btn-sm btn-wa" id="cmsPsWaBtn">WhatsApp</button>' +
        '<button type="button" class="btn btn-sm" id="cmsPsPngBtn">Save PNG</button>' +
        '<button type="button" class="btn btn-sm" id="cmsPsPrintBtn">Print</button>' +
        '<button type="button" class="btn btn-sm btn-primary" id="cmsPsNewBtn">+ New Bill</button>' +
      '</div>';
    actions.parentNode.insertBefore(strip, actions.nextSibling);

    $('cmsPsWaBtn').addEventListener('click', function () { if ($('shareWhatsappBtn')) $('shareWhatsappBtn').click(); });
    $('cmsPsPngBtn').addEventListener('click', function () { if ($('downloadPngBtn')) $('downloadPngBtn').click(); });
    $('cmsPsPrintBtn').addEventListener('click', function () { if ($('printPdfBtn')) $('printPdfBtn').click(); });
    $('cmsPsNewBtn').addEventListener('click', function () {
      strip.hidden = true;
      if (CMS.editor && CMS.editor.startNewBill) CMS.editor.startNewBill();
    });

    document.addEventListener('cms:bill-saved', function (e) {
      var d = (e && e.detail) || {};
      var badge = $('cmsPsBadge');
      if (badge) {
        if (d.status === 'paid') {
          badge.textContent = 'Paid in Full ✓';
          badge.className = 'cms-ps-badge is-paid';
        } else {
          badge.textContent = (d.wasEditing ? 'Updated ' : 'Saved ') + (d.memoNo || '') + ' ✓';
          badge.className = 'cms-ps-badge';
        }
      }
      strip.hidden = false;
      strip.classList.remove('cms-focus-glow');
      void strip.offsetWidth;
      strip.classList.add('cms-focus-glow');
      renderEditorQuickChips();
    });
  }

  /* ---------------- 3. MOBILE STICKY SAVE & DESKTOP FLOATING TOTAL PILL ---------------- */
  function initEditorStickyEnhancements() {
    var iconGroup = document.querySelector('#mobStickyTotal .mob-icon-actions');
    if (iconGroup && !$('mobQuickSaveBtn')) {
      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'mob-act-icon is-save';
      saveBtn.id = 'mobQuickSaveBtn';
      saveBtn.title = 'Save to Khata';
      saveBtn.setAttribute('aria-label', 'Save to Khata');
      saveBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>';
      saveBtn.addEventListener('click', function () {
        if ($('saveBillBtn')) $('saveBillBtn').click();
      });
      iconGroup.insertBefore(saveBtn, iconGroup.firstChild);
    }

    if (!$('cmsFloatingTotalPill')) {
      var pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'cmsFloatingTotalPill';
      pill.className = 'cms-float-total-pill';
      pill.hidden = true;
      pill.innerHTML = '<span id="cmsFloatItems">0 items</span> • <strong id="cmsFloatAmt">₹0.00</strong>';
      pill.addEventListener('click', function () {
        var box = $('editorTotalsSummary');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      document.body.appendChild(pill);

      document.addEventListener('cms:editor-totals', function (e) {
        var d = (e && e.detail) || {};
        if ($('cmsFloatAmt')) $('cmsFloatAmt').textContent = '₹' + CMS.money(d.netTotal || 0);
        if ($('cmsFloatItems')) $('cmsFloatItems').textContent = (d.itemCount || 0) + ' item' + (d.itemCount === 1 ? '' : 's');
      });

      function updateFloatVisibility() {
        var viewEd = $('viewEditor');
        var totals = $('editorTotalsSummary');
        if (!viewEd || viewEd.hidden || !totals || window.innerWidth <= 980) {
          pill.hidden = true;
          return;
        }
        var rect = totals.getBoundingClientRect();
        pill.hidden = rect.top < window.innerHeight && rect.bottom > 0;
      }
      window.addEventListener('scroll', updateFloatVisibility, { passive: true });
      window.addEventListener('resize', updateFloatVisibility, { passive: true });
    }
  }

  /* ---------------- 4. PREVIEW ZOOM CONTROLS ---------------- */
  function initPreviewZoom() {
    var toolbar = document.querySelector('#viewEditor .preview-toolbar .icon-action-group');
    var stage = $('pagesContainer');
    if (!toolbar || !stage || $('cmsPrevZoomOut')) return;

    var zoom = 1;
    function applyZoom() {
      stage.style.transformOrigin = 'top center';
      stage.style.transform = zoom === 1 ? '' : 'scale(' + zoom.toFixed(2) + ')';
      if ($('cmsPrevZoomReset')) $('cmsPrevZoomReset').textContent = Math.round(zoom * 100) + '%';
    }

    var wrap = document.createElement('div');
    wrap.className = 'cms-zoom-group';
    wrap.innerHTML =
      '<span class="cms-ready-pill">Ready</span>' +
      '<button type="button" class="btn btn-sm" id="cmsPrevZoomOut" title="Zoom Out">−</button>' +
      '<button type="button" class="btn btn-sm" id="cmsPrevZoomReset" title="Reset Zoom">100%</button>' +
      '<button type="button" class="btn btn-sm" id="cmsPrevZoomIn" title="Zoom In">+</button>';
    toolbar.insertBefore(wrap, toolbar.firstChild);

    $('cmsPrevZoomOut').addEventListener('click', function () { zoom = Math.max(0.6, zoom - 0.1); applyZoom(); });
    $('cmsPrevZoomIn').addEventListener('click', function () { zoom = Math.min(1.4, zoom + 0.1); applyZoom(); });
    $('cmsPrevZoomReset').addEventListener('click', function () { zoom = 1; applyZoom(); });
  }

  /* ---------------- 5. KHATA QUICK CHIPS, PEEK & TIMELINE ---------------- */
  function initKhataQuickFeatures() {
    var pills = $('khataDocTypePills');
    if (pills && !$('cmsKhataQuickBar')) {
      var bar = document.createElement('div');
      bar.id = 'cmsKhataQuickBar';
      bar.className = 'cms-quick-chips';
      bar.style.marginBottom = '10px';
      bar.innerHTML =
        '<button type="button" class="cms-chip-btn" data-kq="today">Today</button>' +
        '<button type="button" class="cms-chip-btn" data-kq="week">This Week</button>' +
        '<button type="button" class="cms-chip-btn" data-kq="unpaid">Unpaid / Due</button>' +
        '<button type="button" class="cms-chip-btn" data-kq="reset">Reset Filters</button>';
      pills.parentNode.insertBefore(bar, pills);

      bar.querySelectorAll('[data-kq]').forEach(function (b) {
        b.addEventListener('click', function () {
          var q = b.dataset.kq;
          if (q === 'today') {
            if ($('ledgerSearchInput')) {
              $('ledgerSearchInput').value = CMS.today();
              $('ledgerSearchInput').dispatchEvent(new Event('input', { bubbles: true }));
            }
          } else if (q === 'week') {
            var weekAgo = Date.now() - 7 * 86400000;
            document.querySelectorAll('#khataTableBody tr').forEach(function (tr) {
              var cells = tr.querySelectorAll('td');
              var dtStr = cells.length > 1 ? cells[1].textContent.trim() : '';
              var ts = CMS.parseMemoDate ? CMS.parseMemoDate(dtStr) : 0;
              tr.style.display = (!ts || ts >= weekAgo) ? '' : 'none';
            });
            if (CMS.showToast) CMS.showToast('Showing last 7 days');
          } else if (q === 'unpaid') {
            if ($('ledgerStatusFilter')) {
              $('ledgerStatusFilter').value = 'unpaid';
              $('ledgerStatusFilter').dispatchEvent(new Event('change', { bubbles: true }));
            }
          } else {
            document.querySelectorAll('#khataTableBody tr').forEach(function (tr) { tr.style.display = ''; });
            if ($('ledgerSearchInput')) {
              $('ledgerSearchInput').value = '';
              $('ledgerSearchInput').dispatchEvent(new Event('input', { bubbles: true }));
            }
            if ($('ledgerStatusFilter')) {
              $('ledgerStatusFilter').value = 'all';
              $('ledgerStatusFilter').dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        });
      });
    }

    // Long-press Quick Peek + Left-swipe quick action bar on Khata rows
    var tbody = $('khataTableBody');
    if (tbody && !tbody.__cmsPeekBound) {
      tbody.__cmsPeekBound = true;
      var pressTimer = null;
      var rowSwipe = null;
      tbody.addEventListener('touchstart', function (e) {
        var tr = e.target && e.target.closest ? e.target.closest('tr') : null;
        if (!tr || e.target.closest('button')) return;
        var strong = tr.querySelector('td strong');
        if (!strong) return;
        var memoNo = strong.textContent.trim();
        if (e.touches && e.touches.length === 1) {
          rowSwipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, memoNo: memoNo, tr: tr };
        }
        pressTimer = setTimeout(function () {
          rowSwipe = null;
          openBillQuickPeek(memoNo);
        }, 520);
      }, { passive: true });
      tbody.addEventListener('touchmove', function (e) {
        if (!rowSwipe || !e.touches || !e.touches.length) return;
        var dx = e.touches[0].clientX - rowSwipe.x;
        var dy = e.touches[0].clientY - rowSwipe.y;
        if (Math.abs(dx) > 12 || Math.abs(dy) > 12) clearTimeout(pressTimer);
      }, { passive: true });
      tbody.addEventListener('touchend', function (e) {
        clearTimeout(pressTimer);
        if (!rowSwipe || !e.changedTouches || !e.changedTouches.length) { rowSwipe = null; return; }
        var dx = e.changedTouches[0].clientX - rowSwipe.x;
        var dy = e.changedTouches[0].clientY - rowSwipe.y;
        var info = rowSwipe;
        rowSwipe = null;
        if (dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          openBillQuickPeek(info.memoNo);
        }
      }, { passive: true });
      tbody.addEventListener('touchcancel', function () {
        clearTimeout(pressTimer);
        rowSwipe = null;
      }, { passive: true });
    }
  }

  function openBillQuickPeek(memoNo) {
    var m = CMS.state && CMS.state.memos && CMS.state.memos[memoNo];
    if (!m || !CMS.openGenericModal) return;
    var fin = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
    var st = m.paymentStatus || 'none';
    var itemsHtml = (m.items || []).slice(0, 6).map(function (it) {
      var amt = Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.rate) || 0);
      return '<div class="totals-row" style="font-size:12.5px"><span>' + esc(it.description || 'Item') + ' × ' + esc(it.qty) + '</span><strong>₹' + CMS.money(amt) + '</strong></div>';
    }).join('');
    if ((m.items || []).length > 6) {
      itemsHtml += '<div class="muted" style="font-size:11.5px;margin-top:4px">+ ' + ((m.items || []).length - 6) + ' more items</div>';
    }

    var timeline =
      '<div class="cms-timeline">' +
        '<div class="cms-tl-step is-done"><span>Created</span><small>' + esc(m.memoDate || '') + '</small></div>' +
        '<div class="cms-tl-step ' + (fin.rec > 0 ? 'is-done' : '') + '"><span>Received</span><small>₹' + CMS.money(fin.rec) + '</small></div>' +
        '<div class="cms-tl-step ' + (st === 'paid' ? 'is-done' : '') + '"><span>' + (st === 'paid' ? 'Paid in Full' : ('Due ₹' + CMS.money(fin.due))) + '</span><small>' + esc(st.toUpperCase()) + '</small></div>' +
      '</div>';

    var body =
      '<div style="margin-bottom:10px"><strong>' + esc(m.clientName || 'Walk-in') + '</strong>' +
      (m.location ? ' <span class="muted">(' + esc(m.location) + ')</span>' : '') + '</div>' +
      timeline +
      '<div class="totals-summary-box" style="margin:10px 0">' + (itemsHtml || '<div class="muted">No items</div>') +
      '<div class="totals-row grand" style="margin-top:6px"><span>Net Total</span><span>₹' + CMS.money(fin.net) + '</span></div></div>';

    var foot =
      '<button type="button" class="btn" id="cmsPeekCloseBtn">Close</button>' +
      '<button type="button" class="btn btn-primary" id="cmsPeekOpenBtn">Open in Editor</button>';
    CMS.openGenericModal('Quick Peek • ' + memoNo, body, foot, 'modal-sm');
    if ($('cmsPeekCloseBtn')) $('cmsPeekCloseBtn').onclick = function () { CMS.closeModal('genericModal'); };
    if ($('cmsPeekOpenBtn')) $('cmsPeekOpenBtn').onclick = function () {
      CMS.closeModal('genericModal');
      if (CMS.editor && CMS.editor.loadBill) CMS.editor.loadBill(memoNo, false);
    };
  }

  /* ---------------- 6. DASHBOARD AURA HERO, KPI COUNT-UP & 7-DAY SPARKLINE ---------------- */
  function animateCountUps() {
    document.querySelectorAll('#dashKpiGrid .kpi-value').forEach(function (el) {
      var raw = el.textContent.trim();
      var m = /^(₹)?([\d,]+)$/.exec(raw);
      if (!m) return;
      var prefix = m[1] || '';
      var target = Number(m[2].replace(/,/g, ''));
      if (!target || target <= 0) return;
      var start = 0;
      var t0 = performance.now();
      var dur = 320;
      function step(now) {
        var p = Math.min(1, (now - t0) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        var val = Math.round(start + (target - start) * eased);
        el.textContent = prefix + val.toLocaleString('en-IN');
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = raw;
      }
      requestAnimationFrame(step);
    });
  }

  function renderDashboardSparklineAndPulse() {
    var kpiGrid = $('dashKpiGrid');
    if (!kpiGrid) return;

    var memos = Object.values(CMS.state.memos || {}).filter(function (m) {
      return m && m.memoNo && CMS.getDocType(m) !== 'quotation';
    });

    // Ambient Hero Pulse Strip
    var todayStr = CMS.today();
    var todayCount = 0, todayAmt = 0, pendingCount = 0, totalRec = 0, totalDue = 0;
    memos.forEach(function (m) {
      var fin = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
      totalRec = CMS.round2(totalRec + fin.rec);
      totalDue = CMS.round2(totalDue + fin.due);
      if (fin.due > 0.01) pendingCount++;
      if (m.memoDate === todayStr) {
        todayCount++;
        todayAmt = CMS.round2(todayAmt + fin.net);
      }
    });
    var tracked = totalRec + totalDue;
    var pct = tracked > 0 ? Math.min(100, Math.round((totalRec / tracked) * 100)) : 0;

    var pulse = $('cmsDashAuraPulse');
    if (!pulse) {
      pulse = document.createElement('div');
      pulse.id = 'cmsDashAuraPulse';
      pulse.className = 'cms-aura-hero';
      kpiGrid.parentNode.insertBefore(pulse, kpiGrid);
    }
    var hr = new Date().getHours();
    var greet = hr < 12 ? 'Good morning' : (hr < 17 ? 'Good afternoon' : 'Good evening');
    var shop = (CMS.state.profile && CMS.state.profile.shopName && CMS.state.profile.shopName !== 'YOUR SHOP NAME')
      ? CMS.state.profile.shopName : 'Cash Memo Studio';

    pulse.innerHTML =
      '<div class="cms-aura-top">' +
        '<div>' +
          '<div class="cms-aura-greet">' + esc(greet) + ', ' + esc(shop) + '</div>' +
          '<div class="cms-aura-sub">Today: <strong>' + todayCount + '</strong> bill' + (todayCount === 1 ? '' : 's') +
            ' • <strong>₹' + CMS.money(todayAmt, 0) + '</strong> • <strong>' + pendingCount + '</strong> pending</div>' +
        '</div>' +
        '<span class="cms-aura-pct">' + pct + '% Collected</span>' +
      '</div>' +
      '<div class="cms-aura-progress"><span style="width:' + pct + '%"></span></div>';

    // 7-Day Sales Sparkline Card
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      var startTs = d.getTime();
      var endTs = startTs + 86400000;
      var dd = String(d.getDate()).padStart(2, '0');
      var mm = String(d.getMonth() + 1).padStart(2, '0');
      days.push({ label: dd + '/' + mm, startTs: startTs, endTs: endTs, total: 0 });
    }
    memos.forEach(function (m) {
      var ts = CMS.parseMemoDate ? CMS.parseMemoDate(m.memoDate, m.updatedAt) : 0;
      if (!ts) return;
      for (var j = 0; j < days.length; j++) {
        if (ts >= days[j].startTs && ts < days[j].endTs) {
          days[j].total = CMS.round2(days[j].total + (Number(m.netTotal) || 0));
          break;
        }
      }
    });
    var maxVal = Math.max(1, Math.max.apply(null, days.map(function (x) { return x.total; })));
    var sparkCard = $('cmsDashSparkCard');
    if (!sparkCard) {
      sparkCard = document.createElement('div');
      sparkCard.id = 'cmsDashSparkCard';
      sparkCard.className = 'card';
      sparkCard.style.marginBottom = '16px';
      var dashGrid = document.querySelector('#viewDashboard .dash-grid');
      if (dashGrid) dashGrid.parentNode.insertBefore(sparkCard, dashGrid);
      else kpiGrid.parentNode.appendChild(sparkCard);
    }
    var barsHtml = days.map(function (x) {
      var h = Math.max(8, Math.round((x.total / maxVal) * 54));
      return '<div class="cms-spark-col" title="' + esc(x.label + ': ₹' + CMS.money(x.total, 0)) + '">' +
        '<div class="cms-spark-bar-wrap"><div class="cms-spark-bar" style="height:' + h + 'px"></div></div>' +
        '<span>' + esc(x.label.slice(0, 2)) + '</span>' +
      '</div>';
    }).join('');
    sparkCard.innerHTML =
      '<div class="card-head" style="margin-bottom:8px"><div class="card-title">7-Day Sales Pulse</div><span class="muted" style="font-size:11.5px">Daily total</span></div>' +
      '<div class="cms-spark-grid">' + barsHtml + '</div>';
  }

  /* ---------------- 7. PARTY PROFILE QUICK SHEET ---------------- */
  function initPartyQuickSheet() {
    var custTb = $('customersTableBody');
    if (!custTb || custTb.__cmsPartyBound) return;
    custTb.__cmsPartyBound = true;
    custTb.addEventListener('click', function (e) {
      var tr = e.target && e.target.closest ? e.target.closest('tr') : null;
      if (!tr) return;
      var strong = tr.querySelector('td strong');
      if (!strong || !CMS.openGenericModal) return;
      var pName = strong.textContent.trim();
      var bills = Object.values(CMS.state.memos || {}).filter(function (m) {
        return m && m.clientName && m.clientName.trim().toLowerCase() === pName.toLowerCase();
      });
      var due = 0, total = 0;
      bills.forEach(function (m) {
        if (CMS.getDocType(m) === 'quotation') return;
        var fin = CMS.khata ? CMS.khata.computeBillFinancials(m) : { net: Number(m.netTotal) || 0, rec: 0, due: 0 };
        total = CMS.round2(total + fin.net);
        due = CMS.round2(due + fin.due);
      });
      var recentHtml = bills.slice(0, 3).map(function (b) {
        return '<div class="totals-row" style="font-size:12.5px"><span>' + esc(b.memoNo) + ' (' + esc(b.memoDate || '') + ')</span><strong>₹' + CMS.money(b.netTotal) + '</strong></div>';
      }).join('');
      var body =
        '<div class="totals-summary-box" style="margin-bottom:12px">' +
          '<div class="totals-row"><span>Total Billed</span><strong>₹' + CMS.money(total) + '</strong></div>' +
          '<div class="totals-row"><span>Pending Due</span><strong style="color:var(--danger)">₹' + CMS.money(due) + '</strong></div>' +
        '</div>' +
        '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Recent Bills</div>' +
        (recentHtml || '<div class="muted" style="font-size:12px">No bills recorded yet.</div>');
      var foot =
        '<button type="button" class="btn" id="cmsPartyKhataBtn">View in Khata</button>' +
        '<button type="button" class="btn btn-primary" id="cmsPartyNewBillBtn">+ New Bill</button>';
      CMS.openGenericModal(pName, body, foot, 'modal-sm');
      if ($('cmsPartyKhataBtn')) $('cmsPartyKhataBtn').onclick = function () {
        CMS.closeModal('genericModal');
        if (CMS.switchView) CMS.switchView('khata');
        if ($('ledgerSearchInput')) {
          $('ledgerSearchInput').value = pName;
          $('ledgerSearchInput').dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      if ($('cmsPartyNewBillBtn')) $('cmsPartyNewBillBtn').onclick = function () {
        CMS.closeModal('genericModal');
        if (CMS.editor && CMS.editor.startNewBill) CMS.editor.startNewBill();
        if ($('clientName')) {
          $('clientName').value = pName;
          $('clientName').dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
    });
  }

  /* ---------------- 8. SCROLL TO TOP & KEYBOARD SAVE SHORTCUT ---------------- */
  function initScrollToTopAndShortcuts() {
    if (!$('cmsScrollTopBtn')) {
      var topBtn = document.createElement('button');
      topBtn.type = 'button';
      topBtn.id = 'cmsScrollTopBtn';
      topBtn.className = 'cms-scroll-top-btn';
      topBtn.title = 'Back to top';
      topBtn.setAttribute('aria-label', 'Back to top');
      topBtn.textContent = '↑';
      topBtn.hidden = true;
      topBtn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      document.body.appendChild(topBtn);
      window.addEventListener('scroll', function () {
        topBtn.hidden = window.scrollY < 320;
      }, { passive: true });
    }

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 's') {
        var viewEd = $('viewEditor');
        if (viewEd && !viewEd.hidden && $('saveBillBtn')) {
          e.preventDefault();
          $('saveBillBtn').click();
        }
      }
    });
  }

  /* ---------------- INIT & HOOKS ---------------- */
  function wrapDashboardRefresh() {
    if (typeof CMS.refreshDashboard === 'function' && !CMS.refreshDashboard.__cmsAuraWrapped) {
      var orig = CMS.refreshDashboard;
      CMS.refreshDashboard = function () {
        var r = orig.apply(this, arguments);
        animateCountUps();
        renderDashboardSparklineAndPulse();
        return r;
      };
      CMS.refreshDashboard.__cmsAuraWrapped = true;
    }
  }

  function init() {
    attachSearchClear('ledgerSearchInput');
    attachSearchClear('catalogSearchInput');
    renderEditorQuickChips();
    initPostSaveStrip();
    initEditorStickyEnhancements();
    initPreviewZoom();
    initKhataQuickFeatures();
    initPartyQuickSheet();
    initScrollToTopAndShortcuts();
    wrapDashboardRefresh();
    animateCountUps();
    renderDashboardSparklineAndPulse();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 60); });
  } else {
    setTimeout(init, 60);
  }
})();
