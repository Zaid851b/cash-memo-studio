/* ==========================================================================
   CASH MEMO STUDIO v37.0 (Part 3) — BEARING INVENTORY, LOTS & CRM ENGINE
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  if (!CMS) return;
  var $ = CMS.$;

  var BRANDS = ['SKF', 'FAG', 'INA', 'TIMKEN', 'NSK', 'KOYO', 'NTN', 'NACHI', 'RHP', 'STIEBER', 'RINGSPAN', 'CUSTOM'];
  var CONDITIONS = ['New', 'New Surplus', 'Used', 'Refurbished'];

  function firmDataKey(mod) {
    return CMS.firmKey((CMS.state && CMS.state.activeFirmId) || 'firm_default_01', mod);
  }

  function loadJson(mod, fallback) {
    try {
      var raw = localStorage.getItem(firmDataKey(mod));
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed != null ? parsed : fallback;
    } catch (e) { return fallback; }
  }

  function saveJson(mod, val) {
    return CMS.safeSetItem(firmDataKey(mod), JSON.stringify(val));
  }

  var ledger = {
    getBearings: function () { return loadJson('bearing_items_v1', {}); },
    saveBearings: function (d) { return saveJson('bearing_items_v1', d); },
    getSuppliers: function () { return loadJson('suppliers_v1', {}); },
    saveSuppliers: function (d) { return saveJson('suppliers_v1', d); },
    getPurchases: function () { return loadJson('purchases_v1', []); },
    savePurchases: function (d) { return saveJson('purchases_v1', d); },
    getExpenses: function () { return loadJson('expenses_v1', []); },
    saveExpenses: function (d) { return saveJson('expenses_v1', d); },
    getStockHistory: function () { return loadJson('stock_history_v1', []); },
    saveStockHistory: function (d) { return saveJson('stock_history_v1', d); },
    getTxLogIds: function () { return loadJson('applied_tx_ids_v1', {}); },
    saveTxLogIds: function (d) { return saveJson('applied_tx_ids_v1', d); },
    getSaleAllocations: function () { return loadJson('sale_allocations_v1', {}); },
    saveSaleAllocations: function (d) { return saveJson('sale_allocations_v1', d); }
  };

  function makePartKey(brand, partNo, condition) {
    return [String(brand || 'CUSTOM').trim().toUpperCase(), String(partNo || '').trim().toUpperCase(), String(condition || 'New').trim().toUpperCase()].join('::');
  }

  function computeTotalQty(item) {
    if (!item || !Array.isArray(item.lots)) return Math.max(0, Number(item && item.qty) || 0);
    return item.lots.reduce(function (s, l) { return s + Math.max(0, Number(l.remainingQty) || 0); }, 0);
  }

  function recordStockHistory(entry) {
    var hist = ledger.getStockHistory();
    var txIds = ledger.getTxLogIds();
    var txId = entry.txId || ('tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
    if (txIds[txId]) return false; // idempotent guard against duplicate stock movement
    txIds[txId] = Date.now();
    ledger.saveTxLogIds(txIds);
    hist.unshift(Object.assign({ txId: txId, ts: new Date().toISOString() }, entry));
    ledger.saveStockHistory(hist.slice(0, 500));
    return true;
  }

  // Never overwrites older lot purchase cost; appends new lot on purchase/receipt
  function addLotToBearing(opts) {
    var bearings = ledger.getBearings();
    var brand = String(opts.brand || 'CUSTOM').trim().toUpperCase();
    var partNo = String(opts.partNo || opts.name || '').trim().toUpperCase();
    var cond = CONDITIONS.indexOf(opts.condition) !== -1 ? opts.condition : 'New';
    if (!partNo) throw new Error('Part number is required');
    var key = makePartKey(brand, partNo, cond);
    var qty = Math.max(0, Number(opts.qty) || 0);
    var cost = Math.max(0, Number(opts.purchasePrice) || 0);
    var lotId = opts.lotId || ('LOT-' + Date.now().toString(36).toUpperCase());

    var rec = bearings[key] || {
      key: key,
      brand: brand,
      partNo: partNo,
      type: opts.type || 'Ball Bearing',
      series: opts.series || '',
      bore: opts.bore || '',
      od: opts.od || '',
      width: opts.width || '',
      cageType: opts.cageType || '',
      material: opts.material || 'GCr15 Chrome Steel',
      condition: cond,
      hsn: opts.hsn || (CMS.state.gstCfg && CMS.state.gstCfg.defaultHsn) || '84821090',
      gstRate: Number(opts.gstRate != null ? opts.gstRate : 18),
      sellingPrice: Math.max(0, Number(opts.sellingPrice) || cost),
      rackLocation: opts.rackLocation || '',
      image: CMS.isSafeImageDataUrl(opts.image || '') ? opts.image : '',
      supplier: opts.supplier || '',
      lots: [],
      qty: 0
    };
    if (!Array.isArray(rec.lots)) rec.lots = [];
    if (qty > 0) {
      rec.lots.push({ lotId: lotId, purchasePrice: cost, qty: qty, remainingQty: qty, supplier: opts.supplier || '', date: opts.date || CMS.today() });
    }
    if (opts.sellingPrice != null && Number(opts.sellingPrice) > 0) rec.sellingPrice = Number(opts.sellingPrice);
    if (opts.rackLocation) rec.rackLocation = opts.rackLocation;
    if (opts.supplier) rec.supplier = opts.supplier;
    rec.qty = computeTotalQty(rec);
    bearings[key] = rec;
    ledger.saveBearings(bearings);

    // Mirror into Catalog for fast invoice autocomplete
    var catKey = (brand + ' ' + partNo).toUpperCase();
    CMS.state.catalog[catKey] = {
      name: brand + ' ' + partNo,
      hsn: rec.hsn,
      unit: 'PCS',
      rate: rec.sellingPrice || cost,
      partNo: partNo,
      brand: brand,
      condition: cond
    };
    CMS.saveCatalog();

    recordStockHistory({
      txId: opts.txId,
      type: opts.movementType || 'PURCHASE_LOT',
      key: key,
      partNo: partNo,
      brand: brand,
      lotId: lotId,
      deltaQty: qty,
      unitCost: cost,
      ref: opts.ref || ''
    });
    return rec;
  }

  // Reverses prior FIFO deductions for a bill (exact lot restoration on edit or delete)
  function reverseStockForSale(memoNo, reason) {
    var cleanNo = String(memoNo || '').trim();
    if (!cleanNo) return false;
    var allocMap = ledger.getSaleAllocations();
    var allocs = allocMap[cleanNo];
    if (!Array.isArray(allocs) || !allocs.length) return false;
    var bearings = ledger.getBearings();
    allocs.forEach(function (a) {
      var b = bearings[a.key];
      if (!b || !Array.isArray(b.lots)) return;
      var lot = b.lots.find(function (l) { return l.lotId === a.lotId; });
      if (lot) {
        lot.remainingQty = Math.min(Number(lot.qty) || (Number(lot.remainingQty) + a.qty), (Number(lot.remainingQty) || 0) + a.qty);
      } else {
        b.lots.push({ lotId: a.lotId || 'REV-' + Date.now().toString(36), purchasePrice: Number(a.cost) || 0, qty: a.qty, remainingQty: a.qty, date: CMS.today() });
      }
      b.qty = computeTotalQty(b);
      bearings[a.key] = b;
      recordStockHistory({
        type: 'SALE_REVERSAL',
        key: a.key,
        partNo: b.partNo,
        brand: b.brand,
        lotId: a.lotId,
        deltaQty: a.qty,
        ref: (reason || 'Reversed') + ' ' + cleanNo
      });
    });
    delete allocMap[cleanNo];
    ledger.saveSaleAllocations(allocMap);
    ledger.saveBearings(bearings);
    var txIds = ledger.getTxLogIds();
    Object.keys(txIds).forEach(function (tk) {
      if (tk.indexOf('SALE_' + cleanNo + '_') === 0) delete txIds[tk];
    });
    ledger.saveTxLogIds(txIds);
    return true;
  }

  // FIFO stock consumption for sales/invoices (reversible on edit/delete)
  function consumeStockForSale(memoNo, items, refId, forceReapply) {
    var cleanNo = String(memoNo || '').trim();
    if (!cleanNo) return false;
    if (forceReapply) reverseStockForSale(cleanNo, 'Edited');
    var txKey = 'SALE_' + cleanNo + '_' + String(refId || 'v1');
    var txIds = ledger.getTxLogIds();
    if (txIds[txKey]) return false;
    var bearings = ledger.getBearings();
    var touched = false;
    var recordedAllocs = [];
    var bearingKeys = Object.keys(bearings);
    var exactLookup = Object.create(null);
    bearingKeys.forEach(function (k) {
      var b = bearings[k];
      if (!b) return;
      exactLookup[k] = k;
      if (b.partNo) exactLookup[b.partNo] = exactLookup[b.partNo] || k;
      if (b.brand && b.partNo) exactLookup[b.brand + ' ' + b.partNo] = exactLookup[b.brand + ' ' + b.partNo] || k;
    });
    var pendingHistory = [];

    (items || []).forEach(function (it) {
      var desc = String((it && it.description) || '').trim().toUpperCase();
      var reqQty = Math.max(0, Number(it && it.qty) || 0);
      if (!desc || reqQty <= 0) return;
      var matchKey = exactLookup[desc] || bearingKeys.find(function (k) {
        var b = bearings[k];
        if (!b || !b.partNo || b.partNo.length < 3) return false;
        var escPart = b.partNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp('(^|\\s|[^A-Z0-9])' + escPart + '($|\\s|[^A-Z0-9])', 'i').test(desc);
      });
      if (!matchKey) return;
      var b = bearings[matchKey];
      var rem = reqQty;
      (b.lots || []).forEach(function (lot) {
        if (rem <= 0) return;
        var avail = Math.max(0, Number(lot.remainingQty) || 0);
        var take = Math.min(avail, rem);
        if (take > 0) {
          lot.remainingQty = avail - take;
          recordedAllocs.push({ key: matchKey, lotId: lot.lotId, qty: take, cost: lot.purchasePrice });
          rem -= take;
        }
      });
      b.qty = computeTotalQty(b);
      bearings[matchKey] = b;
      touched = true;
      pendingHistory.push({
        txId: txKey + '_' + matchKey,
        type: 'SALE_FIFO',
        key: matchKey,
        partNo: b.partNo,
        brand: b.brand,
        deltaQty: -reqQty,
        ref: cleanNo
      });
    });

    if (touched) {
      if (pendingHistory.length) {
        var hist = ledger.getStockHistory();
        var nowIso = new Date().toISOString();
        pendingHistory.forEach(function (entry) {
          if (txIds[entry.txId]) return;
          txIds[entry.txId] = Date.now();
          hist.unshift(Object.assign({ ts: nowIso }, entry));
        });
        ledger.saveStockHistory(hist.slice(0, 500));
      }
      txIds[txKey] = Date.now();
      ledger.saveTxLogIds(txIds);
      ledger.saveBearings(bearings);
      if (recordedAllocs.length) {
        var allocMap = ledger.getSaleAllocations();
        allocMap[cleanNo] = recordedAllocs;
        ledger.saveSaleAllocations(allocMap);
      }
    }
    return touched;
  }

  function adjustBearingStock(key, deltaQty, reason) {
    var bearings = ledger.getBearings();
    var rec = bearings[key];
    if (!rec) throw new Error('Bearing not found');
    var d = Number(deltaQty) || 0;
    if (!Array.isArray(rec.lots)) rec.lots = [];
    if (d > 0) {
      var lastCost = rec.lots.length ? Number(rec.lots[rec.lots.length - 1].purchasePrice || 0) : 0;
      rec.lots.push({ lotId: 'ADJ-' + Date.now().toString(36).toUpperCase(), purchasePrice: lastCost, qty: d, remainingQty: d, date: CMS.today() });
    } else if (d < 0) {
      var need = Math.abs(d);
      rec.lots.forEach(function (lot) {
        if (need <= 0) return;
        var av = Math.max(0, Number(lot.remainingQty) || 0);
        var take = Math.min(av, need);
        lot.remainingQty = av - take;
        need -= take;
      });
    }
    rec.qty = computeTotalQty(rec);
    bearings[key] = rec;
    ledger.saveBearings(bearings);
    recordStockHistory({ type: 'ADJUSTMENT', key: key, partNo: rec.partNo, brand: rec.brand, deltaQty: d, ref: reason || 'Manual adjustment' });
    return rec;
  }

  function recordPurchase(opts, isReturn) {
    var purchases = ledger.getPurchases();
    var suppliers = ledger.getSuppliers();
    var supName = String(opts.supplierName || '').trim();
    if (!supName) throw new Error('Supplier name is required');
    var supKey = supName.toUpperCase();
    var sup = suppliers[supKey] || {
      key: supKey, name: supName, businessName: opts.businessName || supName,
      mobile: opts.mobile || '', email: opts.email || '', gstin: (opts.gstin || '').toUpperCase(),
      billingAddress: opts.billingAddress || '', shippingAddress: opts.shippingAddress || '',
      city: opts.city || '', state: opts.state || '24 - Gujarat', pincode: opts.pincode || '',
      openingBalance: Number(opts.openingBalance) || 0, creditLimit: Number(opts.creditLimit) || 0,
      notes: opts.notes || '', outstanding: 0
    };
    var subtotal = Math.max(0, Number(opts.subtotal) || 0);
    var gstRate = Math.max(0, Number(opts.gstRate) || 18);
    var taxAmt = CMS.round2(subtotal * gstRate / 100);
    var total = CMS.round2(subtotal + taxAmt);
    var paid = Math.max(0, Number(opts.paidAmount) || 0);
    var sign = isReturn ? -1 : 1;
    var entry = {
      id: (isReturn ? 'PRET-' : 'PUR-') + Date.now().toString(36).toUpperCase(),
      isReturn: Boolean(isReturn),
      date: opts.date || CMS.today(),
      supplierName: supName,
      partNo: String(opts.partNo || '').trim().toUpperCase(),
      brand: String(opts.brand || 'SKF').trim().toUpperCase(),
      qty: Math.max(1, Number(opts.qty) || 1),
      purchasePrice: subtotal,
      gstRate: gstRate,
      total: total,
      paidAmount: paid,
      outstandingDelta: sign * Math.max(0, CMS.round2(total - paid))
    };
    purchases.unshift(entry);
    ledger.savePurchases(purchases);

    sup.outstanding = CMS.round2((Number(sup.outstanding) || 0) + entry.outstandingDelta);
    suppliers[supKey] = sup;
    ledger.saveSuppliers(suppliers);

    if (entry.partNo) {
      var deltaQty = sign * entry.qty;
      if (deltaQty > 0) {
        addLotToBearing({
          brand: entry.brand, partNo: entry.partNo, condition: opts.condition || 'New',
          qty: deltaQty, purchasePrice: opts.unitCost != null ? Number(opts.unitCost) : subtotal,
          supplier: supName, gstRate: gstRate, ref: entry.id, txId: 'TX_' + entry.id
        });
      } else {
        var bKey = makePartKey(entry.brand, entry.partNo, opts.condition || 'New');
        if (ledger.getBearings()[bKey]) adjustBearingStock(bKey, deltaQty, 'Purchase Return ' + entry.id);
      }
    }
    return entry;
  }

  function recordSupplierPayment(supKey, amount) {
    var suppliers = ledger.getSuppliers();
    var s = suppliers[supKey];
    if (!s) throw new Error('Supplier not found');
    var pay = Math.max(0, Number(amount) || 0);
    s.outstanding = CMS.round2(Math.max(0, (Number(s.outstanding) || 0) - pay));
    suppliers[supKey] = s;
    ledger.saveSuppliers(suppliers);
    return s;
  }

  function recordExpense(opts) {
    var expenses = ledger.getExpenses();
    var item = {
      id: 'EXP-' + Date.now().toString(36).toUpperCase(),
      date: opts.date || CMS.today(),
      category: opts.category || 'Freight & Packing',
      note: opts.note || '',
      amount: Math.max(0, Number(opts.amount) || 0)
    };
    expenses.unshift(item);
    ledger.saveExpenses(expenses);
    return item;
  }

  function globalSearch(query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    var out = [];
    Object.values(CMS.state.memos || {}).forEach(function (m) {
      if (!m || !m.memoNo) return;
      if ([m.memoNo, m.clientName, m.location, m.clientMobile].join(' ').toLowerCase().indexOf(q) !== -1) {
        out.push({ type: CMS.getDocType(m) === 'quotation' ? 'Quotation' : 'Invoice', title: m.memoNo + ' — ' + (m.clientName || 'Walk-in'), sub: '₹' + CMS.money(m.netTotal), memoNo: m.memoNo });
      }
    });
    Object.values(ledger.getBearings()).forEach(function (b) {
      if ([b.brand, b.partNo, b.type, b.rackLocation].join(' ').toLowerCase().indexOf(q) !== -1) {
        out.push({ type: 'Bearing', title: b.brand + ' ' + b.partNo + ' (' + b.condition + ')', sub: 'Qty: ' + b.qty + ' • ₹' + CMS.money(b.sellingPrice) });
      }
    });
    Object.values(CMS.state.parties || {}).forEach(function (p) {
      if ([p.name, p.mobile, p.gstin, p.location].join(' ').toLowerCase().indexOf(q) !== -1) {
        out.push({ type: 'Customer', title: p.name, sub: p.mobile || p.location || '' });
      }
    });
    Object.values(ledger.getSuppliers()).forEach(function (s) {
      if ([s.name, s.businessName, s.gstin, s.mobile].join(' ').toLowerCase().indexOf(q) !== -1) {
        out.push({ type: 'Supplier', title: s.name, sub: 'Due: ₹' + CMS.money(s.outstanding) });
      }
    });
    ledger.getPurchases().forEach(function (p) {
      if ([p.id, p.supplierName, p.partNo].join(' ').toLowerCase().indexOf(q) !== -1) {
        out.push({ type: 'Purchase', title: p.id + ' — ' + p.supplierName, sub: '₹' + CMS.money(p.total) });
      }
    });
    return out.slice(0, 20);
  }

  function exportBearingsCsv() {
    var list = Object.values(ledger.getBearings());
    var lines = [['Brand', 'PartNo', 'Type', 'Series', 'Bore', 'OD', 'Width', 'Cage', 'Material', 'Condition', 'HSN', 'GST', 'SellingPrice', 'Qty', 'Rack', 'LotsJSON'].map(CMS.sanitizeCsvCell)];
    list.forEach(function (b) {
      lines.push([b.brand, b.partNo, b.type, b.series, b.bore, b.od, b.width, b.cageType, b.material, b.condition, b.hsn, b.gstRate, b.sellingPrice, b.qty, b.rackLocation, JSON.stringify(b.lots || [])].map(CMS.sanitizeCsvCell));
    });
    var blob = new Blob(['\ufeff' + lines.map(function (r) { return r.join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = 'Bearing_Inventory_' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function openLabelModal(bearingKey) {
    var b = ledger.getBearings()[bearingKey];
    if (!b) return;
    var labelText = b.brand + '|' + b.partNo + '|' + b.condition + '|' + (b.rackLocation || '');
    var qr = CMS.generateQrDataUrl ? CMS.generateQrDataUrl(labelText) : '';
    var body = '<div style="text-align:center;padding:12px;border:1px dashed var(--border-strong);border-radius:10px">' +
      (qr ? '<img src="' + qr + '" alt="Label QR" style="width:120px;height:120px">' : '') +
      '<div style="font-weight:800;font-size:16px;margin-top:6px">' + CMS.esc(b.brand + ' ' + b.partNo) + '</div>' +
      '<div class="muted">' + CMS.esc(b.condition + (b.rackLocation ? ' • Rack: ' + b.rackLocation : '')) + '</div>' +
      '<div class="mono" style="margin-top:4px">*' + CMS.esc(b.partNo) + '*</div></div>';
    CMS.openGenericModal('Barcode / QR Shelf Label', body, '<button type="button" class="btn btn-primary" id="shelfLabelPrintBtn">Print Label</button>', 'modal-sm');
    if ($('shelfLabelPrintBtn')) {
      $('shelfLabelPrintBtn').addEventListener('click', function () {
        document.body.classList.add('printing-modal');
        setTimeout(function () {
          window.print();
          setTimeout(function () { document.body.classList.remove('printing-modal'); }, 400);
        }, 60);
      });
    }
  }

  function renderInventorySection() {
    var host = $('viewInventory');
    if (!host) return;
    var bearings = ledger.getBearings();
    var list = Object.values(bearings);
    var lowStock = list.filter(function (b) { return computeTotalQty(b) <= 3; });
    var hist = ledger.getStockHistory().slice(0, 10);

    var panel = document.getElementById('bearingInventoryProPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'bearingInventoryProPanel';
      host.appendChild(panel);
    }

    var brandOpts = BRANDS.map(function (br) { return '<option value="' + br + '">' + br + '</option>'; }).join('');
    var condOpts = CONDITIONS.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('');

    panel.innerHTML =
      '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><div class="card-title">Add Bearing Lot (Cost-Preserving)</div>' +
          '<div style="display:flex;gap:6px"><button type="button" class="btn btn-sm" id="expBearingCsvBtn">Export CSV</button><span class="badge badge-warning">' + lowStock.length + ' low stock</span></div></div>' +
        '<div class="grid-4" style="margin-bottom:10px">' +
          '<div class="field"><label>Brand</label><select id="brBrand">' + brandOpts + '</select></div>' +
          '<div class="field"><label>Part Number *</label><input id="brPartNo" type="text" placeholder="e.g. 6205-2Z / 32210"></div>' +
          '<div class="field"><label>Condition</label><select id="brCond">' + condOpts + '</select></div>' +
          '<div class="field"><label>Rack Location</label><input id="brRack" type="text" placeholder="A-04"></div>' +
        '</div>' +
        '<div class="grid-4" style="margin-bottom:10px">' +
          '<div class="field"><label>Bearing Type</label><input id="brType" type="text" placeholder="Deep Groove / Taper"></div>' +
          '<div class="field"><label>Bore × OD × W</label><input id="brDims" type="text" placeholder="25x52x15"></div>' +
          '<div class="field"><label>Lot Qty</label><input id="brQty" type="number" min="0" value="1"></div>' +
          '<div class="field"><label>Lot Purchase Cost ₹</label><input id="brCost" type="number" min="0" step="0.01" placeholder="0"></div>' +
        '</div>' +
        '<div class="grid-3" style="margin-bottom:10px">' +
          '<div class="field"><label>Selling Price ₹</label><input id="brSell" type="number" min="0" step="0.01" placeholder="0"></div>' +
          '<div class="field"><label>HSN</label><input id="brHsn" type="text" value="84821090"></div>' +
          '<div class="field"><label>Supplier</label><input id="brSup" type="text" placeholder="Supplier name"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="brAddLotBtn">+ Save Bearing Lot</button>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Lots &amp; Multi-Cost Ledger (' + list.length + ')</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bearing</th><th>Condition</th><th>Rack</th><th>Lots</th><th class="text-right">Qty</th><th class="text-right">Sell ₹</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        (list.length ? list.map(function (b) {
          var lotsSummary = (b.lots || []).map(function (l) { return l.lotId + ':₹' + CMS.money(l.purchasePrice, 0) + '(' + l.remainingQty + ')'; }).join(', ') || '—';
          return '<tr><td><strong>' + CMS.esc(b.brand + ' ' + b.partNo) + '</strong><div class="muted" style="font-size:11px">' + CMS.esc(b.type || '') + '</div></td>' +
            '<td><span class="badge">' + CMS.esc(b.condition) + '</span></td><td>' + CMS.esc(b.rackLocation || '—') + '</td>' +
            '<td class="mono" style="font-size:11.5px">' + CMS.esc(lotsSummary) + '</td>' +
            '<td class="text-right"><strong>' + computeTotalQty(b) + '</strong></td>' +
            '<td class="text-right">₹' + CMS.money(b.sellingPrice) + '</td>' +
            '<td class="text-right"><div style="display:inline-flex;gap:4px">' +
              '<button type="button" class="btn btn-sm br-adj" data-k="' + CMS.esc(b.key) + '" data-d="1">+1</button>' +
              '<button type="button" class="btn btn-sm br-adj" data-k="' + CMS.esc(b.key) + '" data-d="-1">-1</button>' +
              '<button type="button" class="btn btn-sm br-lbl" data-k="' + CMS.esc(b.key) + '">QR</button>' +
            '</div></td></tr>';
        }).join('') : '<tr><td colspan="7" class="text-center muted">No bearing lots added yet.</td></tr>') +
        '</tbody></table></div></div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:8px">Recent Stock Movements</div>' +
        '<div class="alerts-list">' + (hist.length ? hist.map(function (h) {
          return '<div class="alert-row"><span><strong>' + CMS.esc(h.type) + '</strong> • ' + CMS.esc(h.brand + ' ' + h.partNo) + ' <small class="muted">(' + CMS.esc(h.ref || '') + ')</small></span><strong>' + (h.deltaQty > 0 ? '+' : '') + h.deltaQty + '</strong></div>';
        }).join('') : '<div class="muted">No stock movements logged yet.</div>') + '</div></div>';

    if ($('expBearingCsvBtn')) $('expBearingCsvBtn').addEventListener('click', exportBearingsCsv);
    if ($('brAddLotBtn')) {
      $('brAddLotBtn').addEventListener('click', function () {
        var partNo = ($('brPartNo').value || '').trim();
        if (!partNo) { CMS.showToast('Part number is required', 'error'); return; }
        var dims = ($('brDims').value || '').split(/[xX*]/);
        addLotToBearing({
          brand: $('brBrand').value, partNo: partNo, condition: $('brCond').value,
          rackLocation: $('brRack').value.trim(), type: $('brType').value.trim(),
          bore: (dims[0] || '').trim(), od: (dims[1] || '').trim(), width: (dims[2] || '').trim(),
          qty: Number($('brQty').value) || 0, purchasePrice: Number($('brCost').value) || 0,
          sellingPrice: Number($('brSell').value) || 0, hsn: $('brHsn').value.trim(), supplier: $('brSup').value.trim()
        });
        CMS.showToast('Bearing lot saved');
        renderInventorySection();
      });
    }
    panel.querySelectorAll('.br-adj').forEach(function (b) {
      b.addEventListener('click', function () {
        adjustBearingStock(b.dataset.k, Number(b.dataset.d), 'Quick UI adjustment');
        renderInventorySection();
      });
    });
    panel.querySelectorAll('.br-lbl').forEach(function (b) {
      b.addEventListener('click', function () { openLabelModal(b.dataset.k); });
    });
  }

  function renderSuppliersSection() {
    var host = $('viewSuppliers');
    if (!host) return;
    var sups = Object.values(ledger.getSuppliers());
    var panel = document.getElementById('suppliersProPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'suppliersProPanel';
      host.appendChild(panel);
    }
    panel.innerHTML =
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Add / Update Supplier Profile</div>' +
        '<div class="grid-4" style="margin-bottom:10px">' +
          '<div class="field"><label>Name *</label><input id="supName" type="text" placeholder="Supplier name"></div>' +
          '<div class="field"><label>Mobile</label><input id="supMob" type="tel"></div>' +
          '<div class="field"><label>GSTIN</label><input id="supGst" type="text" style="text-transform:uppercase"></div>' +
          '<div class="field"><label>Credit Limit ₹</label><input id="supLim" type="number" min="0" value="0"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="supSaveBtn">Save Supplier</button>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Suppliers &amp; Outstanding (' + sups.length + ')</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Supplier</th><th>GSTIN</th><th>Mobile</th><th class="text-right">Outstanding</th><th class="text-right">Pay</th></tr></thead><tbody>' +
        (sups.length ? sups.map(function (s) {
          return '<tr><td><strong>' + CMS.esc(s.name) + '</strong></td><td class="mono">' + CMS.esc(s.gstin || '—') + '</td><td>' + CMS.esc(s.mobile || '—') + '</td>' +
            '<td class="text-right" style="color:var(--danger)"><strong>₹' + CMS.money(s.outstanding) + '</strong></td>' +
            '<td class="text-right"><button type="button" class="btn btn-sm btn-primary sup-pay" data-k="' + CMS.esc(s.key) + '">Record Pay</button></td></tr>';
        }).join('') : '<tr><td colspan="5" class="text-center muted">No suppliers yet.</td></tr>') +
        '</tbody></table></div></div>';
    if ($('supSaveBtn')) {
      $('supSaveBtn').addEventListener('click', function () {
        var name = ($('supName').value || '').trim();
        if (!name) { CMS.showToast('Supplier name required', 'error'); return; }
        var map = ledger.getSuppliers();
        var k = name.toUpperCase();
        map[k] = Object.assign({ key: k, outstanding: 0 }, map[k] || {}, {
          name: name, businessName: name, mobile: $('supMob').value.trim(),
          gstin: ($('supGst').value || '').trim().toUpperCase(), creditLimit: Number($('supLim').value) || 0
        });
        ledger.saveSuppliers(map);
        CMS.showToast('Supplier saved');
        renderSuppliersSection();
      });
    }
    panel.querySelectorAll('.sup-pay').forEach(function (b) {
      b.addEventListener('click', function () {
        var sup = ledger.getSuppliers()[b.dataset.k];
        if (!sup) return;
        var body = '<div class="field" style="margin-bottom:10px"><label>Supplier</label><input type="text" value="' + CMS.esc(sup.name) + '" disabled></div>' +
          '<div class="field"><label>Payment Amount (₹) — Outstanding: ₹' + CMS.money(sup.outstanding) + '</label><input id="supPayAmtInp" type="number" min="0.01" step="0.01" value="' + CMS.esc(sup.outstanding > 0 ? sup.outstanding : '') + '" placeholder="Enter amount"></div>';
        var foot = '<button type="button" class="btn" data-close-modal="genericModal">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="supPayConfirmBtn">Record Payment</button>';
        CMS.openGenericModal('Record Supplier Payment', body, foot, 'modal-sm');
        $('supPayConfirmBtn').addEventListener('click', function () {
          var amt = Number(($('supPayAmtInp') && $('supPayAmtInp').value) || 0);
          if (!Number.isFinite(amt) || amt <= 0) { CMS.showToast('Enter a valid positive amount', 'error'); return; }
          recordSupplierPayment(b.dataset.k, amt);
          CMS.closeModal('genericModal');
          CMS.showToast('Supplier payment recorded');
          renderSuppliersSection();
        });
      });
    });
  }

  function renderPurchasesSection() {
    var host = $('viewPurchases');
    if (!host) return;
    var list = ledger.getPurchases();
    var panel = document.getElementById('purchasesProPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'purchasesProPanel';
      host.appendChild(panel);
    }
    panel.innerHTML =
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Record Purchase / Purchase Return</div>' +
        '<div class="grid-4" style="margin-bottom:10px">' +
          '<div class="field"><label>Supplier *</label><input id="purSup" type="text"></div>' +
          '<div class="field"><label>Brand</label><input id="purBrand" type="text" value="SKF"></div>' +
          '<div class="field"><label>Part Number</label><input id="purPart" type="text" placeholder="6205-2Z"></div>' +
          '<div class="field"><label>Qty</label><input id="purQty" type="number" min="1" value="1"></div>' +
        '</div>' +
        '<div class="grid-4" style="margin-bottom:10px">' +
          '<div class="field"><label>Subtotal ₹</label><input id="purSub" type="number" min="0" step="0.01" value="0"></div>' +
          '<div class="field"><label>GST %</label><input id="purGst" type="number" min="0" value="18"></div>' +
          '<div class="field"><label>Paid ₹</label><input id="purPaid" type="number" min="0" step="0.01" value="0"></div>' +
          '<div class="field"><label>Type</label><select id="purType"><option value="buy">Purchase Invoice</option><option value="return">Purchase Return</option></select></div>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="purSaveBtn">Save Purchase Entry</button>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Purchase History (' + list.length + ')</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Date</th><th>Supplier</th><th>Part</th><th class="text-right">Total</th></tr></thead><tbody>' +
        (list.length ? list.map(function (p) {
          return '<tr><td class="mono">' + CMS.esc(p.id) + '</td><td>' + CMS.esc(p.date) + '</td><td>' + CMS.esc(p.supplierName) + '</td><td>' + CMS.esc((p.brand || '') + ' ' + (p.partNo || '')) + '</td><td class="text-right">' + (p.isReturn ? '-' : '') + '₹' + CMS.money(p.total) + '</td></tr>';
        }).join('') : '<tr><td colspan="5" class="text-center muted">No purchase entries yet.</td></tr>') +
        '</tbody></table></div></div>';
    if ($('purSaveBtn')) {
      $('purSaveBtn').addEventListener('click', function () {
        try {
          var sub = Number($('purSub').value) || 0;
          var qty = Math.max(1, Number($('purQty').value) || 1);
          recordPurchase({
            supplierName: $('purSup').value.trim(), brand: $('purBrand').value.trim(),
            partNo: $('purPart').value.trim(), qty: qty, subtotal: sub,
            unitCost: sub / qty, gstRate: Number($('purGst').value) || 18,
            paidAmount: Number($('purPaid').value) || 0
          }, $('purType').value === 'return');
          CMS.showToast('Purchase entry recorded');
          renderPurchasesSection();
        } catch (e) { CMS.showToast(e.message || 'Failed', 'error'); }
      });
    }
  }

  function renderExpensesSection() {
    var host = $('viewExpenses');
    if (!host) return;
    var list = ledger.getExpenses();
    var panel = document.getElementById('expensesProPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'expensesProPanel';
      host.appendChild(panel);
    }
    panel.innerHTML =
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Add Operating Expense</div>' +
        '<div class="grid-3" style="margin-bottom:10px">' +
          '<div class="field"><label>Category</label><input id="expCat" type="text" value="Freight & Packing"></div>' +
          '<div class="field"><label>Note</label><input id="expNote" type="text" placeholder="Courier / electricity"></div>' +
          '<div class="field"><label>Amount ₹</label><input id="expAmt" type="number" min="0" step="0.01" value="0"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="expSaveBtn">Save Expense</button>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-title" style="margin-bottom:10px">Expenses (' + list.length + ')</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Date</th><th>Category</th><th>Note</th><th class="text-right">Amount</th></tr></thead><tbody>' +
        (list.length ? list.map(function (e) {
          return '<tr><td class="mono">' + CMS.esc(e.id) + '</td><td>' + CMS.esc(e.date) + '</td><td>' + CMS.esc(e.category) + '</td><td>' + CMS.esc(e.note || '') + '</td><td class="text-right">₹' + CMS.money(e.amount) + '</td></tr>';
        }).join('') : '<tr><td colspan="5" class="text-center muted">No expenses recorded.</td></tr>') +
        '</tbody></table></div></div>';
    if ($('expSaveBtn')) {
      $('expSaveBtn').addEventListener('click', function () {
        recordExpense({ category: $('expCat').value.trim(), note: $('expNote').value.trim(), amount: Number($('expAmt').value) || 0 });
        CMS.showToast('Expense recorded');
        renderExpensesSection();
      });
    }
  }

  // Keep Dashboard profit card synced with accounting P&L when available
  var prevDash = CMS.refreshDashboard;
  CMS.refreshDashboard = function () {
    if (prevDash) prevDash();
    var row = document.getElementById('dashSaasSummaryRow');
    if (!row || row.children.length < 3) return;
    if (CMS.accounting && CMS.accounting.computeProfitAndLoss) {
      var pl = CMS.accounting.computeProfitAndLoss(0, 0);
      row.children[2].innerHTML = '<div class="kpi-label">Est. Net Profit</div><div class="kpi-value">₹' + CMS.money(pl.netProfit, 0) + '</div><div class="kpi-sub">Pur ₹' + CMS.money(pl.purchaseCost, 0) + ' • Exp ₹' + CMS.money(pl.operatingExpenses, 0) + '</div>';
    }
  };

  var prevSwitch = CMS.switchView;
  CMS.switchView = function (view) {
    if (prevSwitch) prevSwitch(view);
    if (view === 'inventory') renderInventorySection();
    if (view === 'suppliers') renderSuppliersSection();
    if (view === 'purchases') renderPurchasesSection();
    if (view === 'expenses') renderExpensesSection();
  };

  document.addEventListener('DOMContentLoaded', function () {
    var cmdInp = $('cmdSearchInput');
    if (cmdInp) {
      cmdInp.addEventListener('input', function () {
        var hits = globalSearch(cmdInp.value).filter(function (h) { return h.type !== 'Invoice' && h.type !== 'Quotation'; });
        var host = $('cmdResultsHost');
        if (!host) return;
        var prev = document.getElementById('cmdGlobalSuiteResults');
        if (prev) prev.remove();
        if (!hits.length) return;
        var sec = document.createElement('div');
        sec.id = 'cmdGlobalSuiteResults';
        sec.innerHTML = '<div class="cmd-group">Bearings, Customers, Suppliers &amp; Purchases</div>' +
          hits.slice(0, 8).map(function (h, i) {
            return '<div class="cmd-row" data-gidx="' + i + '"><span><strong>' + CMS.esc(h.type) + ':</strong> ' + CMS.esc(h.title) + '</span><small class="muted">' + CMS.esc(h.sub) + '</small></div>';
          }).join('');
        host.appendChild(sec);
        sec.querySelectorAll('[data-gidx]').forEach(function (el) {
          el.addEventListener('click', function () {
            var hit = hits[Number(el.dataset.gidx)];
            if (!hit) return;
            CMS.closeModal('cmdPaletteModal');
            if (hit.type === 'Bearing') CMS.switchView('inventory');
            else if (hit.type === 'Customer') CMS.switchView('customers');
            else if (hit.type === 'Supplier') CMS.switchView('suppliers');
            else if (hit.type === 'Purchase') CMS.switchView('purchases');
          });
        });
      });
    }
  });

  CMS.bearingSuite = {
    ledger: ledger,
    addLotToBearing: addLotToBearing,
    consumeStockForSale: consumeStockForSale,
    reverseStockForSale: reverseStockForSale,
    adjustBearingStock: adjustBearingStock,
    recordPurchase: recordPurchase,
    recordSupplierPayment: recordSupplierPayment,
    recordExpense: recordExpense,
    globalSearch: globalSearch,
    exportBearingsCsv: exportBearingsCsv,
    refreshViews: function () {
      if (typeof document === 'undefined') return;
      try { renderInventorySection(); } catch (e) {}
      try { renderSuppliersSection(); } catch (e) {}
      try { renderPurchasesSection(); } catch (e) {}
      try { renderExpensesSection(); } catch (e) {}
    }
  };
})();
