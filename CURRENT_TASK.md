<!-- Current continuation source of truth: docs/AI_HANDOFF.md and docs/AI_WORK_LOG.md. -->
## 2026-12-24 — Backup/restore HTTP integration (CI pending)

- Backup/recovery hardening: Runs #529 (`51527013148`) and #530 (`51527121798`) SUCCESS, all 20 steps.
- HTTP integration commit `c9bc8464a41c94daaf1b753d92382bb8ddf303c9`; Run #531 passed 62 tests but failed on malformed server.ts replacement. Fixed in `931eba42f86445b2da9cbdcf314afbce80898830`.
- Run #532 passed local tests but failed TypeScript on two unsafe casts in the test harness. Fixed through unknown intermediary; rerun pending.
- No tests weakened/skipped. Keep LAN loopback-only, JSON default, SQLite opt-in. No production DB/data/deploy changes.
