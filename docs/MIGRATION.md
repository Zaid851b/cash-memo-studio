# Cash Memo Studio v36.0 — Multi-Firm Database Migration Guide

## Overview
Upgrading from **Cash Memo Studio v35.5** (single-firm) to **v36.0** (Multi-Firm Management System) is **100% automatic, non-destructive, and repeatable**.

## How Automatic Migration Works
On first load of `v36.0`, `store.js` checks for `cashMemoStudio_FirmsRegistry_v1`:
1. **Detection:** If the registry does not exist, `store.js` reads all legacy `v35.5` `localStorage` keys (`cashMemoStudio_Archive_v3`, `cashMemoStudio_BusinessProfile_v3`, `cashMemoStudio_GstFullConfig_v2`, `cashMemoStudio_ItemCatalog_v1`, `cashMemoStudio_PartyDirectory_v1`, `cashMemoStudio_OutputMemoDesign_v2`, `cashMemoStudio_Signature_v3`, `cashMemoStudio_CustomQr_v3`, `cashMemoStudio_DriveMeta_v3`, etc.).
2. **Initial Firm Creation:** Creates `firm_default_01` using the existing business profile and marks `isLegacyDefault: true`.
3. **Data Isolation Copy:** Copies all existing invoices, Cash Memos, Quotations, customers, products, Khata records, design settings, signature, custom QR, and document numbers into `cms_firm_firm_default_01__*`, stamping every memo with `firmId: "firm_default_01"`.
4. **License Preservation:** Copies `buyerDeviceId`, `licenseActivated`, `activatedCode`, `trialStartedAt`, and `maxSeenClockMs` into `cashMemoStudio_GlobalLicense_v1` so the user's license remains active across all firms.
5. **Google Drive Backward Compatibility:** Preserves the existing `Cash_Memo_Studio_Database` spreadsheet ID on `firm_default_01` so existing cloud data continues syncing seamlessly. Newly created firms each receive their own dedicated spreadsheet (`Cash_Memo_Studio_Firm_<Name>_<ShortId>`).
6. **Verification & Safety:** Verifies that migrated memo counts match the original archive before setting `cashMemoStudio_MultiFirmMigrated_v1 = "1"`. Legacy keys are **never deleted** during migration.
