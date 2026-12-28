# Billing On Hands — Current Environment & Verification Status

**Last verified:** 2026-12-25  
**Repository:** `devrupeshgadkhe/Repo_billingOnHands`  
**Branch:** `main`  
**Application source SHA used by the latest Production deployment:** `d9839306c1adc82d75c031ffbe3117be402c1ea7`  
**Note:** Subsequent commits on `main` update context documents only; fetch the live `main` ref for the current documentation HEAD.  
**Rule:** This file records the latest live environment facts. Historical sections in older documents must not override it.

## Active Supabase PostgreSQL project

- Organization: `dxrcrmfhiisxlilrlauq`
- Project: `Billing-On-Hands`
- Project ref: `eopbuxayflecxeusvhyi`
- Region: `ap-south-1`; PostgreSQL `17.12`; last observed project status `ACTIVE_HEALTHY`.
- Transaction Pooler: `aws-1-ap-south-1.pooler.supabase.com:6543`.
- This is the only active Supabase project. Older refs `edjrxshkxvoctsvtbbwp` and `nnnjhfdjwkdzwwqnzjiq` are obsolete.
- Repository migrations `docs/sql/001` through `027` have been applied. The `boh_migrations.schema_migrations` table records the 27 exact migration filenames.
- Verified inventory: 74 public tables; all 74 have RLS enabled and forced; 71 public RLS policies; 27 migration-history rows; 0 application rows at the last count; Supabase Issues check had no warning/critical findings.
- Runtime roles: `billing_migration_owner` NOLOGIN/NOBYPASSRLS; `billing_rls_guard` NOLOGIN/BYPASSRLS; `billing_app_runtime` NOLOGIN/NOBYPASSRLS; `billing_app_login` LOGIN/NOBYPASSRLS and member of `billing_app_runtime`.
- A read-only role-catalog audit of `billing_app_login` reported the intended least-privilege attributes: no superuser, RLS bypass, create-role/create-db/replication, guard/migration-owner membership, unexpected memberships, public-table ownership, schema/database CREATE, or protected identity-table privileges. This query was executed through the Supabase administrative SQL connection; it does **not** prove that the Vercel runtime successfully authenticates as this login.

## Active Vercel project and deployment

- Project: `billing-on-hands-cloud`; project ID `prj_rOTD5XrKrcTrB3g7tRiVHy04ZOYk`; team `team_CQcoP8XxmknjPSewmdZXEGNG`.
- Production alias: `https://billing-on-hands-cloud.vercel.app`.
- Production env-key inventory confirms keys exist: `CLOUD_DATABASE_URL`, `DATABASE_URL`, `BOH_STORAGE_MODE`, `CLOUD_ALLOWED_ORIGINS`, `CLOUD_TRUST_PROXY_HOPS`. Secret values were intentionally not decrypted or read; key existence does not prove their contents are correct.
- Latest redeployment: `dpl_HXXzCWnWmJxUWWcyNT24GuU2dGF8`; state `READY`; source `main` at `d9839306c1adc82d75c031ffbe3117be402c1ea7`; production aliases were assigned.
- Actual request to `GET /health/ready` returned HTTP 503: `{"status":"not_ready","database":"runtime_role_unverified"}`.
- `src/server/vercelHandler.ts` maps any failure from the Cloud runtime role verification call to this response. The endpoint therefore does **not** currently prove database readiness. The handler does not expose the underlying exception; the precise cause remains unresolved.
- The role-catalog audit is consistent with the intended role design, but it was not executed as `billing_app_login`. The Vercel secret value, password correctness, actual connection identity and runtime role assertion remain unverified. Do not request or record the database password in chat or repository files.
- Do not claim Cloud DB connected, Cloud API ready, production go-live, or tenant CRUD verified until the canonical `/health/ready` endpoint returns HTTP 200 with `{"status":"ready","database":"connected"}` and a real authenticated Cloud workflow is verified.

## Current CI evidence

- PostgreSQL Schema Draft Validation #153 / run `51774647413`: SUCCESS on commit `e9f5bf33fec3eab77742bbfbf2b5c4edf0ebc82e`.
- Windows Electron #647 / run `51774647357`: SUCCESS on commit `e9f5bf33fec3eab77742bbfbf2b5c4edf0ebc82e`.
- Cloud Authentication PostgreSQL Integration #678 / run `51774642867`: SUCCESS on commit `e1f83e9ef2312698b0937b24b100430f94795a9f`.
- These are the latest observed workflow results for the PostgreSQL 17 matrix changes. They are not a Vercel runtime readiness test.
- The latest main commit `d983930...` is documentation-only after the CI-triggering commits. Do not claim a new Cloud Frontend workflow ran on that docs-only commit unless live Actions evidence confirms it.

## Immediate next actions

1. Diagnose why the production Cloud function cannot complete its runtime DB connection/role assertion. Inspect the Vercel Production `CLOUD_DATABASE_URL` configuration privately in Vercel; never copy its secret value into chat or Git.
2. Verify the connection authenticates specifically as `billing_app_login` and that the live role assertion succeeds. If a credential needs rotation, do it privately and redeploy only after confirming the secret is correct.
3. Re-test `/health/ready`; then test Cloud CSRF/login, tenant/shop isolation and a non-destructive CRUD workflow before calling the deployment operational.
4. Keep local JSON/Electron behavior unchanged, SQLite opt-in, LAN loopback-only, no production data writes, no destructive migration, and no automatic inbound billing-state merge without explicit approval and invariant tests.
5. Continue only in this original repository and `main`; do not use the scratch repository or create unnecessary branches/PRs.

## Context-document maintenance contract

- Read this file, `docs/AI_HANDOFF.md`, and the newest `docs/AI_WORK_LOG.md` entry before every continuation.
- When facts change, update this status file and the relevant runbook/setup/architecture/roadmap document in the same documentation batch.
- `AI_HANDOFF.md` is the short actionable handoff; `AI_WORK_LOG.md` is append-only evidence/history; `CURRENT_TASK.md` is the immediate task pointer.
- Never leave conflicting statements such as “database not provisioned” or “no deployment exists” in active setup/runbook guidance once contradicted by this file. Historical entries may remain only when clearly dated and superseded.
- Record exact commit SHAs, workflow run IDs, deployment IDs, verification output and unresolved blockers. Never store secrets.


## Repository verification — 2026-12-27 (not a production deployment verification)

- Latest Wine Shop multi-tax application code on main: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Cloud Frontend Validation run `52098703324`: SUCCESS.
- Cloud Authentication PostgreSQL Integration run `52098703310`: SUCCESS on PostgreSQL 15, 16 and 17.
- Windows Electron run `52098703325`: PENDING at the time of this note. Electron packaging/release for this source is not yet verified.
- This batch made no Supabase production migration and no customer-data writes. The latest known Production deployment SHA and `/health/ready` status above remain unchanged; do not infer production deployment or Cloud DB readiness from GitHub CI.


## Repository CI update — 2026-12-27 (not a production deployment verification)

- Latest observed main HEAD: `9fd74a53a0e6dec1067a60584fa5950ac190cc42` (automated v1.1.306, `[skip ci]`). The tax-purchase source SHA remains `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Cloud Frontend Validation run `52098703324`: SUCCESS.
- Cloud Authentication PostgreSQL Integration run `52098703310`: SUCCESS on PostgreSQL 15, 16 and 17.
- Windows Electron run `52098703325`: SUCCESS. All installer and SQLite smoke/release steps completed.
- These results verify repository CI only. They do not change the last known Vercel production source/readiness result: `GET /health/ready` last recorded HTTP 503 `runtime_role_unverified`. No live production deployment or DB connection was tested in this continuation.
- Sales-tax integration remains outstanding; see the current Wine Shop sales-tax audit in `docs/AI_HANDOFF.md` and the latest work-log entry. No production migration or customer data write occurred.


## Repository CI and Wine Shop sales-tax audit — 2026-12-27

- Latest verified Wine Shop purchase-side application source SHA: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d` (documentation commits may advance `main` independently).
- Cloud Frontend Validation run `52098703324`: SUCCESS; job `validate-cloud-frontend` completed successfully.
- Cloud Authentication PostgreSQL Integration run `52098703310`: SUCCESS on PostgreSQL 15, 16 and 17.
- Windows Electron run `52098703325`: SUCCESS; `build-windows` completed successfully. This verifies the CI packaging workflow for the purchase-side source, not production deployment or live Electron installation on a customer device.
- Sales-tax audit findings: Cloud Counter Sale currently posts quantity × unit-rate totals without sale-tax inputs/snapshots. Cloud Wholesale Sale currently writes invoice-line tax_amount as zero and uses untaxed subtotal for invoice total and party ledger. CloudOperations exposes tax rows only for Purchase Inward. Sales-side implementation remains outstanding.
- No Supabase production migration/customer-data write or Vercel deployment was performed in this audit. The production deployment SHA and `/health/ready` result documented above are unchanged; do not infer Cloud DB readiness from CI success.


## Smart Scan restoration — 2026-12-27 (CI pending; not a production deployment)

- The original Gemini invoice-scanning backend and reusable UI components are present in the repository. Liquor Shop's dedicated Purchase Entry screen was missing the UI integration.
- Restored a quota-gated **Smart Scan** entrypoint in LiquorPurchasesView via commit 48dff15e6ac48c1a0d5589f6e8d660e82e41ed43. Reuses existing /api/ai/quota-status and InvoiceUploadModal review/camera workflow.
- Scanned supplier, invoice number/date, product matches, case/bottle quantity, rate and discount populate the draft only. User review is mandatory before posting. GST is mapped only to an exact active configured purchase rule; uncertain mappings are flagged.
- CI runs: Cloud Frontend Validation 52104168107 queued; Windows Electron 52104168169 in progress at last observation. No local build/tests executed. Do not infer CI success, production deployment, or live scanner quota availability.
- No production DB, Supabase schema, customer data, secrets or Vercel deployment changed.


## Smart Scan naming parity — 2026-12-27

- Standard Sales and Purchase invoice screens already used the quota-gated AI invoice scanner; the visible action was named “Scan Bill”. Commit 5bee43fd8a998c45a886cd1d31fbf04b978d4f56 changes the action/tooltip to “Smart Scan”.
- Dedicated Liquor Shop Purchase Entry integration is in 48dff15e6ac48c1a0d5589f6e8d660e82e41ed43. CI still pending/in progress at last inspection; no local test/build or production deployment verification.


## 2026-12-28 — Current CI and production deployment verification

- Latest observed main HEAD: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated release version v1.1.333).
- Cloud Frontend Validation `52218188400`: SUCCESS for Tax Settings UI source `54a505900a62e54ba7ecfd4d94f256618e980d44`.
- Windows Electron `52218188435`: SUCCESS for the same source.
- Current main Vercel production deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC` for SHA `2b5919e5c23acd8172ddc460bbfeb749b362751f`: READY. Earlier deployment for `54a5059` was CANCELED as superseded, not a failed current deployment.
- This confirms CI and deployment state only; it does not validate live Liquor sale-tax posting or Supabase production schema. No DB migration/customer data write or manual deployment was performed.
- Next priority remains Cloud Counter/Wholesale sale-tax integration, immutable line snapshots, returns/report/daily-close reconciliation, then Cloud Smart Scan and Munimji parity.


## 2026-12-28 — Liquor sales-tax implementation and current release state

- Main source SHA: 91881ecaf82dc9274bb904844833797553b23cfb; main HEAD after automated version bump: d201bfa3c96676f43ab37ad89a65cb2d05d02ed3 (v1.1.335).
- Supabase project eopbuxayflecxeusvhyi: additive migration 20261228041129 liquor_sale_tax_snapshots applied. New counter sale tax snapshot/header columns verified; repository migration history includes 028 and 029. SQL test 018 passed on live project and in Cloud PG integration. No customer transaction data was changed.
- Cloud Frontend Validation 52222721278: SUCCESS, including browser E2E. Cloud Authentication PostgreSQL Integration 52222716289: SUCCESS on PostgreSQL 15/16/17. PostgreSQL Schema Draft Validation 52222613881: SUCCESS.
- Windows Electron workflow 52222721392: in progress at installer packaging; SQLite migration/persistence/network tests, TypeScript and web/Express build steps completed successfully. Installer build, Electron SQLite smoke and GitHub release upload pending.
- Vercel production deployment dpl_5odM15Aszxb4Wi4BVaJR1819U4kv for SHA d201bfa: READY; alias billing-on-hands-cloud.vercel.app verified to this deployment. No error/fatal runtime logs found in the last 10-minute query window. Do not equate READY with DB readiness; /health/ready was not retested (last known 503 runtime_role_unverified).
- Sales tax integration now covers Cloud Counter Sale, Wholesale Sale, original-snapshot Wholesale Sale Return and Tax Components reporting. It does not yet mean the entire Liquor module is complete. Owner must configure verified tax rules; no statutory rates are seeded. TCS declaration evidence, counter return, daily-close tax summary, print tax breakdown, Cloud Smart Scan, Cloud Munimji and local/offline tax parity remain.
