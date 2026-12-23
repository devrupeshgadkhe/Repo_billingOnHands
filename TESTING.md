<!-- Current verification ledger: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-23 — Local device route HTTP tests (CI pending)

- New `src/server/localDeviceRouter.test.ts` exercises the real Express router over loopback HTTP with temporary JSON-backed registry/session stores.
- Coverage includes Owner/Admin-only issue/list/revoke, unauthenticated/Manager denial, invalid credentials, single-use code/replay, expiry, no-store headers, device-bound session creation and session invalidation after device revocation.
- CI Run #525 (`51335753872`) exposed one test-isolation assertion defect; fixed in commit `a0381bdeddd2c9b735ea81545f8d63b54b6240e9`. Run #526 (`51336007698`) queued.
- Do not mark these tests passed until Run #526 completes. No test skipped or weakened.


## 2026-12-23 — Pairing endpoint abuse-resistance tests (CI pending)

- Added `src/server/localPairingRateLimit.test.ts` to the Windows CI local security test command.
- Coverage: sliding-window threshold and expiry, source/account key isolation, clear-after-success behavior, empty-key rejection, bounded key cardinality and invalid configuration.
- Implementation applies 8 attempts per 15 minutes per source IP and per source+username on `POST /api/local-devices/pair`; 429 responses include `Retry-After`.
- Limitation: process-local only, not a LAN or multi-process control. LAN remains loopback-only. Await CI before marking passed.

<!-- Current verification ledger and continuation state: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. Historical entries below must be rechecked against live GitHub Actions before being treated as current. -->

## 2026-12-23 — SQLite-backed local authentication metadata (CI pending)

- Added a checksummed `boh_local_metadata` table with transactional upserts and read-time SHA-256 verification.
- When `BOH_LOCAL_STORAGE_DRIVER=sqlite`, local session digests, pairing-code digests, device records, and revocation state are persisted in SQLite metadata instead of separate JSON files. Existing JSON registries are imported on first access without deleting the originals.
- Added restart-persistence tests for device-bound sessions and pairing/device revocation, plus metadata checksum tampering tests. Device revocation is also rechecked during session verification.
- JSON-file persistence remains the default when SQLite is not selected. LAN remains loopback-only; multi-process/LAN locking and complete endpoint RBAC are not yet enabled.

## 2026-12-23 — Local device pairing and revocation (CI pending)

- Added owner/admin-only pairing-code issuance, authenticated employee credential exchange, one-time 10-minute pairing codes, device-bound local sessions, device listing, and device revocation.
- Pairing codes are stored as SHA-256 digests; registry writes use atomic replacement and restrictive file modes. Corrupt registry state fails closed rather than resetting revocations.
- Added pairing tests for digest-only persistence, single-use/replay rejection, expiry, authenticated username binding, device revocation, and corrupt-registry fail-closed behavior. Added session tests for device binding and per-device revocation.
- LAN binding remains loopback-only. Device registry and sessions are currently separate local files; SQLite-backed device metadata and full endpoint RBAC/multi-client LAN E2E remain required before enabling LAN.

## 2026-12-23 — Local session and user-administration security (CI pending)

- Added `src/server/localSessionStore.test.ts` coverage for opaque token persistence (digest only), 30-day expiry, legacy token digest migration, per-user revocation, malformed-file fail-closed behavior, bearer extraction, and owner/admin/manager authorization policy.
- The Electron Windows workflow now runs this suite alongside SQLite persistence, loopback network policy, and local mutation queue tests.
- Workflow run `51321832975` is pending for the latest main branch. An earlier TypeScript attempt found and prompted restoration of the password-hashing `randomBytes` import. No pass is claimed until the latest run completes.

# TESTING.md — Verification & Testing Guide

## 2026-12-22 — Read-only migration-history diagnostic CI

- GitHub Actions run `50997468465`: **PASSED** on PostgreSQL 15 and PostgreSQL 16.
- The integration workflow creates a disposable database containing only the six known legacy migration-history rows, runs `npm run db:migrate -- --check-history`, and asserts the canonical history table remains absent and the six legacy rows remain unchanged.
- This verifies the diagnostic's legacy-only path without changing the original Supabase project or production data.


## Automated Verification Commands
1. **Type Check & Lint**:
   ```bash
   npm run lint
   # Executes: tsc --noEmit
   ```
2. **Production Build & Bundle**:
   ```bash
   npm run build
   # Executes: node scripts/ensure-icons.cjs && vite build && esbuild server.ts --bundle --platform=node --format=cjs --external:vite --sourcemap --outfile=dist/server.cjs
   ```
3. **Applet Compilation Check**:
   - Use `compile_applet` and `lint_applet` to verify the full Vite + Express bundle and TypeScript types.

## Latest Verified Test Results (2026-12-18)
- `npx tsx scripts/verify-production-readiness-e2e.ts` (with live Supabase Postgres multi-container simulation): **PASSED** (All 11 verticals clean-start isolation audit, Playwright browser F5 refresh persistence & UI mode isolation, and Vercel `api/bundle.mjs` + Supabase cold-start container handoff with `/health/ready` 200)
- `npx tsx scripts/verify-vercel-deployment-e2e.ts`: **PASSED**
- `npx tsx scripts/verify-sample-data-isolation-e2e.ts`: **PASSED** (All verticals + Restaurant & Medical Playwright sample data UI)
- `npx tsx scripts/verify-liquor-shop-e2e.ts`: **PASSED**
- `npx tsx scripts/verify-restaurant-architecture-e2e.ts`: **PASSED**
- `npx tsx scripts/verify-cloud-readiness-e2e.ts`: **PASSED**
- `npm run test:cloud`: **PASSED** (66 passed, 1 skipped, 0 failed)
- `npm run vercel-build`, `compile_applet` (`npm run build`), & `lint_applet` (`tsc --noEmit`): **PASSED**

## Latest Verified Test Results (2026-12-15)
- `npx tsx scripts/verify-vercel-deployment-e2e.ts`: **PASSED** (Verified `vercel.json`, `api/index.ts` bundle compilation, `/health` & `/health/ready` degraded/ready responses, path traversal guard, stateless `dev_1.*` HMAC developer sessions, strict same-origin browser CSRF bootstrap, and auto-derived Vercel HTTPS origin checks)
- `npm run test:cloud`: **PASSED** (66 passed, 1 skipped live DB test, 0 failed)
- `npx tsx scripts/verify-cloud-readiness-e2e.ts` & `npx tsx scripts/verify-enrollment-and-sync-e2e.ts`: **PASSED**
- `npx tsx scripts/verify-customer-table-order-e2e.ts`: **PASSED**
- `compile_applet` (`npm run build`) & `lint_applet` (`tsc --noEmit`): **PASSED**

## Latest Verified Test Results (2026-12-14)
- `npm run test:cloud`: **PASSED** (66 passed, 1 skipped live DB test, 0 failed)
- `npm run build:cloud`: **PASSED**
- `npx tsx scripts/verify-cloud-readiness-e2e.ts`: **PASSED** (Signed `BOH1` verification, `403 PROVIDER_CONTROLLED_MODE` self-switch block, forged token rejection, read-only Settings UI card, `/dev` claim & customer enrollment, Settings license activation, live outbox & bootstrap, and Developer local downgrade)
- `npx tsx scripts/verify-enrollment-and-sync-e2e.ts`: **PASSED** (Custom owner setup, Store Owner blocked from Developer API/`/unlock`, `/dev` Customer Enrollment & `This Instance Control` UI, live cloud sync push, and authoritative `refresh-entitlement` downgrade)
- `npx tsx scripts/verify-customer-table-order-e2e.ts`: **PASSED** (QR table menu isolation & KOT ordering regression)
- `npx tsx scripts/verify-sample-data-isolation-e2e.ts`: **PASSED** (All 10 business verticals)
- `npx tsx scripts/verify-liquor-shop-e2e.ts`: **PASSED** (Liquor Shop E2E & isolation)
- `npx tsx scripts/verify-restaurant-architecture-e2e.ts`: **PASSED** (Restaurant architecture & Retail regression)
- `compile_applet` (`npm run build`) & `lint_applet` (`tsc --noEmit`): **PASSED**

## Latest Verified Test Results (2026-12-12)
- `npx tsx scripts/verify-cloud-readiness-e2e.ts`: **PASSED** (Unit sanitization & checksum verification, local-only cloud sync block (`403 REMOTE_SUBSCRIPTION_REQUIRED`), real `server.ts` + Chromium UI Settings → Backups & Reset → Cloud Plan & Sync Readiness, active remote outbox recording on `writeDb()`, validated bootstrap package, and safe local downgrade)
- `npm run test:cloud`: **PASSED** (66 passed, 1 skipped live DB test, 0 failed — including `syncRoutes.test.ts` covering remote entitlement gates, idempotent bootstrap, closed-day & version conflicts, multi-device pull, and privileged provisioning)
- `npx tsx scripts/verify-liquor-shop-e2e.ts`: **PASSED** (All 16 Liquor Shop modules, 19 reports & sample isolation)
- `npx tsx scripts/verify-sample-data-isolation-e2e.ts`: **PASSED** (All 10 business verticals verified)
- `compile_applet` (`npm run build`), `npm run build:cloud`, and `lint_applet` (`tsc --noEmit`): **PASSED**

## Latest Verified Test Results (2026-12-09)
- `npx tsx scripts/verify-dietary-charges-e2e.ts`: **PASSED** (`inferDietaryType` unit tests + Playwright E2E covering Settings charges persistence, ItemsView dietary bifurcation & tabs, POS dietary chips & dynamic Dine-In/Parcel/Delivery charges, Munimji `MENU_BIFURCATE` DB persistence, and continuous multi-pause mic transcript accumulation)
- `npx tsx scripts/verify-restaurant-architecture-e2e.ts`: **PASSED** (Restaurant Kitchen Printers, Menu vs Purchase Stock separation, Delta KOT, Waiter RBAC, checkout, and Retail/Kirana regression)
- `npx tsx scripts/verify-table-and-party.ts`: **PASSED** (Unit checks + Playwright E2E covering Save to Table retention, Tables reopen, browser reload persistence, POS dropdown load, Print KOT auto-save, checkout cleanup, and 1280x560 Create Party drawer scrolling & visible Register Contact button)
- `npm run test:cloud`: **PASSED** (63 passed, 1 skipped, 0 failed)
- Previous 2026-12-05 checks (`service_center` install setup, login, Job Cards & Repairs intake, persistence across reload, Work modal update, Post GST Invoice): **PASSED**
- Previous 2026-11-26 checks (`GET /api/install-status`, `POST /api/tables/item`, `DELETE /api/tables/:id`, `POST /api/offers`, `POST /api/business/switch-vertical`): **PASSED**

## Manual Verification Procedures
- **Restaurant & Cafe Menu Items (Option A)**: In `restaurant` mode, open **Menu Items** in the Sidebar, verify hotel-specific KPI cards (Veg, Non-Veg & Egg, Sold Out) and 7-column menu table, create/edit a dish with Half/Full prices and Kitchen Station, toggle `Available` / `Sold Out` inline, and verify **Sales & POS** Quick-Pick Menu Board shows dietary filters, Half/Full quick-add buttons, Sold-Out blocking, and KOT kitchen station labels.
- **Installation Business Mode Lock**: On fresh install (when `data/install-lock.json` is absent), verify `InstallSetupView` prompts to choose and confirm the Business Mode. Afterward, open Settings → Business Profile & GST and verify Business Mode is read-only/locked. Reinstall/update preserves `data/install-lock.json`, whereas Windows uninstaller (`scripts/installer.nsh`) clears it.
- **Restaurant Table Management & Cleaning Lifecycle**: Open Restaurant Tables, create a custom table, settle a POS dine-in invoice against it (verify transition to `Needs Cleaning`), and click **Mark Cleaned** to return it to `Available`. Verify deleting all tables keeps the list empty rather than re-seeding defaults.
- **Offers & Cashback Schemes**: Open **Offers & Schemes** (from Sidebar or Settings → Customer Loyalty tab), create Cashback, Buy X Get Y, Percentage Discount, Flat Discount, or Bill Slab schemes, and toggle Active/Inactive status.

## Final Merged Branch Validation

The isolated `dev/finalmerged` branch runs the following checks without deploying to Vercel:

- `npm run lint` — TypeScript validation.
- `npm run test:release-channel` — stable/Beta installer identity, updater feed, and user-data isolation.
- `npm run test:table-orders` — table order normalization, draft persistence, restore, and settlement cleanup.
- `npm run test:cloud` — cloud foundation unit tests.
- `npm run build` — application and local server build.
- `npm run vercel-build` — Vercel API bundle build only; this does not create a deployment.
- `npx tsx scripts/verify-table-and-party.ts` — browser E2E for restaurant table save/reopen/reload/KOT/checkout and party drawer.
- `npm run test:e2e:cloud` — cloud browser E2E.

Stable desktop packaging continues to use the existing `package.json` build identity and GitHub updater. Pre-production Beta packaging uses `electron-builder.beta.cjs`, a separate installer identity/output folder, a rolling Beta update feed, and an isolated user-data directory.
