# CHANGELOG.md — Important Development History

## [1.1.31] - 2026-12-15
- **Milestone**: Vercel Serverless Hosting & Supabase PostgreSQL Deployment Configuration.
- **Summary of Changes**:
  - Added `vercel.json`, `api/index.ts`, `.vercelignore`, and `src/server/vercelHandler.ts` so the Vite multi-page UI (`/`, `/cloud.html`, `/customer.html`, `/dev`, `/enroll`) and Express Cloud + Developer + POS API routes deploy together on Vercel Serverless without `app.listen()` or read-only FS crashes.
  - Added stateless HMAC-signed Developer session tokens (`signDeveloperSessionToken` / `verifyDeveloperSessionToken` in `src/server/licenseService.ts`) and Postgres registry lookup fallbacks in `src/server/cloudEnrollmentRouter.ts` for seamless multi-instance Vercel execution.
  - Updated `src/server/cloud/authRoutes.ts` (`isAllowedCsrfBootstrap`) so same-origin browser `GET /api/auth/csrf` requests on Vercel HTTPS succeed with `Sec-Fetch-Site: same-origin` while preserving strict `Origin` checks on cross-origin and state-changing requests.
  - Added idempotent Supabase/PostgreSQL migration runner `scripts/migrate-supabase.ts` (`npm run db:migrate`).
- **Verification**: `verify-vercel-deployment-e2e.ts`, `npm run test:cloud` (66 passed), `verify-cloud-readiness-e2e.ts`, `verify-enrollment-and-sync-e2e.ts`, `verify-customer-table-order-e2e.ts`, `npm run build`, and `tsc --noEmit` all passed.

## [1.1.30] - 2026-12-14
- **Milestone**: Provider-Controlled Mode Enforcement, Multi-Device Developer Super-Admin Portal (`/dev`), and HMAC-Signed Licensing (`BOH1.*`).
- **Summary of Changes**:
  - Created `src/server/licenseService.ts` issuing and verifying HMAC-SHA256 activation keys (`BOH1.<payload>.<hmac>`) and disk entitlement integrity seals via `BOH_LICENSE_SIGNING_SECRET`.
  - Locked `src/server/cloudEnrollmentRouter.ts` & `src/cloud/CloudEnrollment.tsx` strictly to Developer/Super-Admin credentials (`BOH_DEV_USERNAME`/`BOH_DEV_PASSWORD`, `BOH_ENROLLMENT_ADMIN_KEY`, `public.platform_admins`, or atomic first-run claim), completely rejecting Store Owner logins/tokens (`401`). Added `Customers & Licenses` + `This Instance Control` tabs and exposed `/dev` & `/enroll` in `server.ts` and `CloudApp.tsx`.
  - Locked `POST /api/cloud-sync/subscription` in `src/server/localSyncReadiness.ts` (`403 PROVIDER_CONTROLLED_MODE`), added `POST /api/cloud-sync/activate-license` and `POST /api/cloud-sync/refresh-entitlement`, and replaced the Settings self-switch dropdown (`SettingsView.tsx`) with a read-only licensed mode card + `Apply License Key` box + `Refresh Cloud Entitlement`, while removing enrollment links from customer Cloud Login and supporting optional `activationToken` in `InstallSetupView.tsx`.
  - Added PostgreSQL migration `docs/sql/017_developer_portal_and_signed_licenses.sql` defining `public.platform_admins`, `public.developer_enrollments_registry`, `public.developer_issued_licenses`, and `app_private.get_shop_entitlement_snapshot` with Forced RLS.
- **Verification**: `npm run test:cloud` (66 passed), `npm run build:cloud`, `verify-cloud-readiness-e2e.ts`, `verify-enrollment-and-sync-e2e.ts`, `verify-customer-table-order-e2e.ts`, `verify-sample-data-isolation-e2e.ts`, `verify-liquor-shop-e2e.ts`, `verify-restaurant-architecture-e2e.ts`, `npm run build`, and `tsc --noEmit` all passed.

## [1.1.29] - 2026-12-12
- **Milestone**: Single Shared PostgreSQL Cloud Readiness & Remote-Subscriber Selective Sync (`clientId` Isolated).
- **Summary of Changes**:
  - Added provider-agnostic PostgreSQL migration `docs/sql/016_selective_cloud_sync_and_subscriptions.sql` & verification SQL test `009_selective_cloud_sync_tests.sql` adding `tenants.client_id`, `tenant_subscriptions`, `app_private.has_active_remote_subscription()`, `client_sync_devices`, `sync_shop_watermarks`, `sync_inbox`, `sync_change_log`, `shop_sync_snapshots`, and remaining module parity tables with forced RLS.
  - Implemented `src/server/cloud/syncService.ts`, `syncRoutes.ts`, `provisioningService.ts`, and `withAuthorizedRemoteSyncTransaction` in `tenantTransaction.ts` enforcing strict remote-plan gating (`403 REMOTE_SUBSCRIPTION_REQUIRED`), idempotent whole-DB bootstrap with reconciliation, outbox push deduplication, closed-day/version conflict guards, and incremental `sync_seq` pull.
  - Implemented `src/server/localSyncReadiness.ts` wired into `server.ts` (`/api/cloud-sync/*` and dormant `writeDb()` outbox hook) and **Cloud Plan & Sync Readiness** UI card in `SettingsView.tsx`, keeping non-remote tenants 100% local with zero cloud storage.
- **Verification**: `npm run test:cloud` (66 passed), `scripts/verify-cloud-readiness-e2e.ts`, `scripts/verify-liquor-shop-e2e.ts`, `scripts/verify-sample-data-isolation-e2e.ts`, `npm run build`, `npm run build:cloud`, and `tsc --noEmit` all passed.

## [1.1.28] - 2026-12-09
- **Milestone**: Menu Dietary Bifurcation, Restaurant Order-Type Charges & Munimji Continuous Voice Recording.
- **Summary of Changes**:
  - Enhanced `src/utils/dietaryUtils.ts` (`inferDietaryType`) with Latin word-boundary matching and English/Marathi/Hindi seafood, meat, egg, and beverage classification.
  - Added separate Veg, Non-Veg, Egg, and Drinks/Beverage KPI cards & filter tabs, live dish-name dietary inference, and 1-click Auto-Bifurcate Menu batch action in `ItemsView.tsx`, plus POS catalog filter chips in `InvoicingView.tsx`.
  - Fixed `MENU_BIFURCATE` database persistence in `server.ts` (`executeMunimjiUniversalCrud`) alongside `munimjiPool.ts`.
  - Added configurable `restaurantServiceChargePercent`, `restaurantPackagingCharge`, and `restaurantDeliveryCharge` in `src/types.ts` and `SettingsView.tsx`, wired to automatic Dine-In/Parcel/Delivery billing charges in `InvoicingView.tsx`.
  - Fixed `MunimjiDrawer.tsx` speech recognition so pauses accumulate seamlessly and voice requests only submit when the user clicks the microphone button again.
- **Verification**: `verify-dietary-charges-e2e.ts`, `verify-restaurant-architecture-e2e.ts`, `npm run build`, and `tsc --noEmit` all passed.

## [1.1.27] - 2026-12-08
- **Milestone**: Permanent Restaurant Running Table Order Retention & Create Party Drawer Scroll Fix.
- **Summary of Changes**:
  - Added `TableRunningOrderItem` and structured running order fields to `RestaurantTable` in `src/types.ts`, backed by shared `src/utils/tableOrderUtils.ts` (`sanitizeRestaurantTable`, `restoreRunningLinesFromTable`, `buildRunningItemsSummary`).
  - Updated `server.ts` (`normalizeDatabaseState`, `POST /api/tables`, `POST /api/tables/item`) to persist and normalize full structured running orders instead of dropping line items on save/reload.
  - Updated `InvoicingView.tsx`, `TablesView.tsx`, and `App.tsx` to restore running items, totals, extra charges, notes, and party details when reopening occupied tables or selecting them via POS dropdown, auto-save dine-in orders on **Print KOT** / **Save to Table**, prevent `parties`/`dbState` refreshes from clearing active carts, and clear running order arrays cleanly upon checkout or **Mark Cleaned**.
  - Refactored the Create/Edit Party right-hand drawer in `PartiesView.tsx` to use a sticky header/footer with a `min-h-0 flex-1 overflow-y-auto` scrollable form container and valid Tailwind classes (`bg-emerald-600` on `#save-party-modal-btn`), keeping both the scrollbar and submit button accessible at short viewport heights.
  - Added automated Playwright & unit regression test `scripts/verify-table-and-party.ts`.

## [1.1.26] - 2026-12-05
- **Milestone**: Service Centre & Repair Shop Mode (`service_center`) Local & Cloud Integration.
- **Summary of Changes**:
  - Added `'service_center'` business type option in `src/types.ts` (`BUSINESS_TYPES`), `InstallSetupView.tsx`, `SettingsView.tsx`, and `VALID_BUSINESS_TYPES` + `generateTemplateData("service_center")` in `server.ts`.
  - Created `ServiceCentreView.tsx` enabling repair job cards, asset intake (brand, model, serial/IMEI), customer complaint, technician assignment, estimate/advance/warranty, optional intake lines & spare parts/labour editing, in-app print preview, delete confirmation, and 1-click GST invoice posting.
  - Added `/api/service/jobs` REST endpoints and normalized/preserved `serviceJobs` in `normalizeDatabaseState`, `/api/install/setup`, and `/api/db/hard-reset` in `server.ts`, plus `service_centre` routing and `hasLoadedDbRef` non-unmounting refreshes in `App.tsx`, `Sidebar.tsx`, and `AccessControlView.tsx`.
- **Verification**: `compile_applet`, `lint_applet` (`tsc --noEmit`), `npm run test:cloud`, and Playwright E2E job-card creation/persistence/billing passed with zero errors.

## [1.1.20] - 2026-11-26
- **Milestone**: Restaurant & Cafe Dedicated Menu Items UI (Option A on Shared `items` Table).
- **Summary of Changes**:
  - Extended `Item` (`src/types.ts`) with optional hotel/restaurant fields (`dietaryType`, `halfPrice`, `kitchenStation`, `shortCode`, `isAvailable`, `trackStock`) and added `RESTAURANT_UNITS`, `RESTAURANT_CATEGORIES`, and `KITCHEN_STATIONS`.
  - Updated `server.ts` (`normalizeDatabaseState`, `/api/items`, `generateTemplateData("restaurant")`) and `src/utils/businessPersonaUtils.ts` to normalize, seed, and persist all retail + restaurant fields and skip inventory deduction for made-to-order dishes (`trackStock === false`).
  - Updated `Sidebar.tsx` (`"Menu Items"` in restaurant mode) and `App.tsx` (`lowStockCount` ignores non-tracked dishes).
  - Built dedicated Restaurant Menu UI in `ItemsView.tsx`: FSSAI dietary markers (Veg/Non-Veg/Egg/Drink), Course & Dietary filter tabs, 7-column hotel menu table, 1-click Available/Sold-Out toggle, Half/Full pricing display, and a streamlined Add/Edit Menu Dish drawer with an optional collapsible stock/barcode section for packaged drinks (keeping all retail/medical/kirana modes unchanged).
  - Enhanced `InvoicingView.tsx` Quick-Pick Menu Board & Terminal and `KOTPrintModal.tsx` with menu category & dietary filter chips, short code search, Half/Full portion quick-add buttons, Sold-Out guard, and kitchen station tags on KOT slips.
- **Verification**: `compile_applet`, `lint_applet`, dev server restart, and live API persistence/stock checks passed.

## [1.1.15] - 2026-11-26
- **Milestone**: Installation-Only Business Mode Lock, Restaurant Table Fixes & Cleaning Lifecycle, Multi-Scheme Cashback Engine, and Dev Server Recovery.
- **Summary of Changes**:
  - Resolved Git merge conflict markers across 11 frontend/backend/style files blocking Vite and Express startup.
  - Added first-time installation setup flow (`InstallSetupView.tsx`), persistent backend lock (`data/install-lock.json` via `/api/install-status` and `/api/install/setup`), and Windows NSIS uninstaller cleanup (`scripts/installer.nsh` guarded by `${ifNot} ${isUpdated}`) so business mode cannot change after installation or auto-updates until uninstalled.
  - Made Business Mode read-only in `SettingsView.tsx`, removed legacy PIN prompt switching, and guarded `/api/business`, `/api/settings`, restore, and reset routes in `server.ts`.
  - Fixed restaurant table creation, bulk preset seeding, and empty-table persistence bugs using atomic endpoints (`/api/tables/item`, `/api/tables/seed`, `/api/tables/:id`) and inline modal error feedback in `TablesView.tsx`.
  - Added `cleaning` table status across `TablesView.tsx`, `InvoicingView.tsx`, and `server.ts` so settled dining bills transition to Needs Cleaning with 1-click "Mark Cleaned".
  - Wired `OffersView.tsx` into `Sidebar.tsx`, `App.tsx`, and `SettingsView.tsx`, and added `cashback` reward scheme support (`cashbackPercent`, `cashbackAmount`, `maxCashbackAmount`).
- **Verification**: `compile_applet`, `lint_applet`, dev server startup, and live API tests passed.

## [1.1.14] - 2026-10-18
- **Milestone**: Implementation of AI-Independent Development Continuity System and multi-vertical business switcher (Restaurant, Kirana, Medical, Garment, Electronics, etc.).
- **Summary of Changes**:
  - Added project memory files (`AGENTS.md`, `PROJECT_CONTEXT.md`, `CURRENT_TASK.md`, `CHANGELOG.md`, `TESTING.md`).
  - Added REST API endpoint `/api/business/switch-vertical` and restaurant table initialization.
  - Enhanced Settings view with interactive business vertical selector and capability highlights.
  - Resolved all TypeScript and ESBuild compilation issues.
- **Verification**: `npm run build` and `tsc --noEmit` passed successfully with zero errors.

