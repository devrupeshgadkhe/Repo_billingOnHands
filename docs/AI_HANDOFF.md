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

- Current live `main` HEAD at this reconciliation: `d808d4604c5bd32456c32a653c18503a0f31bbdf` (auto-version commit v1.1.265; application/test source parent `7d311d14a51651decba0ea67fc1ff0030c7ba38b`). Branch protection remains disabled (`protected:false`).
- Previous backup/Electron verification: Windows Run #536 (`51532034115`) SUCCESS, all 20 steps on `9a9eda57029c76dc69d9411eca339f4ab1ca086c`; Cloud Frontend Run #345 (`51532034073`) SUCCESS, all 15 steps on the same source commit.
- New SQLite acceptance coverage added to `src/server/localSqliteStore.test.ts` in `9a4e34bd53557be31e8993d437f7bda7401e8968`, then corrected in `428fc1b0df7b63a5b7b477c40657c730f3818f45` and `7d311d14a51651decba0ea67fc1ff0030c7ba38b`.
- New tests derive the full acceptance matrix from the actual `BUSINESS_TYPES` registry (11 currently registered business modes, including all seven customer target categories plus additional supported modes). Each mode checks JSON import, serialized state preservation, durable write/reopen, core business records and preservation of the original JSON source. Additional test simulates app upgrade/rollback against the same SQLite user-data file and checks NSIS app-data retention settings. This is a storage compatibility test, not full vertical workflow acceptance or a real installed-version rollback drill.
- First validation findings were fixed without weakening tests: Windows Run #537 (`51533417331`) found the fixture's explicit `liquorShop: undefined` did not survive JSON serialization; Cloud Run #346 (`51533417186`) found fixture generic typing errors. The undefined property was omitted for non-liquor modes and fixture types were corrected.
- Cloud Frontend Validation #348 (`51533647426`) SUCCESS, all 15 steps on `7d311d14a51651decba0ea67fc1ff0030c7ba38b`: TypeScript, Cloud API tests, local/cloud builds, Vercel and Cloud API bundles, syntax checks and browser E2E.
- Windows Run #538 (`51533544318`) had passed SQLite/local security tests, TypeScript, Web/API build and icon validation; Windows installer packaging was still in progress at last check. Windows Run #539 (`51533647244`) was pending for the corrected latest source; do not call the batch fully verified until the latest Windows installer + Electron smoke + release workflow finishes successfully.
- Auto-version commit `d808d4604c5bd32456c32a653c18503a0f31bbdf` updated package version to v1.1.265. It is workflow-generated, not a feature commit.
- Readiness estimates remain unchanged pending complete Windows acceptance: Local 70%, Cloud 55%, LAN 0%, operations 30%, controlled client delivery 63%, overall production readiness 50%. New storage serialization tests do not yet certify full mode workflows, real installer rollback, customer-machine recovery or production operation.
- No production DB/schema/customer data, Supabase migration, Vercel deployment, secret rotation or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations remain complete and are not part of this batch.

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
Finish and inspect Windows Runs #538 (`51533544318`) and #539 (`51533647244`); Run #539 must validate the corrected current-main source. If either fails, inspect exact logs and fix only demonstrated defects. Then continue real installed-version upgrade/rollback and recovery acceptance; retain JSON default, SQLite opt-in and loopback-only networking. Do not restart quotation work.
