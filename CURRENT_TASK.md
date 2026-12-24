<!-- Current continuation source of truth: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-24 — Backup/restore HTTP integration (CI correction pending)

- Backup/recovery hardening is fully verified by Runs #529 (`51527013148`) and #530 (`51527121798`), both SUCCESS, all 20 steps including installer, Electron SQLite smoke and release upload.
- HTTP integration commit `c9bc8464a41c94daaf1b753d92382bb8ddf303c9`; Run #531 (`51529648431`) passed all 62 local tests but failed TypeScript due a malformed server.ts route-replacement boundary.
- The server catch block/router mount has been corrected. Await rerun before claiming complete.
- Keep LAN loopback-only, JSON default, SQLite opt-in. No production DB/data/deploy changes.
