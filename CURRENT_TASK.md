<!-- Current continuation source of truth: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-24 — Local API session authentication and owner/admin guards (Windows CI pending)

- Latest app source: `9d3285e9930b4fede7ef4b79059b711de1f72179`; latest auto-version commit: `4cff021b053c8ffd5285167681d364e1bce9a116` (v1.1.268). Subsequent main commits are docs-only; fetch live `main` before continuing.
- Local business APIs now require live session authentication after first-run setup; only QR menu/order and health/version are explicit public exceptions. Login sets HttpOnly/SameSite=Strict cookie; existing bearer sessions exchange on startup; logout revokes a single token.
- Owner/admin guards protect backups/restores, resets, business/settings changes, imports, manual loyalty adjustment and Munimji write execution. `/api/db` redacts password hashes. First-run setup cannot replace existing data.
- Cloud Run #360 (`51538697851`) SUCCESS, all 15 steps on `9d3285e...`.
- Windows Run #555 (`51538339883`) refreshed to source `9d3285e...`; local security tests, TypeScript, Web/API build and icons passed; Windows packaging still running. Run #557 (`51538698060`) pending. No full Windows/Electron success claim yet.
- Readiness unchanged pending Windows smoke: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall 50%.
- No production DB/data/deployment changes. JSON default, SQLite opt-in, LAN loopback-only. Quotations complete; do not restart.
- Next: finish latest Windows installer + Electron smoke; then granular server-side employee capability authorization and role-based data minimization.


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