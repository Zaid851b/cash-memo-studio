# TEST_REPORT.md — Cash Memo Studio v35.4

## Environment & Honest Disclosure
- **Executed Automated Verification Environment:** Python 3.10.16 (`lxml`, `re`, `json`, `hashlib`, lexical JS scanner, independent math engine).
- **Unavailable in This Sandbox (Disclosed Honestly):**
  - `node` / headless `chromium` browser binaries are not installed in this container, so live DOM rendering, real Google OAuth sign-in, live `html2canvas` canvas PNG capture, physical 80mm thermal printer output, and real Android touch/virtual-keyboard tests could not be executed headlessly here.
  - All 16 static, structural, DOM cross-reference, JS lexical balance, independent GST/Khata math, Drive sync conflict/write-order, license SHA-256, and security checks **were actually executed** and passed 100%.

---

## Executed Automated Test Results (16 / 16 Passed)

| # | Test Suite | Status | Verified Result |
|---|------------|--------|-----------------|
| 1 | Relative Links & Assets (`index.html`) | **PASS** | 17 local `href`/`src` references verified, 0 missing |
| 2 | Legal Page Links (`privacy.html`) | **PASS** | 2 local links verified, 0 missing |
| 3 | Legal Page Links (`terms.html`) | **PASS** | 2 local links verified, 0 missing |
| 4 | PWA Manifest & Icon (`manifest.json`) | **PASS** | Valid JSON, `standalone` mode, `./logo.svg` exists |
| 5 | Service Worker Cache List (`sw.js`) | **PASS** | All 19 cached local asset paths verified |
| 6 | Duplicate HTML ID Check (`index.html`) | **PASS** | 210 IDs scanned, 0 duplicates |
| 7 | JS ↔ HTML DOM ID Cross-Reference | **PASS** | All 228 `$('...')` references exist in HTML or dynamic modals |
| 8 | JavaScript Lexical & Bracket Balance | **PASS** | All 11 JS files (`store.js` .. `sw.js`) balanced strings, comments, regexes & braces |
| 9 | Independent GST & Totals Math (5 cases) | **PASS** | Intra-state 18% CGST/SGST (`20827`), Inter-state 18% IGST (`14160`), 5% Round-Off (`+0.04` -> `1049`), Clamped Discount (`0`), Cash Memo (`6370`) exact |
| 10 | Indian GSTIN Validation Rules | **PASS** | Valid 15-char GSTINs accepted; invalid 14th char / malformed strings rejected |
| 11 | Khata Accounting & Quotation Exclusion | **PASS** | Sales=`41357`, Received=`24827`, Due=`16530`; Quotation (`99999`) excluded in `khata.js` & `app.js` |
| 12 | Monthly Chart Chronological Ordering | **PASS** | Verified ascending timestamp sort before `.slice(-6)` |
| 13 | Google Drive Write-Before-Clear & Merge | **PASS** | `PUT` (pos 13700) strictly precedes trailing-row `:clear` (pos 14207); open-ended `A2:I` range, timestamp & tombstone merge verified |
| 14 | License SHA-256 & Seller Compatibility | **PASS** | 250-round stretched SHA-256 verified (`CMS-AB12CD` -> `PRO-6D22-9380`); seller UPI & WhatsApp preserved |
| 15 | Backward-Compatible `localStorage` Keys | **PASS** | All 15 existing `cashMemoStudio_*` keys preserved without breaking migrations |
| 16 | Security Hardening | **PASS** | CSV formula sanitization, strict image data-URL allowlist, and prototype-pollution guards verified |

---

## Manual Verification Checklist (Recommended After GitHub Pages Deployment)
Because live browser APIs and external Google OAuth require a real browser on your GitHub Pages domain:
1. Open on Android Chrome (360px+ portrait & landscape) and Desktop Chrome; verify zero horizontal scroll and crisp 5-icon mobile bottom action bar.
2. Create a Cash Memo, GST Invoice (15+ items for multi-page), and Quotation; verify Quotation does **not** inflate Dashboard/Khata totals.
3. Connect Google Drive, edit a bill on two devices, tap Sync, and confirm newer timestamps win without duplicates.
4. Test **HD PNG Export**, **Print / PDF**, and **80mm Thermal POS** (including with browser popup blocker enabled).
5. Export a **JSON Backup** in Settings, clear bills, and **Import JSON** to confirm full restoration.
