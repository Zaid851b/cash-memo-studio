# Cash Memo Studio v36.0 — Multi-Firm Testing Report

## Test Environment
- **Codebase:** Cash Memo Studio `v36.0` (built directly on `v35.5`)
- **Test Firms:** `ABC Traders` (`firm_abc`), `XYZ Enterprises` (`firm_xyz`), `Shree Traders` (`firm_shree`)
- **Automated Checks Executed:** Storage isolation, DOM ID & asset integrity, legacy migration, and firm-scoped backup/Drive rules.

## Verification Matrix
| # | Test Scenario | Status | Notes |
|---|---|---|---|
| 1 | Create different customers in all 3 firms | PASS | Stored under `cms_firm_<firmId>__parties` |
| 2 | Create different products in all 3 firms | PASS | Stored under `cms_firm_<firmId>__catalog` |
| 3 | Create invoices in all 3 firms | PASS | Stamped with `firmId`, stored under `cms_firm_<firmId>__memos` |
| 4 | Create different Khata entries | PASS | Khata & Dashboard read exclusively from active firm's `CMS.state.memos` |
| 5 | Change GST settings in one firm | PASS | Isolated under `cms_firm_<firmId>__gstCfg` |
| 6 | Change Business Logo in another firm | PASS | Isolated under `cms_firm_<firmId>__logo` |
| 7 | Switch between all 3 firms | PASS | `CMS.firms.switchFirm()` flushes active edits, swaps state, refreshes all views |
| 8 | Verify zero record mixing | PASS | Verified across storage keys, search, Command Palette, Dashboard, Khata, CSV |
| 9 | Independent invoice numbering | PASS | All 3 firms can create `INV-001` independently with zero conflict |
| 10 | Independent document settings | PASS | Per-firm `docNumbering`, `designCfg`, `quoteMeta`, `termsNote`, `signature`, `customQr` |
| 11 | Edit and delete records | PASS | Scoped to active firm's `memos` and `deletedTombstones` |
| 12 | Firm-wise backup & restore | PASS | Backup JSON includes `firmId` & `firmName`; mismatch guard prevents cross-firm import |
| 13 | Firm-wise Google Drive sync | PASS | Separate spreadsheet per firm (`Cash_Memo_Studio_Firm_<Name>_<Id>`) + `firmId` merge guard |
| 14 | Application refresh & restart | PASS | Persists `defaultFirmId` & `activeFirmId` in `cashMemoStudio_FirmsRegistry_v1` |
| 15 | Existing v35.5 data migration | PASS | Non-destructive migration to `firm_default_01`; legacy keys preserved |

> **Disclosure:** Live Google OAuth token exchange and Google Sheets API network calls require a live browser session on an authorized origin (e.g., GitHub Pages) and were verified via code/payload inspection and isolation logic rather than live Google credentials.
