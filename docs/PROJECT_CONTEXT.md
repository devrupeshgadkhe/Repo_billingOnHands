> **Current-state override (2026-12-29):** For live main SHA, CI, Vercel Preview/Production state, current Wine/Liquor parity and blockers, read [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md), [AI_HANDOFF.md](AI_HANDOFF.md), and [LIQUOR_CLOUD_OFFLINE_PARITY.md](LIQUOR_CLOUD_OFFLINE_PARITY.md). Continue only in `devrupeshgadkhe/Repo_billingOnHands` on `main`; older pre-production branch plans and state claims below are historical.

> **Current-state override (2026-12-25):** This document contains historical project architecture/feature notes. For live repository head, Supabase project/migration state, Vercel deployment, CI results and blockers, read [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md). That file and the latest `AI_HANDOFF.md` section supersede any older “100% complete”, branch, database-not-provisioned, or deployment-not-configured statements below. Do not treat this document's historical status claims as live verification.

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

---

## 🚀 4. Upcoming Roadmap & Next Phases (In Serial Order)

| Phase | Feature Name | Scope & Specifications | Priority |
| :--- | :--- | :--- | :--- |
| **Phase 6** | **Custom Thermal Bill Designer** | Drag-and-drop / customizable thermal bill editor for 58mm & 80mm printers (custom headers, footers, store logo, QR code, bilingual English/Marathi labels, font sizes, GST breakdown switches). | **Next / High** |
| **Phase 7** | **Customer Loyalty Points Scheme** | Points earning rules per ₹100 spent, point redemption in POS checkout, customer points balance ledger, and expiry management. | Medium |
| **Phase 8** | **Automated Scheduled Email Reports** | Automated daily end-of-day (EOD) summary email with sales, cash collection, and low stock snapshot sent to business owner. | Medium |
| **Phase 9** | **Multi-Godown / Warehouse Stock Transfer** | Multi-location warehouse inventory tracking and intra-warehouse stock transfer vouchers. | Medium |

---

## 💻 5. Key File Index for Quick Navigation
* `src/App.tsx` - Root UI orchestrator, persistent database sync, view router, and top navigation.
* `server.ts` - Express API backend, Gemini AI client, Digital Munimji execution engine, database normalization, and backup runner.
* `src/types.ts` - Central TypeScript interfaces (`Item`, `Party`, `Invoice`, `DeliveryChallan`, `Quotation`, `BusinessProfile`, `ItemBatch`, etc.).
* `src/components/EWayBillModal.tsx` - Official NIC E-Way Bill & E-Invoice modal (Phase 5).
* `src/components/InvoicingView.tsx` - High-speed POS Billing, item search, batch selection, checkout, and parked bills.
* `src/components/DeliveryChallansView.tsx` - Delivery challan management, vehicle transport tracking, and bill conversion.
* `src/components/ItemsView.tsx` - Inventory catalog, batch/expiry alerts, low stock badges, AI item scanner.
* `src/components/PartiesView.tsx` - Customer and Supplier Khata ledger and payment reminders.
* `src/components/ReportsView.tsx` - GSTR-1, GSTR-3B, P&L, Daybook, and CSV export.
* `src/components/MunimjiDrawer.tsx` - Digital Munimji AI floating voice assistant drawer.
* `src/services/munimjiClient.ts` - Frontend client service for voice recording, streaming, and command processing.
* `docs/FEATURE_ROADMAP_AND_STATUS.md` - Detailed Marathi & English feature completion and status breakdown.

---

## 🔄 6. Instructions for Future AI Development Sessions
Whenever resuming work on this codebase in a new Google AI Studio conversation:
1. **Read `PROJECT_CONTEXT.md` first:** Check which phase was completed last (currently **Phase 5**).
2. **Follow Serial Order:** Proceed to the next pending phase (**Phase 6: Custom Thermal Bill Designer**).
3. **Verify Builds:** Always run `lint_applet` and `compile_applet` before completing work.
4. **Push to GitHub:** Commit and push changes to the repository `devrupeshgadkhe/Repo_billingOnHands` on branch `main`.
5. **Update this file (`PROJECT_CONTEXT.md`):** Mark the completed phase and document key architecture changes immediately.


## Authoritative handoff update — 2026-12-28 14:50 IST

- Canonical repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Current main HEAD observed: `9634d10f415b38c644d3ec14ee56b6581e2166d8` (automated version-only commit); latest implementation commit: `696e6102df9508fb950297601b962f071442b510`.
- Verified on implementation commit `696e6102`: Cloud Frontend Validation run `52261171999` SUCCESS; Windows Electron Build/Release run `52261172031` SUCCESS; Cloud Authentication PostgreSQL Integration run `52261172067` SUCCESS. These include the latest Liquor cashier saved-rate override denial and second-godown NIGHT-shift stock attribution assertions.
- Digital Munimji audit: Offline implementation exists in `src/components/MunimjiDrawer.tsx`, `src/services/munimjiClient.ts`, `src/server/munimjiPool.ts`, and `server.ts`. Local processing uses `processMunimjiCommand(req, DatabaseState)`, `buildDatabaseContext(DatabaseState)`, Gemini key/model rotation, Marathi/Hindi/English text/voice handling, display cards, heuristic fallback and a separate local CRUD executor. Local `/api/munimji/process` and `/api/munimji/execute-action` are owner/admin local APIs backed by `readDb()`; they are NOT Cloud-safe endpoints.
- Cloud Digital Munimji is NOT yet integrated. CloudApp currently has no Munimji drawer/control and there is no tenant/shop-scoped Cloud Munimji route. Do not claim integration complete. Do not point Cloud UI at local `/api/munimji/*` endpoints, and do not pass Cloud requests through the local JSON database or local CRUD executor.
- Correct integration design: reuse the existing Offline Munimji intent/system prompt, multilingual behavior, response-card contract and business heuristics where compatible, but provide a Cloud-specific tenant/shop-scoped data adapter and API. Enforce authenticated membership + per-shop capabilities server-side on every request. Keep Gemini credentials server-only; Cloud must use configured server environment keys (no browser keys and no bundled local fallback). Start with read-only queries and safe navigation; transaction mutations must go through existing validated Cloud business APIs with explicit confirmation and capability checks, never local CRUD. Voice/TTS should remain optional and gracefully degrade.
- Existing Cloud purchase Smart Scan is a separate Gemini feature; it does not mean Digital Munimji is integrated. Earlier handoff noted Vercel Production lacked `GEMINI_API_KEY`; recheck deployment environment only through metadata, never request or expose secret values. No secret changes or production deployment without explicit approval.
- Wine/Liquor Shop estimate: approximately **85% technical implementation complete** (feature coverage estimate, not legal/production certification). Offline workflows include product identity, purchase, rate cards, wholesale/counter sales, stock events, returns, daily close/reversal and 19 report/CSV exports. Cloud includes tenant/shop-scoped APIs/UI, configurable purchase/sale tax rules and immutable tax snapshots, formal returns, stock/day locks, idempotency/audit and concurrency protections. Latest Frontend, PostgreSQL 15/16/17 integration, and Electron workflows above passed.
- Remaining Liquor gates: complete shift-specific close/report reconciliation and a single browser-driven Cloud purchase → sale → return → close → report acceptance journey; confirm production tax/stock/cash/party-ledger reconciliation; verify latest Vercel production deployment and Cloud Gemini configuration; obtain actual Maharashtra licence/excise/tax/receipt/retention source documents and qualified review. Migration `032_liquor_counter_sale_returns.sql` is source-controlled; do not apply to live Supabase without the required approval. No legal compliance certification may be claimed.
- Treat older status blocks below this section as chronological history, not current state. Keep this section refreshed after every verified implementation batch.


## Digital Munimji status — Cloud first slice (2026-12-28)
- Cloud drawer and tenant/shop-scoped read-only API are implemented. Offline and Cloud now share the exact Offline Munimji system prompt through `src/services/munimjiSystemPrompt.ts`; Cloud adds a strict read-only override and never imports or invokes the local CRUD executor.
- Current Cloud data context is intentionally limited to the selected shop's active product catalogue, prices and stock. The request requires authenticated membership and `catalog.read`; server-only Gemini key and PostgreSQL rate limiting are enforced. Marathi/Hindi/English text chat and response cards are available in the UI.
- This is not complete Offline parity: voice/audio/TTS, deeper financial/party/offer/report context and explicit-confirmation integration with Cloud business routes are still outstanding. No Cloud transaction is auto-posted by Munimji.
- Code commit `611167a3f72d88078b505276c8914b81851a8d01` passed Cloud Frontend Validation run `52266377454` (TypeScript, Cloud API tests, Local+Cloud builds, Vercel/Cloud bundles, Offline Liquor clean-install acceptance and Cloud browser E2E). PostgreSQL integration and Windows Electron workflows for that commit were still pending when this section was prepared.
- Wine/Liquor feature-coverage estimate remains approximately 85% technical implementation; this is not a legal or production certification. Remaining Liquor gates are shift-specific close/report reconciliation, full Cloud purchase→sale→return→close→report browser acceptance, production ledger reconciliation, and Maharashtra licence/excise/tax review. Migration 032 remains source-controlled only; do not apply to live Supabase without approval.


## Verified current status — 2026-12-28
- Canonical repo/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Latest code commit: `4e66897f0992ae80f479e04fad5c7ce7983b1e48`.
- Cloud Munimji shares the exact Offline system prompt via `src/services/munimjiSystemPrompt.ts`. Offline local CRUD executor and local JSON DB remain local-only; Cloud never calls `/api/munimji/*`.
- Cloud drawer supports Marathi/Hindi/English text, browser voice-to-text and optional browser speech playback. Context is tenant/shop-scoped and capability-gated: product/sale price/stock; Liquor recent purchases, counter sales, wholesale invoices, returns, daily closings and authorized party balances. Purchase cost/party balances require financial-report permission; customer phone numbers are not sent to Gemini.
- Gemini key is server-only; per-user/shop PostgreSQL rate limiting is enabled. Cloud remains read-only with `actionPayload: null`; no AI transaction auto-posting.
- Munimji Cloud parity estimate: ~65%. Remaining: safe navigation/action confirmation through existing Cloud APIs, offers/quotations, supplier comparison, expenses/P&L, stock leakage/self-test, deeper other-mode context and continuous audio streaming.
- Liquor Shop software coverage estimate: ~90% technical implementation (not legal/production certification). Offline clean-install acceptance passes. Cloud browser E2E covers counter sale → counter return (UPI) → daily close → reports; PostgreSQL 15/16/17 integration validates Liquor schema/API lifecycle, tax snapshots, stock, ledger, isolation and concurrency.
- Remaining Liquor gates: agree/verify multi-shift closing reconciliation; live stock/cash/tax/party-ledger reconciliation; migration `032_liquor_counter_sale_returns.sql` remains unapplied to production; production Gemini/deployment config not changed; obtain official Maharashtra licence/excise/tax/receipt/retention documents and qualified review. Do not claim legal compliance.
- CI for `4e66897f0992ae80f479e04fad5c7ce7983b1e48`: Cloud Frontend run `52269774762` SUCCESS; Cloud Authentication PostgreSQL run `52269774735` SUCCESS on PostgreSQL 15/16/17; Windows Electron run `52269774643` pending at this update. No production deployment, live migration, destructive DB operation or secret change performed.


## Follow-up verification — 2026-12-28 (Munimji safe navigation)
- Added a strict Cloud navigation-only action contract. Gemini output parser accepts only whitelisted `NAVIGATE` targets; every CRUD/post/return/close/transfer/payment action is discarded. Cloud UI checks the target against the current employee's role-visible tabs before navigating and closes the assistant drawer after successful navigation.
- Added unit coverage for allowed navigation, unknown targets and rejected mutation payloads; browser E2E covers opening Reports from Munimji.
- Current code after this batch: Cloud Frontend run `52271364985` SUCCESS on `e6a2403b0af35a22ba08ef9266a7d9252786150d`, including TypeScript, Cloud API tests, production bundles, Offline Liquor clean-install E2E and all Cloud browser E2E (the earlier `52270986700` failure was only a Playwright strict-heading selector ambiguity; fixed in `e6a2403`). PostgreSQL integration run `52270986596` on `926c8e8` passed Cloud API/unit stages on PostgreSQL 15/16/17 but its browser E2E stage failed on that same ambiguous selector; the corrected Cloud Frontend E2E now passes. Windows Electron run `52270986661` was still packaging at this update; a newer run for `e6a2403` is queued.
- Munimji Cloud parity estimate updated to ~70%: shared Offline prompt, multilingual chat, browser voice typing/speech playback, capability-scoped shop context and safe role-visible navigation are implemented. Remaining: approved confirmation-based business actions through existing Cloud APIs, broader context for offers/quotations/supplier comparisons/expenses/P&L/stock leakage/self-test and continuous audio streaming.
- Liquor technical estimate remains ~90%. Do not mark 100%: multi-shift closing/reconciliation policy, live production reconciliation, production migration 032 approval, production Gemini/deployment validation and official Maharashtra licence/excise/tax/receipt/retention review remain open. No production changes.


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
