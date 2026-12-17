# Cash Memo Studio v36.0 — Multi-Firm Edition

Commercial-grade **Multi-Firm Cash Memo, GST Tax Invoice, Quotation, Khata Ledger, Thermal POS & Google Drive Cloud Sync** web application.

## What's New in v36.0 — Multi-Firm Management System
- **Unlimited Firms (One User, Multiple Businesses):** Create, edit, switch, set default startup firm, and safely delete firms from **Settings -> My Firms** or the **Topbar / Sidebar Firm Switcher**.
- **Strict `firm_id` Data Isolation:** Every firm has its own isolated namespace (`cms_firm_<firmId>__*`) for Invoices, Cash Memos, Quotations, Customers, Products, Khata Ledger, Payment Records, Business Logo, Signature, Custom QR, GST/Bank Config, Design Theme, and Document Numbering.
- **Independent Document Numbering:** Firm A and Firm B can each maintain their own prefixes and sequences (`INV-001`, `GST-2026-001`, etc.) with zero conflict.
- **Per-Firm Business Logo:** Upload a separate logo per firm, rendered on Cash Memo, GST Tax Invoice, Quotation, and 80mm Thermal POS receipts.
- **Firm-Wise Google Drive Sync:** The migrated primary firm keeps `Cash_Memo_Studio_Database`; every new firm syncs to its own dedicated Google Sheet (`Cash_Memo_Studio_Firm_<Name>_<Id>`).
- **Firm-Wise Backup & Restore with Mismatch Guard:** Every JSON backup carries its `firmId` and `firmName`. Restoring a backup from Firm A while Firm B is active triggers a guard modal preventing accidental cross-firm mixing.
- **Automatic v35.5 Migration:** Existing single-firm users are automatically migrated into their primary firm with zero data loss.

## GitHub Pages Deployment (1-Shot Upload)
1. Extract `Cash_Memo_Studio_v36_MultiFirm_1Shot.zip`.
2. Upload all files to your GitHub repository root (`main` branch).
3. Enable **Settings -> Pages -> Deploy from `main` / root**.
4. Hard-refresh your live URL; the Service Worker (`sw.js`) automatically upgrades the cache to `cms-studio-v36.0`.

## Architecture Note on Cloud Isolation
Because Cash Memo Studio runs as a static PWA using Google OAuth (`drive.file` scope), multi-firm cloud isolation is enforced by assigning each firm a distinct Google Sheets file ID and validating `firmId` during pull/merge. If multi-user authentication or server-side role-based access control is ever required in the future, a backend database with row-level security (e.g., PostgreSQL / Supabase / Firebase) would be required.
