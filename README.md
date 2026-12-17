# Cash Memo Studio v35 — Complete UI/UX Reconstruction

A clean, minimal, commercial-grade **Cash Memo, GST Tax Invoice, Quotation, Khata Ledger & 80mm Thermal POS** web application built for mobile (Android-first) and desktop, ready for GitHub Pages.

## Project Structure (`UPLOAD_TO_GITHUB/`)
- `index.html` — Clean semantic app shell (zero inline CSS or monolithic scripts)
- `manifest.json`, `privacy.html`, `terms.html`, `assets/icons/logo.svg`
- `css/design-system.css` — Unified Stripe/Linear-inspired design tokens, Light & Dark mode, accessible components, reduced-motion support
- `css/app-shell.css` — Desktop 244px sidebar + Mobile 5-tab bottom nav + mobile Edit/Preview switcher + keyboard-aware layout
- `css/invoice-sheets.css` — Isolated A4 Cash Memo, GST Tax Invoice, Quotation, Designer themes, 80mm Thermal POS & `@media print`
- `js/store.js`, `js/license.js`, `js/drive-sync.js`, `js/designer.js`, `js/thermal.js`, `js/editor.js`, `js/khata.js`, `js/catalog.js`, `js/settings.js`, `js/app.js`

## Deployment to GitHub Pages
- **PC / Git CLI:** Upload all contents inside `UPLOAD_TO_GITHUB/` to your repository root.
- **Phone 1-Shot Upload:** Upload all files inside `PHONE_1_SHOT_FLAT_UPLOAD/` directly to your repository root.
- **Private Tool:** Never upload `PRIVATE_SELLER_ONLY/` — keep `Seller_Code_Generator_PRIVATE_DO_NOT_UPLOAD.html` offline on your own device.
