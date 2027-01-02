/* ==========================================================================
   CASH MEMO STUDIO v35 — BILL EDITOR & LIVE SHEET ENGINE (editor.js)
   Supports Cash Memo (multi-page), GST Tax Invoice, and Quotation
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var FULL_PAGE_ROWS = 13;
  var saveTimer = null;
  var hasUnsaved = false;
  var zoom100 = false;
  var qrOverrideEdited = false;

  function formatDesc(s) {
    s = String(s || '').trim();
    if (!s) return '';
    var pref = (CMS.state.profile.itemPrefix || '').trim();
    if (!pref) return s;
    var clean = pref.replace(/:+$/, '');
    var rx = new RegExp('^' + clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:', 'i');
    return rx.test(s) ? s : (/^[a-z0-9-]+$/i.test(s) ? clean + ': ' + s : s);
  }

  function classifyDesc(txt) {
    var len = String(txt || '').length;
    if (len <= 24) return { cls: '', slots: 1 };
    if (len <= 30) return { cls: 'desc-med', slots: 1 };
    if (len <= 35) return { cls: 'desc-sm', slots: 1 };
    if (len <= 68) return { cls: 'desc-wrap-2', slots: 2 };
    return { cls: 'desc-wrap-3', slots: 3 };
  }

  function getModeSeriesConfig(mode) {
    var m = (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
    var full = CMS.normalizeDocNumbering
      ? CMS.normalizeDocNumbering(CMS.state.profile && CMS.state.profile.docNumbering)
      : (CMS.DEFAULT_DOC_NUMBERING || { modes: {} });
    if (CMS.state.profile) CMS.state.profile.docNumbering = full;
    return full.modes[m];
  }

  function buildSeriesBase(mode, cfgOverride) {
    var cfg = cfgOverride || getModeSeriesConfig(mode);
    var prefix = String(cfg.prefix != null ? cfg.prefix : '').trim().toUpperCase();
    var sep = cfg.separator != null ? String(cfg.separator) : '/';
    var yrToken = CMS.getIndianFy ? CMS.getIndianFy(new Date(), cfg.yearFormat || 'fy_short') : '';
    var parts = [];
    if (prefix) parts.push(prefix.replace(/[-/_]+$/, ''));
    if (yrToken) parts.push(yrToken);
    if (!parts.length) return '';
    return parts.join(sep) + sep;
  }

  function formatDocNumber(base, num, padLength) {
    var pad = Math.max(1, Math.min(6, parseInt(padLength, 10) || 3));
    return base + String(Math.max(1, parseInt(num, 10) || 1)).padStart(pad, '0');
  }

  function defaultDocNo(mode, cfgOverride) {
    var m = mode || CMS.state.docMode || 'cash_memo';
    var cfg = cfgOverride || getModeSeriesConfig(m);
    return formatDocNumber(buildSeriesBase(m, cfg), cfg.nextNumber || 1, cfg.padLength || 3);
  }

  function getNextDocNo(mode, cfgOverride) {
    var m = (mode === 'gst' || mode === 'quotation') ? mode : (CMS.state.docMode || 'cash_memo');
    var activeFirmId = CMS.state.activeFirmId || '';
    var cfg = cfgOverride || getModeSeriesConfig(m);
    var base = buildSeriesBase(m, cfg);
    var baseUpper = base.toUpperCase();
    var pad = Math.max(1, Math.min(6, parseInt(cfg.padLength, 10) || 3));
    var configuredNext = Math.max(1, parseInt(cfg.nextNumber, 10) || 1);
    var maxMatchingNum = -1;

    // Scan ONLY saved bills in active firm + same mode + exact same current series base
    // Old Financial Year or old prefix bills never hijack or corrupt the user's current series!
    Object.values(CMS.state.memos || {}).forEach(function (rec) {
      if (!rec || !rec.memoNo) return;
      if (rec.firmId && activeFirmId && rec.firmId !== activeFirmId) return;
      if (CMS.getDocType(rec) !== m) return;
      var no = String(rec.memoNo).trim();
      if (baseUpper) {
        if (no.toUpperCase().indexOf(baseUpper) !== 0) return;
        var tail = no.slice(base.length);
        if (!/^\d+$/.test(tail)) return;
        var num = parseInt(tail, 10);
        if (!isNaN(num) && num > maxMatchingNum) maxMatchingNum = num;
      } else {
        if (!/^\d+$/.test(no)) return;
        var pureNum = parseInt(no, 10);
        if (!isNaN(pureNum) && pureNum > maxMatchingNum) maxMatchingNum = pureNum;
      }
    });

    var nextNum = maxMatchingNum >= 0 ? Math.max(configuredNext, maxMatchingNum + 1) : configuredNext;
    var cand = formatDocNumber(base, nextNum, pad);
    var guard = 0;
    while (CMS.state.memos && CMS.state.memos[cand] && guard++ < 1000) {
      nextNum++;
      cand = formatDocNumber(base, nextNum, pad);
    }
    return cand;
  }

  function advanceSeriesAfterSave(mode, savedMemoNo) {
    var m = (mode === 'gst' || mode === 'quotation') ? mode : 'cash_memo';
    var cfg = getModeSeriesConfig(m);
    var base = buildSeriesBase(m, cfg);
    var no = String(savedMemoNo || '').trim();
    var tail = base ? (no.toUpperCase().indexOf(base.toUpperCase()) === 0 ? no.slice(base.length) : '') : no;
    if (/^\d+$/.test(tail)) {
      var savedNum = parseInt(tail, 10);
      if (!isNaN(savedNum) && savedNum >= (cfg.nextNumber || 1)) {
        cfg.nextNumber = savedNum + 1;
        CMS.saveProfile();
      }
    }
  }

  function computeTotals() {
    var activeItems = CMS.state.items.filter(function (x) {
      return String(x.description || '').trim() !== '' || (x.rate !== '' && x.rate != null);
    });
    var itemsSubtotal = activeItems.reduce(function (s, x) {
      return s + Math.max(0, Number(x.qty) || 0) * Math.max(0, Number(x.rate) || 0);
    }, 0);
    var freightVal = Math.max(0, Number($('freightCharge').value) || 0);
    var discountVal = Math.max(0, Number($('discountAmount').value) || 0);
    var gross = itemsSubtotal + freightVal;
    var appliedDiscount = Math.min(discountVal, gross);
    var taxableAmount = Math.max(0, gross - appliedDiscount);

    var isGst = CMS.state.docMode === 'gst';
    var perItemGst = isGst && Boolean(CMS.state.gstBillMeta && CMS.state.gstBillMeta.perItemGst);
    var gstRatePct = isGst ? Math.max(0, Number(CMS.state.gstBillMeta.gstRate) || 0) : 0;
    var gstTaxType = CMS.state.gstBillMeta.taxMode || 'cgst_sgst';
    var cgstAmount = 0, sgstAmount = 0, igstAmount = 0;
    if (perItemGst && activeItems.length > 0 && itemsSubtotal > 0) {
      var shareRatio = taxableAmount / itemsSubtotal;
      activeItems.forEach(function (it) {
        var lineAmt = Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.rate) || 0);
        var lineTaxable = lineAmt * shareRatio;
        var lr = it.gstRate != null && it.gstRate !== '' ? Math.max(0, Number(it.gstRate) || 0) : gstRatePct;
        if (gstTaxType === 'igst') {
          igstAmount = CMS.round2(igstAmount + CMS.round2(lineTaxable * lr / 100));
        } else {
          cgstAmount = CMS.round2(cgstAmount + CMS.round2(lineTaxable * (lr / 2) / 100));
          sgstAmount = CMS.round2(sgstAmount + CMS.round2(lineTaxable * (lr / 2) / 100));
        }
      });
    } else {
      cgstAmount = (isGst && gstTaxType !== 'igst') ? CMS.round2(taxableAmount * (gstRatePct / 2) / 100) : 0;
      sgstAmount = (isGst && gstTaxType !== 'igst') ? CMS.round2(taxableAmount * (gstRatePct / 2) / 100) : 0;
      igstAmount = (isGst && gstTaxType === 'igst') ? CMS.round2(taxableAmount * gstRatePct / 100) : 0;
    }
    var totalGstAmount = isGst ? CMS.round2(gstTaxType === 'igst' ? igstAmount : (cgstAmount + sgstAmount)) : 0;

    var rawNet = CMS.round2(Math.max(0, taxableAmount + totalGstAmount));
    var netTotal = isGst ? Math.round(rawNet) : rawNet;
    var roundOff = isGst ? CMS.round2(netTotal - rawNet) : 0;
    if (Math.abs(roundOff) < 0.005) roundOff = 0;

    var status = $('paymentStatus').value;
    var advanceVal = Math.max(0, Number($('advanceAmount').value) || 0);
    var isPartial = status === 'partial';
    var isOverpaid = isPartial && advanceVal > netTotal;
    var jamaCredit = isOverpaid ? (advanceVal - netTotal) : 0;
    var balanceDue = status === 'paid' ? 0 : (isPartial ? Math.max(0, netTotal - advanceVal) : netTotal);

    var extraLines = (freightVal > 0 ? 1 : 0) + (discountVal > 0 ? 1 : 0) + (isPartial ? 1 : 0);
    var lastPageRowCapacity = extraLines >= 3 ? 11 : (extraLines > 0 ? 12 : FULL_PAGE_ROWS);

    return {
      activeItems: activeItems, itemsSubtotal: itemsSubtotal, freightVal: freightVal,
      discountVal: discountVal, appliedDiscount: appliedDiscount, taxableAmount: taxableAmount,
      isGst: isGst, gstRatePct: gstRatePct, gstTaxType: gstTaxType,
      cgstAmount: cgstAmount, sgstAmount: sgstAmount, igstAmount: igstAmount, totalGstAmount: totalGstAmount,
      rawNet: rawNet, roundOff: roundOff, netTotal: netTotal,
      status: status, advanceVal: advanceVal, isPartial: isPartial, isOverpaid: isOverpaid,
      jamaCredit: jamaCredit, balanceDue: balanceDue, lastPageRowCapacity: lastPageRowCapacity
    };
  }

  function getModeUpiId(mode) {
    var mb = CMS.getModeBranding ? CMS.getModeBranding(mode) : null;
    if (mb && mb.upiId) return mb.upiId.trim();
    if (mode === 'gst') return (CMS.state.gstCfg.gstUpiId || '').trim();
    if (mode === 'cash_memo') return (CMS.state.profile.upiId || '').trim();
    return '';
  }

  function getUpiQrUrl(payableTotal, modeOrForGst) {
    var mode = modeOrForGst === true ? 'gst' : ((modeOrForGst === 'gst' || modeOrForGst === 'quotation' || modeOrForGst === 'cash_memo') ? modeOrForGst : 'cash_memo');
    var mb = CMS.getModeBranding ? CMS.getModeBranding(mode) : { showQr: true, customQr: '', upiId: '' };
    if (mb && mb.showQr === false) return '';
    if (mb && mb.customQr && CMS.isSafeImageDataUrl(mb.customQr)) return mb.customQr;

    var upi = getModeUpiId(mode);
    if (!upi) return '';
    var cleanNo = ($('memoNo').value.trim() || mode.toUpperCase()).replace(/[^a-zA-Z0-9-]/g, '');
    var payee = mode === 'gst'
      ? (CMS.state.gstCfg.supplierName || CMS.state.profile.shopName || 'Merchant').trim()
      : (CMS.state.profile.accountName || CMS.state.profile.shopName || 'Merchant').trim();
    var parts = [
      'pa=' + encodeURIComponent(upi),
      'pn=' + encodeURIComponent(payee),
      'tn=' + encodeURIComponent(cleanNo),
      'cu=INR'
    ];
    if (mode !== 'quotation' && $('lockQrAmount') && $('lockQrAmount').checked) {
      var raw = $('qrAmountOverride').value;
      var amt = raw === '' ? payableTotal : Number(raw);
      if (!Number.isFinite(amt) || amt < 0) amt = payableTotal;
      parts.push('am=' + amt.toFixed(2));
    }
    return CMS.generateQrDataUrl('upi://pay?' + parts.join('&'));
  }

  function renderItemEditors() {
    var isGst = CMS.state.docMode === 'gst';
    var perItemGst = isGst && Boolean(CMS.state.gstBillMeta && CMS.state.gstBillMeta.perItemGst);
    var defGst = String(CMS.state.gstBillMeta.gstRate || '18');
    var defHsn = CMS.state.gstCfg.defaultHsn || 'HSN';
    var defUnit = CMS.state.gstCfg.defaultUnit || 'PCS';
    var host = $('itemEditors');
    if (!host) return;
    var actParty = (CMS.partyPricing && CMS.partyPricing.getPartyByName && $('clientName')) ? CMS.partyPricing.getPartyByName($('clientName').value) : null;

    host.innerHTML = CMS.state.items.map(function (it, idx) {
      var lineAmt = Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.rate) || 0);
      var hintHtml = '';
      var dTrim = String(it.description || '').trim();
      if (dTrim) {
        var catRec = CMS.state.catalog[dTrim.toUpperCase()];
        if (actParty && actParty.partyId && catRec && catRec.itemId && CMS.partyPricing.getRateForPartyItem) {
          var pr = CMS.partyPricing.getRateForPartyItem(actParty.partyId, catRec.itemId);
          if (pr !== null && Math.abs(Number(it.rate) - pr) < 0.01) {
            hintHtml = '<div class="item-rate-hint is-party">Party Rate ✓</div>';
          } else if (pr !== null) {
            hintHtml = '<div class="item-rate-hint">Saved ₹' + CMS.money(pr, 0) + '</div>';
          }
        }
      }
      var slabSel = perItemGst
        ? '<select data-f="gstRate" aria-label="Item GST %">' + ['0', '5', '12', '18', '28'].map(function (r) {
            var curR = String(it.gstRate != null && it.gstRate !== '' ? it.gstRate : defGst);
            return '<option value="' + r + '"' + (curR === r ? ' selected' : '') + '>' + r + '%</option>';
          }).join('') + '</select>'
        : '';
      return '<div class="item-row-card" data-idx="' + idx + '">' +
        '<div class="item-row-top">' +
          '<input type="text" data-f="description" list="itemDescDatalist" placeholder="Item / description" value="' + CMS.esc(it.description) + '">' +
          '<button type="button" class="btn btn-icon btn-danger remove-item-btn" title="Remove item">×</button>' +
        '</div>' +
        (isGst ? '<div class="item-row-gst-meta' + (perItemGst ? ' has-slab' : '') + '">' +
          '<input type="text" data-f="hsn" placeholder="HSN (' + CMS.esc(defHsn) + ')" value="' + CMS.esc(it.hsn || '') + '">' +
          '<input type="text" data-f="unit" placeholder="' + CMS.esc(defUnit) + '" value="' + CMS.esc(it.unit || '') + '" style="text-transform:uppercase">' +
          slabSel +
        '</div>' : '') +
        '<div class="item-row-nums">' +
          '<div class="cms-qty-stepper">' +
            '<button type="button" class="cms-qty-btn cms-qty-dec" aria-label="Decrease quantity">−</button>' +
            '<input type="number" data-f="qty" min="0" step="any" placeholder="Qty" value="' + CMS.esc(it.qty) + '">' +
            '<button type="button" class="cms-qty-btn cms-qty-inc" aria-label="Increase quantity">+</button>' +
          '</div>' +
          '<input type="number" data-f="rate" min="0" step="0.01" placeholder="Rate ₹" value="' + (it.rate === '' || it.rate == null ? '' : CMS.esc(it.rate)) + '">' +
          '<div style="text-align:right"><div class="item-line-total">₹' + CMS.money(lineAmt) + '</div>' + hintHtml + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    host.querySelectorAll('.item-row-card').forEach(function (card) {
      var i = Number(card.dataset.idx);
      card.querySelectorAll('select[data-f="gstRate"]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          CMS.state.items[i].gstRate = sel.value;
          renderPreview(true);
        });
      });
      card.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var f = inp.dataset.f;
          if (f === 'description') {
            CMS.state.items[i].description = inp.value;
            var catHit = CMS.state.catalog[inp.value.trim().toUpperCase()];
            if (catHit && (CMS.state.items[i].rate === '' || CMS.state.items[i].rate === 0)) {
              var resolvedRate = Number(catHit.rate) || 0;
              if (CMS.partyPricing && CMS.partyPricing.getPartyByName && CMS.partyPricing.getRateForPartyItem) {
                var actParty = CMS.partyPricing.getPartyByName($('clientName') ? $('clientName').value : '');
                if (actParty && actParty.partyId && catHit.itemId) {
                  var pRate = CMS.partyPricing.getRateForPartyItem(actParty.partyId, catHit.itemId);
                  if (pRate !== null) resolvedRate = pRate;
                }
              }
              CMS.state.items[i].rate = resolvedRate;
              if (catHit.hsn && !CMS.state.items[i].hsn) CMS.state.items[i].hsn = catHit.hsn;
              if (catHit.unit && !CMS.state.items[i].unit) CMS.state.items[i].unit = catHit.unit;
              var rEl = card.querySelector('input[data-f="rate"]');
              if (rEl) rEl.value = CMS.state.items[i].rate;
              var hEl = card.querySelector('input[data-f="hsn"]');
              if (hEl && catHit.hsn) hEl.value = catHit.hsn;
              var uEl = card.querySelector('input[data-f="unit"]');
              if (uEl && catHit.unit) uEl.value = catHit.unit;
            }
          }
          else if (f === 'hsn') CMS.state.items[i].hsn = inp.value.trim();
          else if (f === 'unit') CMS.state.items[i].unit = inp.value.trim().toUpperCase();
          else if (f === 'qty') CMS.state.items[i].qty = inp.value === '' ? '' : Math.max(0, Number(inp.value) || 0);
          else if (f === 'rate') CMS.state.items[i].rate = inp.value === '' ? '' : Math.max(0, Number(inp.value) || 0);
          var amt = Math.max(0, Number(CMS.state.items[i].qty) || 0) * Math.max(0, Number(CMS.state.items[i].rate) || 0);
          card.querySelector('.item-line-total').textContent = '₹' + CMS.money(amt);
          renderPreview(true);
        });
      });
      var decBtn = card.querySelector('.cms-qty-dec');
      var incBtn = card.querySelector('.cms-qty-inc');
      var qtyInp = card.querySelector('input[data-f="qty"]');
      if (decBtn && qtyInp) {
        decBtn.addEventListener('click', function () {
          var cur = Math.max(0, Number(CMS.state.items[i].qty) || 0);
          var next = Math.max(0, cur - 1);
          CMS.state.items[i].qty = next;
          qtyInp.value = next;
          var amt = next * Math.max(0, Number(CMS.state.items[i].rate) || 0);
          card.querySelector('.item-line-total').textContent = '₹' + CMS.money(amt);
          renderPreview(true);
        });
      }
      if (incBtn && qtyInp) {
        incBtn.addEventListener('click', function () {
          var cur = Math.max(0, Number(CMS.state.items[i].qty) || 0);
          var next = cur + 1;
          CMS.state.items[i].qty = next;
          qtyInp.value = next;
          var amt = next * Math.max(0, Number(CMS.state.items[i].rate) || 0);
          card.querySelector('.item-line-total').textContent = '₹' + CMS.money(amt);
          renderPreview(true);
        });
      }
      card.querySelector('.remove-item-btn').addEventListener('click', function () {
        var removed = CMS.state.items.splice(i, 1)[0];
        var hadData = removed && (String(removed.description || '').trim() || Number(removed.rate) > 0);
        if (!CMS.state.items.length) CMS.state.items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
        renderItemEditors();
        renderPreview(true);
        if (hadData && CMS.showUndoToast) {
          CMS.showUndoToast('Item removed', function () {
            if (CMS.state.items.length === 1 && !String(CMS.state.items[0].description || '').trim() && !CMS.state.items[0].rate) {
              CMS.state.items.splice(0, 1, removed);
            } else {
              CMS.state.items.splice(Math.min(i, CMS.state.items.length), 0, removed);
            }
            renderItemEditors();
            renderPreview(true);
          });
        }
      });
    });
  }

  function renderTotalsBox(calc) {
    var rows = '<div class="totals-row"><span>Subtotal</span><span>₹' + CMS.money(calc.itemsSubtotal) + '</span></div>';
    if (calc.freightVal > 0) rows += '<div class="totals-row"><span>Freight &amp; Packing</span><span>+ ₹' + CMS.money(calc.freightVal) + '</span></div>';
    if (calc.appliedDiscount > 0) rows += '<div class="totals-row" style="color:var(--success)"><span>Discount</span><span>- ₹' + CMS.money(calc.appliedDiscount) + '</span></div>';
    if (calc.isGst && calc.gstRatePct > 0) {
      if (calc.gstTaxType === 'igst') rows += '<div class="totals-row"><span>IGST (' + calc.gstRatePct + '%)</span><span>+ ₹' + CMS.money(calc.igstAmount) + '</span></div>';
      else rows += '<div class="totals-row"><span>CGST + SGST (' + calc.gstRatePct + '%)</span><span>+ ₹' + CMS.money(calc.totalGstAmount) + '</span></div>';
    }
    if (calc.isPartial) {
      rows += '<div class="totals-row"><span>Received</span><span>- ₹' + CMS.money(calc.advanceVal) + '</span></div>';
      rows += '<div class="totals-row grand"><span>' + (calc.isOverpaid ? 'Jama Credit' : 'Balance Due') + '</span><span>₹' + CMS.money(calc.isOverpaid ? calc.jamaCredit : calc.balanceDue) + '</span></div>';
    } else {
      rows += '<div class="totals-row grand"><span>Grand Total</span><span>₹' + CMS.money(calc.netTotal) + '</span></div>';
    }
    $('editorTotalsSummary').innerHTML = rows;
    if ($('mobStickyAmount')) {
      var nextTxt = '₹' + CMS.money(calc.netTotal);
      if ($('mobStickyAmount').textContent !== nextTxt) {
        $('mobStickyAmount').textContent = nextTxt;
        $('mobStickyAmount').classList.remove('cms-pop');
        void $('mobStickyAmount').offsetWidth;
        $('mobStickyAmount').classList.add('cms-pop');
      }
    }
    if ($('mobStickyMeta')) $('mobStickyMeta').textContent = calc.activeItems.length + ' item' + (calc.activeItems.length === 1 ? '' : 's');
    try { document.dispatchEvent(new CustomEvent('cms:editor-totals', { detail: { netTotal: calc.netTotal, itemCount: calc.activeItems.length } })); } catch (e) {}
  }

  function buildPaginatedChunks(activeItems, lastCap) {
    if (!activeItems.length) return [{ items: [], usedSlots: 0, capacity: lastCap }];
    var enriched = activeItems.map(function (it) {
      var fmt = formatDesc(it.description);
      var lay = classifyDesc(fmt);
      return { raw: it, formatted: fmt, cls: lay.cls, slots: lay.slots };
    });
    var pages = [], cur = [], slots = 0;
    enriched.forEach(function (entry) {
      if (slots + entry.slots > FULL_PAGE_ROWS && cur.length) {
        pages.push({ items: cur, usedSlots: slots, capacity: FULL_PAGE_ROWS });
        cur = []; slots = 0;
      }
      cur.push(entry); slots += entry.slots;
    });
    if (cur.length) pages.push({ items: cur, usedSlots: slots, capacity: lastCap });
    var last = pages[pages.length - 1];
    if (last.usedSlots > lastCap) {
      var over = [], overSlots = 0;
      while (last.items.length > 1 && last.usedSlots > lastCap) {
        var pop = last.items.pop();
        last.usedSlots -= pop.slots;
        over.unshift(pop); overSlots += pop.slots;
      }
      last.capacity = FULL_PAGE_ROWS;
      if (over.length) pages.push({ items: over, usedSlots: overSlots, capacity: lastCap });
    }
    return pages;
  }

  function renderCashMemoSheets(calc) {
    var p = CMS.state.profile;
    var dCfg = CMS.getDesignForMode ? CMS.getDesignForMode('cash_memo') : (CMS.state.designCfg || {});
    var showSno = dCfg.showSnoCol !== false;
    var customMinRows = dCfg.minTableRows != null ? Math.max(4, Math.min(16, Number(dCfg.minTableRows) || 15)) : calc.lastPageRowCapacity;
    var memoNo = $('memoNo').value, memoDate = $('memoDate').value;
    var client = $('clientName').value.trim(), loc = $('location').value.trim(), mobile = $('clientMobile').value.trim();
    var pages = buildPaginatedChunks(calc.activeItems, customMinRows);
    var totalPages = pages.length;
    var mb = CMS.getModeBranding ? CMS.getModeBranding('cash_memo') : { showLogo: true, logo: CMS.state.logo, showQr: true, showSig: true, signature: CMS.state.signature };
    var cmLogo = (mb.showLogo && CMS.isSafeImageDataUrl(mb.logo)) ? mb.logo : '';
    var cmSig = (mb.showSig && CMS.isSafeImageDataUrl(mb.signature)) ? mb.signature : '';
    var cmUpi = getModeUpiId('cash_memo');
    var qrSrc = getUpiQrUrl(calc.balanceDue, 'cash_memo');
    var stampHtml = calc.status === 'paid' ? '<div><span class="status-stamp paid">PAID</span></div>'
      : (calc.status === 'unpaid' ? '<div><span class="status-stamp unpaid">UNPAID</span></div>'
      : (calc.status === 'partial' ? '<div><span class="status-stamp ' + (calc.isOverpaid ? 'paid' : 'partial') + '">' + (calc.isOverpaid ? 'JAMA' : 'PARTIAL') + '</span></div>' : ''));

    var runningPrev = 0, runningIdx = 0;
    $('itemCountBadge').textContent = calc.activeItems.length + ' items • ' + totalPages + 'p';

    return pages.map(function (pageObj, pIdx) {
      var isLast = pIdx === totalPages - 1, pNum = pIdx + 1, startIdx = runningIdx;
      runningIdx += pageObj.items.length;
      var curSub = pageObj.items.reduce(function (s, e) { return s + Math.max(0, Number(e.raw.qty) || 0) * Math.max(0, Number(e.raw.rate) || 0); }, 0);
      var prevTotal = runningPrev; runningPrev += curSub;

      var rowsHtml = '', used = 0;
      pageObj.items.forEach(function (e, i) {
        var q = Math.max(0, Number(e.raw.qty) || 0), r = Math.max(0, Number(e.raw.rate) || 0);
        rowsHtml += '<tr>' + (showSno ? '<td>' + (startIdx + i + 1) + '</td>' : '') + '<td' + (e.cls ? ' class="' + e.cls + '"' : '') + '>' + CMS.esc(e.formatted) + '</td><td>' + q + '</td><td>' + CMS.money(r) + '</td><td>' + CMS.money(q * r) + '</td></tr>';
        used += e.slots;
      });
      for (var b = 0; b < Math.max(0, pageObj.capacity - used); b++) rowsHtml += '<tr>' + (showSno ? '<td></td>' : '') + '<td></td><td></td><td></td><td></td></tr>';

      var wordsColspan = showSno ? 3 : 2;
      var tfootHtml = '';
      if (!isLast) {
        tfootHtml = '<tr class="sum-sub"><td colspan="' + wordsColspan + '" rowspan="2" class="words-cell"><span class="words-title">Continuation</span><span class="words-value">Continued on Page ' + (pNum + 1) + ' of ' + totalPages + '</span></td><td class="sum-label">PAGE ' + pNum + ' SUBTOTAL:</td><td class="sum-val">₹' + CMS.money(curSub) + '</td></tr>' +
          '<tr class="sum-grand"><td colspan="2" class="sum-val" style="text-align:center">TO BE CONTINUED…</td></tr>';
      } else {
        var sumRows = totalPages === 1
          ? [{ cls: 'sum-sub', l: 'SUBTOTAL:', v: '₹' + CMS.money(calc.itemsSubtotal) }]
          : [{ cls: 'sum-sub', l: 'PAGE ' + pNum + ' SUBTOTAL:', v: '₹' + CMS.money(curSub) }, { cls: 'sum-sub', l: 'PREV. PAGES:', v: '₹' + CMS.money(prevTotal) }];
        if (calc.freightVal > 0) sumRows.push({ cls: 'sum-freight', l: 'FREIGHT (+):', v: '+ ₹' + CMS.money(calc.freightVal) });
        if (calc.appliedDiscount > 0) sumRows.push({ cls: 'sum-disc', l: 'DISCOUNT (-):', v: '- ₹' + CMS.money(calc.appliedDiscount) });
        var wTitle = 'Amount in Words', wText = CMS.amountWords(calc.netTotal);
        if (calc.isPartial) {
          sumRows.push({ cls: 'sum-adv', l: 'RECEIVED:', v: '- ₹' + CMS.money(calc.advanceVal) });
          if (calc.isOverpaid) { wTitle = 'Jama Credit'; wText = CMS.amountWords(calc.jamaCredit); sumRows.push({ cls: 'sum-grand jama-row', l: 'JAMA CREDIT:', v: '+ ₹' + CMS.money(calc.jamaCredit) }); }
          else { wTitle = 'Balance Due'; wText = CMS.amountWords(calc.balanceDue); sumRows.push({ cls: 'sum-grand', l: 'BALANCE DUE:', v: '₹' + CMS.money(calc.balanceDue) }); }
        } else {
          sumRows.push({ cls: 'sum-grand', l: 'TOTAL AMOUNT:', v: '₹' + CMS.money(calc.netTotal) });
        }
        tfootHtml = sumRows.map(function (r, idx) {
          return idx === 0
            ? '<tr class="' + r.cls + '"><td colspan="' + wordsColspan + '" rowspan="' + sumRows.length + '" class="words-cell"><span class="words-title">' + wTitle + '</span><span class="words-value">' + wText + '</span></td><td class="sum-label">' + r.l + '</td><td class="sum-val">' + r.v + '</td></tr>'
            : '<tr class="' + r.cls + '"><td class="sum-label">' + r.l + '</td><td class="sum-val">' + r.v + '</td></tr>';
        }).join('');
      }

      var upiLogoSvg = '<svg class="upi-logo-svg" viewBox="0 0 21 24" height="17" aria-hidden="true">' +
        '<polygon points="11,1 20,11 7,23" fill="#138808"/>' +
        '<polygon points="6,1 15,11 2,23" fill="#F47920"/>' +
      '</svg>';
      var payHtml = (isLast && mb.showQr && calc.status !== 'paid' && (qrSrc || cmUpi))
        ? '<div class="payment">' + (qrSrc ? '<div class="qr-frame"><img src="' + qrSrc + '" alt="UPI QR"></div>' : '') +
          '<div><div class="pay-title"><span>SCAN &amp; PAY VIA UPI</span>' + upiLogoSvg + '</div><div class="pay-sub">Scan with GPay, PhonePe, Paytm or any UPI app</div>' +
          (cmUpi ? '<div class="upi-id">UPI ID: ' + CMS.esc(cmUpi) + '</div>' : '') +
          (p.accountName ? '<div class="account-name">' + CMS.esc(p.accountName.toUpperCase()) + '</div>' : '') + '</div></div>'
        : '';
      var sealHtml = isLast && (calc.status === 'paid' || calc.status === 'unpaid') ? '<div class="status-seal ' + calc.status + '">' + calc.status.toUpperCase() + '</div>' : '';
      var rawTerms = (dCfg.termsNoteOverride && dCfg.termsNoteOverride.trim()) ? dCfg.termsNoteOverride.trim() : CMS.state.termsNote;
      var termsHtml = (dCfg.showTerms !== false && rawTerms) ? '<div class="memo-terms-note">Note: ' + CMS.esc(rawTerms) + '</div>' : '';
      var sigLabelText = (dCfg.signatoryLabelOverride && dCfg.signatoryLabelOverride.trim()) ? dCfg.signatoryLabelOverride.trim() : 'AUTHORIZED SIGNATORY';
      var sigHtml = mb.showSig
        ? '<div class="signature"><div class="signature-image">' + (cmSig ? '<img src="' + cmSig + '" alt="Signature"></div>' : '</div>') + '<div class="signature-line"></div><div class="sign-label">' + CMS.esc(sigLabelText) + '</div><div class="sign-sub">' + CMS.esc(p.signSub || ('For, ' + (p.shopName || ''))) + '</div></div>'
        : '';
      var bottomRowHtml = (payHtml || sigHtml) ? '<div class="memo-bottom-row">' + payHtml + sigHtml + '</div>' : '';
      var memoNoLbl = (dCfg.billNoLabel && dCfg.billNoLabel.trim()) ? dCfg.billNoLabel.trim() : 'Memo No';
      var itemColLbl = (dCfg.itemColLabel && dCfg.itemColLabel.trim()) ? dCfg.itemColLabel.trim() : 'ITEM CODE / DESCRIPTION';
      var footerTxt = (dCfg.footerTextOverride && dCfg.footerTextOverride.trim()) ? dCfg.footerTextOverride.trim() : (p.footerText || 'Thank you for your business!');

      return '<div class="sheet-scaler"><section class="invoice-sheet" data-doc-mode="cash_memo" data-page="' + pNum + '">' +
        '<div class="top-accent"><svg viewBox="0 0 794 28" preserveAspectRatio="none"><rect width="794" height="28" fill="#e2e9f2"/><polygon points="0,0 474,0 446,28 0,28" fill="#c59b27"/><polygon points="0,0 462,0 434,28 0,28" fill="#081b33"/></svg></div>' +
        '<div class="invoice-content">' +
          '<div class="header-block">' + (cmLogo ? '<div class="firm-logo-wrap"><img class="firm-logo-img" src="' + cmLogo + '" alt="Logo"></div>' : '') + '<div class="header-title-stack"><h1 class="brand">' + CMS.esc((p.shopName || 'YOUR SHOP NAME').toUpperCase()) + '</h1>' +
            (p.shopSub ? '<div class="brand-sub">' + CMS.esc(p.shopSub.toUpperCase()) + '</div>' : '') + '</div>' +
            '<div class="subtitle-wrap"><span class="subtitle-line"></span><div class="subtitle">' + CMS.esc((p.docTitle || 'CASH MEMO').toUpperCase()) + '</div><span class="subtitle-line right"></span></div></div>' +
          '<div class="info-card"><div class="customer"><h3>BILL TO</h3>' +
            '<div class="client">CLIENT: <span class="' + (client ? '' : 'blank') + '">' + (client ? CMS.esc(client.toUpperCase()) : '----------------------') + '</span></div>' +
            '<div class="location">Location: <span class="' + (loc ? '' : 'blank') + '">' + (loc ? CMS.esc(loc) : '----------------------') + '</span></div>' +
            (mobile ? '<div class="cust-mobile">Mobile: ' + CMS.esc(mobile) + '</div>' : '') + '</div>' +
            '<div class="meta-box">' + (totalPages > 1 ? '<div><span class="page-pill">PAGE ' + pNum + ' OF ' + totalPages + '</span></div>' : '') +
            '<div class="meta-row">' + CMS.esc(memoNoLbl) + ': <strong>' + CMS.esc(memoNo) + '</strong></div>' +
            '<div class="meta-row">Date: <strong>' + CMS.esc(memoDate) + '</strong></div>' + stampHtml + '</div></div>' +
          '<div class="table-wrap-sheet"><table class="items"><colgroup>' + (showSno ? '<col>' : '') + '<col><col><col><col></colgroup><thead><tr>' + (showSno ? '<th>S.NO.</th>' : '') + '<th>' + CMS.esc(itemColLbl) + '</th><th>QTY</th><th>RATE (₹)</th><th>AMOUNT (₹)</th></tr></thead><tbody>' + rowsHtml + '</tbody><tfoot>' + tfootHtml + '</tfoot></table></div>' +
          termsHtml + sealHtml + bottomRowHtml +
          '<div class="footer">' + CMS.esc(footerTxt) + '</div>' +
        '</div><div class="bottom-accent"></div></section></div>';
    }).join('');
  }

  function paginateSimpleItems(items, perPage) {
    if (!items.length) return [{ items: [], slotsUsed: 0 }];
    var pages = [], cur = [], used = 0;
    items.forEach(function (it) {
      var len = String(it.description || '').length;
      var slots = len > 72 ? 3 : (len > 36 ? 2 : 1);
      if (used + slots > perPage && cur.length) {
        pages.push({ items: cur, slotsUsed: used });
        cur = []; used = 0;
      }
      cur.push({ item: it, slots: slots });
      used += slots;
    });
    if (cur.length) pages.push({ items: cur, slotsUsed: used });
    return pages;
  }

  function paginateDocumentItems(items, midPageCap, lastPageCap) {
    if (!items.length) return [{ items: [], slotsUsed: 0, capacity: lastPageCap, isLast: true }];
    var enriched = items.map(function (it) {
      var len = String(it.description || '').length;
      var slots = len > 74 ? 3 : (len > 38 ? 2 : 1);
      return { item: it, slots: slots };
    });

    var pages = [], cur = [], used = 0;
    enriched.forEach(function (entry) {
      if (used + entry.slots > midPageCap && cur.length) {
        pages.push({ items: cur, slotsUsed: used, capacity: midPageCap, isLast: false });
        cur = []; used = 0;
      }
      cur.push(entry);
      used += entry.slots;
    });
    if (cur.length) pages.push({ items: cur, slotsUsed: used, capacity: lastPageCap, isLast: true });

    // If the last page exceeds lastPageCap (because last page carries Supplier/Bank/Terms/Sign),
    // cleanly spill overflow items onto a new final page so nothing ever clips or overlaps.
    var last = pages[pages.length - 1];
    if (last && last.slotsUsed > lastPageCap) {
      var overflow = [], overflowSlots = 0;
      while (last.items.length > 1 && last.slotsUsed > lastPageCap) {
        var popped = last.items.pop();
        last.slotsUsed -= popped.slots;
        overflow.unshift(popped);
        overflowSlots += popped.slots;
      }
      last.capacity = midPageCap;
      last.isLast = false;
      if (overflow.length) {
        pages.push({ items: overflow, slotsUsed: overflowSlots, capacity: lastPageCap, isLast: true });
      }
    }
    return pages;
  }

  function computeGstCapacities(calc, dCfg, hsnRowCount) {
    var density = dCfg.rowDensity || 'normal';
    var midCap = density === 'compact' ? 30 : (density === 'spacious' ? 20 : 25);
    var lastCap = density === 'compact' ? 20 : (density === 'spacious' ? 13 : 17);

    // Reserve exact vertical slots for optional sections on the final page
    if (dCfg.showHsnSummary !== false && hsnRowCount > 0) {
      lastCap -= hsnRowCount >= 3 ? 3 : 2;
    }
    if (dCfg.showBankDetails === false) lastCap += 3;
    if (dCfg.showTerms === false) lastCap += 1;
    if (dCfg.showDeclaration === false) lastCap += 1;
    if (dCfg.headerAlign === 'center') lastCap -= 2;
    if (calc.isPartial) lastCap -= 1;
    if (calc.appliedDiscount > 0) lastCap -= 1;

    return {
      midCap: Math.max(12, midCap),
      lastCap: Math.max(6, Math.min(midCap - 2, lastCap))
    };
  }

  function renderGstSheet(calc) {
    var g = CMS.state.gstCfg, m = CMS.state.gstBillMeta, p = CMS.state.profile;
    var dCfg = CMS.getDesignForMode ? CMS.getDesignForMode('gst') : (CMS.state.designCfg || {});
    var showHsn = dCfg.showHsnSummary !== false;
    var showBank = dCfg.showBankDetails !== false;
    var showTerms = dCfg.showTerms !== false;
    var showDecl = dCfg.showDeclaration !== false;
    var showUnitCol = dCfg.showUnitCol !== false;
    var showHsnCol = dCfg.showHsnCol !== false;
    var showBrandTag = dCfg.showItemBrandTag !== false;
    var visibleColCount = 5 + (showUnitCol ? 1 : 0) + (showHsnCol ? 1 : 0);
    var supName = g.supplierName || p.shopName || 'YOUR COMPANY NAME';
    var supAddr = g.supplierAddr || p.shopSub || '';
    var supPan = g.supplierPan || CMS.extractPanFromGstin(g.supplierGstin);
    var buyPan = m.buyerPan || CMS.extractPanFromGstin(m.buyerGstin);
    var buyState = m.buyerState || CMS.extractStateFromGstin(m.buyerGstin) || g.supplierState;
    var gMb = CMS.getModeBranding ? CMS.getModeBranding('gst') : { showLogo: true, logo: CMS.state.logo, showQr: true, showSig: true, signature: CMS.state.signature };
    var gstLogo = (gMb.showLogo && CMS.isSafeImageDataUrl(gMb.logo)) ? gMb.logo : '';
    var gstUpiDisplay = (gMb.showQr && dCfg.showQr !== false) ? getModeUpiId('gst') : '';
    var qrSrc = (gMb.showQr && dCfg.showQr !== false && calc.status !== 'paid') ? getUpiQrUrl(calc.balanceDue, 'gst') : '';
    var termsLines = String(g.termsText || '').split(/\r?\n/).filter(Boolean).map(function (l) { return '<div>' + CMS.esc(l) + '</div>'; }).join('');
    var showGstSig = Boolean(gMb.showSig && dCfg.showSig !== false);
    var safeSig = (showGstSig && CMS.isSafeImageDataUrl(gMb.signature)) ? gMb.signature : '';

    var perItemGstActive = Boolean(CMS.state.gstBillMeta && CMS.state.gstBillMeta.perItemGst);
    var hsnMap = {};
    if (calc.activeItems.length > 0 && (calc.gstRatePct > 0 || perItemGstActive)) {
      calc.activeItems.forEach(function (it) {
        var hKey = String(it.hsn || g.defaultHsn || '—').trim() || '—';
        var amt = Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.rate) || 0);
        var lr = perItemGstActive && it.gstRate != null && it.gstRate !== '' ? Math.max(0, Number(it.gstRate) || 0) : calc.gstRatePct;
        var mapKey = perItemGstActive ? (hKey + '@@' + lr) : hKey;
        if (!hsnMap[mapKey]) hsnMap[mapKey] = { hsn: hKey, rate: lr, amt: 0 };
        hsnMap[mapKey].amt = CMS.round2(hsnMap[mapKey].amt + amt);
      });
    }
    var hsnKeys = Object.keys(hsnMap);
    var showHsnStrip = showHsn && hsnKeys.length > 0 && hsnKeys.length <= 4;

    var caps = computeGstCapacities(calc, dCfg, showHsnStrip ? hsnKeys.length : 0);
    var pages = paginateDocumentItems(calc.activeItems, caps.midCap, caps.lastCap);
    var totalPages = pages.length;
    var runningSr = 0, runningSub = 0, totalQtyAll = 0;
    calc.activeItems.forEach(function (it) { totalQtyAll += Math.max(0, Number(it.qty) || 0); });

    $('itemCountBadge').textContent = calc.activeItems.length + ' items • GST' + (totalPages > 1 ? ' • ' + totalPages + 'p' : '');

    var taxHtml = calc.gstTaxType === 'igst'
      ? '<div class="gst-tax-row"><span>IGST (' + calc.gstRatePct + '%)</span><span>' + CMS.money(calc.igstAmount) + '</span></div>'
      : '<div class="gst-tax-row"><span>CGST (' + (calc.gstRatePct / 2) + '%)</span><span>' + CMS.money(calc.cgstAmount) + '</span></div>' +
        '<div class="gst-tax-row"><span>SGST (' + (calc.gstRatePct / 2) + '%)</span><span>' + CMS.money(calc.sgstAmount) + '</span></div>';

    var partialRows = calc.isPartial
      ? '<div class="gst-tax-row"><span>Received</span><span>- ' + CMS.money(calc.advanceVal) + '</span></div>' +
        '<div class="gst-tax-row" style="font-weight:800"><span>' + (calc.isOverpaid ? 'Jama Credit' : 'Balance Due') + '</span><span>₹ ' + CMS.money(calc.isOverpaid ? calc.jamaCredit : calc.balanceDue) + '</span></div>'
      : '';

    var receiverAddrParts = [($('location').value || '').trim(), ($('clientMobile').value || '').trim() ? 'Mobile: ' + ($('clientMobile').value || '').trim() : ''].filter(Boolean);
    var buyerNameText = ($('clientName').value || '').trim();

    return pages.map(function (pg, pIdx) {
      var isLast = pIdx === totalPages - 1;
      var pNum = pIdx + 1;
      var pageQty = 0, pageSub = 0;
      var prevSub = runningSub;
      var rowsHtml = pg.items.map(function (entry) {
        runningSr++;
        var it = entry.item;
        var q = Math.max(0, Number(it.qty) || 0), r = Math.max(0, Number(it.rate) || 0);
        pageQty += q; pageSub = CMS.round2(pageSub + (q * r));
        var catObj = CMS.state.catalog[String(it.description || '').trim().toUpperCase()] || null;
        var brandSub = (showBrandTag && catObj && catObj.brand) ? '<span class="gst-item-brand">' + CMS.esc(catObj.brand) + '</span>' : '';
        return '<tr class="gst-item-row">' +
          '<td style="text-align:center">' + runningSr + '</td>' +
          '<td><strong>' + CMS.esc(it.description) + '</strong>' + brandSub + '</td>' +
          (showUnitCol ? '<td style="text-align:center">' + CMS.esc(it.unit || g.defaultUnit || 'PCS') + '</td>' : '') +
          (showHsnCol ? '<td style="text-align:center">' + CMS.esc(it.hsn || g.defaultHsn || '') + '</td>' : '') +
          '<td style="text-align:right">' + CMS.money(q, 2) + '</td>' +
          '<td style="text-align:right">' + CMS.money(r) + '</td>' +
          '<td style="text-align:right">' + CMS.money(q * r) + '</td></tr>';
      }).join('');
      runningSub = CMS.round2(runningSub + pageSub);

      var targetRows = pg.capacity || (isLast ? caps.lastCap : caps.midCap);
      var emptyCells = (showUnitCol ? '<td></td>' : '') + (showHsnCol ? '<td></td>' : '');
      for (var f = 0; f < Math.max(0, targetRows - pg.slotsUsed); f++) {
        rowsHtml += '<tr class="gst-filler-row"><td>&nbsp;</td><td></td>' + emptyCells + '<td></td><td></td><td></td></tr>';
      }
      rowsHtml += '<tr class="gst-filler-row gst-filler-spacer"><td></td><td></td>' + emptyCells + '<td></td><td></td><td></td></tr>';

      var bankRows = [
        g.bankName ? '<div class="gst-kv-row"><span>Bank</span><span>' + CMS.esc(g.bankName) + '</span></div>' : '',
        g.bankBranch ? '<div class="gst-kv-row"><span>Branch</span><span>' + CMS.esc(g.bankBranch) + '</span></div>' : '',
        g.bankAcNo ? '<div class="gst-kv-row"><span>A/c No</span><span>' + CMS.esc(g.bankAcNo) + '</span></div>' : '',
        g.bankIfsc ? '<div class="gst-kv-row"><span>IFSC</span><span>' + CMS.esc(g.bankIfsc) + '</span></div>' : '',
        (gMb.showQr && dCfg.showQr !== false && gstUpiDisplay) ? '<div class="gst-kv-row"><span>UPI ID</span><span>' + CMS.esc(gstUpiDisplay) + '</span></div>' : ''
      ].filter(Boolean).join('');

      var hsnSummaryHtml = '';
      if (isLast && showHsnStrip) {
        var subBase = calc.itemsSubtotal > 0 ? calc.itemsSubtotal : 1;
        var hRows = hsnKeys.map(function (hk) {
          var entry = hsnMap[hk];
          var share = entry.amt / subBase;
          var tx = CMS.round2(calc.taxableAmount * share);
          if (perItemGstActive) {
            var rPct = entry.rate;
            if (calc.gstTaxType === 'igst') {
              var igP = CMS.round2(tx * rPct / 100);
              return '<tr><td>' + CMS.esc(entry.hsn) + '</td><td class="num">' + CMS.money(tx) + '</td><td class="num">' + rPct + '%</td><td class="num">' + CMS.money(igP) + '</td><td class="num">' + CMS.money(igP) + '</td></tr>';
            }
            var cgP = CMS.round2(tx * (rPct / 2) / 100);
            var sgP = CMS.round2(tx * (rPct / 2) / 100);
            return '<tr><td>' + CMS.esc(entry.hsn) + '</td><td class="num">' + CMS.money(tx) + '</td><td class="num">' + (rPct / 2) + '%</td><td class="num">' + CMS.money(cgP) + ' / ' + CMS.money(sgP) + '</td><td class="num">' + CMS.money(cgP + sgP) + '</td></tr>';
          }
          if (calc.gstTaxType === 'igst') {
            var ig = CMS.round2(calc.igstAmount * share);
            return '<tr><td>' + CMS.esc(entry.hsn) + '</td><td class="num">' + CMS.money(tx) + '</td><td class="num">' + calc.gstRatePct + '%</td><td class="num">' + CMS.money(ig) + '</td><td class="num">' + CMS.money(ig) + '</td></tr>';
          }
          var cg = CMS.round2(calc.cgstAmount * share);
          var sg = CMS.round2(calc.sgstAmount * share);
          return '<tr><td>' + CMS.esc(entry.hsn) + '</td><td class="num">' + CMS.money(tx) + '</td><td class="num">' + (calc.gstRatePct / 2) + '%</td><td class="num">' + CMS.money(cg) + ' / ' + CMS.money(sg) + '</td><td class="num">' + CMS.money(cg + sg) + '</td></tr>';
        }).join('');
        hsnSummaryHtml = '<div class="gst-hsn-strip">' +
          '<table><thead><tr><th>HSN/SAC</th><th class="num">Taxable</th><th class="num">' + (calc.gstTaxType === 'igst' ? 'IGST %' : 'Rate/Half') + '</th><th class="num">' + (calc.gstTaxType === 'igst' ? 'IGST ₹' : 'CGST / SGST ₹') + '</th><th class="num">Total Tax</th></tr></thead>' +
          '<tbody>' + hRows + '</tbody></table></div>';
      }

      var bfRow = (totalPages > 1 && pNum > 1)
        ? '<tr class="gst-bf-row"><td colspan="' + (visibleColCount - 1) + '" style="text-align:right">B/F (Previous Pages Subtotal)</td><td style="text-align:right">₹ ' + CMS.money(prevSub) + '</td></tr>'
        : '';

      var gstSigLbl = (dCfg.signatoryLabelOverride && dCfg.signatoryLabelOverride.trim()) ? dCfg.signatoryLabelOverride.trim() : 'Authorised Signatory';
      var gstInvNoLbl = (dCfg.billNoLabel && dCfg.billNoLabel.trim()) ? dCfg.billNoLabel.trim() : 'Invoice No';
      var gstTermsRaw = (dCfg.termsNoteOverride && dCfg.termsNoteOverride.trim()) ? dCfg.termsNoteOverride.trim() : '';
      var effTermsLines = gstTermsRaw
        ? gstTermsRaw.split(/\r?\n/).filter(Boolean).slice(0, 4).map(function (t) { return '<div>• ' + CMS.esc(t) + '</div>'; }).join('')
        : termsLines;
      var gstDeclTxt = (dCfg.footerTextOverride && dCfg.footerTextOverride.trim())
        ? CMS.esc(dCfg.footerTextOverride.trim())
        : '<strong>Declaration:</strong> Certified that the particulars given above are true and correct and represent an actual supply. <span class="gst-comp-gen">• Computer Generated Tax Invoice</span>';
      var footerBlock = isLast
        ? '<div class="gst-footer-dock">' +
            hsnSummaryHtml +
            '<div class="gst-bottom-grid">' +
              '<div class="gst-bottom-left">' +
                '<div class="gst-sub-block"><div class="gst-block-head">Supplier Details</div>' +
                  '<div class="gst-kv-row"><span>GSTIN</span><span>' + CMS.esc(g.supplierGstin || '—') + '</span></div>' +
                  '<div class="gst-kv-row"><span>State</span><span>' + CMS.esc(g.supplierState || '—') + '</span></div>' +
                  (supPan ? '<div class="gst-kv-row"><span>PAN</span><span>' + CMS.esc(supPan) + '</span></div>' : '') +
                '</div>' +
                (showBank ? '<div class="gst-sub-block"><div class="gst-block-head">Bank &amp; Payment Details</div>' +
                  '<div class="' + (qrSrc ? 'gst-bank-qr-split' : '') + '">' +
                    '<div>' + (bankRows || '<div class="gst-kv-row"><span>Details</span><span>Configured in Settings</span></div>') + '</div>' +
                    (qrSrc ? '<div class="gst-pay-qr-mini"><img src="' + qrSrc + '" alt="UPI QR"><div style="font-size:7.5px;font-weight:700;text-align:center;margin-top:2px">Scan to Pay</div></div>' : '') +
                  '</div>' +
                '</div>' : '') +
                '<div class="gst-sub-block gst-words-box"><span class="gst-words-label">Amount in Words</span>' + CMS.esc(CMS.amountWords(calc.netTotal)) + '</div>' +
                '<div class="gst-sub-block" style="display:flex;justify-content:space-between;gap:8px;font-weight:700;color:#334155">' +
                  '<span>Credit Days: ' + CMS.esc(g.creditDays || '0') + '</span>' +
                  '<span>Payment Terms: ' + CMS.esc(g.paymentTerms || 'As Agreed') + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="gst-bottom-right">' +
                '<div>' +
                  '<div class="gst-tax-row"><span>Subtotal</span><span>' + CMS.money(calc.itemsSubtotal) + '</span></div>' +
                  '<div class="gst-tax-row"><span>Freight</span><span>' + CMS.money(calc.freightVal) + '</span></div>' +
                  (calc.appliedDiscount > 0 ? '<div class="gst-tax-row"><span>Discount</span><span>- ' + CMS.money(calc.appliedDiscount) + '</span></div>' : '') +
                  '<div class="gst-tax-row gst-taxable-row"><span>Taxable Amount</span><span>' + CMS.money(calc.taxableAmount) + '</span></div>' +
                  taxHtml +
                  '<div class="gst-tax-row"><span>Round Off</span><span>' + (calc.roundOff > 0 ? '+' : '') + CMS.money(calc.roundOff) + '</span></div>' +
                  partialRows +
                '</div>' +
                '<div class="gst-bill-final-row"><span>Final Bill Amount</span><span>₹ ' + CMS.money(calc.netTotal) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-terms-sign-row">' +
              (showTerms ? '<div class="gst-terms-box"><div class="gst-block-head" style="text-align:left;border:0;margin-bottom:2px">Terms &amp; Conditions</div>' + (effTermsLines || '<div>Subject to standard commercial terms.</div>') + '</div>' : '<div class="gst-terms-box"></div>') +
              (showGstSig ? '<div class="gst-auth-box">' +
                '<div style="font-weight:800;color:#0f172a">For ' + CMS.esc(supName) + '</div>' +
                (safeSig ? '<img class="gst-auth-sig-img" src="' + safeSig + '" alt="Signature">' : '<div style="height:34px"></div>') +
                '<div style="font-weight:700;color:#475569">' + CMS.esc(gstSigLbl) + '</div>' +
              '</div>' : '') +
            '</div>' +
            (showDecl ? '<div class="gst-cert-bar">' + gstDeclTxt + '</div>' : '') +
            '<div class="gst-bottom-brand-rule"></div>' +
          '</div>'
        : '<div class="gst-cert-bar gst-cont-bar">Continued on Page ' + (pNum + 1) + ' of ' + totalPages + ' — ' + (pNum === 1 ? 'Page 1 Subtotal' : 'Carried Forward (P1–P' + pNum + ')') + ': ₹ ' + CMS.money(runningSub) + '</div>';

      var metaRows = [
        [gstInvNoLbl, ($('memoNo').value || '')],
        ['Invoice Date', ($('memoDate').value || '')],
        ['Vehicle No', (m.vehicleNo || '')],
        ['Transporter', (m.transporter || '')],
        ['Broker', (m.brokerName || '')],
        ['e-Way Bill', (m.ewayBillNo || '')]
      ].filter(function (pair) { return String(pair[1]).trim() !== '' || pair[0] === gstInvNoLbl || pair[0] === 'Invoice Date'; });

      var metaHtml = metaRows.map(function (pair) {
        return '<div class="gst-meta-line"><span class="gst-meta-key">' + pair[0] + '</span><span class="gst-meta-val">: ' + CMS.esc(pair[1] || '—') + '</span></div>';
      }).join('');

      var payStatusTag = calc.status === 'paid'
        ? '<span class="gst-hdr-status is-paid">PAID</span>'
        : (calc.status === 'unpaid' ? '<span class="gst-hdr-status is-unpaid">UNPAID</span>'
        : (calc.status === 'partial' ? '<span class="gst-hdr-status is-partial">' + (calc.isOverpaid ? 'JAMA' : 'PARTIAL') + '</span>' : ''));

      return '<div class="sheet-scaler"><section class="gst-sheet-box invoice-sheet" data-doc-mode="gst" data-page="' + pNum + '">' +
        '<div>' +
          '<div class="gst-corp-header">' +
            '<div class="gst-corp-brand-wrap">' +
              (gstLogo ? '<div class="gst-logo-wrap"><img class="gst-logo-img" src="' + gstLogo + '" alt="Logo"></div>' : '') +
              '<div>' +
                '<div class="gst-co-name">' + CMS.esc(supName) + '</div>' +
                (supAddr ? '<div class="gst-co-addr">' + CMS.esc(supAddr) + '</div>' : '') +
                '<div class="gst-tax-chip-row">' +
                  (g.supplierGstin ? '<span class="gst-co-gst-badge">GSTIN: ' + CMS.esc(g.supplierGstin) + '</span>' : '') +
                  (supPan ? '<span class="gst-co-meta-chip">PAN: ' + CMS.esc(supPan) + '</span>' : '') +
                  (g.supplierState ? '<span class="gst-co-meta-chip">' + CMS.esc(g.supplierState) + '</span>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-doc-badge-col">' +
              '<div class="gst-doc-title">' + CMS.esc((dCfg.gstTitleText || 'Tax Invoice').trim() || 'Tax Invoice') + '</div>' +
              '<div class="gst-copy-label">' + CMS.esc(m.copyLabel || 'Original for Recipient') + (totalPages > 1 ? ' • P' + pNum + '/' + totalPages : '') + '</div>' +
              (g.jurisdiction ? '<div class="gst-jurisdiction-note">' + CMS.esc(g.jurisdiction) + '</div>' : '') +
              payStatusTag +
            '</div>' +
          '</div>' +
          '<div class="gst-party-meta-grid">' +
            '<div class="gst-receiver-cell">' +
              '<div>' +
                '<div class="gst-section-kicker">Buyer &amp; Receiver (Billed To)</div>' +
                '<div class="gst-receiver-name">' + CMS.esc(buyerNameText || '—') + '</div>' +
                (receiverAddrParts.length ? '<div class="gst-receiver-addr">' + CMS.esc(receiverAddrParts.join('\n')) + '</div>' : '') +
              '</div>' +
              '<div class="gst-receiver-tax-row">' +
                '<span><strong>GSTIN:</strong> ' + CMS.esc(m.buyerGstin || '—') + '</span>' +
                '<span><strong>State:</strong> ' + CMS.esc(buyState || '—') + '</span>' +
                (buyPan ? '<span><strong>PAN:</strong> ' + CMS.esc(buyPan) + '</span>' : '') +
              '</div>' +
            '</div>' +
            '<div class="gst-invoice-meta-cell">' + metaHtml + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="gst-table-wrap">' +
          '<table class="gst-items-table">' +
            '<colgroup>' +
              '<col style="width:46px">' +
              '<col>' +
              (showUnitCol ? '<col style="width:54px">' : '') +
              (showHsnCol ? '<col style="width:78px">' : '') +
              '<col style="width:68px">' +
              '<col style="width:84px">' +
              '<col style="width:98px">' +
            '</colgroup>' +
            '<thead><tr>' +
              '<th style="text-align:center">Sr. No.</th>' +
              '<th style="text-align:left">Description of Goods &amp; Services</th>' +
              (showUnitCol ? '<th style="text-align:center">Unit</th>' : '') +
              (showHsnCol ? '<th style="text-align:center">HSN/SAC</th>' : '') +
              '<th style="text-align:right">Qty</th>' +
              '<th style="text-align:right">Rate</th>' +
              '<th style="text-align:right">Amount</th>' +
            '</tr></thead>' +
            '<tbody>' + bfRow + rowsHtml +
              '<tr class="gst-total-bar">' +
                '<td colspan="' + (visibleColCount - 3) + '" style="text-align:right">' + (isLast ? (totalPages > 1 ? 'Total (All ' + totalPages + ' Pages)' : 'Subtotal') : 'Page ' + pNum + ' Total (C/F)') + '</td>' +
                '<td style="text-align:right">' + CMS.money(isLast ? totalQtyAll : pageQty, 2) + '</td>' +
                '<td></td>' +
                '<td style="text-align:right">' + CMS.money(isLast ? calc.itemsSubtotal : runningSub) + '</td>' +
              '</tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
        footerBlock +
      '</section></div>';
    }).join('');
  }

  function renderQuotationSheet(calc) {
    var p = CMS.state.profile, qm = CMS.state.quoteMeta;
    var qMb = CMS.getModeBranding ? CMS.getModeBranding('quotation') : { showLogo: true, logo: CMS.state.logo, showQr: false, showSig: true, signature: CMS.state.signature };
    var qLogo = (qMb.showLogo && CMS.isSafeImageDataUrl(qMb.logo)) ? qMb.logo : '';
    var qQr = qMb.showQr ? getUpiQrUrl(calc.netTotal, 'quotation') : '';
    var qUpi = qMb.showQr ? getModeUpiId('quotation') : '';
    var qSig = (qMb.showSig && CMS.isSafeImageDataUrl(qMb.signature)) ? qMb.signature : '';
    var dCfgQ = CMS.getDesignForMode ? CMS.getDesignForMode('quotation') : (CMS.state.designCfg || {});
    var qDensity = dCfgQ.rowDensity || 'normal';
    var qMidCap = qDensity === 'compact' ? 30 : (qDensity === 'spacious' ? 20 : 25);
    var qLastCap = qDensity === 'compact' ? 24 : (qDensity === 'spacious' ? 16 : 20);
    if (dCfgQ.headerAlign === 'center') qLastCap -= 2;
    if (calc.freightVal > 0) qLastCap -= 1;
    if (calc.appliedDiscount > 0) qLastCap -= 1;
    qLastCap = Math.max(10, Math.min(qMidCap - 2, qLastCap));
    var pages = paginateDocumentItems(calc.activeItems, qMidCap, qLastCap);
    var totalPages = pages.length;
    var runningSr = 0, runningSub = 0;
    $('itemCountBadge').textContent = calc.activeItems.length + ' items • Quote' + (totalPages > 1 ? ' • ' + totalPages + 'p' : '');

    return pages.map(function (pg, pIdx) {
      var isLast = pIdx === totalPages - 1;
      var pNum = pIdx + 1;
      var pageSub = 0, prevSub = runningSub;
      var rows = pg.items.map(function (entry) {
        runningSr++;
        var it = entry.item;
        var q = Math.max(0, Number(it.qty) || 0), r = Math.max(0, Number(it.rate) || 0);
        pageSub = CMS.round2(pageSub + (q * r));
        return '<tr class="gst-item-row"><td style="text-align:center">' + runningSr + '</td><td><strong>' + CMS.esc(it.description) + '</strong></td><td style="text-align:right">' + CMS.money(q, 2) + '</td><td style="text-align:right">₹ ' + CMS.money(r) + '</td><td style="text-align:right">₹ ' + CMS.money(q * r) + '</td></tr>';
      }).join('');
      runningSub = CMS.round2(runningSub + pageSub);
      var qTarget = pg.capacity || (isLast ? qLastCap : qMidCap);
      for (var f = 0; f < Math.max(0, qTarget - pg.slotsUsed); f++) rows += '<tr class="gst-filler-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>';
      rows += '<tr class="gst-filler-row gst-filler-spacer"><td></td><td></td><td></td><td></td><td></td></tr>';
      var qBf = (totalPages > 1 && pNum > 1)
        ? '<tr class="gst-bf-row"><td colspan="4" style="text-align:right">B/F (Previous Pages Subtotal)</td><td style="text-align:right">₹ ' + CMS.money(prevSub) + '</td></tr>'
        : '';

      var summaryRows = '';
      if (isLast) {
        if (calc.freightVal > 0 || calc.appliedDiscount > 0) {
          summaryRows += '<tr class="gst-summary-row"><td colspan="4" style="text-align:right">Subtotal</td><td style="text-align:right">₹ ' + CMS.money(calc.itemsSubtotal) + '</td></tr>';
          if (calc.freightVal > 0) summaryRows += '<tr class="gst-summary-row"><td colspan="4" style="text-align:right">Freight &amp; Packing (+)</td><td style="text-align:right">₹ ' + CMS.money(calc.freightVal) + '</td></tr>';
          if (calc.appliedDiscount > 0) summaryRows += '<tr class="gst-summary-row"><td colspan="4" style="text-align:right">Discount (-)</td><td style="text-align:right">- ₹ ' + CMS.money(calc.appliedDiscount) + '</td></tr>';
        }
        summaryRows += '<tr class="gst-total-bar"><td colspan="4" style="text-align:right">Estimated Total</td><td style="text-align:right">₹ ' + CMS.money(calc.netTotal) + '</td></tr>';
      } else {
        summaryRows += '<tr class="gst-total-bar"><td colspan="4" style="text-align:right">Total C/F to Page ' + (pNum + 1) + '</td><td style="text-align:right">₹ ' + CMS.money(runningSub) + '</td></tr>';
      }

      var qQrBlock = (qQr || qUpi)
        ? '<div class="gst-pay-qr-mini" style="text-align:center">' + (qQr ? '<img src="' + qQr + '" alt="UPI QR">' : '') + (qUpi ? '<div style="font-size:8px;font-weight:700;margin-top:2px">' + CMS.esc(qUpi) + '</div>' : '') + '</div>'
        : '';
      var qSigLbl = (dCfgQ.signatoryLabelOverride && dCfgQ.signatoryLabelOverride.trim()) ? dCfgQ.signatoryLabelOverride.trim() : 'Authorised Signatory';
      var qNoLbl = (dCfgQ.billNoLabel && dCfgQ.billNoLabel.trim()) ? dCfgQ.billNoLabel.trim() : 'Quote No';
      var qItemColLbl = (dCfgQ.itemColLabel && dCfgQ.itemColLabel.trim()) ? dCfgQ.itemColLabel.trim() : 'Item / Description';
      var qNoteTxt = (dCfgQ.termsNoteOverride && dCfgQ.termsNoteOverride.trim()) ? dCfgQ.termsNoteOverride.trim() : qm.quoteNote;
      var qSigBlock = qMb.showSig
        ? '<div class="gst-auth-box" style="min-width:155px"><div style="font-weight:800">For ' + CMS.esc(p.shopName) + '</div>' + (qSig ? '<img class="gst-auth-sig-img" src="' + qSig + '" alt="Sig">' : '<div style="height:36px"></div>') + '<div>' + CMS.esc(qSigLbl) + '</div></div>'
        : '';
      var bottomHtml = isLast
        ? '<div class="gst-footer-dock" style="border:1px solid #cbd5e1;border-top:0;padding:8px 11px;font-size:10px;display:flex;justify-content:space-between;align-items:center;gap:12px">' +
            '<div style="flex:1"><div class="gst-words-box" style="background:transparent;padding:0"><strong>In Words:</strong> ' + CMS.esc(CMS.amountWords(calc.netTotal)) + '</div>' + (dCfgQ.showTerms !== false ? '<div class="memo-terms-note" style="margin-top:4px;font-style:normal;color:#475569"><strong>Notes &amp; Validity:</strong> ' + CMS.esc(qNoteTxt) + '</div>' : '') + '</div>' +
            qQrBlock + qSigBlock +
          '</div>'
        : '<div class="gst-cert-bar gst-cont-bar">Continued on Page ' + (pNum + 1) + ' of ' + totalPages + ' — ' + (pNum === 1 ? 'Page 1 Subtotal' : 'Carried Forward (P1–P' + pNum + ')') + ': ₹ ' + CMS.money(runningSub) + '</div>';

      return '<div class="sheet-scaler"><section class="gst-sheet-box invoice-sheet quote-sheet" data-doc-mode="quotation" data-page="' + pNum + '">' +
        '<div>' +
          '<div class="gst-corp-header">' +
            '<div class="gst-corp-brand-wrap">' +
              (qLogo ? '<div class="gst-logo-wrap"><img class="gst-logo-img" src="' + qLogo + '" alt="Logo"></div>' : '') +
              '<div>' +
                '<div class="gst-co-name">' + CMS.esc(p.shopName || 'YOUR BUSINESS') + '</div>' +
                (p.shopSub ? '<div class="gst-co-addr">' + CMS.esc(p.shopSub) + '</div>' : '') +
              '</div>' +
            '</div>' +
            '<div class="gst-doc-badge-col">' +
              '<div class="gst-doc-title">Quotation</div>' +
              '<div class="gst-copy-label">Valid: ' + CMS.esc(qm.validityDays || '15 Days') + (totalPages > 1 ? ' • P' + pNum + '/' + totalPages : '') + '</div>' +
              '<div class="gst-jurisdiction-note">Commercial Offer / Estimate</div>' +
            '</div>' +
          '</div>' +
          '<div class="gst-party-meta-grid">' +
            '<div class="gst-receiver-cell">' +
              '<div>' +
                '<div class="gst-section-kicker">Prepared For (Customer)</div>' +
                '<div class="gst-receiver-name">' + CMS.esc(($('clientName').value || '').toUpperCase() || '—') + '</div>' +
                '<div class="gst-receiver-addr">' + CMS.esc([$('location').value, $('clientMobile').value ? 'Mobile: ' + $('clientMobile').value : ''].filter(Boolean).join('\n')) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="gst-invoice-meta-cell">' +
              '<div class="gst-meta-line"><span class="gst-meta-key">' + CMS.esc(qNoLbl) + '</span><span class="gst-meta-val">: ' + CMS.esc($('memoNo').value) + '</span></div>' +
              '<div class="gst-meta-line"><span class="gst-meta-key">Date</span><span class="gst-meta-val">: ' + CMS.esc($('memoDate').value) + '</span></div>' +
              '<div class="gst-meta-line"><span class="gst-meta-key">Validity</span><span class="gst-meta-val">: ' + CMS.esc(qm.validityDays || '15 Days') + '</span></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="gst-table-wrap"><table class="gst-items-table"><thead><tr><th style="width:46px;text-align:center">Sr.</th><th style="text-align:left">' + CMS.esc(qItemColLbl) + '</th><th style="width:80px;text-align:right">Qty</th><th style="width:105px;text-align:right">Rate</th><th style="width:115px;text-align:right">Amount</th></tr></thead><tbody>' +
          qBf + rows + summaryRows + '</tbody></table></div>' +
        bottomHtml +
      '</section></div>';
    }).join('');
  }

  function fitPreviewSheets() {
    var container = $('pagesContainer');
    if (!container) return;
    var avail = container.clientWidth || (container.parentElement ? container.parentElement.clientWidth : 794) || window.innerWidth;
    var scale = zoom100 ? 1 : Math.min(1, Math.max(0.32, avail / 794));
    container.style.overflowX = zoom100 ? 'auto' : 'hidden';
    container.style.alignItems = zoom100 ? 'flex-start' : 'center';
    container.querySelectorAll('.sheet-scaler').forEach(function (sc) {
      sc.style.width = Math.round(794 * scale) + 'px';
      sc.style.height = Math.round(1123 * scale) + 'px';
      if (sc.firstElementChild) sc.firstElementChild.style.transform = scale < 1 ? 'scale(' + scale + ')' : 'none';
    });
  }

  function getDraftStorageKey() {
    return 'cms_draft_v36_1_' + (CMS.state.activeFirmId || 'default');
  }

  function saveRecoveryDraft() {
    if (CMS.state.isEditingExisting) return;
    if (!$('memoNo')) return;
    try {
      var calc = computeTotals();
      var meaningful = calc.activeItems.length > 0 || $('clientName').value.trim() || $('location').value.trim() || $('clientMobile').value.trim() || calc.freightVal > 0 || calc.discountVal > 0 || calc.status !== 'none';
      if (!meaningful) {
        sessionStorage.removeItem(getDraftStorageKey());
        return;
      }
      var draft = {
        firmId: CMS.state.activeFirmId,
        docMode: CMS.state.docMode,
        memoNo: $('memoNo').value,
        memoDate: $('memoDate').value,
        clientName: $('clientName').value,
        location: $('location').value,
        clientMobile: $('clientMobile').value,
        items: CMS.state.items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty, rate: x.rate, gstRate: x.gstRate != null ? x.gstRate : '' }; }),
        freightCharge: $('freightCharge').value,
        discountAmount: $('discountAmount').value,
        paymentStatus: $('paymentStatus').value,
        advanceAmount: $('advanceAmount').value,
        lockQrAmount: $('lockQrAmount') ? $('lockQrAmount').checked : false,
        qrAmountOverride: qrOverrideEdited && $('qrAmountOverride') ? $('qrAmountOverride').value : '',
        gstBillMeta: Object.assign({}, CMS.state.gstBillMeta)
      };
      sessionStorage.setItem(getDraftStorageKey(), JSON.stringify(draft));
    } catch (e) {}
  }

  function clearRecoveryDraft() {
    try { sessionStorage.removeItem(getDraftStorageKey()); } catch (e) {}
  }

  function restoreRecoveryDraftIfAny() {
    try {
      var raw = sessionStorage.getItem(getDraftStorageKey());
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      if (d.firmId && CMS.state.activeFirmId && d.firmId !== CMS.state.activeFirmId) return false;
      if (d.docMode === 'gst' || d.docMode === 'quotation' || d.docMode === 'cash_memo') {
        CMS.state.docMode = d.docMode;
      }
      CMS.state.isEditingExisting = false;
      CMS.state.activeSavedKey = '';
      $('memoNo').value = (d.memoNo && !CMS.state.memos[d.memoNo]) ? d.memoNo : getNextDocNo(CMS.state.docMode);
      $('memoDate').value = d.memoDate || CMS.today();
      $('clientName').value = d.clientName || '';
      $('location').value = d.location || '';
      $('clientMobile').value = d.clientMobile || '';
      $('freightCharge').value = d.freightCharge || '';
      $('discountAmount').value = d.discountAmount || '';
      $('paymentStatus').value = d.paymentStatus || 'none';
      $('advanceAmount').value = d.advanceAmount || '';
      $('advanceWrap').hidden = $('paymentStatus').value !== 'partial';
      if ($('lockQrAmount') && typeof d.lockQrAmount === 'boolean') {
        $('lockQrAmount').checked = d.lockQrAmount;
        if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !d.lockQrAmount;
      }
      if ($('qrAmountOverride') && d.qrAmountOverride) {
        qrOverrideEdited = true;
        $('qrAmountOverride').value = d.qrAmountOverride;
      }
      if (Array.isArray(d.items) && d.items.length) {
        CMS.state.items = d.items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty != null ? x.qty : 1, rate: x.rate != null ? x.rate : '', gstRate: x.gstRate != null ? x.gstRate : '' }; });
      }
      if (d.gstBillMeta && typeof d.gstBillMeta === 'object') {
        CMS.state.gstBillMeta = Object.assign(CMS.state.gstBillMeta, d.gstBillMeta);
        var gm = CMS.state.gstBillMeta;
        if ($('gstTaxMode')) $('gstTaxMode').value = gm.taxMode || 'cgst_sgst';
        if ($('gstRate')) $('gstRate').value = String(gm.gstRate || '18');
        if ($('gstPerItemMode')) $('gstPerItemMode').checked = Boolean(gm.perItemGst);
        if ($('gstBuyerGstin')) $('gstBuyerGstin').value = gm.buyerGstin || '';
        if ($('gstBuyerState')) $('gstBuyerState').value = gm.buyerState || '';
        if ($('gstBuyerPan')) $('gstBuyerPan').value = gm.buyerPan || '';
        if ($('gstVehicleNo')) $('gstVehicleNo').value = gm.vehicleNo || '';
        if ($('gstTransporter')) $('gstTransporter').value = gm.transporter || '';
        if ($('gstBrokerName')) $('gstBrokerName').value = gm.brokerName || '';
        if ($('gstEwayBillNo')) $('gstEwayBillNo').value = gm.ewayBillNo || '';
        if ($('gstCopyLabel')) $('gstCopyLabel').value = gm.copyLabel || 'Original For Recipient';
      }
      hasUnsaved = true;
      return true;
    } catch (e) { return false; }
  }

  function updateDraftUI() {
    var badge = $('editorDraftBadge');
    var saveBtn = $('saveBillBtn');
    var discardBtn = $('discardBillBtn');
    var isEditing = Boolean(CMS.state.isEditingExisting && CMS.state.activeSavedKey);
    var isSavedNew = Boolean(!isEditing && CMS.state.activeSavedKey && !hasUnsaved);

    if (saveBtn) {
      saveBtn.textContent = isEditing ? 'Update Bill' : (isSavedNew ? 'Saved in Khata' : 'Save to Khata');
    }
    if (discardBtn) {
      discardBtn.textContent = isEditing ? 'Cancel Edit' : 'Discard / Cancel';
    }
    if (badge) {
      badge.classList.remove('is-draft', 'is-saved', 'is-editing');
      if (isEditing) {
        badge.classList.add('is-editing');
        badge.textContent = hasUnsaved ? 'Editing • Unsaved' : 'Editing';
        badge.title = hasUnsaved ? 'Editing Saved Bill • Unsaved changes' : 'Editing Saved Bill';
      } else if (isSavedNew) {
        badge.classList.add('is-saved');
        badge.textContent = 'Saved';
        badge.title = 'Saved in Khata • ' + CMS.state.activeSavedKey;
      } else {
        badge.classList.add('is-draft');
        badge.textContent = hasUnsaved ? 'Unsaved' : 'Draft';
        badge.title = hasUnsaved ? 'Unsaved Draft • Not in Khata' : 'Draft • Not saved to Khata';
      }
    }
  }

  function captureSnapshot(syncRemote) {
    var memoNo = $('memoNo').value.trim();
    if (!memoNo) return false;
    var calc = computeTotals();
    var meaningful = calc.activeItems.length > 0 || $('clientName').value.trim() || $('location').value.trim() || $('clientMobile').value.trim() || calc.freightVal > 0 || calc.discountVal > 0 || calc.status !== 'none';
    if (!meaningful && !CMS.state.memos[memoNo] && !CMS.state.activeSavedKey) return false;

    var prevKey = CMS.state.activeSavedKey;
    if (memoNo !== prevKey && CMS.state.memos[memoNo]) {
      CMS.showToast('Bill number "' + memoNo + '" already exists! Use a unique number or edit it from Khata.', 'error');
      return false;
    }
    if (prevKey && prevKey !== memoNo && CMS.state.memos[prevKey]) {
      CMS.state.deletedTombstones[prevKey] = new Date().toISOString();
      delete CMS.state.memos[prevKey];
    }

    var snap = {
      firmId: CMS.state.activeFirmId,
      docType: CMS.state.docMode,
      gstDetails: {
        gstRate: Number(CMS.state.gstBillMeta.gstRate || 18),
        gstTaxType: CMS.state.gstBillMeta.taxMode,
        gstBillMeta: Object.assign({}, CMS.state.gstBillMeta),
        taxableAmount: calc.taxableAmount,
        cgstAmount: calc.cgstAmount,
        sgstAmount: calc.sgstAmount,
        igstAmount: calc.igstAmount,
        totalGstAmount: calc.totalGstAmount,
        roundOff: calc.roundOff
      },
      memoNo: memoNo,
      memoDate: $('memoDate').value,
      clientName: $('clientName').value,
      location: $('location').value,
      clientMobile: $('clientMobile').value,
      items: CMS.state.items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty, rate: x.rate }; }),
      freightCharge: $('freightCharge').value,
      discountAmount: $('discountAmount').value,
      paymentStatus: $('paymentStatus').value,
      advanceAmount: $('advanceAmount').value,
      lockQrAmount: $('lockQrAmount') ? $('lockQrAmount').checked : false,
      qrAmountOverride: qrOverrideEdited && $('qrAmountOverride') ? $('qrAmountOverride').value : '',
      netTotal: calc.netTotal,
      updatedAt: new Date().toISOString()
    };

    delete CMS.state.deletedTombstones[memoNo];
    var wasEditingOld = Boolean(CMS.state.isEditingExisting);
    if (!wasEditingOld && CMS.state.docMode !== 'quotation' && CMS.license && CMS.license.canCreateBill) {
      var gate = CMS.license.canCreateBill(CMS.state.docMode);
      if (!gate.allowed) {
        CMS.showToast('Free limit reached (50/50 Cash Memos & GST Invoices). Upgrade to Pro for unlimited billing.', 'error');
        if (CMS.license.openLicenseModal) CMS.license.openLicenseModal(true);
        return false;
      }
    }
    CMS.state.memos[memoNo] = snap;
    CMS.state.activeSavedKey = memoNo;
    CMS.state.pendingSync = true;
    hasUnsaved = false;
    clearRecoveryDraft();
    CMS.saveMemos();
    if (!wasEditingOld && CMS.state.docMode !== 'quotation' && CMS.license && CMS.license.recordBillCreated) {
      CMS.license.recordBillCreated(CMS.state.docMode, memoNo);
    }
    if (!wasEditingOld) {
      advanceSeriesAfterSave(CMS.state.docMode, memoNo);
    }
    if (CMS.state.docMode !== 'quotation' && CMS.bearingSuite && CMS.bearingSuite.consumeStockForSale) {
      try { CMS.bearingSuite.consumeStockForSale(memoNo, snap.items, 'SAVE', wasEditingOld); } catch (e) {}
    }
    var savedPartyRates = 0;
    if (CMS.partyPricing && CMS.partyPricing.saveRatesFromInvoice && (!$('autoSavePartyRates') || $('autoSavePartyRates').checked)) {
      var pNameVal = ($('clientName').value || '').trim();
      if (pNameVal) {
        try {
          savedPartyRates = CMS.partyPricing.saveRatesFromInvoice({
            name: pNameVal,
            location: ($('location').value || '').trim(),
            mobile: ($('clientMobile').value || '').trim(),
            gstin: CMS.state.gstBillMeta.buyerGstin || '',
            state: CMS.state.gstBillMeta.buyerState || '',
            pan: CMS.state.gstBillMeta.buyerPan || ''
          }, snap.items);
        } catch (e) {}
      }
    }
    updateEditBanner();
    updateDraftUI();
    CMS.drive.updateSyncBadge('idle');
    if (syncRemote) CMS.drive.pushIfConnected();
    return { ok: true, savedPartyRates: savedPartyRates };
  }

  function triggerShake(el) {
    if (!el) return;
    el.classList.remove('cms-shake');
    void el.offsetWidth;
    el.classList.add('cms-shake');
    setTimeout(function () { el.classList.remove('cms-shake'); }, 360);
  }

  function saveBillToKhata() {
    var memoNo = $('memoNo').value.trim();
    if (!memoNo) {
      triggerShake($('memoNo'));
      CMS.showToast('Please enter a bill number before saving.', 'error');
      return false;
    }
    var calc = computeTotals();
    var meaningful = calc.activeItems.length > 0 || $('clientName').value.trim() || $('location').value.trim() || $('clientMobile').value.trim() || calc.freightVal > 0 || calc.discountVal > 0 || calc.status !== 'none';
    if (!meaningful) {
      triggerShake(document.querySelector('#viewEditor .editor-items-card'));
      CMS.showToast('Add at least one item or customer name before saving to Khata.', 'error');
      return false;
    }
    var wasEditing = Boolean(CMS.state.isEditingExisting);
    var res = captureSnapshot(true);
    var ok = Boolean(res && (res === true || res.ok));
    if (ok) {
      var prCount = (res && res.savedPartyRates) || 0;
      try { document.dispatchEvent(new CustomEvent('cms:bill-saved', { detail: { memoNo: memoNo, wasEditing: wasEditing, status: calc.status, netTotal: calc.netTotal } })); } catch (e) {}
      startNewBill();
      CMS.showToast((wasEditing ? 'Updated ' : 'Saved ') + memoNo + ' to Khata • New bill ready' + (prCount > 0 ? ' (' + prCount + ' party rate' + (prCount === 1 ? '' : 's') + ' saved)' : ''));
    }
    return ok;
  }

  function discardDraft() {
    var wasEditing = Boolean(CMS.state.isEditingExisting);
    if (hasUnsaved && typeof confirm === 'function') {
      if (!confirm(wasEditing ? 'Discard unsaved edits and keep the original bill?' : 'Discard this unsaved draft?')) return;
    }
    clearTimeout(saveTimer);
    clearRecoveryDraft();
    hasUnsaved = false;
    CMS.state.isEditingExisting = false;
    CMS.state.activeSavedKey = '';
    startNewBill();
    CMS.showToast(wasEditing ? 'Changes discarded — original bill kept in Khata' : 'Draft discarded');
  }

  function scheduleSave() {
    hasUnsaved = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveRecoveryDraft(); }, 300);
    updateDraftUI();
  }

  function flushSave() {
    clearTimeout(saveTimer);
    if (hasUnsaved && !CMS.state.isEditingExisting) {
      saveRecoveryDraft();
    }
  }

  function updateEditBanner() {
    var isEditing = Boolean(CMS.state.isEditingExisting && CMS.state.activeSavedKey);
    $('editModeBanner').hidden = !isEditing;
    if (isEditing) $('editModeLabel').textContent = 'Editing Saved Bill: ' + CMS.state.activeSavedKey;
    updateDraftUI();
  }

  function syncModeUI() {
    var m = CMS.state.docMode;
    if (CMS.syncActiveDesign) CMS.syncActiveDesign();
    $('docModeSegment').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === m);
    });
    $('gstFieldsBox').hidden = m !== 'gst';
    $('quoteFieldsBox').hidden = m !== 'quotation';
    if ($('qrLockMiniRow')) $('qrLockMiniRow').hidden = m === 'quotation';
    $('memoNoLabel').textContent = m === 'gst' ? 'GST Invoice Number' : (m === 'quotation' ? 'Quotation Number' : 'Memo Number');
    $('previewDocLabel').textContent = m === 'gst' ? 'Live GST Tax Invoice Preview' : (m === 'quotation' ? 'Live Quotation Preview' : 'Live Cash Memo Preview');
    renderItemEditors();
  }

  var previewTimer = null;
  function schedulePreview(triggerSave) {
    var calc = computeTotals();
    if (!qrOverrideEdited && $('qrAmountOverride')) $('qrAmountOverride').value = calc.balanceDue.toFixed(2);
    renderTotalsBox(calc);
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      renderPreview(triggerSave);
    }, 150);
  }

  function renderPreview(triggerSave) {
    clearTimeout(previewTimer);
    var calc = computeTotals();
    if (!qrOverrideEdited && $('qrAmountOverride')) $('qrAmountOverride').value = calc.balanceDue.toFixed(2);
    renderTotalsBox(calc);

    var html = CMS.state.docMode === 'gst' ? renderGstSheet(calc)
      : (CMS.state.docMode === 'quotation' ? renderQuotationSheet(calc) : renderCashMemoSheets(calc));
    $('pagesContainer').innerHTML = html;
    CMS.designer.applyToSheets();
    fitPreviewSheets();
    if (triggerSave) scheduleSave();
  }

  function startNewBill(modeOverride) {
    clearTimeout(saveTimer);
    clearRecoveryDraft();
    if (modeOverride) {
      CMS.state.docMode = modeOverride;
      CMS.saveGstCfg();
    }
    CMS.state.isEditingExisting = false;
    CMS.state.activeSavedKey = '';
    hasUnsaved = false;
    $('memoNo').value = getNextDocNo(CMS.state.docMode);
    $('memoDate').value = CMS.today();
    $('clientName').value = '';
    $('location').value = '';
    $('clientMobile').value = '';
    $('freightCharge').value = '';
    $('discountAmount').value = '';
    $('paymentStatus').value = 'none';
    $('advanceAmount').value = '';
    $('advanceWrap').hidden = true;
    qrOverrideEdited = false;
    if ($('lockQrAmount')) {
      $('lockQrAmount').checked = Boolean(CMS.state.qrLockDefault);
      if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !CMS.state.qrLockDefault;
    }
    CMS.state.items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
    CMS.state.gstBillMeta.perItemGst = false;
    if ($('gstPerItemMode')) $('gstPerItemMode').checked = false;
    CMS.state.gstBillMeta.buyerGstin = '';
    CMS.state.gstBillMeta.buyerState = '';
    CMS.state.gstBillMeta.buyerPan = '';
    CMS.state.gstBillMeta.vehicleNo = '';
    CMS.state.gstBillMeta.transporter = '';
    CMS.state.gstBillMeta.brokerName = '';
    CMS.state.gstBillMeta.ewayBillNo = '';
    ['gstBuyerGstin', 'gstBuyerState', 'gstBuyerPan', 'gstVehicleNo', 'gstTransporter', 'gstBrokerName', 'gstEwayBillNo'].forEach(function (id) { if ($(id)) $(id).value = ''; });
    updateEditBanner();
    syncModeUI();
    renderPreview(false);
    CMS.switchView('editor');
  }

  function loadBill(memoNo, cloneAsNew) {
    var rec = CMS.state.memos[memoNo];
    if (!rec) return;
    clearTimeout(saveTimer);
    clearRecoveryDraft();
    var recMode = CMS.getDocType(rec);
    CMS.state.docMode = recMode;
    CMS.state.gstBillMeta = {
      buyerGstin: '', buyerState: '', buyerPan: '', vehicleNo: '',
      transporter: '', brokerName: '', ewayBillNo: '',
      copyLabel: CMS.state.gstCfg.copyLabel || 'Original For Recipient',
      taxMode: CMS.state.gstCfg.taxMode || 'cgst_sgst',
      gstRate: CMS.state.gstCfg.gstRate || '18'
    };
    if (rec.gstDetails && rec.gstDetails.gstBillMeta) {
      CMS.state.gstBillMeta = Object.assign(CMS.state.gstBillMeta, rec.gstDetails.gstBillMeta);
    }
    CMS.state.isEditingExisting = !cloneAsNew;
    CMS.state.activeSavedKey = cloneAsNew ? '' : rec.memoNo;
    hasUnsaved = Boolean(cloneAsNew);
    $('memoNo').value = cloneAsNew ? getNextDocNo(recMode) : rec.memoNo;
    $('memoDate').value = cloneAsNew ? CMS.today() : (rec.memoDate || CMS.today());
    $('clientName').value = rec.clientName || '';
    $('location').value = rec.location || '';
    $('clientMobile').value = rec.clientMobile || '';
    $('freightCharge').value = rec.freightCharge || '';
    $('discountAmount').value = rec.discountAmount || '';
    $('paymentStatus').value = cloneAsNew ? 'none' : (rec.paymentStatus || 'none');
    $('advanceAmount').value = cloneAsNew ? '' : (rec.advanceAmount || '');
    $('advanceWrap').hidden = $('paymentStatus').value !== 'partial';
    CMS.state.items = Array.isArray(rec.items) && rec.items.length
      ? rec.items.map(function (x) { return { description: x.description || '', hsn: x.hsn || '', unit: x.unit || '', qty: x.qty != null ? x.qty : 1, rate: x.rate != null ? x.rate : '', gstRate: x.gstRate != null ? x.gstRate : '' }; })
      : [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];

    var gm = CMS.state.gstBillMeta;
    $('gstTaxMode').value = gm.taxMode || 'cgst_sgst';
    $('gstRate').value = String(gm.gstRate || '18');
    if ($('gstPerItemMode')) $('gstPerItemMode').checked = Boolean(gm.perItemGst);
    $('gstBuyerGstin').value = gm.buyerGstin || '';
    $('gstBuyerState').value = gm.buyerState || '';
    $('gstBuyerPan').value = gm.buyerPan || '';
    $('gstVehicleNo').value = gm.vehicleNo || '';
    $('gstTransporter').value = gm.transporter || '';
    $('gstBrokerName').value = gm.brokerName || '';
    $('gstEwayBillNo').value = gm.ewayBillNo || '';
    $('gstCopyLabel').value = gm.copyLabel || 'Original For Recipient';
    if ($('lockQrAmount')) {
      var useLock = typeof rec.lockQrAmount === 'boolean' ? rec.lockQrAmount : Boolean(CMS.state.qrLockDefault);
      $('lockQrAmount').checked = useLock;
      if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !useLock;
    }
    if ($('qrAmountOverride')) {
      qrOverrideEdited = Boolean(rec.qrAmountOverride);
      $('qrAmountOverride').value = rec.qrAmountOverride || '';
    }

    updateEditBanner();
    syncModeUI();
    renderPreview(cloneAsNew);
    CMS.switchView('editor');
    if (cloneAsNew) CMS.showToast('Duplicated into draft ' + $('memoNo').value);
  }

  function renderSheetsToFiles() {
    captureSnapshot(true);
    if (typeof window.html2canvas !== 'function') return Promise.reject(new Error('Export library still loading...'));
    var previewCol = document.querySelector('.preview-col');
    var wasHiddenMobile = previewCol && getComputedStyle(previewCol).display === 'none';
    var prevColStyle = previewCol ? previewCol.getAttribute('style') : null;
    if (wasHiddenMobile) {
      previewCol.style.cssText = 'display:block !important;position:absolute;left:-9999px;top:0;width:794px;z-index:-1;';
    }
    var sheets = Array.prototype.slice.call(document.querySelectorAll('.invoice-sheet'));
    var cleanNo = ($('memoNo').value || 'memo').replace(/[^a-z0-9-_]/gi, '_');
    var chain = Promise.resolve(), files = [];
    sheets.forEach(function (sheet, i) {
      chain = chain.then(function () {
        var prev = sheet.style.transform;
        var prevShadow = sheet.style.boxShadow;
        sheet.style.transform = 'none';
        sheet.style.boxShadow = 'none';
        var sheetBg = (window.getComputedStyle && getComputedStyle(sheet).backgroundColor) || '#ffffff';
        if (sheetBg === 'rgba(0, 0, 0, 0)' || sheetBg === 'transparent') sheetBg = '#ffffff';
        return window.html2canvas(sheet, { scale: 3, backgroundColor: sheetBg, useCORS: true, allowTaint: false, width: 794, height: 1123, windowWidth: 794, windowHeight: 1123, scrollX: 0, scrollY: 0 })
          .then(function (canvas) {
            sheet.style.transform = prev;
            sheet.style.boxShadow = prevShadow;
            var name = sheets.length > 1 ? cleanNo + '_Page_' + (i + 1) + '.png' : cleanNo + '.png';
            return new Promise(function (res, rej) {
              canvas.toBlob(function (blob) {
                var dataUrl = canvas.toDataURL('image/png');
                if (!blob) { rej(new Error('Browser failed to encode PNG image')); return; }
                files.push({ file: new File([blob], name, { type: 'image/png' }), dataUrl: dataUrl, fileName: name });
                res();
              }, 'image/png');
            });
          });
      });
    });
    return chain.then(function () {
      if (wasHiddenMobile && previewCol) {
        if (prevColStyle) previewCol.setAttribute('style', prevColStyle);
        else previewCol.removeAttribute('style');
      }
      fitPreviewSheets();
      return files;
    }, function (err) {
      if (wasHiddenMobile && previewCol) {
        if (prevColStyle) previewCol.setAttribute('style', prevColStyle);
        else previewCol.removeAttribute('style');
      }
      throw err;
    });
  }

  function setMobileMode(mode) {
    var isPrev = mode === 'preview';
    document.body.classList.remove('mob-editor-edit', 'mob-editor-preview');
    document.body.classList.add(isPrev ? 'mob-editor-preview' : 'mob-editor-edit');
    $('mobTabEdit').classList.toggle('active', !isPrev);
    $('mobTabPreview').classList.toggle('active', isPrev);
    if ($('mobQuickPreviewBtn')) {
      $('mobQuickPreviewBtn').title = isPrev ? 'Back to Edit' : 'Live Preview';
      $('mobQuickPreviewBtn').innerHTML = isPrev
        ? '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    }
    if (isPrev) setTimeout(fitPreviewSheets, 40);
  }

  function init() {
    $('memoDate').value = CMS.today();
    $('memoNo').value = getNextDocNo(CMS.state.docMode);
    $('quoteValidity').value = CMS.state.quoteMeta.validityDays || '15 Days';
    $('quoteNote').value = CMS.state.quoteMeta.quoteNote || '';

    // Doc mode switch
    $('docModeSegment').querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        CMS.state.docMode = btn.dataset.mode;
        CMS.saveGstCfg();
        if (!CMS.state.isEditingExisting && !CMS.state.activeSavedKey) {
          $('memoNo').value = getNextDocNo(CMS.state.docMode);
        }
        syncModeUI();
        renderPreview(false);
        if (hasUnsaved && !CMS.state.isEditingExisting) saveRecoveryDraft();
        updateDraftUI();
      });
    });

    ['memoNo', 'memoDate', 'clientName', 'location', 'clientMobile', 'freightCharge', 'discountAmount', 'advanceAmount'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (id === 'clientName' && CMS.partyPricing && CMS.partyPricing.updateEditorItemDatalist) {
          CMS.partyPricing.updateEditorItemDatalist();
          var badge = $('partyRateActiveCount');
          if (badge && CMS.partyPricing.getPartyByName) {
            var p = CMS.partyPricing.getPartyByName($('clientName').value);
            var cnt = (p && p.partyId && CMS.partyPricing.getPartyItems) ? CMS.partyPricing.getPartyItems(p.partyId).length : 0;
            badge.hidden = cnt === 0;
            if (cnt > 0) badge.textContent = cnt + ' saved rate' + (cnt === 1 ? '' : 's');
          }
        }
        schedulePreview(true);
      });
    });
    $('paymentStatus').addEventListener('change', function () {
      $('advanceWrap').hidden = $('paymentStatus').value !== 'partial';
      renderPreview(true);
    });
    if ($('lockQrAmount')) {
      $('lockQrAmount').checked = Boolean(CMS.state.qrLockDefault);
      if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !CMS.state.qrLockDefault;
      $('lockQrAmount').addEventListener('change', function () {
        CMS.state.qrLockDefault = Boolean(this.checked);
        CMS.saveQrLockPref(this.checked);
        if ($('qrAmountOverrideWrap')) $('qrAmountOverrideWrap').hidden = !this.checked;
        renderPreview(true);
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      });
    }
    if ($('qrAmountOverride')) {
      $('qrAmountOverride').addEventListener('input', function () {
        qrOverrideEdited = this.value.trim() !== '';
        schedulePreview(true);
      });
    }

    // GST inputs
    [['gstBuyerGstin', 'buyerGstin', true], ['gstBuyerState', 'buyerState', false], ['gstBuyerPan', 'buyerPan', true],
     ['gstVehicleNo', 'vehicleNo', true], ['gstTransporter', 'transporter', false], ['gstBrokerName', 'brokerName', false], ['gstEwayBillNo', 'ewayBillNo', false]
    ].forEach(function (pair) {
      $(pair[0]).addEventListener('input', function () {
        var v = $(pair[0]).value.trim();
        CMS.state.gstBillMeta[pair[1]] = pair[2] ? v.toUpperCase() : v;
        if (pair[1] === 'buyerGstin') {
          var st = CMS.extractStateFromGstin(v);
          var pan = CMS.extractPanFromGstin(v);
          if (st) {
            CMS.state.gstBillMeta.buyerState = st;
            $('gstBuyerState').value = st;
            var supCode = String(CMS.state.gstCfg.supplierState || '24').slice(0, 2);
            CMS.state.gstBillMeta.taxMode = (supCode === st.slice(0, 2)) ? 'cgst_sgst' : 'igst';
            $('gstTaxMode').value = CMS.state.gstBillMeta.taxMode;
          }
          if (pan) {
            CMS.state.gstBillMeta.buyerPan = pan;
            $('gstBuyerPan').value = pan;
          }
          if (v.length === 15 && !CMS.isValidGstin(v)) {
            CMS.showToast('Buyer GSTIN format appears invalid (check 15 characters)', 'error');
          }
        }
        renderPreview(true);
      });
    });
    $('gstTaxMode').addEventListener('change', function () { CMS.state.gstBillMeta.taxMode = this.value; renderPreview(true); });
    $('gstRate').addEventListener('change', function () { CMS.state.gstBillMeta.gstRate = this.value; renderPreview(true); });
    $('gstCopyLabel').addEventListener('change', function () { CMS.state.gstBillMeta.copyLabel = this.value; renderPreview(true); });
    if ($('gstPerItemMode')) {
      $('gstPerItemMode').addEventListener('change', function () {
        CMS.state.gstBillMeta.perItemGst = Boolean(this.checked);
        renderItemEditors();
        renderPreview(true);
      });
    }
    if ($('applyPartyRatesBtn')) {
      $('applyPartyRatesBtn').addEventListener('click', function () {
        if (!CMS.partyPricing || !CMS.partyPricing.getPartyByName) return;
        var p = CMS.partyPricing.getPartyByName($('clientName').value);
        if (!p || !p.partyId) { CMS.showToast('Select a saved party first', 'error'); return; }
        var cnt = CMS.partyPricing.applyPartyRatesToCurrentInvoice(p.partyId);
        CMS.showToast(cnt > 0 ? ('Applied ' + cnt + ' saved rate' + (cnt === 1 ? '' : 's') + ' for ' + p.name) : 'All items already match saved rates');
      });
    }
    $('quoteValidity').addEventListener('input', function () { CMS.state.quoteMeta.validityDays = this.value; CMS.saveGstCfg(); schedulePreview(true); });
    $('quoteNote').addEventListener('input', function () { CMS.state.quoteMeta.quoteNote = this.value; CMS.saveGstCfg(); schedulePreview(true); });

    // Items actions
    $('addItemBtn').addEventListener('click', function () {
      CMS.state.items.push({ description: '', hsn: '', unit: '', qty: 1, rate: '' });
      renderItemEditors();
      renderPreview(true);
      var rows = document.querySelectorAll('#itemEditors .item-row-card');
      var last = rows.length ? rows[rows.length - 1] : null;
      if (last) {
        last.classList.add('cms-focus-glow');
        setTimeout(function () { last.classList.remove('cms-focus-glow'); }, 900);
        try { last.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
      }
    });
    $('clearItemsBtn').addEventListener('click', function () {
      CMS.state.items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
      renderItemEditors();
      renderPreview(true);
    });
    $('bannerNewBillBtn').addEventListener('click', function () { discardDraft(); });
    if ($('saveBillBtn')) $('saveBillBtn').addEventListener('click', function () { saveBillToKhata(); });
    if ($('discardBillBtn')) $('discardBillBtn').addEventListener('click', function () { discardDraft(); });

    // Bulk Paste
    $('openBulkModalBtn').addEventListener('click', function () {
      var wasHidden = Boolean($('bulkModal') && $('bulkModal').hidden);
      $('bulkModal').hidden = false;
      if (wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('bulkModal');
      $('bulkPasteInput').focus();
    });
    function parseBulk() {
      return $('bulkPasteInput').value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (line) {
        var parts = line.replace(/[₹@]/g, ' ').replace(/\s+[xX*×]\s+/g, ' ').split(/[\t,|]+|\s+/).filter(Boolean);
        if (parts.length >= 3) {
          var r = parseFloat(parts[parts.length - 1].replace(/,/g, ''));
          var q = parseFloat(parts[parts.length - 2].replace(/,/g, ''));
          if (Number.isFinite(r) && Number.isFinite(q)) {
            parts.pop(); parts.pop();
            return { description: parts.join(' '), hsn: '', unit: '', qty: Math.max(0, q), rate: Math.max(0, r) };
          }
        }
        return { description: line, hsn: '', unit: '', qty: 1, rate: '' };
      });
    }
    $('bulkAppendBtn').addEventListener('click', function () {
      var parsed = parseBulk();
      if (!parsed.length) return;
      var emptyOnly = CMS.state.items.length === 1 && !CMS.state.items[0].description.trim() && !CMS.state.items[0].rate;
      CMS.state.items = emptyOnly ? parsed : CMS.state.items.concat(parsed);
      $('bulkPasteInput').value = '';
      $('bulkModal').hidden = true;
      renderItemEditors(); renderPreview(true);
      CMS.showToast('Added ' + parsed.length + ' items');
    });
    $('bulkReplaceBtn').addEventListener('click', function () {
      var parsed = parseBulk();
      if (!parsed.length) return;
      CMS.state.items = parsed;
      $('bulkPasteInput').value = '';
      $('bulkModal').hidden = true;
      renderItemEditors(); renderPreview(true);
      CMS.showToast('Replaced with ' + parsed.length + ' items');
    });

    // Memo Note modal
    if ($('quickSeriesBtn')) {
      $('quickSeriesBtn').addEventListener('click', function () {
        if (CMS.settings && CMS.settings.openSeriesQuickModal) {
          CMS.settings.openSeriesQuickModal(CMS.state.docMode);
        }
      });
    }

    $('openTermsNoteBtn').addEventListener('click', function () {
      CMS.openGenericModal('Memo Note / LR Remarks',
        '<div class="field"><label>Note printed on Cash Memo</label><input id="modalTermsInp" type="text" value="' + CMS.esc(CMS.state.termsNote) + '" placeholder="e.g. Goods once sold will not be taken back"></div>',
        '<button type="button" class="btn btn-ghost" id="clearTermsModalBtn">Clear</button><button type="button" class="btn btn-primary" id="saveTermsModalBtn">Apply</button>', 'modal-sm');
      $('saveTermsModalBtn').addEventListener('click', function () {
        CMS.state.termsNote = $('modalTermsInp').value.trim();
        CMS.saveTermsNote(CMS.state.termsNote);
        CMS.closeModal('genericModal'); renderPreview(false);
      });
      $('clearTermsModalBtn').addEventListener('click', function () {
        CMS.state.termsNote = '';
        CMS.saveTermsNote('');
        CMS.closeModal('genericModal'); renderPreview(false);
      });
    });

    // Exports & Share
    $('printPdfBtn').addEventListener('click', function () {
      if (CMS.state.docMode === 'gst') openMultiCopyPrintModal();
      else { captureSnapshot(true); window.print(); }
    });
    $('openThermalBtn').addEventListener('click', function () { captureSnapshot(true); CMS.thermal.open(); });
    $('openDesignerBtn').addEventListener('click', function () { CMS.designer.open(); });
    $('toggleZoomBtn').addEventListener('click', function () {
      zoom100 = !zoom100;
      $('toggleZoomBtn').textContent = zoom100 ? 'Fit' : '100%';
      fitPreviewSheets();
    });
    $('downloadPngBtn').addEventListener('click', function () {
      var btn = $('downloadPngBtn'); btn.disabled = true; btn.style.opacity = '0.5'; CMS.showToast('Preparing 3x HD PNG...');
      renderSheetsToFiles().then(function (files) {
        files.forEach(function (f, i) { setTimeout(function () { var a = document.createElement('a'); a.download = f.fileName; a.href = f.dataUrl; a.click(); }, i * 220); });
        CMS.showToast('HD PNG downloaded');
      }).catch(function (e) { CMS.showToast(e.message || 'Export failed', 'error'); })
        .finally(function () { btn.disabled = false; btn.style.opacity = ''; });
    });
    $('shareWhatsappBtn').addEventListener('click', function () {
      var btn = $('shareWhatsappBtn'); btn.disabled = true; btn.style.opacity = '0.5'; CMS.showToast('Preparing bill for WhatsApp...');
      renderSheetsToFiles().then(function (files) {
        var rawFiles = files.map(function (f) { return f.file; });
        var no = $('memoNo').value.trim(), digits = $('clientMobile').value.replace(/\D/g, '');
        var waNum = digits.length === 10 ? '91' + digits : digits;
        var txt = '*' + (CMS.state.profile.shopName || 'Cash Memo') + '*\nBill No: *' + no + '*\nTotal: *₹' + CMS.money(computeTotals().netTotal) + '*';
        if (navigator.canShare && navigator.canShare({ files: rawFiles })) {
          return navigator.share({ files: rawFiles, title: 'Bill ' + no, text: txt });
        }
        files.forEach(function (f) { var a = document.createElement('a'); a.download = f.fileName; a.href = f.dataUrl; a.click(); });
        window.open((waNum ? 'https://wa.me/' + waNum : 'https://wa.me/') + '?text=' + encodeURIComponent(txt), '_blank', 'noopener');
      }).catch(function (e) { if (e && e.name !== 'AbortError') CMS.showToast(e.message || 'Share failed', 'error'); })
        .finally(function () { btn.disabled = false; btn.style.opacity = ''; });
    });

    // Mobile editor split & sticky bar
    $('mobTabEdit').addEventListener('click', function () { setMobileMode('edit'); });
    $('mobTabPreview').addEventListener('click', function () { setMobileMode('preview'); });
    $('mobQuickPreviewBtn').addEventListener('click', function () {
      var isPrev = document.body.classList.contains('mob-editor-preview');
      setMobileMode(isPrev ? 'edit' : 'preview');
    });
    $('mobQuickWaBtn').addEventListener('click', function () { $('shareWhatsappBtn').click(); });
    $('mobQuickPngBtn').addEventListener('click', function () {
      if ($('mobStickyMoreMenu')) $('mobStickyMoreMenu').hidden = true;
      if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
      $('downloadPngBtn').click();
    });
    $('mobQuickPrintBtn').addEventListener('click', function () {
      if ($('mobStickyMoreMenu')) $('mobStickyMoreMenu').hidden = true;
      if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
      $('printPdfBtn').click();
    });
    $('mobQuickThermalBtn').addEventListener('click', function () {
      if ($('mobStickyMoreMenu')) $('mobStickyMoreMenu').hidden = true;
      if ($('mobStickyMoreBtn')) $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
      $('openThermalBtn').click();
    });
    if ($('mobStickyMoreBtn') && $('mobStickyMoreMenu')) {
      $('mobStickyMoreBtn').addEventListener('click', function (e) {
        e.stopPropagation();
        var nextOpen = $('mobStickyMoreMenu').hidden;
        $('mobStickyMoreMenu').hidden = !nextOpen;
        $('mobStickyMoreBtn').setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
      document.addEventListener('click', function (e) {
        var wrap = $('mobStickyMoreWrap');
        if (wrap && !wrap.contains(e.target) && !$('mobStickyMoreMenu').hidden) {
          $('mobStickyMoreMenu').hidden = true;
          $('mobStickyMoreBtn').setAttribute('aria-expanded', 'false');
        }
      });
    }

    window.addEventListener('resize', fitPreviewSheets);
    setMobileMode('edit');
    CMS.state.isEditingExisting = false;
    CMS.state.activeSavedKey = '';
    restoreRecoveryDraftIfAny();
    updateEditBanner();
    syncModeUI();
    renderPreview(false);
  }

  function onFirmSwitch() {
    hasUnsaved = false;
    clearTimeout(saveTimer);
    CMS.state.isEditingExisting = false;
    CMS.state.activeSavedKey = '';
    if ($('gstTaxMode')) $('gstTaxMode').value = CMS.state.gstCfg.taxMode || 'cgst_sgst';
    if ($('gstRate')) $('gstRate').value = String(CMS.state.gstCfg.gstRate || '18');
    if ($('gstCopyLabel')) $('gstCopyLabel').value = CMS.state.gstCfg.copyLabel || 'Original For Recipient';
    if ($('quoteValidity')) $('quoteValidity').value = (CMS.state.quoteMeta && CMS.state.quoteMeta.validityDays) || '15 Days';
    if ($('quoteNote')) $('quoteNote').value = (CMS.state.quoteMeta && CMS.state.quoteMeta.quoteNote) || '';
    if ($('memoNo')) {
      $('memoNo').value = getNextDocNo(CMS.state.docMode);
      $('memoDate').value = CMS.today();
      $('clientName').value = '';
      $('location').value = '';
      $('clientMobile').value = '';
      $('freightCharge').value = '';
      $('discountAmount').value = '';
      $('paymentStatus').value = 'none';
      $('advanceAmount').value = '';
      if ($('advanceWrap')) $('advanceWrap').hidden = true;
      CMS.state.items = [{ description: '', hsn: '', unit: '', qty: 1, rate: '' }];
      restoreRecoveryDraftIfAny();
      updateEditBanner();
      syncModeUI();
      renderPreview(false);
    }
  }

  function convertQuotationTo(memoNo, targetMode) {
    var rec = CMS.state.memos[memoNo];
    if (!rec) return;
    var mode = targetMode === 'gst' ? 'gst' : 'cash_memo';
    loadBill(memoNo, true);
    CMS.state.docMode = mode;
    CMS.saveGstCfg();
    CMS.state.isEditingExisting = false;
    CMS.state.activeSavedKey = '';
    $('memoNo').value = getNextDocNo(mode);
    $('memoDate').value = CMS.today();
    updateEditBanner();
    syncModeUI();
    renderPreview(true);
    CMS.showToast('Converted ' + memoNo + ' → new ' + (mode === 'gst' ? 'GST Invoice' : 'Cash Memo') + ' draft');
  }

  function openMultiCopyPrintModal() {
    var body =
      '<p class="muted" style="margin-bottom:10px">Select invoice copies to print together in one A4 PDF:</p>' +
      '<div class="des-toggles">' +
        '<label class="check-label"><input type="checkbox" id="mcOrig" checked> Original For Recipient</label>' +
        '<label class="check-label"><input type="checkbox" id="mcDup"> Duplicate For Transporter</label>' +
        '<label class="check-label"><input type="checkbox" id="mcTrip"> Triplicate For Supplier</label>' +
      '</div>';
    var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="mcPrintNowBtn">Print Selected Copies</button>';
    CMS.openGenericModal('Print / Save PDF', body, foot, 'modal-sm');
    $('mcPrintNowBtn').addEventListener('click', function () {
      var copies = [];
      if ($('mcOrig').checked) copies.push('Original For Recipient');
      if ($('mcDup').checked) copies.push('Duplicate For Transporter');
      if ($('mcTrip').checked) copies.push('Triplicate For Supplier');
      if (!copies.length) { CMS.showToast('Select at least one copy', 'error'); return; }
      CMS.closeModal('genericModal');
      captureSnapshot(true);
      var origLabel = CMS.state.gstBillMeta.copyLabel;
      var origHtml = $('pagesContainer').innerHTML;
      if (copies.length > 1) {
        var calc = computeTotals();
        var combined = copies.map(function (lbl) {
          CMS.state.gstBillMeta.copyLabel = lbl;
          return renderGstSheet(calc);
        }).join('');
        CMS.state.gstBillMeta.copyLabel = origLabel;
        $('pagesContainer').innerHTML = combined;
        CMS.designer.applyToSheets();
      }
      setTimeout(function () {
        window.print();
        if (copies.length > 1) {
          setTimeout(function () {
            $('pagesContainer').innerHTML = origHtml;
            CMS.designer.applyToSheets();
            fitPreviewSheets();
          }, 400);
        }
      }, 120);
    });
  }

  CMS.editor = {
    init: init,
    onFirmSwitch: onFirmSwitch,
    computeTotals: computeTotals,
    renderItemEditors: renderItemEditors,
    renderPreview: renderPreview,
    startNewBill: startNewBill,
    loadBill: loadBill,
    convertQuotationTo: convertQuotationTo,
    openMultiCopyPrintModal: openMultiCopyPrintModal,
    captureSnapshot: captureSnapshot,
    saveBillToKhata: saveBillToKhata,
    discardDraft: discardDraft,
    flushSave: flushSave,
    fitPreviewSheets: fitPreviewSheets,
    getNextDocNo: getNextDocNo,
    getModeSeriesConfig: getModeSeriesConfig,
    buildSeriesBase: buildSeriesBase,
    formatDocNumber: formatDocNumber,
    refreshDraftDocNo: function () {
      if (!CMS.state.isEditingExisting && !CMS.state.activeSavedKey && $('memoNo')) {
        $('memoNo').value = getNextDocNo(CMS.state.docMode);
        renderPreview(false);
      }
    },
    updateEditBanner: updateEditBanner,
    paginateDocumentItems: paginateDocumentItems,
    computeGstCapacities: computeGstCapacities,
    setQrOverrideEdited: function (v) { qrOverrideEdited = Boolean(v); }
  };
})();
