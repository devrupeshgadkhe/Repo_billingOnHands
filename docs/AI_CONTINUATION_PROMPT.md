# Billing On Hands — Continuation Rules

Before doing any work, read in this order:
1. `docs/CURRENT_ENVIRONMENT_STATUS.md` (canonical live environment and verification state).
2. The current top section of `docs/AI_HANDOFF.md`.
3. The newest dated entry in `docs/AI_WORK_LOG.md`.
4. The immediate pointer in `CURRENT_TASK.md`.
5. Relevant implementation, architecture, security, migration and test docs; then independently inspect live GitHub `main`, current commits, Actions and Vercel/Supabase state.

Work ONLY in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Never use the scratch repository. Do not create unnecessary branches or PRs. Search existing code, migrations, tests and history before changing anything; do not rebuild completed functionality. Quotations are complete—do not repeat them.

Make safe, substantial end-to-end progress. Preserve current local JSON/Electron behavior, SQLite opt-in, tenant isolation, RLS, accounting/stock invariants and all tests. Do not weaken/skip tests. Keep LAN loopback-only and automatic inbound live merge disabled until their security/invariant requirements are satisfied.

Production safety: no customer-data writes, destructive migrations, secret changes, production deploy/promotion or other irreversible operation without explicit approval. Never ask for or place passwords/tokens in chat or repository files. Secret key presence is not proof of correct value. A READY deployment is not proof of database readiness. Require `GET /health/ready` HTTP 200 and verified Cloud auth/tenant isolation before claiming Cloud production readiness.

After each real implementation batch:
- Run the relevant unit, integration, build, security and E2E checks; inspect exact workflow runs and logs.
- Update `docs/CURRENT_ENVIRONMENT_STATUS.md` when live environment facts change.
- Update `docs/AI_HANDOFF.md` with a concise current actionable handoff.
- Append a dated evidence-based entry to `docs/AI_WORK_LOG.md` (never rewrite history).
- Update relevant setup/runbook/architecture/roadmap/security/readiness docs in the same batch so no active document contradicts verified reality.
- Update `CURRENT_TASK.md` to point to the single highest-priority unfinished task.
- Record exact SHAs, workflow IDs, deployment IDs, tests, blockers and next action. Do not claim success without direct evidence.
