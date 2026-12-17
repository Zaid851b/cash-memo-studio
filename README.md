# Cash Memo Studio v35.4 — Audited, Repaired & Optimized

A clean, commercial-grade **Cash Memo, GST Tax Invoice, Quotation, Khata Ledger & 80mm Thermal POS** Progressive Web App (PWA) designed for Android mobile and desktop browsers, ready for 1-shot deployment on GitHub Pages.

## Key Capabilities
- **Cash Memo, GST Tax Invoice & Quotation:** Multi-page A4 pagination, automatic sequence numbering, duplicate invoice protection, bulk paste, discount/freight, amount in words, and partial payment tracking.
- **Accurate Indian GST Engine:** Intra-state CGST/SGST and inter-state IGST, 15-character GSTIN validation, automatic state & PAN extraction, HSN/SAC & unit details, and exact round-off.
- **Khata & Accounting:** Party-wise ledger, accurate billed/received/pending calculations (strictly excluding quotations), chronological 6-month sales chart, party statements, WhatsApp reminders, and formula-safe CSV export.
- **Safe Google Drive Sync:** Write-before-clear Sheets sync (`Cash_Memo_Studio_Database`), multi-device timestamp & tombstone conflict resolution, automatic retry on `429`/`5xx`, and clear local/pending/offline/error indicators.
- **Printing & Export:** A4 PDF/Print with exact color fidelity, 3× HD PNG export with fallback CDN, WhatsApp sharing, and popup-blocker-safe 80mm Thermal POS printing.
- **Offline-Ready PWA:** Installable Android/Desktop PWA with `manifest.json` and `sw.js` static shell caching.

## Included Files (Flat 1-Shot Root)
- `index.html`, `privacy.html`, `terms.html`, `manifest.json`, `logo.svg`, `sw.js`
- `design-system.css`, `app-shell.css`, `invoice-sheets.css`
- `store.js`, `license.js`, `drive-sync.js`, `designer.js`, `thermal.js`, `editor.js`, `khata.js`, `catalog.js`, `settings.js`, `app.js`
- Documentation: `README.md`, `BUG_REPORT.md`, `CHANGELOG.md`, `TEST_REPORT.md`

## GitHub Pages Deployment Instructions (1-Shot Upload)
1. Extract `Cash_Memo_Studio_v35.4_Audited_Fixed.zip`.
2. Open your GitHub repository (e.g., `github.com/Zaid851b/cash-memo-studio`).
3. Click **Add file → Upload files**, select **all files** from the extracted folder, and commit directly to `main`.
4. Go to **Settings → Pages**, ensure **Source** is set to `Deploy from a branch` (`main` / `/ (root)`), and save.
5. In **Google Cloud Console → APIs & Services → Credentials**, verify your live GitHub Pages origin (`https://<username>.github.io`) is listed under **Authorized JavaScript origins** for the OAuth 2.0 Client ID.
6. Keep `Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html` offline on your own device—never upload it to GitHub.

## Static Hosting Limitations (Honest Disclosure)
- **Google OAuth:** On static GitHub Pages, access tokens expire after ~1 hour (Google Identity Services Implicit Token flow). Background silent refresh tokens require a backend OAuth server.
- **Client-Side Licensing:** All license checks run in the browser to preserve compatibility with `Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html`. For tamper-proof commercial licensing, migrate validation to a lightweight backend API (e.g., Cloudflare Workers or Supabase Edge Functions).
