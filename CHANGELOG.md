# Changelog — Cash Memo Studio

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
