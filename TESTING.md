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
