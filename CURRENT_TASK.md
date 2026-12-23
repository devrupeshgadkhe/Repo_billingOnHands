<!-- Current continuation source of truth: docs/AI_HANDOFF.md and newest docs/AI_WORK_LOG.md. -->
## 2026-12-23 — Local device route integration (CI pending)

- Extracted paired-device HTTP endpoints into `src/server/localDeviceRouter.ts`; integrated the router into `server.ts`.
- Added route-level tests for authorization, invalid credentials, one-time pairing, replay, expiry, device listing, session binding and revoke/session invalidation.
- UI visibility now matches backend Owner/Admin-only policy.
- Commits: `5b203b35a6cfdef730b9582031fd43a587bc19e5`, `a0381bdeddd2c9b735ea81545f8d63b54b6240e9`.
- Run #525 failed on a shared-test-state assertion; fixed in the latter commit. Run #526 (`51336007698`) queued. Do not mark verified until CI passes.
- No production data/schema/deployment changed; LAN remains loopback-only.


## 2026-12-23 — Pairing endpoint rate-limit hardening (CI pending)

- Rechecked Run #520 (`51330614092`): SUCCESS, all 17 steps passed including SQLite/network tests, TypeScript, web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Added process-local sliding-window rate limits to unauthenticated device pairing: 8 attempts per 15 minutes per source IP and source+username; HTTP 429 + Retry-After. Added bounded key cardinality and tests; registered tests in Windows CI.
- Commits: `1f022b26`, `f6492a9e`, `aceb929a`, `a9dcdedb`.
- This limiter is process-local and resets on restart; it is not LAN/multi-process protection. LAN remains loopback-only. CI for this batch is pending.

<!-- Current continuation source of truth: read docs/AI_HANDOFF.md and newest docs/AI_WORK_LOG.md first. Older entries below are historical checkpoints and may be stale; do not restart completed work. Use docs/AI_CONTINUATION_PROMPT.md for the reusable prompt. -->

## 2026-12-23 — SQLite-backed local authentication metadata (CI pending)

- Previous device-pairing workflow 51324543506 completed successfully across all 17 main steps.
- Added checksummed transactional metadata persistence to the SQLite store. When SQLite mode is selected, session token digests, pairing-code digests, device identities and revocations use SQLite metadata; legacy JSON registries are imported without deleting their source files.
- Added restart tests for device-bound sessions and pairing/revocation, plus metadata checksum tampering tests. Device revocation is checked again when a session is verified.
- JSON mode remains unchanged/default. LAN binding remains loopback-only. This batch is pending CI; no production DB or customer data was modified.

## 2026-12-23 — Local device pairing implementation (CI pending)

- Both previous auth hardening Windows runs 51321575967 and 51321832975 completed successfully, including local security tests, TypeScript, web/backend build, Windows installer, Electron SQLite smoke, metadata, and release publishing.
- Added LocalDeviceRegistry with SHA-256-only one-time pairing-code storage, 10-minute expiry, replay prevention, device identity records, revocation, atomic writes, and fail-closed corruption handling.
- Added owner/admin-only local pairing-code issuance and device management routes; pairing requires a valid store username/password and consumes the one-time code before issuing a device-bound session. Session store supports device binding and per-device revocation.
- Added registry/session tests to the Windows CI suite. This new batch is not verified until the latest CI completes.
- Device/pairing/session state is still held in separate local JSON files; SQLite integration, device-management UI, complete route-level RBAC, and two-client LAN E2E remain unfinished. LAN remains loopback-only. No production database or customer data was modified.

## Latest Continuation Checkpoint — 2026-12-23

- **Authoritative repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main`.
- **Latest verified Windows Electron workflow:** run `51193249919` completed successfully on retry. SQLite migration/persistence/network-policy checks, TypeScript validation, web/backend build, Windows installer, Electron SQLite migration/restore/restart smoke test, release metadata, and GitHub Release publishing all passed.
- **New local security work on main:** session tokens are opaque and stored as SHA-256 digests, sessions expire after 30 days, writes use restrictive file permissions and atomic replacement, and legacy plaintext session keys are migrated while valid unexpired sessions remain usable. Local user directory/role/password administration now requires a live owner/admin or explicitly permitted manager session; managers cannot administer elevated accounts. Local profile updates require the session to match the account being updated, and password/role changes revoke prior sessions.
- **Current verification:** new session lifecycle/security tests are included in the Windows workflow. Latest run `51321832975` is pending on the latest auth fixes; an earlier attempt exposed a missing `randomBytes` import used by password hashing, which was restored. Do not treat this auth batch as verified until the latest run's session tests, typecheck, build, Electron smoke, and release steps pass.
- **Safety:** local API remains loopback-only. LAN pairing, device-bound sessions, full endpoint-level RBAC, and multi-client LAN E2E remain unfinished. SQLite remains opt-in; JSON remains the default. No production database or customer data was modified.

---

# CURRENT_TASK.md

## Latest Continuation Checkpoint — 2026-12-22

- **Authoritative repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Do not switch to `Billing-On-Hands-2.0` or modify it as part of this project.
- **Checkpoint commit:** `79a5357b1c398be7bf9c9d99e35686f61bad001a`.
- **Recent verified development:** cloud payment allocation/reversal history now exposes allocated, reversed, and net allocated amounts with read-only reversal details; migration runner includes a read-only `--check-history` diagnostic. The latest migration runner history work is covered by `scripts/migrationHistory.test.ts`.
- **Latest Cloud PostgreSQL CI:** workflow run `50997468465` passed on PostgreSQL 15 and 16. Both jobs passed the new legacy-only migration-history diagnostic, unit tests, migration reconciliation tests, cloud API/web builds, browser workflow tests, tenant discovery, catalog/stock integrity, restaurant order integrity, and PostgreSQL auth integration.
- **Read-only production database inspection:** original Supabase project `nnnjhfdjwkdzwwqnzjiq` is `ACTIVE_HEALTHY` in `ap-south-1`. Its legacy `public._boh_schema_migrations` table has six filenames that match `docs/sql/001_...sql` through `006_...sql`; canonical `boh_migrations.schema_migrations` is absent. No production schema, migration history, or customer data was changed.
- **Vercel:** project lookup filtered to this repository returned no project. Do not claim a live Vercel deployment is verified.
- **Electron:** run `50997211268` was still building the Windows installer at the time of this checkpoint. Its SQLite migration/persistence test, TypeScript validation, web/Express build, and icon check had passed; the final `.exe` packaging and release upload were not yet verified by that run. An earlier run `50994034880` had passed the full Electron build/release workflow.
- **Next engineering priorities:** harden payment reversal concurrency/locking and idempotency; verify stock, party-ledger, and loyalty reversal uniqueness/eligibility; add fault-injection and end-to-end acceptance coverage; rehearse migration-history reconciliation on a disposable clone before any operator-approved production migration.
- **Safety:** production migrations/data writes and production deployment remain approval-gated. Keep local/offline storage and cloud tenant isolation intact.


## Current Status: COMPLETED & VERIFIED (Sandbox)
- **Feature**: Provider-Controlled Mode Enforcement, Dedicated Developer Super-Admin Portal (`/dev` / `/enroll`), and HMAC-Signed Licensing (`BOH1.*`)
- **Summary of Implementation**:
  1. **Signed License Token & Entitlement Engine (`src/server/licenseService.ts`)**: Generates and verifies `BOH1.<payload>.<hmac>` tokens via `BOH_LICENSE_SIGNING_SECRET` with expiration checks, claim validation, and disk entitlement HMAC integrity checks.
  2. **Dedicated Developer / Super-Admin Portal (`src/server/cloudEnrollmentRouter.ts`, `src/cloud/CloudEnrollment.tsx`)**: Strictly separated from customer store logins (`owner`/`admin` tokens/passwords are rejected with `401`). Accessible from any device at `/dev` or `/enroll` (`/cloud.html?view=dev`) with `Customers & Licenses` management (`local`, `remote`, `remote_enterprise`, suspend/activate, copy signed `BOH1` key) and `This Instance Control` (mode override and vertical lock release).
  3. **Provider-Locked Customer Settings & Setup (`src/server/localSyncReadiness.ts`, `SettingsView.tsx`, `InstallSetupView.tsx`, `CloudApp.tsx`)**: Self-switching `POST /api/cloud-sync/subscription` fails closed with `403 PROVIDER_CONTROLLED_MODE`; customer Settings renders a read-only mode card + **Apply License Key (`BOH1...`)** + **Refresh Cloud Entitlement**; public Cloud Login no longer links to Enrollment; first-run setup supports optional Provider Activation Key (defaulting to `local` when omitted).
  4. **PostgreSQL Migration & Supabase Runner (`docs/sql/017_developer_portal_and_signed_licenses.sql`, `scripts/migrate-supabase.ts`)**: Adds `public.platform_admins`, `public.developer_enrollments_registry`, `public.developer_issued_licenses`, and `app_private.get_shop_entitlement_snapshot` with Forced RLS, plus an idempotent `npm run db:migrate` script.
  5. **Vercel Serverless Production Hosting (`vercel.json`, `api/index.ts`, `src/server/vercelHandler.ts`, `.vercelignore`)**: Routes static multi-page frontend (`/` / `cloud.html` / `customer.html` / `/dev` / `/enroll`), Cloud API (`/api/auth/*`, `/api/context/*`, `/api/v2/*`, `/health/ready`) with auto-derived Vercel HTTPS origins + same-origin browser CSRF support, stateless HMAC Developer tokens (`dev_1.*`), and `/tmp` serverless storage isolation.
- **Verification (2026-12-18)**:
  1. `SUPABASE_TEST_URL=... npx tsx scripts/verify-production-readiness-e2e.ts`: **PASSED** (All 11 business verticals clean-start isolation audit, Playwright browser F5 refresh persistence & UI isolation, and live Vercel `api/bundle.mjs` + Supabase PostgreSQL multi-container cold-start survival with `/health/ready` 200).
  2. `npx tsx scripts/verify-vercel-deployment-e2e.ts`: **PASSED** (`vercel.json`, `api/bundle.mjs`, health probes, traversal guard, stateless `dev_1.*` auth, non-wildcard developer CORS, auto-derived Vercel origin & same-origin CSRF).
  3. `npx tsx scripts/verify-sample-data-isolation-e2e.ts`: **PASSED** (Restaurant & Medical Playwright sample flows + Settings wipe/reload + 10-vertical sample isolation audit).
  4. `npx tsx scripts/verify-liquor-shop-e2e.ts`: **PASSED** (Full Liquor Shop workflows + 19 reports + sample isolation).
  5. `npx tsx scripts/verify-restaurant-architecture-e2e.ts`: **PASSED** (Restaurant multi-kitchen, delta KOT, waiter RBAC & Retail regression).
  6. `npx tsx scripts/verify-cloud-readiness-e2e.ts`: **PASSED**.
  7. `npm run test:cloud`: **PASSED** (66 passed, 1 skipped, 0 failed).
  8. `npm run vercel-build`, `compile_applet` (`npm run build`), and `lint_applet` (`tsc --noEmit`): **PASSED**.
- **Fixes Applied for Production Deployment**:
  - Durable PostgreSQL mirror (`src/server/serverlessWorkspaceStore.ts`) syncing `install-lock.json`, `db.json`, `sessions.json`, and `cloud-sync-config.json` to `public._boh_serverless_state` on Vercel serverless containers so refreshes and cold starts never reset Business Mode or lose data.
  - Managed Supabase TLS compatibility for `db.*.supabase.co` on Vercel (`src/server/cloud/cloudServer.ts`, `src/server/cloud/dbPool.ts`, `src/server/vercelHandler.ts`).
  - Removed cross-mode `Apex Electro-Tech Systems` fallback in `normalizeDatabaseState()` (`server.ts`), cleaned `/data/db.json` to a blank initial store, added `Cache-Control: no-store` on `/api/install-status` and `/api/db`, clamped mode-specific tabs in `App.tsx`, excluded non-stock dishes from low-stock alerts in `DashboardView.tsx`, and strictly isolated the restaurant dining bar in `InvoicingView.tsx`.
  - Ready and merged `phase-one-migration` -> `main`.

