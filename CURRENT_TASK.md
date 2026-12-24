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

