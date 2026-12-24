<!-- Current continuation source of truth: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-24 — Backup/restore HTTP integration (CI pending)

- Backup/recovery hardening is fully verified by Runs #529 (`51527013148`) and #530 (`51527121798`), both SUCCESS, all 20 steps including installer, Electron SQLite smoke and release upload.
- Current code baseline: `874e5638a99c1498d978f27f2c5fada6b00d4774`.
- New HTTP router extraction and tests cover file restore, uploaded JSON restore, JSON/SQLite persistence, safety snapshot failure abort, invalid payload/path, missing backup and download headers.
- CI not yet complete for this follow-on batch. Keep LAN loopback-only, JSON default, SQLite opt-in. No production DB/data/deploy changes.
