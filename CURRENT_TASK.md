# Current Task — 2026-12-28 Cloud Wine Shop handover

**Latest source/UI commit:** `54a505900a62e54ba7ecfd4d94f256618e980d44`; latest observed main HEAD: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated v1.1.333 bump).
**Recent verified baseline:** Dashboard shop-heading regression fix `7ce0417788903ea3cb2d7a0ecd3e85bbb7612ee3` passed Cloud Frontend Validation run `52214087318` and Windows Electron run `52214087466`.
**Current UI batch:** `3a695243319aea43f0a9cf31eded97acab2c2ca9` adds `CloudLiquorTaxSettings.tsx`; `54a505900a62e54ba7ecfd4d94f256618e980d44` exposes an owner-only Tax Settings navigation entry and screen. It reuses secured GET/PUT `/settings/liquor-tax`; no database schema/data changes were made.
**Validation verified:** Cloud Frontend Validation run `52218188400`: SUCCESS; Windows Electron run `52218188435`: SUCCESS. The 54a5059 deployment `dpl_BKGENNk5MzopJrYxiPdUbwgNWPQC` was CANCELED by later production deployments; latest main deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC` for `2b5919e` is READY.
**Production safety:** No manual deployment/promotion or database migration/data write was performed.

## Immediate remaining work — do not restart completed work

1. CI and production deployment status for the Tax Settings UI batch have been refreshed and verified as above.
2. Sales tax parity remains unfinished:
   - Counter Sale currently computes quantity × unit rate only and has no tax snapshot column.
   - Wholesale Sale currently writes `tax_amount=0` and posts untaxed totals.
   - Shared engine: `src/server/liquorTaxEngine.ts`; shop rules: `shop_settings.setting_key='liquor_tax_rules'`; settings route exports `readCloudLiquorTaxRules`.
   - Wholesale can store immutable per-line components in `invoice_lines.extra_snapshot`. Counter requires an additive migration to `liquor_counter_sale_lines` (tax snapshot JSONB plus constraints/index as appropriate). Prepare and validate migration in source, but do not apply it to production without explicit approval.
   - Preserve payment-mode totals, party ledger, invoice print, returns, reports and daily closing reconciliation. Never trust client-supplied tax values/rules.
   - Handle TCS exception evidence and effective dates without client boolean bypass.
3. Verify Tax Settings UI against API permissions, empty settings, validation errors, effective dates and TCS statutory validation.
4. Integrate existing Gemini Smart Scan/OCR into Cloud Liquor Purchase (review-first, no auto-post); verify OCR pipeline/API.
5. Add Cloud Digital Munimji only after checking secure tenant/shop-scoped AI APIs and supported actions.
6. Keep UI labels/menu naming consistent; do not redesign menu bar.
7. Run focused tax tests, full Cloud/frontend build and E2E, PostgreSQL schema/integration tests, Electron/SQLite tests, plus unrelated business-mode regression checks.

## Guardrails
- Work only in `devrupeshgadkhe/Repo_billingOnHands` on `main`; no scratch repo.
- Preserve Developer/Owner auth, tenant/shop isolation, employee permissions, all business modes, local JSON/Electron and SQLite compatibility.
- Do not hardcode unverified Maharashtra excise/tax rates. Use configured and legally reviewed rules/source documents.
- No production DB migration/data write, secret change, manual production deploy/promotion or destructive operation without explicit approval.
- Never skip/weaken tests or claim 100% without complete evidence.

---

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


## Continuation verification — 2026-12-28

- Latest observed `main`: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated release version v1.1.333).
- Cloud Frontend Validation `52218188400` for `54a505900a62e54ba7ecfd4d94f256618e980d44`: SUCCESS.
- Windows Electron `52218188435` for the same source commit: SUCCESS.
- Vercel production deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC`, source SHA `2b5919e5c23acd8172ddc460bbfeb749b362751f`: READY. The direct deployment for `54a5059` was later CANCELED by newer production deployments; latest main is deployed.
- Reconfirmed next implementation gap by reading current main: `liquorRoutes.ts` counter sale still computes payment totals from bottle quantity × unit rate and inserts no tax snapshot; wholesale sale still stores `tax_amount=0`, total equal to untaxed subtotal, and ledger debit equal to subtotal. `liquorTaxEngine.ts` and secured `readCloudLiquorTaxRules` exist but are not yet integrated into these sale-posting routes.
- No code, database migration, customer data, secrets, or production database state changed during this verification. Next work remains server-side sale-tax integration with immutable snapshots and downstream reconciliation; prepare migration only, do not apply it to production without approval.
