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


## Current priority — 2026-12-27: Finish Wine Shop sales tax parity

The Wine Shop multi-tax Purchase milestone is implemented and its Cloud/PostgreSQL/Windows CI passed (runs 52098703324, 52098703310, 52098703325). It is NOT the complete Wine Shop tax module. Latest audit found Cloud counter-sale posting has no tax/TCS inputs or component snapshots; wholesale invoice lines currently store tax_amount=0 and total_amount=amount_before_tax; reports aggregate purchase taxes only. Continue from these exact gaps—do not restart Purchase work. First inspect the PostgreSQL and SQLite schema/migration chains, then implement shared validated tax calculations and immutable sale-line snapshots for Cloud + Local counter and wholesale flows, with evidence-backed Form 127 handling, invoice/receipt printing, sale-return reversals, reports and daily-close reconciliation. Audit classic Wine Shop POS separately. Keep all tax rates editable; do not seed unverified Maharashtra rates. Add migration files/tests if required, but never apply production migrations or write customer data without explicit approval. Update this prompt, AI_HANDOFF, AI_WORK_LOG, CURRENT_ENVIRONMENT_STATUS and any relevant active docs after each verified batch. There is no CURRENT_TASK.md in the current repository path at this time; do not claim it was updated or create a duplicate task tracker without checking the repository's existing task-document convention.
