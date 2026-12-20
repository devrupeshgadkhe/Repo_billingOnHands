# Phase 1 — Current Repository Revalidation

**Audit date:** 2026-12-20  
**Repository:** `devrupeshgadkhe/Repo_billingOnHands`  
**Audited branch:** `main`  
**Audited head:** `81bc283c1e1f87237610cbfa35141161b0aaa5ff`  
**Scope:** Read-only revalidation of the current main source, package metadata, branch topology and release governance. No application code, customer data, database, cloud resource or release was changed.

## Executive result

Phase 1 remains a documentation/design phase. The repository has an existing audit baseline, but several important risks were rechecked against the current `main` head and remain open. Do not begin a production cloud cutover or merge unrelated branches until these gates are resolved.

## Current-main findings

1. **Current architecture remains hybrid/local-first.** The package scripts still build the Vite frontend, Express server and Electron desktop app. The default persistence path remains the JSON-backed application; the presence of cloud-related scripts and SQL drafts does not by itself make every business route tenant-safe.
2. **Wildcard CORS remains in the main Express server.** The current `server.ts` sets `Access-Control-Allow-Origin: *`. This is incompatible with a production multi-tenant browser API unless replaced by an explicit origin policy appropriate to the deployment.
3. **Whole-database API remains exposed by a direct route.** The current `GET /api/db` handler returns the full database state and has no route-local authentication/authorization check. A complete middleware/route authorization proof is still required before any cloud exposure.
4. **Persistence errors are swallowed.** The current `writeDb()` catches filesystem errors and only logs them; callers cannot reliably know that persistence failed. Cloud and local posting must never report success after a failed durable write.
5. **Default/demo credentials remain in source normalization paths.** Current source contains a fallback owner record with a literal default password value. This must not become a production authentication path or be migrated as a usable credential.
6. **Package and lockfile metadata are out of sync.** Current `package.json` is version `1.1.23`, while `package-lock.json` root metadata is version `1.1.20`. Reproducible `npm ci` must be restored before CI is treated as authoritative.
7. **Main branch protection is disabled.** GitHub reports `main.protected=false` and required checks are not enforced.
8. **Current release workflow exists and is active.** `.github/workflows/build-electron.yml` is active. A successful desktop release workflow must not be interpreted as proof of cloud authorization, tenant isolation, or transactional correctness.

## Branch topology — current comparison against main

| Branch | Comparison result | Decision |
|---|---|---|
| `pre-production` | GitHub reports no common ancestor | Do not merge/rebase directly; perform controlled history/patch reconciliation |
| `cloud-migration-phase1` | No common ancestor | Do not merge directly |
| `cloud-migration-phase1-fullstack` | No common ancestor | Do not merge directly |
| `dev/finalmerged` | 265 commits ahead, 0 behind | Large integration candidate; review file-level changes and tests before any promotion |
| `migration/cloud-db-evaluation` | Same comparison shape as the 265-commit candidate | Verify exact branch head and overlap before considering it |
| `phase-one-migration` | 22 commits behind, 0 ahead | Not a source of new changes to promote |
| `master` | Diverged (1 ahead, 30 behind) | Do not merge without reviewing the two changed files and ancestry |

No branch was merged, rebased, force-pushed or deleted during this audit.

## Phase 1 exit gates

- [x] Revalidate current main head and application/package structure.
- [x] Recheck high-impact API/persistence risks in current `server.ts`.
- [x] Compare the known migration/release branches against current `main`.
- [x] Confirm current main branch-protection state.
- [ ] Complete a full route-by-route proof of authentication and tenant/shop authorization.
- [ ] Reconcile branch histories and choose a single integration source of truth.
- [ ] Repair lockfile reproducibility in a controlled change and prove `npm ci`.
- [ ] Establish a verified regression baseline for the existing retail and restaurant/Electron workflows.
- [ ] Review sanitized fixtures and domain rules before Phase 2 schema/repository implementation.

## Recommended next actions

1. Keep `main` and existing stable Electron releases unchanged while the audit is completed.
2. Inspect the 265-commit integration candidate in bounded batches, prioritizing auth, tenant context, repository/persistence, restaurant order persistence, and Electron update/data-path changes.
3. Reconcile the pre-production branch through reviewed patches rather than merging unrelated Git history.
4. Treat wildcard CORS, unrestricted database-state response, default credentials, swallowed persistence failures and lockfile mismatch as explicit blockers.
5. Start Phase 2 only after Phase 1 exit gates are signed off. No cloud database, paid hosting or production customer migration is authorized by this audit.

## Verification limits

This is a GitHub source/metadata inspection. No local dependency installation, build, TypeScript check, Playwright test, live API penetration test, cloud dashboard inspection or production database test was run in this session. Existing CI claims in project documents are historical evidence and must be checked against current workflow runs before relying on them.
