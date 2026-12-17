# CHANGELOG.md — Cash Memo Studio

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
