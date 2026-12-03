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
