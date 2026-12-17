# CURRENT_TASK.md

## Current Status: COMPLETED & VERIFIED (Sandbox)
- **Feature**: Provider-Controlled Mode Enforcement, Dedicated Developer Super-Admin Portal (`/dev` / `/enroll`), and HMAC-Signed Licensing (`BOH1.*`)
- **Summary of Implementation**:
  1. **Signed License Token & Entitlement Engine (`src/server/licenseService.ts`)**: Generates and verifies `BOH1.<payload>.<hmac>` tokens via `BOH_LICENSE_SIGNING_SECRET` with expiration checks, claim validation, and disk entitlement HMAC integrity checks.
  2. **Dedicated Developer / Super-Admin Portal (`src/server/cloudEnrollmentRouter.ts`, `src/cloud/CloudEnrollment.tsx`)**: Strictly separated from customer store logins (`owner`/`admin` tokens/passwords are rejected with `401`). Accessible from any device at `/dev` or `/enroll` (`/cloud.html?view=dev`) with `Customers & Licenses` management (`local`, `remote`, `remote_enterprise`, suspend/activate, copy signed `BOH1` key) and `This Instance Control` (mode override and vertical lock release).
  3. **Provider-Locked Customer Settings & Setup (`src/server/localSyncReadiness.ts`, `SettingsView.tsx`, `InstallSetupView.tsx`, `CloudApp.tsx`)**: Self-switching `POST /api/cloud-sync/subscription` fails closed with `403 PROVIDER_CONTROLLED_MODE`; customer Settings renders a read-only mode card + **Apply License Key (`BOH1...`)** + **Refresh Cloud Entitlement**; public Cloud Login no longer links to Enrollment; first-run setup supports optional Provider Activation Key (defaulting to `local` when omitted).
  4. **PostgreSQL Migration & Supabase Runner (`docs/sql/017_developer_portal_and_signed_licenses.sql`, `scripts/migrate-supabase.ts`)**: Adds `public.platform_admins`, `public.developer_enrollments_registry`, `public.developer_issued_licenses`, and `app_private.get_shop_entitlement_snapshot` with Forced RLS, plus an idempotent `npm run db:migrate` script.
  5. **Vercel Serverless Production Hosting (`vercel.json`, `api/index.ts`, `src/server/vercelHandler.ts`, `.vercelignore`)**: Routes static multi-page frontend (`/` / `cloud.html` / `customer.html` / `/dev` / `/enroll`), Cloud API (`/api/auth/*`, `/api/context/*`, `/api/v2/*`, `/health/ready`) with auto-derived Vercel HTTPS origins + same-origin browser CSRF support, stateless HMAC Developer tokens (`dev_1.*`), and `/tmp` serverless storage isolation.
- **Verification**:
  1. `npx tsx scripts/verify-vercel-deployment-e2e.ts`: **PASSED** (Vercel JSON config, `api/index.ts` esbuild bundle, health probes, path traversal guard, stateless `dev_1.*` token check, non-wildcard developer CORS, auto-derived Vercel origin & same-origin browser CSRF bootstrap).
  2. `npm run test:cloud`: **PASSED** (66 passed, 1 skipped live DB test, 0 failed).
  3. `npx tsx scripts/verify-cloud-readiness-e2e.ts` & `npx tsx scripts/verify-enrollment-and-sync-e2e.ts`: **PASSED**.
  4. `npx tsx scripts/verify-customer-table-order-e2e.ts`: **PASSED**.
  5. `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`): **PASSED**.
- **Pending External Deployment Actions (Outside Sandbox)**:
  - Initialize/push to GitHub branch `phase one migration` once Git remote credentials/PAT are configured locally/CI (sandbox has no `.git` repository or GitHub PAT).
  - Configure `CLOUD_DATABASE_URL`, `BOH_DEV_USERNAME`, `BOH_DEV_PASSWORD`, and `BOH_LICENSE_SIGNING_SECRET` on the production server and apply `docs/sql/017_developer_portal_and_signed_licenses.sql` against Supabase/PostgreSQL.
