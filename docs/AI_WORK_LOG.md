## Latest verified progress — Cloud Sync status and RLS coverage (2026-12-24; Windows CI pending)

- Reconciled live main and updated the previous Cloud Sync batch. Current main HEAD at this note: e6aa202e4335e4f97222a7c264d509a12bf24715 (automated v1.1.281 version commit). The last application source/UI commit is fb3ee83e1ae518061bd319b2469d7be533edeff7; the latest SQL test fixture commit is b5d3b6268786bf6050e3beaf922fc1a0a3d62fcc.
- Cloud workspace frontend now calls the existing authorized GET sync-status endpoint for the selected tenant/shop and shows remote-plan eligibility, subscription status, bootstrap migration state and latest sequence. The view is read-only. The client safely handles incomplete/malformed status responses and clears stale requests on selection changes.
- Backend API test coverage now verifies sync status denies unrelated tenant and unassigned shop contexts (403). Existing local-only entitlement and remote multi-device sync tests remain intact.
- SQL test docs/sql/tests/009_selective_cloud_sync_tests.sql now verifies actual billing_app_runtime RLS on sync_shop_watermarks: remote shop sees only its own row, cross-shop and local-only contexts see no rows, and local-only writes are denied. Fixtures use unique synthetic IDs to avoid collision with the global RLS suite. No migration/schema DDL was changed or applied.
- Relevant commits: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1 (frontend status/API negative tests/RLS test foundation); 65da1dae8be2925767a03ca24641ac6b7f2d40b1 (initial SQL quote repair); b0e140be201f569f6153ed953fc46d8a961dc71e (named dollar quote repair); fb3ee83e1ae518061bd319b2469d7be533edeff7 (UI defensive rendering and service-centre E2E sync-status fixture/assertions); b5d3b6268786bf6050e3beaf922fc1a0a3d62fcc (unique SQL fixtures).
- CI verified:
  - Cloud Frontend #383 (51570184333) SUCCESS: TypeScript, developer-session tests, Cloud API tests, local/cloud production builds, Vercel/API bundles, bundle checks and browser E2E. All 9 Cloud browser tests passed, including the service-centre flow with the new sync-status UI assertion.
  - PostgreSQL Schema Draft Validation #127 (51570245718) SUCCESS: PostgreSQL 15 and 16 each passed all 51 steps.
  - Cloud Authentication PostgreSQL #566 (51570245614) SUCCESS: PostgreSQL 15 and 16 each passed all 28 steps, including migration runner, RLS inventory, selective cloud sync entitlement/RLS test, Cloud API tests, sync cursor/concurrency tests and browser workflows.
  - Windows Electron #587 (51570184454) IN PROGRESS on the latest branch head refreshed by the workflow. Local SQLite/network/security tests, TypeScript, Web/API build and icon validation passed; Windows installer packaging remains in progress. Do not mark the entire batch complete until #587 completes installer, Electron SQLite smoke and release upload.
- CI failures during development were investigated and corrected, not hidden: #124/#563 failed due malformed anonymous SQL dollar quoting; #125/#564 failed due an extra delimiter character; #126/#565 failed due fixed fixture IDs colliding with the earlier global RLS suite. #127/#566 now pass. Cloud #382 failed because an existing E2E route mock returned an incomplete sync-status object and the new UI dereferenced missing fields; the UI now handles incomplete responses and the E2E mock explicitly returns the API contract; #383 passes 9/9. Windows #580 from the prior Developer Session batch was a version-push race, superseded by #585 SUCCESS.
- No production DB/customer data, production migration, Supabase/Vercel deployment, secrets, release channel or local persisted data changed. LAN remains loopback-only; JSON remains default; SQLite opt-in. Quotations implementation was not changed; the existing quotation regression E2E was only run as part of the normal Cloud suite.
- Next task after Windows CI: audit Cloud Sync mutation/bootstrap DTO allowlists, payload bounds and device revocation/expiry end-to-end. Do not infer that a read-only sync status panel means full desktop-to-cloud sync delivery is complete.

## Production readiness checkpoint (unchanged; estimates, not test coverage percentages)

- Local Single-PC / Electron: 70%
- Cloud SaaS: 55%
- LAN Host/Client: 0% (loopback-only)
- Production operations: 30%
- Client delivery readiness: 63%
- Overall production readiness: 50%

## Latest batch — Cloud Sync entitlement visibility and runtime RLS verification (2026-12-24; CI pending)

- Baseline after the Developer Portal session batch: main 15f2a7f7061eaa6ac4f226af54aa6d45347d24e2; its verification completed: Cloud #381 (51568009253) SUCCESS (17/17 steps) and Windows Electron #585 (51568022115) SUCCESS (20/20 steps, including installer, SQLite smoke and release upload). The latest auto-version checkpoint before this batch was 91ddb71c72f52f491f4cc07d3b68bda343a8e713 (v1.1.279).
- Audited Cloud Sync route authorization, API tests, migration 016 RLS policies, migration 017, sync concurrency tests and the Cloud workspace frontend. The sync status endpoint already enforced active tenant/shop membership; however, the Cloud workspace did not expose the selected shop's subscription/sync readiness status. The existing SQL entitlement test only checked the helper function, not the actual billing_app_runtime RLS behavior.
- Frontend: added typed CloudSyncStatus and getSyncStatus() in src/cloud/cloudApi.ts; src/cloud/CloudApp.tsx now fetches the selected shop's status with stale-request cancellation and displays plan, subscription, migration/bootstrap status and latest sequence. It is read-only; no sync mutations or plan changes are exposed.
- Backend/API tests: extended src/server/cloud/syncRoutes.test.ts to assert that sync status returns 403 for an unrelated tenant and a shop without active membership. Existing local-only/remote entitlement and multi-device push/pull tests remain intact.
- Database verification: extended docs/sql/tests/009_selective_cloud_sync_tests.sql with synthetic fixed fixtures and actual runtime-role checks against sync_shop_watermarks: authorized remote shop sees only its own watermark; cross-shop and local-only contexts see none; local-only write is denied. No schema migration was changed or applied.
- Source commit: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1 (feat(cloud): expose sync entitlement and verify sync RLS). First SQL-test attempt failed in #124 (51569815306) and #563 (51569629615) because the generated test had malformed anonymous dollar-quote terminators; corrected with named dollar quoting in 65da1dae8be2925767a03ca24641ac6b7f2d40b1 (test(db): fix sync RLS SQL test quoting). These failures were test-script syntax, not migration/schema failures; do not hide them.
- Automated release version commit ab2501b0f9fea0d7fe4a296e4b922a818ee150a0 bumped to v1.1.280. At documentation update time, main HEAD was 65da1dae8be2925767a03ca24641ac6b7f2d40b1.
- CI for the source batch: Cloud Frontend #382 (51569629602) IN PROGRESS (TypeScript, production builds, Vercel/API bundles and bundle syntax checks passed; browser E2E running); Windows Electron #586 (51569629618) IN PROGRESS (local security/SQLite/network tests, TypeScript, web/API build and icon checks passed; installer packaging running); PostgreSQL Schema Draft Validation #124 (51569629628) FAILED only in the SQL test quoting and has been superseded by #125 (51569815306) QUEUED; Cloud Authentication PostgreSQL #563 (51569629615) FAILED at the same SQL test and has been superseded by #564 (51569815268) QUEUED. Do not declare this batch complete until #382, #586, #125 and #564 finish successfully.
- No production DB/customer data, Supabase production migration, Vercel deployment, secrets, release channel, or local persisted data changed. No production schema migration was modified. JSON remains default; SQLite opt-in; LAN remains loopback-only; Quotations untouched.
- Next after CI: inspect Cloud Sync bootstrap and mutation DTO allowlists/size limits, and confirm sync client/device lifecycle integration end-to-end. Do not assume the Cloud workspace status card means local desktop-to-cloud sync has been fully productized.

## Latest batch — Developer Portal session expiry and revocation (2026-12-24; CI pending)

- Previous Cloud Sync / Developer bootstrap authorization batch verified: Cloud #376 (`51563865489`) SUCCESS and Windows Electron #579 (`51563865453`) SUCCESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`; Windows installer, Electron SQLite smoke and release upload passed; Cloud browser E2E passed.
- Root cause found in `cloudEnrollmentRouter.ts`: in-memory 12-hour session map was bypassed by stateless signed-token verification when the token was not in the map. This undermined revocation and allowed previously issued tokens to remain valid after a server restart.
- Implemented process-bound `DeveloperSessionStore`, strict active-registry-only authorization, exact expiry enforcement, expired-record pruning, single-token revoke, and `POST /api/enrollment/logout`. Developer Portal UI Sign Out now invokes server revocation and clears in-memory state. A process restart intentionally invalidates all outstanding developer sessions.
- Added `developerSessionStore.test.ts` covering active tokens, exact expiry boundary, one-token revocation, invalid issuance and pruning. Registered the test in Cloud and Windows workflows.
- Commits: `061d0730f7bb3a6ba95ab68992a6513e42527336`, `8c6b9638b46685416eb0e382ecf6efd48429fef2`, `cc5ff91ba0081ed0e4b3d1a51f2f38a5cb297fb3`, `353146e78499efa43d0b26d30c3e82672c7f90fe`, `2e81c060cc86e5a6281b229b94f782299bfc1406`, `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`.
- Latest main HEAD before docs reconciliation: `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`. Cloud #377 (`51568009253`) QUEUED; Windows #580 (`51568022115`) PENDING. These runs cover the current batch; no success claim until both complete. Intermediate runs cancelled by newer pushes are superseded, not failures.
- No DB/schema migration or production DB/customer data change. No cloud deployment, secret or release-channel change. LAN loopback-only; JSON default, SQLite opt-in; Quotations untouched.
- Next: complete CI, then audit Cloud Sync v2 tenant/shop authorization, migration 016/017 RLS and capability boundaries with integration tests. Production migrations remain approval-gated.

## Latest batch — cloud sync and developer bootstrap authorization (2026-12-24; CI pending)

- Re-read this handoff/work log and reconciled live `main`: HEAD before this batch was `8108d768345fae2ab498f1beac8f044ab48951cd` (automated version-only v1.1.276 commit; its source parent is `d5142ba5cf8fe26708ed1883d3a1efd940b69318`). The previous diagnostics/LAN discovery batch is now CI-verified: Cloud #372 (`51559959094`) SUCCESS and Windows #574 (`51559959045`) SUCCESS, including installer, Electron SQLite smoke and release upload.
- Audited the 9 local Cloud Sync routes and 8 Developer Enrollment routes. Found employee sessions could read the full sync outbox/bootstrap package, call sync/activation/subscription operations, inspect developer status, attempt first-run developer-admin claim and brute-force developer unlock. Customer registry read/write and local-instance apply already require a developer token; those checks were retained.
- Extended `src/server/localModulePermissions.ts`: every `/cloud-sync/*` endpoint and `/enrollment|developer/(status|claim-admin|unlock)` now has an explicit Owner/Admin-only policy. This is enforced after live local session auth and before the mounted router; ordinary Settings permissions cannot override it.
- Added route policy tests covering all 9 Cloud Sync endpoints and both Developer Portal mount prefixes for Owner/Admin allow and Manager/Cashier denial. Extended Electron smoke to assert employee HTTP 403 for Cloud Sync status/outbox/bootstrap/sync/license operations and Developer status/claim/unlock.
- `src/components/SettingsView.tsx` now hides Cloud Plan & Sync controls and skips AI/server/cloud status requests for non-owner employees. The Cloud validation workflow now triggers for `src/components/**` and `src/App.tsx`. No database migration or persistent data shape change; no production DB/customer data, deployment, secrets or LAN binding changed. LAN remains loopback-only; JSON default/SQLite opt-in; Quotations untouched.
- Source commits: policy `fc4c70060b46897a9946bdc9ea70c6a25f5a1046`; unit tests `a38aad3a268866601eb798719a54d22e73b5fd4e`; Electron smoke `bd5c80d73081f51e54fe79b6bb98e3d91dbfd90f`; employee UI gating `cb1b95c3b274734806efaf0a9edeb150392da883`; Cloud workflow UI path coverage `ac052672ad1892072a9b0bea22f767f211e031a1`.
- Latest-source CI after UI/CI workflow changes: Windows #579 (`51563865453`) PENDING with no job assigned yet. Cloud #376 (`51563865489`) IN PROGRESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`: TypeScript, Cloud API tests, local/cloud production build, Vercel bundle, dedicated Cloud API bundle and bundle syntax checks PASSED; Chromium install is running and browser E2E remains. Earlier #577 (`51563645678`), #578 (`51563824005`) and Cloud #375 (`51563645739`) were superseded/cancelled by newer commits, not test failures. No failing assertion observed in this batch; latest Windows installer/Electron smoke/release still pending.
- Next: finish CI, then audit the cloud sync v2 tenant/shop endpoints and developer authorization/session expiry/revocation separately. Keep production DB untouched; no production deployment without approval.

## 2026-12-24 — Employee access controls for AI diagnostics and LAN discovery (CI pending)

- Audited 83 direct `/api` route registrations in `server.ts` and inspected mounted Liquor, Local Device, Cloud Enrollment and Local Sync routers. Found session-only unclassified AI diagnostics/key-pool status, key testing, AI parsing and LAN server-discovery endpoints.
- Local permission mapping now assigns invoice scanning to `purchases.create`, catalog parsing to `items.create`, and makes AI engine/quota diagnostics, Munimji status/key testing and LAN server discovery Owner/Admin-only. Owner/Admin-only is a dedicated policy flag, not a normal Settings capability.
- Added `localModulePermissions.test.ts` cases for parser mappings and Manager/Cashier denial; Electron smoke now checks 403 for employee access to the sensitive diagnostics and server-info endpoints.
- Commits: `526d3dd357de90006d8d2619515ed13b38e55a24`, `49ef6ef393f61bd2dbfae12bbcdeefef23dc1674`, `e0be9a35b7f3ec3df8772d83a3a0e6e0e42cfa04`, `d5142ba5cf8fe26708ed1883d3a1efd940b69318`.
- Prior bootstrap minimization verified: Cloud #368 (`51557575993`) SUCCESS; Windows #569 (`51557467199`) and #570 (`51557575879`) SUCCESS with installer, Electron SQLite smoke and release steps.
- Current-source CI: Cloud #372 (`51559959094`) IN PROGRESS; TypeScript and Cloud API unit/integration-safe tests PASSED, production build running, Vercel/API bundles and browser E2E pending. Windows #574 (`51559959045`) remains PENDING with no job assigned. Batch remains CI-pending; no failures observed yet. No tests weakened/skipped.
- No database migrations or persisted customer data changes; no production deployment or secrets changes. LAN remains loopback-only. Quotations untouched.

# AI Development Work Log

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


## Current in-progress batch — local employee module capabilities (2026-12-24)

- New helper `src/server/localModulePermissions.ts` maps local business API routes to explicit module/action permissions; owner/admin bypass, all other roles require the exact capability to be `true`. Legacy accounts without a stored permission matrix receive the existing role defaults at session resolution.
- Middleware is mounted after the live-session gate and before business route handlers. Mapped route families: items, parties, tables/kitchen consumptions, godowns/stock transfers, offers, quotations, sales/purchases (invoice type aware), challans, transactions, reports and service jobs (sales capability). Liquor routes retain their existing router-level `requirePerm` checks.
- The AI Munimji `/process` endpoint was found to execute universal CRUD writes as well as AI processing; it now requires Owner/Admin, matching the protected `/execute-action` endpoint.
- Tests: `src/server/localModulePermissions.test.ts` covers route mapping, HTTP action mapping, sale/purchase invoice capability selection, strict boolean checks, module isolation and middleware 403/allow decisions. Electron smoke now asserts an employee receives 403 from `/api/munimji/process`.
- Commits: helper `47a664fa20bc234da1a16a6460536cb4143e9254`; unit tests `5c83295bf53fb584d5a5e6500c72e1f978a678e3`; server integration `d2882713c0116c44fe6776eacf7d6a02955ffcd4`; CI test registration `d99974d97f574d561322bf9d35da40604497f978`; middleware tests `c8e45c9e12fd6d68fc16e637c592ac407077c57b`; Munimji owner gate `d10c09e2ad5e4d584597d88daa507352b6881d2b`; Electron smoke assertion `6696ed81b13fe24b5fce7b968bb99241c3801b50` (source HEAD before docs update).
- CI: Cloud Frontend Validation #364 (`51555130999`) is now SUCCESS on latest source SHA `6696ed81b13fe24b5fce7b968bb99241c3801b50`; all 15 steps passed, including TypeScript, Cloud API tests, local/cloud builds, Vercel/API bundles, syntax checks and browser E2E. Windows Run #564 (`51555130940`) remains PENDING behind Windows Run #558 (`51554913876`), which is still building the installer for an earlier helper-only commit. #558 has passed local security tests, TypeScript, Web/API build and icon validation; installer packaging is in progress, with Electron smoke/release pending. Only #564 can verify the latest integration; do not mark the batch complete until #564 finishes.
- Important remaining gap: `GET /api/db` still returns the full business-state payload (password hashes redacted) to authenticated employees. Fine-grained filtering/data minimization of that bootstrap payload is not part of this batch and remains a priority. Also review unclassified local API endpoints before claiming full route coverage.
- No migrations, production DB/customer data, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.


## 2026-12-24 — Local API session authentication and privileged-operation authorization (Windows CI pending)

- Added `src/server/localApiAuth.ts` and `.test.ts`: HttpOnly/SameSite=Strict local session cookie, cookie parser/clear, exact public-route allowlist and live-session gate. Added single-token revocation and cookie token extraction to `LocalSessionStore`.
- Server-wide gate now protects local business API routes after install setup. QR table menu/order and health/version remain explicit public exceptions; login/setup/device-pairing and existing separately guarded user/device routes retain their dedicated flow.
- Login now sets the cookie; existing localStorage bearer sessions are exchanged at startup; logout revokes the current token. Frontend no longer fetches full business data before authentication. Password hashes are redacted from `/api/db`.
- Added owner/admin gates to backup export/list/config/trigger/download/restore, reset/hard-reset, business/vertical changes, settings, migration import, manual loyalty adjustment and Munimji writes. Public first-run setup refuses to replace existing data or replace existing owner credentials.
- Electron smoke now tests anonymous 401s, employee 403s on owner-only actions, public-registration closure, password-hash redaction, first-run preservation and authenticated backup/restore. Windows workflow explicitly includes `localApiAuth.test.ts`.
- Main implementation commits include `4a927301c5df7924a796508d753a5a53dbbbd5fe`, `783c2b097fdbb68252602295a6cc4efca7621b29`, `b82c72dcbbb44a8a042a00da1df8e88179f5126e`, `ec9b2f3476cdcf95f028080f3a7e025f3e58953b`, `bc55a6d103a230aaac9f731ececa17255790b856`, and latest smoke source `9d3285e9930b4fede7ef4b79059b711de1f72179`.
- Cloud Frontend Run #360 (`51538697851`) SUCCESS, all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`.
- Windows Run #555 (`51538339883`) refreshed to source `9d3285e...` (confirmed by auto-version commit `4cff021b053c8ffd5285167681d364e1bce9a116` parent). Local security tests, TypeScript, Web/API build and icons passed; Windows packaging remained in progress at last poll. Electron smoke/release not yet verified. Windows Run #557 (`51538698060`) pending on same source.
- Auto-version commit `4cff021b053c8ffd5285167681d364e1bce9a116` sets v1.1.268 and has application source `9d3285e9930b4fede7ef4b79059b711de1f72179` as its parent; subsequent main commits are documentation-only reconciliation.
- Readiness unchanged pending full Windows acceptance: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall 50%. Fine-grained employee capability authorization remains next.
- No production database/schema/customer data, Supabase/Vercel deployment, secret rotation or LAN exposure changed. JSON default, SQLite opt-in, LAN loopback-only. Quotations not touched.



## 2026-12-24 — SQLite all-mode serialization and installer data-retention acceptance (Windows CI pending)

- Added mode-driven JSON→SQLite compatibility acceptance based on the live `BUSINESS_TYPES` registry (11 registered modes), including import, durable write/reopen, core records, optional Restaurant/Service Centre/Liquor payloads and preservation of the original JSON file.
- Added simulated app upgrade/rollback persistence checks against the same SQLite user-data path and static NSIS checks that app data is retained and update uninstall only removes the install lock. This is not yet a real NSIS install/upgrade/rollback test.
- Test commits: `9a4e34bd53557be31e8993d437f7bda7401e8968` (initial coverage), `428fc1b0df7b63a5b7b477c40657c730f3818f45` (fixture typing), `7d311d14a51651decba0ea67fc1ff0030c7ba38b` (omit absent optional payloads from serialized fixtures).
- Initial failures were evidence-based: Run #537 (`51533417331`) exposed JSON omission of an explicit undefined property; Cloud Run #346 (`51533417186`) exposed two TypeScript fixture type errors. Corrected fixtures without weakening assertions.
- Cloud Run #348 (`51533647426`) SUCCESS, all 15 steps, including Cloud API tests and browser E2E.
- Windows Run #538 (`51533544318`) passed SQLite/local security tests, TypeScript, Web/API build and icon validation; installer packaging was still in progress at the latest poll. Windows Run #539 (`51533647244`) is pending for corrected latest source. Do not report full batch success until #539 completes.
- CI auto-version commit: `d808d4604c5bd32456c32a653c18503a0f31bbdf` (v1.1.265). Live main at this checkpoint: `d808d4604c5bd32456c32a653c18503a0f31bbdf`.
- Readiness unchanged: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production 50%. Full real installer rollback, all vertical business workflow E2E and customer-machine recovery remain open.
- No production DB/data/deployment changes; SQLite remains opt-in, JSON default, LAN loopback-only. Quotations not touched.

## 2026-12-24 — Previous backup/Electron and Cloud CI verification

Append-only delta log for Billing On Hands. Read newest entry first, then `docs/AI_HANDOFF.md`. Do not duplicate old work: each entry records only new changes, verification and next checkpoint.

## 2026-12-24 — Documentation-only HEAD reconciliation

- Updated the handoff's live main SHA to the current docs-only commit `2a4b589f3d894ff4312fa7bb1ee4ba070f31c06e`.
- This commit changes no application source or tests. Windows Run #536 (`51532034115`) remains in progress on the immediately preceding application/workflow source; Cloud Run #345 (`51532034073`) and Windows Run #534 (`51531205245`) are SUCCESS.
- No new CI is required for this docs-only SHA correction; commit uses `[skip ci]`. No production data/deployment changes.

## 2026-12-24 — Backup Electron acceptance and Cloud CI verified

- Run #534 (`51531205245`) SUCCESS, all 20 steps. Expanded Electron smoke verified uploaded-JSON restore, real app-data backup download and file restore, safety snapshot contents, SQLite item/party persistence, restart durability, installer, metadata and GitHub Release upload.
- Published release `v1.1.262`: `BillingOnHand-Setup-1.1.262.exe` (132,294,305 bytes) and `latest.yml` both uploaded.
- Cloud Frontend Run #345 (`51532034073`) SUCCESS, all 15 steps: TypeScript, Cloud API tests, local build, Vercel serverless build, dedicated Cloud API build, syntax checks, Chromium and Cloud browser E2E.
- Cloud Run #344 (`51531792150`) failed because the Vite build cleared the earlier `dist/cloud-server.cjs`; step order corrected in `9a9eda57029c76dc69d9411eca339f4ab1ca086c`, and #345 passed.
- Current main `17b3843a5064e087a7c1970745e58531026e0dfc`; Windows Run #536 (`51532034115`) is running a full verification on current main. #535 was cancelled after a newer commit superseded it.
- Readiness audit and parity matrix updated. Estimates remain Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production readiness 50%.
- No production DB/data, Supabase migration, Vercel deployment, secret rotation or LAN exposure. JSON default, SQLite opt-in, LAN loopback-only.
- Next: after #536, expand Single-PC SQLite acceptance across all seven business modes and installer upgrade/rollback; keep SQLite opt-in.

## 2026-12-24 — Cloud bundle CI order correction

- Cloud Frontend Run #344 (`51531792150`) passed TypeScript, Cloud API tests, local build, dedicated Cloud API build and Vercel serverless bundle build, then failed the final syntax-check step because `npm run vercel-build` (Vite build) cleared `dist/cloud-server.cjs` created by the preceding Cloud API build.
- This is a CI step-order issue, not an application TypeScript/build failure. Reordered the steps so Vercel build runs first, Cloud API bundle is generated afterwards, then both artifacts are syntax-checked.
- No tests were skipped; browser E2E was skipped by the workflow after the failed syntax check. New Cloud run pending.
- Main before correction: `e570574c4b455ac541e159a512fe5c8428311205`. Windows Run #534 (`51531205245`) still running installer packaging; new backup-file Electron smoke has not yet executed.
- No production deployment, Supabase migration, customer-data or LAN change.

## 2026-12-24 — Cloud build gate and readiness audit

- Re-read live handoff/work log, current main, cloud app/router modules, migrations/tests, Cloud/Electron workflows and recent commit history.
- Run #533 (`51530217313`) completed SUCCESS with all 20 steps, including the existing Electron SQLite smoke and GitHub Release upload.
- Added Electron backup-file acceptance in `f00f7e594e54591799fd57704aeab1d367c18409`; Run #534 (`51531205245`) is still running. It passed local security/SQLite/network tests, TypeScript and Web/API build; Windows packaging is in progress. New smoke covers app-data backup download/file restore, safety snapshot contents, SQLite item/party state and restart durability.
- Refreshed the Cloud Frontend Validation workflow in `ee94537ab08c942c391c03585755c018260b88c1`: broader shared-source triggers, `npm run build:cloud`, `npm run vercel-build` and generated-bundle syntax checks. Cloud Frontend Run #344 (`51531792150`) queued; Windows Run #535 (`51531792133`) pending.
- Updated the stale module parity matrix: Cloud quotations, delivery challans and offers already have UI/API/test surfaces; do not rebuild Quotations. Added current readiness audit and conservative score.
- Current estimates: local 70%, cloud 55%, LAN 0%, production operations 30%, client delivery 63%, overall production readiness 50%. Basis and limitations in `docs/PRODUCTION_READINESS_AUDIT_2026-12-24.md`.
- Read-only Vercel discovery returned no project linked to the original repo; only `billing-on-hands-2-0` was found, not modified. Main branch protection disabled. No production Supabase/DB/customer data or deployment changes.
- Next: complete #534 and #344/#535; then expand Single-PC SQLite acceptance across all seven business modes and installer upgrade/rollback while keeping SQLite opt-in.

## 2026-12-24 — Packaged Electron backup-file restore acceptance (CI pending)

- Re-read live handoff/work log, main HEAD, backup router/store, backup UI restore confirmation, Electron main/preload, data-path wiring, existing smoke test, SQLite adapter, release workflow and current CI.
- Run #533 (`51530217313`) has passed local security/SQLite/network tests, TypeScript, Web/API build and icon validation; Windows installer build is still running at the time this batch was prepared.
- Existing Electron smoke already covered JSON-to-SQLite import, uploaded JSON restore, integrity and restart durability. It did not exercise the actual `data/backups` directory through the backup-file download and restore endpoints.
- Extended `scripts/electron-smoke-test.cjs` to exercise download no-store/attachment headers, validated backup-file restore, pre-restore snapshot contents and snapshot survival across Electron restart using isolated temporary app data. It also checks restored items and party balance in SQLite.
- No schema migration is needed: the tested restore uses the existing DatabaseState envelope and existing SQLite transactional writer. No production DB/data, Supabase, Vercel deployment or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only.
- CI pending. Do not declare this Electron acceptance complete until the Windows installer and Electron smoke step pass on the new commit.
- Next: after CI, expand single-PC SQLite acceptance to all seven business modes and installer upgrade/rollback paths; keep SQLite opt-in until that gate passes.

## 2026-12-24 — Restore HTTP integration: second CI type finding

- Correction commit `931eba42f86445b2da9cbdcf314afbce80898830` fixed the malformed server.ts mount boundary.
- Run #532 (`51529980061`) then passed the complete local security/backup suite, but TypeScript caught two unsafe direct casts from `Record<string, unknown>` to `DatabaseState` in the HTTP test harness.
- Changed only the two test-fixture casts to pass through `unknown`; no production logic or test assertions were weakened.
- CI rerun pending. The HTTP integration batch remains unverified until all build/installer/Electron steps pass.
- Main before this test-only correction: `d8e1400d04f995be70beef64b708998409283fd1`.

## 2026-12-24 — Restore HTTP integration: CI syntax finding and correction

- Run #531 (`51529648431`) executed the complete local security + backup suite: 62 tests passed, 0 failed, 0 skipped.
- TypeScript then caught a malformed replacement boundary in `server.ts` from the router extraction; all downstream build/installer steps were skipped. This is an implementation error, not a test failure.
- Corrected the server catch block and moved the router mount to a clean statement boundary. No tests were weakened or removed.
- Re-run CI pending; do not mark this HTTP batch complete until TypeScript, Web/API build, Windows installer and Electron SQLite smoke pass.
- Current baseline before correction: `0ab4a43f1c7be076274479fd3f167c7835c64eb7` (automated version v1.1.259).

## 2026-12-24 — Backup/restore HTTP integration and persistence contract (CI pending)

- Re-read the live handoff/work log, current main, restore routes, backup store, SQLite store, existing device-router HTTP test pattern, package scripts and Windows CI workflow.
- Backup/recovery batch is now fully CI-verified: Runs #529 (`51527013148`) and #530 (`51527121798`) both SUCCESS; both include all local security/backup tests, TypeScript, Web/API build, Windows installer, Electron SQLite smoke, release metadata and GitHub Release upload.
- Current baseline before this batch: `874e5638a99c1498d978f27f2c5fada6b00d4774` (v1.1.258 auto-version commit). Branch protection remains disabled.
- Extracted download and both restore HTTP handlers into dependency-injected `src/server/localBackupRouter.ts`; production server mounts the router while preserving existing URL paths and business-mode lock behavior.
- Added HTTP tests for backup-file restore and uploaded JSON restore, JSON and SQLite persistence adapters, pre-restore snapshot visibility, abort-without-write when snapshot creation fails, malformed payloads, traversal/missing files and download cache headers.
- No production DB, customer data, Supabase migration, Vercel deploy or LAN exposure changed. LAN remains loopback-only; JSON default and SQLite opt-in.
- CI pending; do not declare this batch complete until the Windows workflow is green.
- Next after CI: test backup/restore from packaged Electron against actual app-data directory and add fault-injection coverage for interrupted filesystem writes, without changing storage defaults.

## 2026-12-24 — Backup/recovery CI findings and tree recovery

- Backup batch commits: `2e7fb315` initial code batch; `6147ff70` restored full parent tree with all nine changed files; `74ff7b95` fixed the TypeScript test fixture type; `597ba6a9` corrected SQLite RAISE message quoting.
- Important process incident: initial Git tree creation omitted base_tree_sha and produced a 15-entry tree. Run #527 (`51526706897`) failed at setup-node because package-lock.json was absent. Immediately restored the full parent tree plus intended edits in `6147ff70`; verified tree contains 411 entries, package.json, package-lock.json and src/App.tsx. No production/customer data was modified. Do not repeat; always fetch parent commit tree SHA before create_tree.
- Run #528 (`51526890086`) failed in backup test due double-quoted SQLite RAISE message. Cloud Frontend Run #343 (`51526890025`) also caught the test fixture type mismatch. Fixed in `74ff7b95` and `597ba6a9`.
- Run #529 (`51527013148`) now passes the local security + new backup test step, TypeScript validation and Web/API build. Windows installer still running at log time; Electron SQLite smoke and release publishing pending.
- Run #530 (`51527121798`) queued on the same corrected backup test commit.
- PostgreSQL Schema Draft Validation #123 (`51526890010`) SUCCESS: PG15 and PG16, 51 steps each. Cloud Auth Integration #562 (`51526890126`) SUCCESS: PG15 and PG16, 28 steps each. CI containers only; no production Supabase migration.
- No tests skipped or weakened. No production schema/data/deployment changed. SQLite remains opt-in; JSON default; LAN loopback-only.
- Next: complete #529/#530 Windows installer + Electron SQLite smoke + release verification; then inspect the resulting release HEAD and update final evidence.

## 2026-12-24 — Atomic local backup and pre-restore recovery batch (CI pending)

- Re-read live handoff/work log, main HEAD, recent commits and Actions. Baseline `ff9e5395820d233b9f74e11ea4e1975af729f12b`; Run #526 (`51336007698`) SUCCESS, all 20 workflow steps. Pairing/device route batch is verified.
- Audited local SQLite store, backup service/UI, server backup/download/restore APIs, workflow and tests. No backup-specific tests existed.
- Found same-second backup filename overwrite risk, direct-to-final-file writes, scattered filename validation, unbounded reads, and no guaranteed pre-restore recovery snapshot for either restore API.
- Added `src/server/localBackupStore.ts`: atomic temp-write + fsync + hard-link publication, collision-safe suffixes, strict filename validation, regular-file and 100 MB bounds, required-state validation and best-effort retention.
- Integrated automated backups, backup download, file restore and uploaded-payload restore. Both restore endpoints now save a local recovery snapshot before `writeDb`; if snapshot creation fails, active JSON/SQLite data is not replaced.
- Updated restore confirmation UI to explain the safety snapshot.
- Added `src/server/localBackupStore.test.ts` for atomic/collision behavior, path traversal/malformed files, retention, recovery snapshot surviving simulated SQLite write failure, successful restore and SQLite restart persistence. Registered in Windows CI.
- Code commit and workflow run pending; do not mark verified until CI completes. No tests weakened/skipped.
- No Supabase production migrations, customer data, Vercel deployment or production DB changes. SQLite stays opt-in; LAN remains loopback-only.
- Next: validate CI; then test full restore flows on JSON and SQLite in Electron before changing storage defaults.

## 2026-12-23 — Local device route integration and UI authorization alignment

- Baseline main included the successful pairing-rate-limit batch (Run #524, `51333148262`) and prior Run #521 (`51333045092`); both SUCCESS.
- Extracted paired-device issue/list/pair/revoke endpoints from `server.ts` into dependency-injected `src/server/localDeviceRouter.ts`; mounted it with the existing live-session/Owner-Admin middleware, persistent registry/session stores, credential verifier and rate limiters.
- Added HTTP integration tests for unauthenticated and Manager denial, Owner/Admin access, invalid credentials, one-time code/replay, expiry, no-store responses, device list, device-bound session creation, revoke and session invalidation.
- Fixed a frontend/backend mismatch: LocalDeviceManagement UI is now Owner/Admin-only, matching server policy.
- Commits: `5b203b35a6cfdef730b9582031fd43a587bc19e5` (router, tests, server integration, UI, CI registration); `a0381bdeddd2c9b735ea81545f8d63b54b6240e9` (test isolation fix).
- CI Run #525 (`51335753872`) FAILED only in the expiry test assertion: a revoked device from the preceding test remained in the shared registry. 50/51 tests passed; changed assertion to compare with the baseline device count rather than assuming an empty shared registry. No production code regression indicated by that failure.
- CI Run #526 (`51336007698`) queued for the corrected test commit. Await full workflow before marking batch CI-verified.
- Run #525 auto-versioned to v1.1.254 and pushed tag before tests; later release steps were skipped after failure.
- No production DB/data/deployment changes. SQLite remains opt-in; JSON remains default; LAN remains loopback-only.
- Next: verify Run #526. If green, proceed to next security gap: device-pairing endpoint contract and server authorization negative cases beyond the tested local router, then broader SQLite backup/restore acceptance.

## 2026-12-23 — Continuity audit and baseline

- Re-read live repository metadata, `main` branch head, recent commit list, root tree, workflow runs, and existing project context/audit documents.
- Repository: `devrupeshgadkhe/Repo_billingOnHands`; default branch `main`; observed HEAD `8e548d51b1843198afd8de46b6ef97a6bfe4dc96`. HEAD is an automated version bump from parent `6c243194ab26f43c0e79dccab186d3aa4e859df9`.
- Branch protection is disabled according to GitHub branch metadata.
- Run #519 (`51330579798`) for `5baf87a2aea9243bf30f6a78448e3f1c7921584f`: SUCCESS; all workflow steps passed, including TypeScript, web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Run #520 (`51330614092`) for `6c243194ab26f43c0e79dccab186d3aa4e859df9`: IN PROGRESS at audit time. Must poll before claiming latest integration verified.
- Run #518 (`51328150592`) SUCCESS for SQLite auth metadata durability batch; Run #517 (`51328119603`) SUCCESS. Run #516 failed on transient Windows EBUSY cleanup; retry fix passed in #518.
- Reconciled recent history: SQLite metadata durability, local sessions, pairing registry and Device Management UI already exist. Quotations have substantial completed work; user explicitly says quotation work is complete. Do not repeat the old audit's Cloud Quotations gap as current fact or start quotations again without source/test evidence of a specific defect.
- Existing documentation includes stale/conflicting statements: root `PROJECT_CONTEXT.md` and `CURRENT_TASK.md` mix older states; `docs/PRODUCTION_READINESS_AUDIT_2026-12-21.md` and `docs/BUSINESS_MODULE_PARITY_MATRIX.md` predate later quotation and loyalty work. Keep them as historical evidence; this handoff is the current continuation baseline.
- Added and re-fetched the three continuity files on main: `docs/AI_HANDOFF.md`, `docs/AI_WORK_LOG.md`, `docs/AI_CONTINUATION_PROMPT.md` (creation commits `40a33bde`, `085524b7`, `10ea0d3e`).
- No production Supabase schema/data, Vercel deployment or customer data was changed in this audit.
- Next: poll #520; inspect pairing/device routes against UI; add only missing integration tests; keep LAN loopback-only.

## 2026-12-23 — Pairing endpoint abuse-resistance batch

- Baseline main HEAD: `7301e41769cab00ec91cf60f5f43b49bcad0cedc`; previous Run #520 (`51330614092`) was rechecked and is SUCCESS with all 17 steps, including TypeScript, Web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Audit found no pairing-specific rate limit in `server.ts`; the unauthenticated employee pairing endpoint verified username/password and then consumed a one-time code without attempt throttling.
- Added bounded process-local sliding-window limiter: 8 attempts/15 minutes per socket source and per source+username; HTTP 429 + Retry-After; successful pairing clears account-key attempts. Does not trust forwarded IP headers. Process-local limitation explicitly retained; LAN stays disabled.
- Files/commits: `src/server/localPairingRateLimit.ts` (`1f022b26`), tests (`f6492a9e`), `server.ts` (`aceb929a`), workflow test registration (`a9dcdedb`).
- Tests authored: allowed-window threshold/expiry, independent keys and clear, bounded cardinality/empty key, invalid configuration. Not yet executed in this environment; require GitHub Actions.
- Production database/data/deployment unchanged. No production or LAN configuration changed.
- Next: poll CI triggered by latest code/workflow commit; inspect TypeScript, local security test step, Web/API build, Windows packaging and Electron smoke. If green, continue with extracted route-level API tests and multi-client architecture design, without enabling LAN.

## Append template

### YYYY-MM-DD — Short batch title
- Baseline HEAD:
- Change/decision:
- Files/commits:
- Tests executed:
- CI workflow/run IDs and exact outcomes:
- Production/cloud side effects (must explicitly state none, or list approved action):
- Remaining blockers:
- Next single action:


## 2026-12-24 — Cloud Sync payload hardening and RLS coverage

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main`.

**Commits**
- `f62730a7d8c9024317bfbb99409bd82ec339b344` — bounded JSON validator.
- `03618e68afda4ada03eef9c6960b12b58f86d6ff` — validator unit tests.
- `5535bccfd6a59ac48b9423ec52ff2dd5f273b756` — sync route validation.
- `e8a6c42252f69668e4289f76a9b179d923828aa1` — endpoint-specific Cloud JSON parsers.
- `092bbfa4b08dbeb29205f7b445b2d076ad6e8881` — body-size parser tests.
- `5123407b89213cf58b6b67d851a09ab9a010ba22` — sync route negative-path tests.
- `a210c536f814219f67ad7ee685c3398fa5bb05f9` — timestamp regex correction.
- `01e15224421fe15fe4d18ef97ceb7f8597c76a3c` — parser route regex correction.
- `b9391cb8a7059e87e274f30daaccb2af5b329f73` — strict device metadata validation.
- `22b12ec63e72c78f40557fa40bbee883a2d4a982` — expanded SQL RLS tests for five sync tables.
- `277c0f8e15946c06093e0627ad5b9f4ffb6c6356` — TypeScript-safe strict baseVersion validation.
- `e1de53d49145296a35225d4f72aa16afd3cbe421` — preserved INVALID_CHECKSUM error contract.
- `fec56bc3c190db4581214674a982dcee914b0e34` — corrected large-bootstrap parser test CSRF context.
- `019d741bea5dbc540d50ebff34865f6583539cf1` — corrected entity-ID control-character regex; final Cloud/PG CI passes.
- `090c253fcea914a6218fb26942b52c23678cb910` — automated application version bump to v1.1.285.

**Validation**
- Cloud Frontend #396 / `51572535678`: SUCCESS; 266 Cloud API tests (264 pass, 2 skipped, 0 fail), 9/9 Cloud browser E2E, TypeScript, local/cloud builds, Vercel and Cloud bundles.
- Cloud Authentication PostgreSQL #580 / `51572535934`: SUCCESS on PostgreSQL 15 and 16; RLS, sync concurrency, browser business workflows and real PostgreSQL auth integration passed.
- PostgreSQL Schema #128 / `51572044413`: SUCCESS on PostgreSQL 15 and 16; 51/51 steps each, including the expanded sync RLS SQL test.
- Windows Electron #600 / `51572535724`: pending at installer packaging as of this log. Do not claim full batch completion until installer, Electron SQLite smoke and release upload finish.

**Failures and corrections**
- Cloud #392 and Windows #595 initially found `baseVersion: unknown` TypeScript error; narrowed explicitly to `number | null`.
- Cloud #393 found a parser test missing CSRF context and a changed checksum error-code contract; both corrected.
- Cloud #395 and PostgreSQL #579 found entity IDs containing digits were rejected due to incorrectly escaped control-character regex; corrected in `019d741...`. Final Cloud #396 and PG #580 succeeded. No tests were weakened or skipped to obtain green CI.

**Safety**
- No schema migration/DDL changes or production DB operations. SQL fixtures run only in CI test databases.
- No production Vercel/Supabase deployment or secret changes. LAN remains loopback-only. Quotations were not touched.


## 2026-12-24 — Desktop-to-Cloud inbound delta staging, first-run setup and auth E2E

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Implementation**
- Added bounded remote pull validation, durable local inbox, payload hashing/idempotency, sequence collision detection, corrupt-inbox fail-closed handling, atomic file replacement, bounded pull paging, cursor persistence after inbox write, and per-installation sync overlap protection.
- Added Settings UI inbox pending count and sync result reporting.
- Added local PostgreSQL RLS tests for remote device pull cursor updates and local-only device denial.
- Added first-run policy permitting custom credentials to replace only the single documented temporary owner on a pristine blank store.
- Fixed local-session token selection so a local owner cookie is still validated when Authorization carries a separate developer bearer token. The developer portal remains owner-session gated and requires its own developer token.
- Added owner-session + developer-token boundary tests and wired the full desktop-to-cloud E2E into Cloud Authentication PostgreSQL CI.

**Key commits**
- `19ed2a3f9b7103e46b2b719236bd0893e23d5e59` — inbound sync inbox/pull foundation.
- `74f23e7a029847fc792c912db6c876011ba3398b` — inbox unit tests.
- `e1a10c47da89752dc83426d3a7bf93f26f0694e9` — frontend inbox status.
- `58631ca321d1c5fdbd3f87251428a728a19dcd4e` — SQL RLS pull cursor coverage.
- `018e3c3277fbd51837abe548078dd41d5bbf7cc8` — strict inbox read validation.
- `d6f9cb54d664ca94a60989e16dae48f8a8631795` — pull page size/byte bounds.
- `9f6c24ce70842b5fa9d1cd4e1fd2b67e69aa9446` — sync overlap lock.
- `d38dde4eed71e4e78a27013d619a936dc8704172` — first-run temporary owner policy.
- `514a391b74deeb149f1f450f57f00d5862e786c8` — owner cookie precedence with developer bearer.
- `66dbfcc5b85449039d3628e86f742d000207d876` — final E2E enrollment fixture.
- `2e4814376fc0eebb3b6e2afcf6728e0215922ed5` — auto version bump v1.1.295.

**CI**
- Cloud Frontend #611 / `51579327843`: SUCCESS.
- Cloud Authentication PostgreSQL #611 / `51579328064`: SUCCESS on PostgreSQL 15 and 16. Both ran and passed the new local desktop-to-cloud E2E, sync cursor tests, owner setup policy, developer auth boundary, RLS, concurrency and business workflow tests.
- Windows Electron #633 / `51579328049`: still IN PROGRESS at Windows executable packaging when logged. All earlier setup, SQLite/network policy, TypeScript, web/backend build and icon steps passed; smoke, latest.yml and release upload pending.
- Intermediate E2E failures were corrected without skipping tests: temporary default owner replacement was too strict for a pristine blank database; developer portal E2E lacked owner-session cookie context; local session cookie was being masked by a different developer Authorization bearer; the test used stale email/password enrollment selectors and a network-idle wait. Final PG15/16 E2E runs passed.

**Safety**
- No migration DDL applied or production DB/customer data changed.
- No production deployment or secret changes.
- LAN remains loopback-only. Quotations untouched.
- Inbound remote payloads are staged only; no automatic live billing-state merge.

**Next**
- Complete Windows #633.
- Then implement new-device snapshot bootstrap/download and safe entity-specific inbound apply/conflict resolution. Include sidecar backup/restore and device expiry policy.


## 2026-12-24 — Safe single-shop bootstrap guard for secondary devices

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Finding**
- Existing Cloud snapshot download API and local inbound delta staging already existed. They were inspected and not recreated.
- A new device with no local `lastBootstrapAt` could enter the first-bootstrap path even when the shop already had a cloud snapshot. That created a risk that a secondary device's empty/local database could replace the established cloud snapshot.

**Implementation**
- Added a shop-scoped PostgreSQL transaction advisory lock before bootstrap work so competing initial bootstrap requests for the same shop serialize.
- Kept existing idempotent retries replayable.
- After idempotency replay handling, reject a distinct bootstrap request when the shop already has a snapshot: HTTP 409 / `SHOP_ALREADY_BOOTSTRAPPED`.
- Delete the rejected request's idempotency reservation so it does not remain stuck as an in-progress key.
- Local `/sync-now` now maps this code to a clear instruction to download/restore the existing cloud snapshot; it does not upload the secondary device's local database.
- Added route regression coverage for initial bootstrap, successful retry, a separately registered second device, rejected overwrite, unchanged snapshot/change-log counts, and rejected-key cleanup.

**Commits**
- `5ca01f79bfbaabc5f944d168f88a212caf153906` — shop-scoped bootstrap advisory lock.
- `4cd570df227d8d1350b3a421572db9e6e879779b` — reject second shop bootstrap.
- `1d52ec25ed3003cb263ed9ceb0c3c208b9d352d2` — secondary-device overwrite regression test.
- `060e9f9354a3eaa3c93a38bbae241c6a49d1626d` — local sync conflict message.
- `059ca10b27d6fb544ca6f8159150601a7622693d` — fix idempotency cleanup behavior in test mock.

**Tests / CI**
- Cloud Frontend #431 / `51583300718`: FAILED; 263 passed, 1 failed, 2 skipped. The mock deleted the cached idempotency record during expired-key cleanup, making the established retry fail. Corrected without skipping/weaking tests.
- Cloud Frontend #432 / `51583435218`: SUCCESS; TypeScript, 266 API tests (264 passed, 0 failed, 2 skipped), local/cloud production builds, Vercel/Cloud bundles, and 9/9 browser E2E.
- Cloud Authentication PostgreSQL #616 / `51583435252`: SUCCESS on PostgreSQL 15 and 16. Both passed the complete schema runner, RLS/tenant isolation, sync tests/concurrency, business browser E2E, local desktop-to-cloud orchestration E2E, and auth integration.
- Initial Cloud Authentication #615 / `51583300692` was superseded by #616 after the test-mock correction.
- Windows Electron #638 / `51583435219`: PENDING; no job had started at last check. Do not mark the complete release/desktop batch finished until it passes.
- Vercel commit checks remain FAILED for `repo-billing-on-hands` and `billing-on-hands-cloud-migration` with `build-rate-limit`; no production deployment was attempted.

**Safety**
- No migration DDL or production DB/customer data changed.
- No production Supabase/Vercel deployment, secrets, or LAN exposure changed.
- LAN remains loopback-only. Quotations untouched.

**Remaining / next**
- This prevents duplicate bootstrap overwrite but does not yet complete new-device cloud snapshot download/restore or inbound entity apply.
- Next: authenticated secondary-device snapshot download, local staging/restore with a pre-restore backup, and replay/conflict tests. Keep automatic live apply disabled until stock/accounting invariants are defined and tested.
- Readiness unchanged: Local 70%, Cloud 55%, LAN 0%, Production Operations 30%, Client Delivery 63%, Overall 50%. Do not inflate readiness by +5% per commit; this batch is a verified safety guard, not complete multi-device restore capability.



## 2026-12-24 — Authenticated secondary-device Cloud snapshot restore

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Baseline and findings**
- Re-read current handoff/work log and inspected live main, commits, Cloud sync snapshot API, PostgreSQL RLS test, local sync client, local backup/restore API, SQLite persistence and Settings UI.
- Existing snapshot GET endpoint and local safety-backup restore route were already present; they were reused, not rebuilt. Existing inbound delta staging remains review-only.
- Existing bootstrap protection prevents a second device from overwriting a shop snapshot. This batch completes the next missing leg: secure snapshot preview and explicit local restore.

**Implementation**
- Added Owner/Admin-only `POST /api/cloud-sync/snapshot-preview` with cloud CSRF/login, registered device snapshot GET, checksum verification, exact entity-count reconciliation, migration UUID validation and positive safe cursor validation.
- Preview does not mutate local DB. It fails closed if local operational records exist or local outbox has pending/conflict/rejected entries.
- Settings UI displays checksum/cursor/entity counts and requires an explicit danger confirmation before restore.
- Restore uses the existing `/api/db/restore` endpoint, which writes a pre-restore safety backup before replacing JSON/SQLite state. After successful restore, a separate cursor-commit endpoint verifies exact counts and the preview's checksum/cursor.
- Cursor commit requires a fresh authenticated preview in server memory (15-minute expiry), exact metadata match, and consumes the preview after success. Arbitrary cursor advancement without a preview returns `SNAPSHOT_PREVIEW_REQUIRED`.
- Added SQL RLS assertion for the remote shop's own snapshot metadata (checksum, payload, sequence). No schema DDL/migration changed.
- Settings uses the app's confirmation dialog and reloads workspace after successful restore.

**Commits**
- `e74302ba9c9e6117dfe60c3a730fe2d56a574093` — authenticated cloud snapshot preview.
- `0ddeecd4b903c54045dc6fb058fa236a72fafb4b` — Owner/Admin gate.
- `f69d449391c9f7472b2436908201f2d98a1c5f49` — Settings UI preview/restore.
- `2995cec849960d380c89aed6b7dd21b00fab918f` — snapshot route and validation tests.
- `7d26e0a6b28e75d8f971d198c611943d05d22653` — Cloud Auth CI registration.
- `b8aca880ffb075a5b154aef328db7e6a958c3de4` — SQL snapshot RLS metadata assertion.
- `d15833d463761a0a47484cabb76237b704c8cd3b` — Cloud Frontend CI registration.
- `6f3b845401136f948d4332870669e1017848761a` — fresh-preview cursor-commit guard.
- `4903cbee4dbd696e8b19c8d5b555e9220048c661` — fresh-preview cursor-commit regression test.
- `d950a59a94e73826315347136bac0597228b22e0` — confirmation dialog and reload UX.
- Automated app version: `1.1.298`, version commit `56a1dd3cf6ae5a0a096a0473310260ff74f7a962`.

**Tests and CI**
- Cloud Frontend #439 / run `51586681883`: SUCCESS. TypeScript; snapshot tests 6/6; Cloud API 266 total (264 passed, 0 failed, 2 existing skipped); local/cloud builds; Vercel and dedicated Cloud bundles; browser E2E 9/9.
- Cloud Authentication PostgreSQL #622 / run `51586660085`: SUCCESS on PostgreSQL 15 and 16. Both passed schema/migration runner, RLS, cloud API suite, local sync tests, snapshot preview/cursor tests 6/6, advisory-lock concurrency, browser business E2E 9/9, desktop-to-cloud orchestration E2E and real PostgreSQL auth integration.
- PostgreSQL Schema Draft Validation #130 / run `51586232969`: SUCCESS on PostgreSQL 15 and 16, including the SQL snapshot metadata RLS assertion.
- Windows Electron #646 / run `51586681910`: PENDING / no job started at last check. Previous #638 / `51583435219` was SUCCESS for v1.1.297; it does not validate this latest source SHA. Do not mark current Windows release verified until #646 completes.
- Vercel checks remain failed on both projects with `build-rate-limit`; no production deploy was attempted.

**Failures/cancellations**
- Intermediate Cloud Frontend #436 and Cloud Auth #620 completed successfully before the cursor-preview hardening; later rapid commits cancelled superseded runs #437/#438/#621. Final code is verified by #439 and #622. No tests skipped or weakened to obtain green CI.
- Windows #643–#645 were cancelled by subsequent pushes; latest Windows run is #646.

**Safety**
- No production DB/customer data or Supabase schema/data touched; no production deployment, secret or LAN changes. SQL change was test-only. LAN remains loopback-only. Quotations untouched.

**Readiness / next**
- Evidence-based estimate: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%. This is a bounded verified improvement, not an automatic +5% per push; automatic entity apply, conflict resolution, LAN and deployment remain unverified.
- Next: entity-specific inbound delta review/apply with immutable invoice/payment/stock invariants, conflict UX, replay protection and backup/rollback tests. Keep live auto-merge disabled until the invariants pass.


## 2026-12-24 — Fail-closed local sync outbox and snapshot-restore guard

**Repository / branch:** `devrupeshgadkhe/Repo_billingOnHands` / `safety/outbox-corruption-guard-20261224`, based on live main `3587791ae10f3af6df7d27075114386b54548f62`.

**Finding**
- `readLocalOutbox()` treated malformed JSON and non-array content as an empty queue. Snapshot preview used this reader to decide whether local changes could be safely overwritten. Corruption could therefore hide pending local changes.

**Implementation**
- Strictly validate outbox container, entry identity, operation, payload, hash, timestamp, status, version and sync cursor; reject unknown states instead of dropping them.
- Bound the local outbox at 5,000 entries / 25 MB.
- Make writes atomic with same-directory temporary file + rename and restrictive permissions.
- Snapshot preview fails closed with `LOCAL_OUTBOX_CORRUPT` before contacting Cloud.
- Status API returns `503 SYNC_OUTBOX_CORRUPT` or `503 SYNC_INBOX_CORRUPT` rather than returning a false empty/healthy queue.
- Settings UI surfaces the status failure to Owner/Admin.
- Register local queue validation tests explicitly in Cloud Frontend CI because `npm run test:cloud` does not include `localSyncReadiness.test.ts`.

**Commits**
- `a642f152abfc72c6b403f5a5a9b8520c691c7a02` — backend fail-closed outbox validation and atomic writes.
- `930133745be11483ff40a3fe927e006c819e8cfe` — local outbox read/write tests.
- `ce6ef87c2c2d9949b28a1dc267e5eb390ffa65ef` — snapshot preview and status route regression tests.
- `39426a862589c77420da0abb9e3a07dbd9906577` — Settings UI safety error.
- `791c306e4551fb7730c54f5a5bfd9b360fa4d5db` — control-character validation correction.
- `c1c2aff123459911824fa9af9750f4441639fa98` — Cloud Frontend workflow test registration.

**Tests / CI**
- Added valid atomic write/read test, corrupt JSON test, non-array structure test, invalid status/identity test, snapshot preview fail-closed test and status 503 test.
- CI is pending; no success claim until a workflow run verifies lint, local queue tests, snapshot route tests, Cloud API suite, builds and browser E2E.

**Safety / deployment**
- No database migration/DDL, customer data, production database, Supabase data/schema, secrets, DNS/domain, or production deployment changed.
- New Vercel project `billing-on-hands-cloud` is linked to the original repository; link-only creation produced no deployment. It is in the same Hobby team and does not remove the rate limit. Do not merge to main until production auto-deploy behavior is safely controlled/approved.
- LAN remains loopback-only. Quotations untouched. No readiness percentage increase pending CI.

**Next**
- Draft PR for CI verification only; do not merge or deploy production. If CI passes, address Vercel production-deploy gating, then continue entity-specific inbound delta review/apply with accounting/stock invariants and conflict/replay/backup tests.


**Follow-up hardening (same batch)**
- Outbox reader now uses `lstat`, treats only `ENOENT` as an empty/nonexistent queue, and rejects symlink/non-regular files to avoid a linked file being treated as trusted local state.
- Added symlink regression test. Commit: `6927a3c028ea63b835969b21a31b3e2f967ab0d7`; test: `85e84e55c93b6754e0644acca399a2bff69be207`.


**CI completion**
- Cloud Frontend Validation #444 / run `51588598691`: SUCCESS on source SHA `0292527163a4535e1467060e343bf2216efdf68d`. TypeScript, local queue safety tests, snapshot route tests, Cloud API tests, builds/bundles and browser E2E passed.
- Cloud Authentication PostgreSQL Integration #627 / run `51588598726`: SUCCESS on PostgreSQL 15 and 16; schema/RLS/tenant isolation, sync concurrency, snapshot tests, cloud browser workflows, local desktop-to-cloud E2E, stock/catalog and auth integration passed.
- New Vercel preview deployment `dpl_5UmGW5yhW1Uy5AMDHxXVwq3RqYLC` is READY at `https://billing-on-hands-cloud-lqb5dskkj-rpgadkhe123-2119.vercel.app`, target preview only. No production deployment.
- Draft PR #34 remains open and unmerged. Main remains `3587791ae10f3af6df7d27075114386b54548f62`. Readiness percentages remain unchanged until safe merge.


## 2026-12-24 — Local backup/restore preserves Cloud Sync inbox and outbox

**Baseline / scope**
- Re-read handoff and work log; audited the existing backup store/router, manual backup endpoint, automated backup + Drive export, JSON/SQLite persistence, sync sidecar files, and tests.
- Work is on draft PR #34 branch `safety/outbox-corruption-guard-20261224` in the original repository. Main remains `3587791ae10f3af6df7d27075114386b54548f62`. No Quotations changes.
- Found backups contained business state but omitted `sync-inbox.json` and `sync-outbox.json`; restore could replace the business DB without preserving queued sync changes.

**Implementation**
- Added a versioned SHA-256 protected sidecar bundle with exact client/device/tenant/shop identity.
- Bundle includes validated outbox and inbox records only. It excludes credentials, entitlement signatures, cloud endpoint/device config and current sync cursor.
- Restore requires exact identity match, merges by mutation ID and cloud sequence, rejects changed content, preserves current conflict/rejected outbox states, and never downgrades acknowledged mutations to pending.
- Manual JSON export, automated snapshots and Google Drive payload now include the sync queue bundle.
- Backup file restore and uploaded JSON restore both pre-validate queue compatibility before business DB writes. Pre-restore safety backup contains current queues. If queue application fails, sidecar writes roll back and the router attempts to restore previous business state.
- Settings UI explains identity constraints and reports reconciled queue counts.
- Inbox reads reject symlink/non-regular/oversized files; size error now correctly says 50 MB.

**Tests**
- Added bundle validation, checksum tampering, idempotent merge, foreign identity, duplicate sequence conflict and legacy compatibility tests.
- Added JSON and SQLite restore integration tests, uploaded JSON restore test, foreign-device no-write test, and business DB rollback test when queue application fails.
- Added backup file reader rejection for invalid embedded sidecar metadata, plus inbox symlink and oversized file tests.
- Registered new tests in Cloud Frontend Validation and Windows Electron workflow. Windows workflow is push-only and intentionally not run from this draft PR branch due automated version/tag/release side effects.

**Major commits**
- `737556bf70090b8c2b8d10adc49a112f74372014` — identity-bound sidecar backup module.
- `61e4f4e22591136088feb0db04fc18659ee8f67b` — backup router integration.
- `9ce66439abec5078cf150cdcff3579c17b815c4a` — automated backups and Drive payload.
- `a971d944a9450046b28b23b5a96584cb844f9ce3` — immutable queue conflict handling.
- `00b6dbc0f5a3b1c816f4f2dc066eeba83ba705bc` — embedded sidecar validation.
- `1ee4447db0c8535be67affccfd4d66f8f754c87f` — inbox lstat/size guard.
- `a130d75c350708e266b35f08d6c349a8edc00a26` — manual JSON export.
- `486006dc30b4fccc54db2580e4e686072cade188` — Settings UX.
- `72ada0cfe00574a00e48c11b042af5eb0499da64` / `7a6b8be5542ed878db9e91b8fee04db6926c25db` / `204593186b8705213786d86d75e26a154baec3ca` — JSON/SQLite, upload restore, rollback and corruption tests.
- Cloud CI registration: `e03e44428680c34d1138d464486b3ffbecd6d518`; Windows test registration: `bb9f6f8b7ba3bfdbf6de50a688293f9671d27aef`.

**CI / safety**
- CI is pending for final branch head; no success claim until the full Cloud Frontend workflow passes.
- No production database/customer data, SQL schema/migration, Supabase, Vercel Production, DNS, secrets or LAN changes. LAN remains loopback-only.
- No readiness increase pending CI and merge.

**Next**
- After verification, continue read-only entity-specific inbound delta review/validation; keep live apply disabled until invoice/payment/stock accounting invariants and replay/rollback tests are proven.


**CI failure investigated and corrected**
- Cloud Frontend #461 / `51590596325` failed at the oversized inbox test. The new reader raised a size-limit error inside a try/catch that converted it into a generic unreadable-file error. Moved lstat/size validation outside the read catch so the explicit safety-limit error is preserved.
- Commit: `3db13e681ce862c8db4a3eb677ae9e04fbd83797`.
- 22/23 local sync readiness tests passed in #461; the one failing assertion was corrected. All later sidecar backup tests were skipped by the workflow after this early failure. Cloud Auth #644 / `51590596237` was cancelled by subsequent pushes. Full rerun pending on latest head.


**Second CI correction**
- Cloud Frontend #464 / `51590820308` passed the oversized-file test but failed the symlink test because `lstat` correctly reports the path as a non-regular file; the test expected the generic read-error wording.
- Corrected only the assertion to expect the explicit `not a regular file` error. Commit: `59c464e426b3604fdc5df3c0d7ecc17b685438cf`.
- Again 22/23 tests in the local sync readiness step passed; all other tests in the job before this step passed. Re-run on latest PR head; do not skip the regression test.


**Final CI verification — 2026-12-24**
- Cloud Frontend Validation #466 / `51591020571`: SUCCESS on PR head `e2b334b0ffc7e5ce238316df58834232db5f484a`. TypeScript passed; developer session 4/4; snapshot restore 8/8; local sync readiness 23/23; local backup + sidecar recovery suite 23/23; Cloud API 266 total (264 pass, 0 fail, 2 existing skips); local/cloud builds, Vercel and dedicated Cloud bundles passed; browser E2E 9/9.
- Cloud Authentication PostgreSQL Integration #649 / `51591020621`: SUCCESS on PostgreSQL 15 and 16. Both matrices passed schema/migration runner, RLS/tenant isolation, Cloud API tests, sync cursor and snapshot tests, concurrency, browser business E2E 9/9, desktop-to-cloud orchestration, tenant/shop discovery, catalog/stock, restaurant lifecycle and PostgreSQL auth integration.
- The first two frontend attempts (#461 and #464) and corresponding auth run #647 exposed test expectation issues; corrected the reader's explicit size-bound error and symlink test expectation. No test was removed or skipped. Final #466/#649 are green.
- Windows Electron workflow includes the new sidecar test file but was not run on the PR branch because its push workflow auto-mutates version/tags and publishes releases. No new Windows installer verification for this batch.
- Final code SHA tested: `59c464e426b3604fdc5df3c0d7ecc17b685438cf`; handoff/work-log branch HEAD before this update: `e2b334b0ffc7e5ce238316df58834232db5f484a`.
- No production DB/customer data, Supabase, SQL migrations, Vercel Production deployment, secrets, DNS or LAN changes. PR #34 remains draft/unmerged pending safe production-deployment gate review.


## 2026-12-24 — Metadata-only inbound Cloud delta review (CI pending)

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `safety/outbox-corruption-guard-20261224` (Draft PR #34, based on main `3587791ae10f3af6df7d27075114386b54548f62`).

**Audit and implementation**
- Re-read current handoff/work log, live main and CI, then inspected inbox validation/storage, cloud entity policy, local router authorization, Settings UI and PostgreSQL RLS tests.
- Added `classifySyncEntityForReview` using the same versioned-master and closed-day guard entity sets used by Cloud sync.
- Added metadata-only, paginated Owner/Admin `GET /api/cloud-sync/inbox-review`; validates cursor/limit, rejects duplicate sequences, fails closed on corrupt inbox, and excludes payload values/hash.
- Added Settings UI for entity-specific staged change metadata. All entries show review-only / apply-disabled; no remote data is merged into live JSON or SQLite.
- Added HTTP/unit tests for owner/admin denial, metadata minimization, unchanged inbox bytes, pagination, unclassified entity policy, invalid cursors/limits and duplicate sequence detection.
- Extended PostgreSQL RLS tests for entity-specific change-log metadata and payload visibility. Test fixture only; no schema migration or DDL.
- Registered new tests in Cloud Frontend, Cloud Auth PostgreSQL and Windows Electron workflows.

**Commits**
- `acfa6ebe420f8c845e4df2d17134663cbe4ce291` — Cloud entity review classifier.
- `3b4311d859bd9a68dc94f64d23baaed972c90f28` — metadata-only review page model.
- `e272393f6fede7fee720d873c354e720aadcb250` — unit and HTTP route tests.
- `d69f9ed4face34503eb953f33b8c99819748a056` — Owner/Admin review API.
- `b4823055c8edb5ef9d2c3c5c9de947a0cef057c6` — Settings review UI.
- `e455d4143c6411a93633b13b2da2c4497535da35` — Cloud Frontend CI registration.
- `86404a6662bffc0c11480d51ffd6a8fc8822dea9` — Cloud Auth CI registration.
- `973d6a93dd79fe5c586a7276a63279d5cf6b581b` — Windows Electron test registration.
- `88fce4688f074d849d9c53f44ae87cf9993353dc` — PostgreSQL RLS payload isolation assertion.

**Tests / CI**
- Cloud Frontend Validation #474 / run `51594897115`: SUCCESS on final branch HEAD `17026df6ccc28eb6ddcdbb3bd51658acf985c980`. TypeScript, local sync inbox/outbox safety (including all five new inbox-review tests), local backup/sidecar tests, Cloud API tests, local/cloud builds, Vercel and Cloud bundles, and browser E2E passed.
- Cloud Authentication PostgreSQL Integration #657 / run `51594897196`: SUCCESS on PostgreSQL 15 and 16; both matrix jobs completed 32/32 steps, including SQL sync RLS tests, local sync tests, cloud auth integration, business browser E2E and desktop-to-cloud orchestration E2E.
- PostgreSQL Schema Draft Validation #132 / run `51594897191`: SUCCESS on PostgreSQL 15 and 16, including the expanded entity-specific change-log payload isolation assertion.
- Cloud Migration Foundation Validation #319 / run `51594897189`: SUCCESS; lint, foundation unit tests and production application/cloud API builds passed.
- No failing tests on final HEAD. Earlier runs from intermediate rapid pushes were cancelled/superseded; no tests were skipped or weakened.
- Windows Electron workflow remains push-only and was intentionally not run from the draft branch because it auto-bumps versions/tags and publishes releases. The new review tests are registered in its test command for the next approved main push.
- Vercel preview deployment for this branch is READY with target `null` (preview only). Existing `repo-billing-on-hands` and `billing-on-hands-cloud-migration` checks remain rate-limited for 24 hours; no Production deployment occurred.

**Safety**
- No production DB/customer data, schema migration/DDL, Supabase data, Vercel deployment, secrets or LAN settings changed.
- LAN remains loopback-only. Inbox entries and cursor are read-only; no apply/resolve API exists. Quotations untouched.
- Readiness unchanged pending CI: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%.

**Next**
- Poll all relevant CI, inspect any failure logs, fix regressions without weakening tests, and update this log/handoff with exact run IDs. Do not enable entity apply until invoice/payment/stock invariants, replay protection, and rollback tests are proven.


## 2026-12-24 — Typed entity-level Cloud outbox and version acknowledgements

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `safety/outbox-corruption-guard-20261224` (Draft PR #34; code tested at `8f86a283f18453b7e833aaaef746b55de13ecc37`). Live main remains `3587791ae10f3af6df7d27075114386b54548f62`.

### Implementation
- Replaced summary-only local outbox writes with diffs between previous and next `DatabaseState` for supported entity collections. Emits typed entity payloads for business profile/settings, master records and transactional records; excludes credentials and Quotations.
- Added version-aware local outbox records. Cloud push response includes current/accepted entity version; duplicate retries resolve the persisted version through tenant/shop-scoped `sync_inbox` to `sync_change_log` join.
- Local outbox retains authoritative `serverVersion`, computes subsequent `baseVersion`, sends one mutation per entity per request and blocks later same-entity entries after a conflict/rejection.
- Deletion tombstones retain original fields and business dates so Liquor Shop closed-day checks are not bypassed.
- Local write path rolls back previous database state if outbox persistence fails; restore path suppresses echo mutations.
- Settings API/UI exposes pending outbox counts by entity.
- No DDL migration needed; existing PostgreSQL version/change-log and tenant/shop RLS structures are reused.

### Tests
- Added `src/server/localSyncOutbox.test.ts` with coverage for typed diffs, Quotations exclusion, version chaining, one-per-entity batching, server version persistence, missing version fail-closed, conflict blocking, pre-bootstrap queue retention, tombstone dates and duplicate IDs.
- Extended `src/server/cloud/syncRoutes.test.ts` for applied/deduplicated/conflict version responses.
- Updated `src/server/cloud/syncConcurrency.test.ts` for the joined idempotency/version query.
- Updated desktop-to-cloud orchestration E2E mock to return authoritative version.
- Registered tests in Cloud Frontend, Cloud Auth PostgreSQL, Cloud Migration Foundation and Windows Electron workflows.

### Final CI (code SHA `8f86a283f18453b7e833aaaef746b55de13ecc37`)
- Cloud Frontend Validation #493 / `51602168057`: SUCCESS, 20/20.
- Cloud Authentication PostgreSQL Integration #676 / `51602167897`: SUCCESS, PostgreSQL 15 and 16 each 32/32.
- PostgreSQL Schema Draft Validation #151 / `51602168034`: SUCCESS, PostgreSQL 15 and 16 each 51/51.
- Cloud Migration Foundation Validation #339 / `51602168052`: SUCCESS, 12/12.
- Intermediate failures and corrections:
  - TypeScript rejected the old two-argument outbox helper call in readiness E2E; updated it to the new previous/next state contract.
  - Advisory-lock test matched the previous unjoined inbox query; updated it to assert the joined idempotency/version query still runs after locks.
  - Tombstone fields initially lost the original payload and the test expected exact old shape; preserved payload/date metadata and asserted required fields.
  - Initial outbox gating skipped pre-bootstrap changes and broke enrollment E2E; removed that gate so changes are queued and pushed after bootstrap.
  - E2E mock omitted the new authoritative version field, causing sync-now to fail closed; updated mock response with version.
  - Cloud Migration Foundation workflow initially had duplicate `run` keys; split into separate named steps and added the appropriate path filters.
- All failures above are fixed; final CI runs all pass. No tests were skipped or weakened.

### Commits
- `6d8255136e25ea6eef00782eef5392a039b6c8c5` typed entity diff and version-aware local outbox.
- `161618417ac79dae733f9d2eae47d4e3da334179` local write integration and rollback.
- `71f8a6bf7b4fd6697dbdd932e9acd57f2423a218` one-per-entity push batching and version persistence.
- `66a7fa6c359011bc2718b6a6feb3faac7f12c2d7` authoritative Cloud version acknowledgements.
- `eda093f5b4dd64f2ce8f03e4bb93eddcad34a7f0` Cloud version acknowledgement tests.
- `a7a655bcfc02e5c8539e08637dabd3636f2cc0df` local typed-outbox regression suite.
- `db3920b15946b9ff6bd53eb348abeab5bf6cb3ef` entity-wise outbox status API.
- `1df50db26644db444807114200796c2bbace8ced` Settings entity queue summary.
- `2080fca5f6fc9d7eafaf685ffbbd6dadf1216389`, `8780f6c975122220ccb5e207923778717b8b63cf`, `ed1d9c5c8cc43063915480d7fa4418b95b435870`, `b0c42c036eccef4d4c45feb0d81927fa36c56a40`, `2d2ccad2eaa65e8730e29c0d7c2026fda73c868b`, `1181fa9df31b182297f3cf5681e059641ea0918b`, `8f86a283f18453b7e833aaaef746b55de13ecc37` — regression corrections and E2E updates.
- Workflow registration/fixes: `d7749c7f98a854e230b4792b5f2c80b11dedd2f6`, `2c6b3485042c3200ecccb933439ad7d17c8396b3`, `8f8f632763439775a8e7a2c166f163e8cb86d9d1`, `0b302fcea158f752ca29f81059307263befa707a`, `f3b616617cea18d2a6086279f38bf996b387586a`, `689f776dccc0b9f8c9be7a6a54920acf0459f561`.

### Safety and readiness
- No production DB/customer data, migrations/DDL, Supabase, secrets, production deployment, DNS or LAN exposure changed. LAN remains loopback-only.
- Backup restores do not enqueue new outbound deltas. Credentials excluded. Quotations untouched.
- Readiness estimate updated based on verified capability: Local 70%, Cloud 65%, LAN 0%, Production Operations 30%, Client Delivery 70%, Overall 55%.

### Next
- Design entity-specific inbound apply/conflict resolution only after version reconciliation, replay protection, accounting/stock invariants and rollback tests are proven. Incoming changes remain review-only.
