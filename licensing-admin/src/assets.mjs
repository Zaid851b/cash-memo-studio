/**
 * Bundled UI assets for the Private Seller Admin Dashboard (Same-Origin BFF).
 *
 * Security invariants:
 * - Zero inline JS or inline CSS (works under strict CSP without 'unsafe-inline').
 * - Zero innerHTML / outerHTML / document.write sinks (DOM API textContent only).
 * - Zero localStorage / sessionStorage / tokens / secrets anywhere in browser code.
 * - All API calls go strictly same-origin to `/api/*` with `X-CMS-Admin-Action: 1`.
 */

export const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <title>Cash Memo Studio — Seller Admin</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="brand-title">Seller License Admin</div>
      <div class="brand-sub" id="ownerIdentity">Verifying owner session…</div>
    </div>
    <div class="topbar-actions">
      <button type="button" class="btn btn-ghost btn-sm" id="refreshAllBtn">Refresh</button>
      <a class="btn btn-ghost btn-sm" href="/cdn-cgi/access/logout">Sign out</a>
    </div>
  </header>

  <main class="container">
    <div id="banner" class="banner" role="status" aria-live="polite" hidden></div>

    <section aria-label="License statistics" class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Total Issued</div>
        <div class="stat-val" id="statTotal">—</div>
      </div>
      <div class="stat-card is-active">
        <div class="stat-label">Active</div>
        <div class="stat-val" id="statActive">—</div>
      </div>
      <div class="stat-card is-revoked">
        <div class="stat-label">Revoked</div>
        <div class="stat-val" id="statRevoked">—</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Legacy Migrated</div>
        <div class="stat-val" id="statLegacy">—</div>
      </div>
    </section>

    <section class="card" aria-labelledby="issueHeading">
      <h2 id="issueHeading">Generate New CMSL License</h2>
      <p class="hint">Confirm the customer's ₹500 UPI payment in your bank app before issuing. Codes are displayed once only.</p>
      <form id="issueForm" autocomplete="off">
        <div class="field">
          <label for="buyerId">Buyer ID</label>
          <input id="buyerId" name="buyerId" placeholder="CMS-ABC234" maxlength="10" autocapitalize="characters" spellcheck="false" required>
        </div>
        <div class="field">
          <label for="paymentRef">Payment Reference / UTR</label>
          <input id="paymentRef" name="paymentRef" placeholder="UTR123456789 or LEGACY-2026-0001" maxlength="48" autocapitalize="characters" spellcheck="false" required>
        </div>
        <div class="row-2">
          <div class="field">
            <label for="amountInr">Amount (INR)</label>
            <input id="amountInr" name="amountInr" type="number" min="1" max="1000000" value="500" inputmode="numeric" required>
          </div>
          <div class="field">
            <label for="customerLabel">Customer Note (optional)</label>
            <input id="customerLabel" name="customerLabel" placeholder="Shop name / city" maxlength="120">
          </div>
        </div>

        <label class="check-row">
          <input id="isLegacyMigration" type="checkbox">
          <span>Owner-only legacy PRO-* migration (no original UTR — use unique ref like <code>LEGACY-2026-0001</code>)</span>
        </label>

        <label class="check-row check-confirm">
          <input id="paymentVerified" type="checkbox" required>
          <span>I personally verified this payment / prior purchase and approve issuing one lifetime license.</span>
        </label>

        <button type="submit" class="btn btn-primary btn-block" id="issueBtn">Generate License Code</button>
      </form>

      <div id="onceBox" class="once-box" hidden>
        <div class="once-head">
          <strong>Generated Credentials — Save &amp; Send Now</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="clearOnceBtn">Clear</button>
        </div>
        <p class="once-warn">For security, plaintext codes are never stored and cannot be viewed again after clearing.</p>
        <div class="code-card">
          <div class="code-label">CMSL License Code</div>
          <div class="code-val" id="onceLicenseCode"></div>
          <button type="button" class="btn btn-primary btn-sm" id="copyLicenseBtn">Copy License Code</button>
        </div>
        <div class="code-card">
          <div class="code-label">Single-Use Recovery Code</div>
          <div class="code-val" id="onceRecoveryCode"></div>
          <button type="button" class="btn btn-secondary btn-sm" id="copyRecoveryBtn">Copy Recovery Code</button>
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="historyHeading">
      <div class="section-head">
        <h2 id="historyHeading">License History</h2>
        <span class="pill-count" id="listCount">0 shown</span>
      </div>

      <form id="filterForm" class="filter-bar" autocomplete="off">
        <input id="searchBuyerId" placeholder="Search Buyer ID (CMS-XXXXXX)" maxlength="10" autocapitalize="characters" spellcheck="false">
        <select id="filterStatus" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="revoked">Revoked</option>
        </select>
        <button type="submit" class="btn btn-secondary">Search</button>
        <button type="button" class="btn btn-ghost" id="clearFilterBtn">Reset</button>
      </form>

      <div id="licenseList" class="license-list" aria-live="polite">
        <div class="empty-state">Loading licenses…</div>
      </div>
    </section>
  </main>

  <div id="detailModal" class="modal-backdrop" hidden>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
      <div class="modal-head">
        <h3 id="detailTitle">License Details</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="closeDetailBtn">Close</button>
      </div>
      <div id="detailBody" class="modal-body"></div>
      <div id="detailActions" class="modal-actions"></div>
      <div class="audit-section">
        <h4>Audit History</h4>
        <div id="auditList" class="audit-list"></div>
      </div>
    </div>
  </div>

  <div id="confirmModal" class="modal-backdrop" hidden>
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
      <div class="modal-head">
        <h3 id="confirmTitle">Confirm Action</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="closeConfirmBtn">Cancel</button>
      </div>
      <div class="modal-body">
        <p id="confirmDesc" class="confirm-desc"></p>
        <div class="field" id="confirmNewBuyerField" hidden>
          <label for="confirmNewBuyerId">New Buyer ID</label>
          <input id="confirmNewBuyerId" placeholder="CMS-NEW123" maxlength="10" autocapitalize="characters" spellcheck="false">
        </div>
        <div class="field">
          <label for="confirmReason">Reason (recorded in audit log)</label>
          <input id="confirmReason" placeholder="Enter explicit reason" maxlength="200">
        </div>
        <label class="check-row check-confirm">
          <input id="confirmCheck" type="checkbox">
          <span id="confirmCheckLabel">I confirm this action.</span>
        </label>
        <div id="confirmErr" class="inline-err" hidden></div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="cancelConfirmBtn">Cancel</button>
        <button type="button" class="btn btn-danger" id="submitConfirmBtn">Confirm</button>
      </div>
    </div>
  </div>

  <script src="/app.js"></script>
</body>
</html>
`;

export const STYLES_CSS = `
:root {
  --bg: #0b1220;
  --surface: #121c2e;
  --surface-2: #19253b;
  --border: #25344f;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --primary: #2563eb;
  --primary-hover: #1d4ed8;
  --ok: #16a34a;
  --ok-bg: rgba(22, 163, 74, 0.16);
  --danger: #dc2626;
  --danger-bg: rgba(220, 38, 38, 0.16);
  --warn: #d97706;
  --warn-bg: rgba(217, 119, 6, 0.16);
  --radius: 14px;
}

* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 15px; line-height: 1.45; }

.topbar {
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 12px 16px;
  background: rgba(11, 18, 32, 0.94);
  border-bottom: 1px solid var(--border);
  backdrop-filter: blur(8px);
}
.brand-title { font-size: 17px; font-weight: 700; letter-spacing: -0.01em; }
.brand-sub { font-size: 12px; color: var(--muted); word-break: break-all; }
.topbar-actions { display: flex; gap: 8px; flex-shrink: 0; }

.container { max-width: 820px; margin: 0 auto; padding: 14px 14px 48px; display: flex; flex-direction: column; gap: 14px; }

.banner { padding: 12px 14px; border-radius: 10px; font-size: 14px; border: 1px solid var(--border); background: var(--surface-2); }
.banner.is-ok { background: var(--ok-bg); border-color: rgba(22,163,74,0.4); color: #86efac; }
.banner.is-err { background: var(--danger-bg); border-color: rgba(220,38,38,0.45); color: #fca5a5; }
.banner.is-info { background: rgba(37,99,235,0.16); border-color: rgba(37,99,235,0.45); color: #bfdbfe; }

.stats-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
@media (min-width: 600px) { .stats-grid { grid-template-columns: repeat(4, 1fr); } }
.stat-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px; }
.stat-label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.stat-val { font-size: 26px; font-weight: 700; margin-top: 4px; }
.stat-card.is-active .stat-val { color: #4ade80; }
.stat-card.is-revoked .stat-val { color: #f87171; }

.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; }
.card h2 { margin: 0 0 6px; font-size: 17px; }
.hint { margin: 0 0 14px; font-size: 13px; color: var(--muted); }
.section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.pill-count { font-size: 12px; color: var(--muted); background: var(--surface-2); padding: 4px 10px; border-radius: 999px; border: 1px solid var(--border); }

.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.field label { font-size: 13px; font-weight: 600; color: #cbd5e1; }
input, select {
  width: 100%; min-height: 44px; padding: 10px 12px;
  border-radius: 10px; border: 1px solid var(--border);
  background: var(--bg); color: var(--text); font-size: 15px;
}
input:focus, select:focus { outline: 2px solid var(--primary); border-color: transparent; }

.row-2 { display: grid; grid-template-columns: 1fr; gap: 0; }
@media (min-width: 560px) { .row-2 { grid-template-columns: 140px 1fr; gap: 12px; } }

.check-row {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 10px 12px; margin-bottom: 10px; border-radius: 10px;
  background: var(--surface-2); border: 1px solid var(--border);
  font-size: 13.5px; cursor: pointer;
}
.check-row input[type="checkbox"] { width: 20px; height: 20px; min-height: 20px; margin-top: 2px; flex-shrink: 0; accent-color: var(--primary); }
.check-confirm { border-color: rgba(217,119,6,0.45); background: var(--warn-bg); }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; color: #fde68a; }

.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 0 16px; border-radius: 10px;
  border: 1px solid transparent; font-size: 14.5px; font-weight: 600;
  cursor: pointer; text-decoration: none; white-space: nowrap;
}
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.btn-sm { min-height: 36px; padding: 0 12px; font-size: 13px; }
.btn-block { width: 100%; }
.btn-primary { background: var(--primary); color: #fff; }
.btn-primary:active { background: var(--primary-hover); }
.btn-secondary { background: var(--surface-2); color: var(--text); border-color: var(--border); }
.btn-ghost { background: transparent; color: #cbd5e1; border-color: var(--border); }
.btn-danger { background: var(--danger); color: #fff; }

.once-box {
  margin-top: 16px; padding: 14px; border-radius: 12px;
  background: rgba(22, 163, 74, 0.1); border: 1px solid rgba(22, 163, 74, 0.5);
}
.once-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.once-warn { margin: 6px 0 12px; font-size: 12.5px; color: #bbf7d0; }
.code-card { background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 8px; }
.code-card:last-child { margin-bottom: 0; }
.code-label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.code-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 19px; font-weight: 700; letter-spacing: 0.04em; color: #f8fafc; word-break: break-all; }

.filter-bar { display: grid; grid-template-columns: 1fr; gap: 8px; margin-bottom: 14px; }
@media (min-width: 600px) { .filter-bar { grid-template-columns: 1fr 150px auto auto; } }

.license-list { display: flex; flex-direction: column; gap: 10px; }
.lic-item {
  background: var(--bg); border: 1px solid var(--border); border-radius: 12px; padding: 12px;
  display: flex; flex-direction: column; gap: 8px;
}
.lic-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.lic-buyer { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; font-size: 15px; }
.badge { padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; text-transform: uppercase; }
.badge-active { background: var(--ok-bg); color: #4ade80; border: 1px solid rgba(22,163,74,0.4); }
.badge-revoked { background: var(--danger-bg); color: #f87171; border: 1px solid rgba(220,38,38,0.4); }
.badge-legacy { background: var(--warn-bg); color: #fbbf24; border: 1px solid rgba(217,119,6,0.4); }
.lic-meta { font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px 14px; }
.lic-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.empty-state { padding: 24px 12px; text-align: center; color: var(--muted); font-size: 14px; }

.modal-backdrop {
  position: fixed; inset: 0; z-index: 50;
  background: rgba(2, 6, 23, 0.78);
  display: flex; align-items: flex-end; justify-content: center;
  padding: 12px;
}
@media (min-width: 640px) { .modal-backdrop { align-items: center; } }
.modal-backdrop[hidden] { display: none; }
.modal {
  width: 100%; max-width: 620px; max-height: 90vh; overflow-y: auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 16px;
}
.modal-sm { max-width: 460px; }
.modal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.modal-head h3 { margin: 0; font-size: 17px; }
.modal-body { display: flex; flex-direction: column; gap: 8px; }
.kv-grid { display: grid; grid-template-columns: 1fr; gap: 8px; }
@media (min-width: 520px) { .kv-grid { grid-template-columns: 1fr 1fr; } }
.kv { background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; }
.kv-k { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.kv-v { font-size: 13.5px; word-break: break-word; margin-top: 2px; }
.modal-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.audit-section { margin-top: 16px; border-top: 1px solid var(--border); padding-top: 12px; }
.audit-section h4 { margin: 0 0 8px; font-size: 14px; color: #cbd5e1; }
.audit-list { display: flex; flex-direction: column; gap: 8px; }
.audit-row { background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; }
.audit-top { display: flex; justify-content: space-between; gap: 8px; font-weight: 600; }
.audit-detail { color: var(--muted); margin-top: 2px; word-break: break-word; }
.confirm-desc { margin: 0 0 8px; font-size: 14px; color: #e2e8f0; }
.inline-err { padding: 9px 10px; border-radius: 8px; background: var(--danger-bg); color: #fca5a5; font-size: 13px; border: 1px solid rgba(220,38,38,0.45); }
`;

export const APP_JS = `
(function () {
  'use strict';

  const BUYER_RE = /^CMS-[A-Z0-9]{6}$/;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const $ = (id) => document.getElementById(id);

  let pendingConfirm = null;
  let currentLicense = null;

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, text, attrs) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'className') node.className = v;
        else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    return node;
  }

  function showBanner(msg, kind) {
    const b = $('banner');
    b.className = 'banner' + (kind ? ' is-' + kind : '');
    b.textContent = msg;
    b.hidden = !msg;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  async function api(path, options) {
    const opts = options || {};
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { 'X-CMS-Admin-Action': '1' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch {}
    if (!res.ok) {
      const msg = data.error || (res.status === 401 ? 'Session expired — please sign in again.' : 'Request failed (HTTP ' + res.status + ')');
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function copyText(val, btn, label) {
    try {
      await navigator.clipboard.writeText(val);
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = orig; }, 1600);
      showBanner(label + ' copied to clipboard.', 'ok');
    } catch {
      showBanner('Copy failed — please select and copy the code manually.', 'err');
    }
  }

  function showOnce(heading, licenseCode, recoveryCode) {
    const box = $('onceBox');
    box.hidden = false;
    $('onceLicenseCode').textContent = licenseCode || '— (unchanged)';
    $('copyLicenseBtn').hidden = !licenseCode;
    $('onceRecoveryCode').textContent = recoveryCode || '—';
    $('copyRecoveryBtn').hidden = !recoveryCode;
    box.querySelector('strong').textContent = heading;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearOnce() {
    $('onceLicenseCode').textContent = '';
    $('onceRecoveryCode').textContent = '';
    $('onceBox').hidden = true;
  }

  async function loadMe() {
    const data = await api('/api/me');
    $('ownerIdentity').textContent = 'Signed in as ' + (data.email || 'owner');
  }

  async function loadStats() {
    const s = await api('/api/stats');
    $('statTotal').textContent = String(s.total ?? 0);
    $('statActive').textContent = String(s.active ?? 0);
    $('statRevoked').textContent = String(s.revoked ?? 0);
    $('statLegacy').textContent = String(s.legacyMigrated ?? 0);
  }

  function renderLicenses(rows) {
    const list = $('licenseList');
    clear(list);
    $('listCount').textContent = rows.length + ' shown';
    if (!rows.length) {
      list.appendChild(el('div', 'No licenses match this filter.', { className: 'empty-state' }));
      return;
    }
    for (const r of rows) {
      const card = el('div', '', { className: 'lic-item' });
      const top = el('div', '', { className: 'lic-top' });
      top.appendChild(el('span', r.buyerId, { className: 'lic-buyer' }));
      const badges = el('div', '', { style: 'display:flex;gap:6px;flex-wrap:wrap;' });
      badges.appendChild(el('span', r.status, { className: 'badge ' + (r.status === 'active' ? 'badge-active' : 'badge-revoked') }));
      if (r.isLegacyMigration) badges.appendChild(el('span', 'legacy', { className: 'badge badge-legacy' }));
      top.appendChild(badges);
      card.appendChild(top);

      const meta = el('div', '', { className: 'lic-meta' });
      meta.appendChild(el('span', 'Code: ' + r.codeMasked));
      meta.appendChild(el('span', 'Ref: ' + r.paymentRef));
      meta.appendChild(el('span', '₹' + r.paymentAmountInr));
      meta.appendChild(el('span', fmtDate(r.createdAt)));
      if (r.customerLabel) meta.appendChild(el('span', r.customerLabel));
      card.appendChild(meta);

      const actions = el('div', '', { className: 'lic-actions' });
      const detBtn = el('button', 'Details & Audit', { type: 'button', className: 'btn btn-secondary btn-sm' });
      detBtn.addEventListener('click', () => openDetail(r.id));
      actions.appendChild(detBtn);
      card.appendChild(actions);

      list.appendChild(card);
    }
  }

  async function loadLicenses() {
    const list = $('licenseList');
    const buyer = $('searchBuyerId').value.trim().toUpperCase();
    const status = $('filterStatus').value;
    if (buyer && !BUYER_RE.test(buyer)) {
      showBanner('Enter a valid Buyer ID (CMS-XXXXXX) to search.', 'err');
      return;
    }
    const qs = new URLSearchParams();
    if (buyer) qs.set('buyerId', buyer);
    if (status) qs.set('status', status);
    qs.set('limit', '100');
    try {
      const data = await api('/api/licenses?' + qs.toString());
      renderLicenses(data.licenses || []);
    } catch (err) {
      clear(list);
      list.appendChild(el('div', err.message, { className: 'empty-state' }));
      showBanner(err.message, 'err');
    }
  }

  function renderKv(label, value) {
    const box = el('div', '', { className: 'kv' });
    box.appendChild(el('div', label, { className: 'kv-k' }));
    box.appendChild(el('div', value !== null && value !== undefined && value !== '' ? value : '—', { className: 'kv-v' }));
    return box;
  }

  async function openDetail(id) {
    if (!UUID_RE.test(id)) return;
    $('detailModal').hidden = false;
    const body = $('detailBody');
    const actions = $('detailActions');
    const auditList = $('auditList');
    clear(body); clear(actions); clear(auditList);
    body.appendChild(el('div', 'Loading license details…', { className: 'empty-state' }));

    try {
      const data = await api('/api/licenses/' + id);
      const r = data.license;
      currentLicense = r;
      clear(body);
      const grid = el('div', '', { className: 'kv-grid' });
      grid.appendChild(renderKv('Status', r.status.toUpperCase() + (r.isLegacyMigration ? ' (LEGACY MIGRATION)' : '')));
      grid.appendChild(renderKv('Buyer ID', r.buyerId));
      grid.appendChild(renderKv('Masked Code', r.codeMasked));
      grid.appendChild(renderKv('Payment Ref', r.paymentRef));
      grid.appendChild(renderKv('Amount', '₹' + r.paymentAmountInr));
      grid.appendChild(renderKv('Key ID', r.keyId));
      grid.appendChild(renderKv('Issued Buyer ID', r.issuedBuyerId));
      grid.appendChild(renderKv('Migrations Used', String(r.migrationCount || 0)));
      grid.appendChild(renderKv('Approved By', r.paymentApprovedBy));
      grid.appendChild(renderKv('Created', fmtDate(r.createdAt)));
      if (r.customerLabel) grid.appendChild(renderKv('Customer Note', r.customerLabel));
      if (r.status === 'revoked') {
        grid.appendChild(renderKv('Revoked At', fmtDate(r.revokedAt)));
        grid.appendChild(renderKv('Revoke Reason', r.revokeReason));
      }
      body.appendChild(grid);

      if (r.status === 'active') {
        const rotBtn = el('button', 'Rotate Recovery Code', { type: 'button', className: 'btn btn-secondary btn-sm' });
        rotBtn.addEventListener('click', () => openConfirm('rotate', r));
        actions.appendChild(rotBtn);

        const migBtn = el('button', 'Migrate Buyer ID', { type: 'button', className: 'btn btn-secondary btn-sm' });
        migBtn.addEventListener('click', () => openConfirm('migrate', r));
        actions.appendChild(migBtn);

        const revBtn = el('button', 'Revoke License', { type: 'button', className: 'btn btn-danger btn-sm' });
        revBtn.addEventListener('click', () => openConfirm('revoke', r));
        actions.appendChild(revBtn);
      }

      const logs = data.auditLog || [];
      if (!logs.length) {
        auditList.appendChild(el('div', 'No audit events recorded.', { className: 'empty-state' }));
      } else {
        for (const a of logs) {
          const row = el('div', '', { className: 'audit-row' });
          const top = el('div', '', { className: 'audit-top' });
          top.appendChild(el('span', a.event_type + ' (' + a.actor + ')'));
          top.appendChild(el('span', fmtDate(a.created_at)));
          row.appendChild(top);
          const detailParts = [];
          if (a.old_buyer_id) detailParts.push('from ' + a.old_buyer_id);
          if (a.new_buyer_id) detailParts.push('to ' + a.new_buyer_id);
          if (a.detail) detailParts.push(a.detail);
          if (detailParts.length) row.appendChild(el('div', detailParts.join(' • '), { className: 'audit-detail' }));
          auditList.appendChild(row);
        }
      }
    } catch (err) {
      clear(body);
      body.appendChild(el('div', err.message, { className: 'inline-err' }));
    }
  }

  function openConfirm(kind, lic) {
    pendingConfirm = { kind, lic };
    $('confirmErr').hidden = true;
    $('confirmReason').value = '';
    $('confirmCheck').checked = false;
    $('confirmNewBuyerId').value = '';
    $('confirmNewBuyerField').hidden = kind !== 'migrate';
    if (kind === 'revoke') {
      $('confirmTitle').textContent = 'Revoke License';
      $('confirmDesc').textContent = 'Immediately revoke ' + lic.codeMasked + ' for ' + lic.buyerId + '. The customer app will be locked on next verification.';
      $('confirmCheckLabel').textContent = 'I confirm revoking this customer license.';
      $('submitConfirmBtn').textContent = 'Revoke License';
      $('submitConfirmBtn').className = 'btn btn-danger';
    } else if (kind === 'rotate') {
      $('confirmTitle').textContent = 'Rotate Recovery Code';
      $('confirmDesc').textContent = 'Invalidate the previous recovery code for ' + lic.buyerId + ' and generate a new single-use recovery code.';
      $('confirmCheckLabel').textContent = 'I confirm rotating the recovery code.';
      $('submitConfirmBtn').textContent = 'Rotate Recovery Code';
      $('submitConfirmBtn').className = 'btn btn-primary';
    } else {
      $('confirmTitle').textContent = 'Migrate Buyer ID';
      $('confirmDesc').textContent = 'Transfer active license ' + lic.codeMasked + ' from ' + lic.buyerId + ' to a new Buyer ID and rotate recovery code.';
      $('confirmCheckLabel').textContent = 'I verified the owner request for this Buyer ID transfer.';
      $('submitConfirmBtn').textContent = 'Migrate License';
      $('submitConfirmBtn').className = 'btn btn-primary';
    }
    $('confirmModal').hidden = false;
  }

  function closeConfirm() {
    pendingConfirm = null;
    $('confirmModal').hidden = true;
  }

  async function submitConfirm() {
    if (!pendingConfirm) return;
    const { kind, lic } = pendingConfirm;
    const reason = $('confirmReason').value.trim();
    const errBox = $('confirmErr');
    errBox.hidden = true;
    if (!reason) {
      errBox.textContent = 'Please enter a reason for the audit log.';
      errBox.hidden = false;
      return;
    }
    if (!$('confirmCheck').checked) {
      errBox.textContent = 'Please check the confirmation box first.';
      errBox.hidden = false;
      return;
    }
    const payload = { reason, confirmed: true };
    let path = '';
    if (kind === 'revoke') path = '/api/licenses/' + lic.id + '/revoke';
    else if (kind === 'rotate') path = '/api/licenses/' + lic.id + '/rotate-recovery';
    else {
      const nb = $('confirmNewBuyerId').value.trim().toUpperCase();
      if (!BUYER_RE.test(nb)) {
        errBox.textContent = 'Enter a valid new Buyer ID (CMS-XXXXXX).';
        errBox.hidden = false;
        return;
      }
      payload.newBuyerId = nb;
      path = '/api/licenses/' + lic.id + '/migrate';
    }

    const btn = $('submitConfirmBtn');
    btn.disabled = true;
    try {
      const out = await api(path, { method: 'POST', body: payload });
      closeConfirm();
      if (kind === 'revoke') {
        showBanner('License revoked for ' + lic.buyerId + '.', 'ok');
      } else {
        showOnce(
          kind === 'rotate' ? 'New Single-Use Recovery Code' : 'Buyer ID Migrated — New Recovery Code',
          '',
          out.oneTimeRecoveryCode
        );
        $('detailModal').hidden = true;
        showBanner('Action completed successfully.', 'ok');
      }
      await Promise.all([loadStats(), loadLicenses()]);
      if (!$('detailModal').hidden && currentLicense) await openDetail(currentLicense.id);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
    }
  }

  $('issueForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const buyerId = $('buyerId').value.trim().toUpperCase();
    const paymentRef = $('paymentRef').value.trim().toUpperCase();
    const paymentAmountInr = Number($('amountInr').value);
    const customerLabel = $('customerLabel').value.trim();
    const isLegacyMigration = $('isLegacyMigration').checked;
    const paymentVerified = $('paymentVerified').checked;

    if (!BUYER_RE.test(buyerId)) {
      showBanner('Invalid Buyer ID format. Expected CMS-XXXXXX.', 'err');
      return;
    }
    if (!paymentVerified) {
      showBanner('Please confirm payment verification before generating a license.', 'err');
      return;
    }
    const btn = $('issueBtn');
    btn.disabled = true;
    showBanner('Generating license securely…', 'info');
    try {
      const out = await api('/api/licenses', {
        method: 'POST',
        body: { buyerId, paymentRef, paymentAmountInr, customerLabel, isLegacyMigration, paymentVerified: true }
      });
      const creds = out.oneTimeCredentials || {};
      showOnce('Generated Credentials — Save & Send Now', creds.licenseCode, creds.recoveryCode);
      $('issueForm').reset();
      $('amountInr').value = '500';
      showBanner('License generated for ' + buyerId + '. Send codes privately to the buyer.', 'ok');
      await Promise.all([loadStats(), loadLicenses()]);
    } catch (err) {
      showBanner(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('copyLicenseBtn').addEventListener('click', () => copyText($('onceLicenseCode').textContent, $('copyLicenseBtn'), 'License code'));
  $('copyRecoveryBtn').addEventListener('click', () => copyText($('onceRecoveryCode').textContent, $('copyRecoveryBtn'), 'Recovery code'));
  $('clearOnceBtn').addEventListener('click', clearOnce);
  $('filterForm').addEventListener('submit', (e) => { e.preventDefault(); loadLicenses(); });
  $('clearFilterBtn').addEventListener('click', () => { $('searchBuyerId').value = ''; $('filterStatus').value = ''; loadLicenses(); });
  $('refreshAllBtn').addEventListener('click', refreshAll);
  $('closeDetailBtn').addEventListener('click', () => { $('detailModal').hidden = true; });
  $('closeConfirmBtn').addEventListener('click', closeConfirm);
  $('cancelConfirmBtn').addEventListener('click', closeConfirm);
  $('submitConfirmBtn').addEventListener('click', submitConfirm);

  async function refreshAll() {
    showBanner('', '');
    try {
      await loadMe();
      await Promise.all([loadStats(), loadLicenses()]);
    } catch (err) {
      showBanner(err.message, 'err');
    }
  }

  refreshAll();
})();
`;
