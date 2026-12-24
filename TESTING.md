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