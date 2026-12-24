## 2026-12-24 — Cloud Sync status and RLS verification (latest CI progress)

- Frontend: Cloud workspace fetches selected shop sync status and displays plan eligibility, subscription, bootstrap migration state and latest sequence. Missing response fields are rendered safely. Cloud browser E2E explicitly mocks the status contract and asserts the sync status panel.
- API: syncRoutes.test.ts asserts 403 for a tenant and a shop without active membership.
- PostgreSQL: tests/009_selective_cloud_sync_tests.sql checks actual billing_app_runtime RLS for remote shop visibility, cross-shop isolation, local-only tenant isolation and denied local-only writes.
- Source/UI commits: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1; fb3ee83e1ae518061bd319b2469d7be533edeff7. SQL test corrections: 65da1dae8be2925767a03ca24641ac6b7f2d40b1; b0e140be201f569f6153ed953fc46d8a961dc71e; b5d3b6268786bf6050e3beaf922fc1a0a3d62fcc.
- Cloud #383 (51570184333) SUCCESS; 9/9 browser E2E passed.
- PostgreSQL Schema Draft #127 (51570245718) SUCCESS; PG15/PG16 51 steps each.
- Cloud Auth PostgreSQL #566 (51570245614) SUCCESS; PG15/PG16 28 steps each.
- Windows Electron #587 (51570184454) IN PROGRESS: local security/SQLite/network tests, TypeScript and Web/API build passed; installer packaging, Electron smoke and release upload pending.
- Failed intermediate runs #124/#563, #125/#564, #126/#565 were due SQL test quote syntax, then fixture ID collision; fixes are included in #127/#566. Cloud #382 failed on incomplete test mock response; defensive UI + explicit E2E mock fixed it in #383.
- No production schema or data changed. LAN loopback-only. Quotations not modified.

## 2026-12-24 — Cloud Sync status visibility and runtime RLS verification (CI pending)

- src/cloud/cloudApi.ts exports CloudSyncStatus and getSyncStatus(); src/cloud/CloudApp.tsx displays the selected shop's remote-plan eligibility, subscription state, bootstrap migration status and latest sequence. Request cleanup prevents stale tenant/shop responses from overwriting the current selection.
- src/server/cloud/syncRoutes.test.ts adds negative API assertions: sync status is denied for an unrelated tenant and an unassigned shop.
- docs/sql/tests/009_selective_cloud_sync_tests.sql now exercises the actual runtime RLS policy on sync_shop_watermarks: remote shop sees only its own row, cross-shop and local-only contexts see no rows, and local-only writes are denied.
- Source commit: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1. SQL test quoting correction: 65da1dae8be2925767a03ca24641ac6b7f2d40b1.
- Initial PostgreSQL runs #124 (51569629628) and #563 (51569629615) failed because of malformed dollar-quote terminators in the new test. Corrected using named dollar quotes; reruns #125 (51569815306) and #564 (51569815268) are queued.
- Cloud #382 (51569629602) is running browser E2E after TypeScript/build/bundle checks passed. Windows #586 (51569629618) is packaging the installer after local security/SQLite/network tests, TypeScript and Web/API build passed.
- Do not mark complete until all four current runs pass. No production migration or deployment; the SQL test runs only against disposable PostgreSQL CI databases.

## 2026-12-24 — Developer Portal session expiry and revocation (CI pending)

- `src/server/developerSessionStore.test.ts` covers active-token resolution, expiry at the exact boundary, single-session revocation without affecting other sessions, invalid issuance and expired-session pruning.
- `src/server/cloudEnrollmentRouter.ts` now requires a token to exist in the active process registry; stateless signature fallback was removed. `POST /api/enrollment/logout` revokes the supplied developer bearer token. A process restart invalidates all outstanding developer sessions.
- `src/cloud/CloudEnrollment.tsx` Sign Out invokes the logout endpoint and clears local in-memory developer state.
- CI registration: Cloud workflow step runs `npx tsx --test src/server/developerSessionStore.test.ts`; Windows Electron local security test list includes the same file.
- Source commits: `061d0730f7bb3a6ba95ab68992a6513e42527336`, `8c6b9638b46685416eb0e382ecf6efd48429fef2`, `cc5ff91ba0081ed0e4b3d1a51f2f38a5cb297fb3`, `353146e78499efa43d0b26d30c3e82672c7f90fe`; CI commits: `2e81c060cc86e5a6281b229b94f782299bfc1406`, `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`.
- Cloud #377 (`51568009253`) QUEUED on `2e81c060...`; Windows #580 (`51568022115`) PENDING on `15f2a7f...`. Wait for both before claiming verification. Prior batch Cloud #376 (`51563865489`) and Windows #579 (`51563865453`) SUCCESS.
- No database migration, production DB/customer data, cloud deployment or secrets changed. LAN remains loopback-only. Quotations untouched.

## 2026-12-24 — Cloud Sync and Developer Portal employee authorization (CI pending)

- Unit tests in `src/server/localModulePermissions.test.ts` assert all 9 local Cloud Sync routes and Developer Portal status/claim/unlock routes are Owner/Admin-only; Manager/Cashier denied even with Settings view/create/update.
- Electron smoke test in `scripts/electron-smoke-test.cjs` asserts employee 403 for Cloud Sync status, outbox, bootstrap package, sync-now, license activation, Developer status, claim-admin and unlock.
- Source commits: `fc4c70060b46897a9946bdc9ea70c6a25f5a1046`, `a38aad3a268866601eb798719a54d22e73b5fd4e`, `bd5c80d73081f51e54fe79b6bb98e3d91dbfd90f`, `cb1b95c3b274734806efaf0a9edeb150392da883` (UI), `ac052672ad1892072a9b0bea22f767f211e031a1` (CI path coverage).
- Latest source after UI/CI changes: Windows #579 (`51563865453`) PENDING with no job assigned. Cloud #376 (`51563865489`) IN PROGRESS: TypeScript, Cloud API tests, local/cloud builds, Vercel/API bundles and syntax checks PASSED; Chromium installation in progress, browser E2E pending. Earlier #577, #578 and Cloud #375 were superseded/cancelled, not test failures. Do not call complete until latest-source Windows installer/Electron smoke and Cloud browser E2E pass.
- No DB migrations or production data/deployment changes. LAN remains loopback-only. Quotations untouched.

## 2026-12-24 — Employee access controls for AI diagnostics and LAN discovery (CI pending)

- `src/server/localModulePermissions.test.ts`: AI invoice scanner routes require `purchases.create`; catalog parser requires `items.create`; AI diagnostics, Munimji key-pool status/testing and LAN discovery are Owner/Admin-only. Manager/Cashier must be denied even with ordinary Settings permissions.
- Electron smoke: employee session must receive HTTP 403 for `/api/munimji/status`, `/api/munimji/test-keys`, `/api/ai/engine-signature`, `/api/ai/quota-status`, and `/api/server-info`.
- Latest application source: `d5142ba5cf8fe26708ed1883d3a1efd940b69318`. Windows #574 (`51559959045`) PENDING; Cloud #372 (`51559959094`) QUEUED. Do not declare this batch verified until both complete.
- Prior projection batch verified: Cloud #368 (`51557575993`) SUCCESS; Windows #569 (`51557467199`) and #570 (`51557575879`) SUCCESS, including installer, Electron SQLite smoke and release upload.
- No schema migration needed; API authorization only. No production data/deployment changes. LAN loopback-only; Quotations untouched.

<!-- Current verification ledger: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-24 — Local API authentication and privileged-operation tests (Windows CI pending)

- Added local API auth tests for cookie parsing/attributes, exact public allowlist, unauthenticated business API denial and valid bearer/cookie session acceptance.
- Added local session single-token revocation tests; added backup-router tests proving denied export/restore requests do not write active state.
- Electron smoke covers first-run setup data-preservation guard; anonymous `/api/db`, backup, restore and reset return 401; public registration is closed after owner exists; employee sessions cannot reset/export/restore or execute manual loyalty/AI write operations; `/api/db` does not disclose password hashes; owner backup/restore path remains usable.
- Windows workflow local security step explicitly includes `src/server/localApiAuth.test.ts`.
- Cloud Frontend Run #360 (`51538697851`) SUCCESS, all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`: TypeScript, Cloud API tests, local/cloud builds, both bundles, syntax checks and browser E2E.
- Windows Run #555 (`51538339883`) refreshed to latest source `9d3285e...`; local security tests, TypeScript, Web/API build and icon checks passed. Windows executable packaging still in progress; Electron smoke and release steps pending. Run #557 (`51538698060`) pending.
- Superseded Windows runs #551–#554 and #556 cancelled by newer commits; no failing assertions were reported in the current runs.
- No tests weakened/skipped. No production DB/data/deployment changes. LAN loopback-only; Quotations not touched.

## Current verification checkpoint — local module capability batch (2026-12-24)
- Latest source commit: `6696ed81b13fe24b5fce7b968bb99241c3801b50`; current `main` HEAD before documentation commits is the same SHA.
- Added module/action authorization for local business routes and protected Munimji process writes with Owner/Admin.
- Tests added: `src/server/localModulePermissions.test.ts`; Electron smoke now checks employee denial for `/api/munimji/process`.
- Cloud Frontend Run #364 (`51555130999`) SUCCESS, all 15 steps on source `6696ed81b13fe24b5fce7b968bb99241c3801b50`. Windows Run #564 (`51555130940`) pending behind Run #558 (`51554913876`), which is still packaging an earlier commit; latest-head Windows verification is still pending.
- Known limitation: `GET /api/db` still returns full business data to authenticated employees; password hashes remain redacted. Do not claim data minimization is complete.
- No production/cloud data changes or migrations. LAN remains loopback-only; Quotations not touched.
## 2026-12-24 — Local bootstrap data minimization (CI pending)
- Latest source fix: `3ed39cbd1570d5b51d5cf44784077c9e537917f7`; latest application batch commit before fix: `86f39ec2c6dd42fd32fae0ab5bea12195a65e1d5`.
- `/api/db` now applies per-module view-capability projection for non-owner employees. Owner/admin keep full state; employee user directory omitted; sales/purchase invoice data, transactions, and liquor sub-ledgers are filtered; liquor purchase costs/excise license and audit logs are restricted.
- New tests: `src/server/localDatabaseProjection.test.ts`; Electron smoke covers limited-cashier response. No frontend contract change or DB migration; persisted JSON/SQLite state untouched.
- Windows #565 (`51557321786`) failed TypeScript because `settings` was missing from permission module union; corrected in `3ed39cbd...`. Cloud #368 (`51557575993`) SUCCESS, all 15 steps. Windows #569 (`51557467199`) refreshed to latest source (version commit `c0553ed...` parent `3ed39cbd...`); tests, TypeScript, build and icons passed, packaging still in progress. Windows #570 (`51557575879`) pending. Batch not complete until Windows installer/Electron smoke/release pass.
- No production data/deployment/secrets changes; LAN loopback-only; Quotations untouched.

## Cloud Sync payload boundary and RLS tests (2026-12-24)

- `npm run test:cloud` now includes `syncPayloadValidation.test.ts`, `cloudServer.test.ts`, and expanded `syncRoutes.test.ts`.
- Bootstrap JSON is limited to 50 MB on the dedicated Cloud API; incremental push is limited to 2 MB; other Cloud API JSON remains limited to 1 MB. These are API parser limits, not a guarantee that Vercel ingress accepts 50 MB; chunked bootstrap remains required for larger Vercel transfers.
- Bootstrap snapshots and mutation batches are structurally bounded by nesting depth, total nodes, array length, string length and object-key count. Mutation DTOs validate entity type, base version and ISO client timestamp.
- PostgreSQL test `docs/sql/tests/009_selective_cloud_sync_tests.sql` now checks RLS visibility for registered devices, watermarks, inbox, change log and bootstrap snapshots across remote-shop, cross-shop and local-only contexts.
- Latest verified Cloud run #396 (`51572535678`): 266 tests, 264 passed, 2 skipped, 0 failed; 9/9 browser E2E.
- Latest PostgreSQL integration #580 (`51572535934`): PostgreSQL 15 and 16 SUCCESS. Schema validation #128 (`51572044413`): PostgreSQL 15 and 16 SUCCESS.
- Latest Windows Electron run #600 (`51572535724`) was still packaging the installer at the time this section was written; verify its final outcome before declaring the whole batch complete.


## Desktop-to-Cloud inbound sync tests (2026-12-24)

- `src/server/localSyncReadiness.test.ts` verifies strict pull DTO validation, entity IDs/timestamps, 20 MB page bound, inbox atomic staging, repeated-sequence idempotency, changed-payload collision rejection and corrupt inbox fail-closed behavior.
- Pull pages request at most 10 changes / 20 MB; at most 10 pages per sync run. Inbox maximum is 5,000 entries / 50 MB. Cursor is persisted only after atomic inbox staging.
- `scripts/verify-enrollment-and-sync-e2e.ts` is now run by Cloud Authentication PostgreSQL CI. It verifies first-run owner setup, Developer Portal claim/unlock, customer enrollment, local cloud activation, bootstrap/push, remote pull into inbox, cursor/status reporting and overlapping sync rejection.
- `src/server/installSetupPolicy.test.ts` covers replacing the temporary `admin/admin123` only on a pristine blank installation; populated or real owner credentials remain protected.
- `src/server/localApiAuth.test.ts` covers owner-session and developer-bearer coexistence; developer control-plane routes still require a local owner session plus their own developer token.
- `docs/sql/tests/009_selective_cloud_sync_tests.sql` checks pull-cursor RLS: active remote device can advance its cursor; local-only device cannot.
- Cloud Frontend #611 (`51579327843`) SUCCESS. Cloud Authentication PostgreSQL #611 (`51579328064`) SUCCESS on PostgreSQL 15 and 16; new desktop-to-cloud E2E passed on both.
- Windows Electron #633 (`51579328049`) still running at installer packaging when this section was written. TypeScript, web/backend build and offline SQLite/local network policy tests passed; Electron SQLite smoke, latest.yml and release upload pending.
- Remote changes are staged for review, not automatically merged into live billing records. New-device snapshot bootstrap, entity-specific merge/conflict resolution and sync sidecar backup/restore remain open.
