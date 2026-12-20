# Phase 1 — Current Repository Revalidation

**Audit date:** 2026-12-20  
**Repository:** `devrupeshgadkhe/Repo_billingOnHands`  
**Audited branch:** `main`  
**Audited head:** `9879f1a29f846171124828c090b58a05f7d38570`  
**Scope:** Revalidation of current main, desktop release, serverless persistence, cloud API security, Supabase migration readiness, and the `dev/finalmerged` integration candidate. No production database, customer data, Vercel configuration, or release was changed by this audit.

## Executive result

The Windows Electron release pipeline is now verified successful, but Billing On Hand is **not yet ready for a production multi-tenant SaaS cutover**. The current repository still has a local JSON workspace API exposed through the Vercel handler, while the separate PostgreSQL cloud API is not yet a complete replacement for that workspace. Several high-impact security and migration blockers remain.

## Verified release baseline

- Current `main` package version: **1.1.25**.
- Current `package-lock.json` root version: **1.1.25**; the earlier package/lock mismatch is resolved.
- GitHub Actions run `50609043531` completed successfully for commit `888b8ecf1774a84359ac33dd13873bb5dd7a497`.
- GitHub Release `v1.1.25` was published with `BillingOnHand-Setup-1.1.25.exe` and `latest.yml`.
- This proves the Windows packaging/release workflow, not cloud authorization, tenant isolation, or production database correctness.

## Current-main blockers

1. **Wildcard CORS remains in the local Express server.** `server.ts` returns `Access-Control-Allow-Origin: *`. The Vercel handler routes ordinary local workspace API requests into this server.
2. **Whole database state is exposed by `GET /api/db`.** The handler returns the full `db.json` state without a route-local authentication or tenant/shop authorization check.
3. **Serverless state is global, not tenant-scoped.** `src/server/serverlessWorkspaceStore.ts` stores the keys `db`, `sessions`, `install_lock`, and `cloud_sync_config` in one shared `public._boh_serverless_state` table keyed only by `state_key`. There is no tenant ID or shop ID in the key or query. Multiple SaaS tenants routed through this workspace would share the same JSON state and session file.
4. **Vercel continues to route most local APIs to the JSON workspace.** Only the dedicated cloud paths are routed to the PostgreSQL cloud application. The existing app's full set of local routes has not been converted to tenant-scoped cloud repositories.
5. **Persistence failures are swallowed.** `writeDb()` logs filesystem errors but does not propagate failure to callers. The serverless flush path also logs and suppresses PostgreSQL errors, so a mutation may appear successful without a durable write.
6. **Default/demo credentials remain in source paths.** Demo owner credentials must remain isolated from real tenant registration and must never become a production authentication fallback.
7. **Cloud runtime role validation is not enforced in the Vercel handler.** `startCloudServer()` calls `assertCloudRuntimeDatabaseRole()`, but `vercelHandler.ts` creates the cloud application directly with `createCloudApplication()` and does not run that assertion. The Vercel deployment therefore lacks the same fail-closed runtime-role check.
8. **Supabase migration role provisioning is inconsistent.** `004_rls_security_draft.sql` creates and grants custom roles such as `billing_app_runtime` and `billing_rls_guard`. The `migrate-supabase.ts` runner strips all `CREATE ROLE` statements before applying SQL, then still attempts grants to those roles. Unless those roles are provisioned separately, migration 004 fails. The migration runner must not be treated as production-ready until this is resolved and tested against a disposable Supabase project.
9. **Cloud login currently requires email.** The cloud auth route and schema use `email` / `email_normalized`. If the product's username-only login requirement remains in force, this cloud auth implementation does not meet that requirement and must be redesigned before adoption.
10. **The SQL files remain drafts.** The existence of migrations, RLS policies, and tests does not prove that the complete schema has been applied successfully to the intended managed PostgreSQL provider.

## Integration candidate review

- `dev/finalmerged` is now **266 commits ahead and 5 commits behind** `main`; it remains diverged.
- The branch contains a large set of cloud API, restaurant, Munimji, Vercel, and Electron changes. It must not be merged wholesale without controlled reconciliation.
- Its earlier validation run `50584419663` failed at the Digital Munimji restaurant E2E check because the AI table-order flow wrote legacy `currentOrderItems` while the canonical POS/normalizer used `runningItems`.
- Commit `377394f52a58ad646ed5f7a8c6ffb3c41c853295` on the existing `dev/finalmerged` branch aligns Munimji table-order save/settle, normalizer compatibility, POS checks, table-card item counts, and regression coverage with canonical running-order fields.
- Validation run `50610200038` for that commit was still in progress at the time of this revalidation. TypeScript validation, unit tests, cloud foundation tests, web/backend build, Vercel bundle build, and Vercel handler E2E had completed successfully; the full browser E2E and Windows beta installer jobs had not yet reported final conclusions.
- No candidate branch merge, rebase, force-push, or deletion was performed.

## Phase 1 exit gates

- [x] Revalidate current main commit and package/lockfile versions.
- [x] Verify the current Windows Electron release workflow and published release.
- [x] Recheck wildcard CORS, whole-database API exposure, and local persistence behavior.
- [x] Inspect serverless state synchronization and confirm it is not tenant/shop scoped.
- [x] Review cloud auth, tenant membership, transaction context, and Vercel runtime wiring.
- [x] Identify the Supabase custom-role migration mismatch.
- [x] Reproduce and patch the Munimji running-order field mismatch on the integration candidate.
- [ ] Complete the integration candidate's full browser E2E and Windows beta validation.
- [ ] Replace or isolate the global serverless JSON workspace with authenticated tenant/shop-scoped persistence.
- [ ] Enforce authorization on every Vercel-exposed workspace route; do not expose `/api/db` as a public whole-database endpoint.
- [ ] Replace wildcard CORS with an explicit policy suitable for both Electron/local use and the cloud app.
- [ ] Make durable write/flush failures visible to callers and prevent success responses after failed persistence.
- [ ] Align cloud authentication with the required username/employee identity model, if username-only login remains the product requirement.
- [ ] Repair and validate managed-Postgres role provisioning, RLS, and migration execution on a disposable project.
- [ ] Reconcile the 266-commit branch by reviewed patches; do not merge unrelated history.
- [ ] Establish regression coverage for retail, restaurant, Electron, cloud auth, tenant isolation, sync concurrency, and restore.

## Decision

Keep `main` and the published `v1.1.25` desktop release stable. Do not deploy the current serverless JSON workspace as a multi-tenant SaaS backend and do not merge `dev/finalmerged` wholesale. The next implementation milestone is tenant-scoped, authenticated persistence and safe integration of the reviewed cloud modules.

