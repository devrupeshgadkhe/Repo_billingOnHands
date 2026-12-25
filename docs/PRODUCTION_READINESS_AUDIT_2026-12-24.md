> **Latest verification addendum (2026-12-24):** A local API security batch added cookie-backed local sessions, a global session gate for business APIs, explicit public QR/health exceptions, owner/admin guards for sensitive operations, password-hash redaction and authenticated frontend bootstrap. Cloud Frontend Validation #360 (`51538697851`) passed all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`. Windows Run #555 (`51538339883`) refreshed to that source (version commit `4cff021b053c8ffd5285167681d364e1bce9a116` has it as parent); local security tests, TypeScript, Web/API build and icons passed, but Windows packaging was still in progress at last poll. Run #557 (`51538698060`) is pending. Readiness scores remain unchanged pending full Electron smoke/release and because granular role-capability enforcement/data minimization across every local API is still incomplete: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall 50%. This is not a penetration test or production certification.

> **Latest verification addendum (2026-12-24):** This addendum supersedes older run-state statements below where they conflict. Cloud Frontend Validation #348 (`51533647426`) passed all 15 steps on source commit `7d311d14a51651decba0ea67fc1ff0030c7ba38b`. New SQLite storage tests now exercise JSON import/write/reopen for all 11 modes currently registered in `BUSINESS_TYPES`, plus simulated app data persistence across upgrade/rollback and static NSIS retention checks. Windows Run #538 (`51533544318`) had passed SQLite/local security tests, TypeScript, Web/API build and icon validation but remained in Windows packaging at last poll; Run #539 (`51533647244`) was pending for corrected latest source. Therefore readiness scores are intentionally unchanged: Local 70%, Cloud 55%, LAN 0%, operations 30%, controlled client delivery 63%, overall 50%. This test batch is not full vertical E2E or an actual installer rollback drill. Recheck live Actions before treating Windows acceptance as complete.

# Production and Client Delivery Readiness — 2026-12-24

Repository: `devrupeshgadkhe/Repo_billingOnHands`  
Branch: `main`  
Assessment type: conservative engineering estimate from source, test coverage, GitHub Actions and read-only deployment discovery. This is not a production certification, penetration test or measured feature-completion statistic.

## Current estimates

| Readiness dimension | Estimate | Interpretation |
|---|---:|---|
| Local single-PC / Electron | **70%** | Broad local business functionality, security and release automation exist; SQLite is opt-in and full all-mode/upgrade/real-customer recovery acceptance remains open |
| Cloud SaaS | **55%** | Separate Cloud UI/API, tenant/RLS authorization, PostgreSQL integration and business workflows exist; parity, current Cloud bundle CI and actual original-repo Vercel deployment are not yet verified |
| LAN Host/Client | **0%** | Deliberately disabled; local server remains loopback-only |
| Production operations/governance | **30%** | Windows release CI is strong, but original-repo Vercel project/deployment is not linked/verified, main branch protection is disabled, and production restore/monitoring/penetration acceptance is absent |
| **Client delivery readiness (local + cloud only)** | **63%** | Weighted estimate: 55% local + 45% cloud; suitable only as a controlled pilot assessment, not a blanket go-live approval |
| **Overall production readiness** | **50%** | Weighted estimate: 40% local + 35% cloud + 15% LAN + 10% operations |

Formula:
- Client delivery: (0.55 	imes 70 + 0.45 	imes 55 = 63.25%), rounded to 63%.
- Production: (0.40 	imes 70 + 0.35 	imes 55 + 0.15 	imes 0 + 0.10 	imes 30 = 50.25%), rounded to 50%.

These estimates are deliberately conservative. They do not mean that only half the features exist; they measure end-to-end customer delivery and operational proof. A visible screen, route, migration file or green build alone does not earn full workflow credit.

## Why Local is 70%

**Evidence already present**
- Core POS/billing, item/catalog, parties, purchases, GST/tax, returns, reports and several vertical-specific workflows.
- Local opaque sessions, owner/admin and employee roles, paired-device registry, one-time pairing, revocation and rate limiting.
- JSON default and opt-in SQLite compatibility storage with checksums, transactional writes, migration preservation and restart tests.
- Atomic local backups, pre-restore safety snapshots, backup file validation, HTTP restore integration tests and Electron smoke/release workflow.
- Windows CI Runs #529 (`51527013148`), #530 (`51527121798`) and #533 (`51530217313`) completed successfully. Run #533 includes TypeScript, Web/API build, Windows installer, Electron SQLite smoke, metadata and GitHub Release upload.

**Still missing**
- SQLite all-seven-business-mode acceptance, installer upgrade/rollback and recovery drills on real customer-like datasets.
- Normalized relational SQLite tables for all entities; current adapter persists a checksummed serialized DatabaseState envelope.
- Customer machine matrix for Windows permissions, antivirus/backup folder, printers, crash recovery and restore.
- LAN remains disabled.

## Why Cloud is 55%

**Evidence already present**
- Separate Cloud frontend and API with tenant/shop discovery, membership validation, capability authorization, transaction-local RLS context and shared PostgreSQL rate limiting.
- Cloud UI/API surfaces for core catalog, parties, sales/purchases, finance, reports, staff, Wine Shop, Restaurant, Service Centre, Quotations, Delivery Challans and Offers.
- Cloud route tests and browser E2E specs for Quotations, Delivery Challans, Offers, Returns, Restaurant and Service Centre.
- Cloud Authentication PostgreSQL Integration Run #562 (`51526890126`) passed on PostgreSQL 15 and 16; disposable CI only.

**Still missing / not certified**
- Full Cloud parity for loyalty ledger/redemption, all GST reports, E-Way/E-Invoice provider workflows, settings/print/backup and Munimji.
- Cloud Frontend Validation Run #343 (`51526890025`) failed TypeScript because of a local backup test fixture cast. The cast is fixed on current main, but a new Cloud workflow run is required.
- Original-repository Vercel deployment is not verified. Read-only Vercel search returned no project linked to `devrupeshgadkhe/Repo_billingOnHands`; the only matching project name was `billing-on-hands-2-0` (scratch). It was not modified.
- Supabase production schema/migration lineage, role grants and real tenant data were not freshly verified in this assessment.

## Why LAN is 0%

The local server explicitly rejects non-loopback binding. Device pairing primitives exist, but a secure LAN Host/Client deployment still requires complete route-level authorization, tenant/branch isolation, origin/host/CORS and firewall policy, multi-client concurrency, reconnect, host shutdown and backup/restore E2E. Do not enable LAN until all pass.

## CI and current batch ledger

| Run | Commit | Result | Evidence |
|---|---|---|---|
| #529 `51527013148` | `74ff7b95b5e9022025697f9a9bd6c7f6a19b146e` | SUCCESS | Backup/local security tests, TypeScript, Web/API build, Windows installer, Electron smoke, release |
| #530 `51527121798` | `597ba6a9cd7bc84ba86b8e8047a7fd0b5ddfcc18` | SUCCESS | Full 20-step Windows release workflow |
| #531 `51529648431` | `c9bc8464a41c94daaf1b753d92382bb8ddf303c9` | FAILURE | 62 tests passed; TypeScript found malformed server.ts insertion |
| #532 `51529980061` | `931eba42f86445b2da9cbdcf314afbce80898830` | FAILURE | Local tests passed; TypeScript found two unsafe test-fixture casts |
| #533 `51530217313` | `f0c6114180f911746f6b1ff7e7f18fcc083146ee` | SUCCESS | Full 20-step Windows release workflow |
| #534 `51531205245` | `f00f7e594e54591799fd57704aeab1d367c18409` | SUCCESS | All 20 steps; expanded Electron backup-file download/restore, safety snapshot, SQLite restart, installer and v1.1.262 release |

The two failures (#531/#532) were corrected; no tests were removed, weakened or skipped. Run #536 (`51532034115`) is the latest full Windows workflow on current main and is still in progress.

## Release blockers / next priorities

1. Complete Run #534 and fix only demonstrated failures.
2. Run Cloud Frontend Validation on current main; build the dedicated Cloud API and Vercel serverless bundles. Do not deploy production.
3. Expand SQLite acceptance across all seven business modes and installer upgrade/rollback, retaining JSON default.
4. Verify the original-repo Vercel project link and production deployment target with read-only inspection; do not create/link/deploy without approval.
5. Recheck Supabase migration history, runtime role grants and RLS with read-only inspection, then require reviewed CI migration tests before any production change.
6. Finish multi-client LAN acceptance before considering LAN release.
7. Enable GitHub main branch protection and required checks only after the exact CI requirements are agreed and authorized.

## Safety boundary

No production database/schema/customer data, Supabase migration, Vercel deployment, secret rotation or LAN exposure was changed as part of this assessment. JSON remains default; SQLite remains opt-in; LAN remains loopback-only. Quotations are complete and must not be restarted.


> **Verification addendum (2026-12-24):** Local employee module/action authorization and the Owner/Admin gate for Munimji process writes are implemented in source `6696ed81b13fe24b5fce7b968bb99241c3801b50`. Cloud Frontend Run #364 (`51555130999`) passed all 15 steps. Windows Run #564 (`51555130940`) remains pending behind earlier Run #558 installer packaging. Do not raise readiness until latest Windows installer + Electron smoke passes and `/api/db` role-based data minimization is implemented and tested. Estimates remain Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production 50%.


> **Local bootstrap minimization addendum (2026-12-24):** `GET /api/db` now projects employee-visible data by module view permissions, omits user directory for employees, filters sale/purchase and liquor sub-ledgers, redacts liquor purchase costs and excise license details, and withholds audit logs. Owner/admin retain the full state with password hashes redacted. New unit and Electron smoke tests were added. Initial Windows #565 (`51557321786`) exposed a TypeScript union omission (`settings`); corrected in `3ed39cbd1570d5b51d5cf44784077c9e537917f7`. Cloud #368 (`51557575993`) SUCCESS all 15 steps. Windows #569 (`51557467199`) has passed local tests, TypeScript, build and icons after refreshing to source `3ed39cbd...`; installer packaging and Electron smoke/release remain pending. Windows #570 (`51557575879`) is pending. Readiness scores remain unchanged until Windows packaging/smoke/release passes. No database migration or persisted data changes were made.


---

# Live environment addendum — 2026-12-25

- Main HEAD: `d9839306c1adc82d75c031ffbe3117be402c1ea7`.
- Supabase project `eopbuxayflecxeusvhyi`, PostgreSQL 17.12, migrations 001–027 applied; last verified 74 public tables, all RLS enabled+forced, 71 policies, 27 migration rows, 0 application rows.
- Vercel Production deployment `dpl_HXXzCWnWmJxUWWcyNT24GuU2dGF8` is READY, but `/health/ready` returned 503 `runtime_role_unverified`. Production Cloud database readiness is therefore not accepted.
- Vercel env keys exist, but secret values have not been decrypted or verified. The `billing_app_login` catalog metadata appears least-privilege, but runtime authentication/identity is unverified.
- PostgreSQL Schema #153 / `51774647413`, Windows Electron #647 / `51774647357`, and Cloud Auth PostgreSQL #678 / `51774642867` are SUCCESS. These CI results do not prove production DB readiness.
- Do not reuse the older readiness percentages as a newly measured score. Reassess after actual production DB readiness, Cloud authentication/tenant isolation, local recovery, LAN and operational drills are independently verified.
- Full evidence and next steps: [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md).
