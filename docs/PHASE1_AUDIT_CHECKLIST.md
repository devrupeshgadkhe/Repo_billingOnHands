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
4. Wildcard CORS.
5. Whole-file JSON persistence with synchronous writes and no transaction/concurrency strategy.
6. Embedded Gemini key fallback.
7. Fixed backup webhook/account configuration requires security and restore verification.
8. Local install lock binds one installation to one business mode; cloud shops need tenant-scoped business configuration.
9. Existing E2E plan is documentation, not an automated runner; some test instructions conflict with current install-only business-mode lock and require reconciliation.

## Remaining Phase 1 work

- [ ] Complete endpoint-by-endpoint security inventory.
- [ ] Inspect backup implementation end-to-end: webhook payload, restore and failure behavior.
- [ ] Inspect Firebase usage and determine whether active cloud integration exists beyond dependency declaration.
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
