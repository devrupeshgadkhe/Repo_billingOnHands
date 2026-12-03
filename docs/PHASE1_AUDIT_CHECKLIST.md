# Phase 1 — Audit Checklist

Branch: cloud-migration-phase1  
Base: main  
Observed package version: 1.1.20  
Scope: source audit and documentation only. No application source, data, secrets, deployment settings or release files changed.

## Completed

- [x] Confirm repository and default branch.
- [x] Confirm React/TypeScript/Vite, Express/Node and Electron stack.
- [x] Confirm JSON persistence path and read/write implementation.
- [x] Inspect API middleware, login, user management and full-state endpoint.
- [x] Inspect backup endpoints and client-side backup status behavior.
- [x] Inspect business-mode list and installation lock.
- [x] Inspect Electron stable updater settings.
- [x] Inspect package scripts and test command availability.
- [x] Record Liquor Shop requirements and acceptance scenarios.
- [x] Record Restaurant occupied-table regression.
- [x] Add architecture audit, migration roadmap, liquor requirements and regression plan.

## Priority findings

1. Plaintext password storage and comparison.
2. No server-side authentication/authorization in inspected Express route layer.
3. Unauthenticated GET /api/db returns complete database state, including user records.
4. User and backup endpoints expose sensitive records/configuration or destructive operations without route-level authorization.
5. Wildcard CORS.
6. Whole-file JSON persistence with synchronous writes and no transaction/concurrency strategy.
7. Embedded Gemini key fallback.
8. Backup client can report success without confirming a successful remote backup.
9. Local install lock binds one installation to one business mode; cloud shops need tenant-scoped business configuration.
10. Existing E2E plan is documentation, not an automated runner; some test instructions conflict with current install-only business-mode lock and require reconciliation.

## Remaining Phase 1 work

- [ ] Complete endpoint-by-endpoint security inventory, including AI, migration, reset and admin routes.
- [ ] Verify backup webhook payload, local snapshot, remote upload, download and restore failure behavior.
- [ ] Inspect Firebase usage and determine whether active cloud integration exists beyond dependency/config declaration.
- [ ] Inspect build/deploy workflows and current Vercel hosting configuration.
- [ ] Trace restaurant table order persistence and identify automated test seams.
- [ ] Review dependency advisories and runtime support.
- [ ] Finalize domain inventory and mapping from DatabaseState to relational entities.
- [ ] Verify branch protection and release workflow before implementation PRs.

## Explicitly not done

- No production code edits.
- No Neon project/schema or credentials.
- No customer data migration.
- No version bump, GitHub release, installer or deployment.
- No changes to main, pre-production or existing restaurant fix branches.


## Final audit completion — 2026-12-03

<Status>Phase 1 source audit and architecture baseline: COMPLETE</Status>

Completed in this audit branch:
- [x] Endpoint-by-endpoint API/security inventory created in `docs/API_SECURITY_INVENTORY.md`.
- [x] Backup, restore, webhook and write-failure paths inspected.
- [x] Firebase dependency/config inspected; active database integration not found in source.
- [x] Repository hosting config inspected; external Vercel dashboard remains unavailable.
- [x] Main and pre-production branches, workflows, recent CI runs and protection settings inspected.
- [x] Restaurant persistence implementation compared between main and pre-production.
- [x] Dedicated Restaurant/Munimji test scripts inspected; CI coverage gap documented.
- [x] Dependency manifest/lockfile mismatch identified.
- [x] Domain and migration risks documented.
- [x] Branch/release findings documented in `docs/BRANCH_AND_RELEASE_AUDIT.md`.
- [x] Persistent handover created in `docs/PROJECT_IMPLEMENTATION_STATUS.md`.

### Outstanding external verification (not silently treated as passed)
- [ ] Run npm audit/Dependabot advisory review on the exact approved baseline.
- [ ] Verify Vercel project settings, environment variables and deployment target with authorized dashboard access.
- [ ] Execute a real backup/restore drill only in an isolated test account/data set.
- [ ] Reconcile pre-production's unrelated Git history with main before promoting any beta-only code.
- [ ] Repair lockfile and prove clean `npm ci` on Windows CI.

### Phase 1 exit decision

The repository source audit, endpoint inventory, architecture baseline and migration roadmap are complete. External checks above remain mandatory gates before cloud pilot/production, but no production code or infrastructure should be changed as part of Phase 1. Phase 2 database design may begin as a separate approved phase; do not create paid/cloud resources or migrate customer data without explicit approval.

**No application source code, main, pre-production, installer, release, customer data, cloud project or production configuration was changed by this audit.**
