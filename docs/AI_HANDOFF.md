# Billing On Hands — Authoritative AI Handoff

Last reconciled: 2026-12-23 (Asia/Kolkata)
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

## Latest verified checkpoint — 2026-12-23
- Live `main` contains route extraction/test batch commit `5b203b35a6cfdef730b9582031fd43a587bc19e5` and follow-up test-isolation fix `a0381bdeddd2c9b735ea81545f8d63b54b6240e9`.
- Pairing rate-limit Windows CI runs #521 (`51333045092`) and #524 (`51333148262`) both completed SUCCESS. Run #524 passed all 17 main steps including local security tests, TypeScript, Web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Extracted `/api/local-devices` lifecycle into `src/server/localDeviceRouter.ts`; server mounts the router with existing auth, registry, sessions, credentials and rate-limit dependencies. HTTP tests cover owner/admin authorization, unauthenticated and manager denial, invalid credentials, one-time pairing/replay, expiry, list, device-bound session and revoke/session invalidation.
- Corrected UI visibility: Local Device Management is Owner/Admin-only, matching `requireLocalDeviceAdministration`; the prior UI displayed the section to some Managers even though the API rejected them.
- Run #525 (`51335753872`) FAILED in the new expiry test because it incorrectly expected an empty registry after a prior test had created/revoked a device. The product behavior was correct; assertion was changed to compare against the pre-test device count. No tests were skipped or weakened.
- Follow-up test fix commit: `a0381bdeddd2c9b735ea81545f8d63b54b6240e9`. Run #526 (`51336007698`) is queued; do not mark this route batch verified until it completes.
- Run #525 auto-version step created tag `v1.1.254` before the test step failed; downstream installer/release publishing steps were skipped. Do not infer a successful release from that tag.
- No production Supabase schema/data, customer data or Vercel deployment was changed. Local JSON default and opt-in SQLite remain unchanged. LAN remains loopback-only.
- Branch protection is still disabled. Current main SHA must be re-read after Run #526 because the existing workflow automatically commits version bumps.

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
