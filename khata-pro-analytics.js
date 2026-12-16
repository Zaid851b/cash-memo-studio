/* ==========================================================================
   CASH MEMO STUDIO — KHATA PRO ANALYTICS, CHARTS & CSV EXPORT (khata-pro-analytics.js)
   ========================================================================== */
(function () {
  'use strict';

  function byId(id) {
    return document.getElementById(id);
  }

  function formatInr(n) {
    return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function getSavedMemosMap() {
    try {
      var raw = JSON.parse(localStorage.getItem('cashMemoStudio_Archive_v3') || '{}');
      return raw && raw.memos ? raw.memos : (raw || {});
    } catch (e) {
      return {};
    }
  }

  function exportLedgerCsv() {
    var memos = Object.values(getSavedMemosMap()).filter(function (m) { return m && m.memoNo; });
    if (!memos.length) {
      alert('Export karne ke liye koi saved memo nahi hai.');
      return;
    }
    var lines = [['Memo No', 'Date', 'Client Name', 'Location', 'Mobile', 'Items Count', 'Status', 'Received', 'Net Total']];
    memos.forEach(function (m) {
      var itemsCount = Array.isArray(m.items) ? m.items.filter(function (x) { return String(x.description || '').trim(); }).length : 0;
      var net = Number(m.netTotal || 0);
      var rec = m.paymentStatus === 'paid' ? net : (m.paymentStatus === 'partial' ? Math.max(0, Number(m.advanceAmount || 0)) : 0);
      var row = [
        m.memoNo,
        m.memoDate || '',
        m.clientName || 'Walk-in',
        m.location || '',
        m.clientMobile || '',
        itemsCount,
        (m.paymentStatus || 'none').toUpperCase(),
        rec.toFixed(2),
        net.toFixed(2)
      ].map(function (cell) {
        return '"' + String(cell).replace(/"/g, '""') + '"';
      });
      lines.push(row);
    });

    var csvContent = '﻿' + lines.map(function (r) { return r.join(','); }).join('
');
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'CashMemo_Khata_Ledger_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderKhataProInsights() {
    var summaryWs = byId('summaryWorkspace');
    var kpiStrip = byId('swKpiStrip');
    if (!summaryWs || !kpiStrip) return;

    // Add CSV export button in top actions if missing
    var topActions = summaryWs.querySelector('.sw-top-actions');
    if (topActions && !byId('swExportCsvBtn')) {
      var csvBtn = document.createElement('button');
      csvBtn.type = 'button';
      csvBtn.id = 'swExportCsvBtn';
      csvBtn.className = 'btn btn-secondary';
      csvBtn.style.cssText = 'width:auto;margin:0;padding:9px 13px;font-weight:800';
      csvBtn.textContent = '📥 Excel CSV';
      csvBtn.addEventListener('click', exportLedgerCsv);
      topActions.insertBefore(csvBtn, topActions.firstChild);
    }

    var banner = byId('khataProBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'khataProBanner';
      banner.className = 'khata-pro-banner';
      kpiStrip.parentNode.insertBefore(banner, kpiStrip.nextSibling);
    }

    var memos = Object.values(getSavedMemosMap()).filter(function (m) { return m && m.memoNo; });
    var monthTotals = {};
    var partyMap = {};

    memos.forEach(function (m) {
      var net = Number(m.netTotal || 0);
      var dStr = String(m.memoDate || '').trim();
      var mMatch = dStr.match(/([A-Za-z]{3})\s+(\d{4})$/);
      var mKey = mMatch ? (mMatch[1] + ' ' + mMatch[2].slice(2)) : 'Recent';
      monthTotals[mKey] = (monthTotals[mKey] || 0) + net;

      var partyName = String(m.clientName || '').trim() || 'Walk-in Client';
      if (!partyMap[partyName]) {
        partyMap[partyName] = { name: partyName, total: 0, due: 0, count: 0 };
      }
      partyMap[partyName].total += net;
      partyMap[partyName].count += 1;
      if (m.paymentStatus === 'unpaid') {
        partyMap[partyName].due += net;
      } else if (m.paymentStatus === 'partial') {
        var adv = Math.max(0, Number(m.advanceAmount || 0));
        if (net > adv) partyMap[partyName].due += (net - adv);
      }
    });

    var monthKeys = Object.keys(monthTotals).slice(-6);
    var maxMonthVal = monthKeys.reduce(function (mx, k) { return Math.max(mx, monthTotals[k]); }, 1);

    var barsHtml = monthKeys.length
      ? monthKeys.map(function (mk) {
          var val = monthTotals[mk];
          var hPct = Math.max(10, Math.round((val / maxMonthVal) * 86));
          return '<div class="kp-bar-col" title="' + mk + ': ₹' + formatInr(val) + '">' +
            '<div style="font-size:9.5px;font-weight:800;color:#475569">₹' + (val >= 1000 ? (val / 1000).toFixed(1) + 'k' : Math.round(val)) + '</div>' +
            '<div class="kp-bar-fill" style="height:' + hPct + '%"></div>' +
            '<div class="kp-bar-lbl">' + mk + '</div>' +
          '</div>';
        }).join('')
      : '<div class="saved-empty" style="width:100%">Bills banate hi monthly sales chart dikhega.</div>';

    var topParties = Object.values(partyMap).sort(function (a, b) {
      return b.due - a.due || b.total - a.total;
    }).slice(0, 6);

    var partiesHtml = topParties.length
      ? topParties.map(function (p) {
          var badge = p.due > 0
            ? '<span style="color:#dc2626;font-weight:800">Due: ₹' + formatInr(p.due) + '</span>'
            : '<span style="color:#16a34a;font-weight:800">Clear • ₹' + formatInr(p.total) + '</span>';
          return '<div class="kp-party-row" data-party="' + p.name.replace(/"/g, '&quot;') + '">' +
            '<div><strong>' + p.name.replace(/</g, '&lt;') + '</strong> <span style="font-size:10.5px;color:#64748b">(' + p.count + ')</span></div>' +
            '<div>' + badge + '</div>' +
          '</div>';
        }).join('')
      : '<div class="saved-empty">No party records yet.</div>';

    banner.innerHTML =
      '<div class="kp-panel">' +
        '<div class="kp-title"><span>📈 Monthly Sales Trend</span><span style="font-size:10.5px;color:#64748b">Last ' + (monthKeys.length || 0) + ' Periods</span></div>' +
        '<div class="kp-bars-wrap">' + barsHtml + '</div>' +
      '</div>' +
      '<div class="kp-panel">' +
        '<div class="kp-title"><span>👥 Party-Wise Khata &amp; Dues</span><span style="font-size:10.5px;color:#64748b">Tap to filter</span></div>' +
        '<div class="kp-party-list">' + partiesHtml + '</div>' +
      '</div>';

    banner.querySelectorAll('.kp-party-row').forEach(function (row) {
      row.addEventListener('click', function () {
        var searchInp = byId('ledgerSearchInput');
        if (searchInp) {
          searchInp.value = row.getAttribute('data-party');
          searchInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });
  }

  function initKhataProAnalytics() {
    var kpiStrip = byId('swKpiStrip');
    if (kpiStrip && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        renderKhataProInsights();
      });
      obs.observe(kpiStrip, { childList: true });
    }
    var navSum = byId('navSummaryBtn');
    if (navSum) {
      navSum.addEventListener('click', function () {
        setTimeout(renderKhataProInsights, 60);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initKhataProAnalytics);
  } else {
    initKhataProAnalytics();
  }
})();
