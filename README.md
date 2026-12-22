# Cash Memo Studio v38.2 — Multi-Firm Billing, GST & Business Suite

Commercial-grade **Multi-Firm Cash Memo, GST Tax Invoice, Quotation, Khata Ledger, Party-Wise Pricing, Bearing Inventory, Thermal POS & Google Drive Cloud Sync** PWA (with **100% offline-bundled** QR & HD PNG export libraries and native PNG app icons).

## Project Structure
```text
cash-memo-studio/
├── index.html                  # App shell & 12 views (GitHub Pages root)
├── manifest.json               # PWA manifest (PNG 192/512 + SVG icons)
├── sw.js                       # Service Worker (cms-studio-v38.2.5)
├── logo.svg                    # Brand vector icon
├── icons/                      # Native PNG icons (192x192, 512x512)
├── lib/                        # Offline-bundled qrcode.min.js & html2canvas.min.js
├── privacy.html / terms.html   # Policy pages
├── css/
│   ├── design-system.css       # Design tokens, dark mode & components
│   ├── app-shell.css           # Sidebar, glass topbar, mobile drawer & layout
│   └── invoice-sheets.css      # Cash Memo, GST Invoice, Quotation & Thermal CSS
├── js/
│   ├── core/                   # Multi-firm store, config, license, PIN lock, Drive sync
│   ├── billing/                # Bill editor, tabbed designer, 80mm thermal POS
│   ├── business/               # Catalog, party pricing, khata, bearing inventory, accounting
│   └── app/                    # Settings, router/dashboard, nav shell, IDB/encrypted backup
└── docs/                       # CHANGELOG, BUG_REPORT, MIGRATION, TEST_REPORT
```

## Key Features
- **Unlimited Firms & Strict Isolation:** `cms_firm_<firmId>__*` local storage namespaces, dedicated Google Sheet per firm, firm-wise backup & restore with mismatch guard.
- **Executive GST Tax Invoice & Quotation Output:** Crisp corporate A4 layout with automatic HSN/SAC tax summary strip, full Live Designer parity (8 presets, 4 header templates, alignment, corner radius, font family & scale slider, table styles, total bar styles, watermark).
- **Clean Mobile & Desktop Navigation:** Desktop grouped sidebar, mobile bottom nav (`Home | Bill | Khata | Catalog | Settings`), and mobile slide-out menu drawer (`☰`) for all 12 modules.
- **Party-Wise Pricing, Bearing Lots & Accounting:** Dedicated `Party-Wise Rates` tab inside Catalog, cost-preserving FIFO bearing lots, supplier/purchase/expense registers, P&L & GST summary, and AES-GCM-256 encrypted backup/restore.

## GitHub Pages Deployment
1. Push `main` branch (root folder) to GitHub.
2. Enable **Settings → Pages → Deploy from `main` / root**.
3. Hard-refresh your live URL; `sw.js` automatically upgrades the cache to `cms-studio-v38.2.5`.

## Architecture Note on Cloud Isolation & PIN Lock
Google Drive sync uses `drive.file` scope with a separate Google Sheets file per firm and `firmId` merge guards. Optional App PIN Lock uses a Cloudflare Worker backend configured via `js/core/config.js` (Worker source is maintained separately).
