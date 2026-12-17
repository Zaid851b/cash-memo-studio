# Cash Memo Studio (v35 Reconstructed Edition)

A clean, minimal, mobile-first commercial **Cash Memo, GST Tax Invoice, Quotation, Khata Ledger & 80mm Thermal POS** web application built for GitHub Pages.

## Highlights
- **Single Unified Design System**: Replaces 9 conflicting stylesheets with 3 clean, token-driven CSS files (`design-system.css`, `app-shell.css`, `invoice-sheets.css`).
- **Modular Architecture**: Clean separation of state (`store.js`), licensing (`license.js`), cloud sync (`drive-sync.js`), and workspaces (`editor.js`, `khata.js`, `catalog.js`, `designer.js`, `thermal.js`, `settings.js`, `app.js`).
- **Mobile-First Android UX**: Fixed 5-tab bottom navigation, thumb-friendly 44px+ controls, zero horizontal overflow, bottom sheets, keyboard-aware layout, and Android Back-button history handling.
- **100% Backward Compatible**: Reads and preserves all existing `cashMemoStudio_*` localStorage keys, Google Drive `Cash_Memo_Studio_Database` spreadsheets, and `CMS-XXXXXX` / `PRO-XXXX-XXXX` Buyer ID licensing codes.

## Deployment (GitHub Pages)
1. Upload the contents of `UPLOAD_TO_GITHUB/` (or `PHONE_1_SHOT_FLAT_UPLOAD/` for flat 1-shot phone upload) to your repository root.
2. Enable **Settings → Pages → Deploy from branch (`main` / `root`)**.
3. Never upload `PRIVATE_SELLER_ONLY/` to GitHub.
