# CURRENT_TASK.md — Live Development State

## Current Task Information
- **Task ID**: TASK-011
- **Objective**: Make Billing On Hand 100% Cloud-Ready under a single shared PostgreSQL database architecture partitioned by `clientId` (`tenant_id` + `shop_id`), storing cloud data strictly for active Remote Plan subscribers while keeping non-subscribers 100% local, with full local-to-cloud bootstrap & delta sync readiness, end-to-end tests, and push to `cloud-migration-phase1`.
- **Status**: COMPLETED & VERIFIED
- **Current Branch**: `cloud-migration-phase1`

## Completed Work
- **PostgreSQL Multi-Tenant Subscription & Sync Schema (`docs/sql/016_selective_cloud_sync_and_subscriptions.sql`, `docs/sql/tests/009_selective_cloud_sync_tests.sql`)**:
  - Added `client_id` external identity on `public.tenants` and created `public.tenant_subscriptions` (`local` vs `remote` / `remote_enterprise` entitlement gate).
  - Implemented `SECURITY DEFINER` database guard `app_private.has_active_remote_subscription(uuid)` and `app_private.resolve_remote_client_context(text)` with forced RLS isolation across `client_sync_devices`, `sync_shop_watermarks`, `sync_inbox`, `sync_change_log`, `shop_sync_snapshots`, and remaining local parity tables (`liquor_wholesale_sales`, `liquor_wholesale_sale_lines`, `liquor_rate_overrides`, `liquor_returns`, `liquor_payments`, `kitchen_stock_issues`).
- **Cloud Sync API, Entitlement Enforcement & Provisioning (`src/server/cloud/`)**:
  - Updated `shopAuthorization.ts` with `sync.read`, `sync.push`, and `sync.bootstrap` capabilities.
  - Added `CloudSubscriptionError` (`REMOTE_SUBSCRIPTION_REQUIRED`) and `withAuthorizedRemoteSyncTransaction` in `tenantTransaction.ts`.
  - Created `syncService.ts`, `syncRoutes.ts`, and `provisioningService.ts`, mounted via `cloudServer.ts`, supporting `/sync/status`, `/sync/devices/register`, idempotent `/sync/bootstrap` (with reconciliation & checksum checks), `/sync/push` (outbox deduplication, closed-day guard, optimistic version conflict detection), and `/sync/pull`.
- **Local Cloud-Readiness Engine & Settings UI (`src/server/localSyncReadiness.ts`, `server.ts`, `src/components/SettingsView.tsx`, `.env.example`)**:
  - Added `data/cloud-sync-config.json` (`clientId` + `deviceId`, defaulting to `planTier: "local"`, `cloudSyncEnabled: false`), pre-migration validation (`validateDatabaseForCloudMigration`), password stripping (`sanitizeDatabaseForCloudSnapshot`), dormant outbox queue (`recordLocalWriteOutboxIfRemote` in `writeDb()`), and `/api/cloud-sync/*` endpoints.
  - Added the **Cloud Plan & Sync Readiness** panel inside `SettingsView.tsx` → `Backups & Reset`.

## Tests Executed & Results
- `npm run test:cloud`: **PASSED** (66 passed, 0 failed; 1 skipped live DB test when `TEST_CLOUD_DATABASE_URL` is unset, including new `src/server/cloud/syncRoutes.test.ts`).
- `npx tsx scripts/verify-cloud-readiness-e2e.ts`: **PASSED** (local-only outbox/bootstrap block, credential sanitization, real `server.ts` + Chromium UI Settings Cloud Readiness & plan persistence, active remote outbox recording, bootstrap package, clean downgrade).
- `npx tsx scripts/verify-liquor-shop-e2e.ts`: **PASSED** (Zero regression across all 16 Liquor Shop modules, 19 reports & sample isolation).
- `npx tsx scripts/verify-sample-data-isolation-e2e.ts`: **PASSED** (All 10 business verticals verified).
- `compile_applet` (`npm run build`), `npm run build:cloud`, and `lint_applet` (`tsc --noEmit`): **PASSED** (Zero errors).
