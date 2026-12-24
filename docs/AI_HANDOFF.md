# Billing On Hands — Authoritative AI Handoff

Last reconciled: 2026-12-24 (Asia/Kolkata)
Repository: https://github.com/devrupeshgadkhe/Repo_billingOnHands
Branch: `main`
Purpose: durable continuation state. Read this file and the latest entry in `docs/AI_WORK_LOG.md` before coding. This file takes precedence over stale historical status text elsewhere; preserve older audit files as history.

## Non-negotiable project identity and safety
- Work ONLY in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Never use the scratch repository `Billing-On-Hands-2.0`.
- Existing product: Billing On Hands; React + TypeScript + Vite, Express/Node API, Electron Windows installer, local JSON + opt-in SQLite, cloud PostgreSQL/Supabase and Vercel entry points.
- Do not change production database/schema/customer data or perform production deploys without explicit approval. No destructive migration, reset, data wipe, secret rotation or release-channel change without approval.
- Never commit secrets, credentials, real customer data or database dumps.
- Preserve existing behavior, tests, local JSON compatibility and Electron bridges. Do not weaken/delete/skip tests to get green.
- Keep local API loopback-only until the full LAN security and multi-client acceptance gates below pass.
- Do not mix ClinicFlow or Poultry LMS 360 into this repository.
- User prefers substantial related end-to-end batches, direct safe commits to main, no unnecessary branches/PRs, and concise reports with exact evidence.

## Latest verified checkpoint — 2026-12-24
- Live main HEAD before current HTTP integration batch: `874e5638a99c1498d978f27f2c5fada6b00d4774` (release automation auto-version commit v1.1.258).
- Pairing/device route integration is CI-verified: Run #526 (`51336007698`) SUCCESS, all 20 workflow steps. Run #525 (`51335753872`) failed only on a test-isolation assertion, corrected in `a0381bdeddd2c9b735ea81545f8d63b54b6240e9`; #526 then passed.
- Backup/recovery implementation commits: `2e7fb315efca3e090bed5c5a08682f620b4da682` (initial code batch; its tree was accidentally incomplete), `6147ff70ab2b95e31324059a17ba5e69febefdad` (restored full parent tree plus the same changes; verified 411 files including package.json and src/App.tsx), `74ff7b95b5e9022025697f9a9bd6c7f6a19b146e` (explicit restored-state test type), and `597ba6a9cd7bc84ba86b8e8047a7fd0b5ddfcc18` (SQLite trigger error literal fix).
- CI Run #527 (`51526706897`) FAILED at setup-node because the initial `2e7fb315` tree omitted package.json/lockfile and other repository files. The full project tree was restored in `6147ff70`; current main has 411 tracked tree entries and the required files. This repository-tree error is explicitly recorded; no production database/customer data was touched.
- CI Run #528 (`51526890086`) FAILED in the backup test step: SQLite trigger test used a double-quoted RAISE message. Related Cloud Frontend Run #343 (`51526890025`) failed TypeScript because the backup reader returns `Record<string, unknown>`. Both test defects were fixed in `74ff7b95` and `597ba6a9`.
- CI Run #529 (`51527013148`) is running against the refreshed latest code. Verified steps so far: dependency setup, version/tag, full local security suite including all new backup tests, TypeScript validation and Web/API build all SUCCESS. Windows installer step is currently IN PROGRESS; Electron SQLite smoke and release upload remain pending. Do not mark batch complete yet.
- CI Run #530 (`51527121798`) is queued for the same backup test fix commit; monitor for completion/duplicate run.
- Additional CI from the full-tree restoration push: PostgreSQL Schema Draft Validation Run #123 (`51526890010`) SUCCESS on PostgreSQL 15 and 16, 51 steps each; Cloud Auth Integration Run #562 (`51526890126`) SUCCESS on PostgreSQL 15 and 16, 28 steps each. These used CI containers; no production Supabase migration was run.
- Backup changes: atomic temp-write/fsync/hard-link snapshot publication; collision-safe filenames; strict path/file/content checks; 100 MB bounded reads; best-effort retention; pre-restore local snapshot before either backup-file or uploaded JSON restore; both JSON and opt-in SQLite go through existing `writeDb`; restore UI confirmation explains safety snapshot. SQLite schema migration not required for this DatabaseState-envelope approach.
- Current follow-on batch baseline `874e5638a99c1498d978f27f2c5fada6b00d4774`: extracted backup download/file-restore/uploaded-restore handlers to `src/server/localBackupRouter.ts`; added HTTP tests across JSON/SQLite persistence, snapshot-failure abort, malformed payloads, invalid filenames and download headers. Run #531 (`51529648431`) passed all 62 tests but failed TypeScript due a malformed server.ts replacement boundary; fixed in `931eba42`. Run #532 (`51529980061`) passed local tests but TypeScript found two unsafe test-fixture casts; fixed in the latest test-only correction, rerun CI pending.
- No production Supabase schema/data, customer data or Vercel deployment changed. JSON remains default, SQLite opt-in, LAN loopback-only. Branch protection remains disabled.

## Historical repository checkpoint (superseded by latest verified checkpoint above)
- Default branch: `main`; latest code/release automation HEAD before this documentation batch: `8e548d51b1843198afd8de46b6ef97a6bfe4dc96`. Documentation batch then added `40a33bde` (handoff), `085524b7` (work log), and `10ea0d3e` (continuation prompt); re-read live main HEAD before the next code change.
- Parent application commit: `6c243194ab26f43c0e79dccab186d3aa4e859df9` (paired-device management exposed in Access Control).
- Previous UI commit: `5baf87a2aea9243bf30f6a78448e3f1c7921584f`.
- Latest observed auto-version commit: `8e548d51...`, release version automation message v1.1.250. A separately fetched package.json at the same audit time showed v1.1.251; re-read package.json and branch HEAD before relying on version numbers.
- GitHub reports `main` branch protection disabled (`protected:false`, no required checks). Treat this as a governance risk; do not claim branch protection.
- Run #519 (`51330579798`) for commit `5baf87a...` completed SUCCESS. All 17 workflow steps passed: dependency setup, Electron dependencies, version/tag, SQLite migration/persistence/network policy, Typecheck, Web/API build, icon validation, Windows installer, Electron SQLite smoke, release metadata and GitHub Release upload.
- Run #520 (`51330614092`) for `6c243194...`: COMPLETED SUCCESS. All 17 workflow steps passed, including SQLite/network security tests, TypeScript validation, Web/API build, Windows installer, Electron SQLite smoke, release metadata and GitHub Release publishing.
- Run #518 (`51328150592`) SUCCESS for SQLite auth metadata persistence batch; Run #517 (`51328119603`) SUCCESS. Run #516 (`51326926487`) FAILED on transient Windows EBUSY cleanup; bounded cleanup retry was added and subsequent run #518 passed.
- Repo has a large docs history; several older docs are stale and conflict with newer code and work log. Reconcile by source/tests/latest CI, not by blindly trusting old status labels.

## Product and architecture decisions
- One product with business modes: Restaurant/Cafe, Wine Shop, Grocery/Kirana, Medical/Pharmacy, Service Centre, Krushi Seva Kendra, Poultry/Feed Mixing (and any additional modes already present in source). Do not create separate apps per vertical.
- Target delivery: cloud SaaS plus offline/local use. Local offline customers need Single PC and eventually LAN Host/Client; cloud customers need tenant/shop isolation and multi-device sync.
- Local login preference: Tenant Code + Username + Password, not email-first. Owner creates distinct employee accounts, roles/permissions and branches.
- Local JSON remains default. SQLite is opt-in using `BOH_LOCAL_STORAGE_DRIVER=sqlite`; do not flip default without full regression, migration, recovery and release gates.
- SQLite currently uses a checksummed serialized DatabaseState compatibility payload, plus checksummed `boh_local_metadata`; this is not yet a normalized relational implementation of all business entities.
- Supabase project previously read-only inspected: `nnnjhfdjwkdzwwqnzjiq`, Mumbai `ap-south-1`, ACTIVE_HEALTHY; first six legacy migration filenames matched draft migrations; canonical migration history table was absent at that inspection. Re-inspect before any migration. No production schema/data changes were authorized.
- Vercel live project/deployment was not verified in the latest project checks; do not claim current production deployment.
- Cloud app and local Electron app are separate execution paths; do not assume every local feature has cloud parity.

## Completed implementation — do not re-implement without a demonstrated defect/gap
The following are known completed work areas based on commit history, source notes and CI evidence. "Completed" means do not rebuild from scratch; only add a narrowly scoped fix when current source, a failing test, or an explicit acceptance gap proves it is needed.

### Business functionality
- Core local billing/POS, catalog, parties, purchase/sales workflows, GST/tax, returns, reporting and business-mode support exist in the original application.
- Quotations/Estimates lifecycle and quotation-to-invoice work has been developed. The user explicitly confirms they believe quotation work is complete. Prior Cloud Quotations parity and related payment reversal/sync work are recorded as completed in the accumulated session history. **Do not schedule Quotations as a fresh feature or redo it.** Older audit documents claim missing Cloud Quotations; those are historical and conflict with later work. Before any quotation change, inspect current source, migrations, tests and commits, and report a specific missing acceptance criterion first.
- Delivery Challan foundations and cloud parity/invoice integrity migrations/tests are present.
- Offers/discount schemes and Loyalty Settings, invoice points earning, loyalty ledger/redemption UI/API, BigInt-safe redemption arithmetic, negative-path tests, rounding and challan restrictions have been implemented in prior main commits.
- Wine Shop specialized workflows, Restaurant workflows, Service Centre workflows and other vertical-specific functionality have substantial prior implementation and test history. Do not rebuild whole verticals from old audit gap lists.
- Invoice posting side-effects, payment allocations/reversals and their integrity work have had multiple batches; invoice cancellation/reversal safety audit exists at `docs/INVOICE_CANCELLATION_REVERSAL_AUDIT_2026-12-22.md`. Cancellation must not be treated as safe unless every stock, payment, party, loyalty, offer, challan, restaurant and service-job side effect is reversed atomically and idempotently.

### Local security / offline / Electron work
- Local session tokens are opaque; only SHA-256 token digests are stored at rest; 30-day expiry; legacy token migration; per-user/session revocation.
- User administration routes require a live session and owner/admin or explicitly authorized manager. Manager privilege boundaries and self-update constraints have been hardened.
- Local device registry: SHA-256-only one-time pairing code, 10-minute expiry, replay prevention, device identity and revocation, atomic writes and fail-closed corruption behavior.
- Pairing API: owner/admin code issuance; employee username/password credential exchange; code consumed before issuing device-bound session; device list/revocation routes.
- SQLite metadata table `boh_local_metadata` uses transactional upserts and SHA-256 checksum validation. In SQLite mode, local session digests, pairing codes/device records/revocations persist in SQLite metadata; legacy JSON metadata is imported without deleting original files. Revocation is rechecked during session verification.
- SQLite tests cover metadata checksum tampering, restart persistence of device-bound sessions, pairing and revocation. Windows workflow runs these suites.
- Electron smoke and installer/release workflow has passed in prior runs, including Run #519. This does not certify all customer machine/restore/LAN acceptance.
- Loopback-only network policy and origin/DNS-rebinding checks are present. SQLite mutation serialization is single-process only; do not infer multi-process/LAN locking.

### Pairing endpoint hardening — latest code batch
- Added bounded process-local sliding-window throttling to unauthenticated `POST /api/local-devices/pair`: 8 attempts per 15 minutes per source IP and per IP+username key; returns HTTP 429 with `Retry-After`; source address comes from the socket (not forwarded headers); successful pairing clears the account key.
- Added `src/server/localPairingRateLimit.ts` and tests for limits/window expiry, key isolation/reset, key-cardinality bounds and invalid configuration.
- Added the new test to `.github/workflows/build-electron.yml`. Commits: `1f022b26`, `f6492a9e`, `aceb929a`, `a9dcdedb`.
- Limitation: limiter state is process-local and resets on restart. It is defense-in-depth only while the API remains loopback-only; it is not a LAN/multi-process security solution. CI for this batch must complete before considering it verified.

## Latest UI batch
- `src/components/LocalDeviceManagement.tsx` added one-time pairing code generation, device listing, copy, expiry display and revoke confirmation.
- Integrated into `src/components/AccessControlView.tsx`.
- Commits `5baf87a...` and `6c24319...`. Run #519 passed on first UI commit; Run #520 was still running for integration commit at last observation.

## Known not-yet-certified / next engineering gates
These are pending verification or implementation, not permission to assume a specific design:
1. Verify the new pairing-attempt throttling batch in CI; inspect exact head SHA and all steps. Fix only demonstrated failures.
2. Audit local pairing/device API contracts against UI response shape and authorization. Add route-level integration tests for issue/list/pair/revoke, invalid credentials, replay, expiry, unauthorized roles, device-bound session revocation and persistence restart.
3. Add/verify end-to-end multi-client LAN Host/Client acceptance: server-side auth and per-route RBAC, device pairing, tenant/branch boundaries, strict origin/host/CORS controls, firewall/subnet policy, reconnect behavior, concurrent stock/invoice/payment writes, backup/restore and host shutdown. Until every gate passes, remain loopback-only.
4. Finish Single-PC SQLite opt-in acceptance across all business modes: JSON→SQLite migration, backup identity, restore, rollback/recovery, restart persistence, corruption refusal, full business regression and installer upgrade path. Keep JSON default until all gates pass.
5. Reconcile cloud business parity against current implementation and tests by module, not by recreating already-built features. Quotations are not a new task.
6. Cloud multi-tenant security: verify every API uses trusted server-derived tenant/shop context, role capability checks, RLS and negative cross-tenant tests. Presence of schema drafts/routes is not proof of production readiness.
7. Payment/invoice cancellation and reversal: enforce uniqueness/idempotency and concurrency across stock movements, payment allocations, party and loyalty ledgers; preserve audit history. Follow the 2026-12-22 safety audit.
8. Verify live Supabase/Vercel deployment only through read-only checks first; no production changes without explicit approval.
9. Security/release governance: branch protection is currently disabled; dependencies/advisories and secrets exposure require a current audit. Do not print secrets.
10. Run the actual CI workflows relevant to each change; record the exact run ID, commit SHA, job steps and result.

## Source-of-truth priority / anti-duplication rules
1. Live `main` source + current migrations + tests + exact latest CI results.
2. This `docs/AI_HANDOFF.md` and latest dated `docs/AI_WORK_LOG.md` entry.
3. Specific recent audit reports, only for the scope/date they inspected.
4. Older `PROJECT_CONTEXT.md`, `CURRENT_TASK.md`, `TESTING.md` and roadmaps are historical until reconciled; several contain stale or contradictory statuses.
- Before coding any module: search its components, API routes, migrations, tests and recent commit history. Compare to this ledger. If already implemented, do not rebuild.
- A source file or SQL draft alone does not prove completion. Classify each workflow as: Implemented; Test-covered; CI-verified; Production-verified. Keep these separate.
- Never move a completed item back to Pending just because an older document says it is missing.
- Never raise readiness percentages without a defined denominator and evidence-backed checklist. The old 58% Production / 60% Client Delivery figures are unverified estimates; do not repeat them as measured facts.
- Update this handoff and append one dated work-log entry after every meaningful implementation/audit batch. Include commit SHA, changed files, tests, workflow IDs, results, remaining blockers. Do not duplicate entire history; append delta and keep this file concise.
- Keep `CURRENT_TASK.md` and `TESTING.md` updated when meaningful current status/test evidence changes.

## Documentation checkpoint
- Created `docs/AI_HANDOFF.md` (authoritative state), `docs/AI_WORK_LOG.md` (append-only dated deltas), and `docs/AI_CONTINUATION_PROMPT.md` (copy/paste prompt). All three were fetched back from GitHub after creation to verify they exist on main.
- Their creation commits: `40a33bdeedfdb46dd7173241a0324e9263b5296a`, `085524b778aac26316450683c3443873f7573c21`, `10ea0d3e6d29e9dfa22a8646a62d5eaa948ac1c8`.

## Immediate next action
Poll workflow Run #520 (`51330614092`) for commit `6c243194...`. Then perform focused route/UI contract audit and add missing integration tests if absent. Do not restart quotation work.
