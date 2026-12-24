## Latest batch — cloud sync and developer bootstrap authorization (2026-12-24; CI pending)

- Re-read this handoff/work log and reconciled live `main`: HEAD before this batch was `8108d768345fae2ab498f1beac8f044ab48951cd` (automated version-only v1.1.276 commit; its source parent is `d5142ba5cf8fe26708ed1883d3a1efd940b69318`). The previous diagnostics/LAN discovery batch is now CI-verified: Cloud #372 (`51559959094`) SUCCESS and Windows #574 (`51559959045`) SUCCESS, including installer, Electron SQLite smoke and release upload.
- Audited the 9 local Cloud Sync routes and 8 Developer Enrollment routes. Found employee sessions could read the full sync outbox/bootstrap package, call sync/activation/subscription operations, inspect developer status, attempt first-run developer-admin claim and brute-force developer unlock. Customer registry read/write and local-instance apply already require a developer token; those checks were retained.
- Extended `src/server/localModulePermissions.ts`: every `/cloud-sync/*` endpoint and `/enrollment|developer/(status|claim-admin|unlock)` now has an explicit Owner/Admin-only policy. This is enforced after live local session auth and before the mounted router; ordinary Settings permissions cannot override it.
- Added route policy tests covering all 9 Cloud Sync endpoints and both Developer Portal mount prefixes for Owner/Admin allow and Manager/Cashier denial. Extended Electron smoke to assert employee HTTP 403 for Cloud Sync status/outbox/bootstrap/sync/license operations and Developer status/claim/unlock.
- `src/components/SettingsView.tsx` now hides Cloud Plan & Sync controls and skips AI/server/cloud status requests for non-owner employees. The Cloud validation workflow now triggers for `src/components/**` and `src/App.tsx`. No database migration or persistent data shape change; no production DB/customer data, deployment, secrets or LAN binding changed. LAN remains loopback-only; JSON default/SQLite opt-in; Quotations untouched.
- Source commits: policy `fc4c70060b46897a9946bdc9ea70c6a25f5a1046`; unit tests `a38aad3a268866601eb798719a54d22e73b5fd4e`; Electron smoke `bd5c80d73081f51e54fe79b6bb98e3d91dbfd90f`; employee UI gating `cb1b95c3b274734806efaf0a9edeb150392da883`; Cloud workflow UI path coverage `ac052672ad1892072a9b0bea22f767f211e031a1`.
- Latest-source CI after UI/CI workflow changes: Windows #579 (`51563865453`) PENDING with no job assigned yet. Cloud #376 (`51563865489`) IN PROGRESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`: TypeScript, Cloud API tests, local/cloud production build, Vercel bundle, dedicated Cloud API bundle and bundle syntax checks PASSED; Chromium install is running and browser E2E remains. Earlier #577 (`51563645678`), #578 (`51563824005`) and Cloud #375 (`51563645739`) were superseded/cancelled by newer commits, not test failures. No failing assertion observed in this batch; latest Windows installer/Electron smoke/release still pending.
- Next: finish CI, then audit the cloud sync v2 tenant/shop endpoints and developer authorization/session expiry/revocation separately. Keep production DB untouched; no production deployment without approval.

## Latest batch — employee access controls for AI diagnostics and LAN discovery (2026-12-24)

- Live main was reconciled before implementation. Previous employee bootstrap projection is CI-verified: Cloud #368 (`51557575993`) SUCCESS and Windows #570 (`51557575879`) SUCCESS; Windows #569 (`51557467199`) also SUCCESS. Each Windows run completed the SQLite/local security tests, TypeScript, Web/API build, installer packaging, Electron smoke and release upload.
- Audited all 83 direct `/api` route registrations in `server.ts`, the route-level guards and the Liquor, Local Device, Cloud Enrollment and Local Sync routers. The previous module gate left unknown paths session-only. Found unclassified AI diagnostics/key-pool status and key-test endpoints, AI parsing routes, and LAN server discovery.
- Extended `src/server/localModulePermissions.ts`: invoice scanners now require `purchases.create`; item-list parsing requires `items.create`; AI engine/quota diagnostics, Munimji pool status/key tests, and LAN server discovery are explicitly Owner/Admin-only. Owner/Admin bypass remains; staff cannot gain these operations by enabling ordinary Settings permissions.
- Added unit coverage in `src/server/localModulePermissions.test.ts` for parser mapping and Owner/Admin-only decisions (including Manager/Cashier denial). Extended Electron smoke in `scripts/electron-smoke-test.cjs` to assert employee HTTP 403 for Munimji status/key testing, AI engine signature/quota and LAN server info. No production DB, persisted data, schema/migrations, cloud deployment, secrets or LAN binding changed. LAN remains loopback-only.
- Commits: initial helper `526d3dd357de90006d8d2619515ed13b38e55a24`; regex correction `49ef6ef393f61bd2dbfae12bbcdeefef23dc1674`; route tests `e0be9a35b7f3ec3df8772d83a3a0e6e0e42cfa04`; Electron smoke `d5142ba5cf8fe26708ed1883d3a1efd940b69318` (latest application source).
- CI for latest source `d5142ba5cf8fe26708ed1883d3a1efd940b69318`: Cloud #372 (`51559959094`) is IN PROGRESS; TypeScript and Cloud API unit/integration-safe tests have PASSED, production build is running, Vercel/API bundles and browser E2E remain. Windows #574 (`51559959045`) remains PENDING with no job assigned yet. Do not call this batch complete until both workflows finish, especially Windows Electron smoke and release. No failing assertion observed so far.
- Remaining: broad route audit is not a proof that every nested DTO and every mounted router is fully least-privilege. Continue with a route-by-route coverage matrix and integration tests; investigate Cloud Sync/Enrollment/Developer auth separately. Do not change Quotations. Keep loopback-only.

## Latest batch — role-based local bootstrap data minimization (2026-12-24)

- Previous local module capability batch is now fully CI-verified: Cloud Frontend #364 (`51555130999`) SUCCESS (15/15 steps) and Windows Electron #564 (`51555130940`) SUCCESS (20/20 steps, including installer, Electron SQLite smoke, release metadata and GitHub Release upload), both on application source `6696ed81b13fe24b5fce7b968bb99241c3801b50`.
- Implemented `src/server/localDatabaseProjection.ts` and mounted it on `GET /api/db`. Owner/admin retain full state (user directory still password-hash-redacted); non-owner employees now receive only arrays permitted by their exact module `view` capabilities. User directory is omitted from employee bootstrap and remains available through the separately protected `/api/users` endpoint. Sales/purchase invoices and liquor purchases/sales/returns/payments are filtered by their respective capabilities; liquor product purchase-cost fields and excise license number are redacted when not authorized; daily closings, rate cards, supplier ledgers and audit logs are restricted.
- Added `src/server/localDatabaseProjection.test.ts` with owner/admin bypass, module-by-module filtering, invoice type separation, liquor sub-ledger/cost redaction, no-permission defaults, custom manager permissions and non-mutation checks. Extended Electron smoke fixture with a limited cashier and assertions that only granted data is returned. Windows CI now explicitly includes this test file.
- No frontend component change was necessary: the projection preserves the existing `DatabaseState` response shape using empty arrays for denied collections; App bootstrap continues using the same contract. No DB migration/schema change is required because this is an API response projection over the existing JSON/SQLite DatabaseState envelope; persisted data is never rewritten.
- Commits: projection helper `ee80c79ab421798cec359a531ed5ceb733e274d0`; projection tests `1d6dbac36297620f87b467f27d0603d84f65a664`; server route integration `a6f209f55a41f27c39bb24291168c8819c2aec3b`; Windows test registration `7886adbfd74c3ed64d7f4b9f6fae6b12af477d75`; Electron smoke coverage `86f39ec2c6dd42fd32fae0ab5bea12195a65e1d5`; TypeScript union correction `3ed39cbd1570d5b51d5cf44784077c9e537917f7`.
- CI update: Windows #565 (`51557321786`) FAILED at TypeScript on the initial helper-only commit: `localDatabaseProjection.ts(36,63)` referenced `settings`, missing from `LocalPermissionModule`. Corrected by adding `dashboard`, `access_control`, and `settings`; no tests were weakened. Cloud #368 (`51557575993`) is SUCCESS on `3ed39cbd1570d5b51d5cf44784077c9e537917f7`, all 15 steps passed (TypeScript, Cloud API tests, builds/bundles, browser E2E). Windows #569 (`51557467199`) refreshed to latest branch head before versioning: its auto-version commit `c0553edbb9200f65fcacbe97d339936a6dc17ea3` has parent `3ed39cbd...`; local security/SQLite/network tests, TypeScript, Web/API build and icon validation passed; Windows packaging remains in progress and Electron smoke/release are pending. Windows #570 (`51557575879`) remains pending for the same source SHA. Do not declare batch complete until the latest-source Windows installer + Electron smoke/release is successful.
- Earlier Cloud run #367 (`51557467143`) was cancelled by the newer fix commit; Windows #569 remains active in installer packaging after refreshing to the latest source. Superseded Windows runs #566–#568 and Cloud #366 were cancelled by newer commits; not failures.
- No production DB/customer data, migrations, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.
- Remaining review: role projection is now enforced for the `/api/db` bootstrap, but continue auditing dedicated endpoints and nested module DTOs for any path that bypasses the same capability model. `GET /api/db` filtering does not replace per-route authorization.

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

## Current in-progress batch — local employee module capabilities (2026-12-24)

- New helper `src/server/localModulePermissions.ts` maps local business API routes to explicit module/action permissions; owner/admin bypass, all other roles require the exact capability to be `true`. Legacy accounts without a stored permission matrix receive the existing role defaults at session resolution.
- Middleware is mounted after the live-session gate and before business route handlers. Mapped route families: items, parties, tables/kitchen consumptions, godowns/stock transfers, offers, quotations, sales/purchases (invoice type aware), challans, transactions, reports and service jobs (sales capability). Liquor routes retain their existing router-level `requirePerm` checks.
- The AI Munimji `/process` endpoint was found to execute universal CRUD writes as well as AI processing; it now requires Owner/Admin, matching the protected `/execute-action` endpoint.
- Tests: `src/server/localModulePermissions.test.ts` covers route mapping, HTTP action mapping, sale/purchase invoice capability selection, strict boolean checks, module isolation and middleware 403/allow decisions. Electron smoke now asserts an employee receives 403 from `/api/munimji/process`.
- Commits: helper `47a664fa20bc234da1a16a6460536cb4143e9254`; unit tests `5c83295bf53fb584d5a5e6500c72e1f978a678e3`; server integration `d2882713c0116c44fe6776eacf7d6a02955ffcd4`; CI test registration `d99974d97f574d561322bf9d35da40604497f978`; middleware tests `c8e45c9e12fd6d68fc16e637c592ac407077c57b`; Munimji owner gate `d10c09e2ad5e4d584597d88daa507352b6881d2b`; Electron smoke assertion `6696ed81b13fe24b5fce7b968bb99241c3801b50` (source HEAD before docs update).
- CI: Cloud Frontend Validation #364 (`51555130999`) is now SUCCESS on latest source SHA `6696ed81b13fe24b5fce7b968bb99241c3801b50`; all 15 steps passed, including TypeScript, Cloud API tests, local/cloud builds, Vercel/API bundles, syntax checks and browser E2E. Windows Run #564 (`51555130940`) remains PENDING behind Windows Run #558 (`51554913876`), which is still building the installer for an earlier helper-only commit. #558 has passed local security tests, TypeScript, Web/API build and icon validation; installer packaging is in progress, with Electron smoke/release pending. Only #564 can verify the latest integration; do not mark the batch complete until #564 finishes.
- Important remaining gap: `GET /api/db` still returns the full business-state payload (password hashes redacted) to authenticated employees. Fine-grained filtering/data minimization of that bootstrap payload is not part of this batch and remains a priority. Also review unclassified local API endpoints before claiming full route coverage.
- No migrations, production DB/customer data, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.

## Latest verified checkpoint — 2026-12-24

- Latest application/source commit: `9d3285e9930b4fede7ef4b79059b711de1f72179`; latest workflow-generated version commit: `4cff021b053c8ffd5285167681d364e1bce9a116` (v1.1.268; parent is the source commit). Subsequent commits are documentation-only reconciliation; always fetch live `main` before continuing. Branch protection remains disabled (`protected:false`).
- Completed a high-priority local API authentication batch. Added `src/server/localApiAuth.ts` and tests: HttpOnly, SameSite=Strict, 30-day local session cookie; cookie parsing/clearing; exact public route allowlist; global live-session gate for local business APIs. Existing localStorage bearer sessions are exchanged through `POST /api/auth/session`; `POST /api/auth/logout` revokes one token. Local JSON/SQLite storage format is unchanged.
- Server enforcement in `server.ts`: all local business API routes registered after first-run setup now require a valid session. Explicit public exceptions are only QR menu/order and health/version. Existing auth, user-directory and device routes retain their own guards. Public registration is closed once an owner exists; the first registered user becomes owner. `GET /api/db` redacts password hashes.
- Owner/admin-only operations now include backup export/list/config/trigger/download/restore, database reset/hard-reset, business and vertical changes, settings, migration import, manual loyalty adjustment and Munimji write execution. First-run setup cannot replace an existing business dataset or replace existing owner credentials.
- Frontend bootstrap in `src/App.tsx` now checks install status first, exchanges a saved session before loading business data, loads `/api/db` only after authentication, and clears local session state on logout/401.
- New/updated verification: `src/server/localApiAuth.test.ts`, `src/server/localSessionStore.test.ts`, `src/server/localBackupRouter.test.ts`, and `scripts/electron-smoke-test.cjs`. Windows workflow now explicitly runs the local API auth test. Electron smoke covers anonymous 401s, employee 403s for owner-only actions, password-hash redaction, setup data-preservation guard and authenticated restore/backup paths.
- Key source commits: `4a927301c5df7924a796508d753a5a53dbbbd5fe` (auth module), `783c2b097fdbb68252602295a6cc4efca7621b29` (server gate), `b82c72dcbbb44a8a042a00da1df8e88179f5126e` (frontend bootstrap), `ec9b2f3476cdcf95f028080f3a7e025f3e58953b` (first-run data guard), `bc55a6d103a230aaac9f731ececa17255790b856` (sensitive owner gates), `9d3285e9930b4fede7ef4b79059b711de1f72179` (latest Electron smoke assertions).
- Cloud Frontend Validation #360 (`51538697851`) SUCCESS, all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`: TypeScript, Cloud API tests, local/cloud builds, Vercel bundle, Cloud API bundle, syntax checks and browser E2E.
- Windows Run #555 (`51538339883`) event SHA is `737fa3f598afe8e67cb0dd2c977bb9aa98272567`, but its successful “Refresh to Latest Branch Head” and generated version commit `4cff021b053c8ffd5285167681d364e1bce9a116` (whose parent is `9d3285e...`) show it refreshed to the latest source. Local security tests, TypeScript, Web/API build and icon validation passed; Windows executable packaging was still running at last poll. Electron smoke and release upload remain pending.
- Windows Run #557 (`51538698060`) is pending on source SHA `9d3285e9930b4fede7ef4b79059b711de1f72179`. Do not declare the batch complete until Windows installer + Electron smoke + release steps finish. Superseded Windows runs #551–#554 and #556 were cancelled by newer pushes; they are not test failures.
- Readiness estimates remain conservative and unchanged pending Windows smoke: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production readiness 50%. Fine-grained server-side employee capability checks across every business route and role-based data minimization are still incomplete.
- No production DB/schema/customer data, Supabase migration, Vercel deployment, secret rotation or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations are complete and were not touched.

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
Finish Windows Runs #555 (`51538339883`) and #557 (`51538698060`); verify the Electron smoke, Windows installer and release steps against the latest source. Inspect and fix only demonstrated failures; do not weaken tests. Then begin the next security batch: granular server-side employee capability authorization and data minimization across local business APIs, with negative tests for each role. Keep LAN loopback-only and do not restart Quotations.
