# Billing On Hand — Cloud Migration Roadmap

## Product decisions

- One Billing On Hand product with multiple business modes.
- One tenant account can own multiple shops.
- Business mode is configured per shop, not globally per cloud installation.
- Existing local Electron mode remains supported during migration.
- Web/PWA and hybrid desktop are separate rollout milestones.
- Neon PostgreSQL Free is the initial development/pilot target, not unlimited or guaranteed free production capacity.
- Database credentials are server-only.

## Phases and exit gates

| Phase | Scope | Exit gate |
|---|---|---|
| 1. Audit/design | Source audit, security inventory, regression baseline, domain requirements, architecture docs | Risks and target boundaries documented |
| 2. Cloud data foundation | Neon project, SQL migrations, tenant/shop schema, repository layer, import tooling | Migrations and tenant isolation tests pass |
| 3. Identity/API security | Password hashing, secure sessions, route authorization, tenant checks, CORS allowlist, rate limits | Unauthenticated and cross-tenant requests rejected |
| 4. Existing modules | Business profile, products, parties, invoices, purchases, stock, godowns, transfers, reports | Import reconciliation and mode regressions pass |
| 5. Cloud pilot | Hosted API, web deployment, tenant onboarding, monitoring and backups | Pilot shop works with verified restore path |
| 6. Desktop compatibility | Electron authenticated API integration; preserve local-only fallback | Existing installs remain usable |
| 7. Offline hybrid | SQLite, outbox/inbox sync, idempotency, conflict resolution | Offline/online and duplicate-sync tests pass |
| 8. Liquor Shop | Inward, landed cost, wholesale, counter sales, stock ledger, daily closing and reports | Reconciliation and jurisdiction validation pass |
| 9. Mobile PWA | Responsive mobile/tablet workflows, installable PWA, device/role controls | Mobile acceptance tests pass |
| 10. Production hardening | Restore drills, tenant security tests, monitoring, usage limits and support runbook | Production readiness review passes |

## Migration strategy

1. Freeze the existing JSON contract and create sanitized fixtures.
2. Define repository interfaces so business logic is not coupled to JSON or PostgreSQL.
3. Implement schema migrations and tenant-aware repositories.
4. Build import tooling with dry-run, validation, duplicate detection, ID mapping and rollback.
5. Avoid uncontrolled dual-writes; all retries must be idempotent.
6. Pilot with a new test tenant before importing a real shop.
7. Existing installations use explicit backup → preview → import → reconcile → activate steps.
8. Keep original JSON export recoverable; never auto-delete after migration.

## Operations

- Automated database backup/export and periodic restore drills.
- Server-side secrets only.
- Per-tenant usage monitoring and quota warnings.
- Connection pooling, query timeouts and structured logs.
- Audit trail for stock, money, user and configuration changes.
- Monitoring for failed sync/import/backup jobs.
- Publish actual free-tier limits and availability constraints before onboarding production shops.

## Release strategy

- main remains the final production branch.
- Pre-production/beta builds use a separate branch and distinct update channel.
- Existing stable Electron updater remains unchanged until beta update behavior is tested.
- Phase 1 creates documentation only; no app version bump or release artifact.


## Additional Phase 1 findings and prerequisites

- Complete endpoint/security inventory: `docs/API_SECURITY_INVENTORY.md`.
- Branch and release topology: `docs/BRANCH_AND_RELEASE_AUDIT.md`.
- Persistent handover: `docs/PROJECT_IMPLEMENTATION_STATUS.md`.
- The pre-production branch has no common ancestor with main; branch reconciliation is a prerequisite before moving its Restaurant fixes into production.
- The main branch is still JSON-backed and has no automated test script. Pre-production has stronger CI but its Restaurant/Munimji E2E scripts are not included in the workflow.
- The package lockfile mismatch must be resolved before relying on clean/reproducible CI.
- Phase 2 must begin with a reviewed PostgreSQL schema and sanitized migration fixtures. No cloud account/schema should be created until provider/cost approval.

## Provider and synchronization checkpoint — 2026-12-20

The original roadmap's Neon development/pilot assumption is superseded. The existing Supabase project `nnnjhfdjwkdzwwqnzjiq` is the selected existing database project and must be reused; do not provision a new Supabase project. It is currently ACTIVE_HEALTHY in Mumbai with PostgreSQL 17.12. Schema/RLS migrations have been applied, but the production application runtime is not yet verified against it.

The existing Vercel project must also be reused. Deployment is blocked because the connected account currently exposes only the personal team and not the expected `pradipayan` team/project. Restore access to that existing project before configuring environment variables or deploying; do not create a duplicate.

Latest mainline CI on `41841672cf6f959464ede9f2f5286691a44c1ee3` passed Cloud Authentication PostgreSQL Integration and Windows Electron Build & Release. Release `v1.1.59` was published. These CI checks do not prove production Supabase connectivity.

**Offline sync remains an open implementation gate:** desktop `/sync-now` performs bootstrap and outbox push but does not yet pull remote deltas and apply them to local JSON. Current outbox writes are metadata-only `store_state_delta` entries, not entity-level mutations. Implement safe entity-level change capture, remote delta application, conflict/pending-write protection and true two-device tests before claiming multi-device sync.

Updated execution order:
1. Complete entity-level local change capture and safe pull/apply.
2. Connect the existing Supabase project using server-only runtime credentials and verify database role grants/readiness.
3. Restore access to the existing Vercel project, set environment variables and deploy the current repository.
4. Run real end-to-end onboarding, two-device sync, tenant isolation, backup and restore tests.
5. Perform production-readiness review.
