# BUG_REPORT.md — Cash Memo Studio v35.3 Audit & Resolution

## Summary
A line-by-line audit of all 19 files in `Cash_Memo_Studio_v35.3_1Shot_Fixed.zip` identified **24 functional, data-integrity, accounting, sync, print/export, and security issues**. Every issue below has been repaired in **v35.4** while strictly preserving the existing v35.3 UI, colors, typography, layout, icons, and backward-compatible `localStorage` keys.

---

## 1. Critical Data Protection & Google Drive Sync (`drive-sync.js`, `store.js`)
1. **Destructive Cloud Clear-Before-Write (`drive-sync.js`)** — *Severity: Critical*
   - *Cause:* `pushData()` executed `CashMemos!A1:I5000:clear` before calling `PUT`. A network drop, token expiry, or API error between the two requests wiped all cloud invoices.
   - *Fix:* Implemented **Write-Before-Clear**. Replacement rows are validated and written via `PUT` first; only leftover trailing rows are cleared afterward.
2. **HTTP 403/404/429/5xx Errors Silently Ignored (`drive-sync.js`)** — *Severity: High*
   - *Cause:* `apiFetch()` only threw on HTTP `401`, ignoring quota limits (`429`) and server failures (`5xx`).
   - *Fix:* Full HTTP status validation, structured error codes (`AUTH_EXPIRED`, `SHEET_MISSING`, `QUOTA_LIMIT`), and automatic exponential backoff retry (up to 2 retries on `429`/`5xx`/network drops).
3. **Silent Auto-Sync Failures & Multi-Device Overwrites (`drive-sync.js`)** — *Severity: High*
   - *Cause:* `pushIfConnected()` pushed directly without pulling/merging first and swallowed errors with `.catch(function () {})`. Concurrent syncs were unserialized, and remote profile pulls unconditionally overwrote newer local profile/license state.
   - *Fix:* Added serialized sync lock/queue (`runSerializedSync`), mandatory pull-and-merge before push using parsed `updatedAt` timestamps and tombstone reconciliation, license/clock preservation on profile merge, and explicit sync dot states (`ok`, `busy`, `warn`, `err`).
4. **5,000-Row Cloud Database Cap (`drive-sync.js`)** — *Severity: Medium*
   - *Cause:* `pullData()` requested `CashMemos!A2:I5000`, silently truncating databases larger than 4,999 records.
   - *Fix:* Switched to open-ended range `CashMemos!A2:I`.
5. **Silent `localStorage` Failures & Corrupted JSON Loss (`store.js`)** — *Severity: High*
   - *Cause:* All `save*()` methods used empty `catch (e) {}` blocks, silently dropping saves on `QuotaExceededError`. Corrupted JSON was discarded without backup.
   - *Fix:* Added `safeSetItem()` with user-facing storage-full toast alerts, `safeJsonParse()` that preserves corrupted raw strings under `<key>_corrupt_backup`, and `beforeunload` / `visibilitychange` auto-flush.

---

## 2. Accounting, Khata & GST (`khata.js`, `app.js`, `editor.js`, `settings.js`)
6. **Quotations Counted as Sales & Receivables (`khata.js`, `app.js`)** — *Severity: Critical*
   - *Cause:* Dashboard KPIs, Khata KPIs, Monthly Chart, Party Dues, and Party Statements included `quotation` (`QUO-*`) documents as actual billed sales and pending receivables.
   - *Fix:* Strictly excluded quotations from all financial totals, charts, party dues, and party statements; added `QUOTE` / `ESTIMATE` badges and hid `Mark Paid` on quotations.
7. **Monthly Sales Chart Not Chronologically Ordered (`khata.js`)** — *Severity: High*
   - *Cause:* `Object.keys(monthsMap).slice(-6)` depended on table sort order (`date_desc`, `amount_desc`, etc.).
   - *Fix:* Parsed each month key to a timestamp, sorted chronologically ascending, and sliced the latest 6 months.
8. **Party Statement Pending Due Mismatch & Case-Sensitive Grouping (`khata.js`)** — *Severity: High*
   - *Cause:* `openPartyStatement()` treated standard (`none`) Cash Memos as 100% unpaid due, contradicting Khata/Dashboard totals. `partyMap` in `render()` was case-sensitive.
   - *Fix:* Unified financial calculation via `computeBillFinancials()` and normalized party keys to uppercase.
9. **CSV Export Formula Injection & Missing Financial Columns (`khata.js`)** — *Severity: Medium*
   - *Cause:* Exported CSV lacked `Received` and `Pending Due` columns, leaked blob URLs, and did not neutralize `=`, `+`, `-`, `@` formula prefixes.
   - *Fix:* Added `Received` and `Pending Due` columns, neutralized spreadsheet formulas via `CMS.sanitizeCsvCell()`, and revoked object URLs.
10. **GST Rounding Precision & GSTIN Validation (`editor.js`, `settings.js`)** — *Severity: Medium*
    - *Cause:* CGST/SGST were unrounded floats, `roundOff` could show `-0.00`, and 15-character GSTINs were not validated or used to auto-fill Buyer PAN.
    - *Fix:* Rounded CGST/SGST/IGST cleanly to 2 decimals via `CMS.round2()`, eliminated `-0.00`, added `CMS.isValidGstin()`, and auto-filled Buyer PAN on GSTIN entry.

---

## 3. Document Editor, Printing & Export (`editor.js`, `thermal.js`, `invoice-sheets.css`, `index.html`)
11. **Duplicate Invoice Silent Overwrite & Numbering Regression (`editor.js`)** — *Severity: High*
    - *Cause:* Typing an existing `memoNo` silently overwrote the saved bill. `getNextDocNo()` sorted by `updatedAt` instead of the highest trailing number.
    - *Fix:* Blocked silent duplicate overwrites with an error toast, and computed next numbers from the maximum trailing sequence across memos and tombstones.
12. **GST Invoices & Quotations Clipped When >12 Items (`editor.js`)** — *Severity: High*
    - *Cause:* Only Cash Memos were paginated; long GST Invoices and Quotations overflowed the fixed `1058px` A4 sheet.
    - *Fix:* Added multi-page pagination to both `renderGstSheet()` and `renderQuotationSheet()` with page counters and carried-forward totals.
13. **Quotation Missing Subtotal/Freight/Discount Breakdown & GST Missing Partial Payment Rows (`editor.js`)** — *Severity: Medium*
    - *Fix:* Added Subtotal, Freight, Discount, and Amount in Words to Quotations, and Received/Balance Due rows to GST Tax Invoices when `paymentStatus === 'partial'`.
14. **Catalog Auto-Fill Skipped Unit Input & Incomplete Bill Restore (`editor.js`)** — *Severity: Medium*
    - *Fix:* Updated `input[data-f="unit"]` on catalog auto-fill; restored `lockQrAmount`, `qrAmountOverride`, and reset `gstBillMeta` cleanly in `loadBill()`.
15. **Thermal 80mm Print Popup-Blocker Fallback Printed Full A4 Page (`thermal.js`)** — *Severity: High*
    - *Cause:* When `window.open()` was blocked, fallback called `window.print()`, printing the A4 invoice instead of 80mm receipt. Also omitted Quotation title, GSTIN, Round-Off, and Partial Payment rows.
    - *Fix:* Added hidden `<iframe>` 80mm print fallback, clipboard fallback, and full GST/Quotation/Partial support.
16. **Missing `html2canvas` Fallback CDN, Null-Blob Guard & Print Color Fidelity (`index.html`, `editor.js`, `invoice-sheets.css`)** — *Severity: Medium*
    - *Fix:* Added jsDelivr fallback CDN for `html2canvas`, guarded against `null` blob in `canvas.toBlob()`, and added `print-color-adjust: exact` in `@media print`.

---

## 4. Catalog, Settings, Designer, PWA & Security
17. **Deleted Catalog Items & Parties Reappeared Immediately (`catalog.js`)** — *Severity: High*
    - *Cause:* `render()` called `enrichFromMemos()` on every render and search keystroke. Also lacked Edit and Party History actions.
    - *Fix:* Removed `enrichFromMemos()` from `render()` (runs on init/demo load only), added Edit modals for products and parties, added Party Ledger shortcut, and cleared stale buyer GST fields when switching parties.
18. **Incomplete JSON Backup & Restore (`settings.js`)** — *Severity: High*
    - *Cause:* Backup only exported `profile` and `memos`, losing GST config, catalog, parties, designer settings, signature, and custom QR.
    - *Fix:* Full backup/restore of all app data with backward compatibility for older backups and prototype-pollution key filtering.
19. **Designer Custom Primary Color Desync (`designer.js`)** — *Severity: Low*
    - *Fix:* Synced `secondaryColor` when selecting a custom primary color and escaped color values.
20. **Missing Service Worker & 360px Sticky Bar Crowding (`sw.js`, `app.js`, `app-shell.css`)** — *Severity: Medium*
    - *Fix:* Added `sw.js` static shell cache (strictly bypassing Google APIs), offline badge awareness, and 360px mobile icon sizing polish.
21. **XSS / Data-URL Hardening (`store.js`, `editor.js`, `settings.js`)** — *Severity: Medium*
    - *Fix:* Validated stored `signature` and `customQr` against strict `data:image/(png|jpeg|jpg|webp|gif);base64,` allowlist before rendering.

---

## 5. Architecture & Security Disclosures (GitHub Pages Static Hosting)
- **Client-Side Licensing (`license.js`):** All license verification runs in browser JavaScript. Existing `Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html` compatibility and seller UPI/WhatsApp settings are 100% preserved. However, client-side licensing can always be bypassed by a technical user with browser DevTools; JavaScript obfuscation is not complete security. Tamper-proof licensing requires a backend verification service (e.g., Cloudflare Workers / Firebase Functions / Supabase Edge Function).
- **Google OAuth on GitHub Pages (`drive-sync.js`):** Static hosting uses Google Identity Services Implicit Token flow (`drive.file` scope). Access tokens expire in ~1 hour; persistent background refresh tokens require a server-side OAuth backend. The OAuth Client ID in `drive-sync.js` is a public client identifier protected by Authorized JavaScript Origins in Google Cloud Console.
