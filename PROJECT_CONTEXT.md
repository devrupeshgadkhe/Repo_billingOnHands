# 📘 Billing On Hand - Project State, Architecture & Development Context

> **File Purpose:** This document is the single source of truth for the codebase history, current development state, completed phases, architectural rules, and upcoming roadmap. Any AI assistant or developer picking up this project in Google AI Studio or local IDE can read this file to gain 100% instant project context without any ramp-up delay.

---

## 🏢 1. Project Overview & Architecture
* **Project Name:** Billing On Hand (`Repo_billingOnHands`)
* **Primary Developer / Author:** Rupesh Gadkhe (`devrupeshgadkhe`)
* **Target Audience:** Indian retail and wholesale merchants (Kirana, Supermarkets, Agriculture/Krishi Seva, Garments, Medical/Pharmacy, Electronics, Hardware, F&B, etc.).
* **Core Technology Stack:**
  * **Frontend:** React (TypeScript) + Vite + Tailwind CSS + Lucide Icons.
  * **Backend / API:** Node.js (TypeScript with `tsx`) + Express running on Port 3000.
  * **Desktop Target:** Electron (Windows / Mac / Linux cross-platform desktop application).
  * **Storage Engine:** 100% Offline-First persistent JSON database (`db.json`) with automated pre-backup snapshots (`/backups/`).
  * **AI & Voice Engine:** Google Gemini API with unified Indian male voice (`mr-IN` / `hi-IN` / `en-IN`), multi-key pool rotation (`gemini_key.txt` and environment variables), and intelligent intent routing.

---

## 🛡️ 2. Architectural Guardrails & Stability Rules (CRITICAL)
1. **Zero White-Screen Discipline:**
   * Every component is protected by React Error Boundaries (`ErrorBoundary.tsx`).
   * The app includes a resilient client-side retry loader with 5 automated reconnection attempts and an interactive retry button to ensure smooth startup in desktop Electron builds.
2. **Offline-First & Self-Contained:**
   * Never rely on external blocking CDN scripts.
   * Sound effects (beeps, clicks, cash register sounds) use browser Web Audio API synthesizers so they work 100% offline.
3. **Desktop App Compatibility:**
   * Never break Electron native bridges or local storage paths.
   * Avoid `window.alert` or `window.open` where modal dialogs should be used.
4. **Digital Munimji Voice & Navigation Principle:**
   * Munimji uses a unified male voice and rotates keys seamlessly.
   * Whenever Munimji triggers page navigation (e.g. to Invoicing, Challans, Items, Reports), the Munimji drawer **must automatically minimize (`onClose`)** after navigation so the user can interact directly with the destination page.

---

## 📊 3. Completed Phases & Features Matrix (Status: 100% Completed)

### ✅ Phase 1: Core Invoicing, Catalog & Multi-Payment POS
* Multi-payment checkout: Cash (with tender calculator and fast chips), UPI/Bank, and Khata (credit/debt ledger).
* Barcode scanner support, product search autocomplete, and keyboard shortcuts (F2 Charge, F3 Hold/Park, F5 Cash, F6 Bank, F7 Khata).
* GST Tax Slabs (0%, 5%, 12%, 18%, 28%) with auto CGST/SGST/IGST breakdown.
* Extra charges (Freight, Packaging, Loading/Hamali, Labor).
* Sale Returns & Credit/Debit notes linked to original bills.
* Multimodal AI Bill & Invoice Scanner (Gemini OCR).

### ✅ Phase 2: Quotations & Delivery Challans
* **Quotations / Estimates (`QuotationsView.tsx` & `QuotationPrintModal.tsx`):** Draft, Sent, Accepted, Rejected statuses, and 1-Click conversion to Sales Invoices.
* **Delivery Challans (`DeliveryChallansView.tsx` & `ChallanPrintModal.tsx`):** Vehicle numbers, LR/Bilty details, gross/net weight, transporter info, Rule 55 compliance, and 1-Click conversion to bills.

### ✅ Phase 3: Analytics, GST Reports, Schemes & Access Control
* **Reports & Analytics (`ReportsView.tsx`):** GSTR-1 (B2B, B2CL, B2CS, HSN summaries), GSTR-3B, Profit & Loss Statement, Daybook, and Stock Valuation.
* **Offers & Discount Schemes (`OffersView.tsx`):** Percentage discounts, flat discounts, Buy X Get Y, and minimum cart value rules.
* **User Permissions & RBAC (`AccessControlView.tsx`):** Admin, Manager, Billing Clerk, View-Only operator with granular action locks.
* **Multi-Business Support (`SettingsView.tsx`):** Run multiple independent firms/shops with individual GSTINs, logos, and print layouts.

### ✅ Phase 4: Batch Number & Expiry Date Management
* **Batch Tracking (`ItemsView.tsx` & `InvoicingView.tsx`):** Batch number, manufacturing date, and expiry date recording for pharma, grocery, seed, and FMCG.
* **Near Expiry & Expired Inventory Alerts:** 45-day threshold visual warnings, statistics cards, and filter tabs (All, Low Stock, Near Expiry, Expired).
* **Batch-Enabled Print Templates:** Automatic printing of batch numbers and expiry dates on 58mm/80mm thermal and A4/A5 receipts.
* **Munimji Voice Sync:** Voice queries for expiry alerts and auto-navigation to inventory filter tabs.

### ✅ Phase 5: Government NIC E-Way Bill & E-Invoice JSON Generator (`EWayBillModal.tsx`)
* **Official NIC E-Way Bill Schema (`eWayBillJSON`):** 100% compliant JSON payload for direct bulk upload to `ewaybillgst.gov.in`.
* **IRP E-Invoice Schema (v1.03):** Standard B2B, B2G, Deemed Export, and Reverse Charge compliant payload.
* **Cross-Module Triggers:** 1-Click generation from Sales Invoices (`InvoicingView.tsx`), Delivery Challans (`DeliveryChallansView.tsx`), and Sales Reports (`ReportsView.tsx`).
* **Live NIC Pre-Validation:** Automated validation for 15-character GSTIN, 6-digit PIN codes, transport distance, and vehicle numbers.
* **Transit Slip Printing:** Rule 138 compliant e-Way Bill summary print with QR code and barcode.
* **Digital Munimji Sync:** Voice commands ("ई-वे बिल बनवा", "E-Invoice तयार करा") navigate directly to generator with drawer auto-minimize.

### ✅ Phase 6: Custom Thermal Bill Designer & Vernacular Fractional POS (`ThermalDesignerModal.tsx` & `InvoicingView.tsx`)
* **Thermal Receipt Layout Editor (58mm & 80mm):** Customizable header, footer, store logo, barcode, and font sizing.
* **Dynamic UPI QR Code Generator:** Real-time scannable QR code generated from store UPI ID and merchant name.
* **Fractional & Traditional Indian Units Handling:** Complete support for sub-1 quantities (0.25, 0.5, 0.75, 1.5 etc.) and vernacular spoken/typed terms (*पाव, अर्धा किलो, तीन पाव, दीड किलो, 200 ग्रॅम*) without minimum quantity validation errors.
* **Dynamic Out-of-Catalog Item Auto-Addition:** When Munimji processes sales billing with items not currently in inventory (e.g. *शेंगदाणे, तेल, गूळ*), items are automatically created and added to inventory on the fly with estimated pricing and units while simultaneously recording in the bill.

### ✅ Phase 7: Customer Loyalty Points Scheme (`InvoicingView.tsx`, `PartiesView.tsx`, `SettingsView.tsx`, `InvoicePrintModal.tsx`)
* **Configurable Loyalty Rules Engine (`SettingsView.tsx`):** Enable/disable toggle, points earning rate per ₹100 spent (default: 1 pt / ₹100), redemption rate in ₹ (default: 1 pt = ₹1.00), minimum threshold to redeem (e.g. 10 pts), maximum redemption cap (% of invoice total, default: 50%), and validity expiry days.
* **Customer Loyalty Ledger & Model (`Party` in `types.ts` & `server.ts`):** `loyaltyPoints` balance, `totalPointsEarned`, `totalPointsRedeemed`, and complete audit trail `loyaltyLedger` records (`EARNED`, `REDEEMED`, `ADJUSTMENT`).
* **High-Speed POS Checkout Redemption (`InvoicingView.tsx`):** Real-time badge display for registered customer's available points and rupee value; 1-click "Redeem Max Eligible" and custom points input with instant bill discount calculation (`pointsDiscount`); automatic award of newly earned points on net bill.
* **Customer Parties & Khata Management (`PartiesView.tsx`):** Gold star badges on customer rows; dedicated "Customer Loyalty Points & Ledger" modal with 3 KPI metric cards, manual points credit/bonus or deduction form with reason notes, and chronologically sorted points ledger table.
* **Thermal & A4 Print Templates (`InvoicePrintModal.tsx` & `ThermalDesignerModal.tsx`):** Prints redeemed points discount and awarded loyalty points banner on 58mm/80mm receipts and A4/A5 invoices with customizable designer toggle `showLoyaltyPoints`.
* **Digital Munimji Voice Integration (`MunimjiDrawer.tsx` & `server.ts`):** Voice query for loyalty balance ("रमेशचे लॉयल्टी पॉईंट्स किती आहेत?") and loyalty adjustments with drawer auto-minimize.

### ✅ Phase 8: Automated Scheduled Email Reports (`eodReportService.ts`, `SettingsView.tsx`, `ReportsView.tsx`, `server.ts`)
* **Comprehensive EOD Engine (`src/server/eodReportService.ts`):** Calculates day's net sales, cash in drawer, UPI/bank collection, unpaid credit, customer returns, shop expenses, estimated profit & margin %, GST tax breakdown, top 5 selling items, low stock alerts, near expiry warnings, and loyalty activity.
* **Mobile-Responsive HTML Email Template (`buildEodHtmlEmail`):** Clean, professional branded HTML email formatted for mobile and desktop inboxes with 4 KPI hero cards and styled tables.
* **Background Automated Scheduler (`checkScheduledEodEmailJob`):** 60-second background timer checks `scheduledTime` (e.g. 21:00 / 9:00 PM) and store closing time, automatically dispatching the summary report once per day with zero manual intervention.
* **Interactive Store Configuration (`SettingsView.tsx`):** Toggle automated daily reports, primary owner email, CC emails, scheduled time picker, customizable section checkboxes, and optional SMTP / Gmail App Password configurator with test send and live HTML preview modal.
* **1-Click Reports View Integration (`ReportsView.tsx`):** "ईमेल अहवाल (Email EOD)" header action opens an instant summary dialog with 1-click manual dispatch for today or filtered date.
* **Digital Munimji Voice Sync (`server.ts`):** Voice commands ("आजचा डे-एंड ईमेल पाठवा", "Send EOD report", "ईमेल रिपोर्ट पाठवा") trigger immediate summary calculation, email dispatch, and vocal confirmation with drawer auto-minimize.

### ✅ Phase 9: Multi-Godown / Warehouse & Stock Transfer Management (`GodownsView.tsx`, `StockTransferPrintModal.tsx`, `server.ts`)
* **Multi-Warehouse Management (`GodownsView.tsx`):** Create, edit, and manage multiple godowns/warehouses (Main Store, Depot, Cold Storage, etc.) with address, supervisor/manager name, contact phone, and default designation.
* **Godown-Wise Stock Tracking (`Item` in `types.ts` & `server.ts`):** Granular `godownStock` mapping per item (`Record<string, number>`) ensuring accurate warehouse level inventory balances alongside global stock quantities.
* **Inter-Godown Stock Transfer Vouchers (`StockTransferVoucher`):** Seamless creation of intra-warehouse stock transfer vouchers with source and destination godowns, multi-item line picker, batch number, expiry date, maximum available stock limits, and transport details (vehicle number, driver name).
* **Inventory Balancing & Reversal Engine (`server.ts`):** Automated deduction from source godown and addition to destination godown upon transfer creation; automated stock balance restoration on voucher cancellation.
* **Goods Transit Pass Printing (`StockTransferPrintModal.tsx`):** Professional thermal (80mm) and A4 printable Stock Transfer Delivery Transit Pass with voucher number, dispatch date, source/destination godowns, driver details, and recipient signature block.
* **Dynamic GST Tax Slab Architecture (`ItemsView.tsx`, `ItemsScanModal.tsx`, `InvoicingView.tsx`, `types.ts`):** Fully dynamic GST rate support accepting standard slabs (0%, 0.1%, 0.25%, 1.5%, 3%, 5%, 6%, 7.5%, 12%, 18%, 28%, 40%) as well as custom decimal tax percentages extracted from scanned vendor bills or entered manually.
* **GST vs Non-GST Dual Billing Mode (`InvoicingView.tsx`, `InvoicePrintModal.tsx`, `SettingsView.tsx`, `types.ts`, `server.ts`):**
  - **Instant Switcher & Auto-Persistence:** 1-click toggle on POS billing top bar between `GST Bill` (Tax Invoice) and `Non-GST` (साधी पावती / Bill of Supply / Cash Memo). Selection is permanently remembered in `localStorage` (`billingonhand_billing_mode`) and synced with `business.defaultBillingMode` in Settings so merchants never have to re-select on consecutive bills.
  - **Complete Non-GST Masking:** In Non-GST mode, all GST calculations, CGST/SGST/IGST breakdowns, GST% columns, HSN columns, and GSTIN numbers are completely removed from both on-screen POS calculations and A4/A5/Thermal printouts.
  - **Digital Munimji Voice Sync (`munimjiPool.ts` & `server.ts`):** Digital Munimji automatically creates Non-GST bills with ₹0 tax when commanded ("नॉन जीएसटी बिल दे", "विना जीएसटी साधे बिल बनवा", "कच्चे बिल द्या").
* **Anti-Tampering & DevTools Security Shield (`main.cjs`, `App.tsx`, `SettingsView.tsx`):**
  - **DevTools / F12 / Inspect Blocker:** Complete prevention of developer inspection (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U) and right-click context menu inspection across both desktop Windows application and web browser interface to protect application logic and database from unauthorized tampering or piracy.
  - **Privacy & Repository Security:** Completely removed all exposed GitHub releases URLs, repository names, and direct download links from the Settings view and client code to safeguard project source integrity.
  - **Seamless 1-Click NSIS Auto-Updater Resolution (`main.cjs`, `package.json`, `App.tsx`):**
    * Configured NSIS for true 1-click silent background auto-updates (`oneClick: true`, `perMachine: false`, `allowElevation: false`, `runAfterFinish: true`), eliminating NSIS assisted installer dialog halts and UAC elevation prompts that caused updates to abort and version loops.
    * Implemented single idempotent `installAndRelaunch()` in `main.cjs` to eliminate conflicting parallel calls to `quitAndInstall()` and prevented premature window destruction (`mainWindow.close()`) before installer spawn.
    * Added live runtime version detection (`electronAPI.getVersion()`) across Sidebar, Dashboard, and Settings so installed desktop apps dynamically display running version accurately.
    * Installed `nodemailer` package to guarantee error-free background email scheduler compilation (v1.0.101+).
* **Digital Munimji Billing & Item Automation Overhaul (`munimjiPool.ts`, `server.ts`, `MunimjiDrawer.tsx`):**
  - **Direct Sales Invoice Auto-Apply:** When users ask Munimji to create a bill ("बिल कर", "नवीन बिल", "५ साखर, २ तेल बिल कर"), Munimji immediately populates the bill editor with exact items, prices, quantities, and units via `onApplyBillToEditor()`, navigating directly to sales with live auditory feedback instead of redirecting or dropping bill items.
  - **Dynamic Item Auto-Addition without Default Placeholders:** When a spoken invoice includes new or uncatalogued items, Munimji dynamically creates and registers them into the inventory database (`db.items`) using their exact spoken/written names (preventing generic names like "Item 1" or "नवीन वस्तू").
  - **Intelligent Bulk/Multi-Item Voice Parsing:** Added enhanced multi-item extraction across commas, newlines, "आणि", "व", "+", and numbered lists ("१. साखर २ किलो, २. तेल १ लिटर"), cleanly segmenting each spoken product into its own distinct catalog and invoice line without merging everything into a single corrupted string.
* **Modern Tabbed Settings & 100% Database Persistence (`SettingsView.tsx`, `server.ts`):**
  - **Sub-Tab Navigation Bar:** Settings is now organized into dedicated responsive sub-tabs: 🏢 व्यवसाय व GST (Profile), ⭐ लॉयल्टी रिवॉर्ड्स (Loyalty), 📧 दैनिक अहवाल (EOD Reports), 🖨️ थर्मल प्रिंटर (Thermal Designer), 🔐 सुरक्षा व लॉगिन (Security), 💾 बॅकअप व रिसेट (Backup & Reset), and ⚡ ॲप व्हर्जन (Updates).
  - **Dedicated Save Buttons & Real-Time Sync:** Every tab now contains its own prominent "Save Changes" button, plus a top action bar save button. Settings syncs directly to `db.business` via deep-merge `POST /api/business`, eliminating data loss when toggling loyalty or email report configurations.
* **Live Webcam & Camera Document Scanner with Desktop Defaults (`CameraScannerModal.tsx`, `main.cjs`, `MunimjiDrawer.tsx`, `InvoiceUploadModal.tsx`, `ItemsScanModal.tsx`):**
  - **Unified Live Camera Scanner Modal (`CameraScannerModal.tsx`):** High-resolution camera stream (up to 1080p document clarity) with camera device switcher (front, back, external USB webcam, document scanner), document alignment guidelines, 1-click snapshot capture, shutter animation, and retake/confirm flow.
  - **Desktop App Webcam Auto-Grant (`main.cjs`):** Configured Electron `setPermissionCheckHandler`, `setPermissionRequestHandler`, and `setDevicePermissionHandler` to unconditionally grant video/camera and audio permissions in the desktop application, allowing desktop webcams to start by default without permission denials.
  - **Digital Munimji Camera Scan Option (`MunimjiDrawer.tsx`):** Added a dedicated Live Camera scan button next to the voice recording and upload buttons in the Munimji assistant drawer, enabling 1-click webcam scanning of handwritten bills or item lists with instant Marathi voice & draft card generation.
  - **Dual Scan Options in Purchase Invoicing & Inventory (`InvoiceUploadModal.tsx`, `ItemsScanModal.tsx`, `InvoicingView.tsx`):** Provided clean dual options ("थेट वेबकॅमने स्कॅन करा (Live Camera Scan)" and "फाईल / PDF अपलोड करा") in all document and bill scanning flows.
* **Precise Handwritten Note GST & Amount Extraction Engine (`server.ts`, `ItemsScanModal.tsx`, `ItemsView.tsx`):**
  - **AI Prompt Hardening:** Hardened Gemini prompt in `/api/ai/parse-items-list` to strictly extract the exact GST rate written on handwritten notes (0%, 0.1%, 0.25%, 1.5%, 3%, 5%, 6%, 7.5%, 12%, 18%, 28%, 40%), calculate split CGST+SGST, and compute tax rates from written tax amounts without guessing or defaulting to 18% on non-taxed notes.
  - **Data Normalization & Sanitization:** Implemented `parseGstRate()` in both backend (`server.ts`) and frontend (`ItemsScanModal.tsx`), guaranteeing that parsed percentages match between UI review and database persistence.
  - **Atomic Batch Item Persistence:** Added support in `/api/items` for array payloads and atomic batch saving to eliminate race conditions when importing large scanned lists.
* **Multi-Key Quota Rotation Pool & Stealth Core Diagnostic (`munimjiPool.ts`, `server.ts`, `SettingsView.tsx`, `.gitignore`):**
  - **Dynamic Multi-Key Pool Expansion:** The server automatically discovers and loads API keys across `gemini_keys.txt` (any number of newline/comma-separated keys), `gemini_key_1..20.txt`, `GEMINI_API_KEY_1..20`, and `GEMINI_API_KEYS` env variables with zero manual config.
  - **Failover & Quota Protection:** Instant failover to alternative keys and 5 prioritized candidate models (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-flash-latest`, `gemini-3.8-flash`) on 429 quota exhaustion.
  - **Stealth Core Engine Signature:** Discreet chip rendered in Settings updater card (`Core Engine: E{n}-OK • Live`). Invisible to unauthorized personnel with a secret 3-tap diagnostic modal revealing engine counts and quota health exclusively to the owner.
  - **Comprehensive DevTools & Anti-Tampering Shield (`main.cjs`, `App.tsx`):** Unconditional interception and blocking of `F12`, `Ctrl+Shift+I`, `Ctrl+Shift+J`, `Ctrl+Shift+C`, `Ctrl+U`, `Ctrl+S`, and right-click context menu inspection across both Electron desktop executable and web browser builds.
  - **Repository Secret Shield:** Expanded `.gitignore` to strictly exclude `gemini_keys.txt`, `gemini_keys*.txt`, `data/gemini_keys.txt`, `*.key`, and `*.pem` from ever being tracked in GitHub.
  - **100% Real-Time Dynamic Dashboard Liquidity (`DashboardView.tsx`, `App.tsx`):** Removed all hardcoded static amounts (such as `750000`). Cash & Bank liquidity is now calculated dynamically in real-time directly from actual database invoices (sales collections minus purchase payments) and miscellaneous transactions.

* **Installation-Only Business Mode Lock (`InstallSetupView.tsx`, `SettingsView.tsx`, `server.ts`, `scripts/installer.nsh`):**
  - **One-Time Installation Selector:** On first launch (`data/install-lock.json` absent), `App.tsx` gates the workspace with `InstallSetupView` so the user selects one of 9 business modes (`kirana`, `krishi_seva`, `medical`, `wine_shop`, `restaurant`, `garment`, `electronics`, `mall`, `general`) alongside `clean`, `demo`, or `keep_existing` setup mode.
  - **Immutable Across Runtime & Updates:** Settings renders the active Business Mode read-only; backend `/api/business`, `/api/settings`, `/api/db/restore`, `/api/backups/restore/:filename`, `/api/db/reset`, and `/api/db/hard-reset` enforce the locked `businessType`, and `/api/business/switch-vertical` is disabled (`403`).
  - **NSIS Uninstall-Only Clear:** `scripts/installer.nsh` removes `data/install-lock.json` inside `customUnInstall` guarded by `${ifNot} ${isUpdated}` so auto-updates never unlock or reset the chosen mode while full uninstallation allows selecting a new mode on fresh reinstall.
* **Restaurant Table Management & Cleaning Lifecycle (`TablesView.tsx`, `InvoicingView.tsx`, `server.ts`):**
  - Atomic endpoints `/api/tables/item`, `/api/tables/seed`, and `/api/tables/:id` fix stale closure bulk-seeding, silent modal error swallowing, and empty-table resurrection in `normalizeDatabaseState()`.
  - Full status lifecycle (`available` → `occupied` → `cleaning` → `available`, plus `reserved`) with automatic transition to `cleaning` on POS dining bill settlement and 1-click "Mark Cleaned" action in `TablesView.tsx`.
* **Promotional Offers & Cashback Multi-Scheme Engine (`OffersView.tsx`, `Sidebar.tsx`, `SettingsView.tsx`, `App.tsx`):**
  - Wired `OffersView.tsx` into `Sidebar` ("Offers & Schemes"), `App.tsx`, and `SettingsView` Loyalty/Schemes tab, expanding schemes to support Percentage Discounts, Flat Discounts, Buy X Get Y Free, Bill Value Slabs, and Cashback Rewards (`cashbackPercent`, `cashbackAmount`, `maxCashbackAmount`).
* **Restaurant & Cafe Dedicated Menu Items (Option A on Shared `items` Table) (`ItemsView.tsx`, `InvoicingView.tsx`, `KOTPrintModal.tsx`, `Sidebar.tsx`, `server.ts`):**
  - Reuses the existing `items` store with optional restaurant properties (`dietaryType`, `halfPrice`, `kitchenStation`, `shortCode`, `isAvailable`, `trackStock`) while keeping retail/medical/kirana modes untouched.
  - Provides hotel-specific menu table, FSSAI dietary indicators, 1-click Available/Sold-Out toggling, Half/Full portion POS selection, kitchen station KOT tags, and automatic skipping of inventory stock deduction for cooked-to-order dishes (`trackStock === false`).

---

## 🚀 4. Upcoming Roadmap & Next Phases (In Serial Order)

| Phase | Feature Name | Scope & Specifications | Priority |
| :--- | :--- | :--- | :--- |
| **Phase 10** | **Barcode Generator & Label Sticker Printing** | 24-up / 40-up sticker sheet printing for retail barcodes and thermal barcode printers. | **Next / High** |
| **Phase 11** | **Automated WhatsApp Payment Reminders & Invoices** | Direct WhatsApp Web / Cloud API integration for 1-click sharing of PDF bills and payment balance reminder links. | High |

---

## 💻 5. Key File Index for Quick Navigation
* `src/App.tsx` - Root UI orchestrator, installation lock gate, persistent database sync, view router, and top navigation.
* `server.ts` - Express API backend, install-lock enforcement, atomic table & offer routes, Gemini AI client, Digital Munimji execution engine, database normalization, and backup runner.
* `src/components/InstallSetupView.tsx` - First-time installation business mode selection and lock screen.
* `scripts/installer.nsh` - NSIS custom uninstaller hook clearing `install-lock.json` only on full uninstall (preserved across updates).
* `src/components/TablesView.tsx` - Restaurant table floor management, cleaning workflow, and atomic CRUD.
* `src/components/OffersView.tsx` - Multi-scheme promotional engine (Percentage, Flat, Buy X Get Y, Bill Slab, Cashback).
* `src/server/eodReportService.ts` - End-of-Day report engine, HTML email builder, and SMTP scheduler (Phase 8).
* `src/types.ts` - Central TypeScript interfaces (`Item`, `Party`, `Invoice`, `OfferScheme`, `RestaurantTable`, `InstallStatus`, `BusinessProfile`, etc.).
* `src/components/GodownsView.tsx` - Multi-Godown and warehouse stock transfer manager (Phase 9).
* `src/components/StockTransferPrintModal.tsx` - Inter-godown stock transfer delivery transit pass print modal (Phase 9).
* `src/components/EWayBillModal.tsx` - Official NIC E-Way Bill & E-Invoice modal (Phase 5).
* `src/components/InvoicingView.tsx` - High-speed POS Billing, dining table lifecycle, item search, batch selection, dynamic GST, checkout, and parked bills.
* `src/components/DeliveryChallansView.tsx` - Delivery challan management, vehicle transport tracking, and bill conversion.
* `src/components/ItemsView.tsx` - Inventory catalog, dynamic GST selector, batch/expiry alerts, low stock badges, AI item scanner.
* `src/components/PartiesView.tsx` - Customer and Supplier Khata ledger, loyalty ledger, and payment reminders.
* `src/components/ReportsView.tsx` - GSTR-1, GSTR-3B, P&L, Daybook, EOD email dispatch, and CSV export.
* `src/components/SettingsView.tsx` - Business profile, locked business mode summary, thermal bill designer, loyalty config, and automated EOD email reports.
* `src/components/MunimjiDrawer.tsx` - Digital Munimji AI floating voice assistant drawer.
* `src/services/munimjiClient.ts` - Frontend client service for voice recording, streaming, and command processing.
* `src/server/localSyncReadiness.ts` - Local `clientId`/`deviceId` readiness, dormant remote-only outbox, pre-migration validator, and `/api/cloud-sync/*` endpoints.
* `src/server/cloud/syncService.ts` & `syncRoutes.ts` - Shared PostgreSQL remote-plan sync engine (`/sync/bootstrap`, `/sync/push`, `/sync/pull`, entitlement gate).
* `docs/sql/016_selective_cloud_sync_and_subscriptions.sql` - Provider-agnostic PostgreSQL migration adding `client_id`, `tenant_subscriptions`, forced RLS entitlement guards, and sync tables.
* `docs/FEATURE_ROADMAP_AND_STATUS.md` - Detailed Marathi & English feature completion and status breakdown.

---

## 🔄 6. Instructions for Future AI Development Sessions
Whenever resuming work on this codebase in a new Google AI Studio conversation:
1. **Read `PROJECT_CONTEXT.md` first:** Check which phase was completed last (currently **Phase 9: Multi-Godown / Warehouse Stock Transfer & Dynamic GST**).
2. **Follow Serial Order:** Proceed to the next pending phase (**Phase 10: Barcode Generator & Label Sticker Printing**).
3. **Verify Builds:** Always run `lint_applet` and `compile_applet` before completing work.
4. **Push to GitHub:** Commit and push changes to the repository `devrupeshgadkhe/Repo_billingOnHands` on branch `main`.
5. **Update this file (`PROJECT_CONTEXT.md`):** Mark the completed phase and document key architecture changes immediately.



## CURRENT AUTHORITATIVE STATUS — 2026-12-28



## Current authoritative implementation status — 2026-12-28
- Work only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Latest code commit: `4e66897f0992ae80f479e04fad5c7ce7983b1e48`.
- Cloud Digital Munimji reuses the exact Offline prompt; local DB/action executor remains local-only. Cloud has Marathi/Hindi/English chat, browser voice typing and speech playback, tenant/shop-scoped product/stock and Liquor purchase/counter/wholesale/return/closing/party context. Financial fields require financial-report permission; customer phone numbers are excluded. Gemini key is server-only, rate-limited; Cloud is read-only and never auto-posts.
- Munimji Cloud parity estimate ~65%; outstanding: safe Cloud action confirmation/navigation, offers/quotations/supplier comparisons, expenses/P&L/stock-leakage/self-test, broader business-mode context and continuous audio streaming.
- Liquor Shop software coverage estimate ~90% technical (not legal certification). Offline acceptance and Cloud browser counter sale→return→daily close→reports journey pass; PostgreSQL 15/16/17 integration validates Liquor API/schema lifecycle, tax snapshots, stock, party ledger, isolation and concurrency.
- Remaining Liquor gates: multi-shift closing policy/reconciliation; production stock/cash/tax/ledger reconciliation; migration 032 is source-controlled but unapplied to production; production Gemini/deployment config not changed; official Maharashtra licence/excise/tax/receipt/retention documents and qualified review. No legal 100% claim until confirmed.
- CI on code commit `4e66897f0992ae80f479e04fad5c7ce7983b1e48`: Cloud Frontend `52269774762` SUCCESS; PostgreSQL 15/16/17 `52269774735` SUCCESS; Windows Electron `52269774643` pending at this update. No production deployment, migration, destructive action or secret change.

**Important:** Older phase tables, percentages, bundled-key descriptions and roadmap instructions below are historical context, not current Cloud readiness or legal certification. Current handoff and verification are maintained in `docs/AI_HANDOFF.md`, `docs/CURRENT_ENVIRONMENT_STATUS.md` and `docs/LIQUOR_SHOP_REQUIREMENTS.md`. Cloud Munimji must remain read-only until safe confirmation-based Cloud actions are implemented; never reuse local JSON database/action endpoints in Cloud.


## CURRENT IMPLEMENTATION UPDATE — 2026-12-28



## Latest implementation update — 2026-12-28
- Cloud Munimji now supports safe tab navigation only: server parser whitelists Cloud tab IDs; UI independently checks role-visible access before navigation. CRUD/posting actions remain disabled. Cloud Frontend run `52271364985` SUCCESS on `e6a2403b0af35a22ba08ef9266a7d9252786150d`, including full Cloud browser E2E. The previous run's only failure was an ambiguous Playwright heading selector; exact-match assertion is fixed.
- Munimji Cloud parity estimate ~70%. Remaining: explicit confirmation-based actions through existing Cloud APIs, deeper offers/quotations/supplier/expense/P&L/stock-leakage/self-test context and continuous audio streaming.
- Liquor technical coverage ~90%, not legal/production certification. Multi-shift closing/reconciliation policy, production reconciliation, production migration 032 approval, Gemini/deployment verification and official Maharashtra licence/excise/tax/receipt/retention review remain open.
- PostgreSQL run `52270986596` on previous commit `926c8e8` passed API/unit stages on PG15/16/17 but failed browser stage only due the now-fixed ambiguous selector. Windows Electron run `52270986661` was still packaging at this update; corrected commit `e6a2403` has a queued Windows run. No production changes.

Older roadmap phase lists and broad completion percentages in this file are historical, not proof of current Cloud readiness or legal compliance. Use `docs/CURRENT_ENVIRONMENT_STATUS.md`, `docs/AI_HANDOFF.md` and `docs/LIQUOR_SHOP_REQUIREMENTS.md` for current handoff. Cloud Munimji is read-only except whitelisted role-checked navigation; it must not call local JSON DB or local CRUD endpoints.


## Liquor Cloud Product Master + Smart Scan — 2026-12-28 (implementation; CI pending)

- Canonical repo/branch remain `devrupeshgadkhe/Repo_billingOnHands` / `main`.
- Added `src/cloud/CloudLiquorProducts.tsx` and routed Wine/Liquor Cloud Product Master to it. The screen now follows the Offline Liquor product-master pattern: brand/product and size SKU rows, search, category/status filters, add/edit form, case-to-bottle conversion, purchase/sale/MRP/wholesale price fields and responsive table layout.
- Added Cloud Gemini product-list Smart Scan: JPG/PNG/WEBP/PDF upload (2.6 MB UI bound; server validates base64 and 3.7M-character bound), server-side existing configured Gemini key resolver, structured product extraction, draft review/edit/select, and explicit user-triggered import. Scan response is `reviewRequired: true`, `created: false`; scan never creates products or posts stock. Import uses existing tenant/shop product-create API and may partially create earlier selected rows if a later row fails; UI reports this and refreshes before retry.
- New server module: `src/server/cloud/liquorProductScanner.ts`; route: `POST /tenants/:tenantId/shops/:shopId/liquor/products/scan`, permission-gated by `liquor.purchase.manage` and restricted to active Wine/Liquor shops. Uses `getConfiguredGeminiApiKey()`; no browser key, new key store, database key, file persistence or additional Gemini credential path introduced.
- Cloud JSON body parser explicitly allows the same bounded 4 MB request envelope for the new product scan route.
- Scanner validation tests added in `src/server/cloud/liquorProductScanner.test.ts`: accepted file types/base64 bounds, unsupported properties, normalized extracted facts, invalid values and unknown bottle facts remain zero for human completion.
- Implementation commits: `ca17d6e` scanner; `62ab555` tenant/shop permission-gated route; `391d5f0` upload parser allowance; `656ed70` Cloud product UI + scan review; `97c20f8` CloudApp routing; `88d0c85` scanner tests.
- CI for final code commit `88d0c858604fbeae712cce9ccd32000887f86d96`: Cloud Frontend run `52292687641` queued/in progress; PostgreSQL integration `52292687529` pending; Windows Electron `52292687480` pending. Do not mark this batch green until all relevant jobs conclude successfully.
- Product Smart Scan import currently requires the user to review and complete any missing required brand, volume and case-pack values before import. The current Liquor product API schema does not yet expose every Offline-only product field (e.g. barcode/stock opening fields); do not claim complete parity for those unsupported fields. Next: fix any CI failures, add route-level authorization tests for product scan, verify E2E scan/review/import without live Gemini by mocking the parser, then expand Cloud fields only alongside matching tenant-scoped backend support.
- Preserve Offline database isolation. Do not call local `/api/ai/parse-items-list` from Cloud and do not store Gemini credentials in browser, DB, or files.


### Product Smart Scan follow-up — 2026-12-28

- Follow-up commits after the initial product-scanner batch: `830714f` strips review-only `selected` metadata before calling the strict Cloud product-create API; `4a019b7` adds a route-level regression test proving a viewer is denied before Gemini is invoked; `31bc4cc` enables direct mobile rear-camera capture on the product scan file input.
- The product scanner unit tests and route authorization test are now present. Cloud Frontend run `52292943270` and Windows Electron run `52292943407` are pending for code head `31bc4ccd20bac7b1ca988687a490f9724fd6e4dd`; PostgreSQL integration run `52292895108` is pending for backend/test head `4a019b7d49ed137508267399234bca0416423119`. Earlier frontend attempts were cancelled by newer pushes; do not count cancelled runs as verification.
- Remaining parity gap is explicit: Cloud product data/API currently lacks some Offline-only master fields (notably separate bottle/case barcodes, opening stock and minimum-stock alert, plus any Offline fields not represented by the Liquor Cloud product schema). Add only with reviewed tenant-scoped schema/API support; do not simulate opening stock through product creation.


## Product UI not visible — deployment root-cause investigation (2026-12-28)

- User reported that Cloud Product Master/Smart Scan and migrated Liquor menus were not visible; the live UI still showed old menus.
- Verified canonical main source: `src/cloud/CloudApp.tsx` imports `CloudLiquorProducts` and, in the Wine Shop (`wine`) render branch, the `products` tab routes to `<CloudLiquorProducts tenantId={tenantId} shopId={shopId} canManage={canManage} canScan={canPurchase}/>`. The Liquor menu label resolver names this tab `Liquor Products`. Smart Scan button is conditional on `canScan`, which is set from the existing `canPurchase` role gate. Thus the main source contains the route and the control; user-visible absence was not evidence of a missing import.
- Confirmed Vercel project `billing-on-hands-cloud` is linked to the correct repository `devrupeshgadkhe/Repo_billingOnHands`, but its last Production deployment was still commit `ca17d6e` (scanner backend only), not the newer main commits containing the Cloud product UI. This stale Production deployment explains why the user's existing cloud URL still rendered old UI/menu labels. Do not confuse with the separate old `billing-on-hands-2-0` project, which is linked to scratch repo `Billing-On-Hands-2.0`.
- Created a non-production Vercel preview deployment for main commit `279a2684dfbb022056c165089f4585f746884449`: deployment ID `dpl_4v9Ujg1B66jev43MxRCU4j65fLBS`, URL `https://billing-on-hands-cloud-qsmlvftiy-rpgadkhe123-2119.vercel.app`. Build reached successful Vite transformation and frontend output, but final Vercel state was still BUILDING at the last check. Do not call it READY until get_deployment confirms.
- Existing CI on code commit `31bc4cc`: Windows Electron run `52292943407` succeeded; Cloud Frontend run `52292943270` failed and PostgreSQL integration run `52292895108` failed across PG15/16/17 because shared browser E2E tests used stale pre-Liquor-menu labels and selectors (Product Master, Returns, Purchase Inward, Reports). Updated `tests/e2e/cloud/returns.spec.ts` in commit `d7f5aa6` to use Liquor Products, Sales / Purchase Returns, Purchase Entry & Bills, Liquor Reports, assert Smart Scan is visible, and match current product-update notice. Rerun CI for this correction before considering it verified. Failures in E2E are real test failures; do not skip tests.
- Production deployment/alias promotion was intentionally not performed. User's prior safety constraints require explicit approval for production deploys. After preview READY and CI green, request/obtain explicit approval before promoting/deploying to the production alias. No DB, secrets, or production data changed during this investigation.


## Cloud menu migration progress — 2026-12-28

- Canonical work remains on `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `019ee45dd7253ebe25f4b6d9acb7ca4ac455241b`.
- Cloud general-business navigation now mirrors the Offline menu labels and routes: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. Stock adjustment is integrated under Godowns & Stock instead of a duplicate top-level general menu. Restaurant mode uses Menu Items.
- Cloud invoices are separately opened from Sales & POS and Purchase Bills. Product / Menu Master now supports search, barcode listing/creation/primary selection, and batch number/manufacture/expiry/price records using existing shop-scoped APIs. Godowns UI supports location listing/creation, atomic single-item transfers and movement history. Business Settings edits legal/trade profile, GSTIN, address, contact and invoice signature. User Access menu is visible to owner/manager; only owner can administer staff.
- Wine Shop navigation labels were aligned with Offline: Products / Brand Master, Suppliers, Stock Management, Purchase Entry & Bills, Wholesale Rates, Wholesale Sales, Counter Sales, Stock Ledger, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Some Offline Wine submenus still need distinct Cloud screens: Purchase Bills, Purchase Expenses & TCS, Sales Bills and Wholesale Parties. Current Stock Ledger/adjustment separation and reports filters need the next parity batch.
- Verified E2E corrections: menu label selectors now follow the Offline navigation; Service Centre invoice action uses an exact selector. Product form retains the Offline-compatible `Product name` label.
- Cloud Frontend Validation run `52310038212`: **SUCCESS**. PostgreSQL integration run `52310038244`: **SUCCESS** on PostgreSQL 15, 16 and 17, including Cloud browser workflow and desktop-to-cloud sync orchestration tests. Windows Electron run `52310038278` was pending at the time of this note; do not claim Electron passed until its final conclusion is checked.
- Vercel Production auto-build protection is configured on `billing-on-hands-cloud` using `scripts/vercel-production-gate.cjs`. Git-triggered Production builds are skipped unless the commit message contains `[deploy-production]`. No manual promotion/deployment was made after the gate. An earlier Git auto-deployment remains active: `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx`, commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`. The alias was not rolled back; ask before changing live production traffic.
- **Parity is not complete yet.** Remaining work includes distinct Wine Shop submenus above, full User Access permission matrix parity, richer Godown fields/edit/delete/multi-line transfer vouchers, complete Settings parity, and business-mode/device responsive acceptance. Do not deploy Production until these are implemented and verified, per the user's instruction. No production DB migration, destructive DB action or secret change was performed.


## Offline-to-Cloud menu migration — verified batch, 2026-12-28

- Canonical repository and branch: `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c` (version-only automation may advance main afterward; inspect live HEAD before the next write).
- General Cloud menu navigation now mirrors the Offline labels and destinations: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. General Stock Adjustments are a sub-view under Godowns & Stock; the duplicate top-level Stock menu is hidden. Restaurant uses Menu Items. Owner/manager menu visibility remains role-gated; only Owner gets staff administration controls.
- Cloud Catalog supports search, product/menu CRUD, barcode listing/addition/primary selection, and batch manufacture/expiry/price records via existing shop-scoped APIs. Godowns UI includes location listing/creation, transfers, movement history and a Stock Adjustments sub-view. Cloud business profile updates legal/trade name, GSTIN, address, contact and invoice signature.
- Wine Shop Cloud navigation now has distinct destinations for Products / Brand Master, Suppliers, Purchase, Purchase Bills, Purchase Expenses & TCS, Stock Management, Wholesale Parties, Wholesale Rates, Wholesale Sales, Counter Sales, Sales Bills, Stock Ledger, Stock Adjustments, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Supplier and wholesale-party lists are separately filtered. Purchase/Sales Bills and Purchase Expenses/TCS are currently filtered report views; Stock Ledger is a read-only movement view, not yet a full editable bill-detail experience.
- Long sidebar navigation is scrollable on desktop and mobile, so lower Wine menus remain reachable. E2E tests cover general menu/catalog/barcode/batch/godown/profile flows and Wine menu destinations.
- Cloud Frontend Validation run `52313382644`: **SUCCESS** (TypeScript, builds, server bundles and Cloud browser E2E). PostgreSQL integration run `52313382654`: **SUCCESS** on PostgreSQL 15, 16 and 17, including browser and sync orchestration coverage.
- Windows Electron workflow `52313382821` was pending at the time of this note; check its final result before claiming desktop validation.
- Vercel Production gate remains configured on `billing-on-hands-cloud` via `scripts/vercel-production-gate.cjs`; production Git builds are skipped unless the commit message contains `[deploy-production]`. Latest Git pushes have only produced canceled Vercel builds, not a new READY Production deployment. Current active Production deployment is still `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx` on commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`; the alias has not been rolled back.
- **Do not deploy yet.** Remaining parity includes full per-menu User Access permission matrix, complete Settings parity (email/backup/printer/updater distinction; device-local features should remain local), full bill-detail/edit/print actions for the new Wine bill views, and responsive acceptance across every business mode/device. No production database migration, destructive action or secret change was performed.


## Verified Cloud UI / Electron CI checkpoint — 2026-12-28 20:29 IST

- Current handoff checkpoint: canonical `main` at `73ceaaec25575fa19b00a51775bdd98e25d7941b` before this documentation update; last source/UI commit `817ee51cd10e10a7d1aded637a7fb111f70a4a8c`, app v1.1.397.
- Verified CI: Cloud Frontend `52313382644` SUCCESS; PostgreSQL integration `52313382654` SUCCESS on 15/16/17; Windows Electron `52313382821` SUCCESS.
- Do not mislabel selected CI/E2E coverage as complete feature parity. Remaining Cloud work includes granular User Access permission UI, complete Wine bill/expense detail-edit-print workflows, Settings parity beyond business profile, Godown edit/delete/advanced transfers, and responsive end-to-end acceptance across all business modes.
- Production gate remains active. No Vercel Production deployment/rollback or production Supabase mutation occurred. Keep this restriction until the gaps and expanded CI are resolved and the user explicitly approves release.
