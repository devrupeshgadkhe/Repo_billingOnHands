# Current Task — 2026-12-27

**Canonical environment state:** `docs/CURRENT_ENVIRONMENT_STATUS.md`  
**Actionable handoff:** `docs/AI_HANDOFF.md`  
**Append-only evidence:** `docs/AI_WORK_LOG.md`  
**Continuation rules:** `docs/AI_CONTINUATION_PROMPT.md`

## Immediate priority — Wine Shop sales-tax parity

Continue only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Latest observed main HEAD before this task-pointer correction: `bfa7437489fe12e4d9ffa696a1434d770dc0b8dc`.

The configurable multi-tax purchase milestone is already implemented and CI-verified at source SHA `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`. Do not restart purchase work.

### Confirmed unfinished work
- Cloud Counter Sale accepts no tax inputs and posts quantity × unit-rate totals only.
- Cloud Wholesale Sale writes invoice line `tax_amount=0`, sets `total_amount=amount_before_tax`, and posts the untaxed subtotal to the party ledger.
- Cloud Counter Sale line schema has no tax snapshot column. `invoice_lines.extra_snapshot` is already JSONB and can carry immutable wholesale tax component snapshots.
- Local Liquor Shop Wholesale Sale still uses legacy single `taxPercent`; Local Counter Sale has no tax component snapshot.
- Classic `wine_shop` POS and dedicated Liquor Shop UI/API are distinct paths and must be audited separately.
- Local SQLite stores the full typed application state in a versioned JSON envelope; preserve JSON compatibility and SQLite opt-in. Do not invent relational SQLite columns for sale snapshots.

### Implementation sequence
1. Inspect current tax-rule persistence/configuration, PostgreSQL schema, invoice/receipt print paths, returns, reports and daily-close calculations before changing posting behavior.
2. Implement one shared, server-validated sale-tax contract for Counter and Wholesale, using configured effective-date/product/transaction scopes. Do not trust client-supplied tax amounts or arbitrary tax rule definitions.
3. Add a reviewed PostgreSQL migration for immutable Counter Sale line tax snapshots if required; Wholesale can use the existing invoice-line `extra_snapshot`. Keep tenant/shop FKs and RLS intact.
4. Integrate Local Counter/Wholesale with the same calculation contract while preserving legacy `taxPercent` records and JSON/SQLite compatibility.
5. Apply Section 394 TCS correctly from 2026-04-01 (2%); only accept the qualifying Form 127 written declaration with retained evidence for the statutory manufacturing/processing/production/power-generation exception. Never allow a bare client boolean to bypass TCS.
6. Reconcile payment splits, invoice totals, party ledger, printouts, sale returns, tax reports and daily closing. Add regression tests for every changed path and unrelated business-mode smoke coverage.
7. Run focused tests, full Cloud/frontend builds, PostgreSQL schema/integration tests, Electron/SQLite tests and relevant E2E workflows. Update handoff/work log and environment status with exact evidence.

## Verified baseline
- Wine Shop purchase source SHA: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Cloud Frontend Validation run `52098703324`: SUCCESS.
- Cloud Authentication PostgreSQL Integration run `52098703310`: SUCCESS on PostgreSQL 15/16/17.
- Windows Electron run `52098703325`: SUCCESS.
- These verify repository CI for the purchase milestone only; they do not prove production DB readiness or sales-tax completion.
- Production Cloud readiness remains unverified; the canonical environment note records `/health/ready` HTTP 503 `runtime_role_unverified`. Do not change secrets, deploy, migrate production or write customer data without explicit approval.

## Guardrails
- No scratch repository, unnecessary branch or PR. Safe non-destructive code edits and tests do not need repeated confirmation.
- Preserve every business mode, local JSON/Electron behavior, SQLite opt-in, tenant isolation, RLS, stock/accounting invariants and existing tests.
- Do not weaken or skip tests, hardcode unverified Maharashtra tax rates, or claim completion without current CI evidence.
- No production data writes, destructive migrations, secret changes, production deploy/promotion or LAN exposure without explicit approval.
- Never ask for or put passwords/tokens in chat or repository files.
