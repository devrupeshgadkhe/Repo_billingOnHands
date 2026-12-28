# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest source/test commit:** `9f953af3e1c476eb0ddfc84939db67da685470cd`.
**User priority:** Complete Cloud Liquor Purchase tax and Purchase Return tax reversal; keep all context/handoff files current and continue implementation without re-planning.

## Implemented
- Server-side `src/server/cloud/liquorPurchaseTax.ts`: enabled, purchase-scoped, product-applicable and effective-date rules only; server calculates tax and never trusts client tax amounts. Offline-compatible rate override is validated.
- `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage`, returns enabled purchase rules only; viewer-denial test verifies no tax settings read.
- Cloud Purchase Inward supports per-line tax rule, rate override and ITC/recoverability.
- Smart Scan preselects only one unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates stay for manual review. Scan remains draft-only.
- Immutable per-line snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals separately preserve line, embedded, separately collected, TCS and non-creditable tax.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; embedded tax is not added twice.
- Purchase Return prorates the original immutable tax snapshot by returned quantity; supplier credit includes original separately-collected amount. Embedded tax remains in original price and is not added again. Full prorated snapshot is saved on return line; no current tax-rule recalculation.
- Tax Components report includes purchase components and negative purchase-return components; purchase summary exposes the new totals.
- Added migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, PostgreSQL CI wiring.
- Added mixed partial-return unit test for GST, embedded excise, non-creditable VAT and TCS (`5e6b94e`).
- Added Playwright E2E for Cloud Purchase Inward tax-rule selection and partial Purchase Return reversal, asserting posted purchase payload and return type/quantity (`85b094c`, state assertion correction `9f953af`).

## Supabase schema
- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied and registered as `031_liquor_purchase_tax_snapshots.sql`.
- Live schema check and SQL test 020 passed.
- No customer transaction, stock, party ledger, tax settings, credentials or secrets changed.

## Verification
- Source `32f70bb94a1492d851f00213c8a4c192bc1c1758`: Cloud Frontend run `52237150283` SUCCESS (TypeScript, Liquor tax tests, Cloud API tests, builds, bundles and browser E2E); PostgreSQL run `52237150196` SUCCESS on PG15/16/17 (migration runner, SQL test 020, RLS/tenant isolation, browser workflows, sync E2E, real auth API).
- PostgreSQL report CTE alias defect in run `52236867750` fixed in `32f70bb`.
- Latest test commit `9f953af3e1c476eb0ddfc84939db67da685470cd`: Cloud Frontend `52237715384` QUEUED; Windows Electron `52237715318` PENDING. Earlier first-draft test run `52237689801` cancelled after follow-up correction.
- Latest source-specific Electron still pending at run `52237715318`; older source Electron runs are cancelled/superseded.
- Vercel exact-source lookup for `32f70bb` returned no deployment. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest purchase-return code not confirmed deployed. No manual deploy/promotion.
- No actual purchase/return transaction posted; needs designated test tenant. Do not use customer books.

## Next actions
1. Verify latest Cloud Frontend E2E `52237715384`; fix failures without weakening assertions.
2. Verify latest Electron workflow `52237715318` and smoke test.
3. Recheck Vercel exact-source deployment after build-rate limit clears; no manual promotion.
4. Reconcile purchase + partial return only in designated test tenant; verify supplier ledger, stock, landed cost, tax snapshot and report.
5. Continue remaining Liquor parity gaps after verification.

Preserve Developer/Owner auth, tenant/shop authorization, all business modes, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
