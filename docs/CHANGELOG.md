# Changelog — Cash Memo Studio

## v36.2 — Indian FY Document Series, Silent Drive Auto-Reconnect, Mode-Wise Branding & Full Firm Isolation (2026-12-18)
### Added & Improved
- **Complete Per-Firm & Per-Mode Document Numbering Control (`store.js`, `editor.js`, `settings.js`, `index.html`):**
  - Independent numbering series for **Cash Memo**, **GST Invoice**, and **Quotation** inside each firm (`profile.docNumbering.modes`).
  - Full **Indian Financial Year (April–March)** format support: `fy_short` (`26-27`), `fy_long` (`2026-27`), `cal_year` (`2026`), or `none` (custom prefix only).
  - User-controlled **Prefix**, **Separator** (`-`, `/`, `_`, or none), **Next Sequence Number**, **Digit Zero-Padding** (`1`–`5`), **Reset Counter to 1 (New FY)** button, live next-number preview, and a quick `Series ⚙` button directly inside the Bill Editor.
  - Strict current-series base matching ensures old Financial Year bills never corrupt or hijack a new FY sequence, editing older bills never regresses the counter, and discarded drafts never waste numbers.
- **Silent Google Drive Auto-Reconnect (`drive-auto-reconnect.js`, `drive-sync.js`, `app.js`, `settings.js`, `khata.js`):**
  - Added dedicated `drive-auto-reconnect.js` module for automatic background session hydration on app startup, network reconnect (`online`), tab focus (`visibilitychange`), and firm switch (`onFirmSwitch`).
  - Proactive pre-expiry silent token refresh (5 minutes before 1-hour OAuth expiry) + transparent HTTP `401` silent retry inside `apiFetch()`.
  - Removed forced `prompt: 'consent'` from Topbar Sync, Khata Sync, and Settings Sync Now so connected users never face repeated account choosers or login prompts.
- **Independent Mode-Wise Logo, QR & Signature Controls (`store.js`, `settings.js`, `editor.js`, `thermal.js`, `index.html`):**
  - Added `cms_firm_<firmId>__modeBranding` with a 3-mode switcher (**Cash Memo | GST Invoice | Quotation**) under **Settings → Logo, QR & Signature**.
  - Independently toggle Show/Hide and upload separate **Business Logo**, **Payment QR / UPI ID / Custom QR**, and **Authorized Signature** for each mode, per firm, with optional 1-click "Apply to All 3 Modes".
- **100% Per-Firm Settings Isolation (`store.js`, `app.js`, `drive-sync.js`):**
  - Isolated per-firm `modeBranding`, `docNumbering.modes`, `theme` (Light/Dark), and `driveToken` alongside existing firm-scoped bills, parties, catalog, GST/Bank config, designer theme, and Drive sheet metadata—including full JSON backup & restore support.
- **Cache & Version Bump (`index.html`, `store.js`, `sw.js`):**
  - Bumped asset query params to `?v=36.2`, `BUILD_VERSION` to `CMS-BUILD-2026.12.18.02-V36.2-MULTIFIRM`, and Service Worker cache to `cms-studio-v36.2` (including `drive-auto-reconnect.js`).

---

## v36.1 — Mobile Header Concept 4, Sequence Engine, Draft Mode & Edit Banner Fix (2026-12-18)
### Improved & Fixed
- **Mobile Header Redesign — Concept 4 (`index.html`, `app-shell.css`, `app.js`, `invoice-sheets.css`):**
  - Restored a clean, uncluttered mobile topbar (`<= 960px`) with full visible screen title on the left and Search, Sync, Theme, and `+ New Bill` on the right.
  - Moved the mobile Firm Switcher into a sleek, full-width **Active Firm Strip** (`#mobileFirmStrip`) directly below `<header class="topbar">` with an emerald active dot, full untruncated Active Firm Name, and `Switch ▾` trigger opening `openFirmSwitcherModal()`.
  - Full Light Mode & Dark Mode support via existing CSS variables; hidden on desktop (`> 960px`) and on print.
- **Document Numbering Sequence Engine (`editor.js`):**
  - Rewrote `getNextDocNo(mode)` to perform a true numeric maximum scan strictly scoped to `CMS.state.activeFirmId` and `docType` (`cash_memo`, `gst`, `quotation`).
  - Respects each firm's `profile.docNumbering` prefixes (`memoPrefix`, `gstPrefix`, `quotePrefix`) and zero-padding width (min 2–3 digits, preserving existing width such as `09 -> 10` and `099 -> 100`).
  - Editing older bills never regresses the next sequence number; cancelled/discarded drafts never waste sequence numbers; collision guard prevents duplicate numbers; switching document modes on a new draft immediately updates `#memoNo`.
- **Draft Mode + Explicit Save / Discard (`index.html`, `app-shell.css`, `editor.js`):**
  - Stopped keystrokes and `renderPreview(true)` from auto-saving incomplete drafts into Khata (`CMS.state.memos`) or triggering Drive sync on every edit.
  - Added lightweight per-firm `sessionStorage` recovery drafts (`cms_draft_v36_1_<firmId>`) so accidental refreshes preserve work without polluting Khata.
  - Added explicit **Save to Khata** / **Update Bill** (`#saveBillBtn`) and **Discard / Cancel** (`#discardBillBtn`) buttons with live status pill (`#editorDraftBadge`).
  - Bills save to Khata (`captureSnapshot(true)`) ONLY on explicit Save/Update or when triggering an output/share action (WhatsApp Share, HD PNG Export, Print / PDF, or 80mm Thermal POS).
  - Updated `flushSave()` so tab/view switches or reloads never silently dump unfinished drafts into Khata.
- **Fixed "Editing Saved Bill" Banner Bug (`store.js`, `editor.js`, `index.html`):**
  - Added explicit `CMS.state.isEditingExisting` flag (default `false`), set to `true` ONLY when explicitly opening a saved bill via `loadBill(memoNo, false)`.
  - Reset to `false` inside `startNewBill()`, `onFirmSwitch()`, `discardDraft()`, and `loadBill(memoNo, true)` (Repeat/Clone).
  - `#editModeBanner` now appears ONLY when `CMS.state.isEditingExisting && CMS.state.activeSavedKey` is true, showing `Editing Saved Bill: <memoNo>` with a `Cancel Edit / + New Bill` action.
- **Cache & Version Bump (`index.html`, `store.js`, `sw.js`):**
  - Bumped asset query parameters to `?v=36.1`, `BUILD_VERSION` to `CMS-BUILD-2026.12.18.01-V36.1-MULTIFIRM`, and Service Worker cache to `cms-studio-v36.1`.

---

## v36.0 — Multi-Firm Management System (2026-12-17)
### Added
- **Multi-Firm Core Engine (`store.js`):** Strict `firm_id`-namespaced storage (`cms_firm_<firmId>__*`), firm registry (`cashMemoStudio_FirmsRegistry_v1`), global license persistence (`cashMemoStudio_GlobalLicense_v1`), and full firm CRUD (`createFirm`, `updateFirmMeta`, `deleteFirm`, `setDefaultFirm`, `switchFirm`).
- **Safe v35.5 Migration (`store.js`, `MIGRATION.md`):** Non-destructive, count-verified automatic migration of existing single-firm data into `firm_default_01` preserving document numbers and Google Drive spreadsheet link.
- **Firm Switcher & My Firms UI (`index.html`, `app.js`, `settings.js`, `app-shell.css`):** Clickable Sidebar Brand Header, compact Topbar Active Firm Pill, Switcher Modal, Command Palette (`Ctrl+K`) firm switcher, and **Settings -> My Firms** manager—preserving the exact existing visual design.
- **Per-Firm Business Logo (`settings.js`, `editor.js`, `thermal.js`, `invoice-sheets.css`):** Upload, preview, and remove firm logos rendered on Cash Memo, GST Tax Invoice, Quotation, and 80mm Thermal POS receipts.
- **Independent Document Numbering (`editor.js`, `settings.js`):** Per-firm configurable Cash Memo, GST, and Quotation prefixes and independent sequence generation.
- **Firm-Wise Google Drive Sync (`drive-sync.js`):** Dedicated Google Sheet per new firm, backward-compatible `Cash_Memo_Studio_Database` for migrated primary firm, and `firmId` merge guard.
- **Firm-Wise Backup & Restore (`store.js`, `settings.js`):** Schema-validated firm backups with cross-firm mismatch protection (restore into matching firm or import as new firm).
- **PWA Cache Bump (`sw.js`):** Updated cache version to `cms-studio-v36.0`.

---

# CHANGELOG.md — Cash Memo Studio

## v35.5 (2026-12-17) — Editor QR Lock, Cloud/Backup Layout Fix & GST Designer Styles
- **Minimalist QR Lock Amount in Editor:** Moved `Lock QR Amount` + compact override input directly into the Bill Editor (`Totals & Payment` card), removed it from Settings, and persisted the last-used toggle state (`cashMemoStudio_QrLockPref_v1`) across reloads and new bills.
- **Google Drive & Local Backup Layout Fix:** Rebuilt `#stab_cloud` into two cleanly separated, mobile-responsive cards (Google Drive Cloud Sync + Local JSON Backup & Restore) with zero text/button squeezing on small screens.
- **GST Tax Invoice & Quotation Multi-Style Designer:** Enabled all Live Memo Designer themes, custom colors, 4 header styles (Ribbon, Solid Banner, Minimal Top, Framed Sheet), 3 table styles (Zebra, Full Grid, Clean Lines), 2 total bar styles (Primary Dark, Accent Highlight), watermarks, and QR/Signature/Sub-header toggles directly on GST Tax Invoices and Quotations.

## v35.4 (2026-12-17) — Complete Audit, Bug Fix, Data Protection & Optimization
*UI strictly preserved from v35.3 — engine hardened without redesign.*

### Data Protection & Google Drive Sync
- **Write-Before-Clear Cloud Sync:** `drive-sync.js` now validates and writes replacement rows to Google Sheets *before* clearing any excess trailing rows, preventing cloud data loss on mid-sync errors.
- **Multi-Device Conflict Resolution:** Added serialized sync locking, pull-and-merge before push, parsed timestamp comparison, tombstone reconciliation, and license/clock preservation.
- **Unlimited Rows & Retry:** Removed the 5,000-row read cap (`CashMemos!A2:I`) and added exponential backoff retry for HTTP `429` / `5xx` / network errors.
- **Visible Sync States:** Added `Pending`, `Offline`, and `Sync Error` indicator states on the existing topbar sync pill and settings status label.
- **Local Storage Protection:** Added `QuotaExceededError` notifications, corrupted JSON auto-backup (`*_corrupt_backup`), and `beforeunload` / `visibilitychange` auto-flush.

### Accounting, Khata & GST
- **Quotation Exclusion:** Quotations (`QUO-*`) are now strictly excluded from Dashboard sales, Khata sales, received totals, pending receivables, monthly charts, and party statements.
- **Chronological 6-Month Chart:** Fixed monthly bar chart to always display the latest 6 months in chronological order regardless of table sorting.
- **Unified Receivables Math & Case-Insensitive Parties:** Aligned Party Statement pending balance with Khata/Dashboard rules and unified party name grouping.
- **GST Precision & Validation:** Added 2-decimal rounding for CGST/SGST/IGST, eliminated `-0.00` round-off, added 15-character Indian GSTIN validation, and auto-filled Buyer PAN from GSTIN.
- **Safe CSV Export:** Added `Received` and `Pending Due` columns, formula-injection sanitization, and `URL.revokeObjectURL` cleanup.

### Editor, Printing, Catalog, Backup & PWA
- **Duplicate Invoice Protection & Max-Sequence Numbering:** Prevented silent overwrite of existing invoice numbers and fixed `getNextDocNo()` sequence calculation.
- **Multi-Page GST Invoices & Quotations:** Added automatic A4 pagination for large GST Invoices and Quotations.
- **Thermal 80mm POS:** Added popup-blocker-safe hidden `<iframe>` print fallback, clipboard fallback, and GST/Quotation/Partial payment lines.
- **Catalog & Parties:** Fixed deleted items/parties reappearing on render; added Edit modals and Party Ledger history shortcut.
- **Full JSON Backup & Restore:** Backup now includes GST settings, catalog, parties, designer config, notes, signature, and custom QR with prototype-pollution protection.
- **PWA Offline Support:** Added `sw.js` Service Worker for static app-shell caching while bypassing Google APIs, plus `html2canvas` fallback CDN and exact print color adjustment.
