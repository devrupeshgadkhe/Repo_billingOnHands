# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest source/test commit:** `9f953af3e1c476eb0ddfc84939db67da685470cd`.
**User priority:** Complete Cloud Liquor Purchase tax and Purchase Return tax reversal; keep all context/handoff files current and continue implementation without re-planning.

## Implemented

- Server-side `src/server/cloud/liquorPurchaseTax.ts`: only enabled, purchase-scoped, product-applicable, effective-date tax rules are accepted. Server calculates tax; client tax amounts are never trusted. Offline-compatible rate override is validated.
- `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage` and returns enabled purchase rules only; viewer-denial test checks no tax settings read.
- Cloud Purchase Inward has per-line tax rule, rate override and ITC/recoverability controls.
- Smart Scan preselects only one unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates remain manual-review items. Scan remains draft-only.
- Immutable per-line tax snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals preserve line, embedded, separately collected, TCS and non-creditable tax separately.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; inclusive tax is not added twice.
- Purchase Return prorates the original immutable tax snapshot by returned quantity; supplier credit includes the original separately-collected amount. Embedded tax is already inside original price, so it is not added again. Full prorated component snapshot is stored on return line; current tax rules are never recalculated.
- Tax Components reporting includes purchase line components and negative purchase-return components; purchase summary exposes new tax totals.
- Added migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, and PostgreSQL CI wiring.
- Added mixed-component partial-return unit test for GST, embedded excise, non-creditable VAT and TCS (`5e6b94e`).
- Added Playwright E2E for Cloud Purchase Inward tax-rule selection and partial Purchase Return reversal, asserting posted purchase tax payload and return type/quantity (`85b094c`, assertion-state correction `9f953af`).

## Supabase schema

- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied on 2026-12-28 and registered as `031_liquor_purchase_tax_snapshots.sql` in `boh_migrations.schema_migrations`.
- Live schema check and SQL test 020 passed.
- No customer transaction, stock, party ledger, tax settings, credentials or secrets changed.

## Verified CI and remaining verification

- Source `32f70bb94a1492d851f00213c8a4c192bc1c1758`: Cloud Frontend Validation `52237150283` SUCCESS (TypeScript, Liquor tax tests, Cloud API tests, builds, bundles, browser E2E); PostgreSQL Integration `52237150196` SUCCESS on PostgreSQL 15, 16 and 17 (migration runner, SQL test 020, RLS/tenant isolation, browser workflows, sync E2E, real auth API).
- PostgreSQL CTE alias defect from run `52236867750` corrected in `32f70bb`.
- Latest Playwright addition commit `9f953af3e1c476eb0ddfc84939db67da685470cd`: Cloud Frontend Validation `52237715384` QUEUED; Windows Electron `52237715318` PENDING. Earlier run for first test draft `52237689801` was cancelled when the follow-up fixed assertion state. Latest CI must pass before claiming the new purchase/return E2E.
- Latest source-specific Electron run for `32f70bb` was cancelled after newer commits; the run for `5e6b94e` is superseded/cancelled. Verify latest Electron run `52237715318`.
- Vercel exact-source lookup for `32f70bb` returned no deployment. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest Purchase Return code is not confirmed deployed. No manual deploy/promotion.
- No real Purchase Inward/Return transaction was posted. Need a designated test tenant before writing even a test transaction; do not use customer books.

## Next actions

1. Verify latest Cloud Frontend E2E run `52237715384`; fix test failures without weakening assertions.
2. Verify latest Electron workflow `52237715318` and smoke test.
3. Recheck Vercel exact-source deployment after build-rate limit clears; do not manually promote.
4. Arrange safe purchase + partial-return reconciliation in designated test tenant only; check supplier ledger, stock, landed cost, tax snapshot and report.
5. Continue remaining Liquor parity gaps only after this work is verified.

Preserve Developer/Owner auth, tenant/shop authorization, all business modes, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
