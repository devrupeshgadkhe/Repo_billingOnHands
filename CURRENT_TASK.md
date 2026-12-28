# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, `main` only.
**Latest source/test commit:** `f1c52a2c5097fb3b1b2df4eb5ce57fb2c2b88a72`.
**Priority:** finish Cloud Liquor Purchase tax + Purchase Return reversal; maintain all context files; continue without re-planning.

## Implemented
- Server-side purchase tax calculator validates enabled, purchase-scoped, product-applicable and effective-date rules; calculates all amounts server-side; accepts only validated Offline-compatible rate overrides, never client tax amounts.
- Protected `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage`, returns enabled purchase rules only; viewer-denial test verifies no settings read.
- Cloud Purchase Inward supports per-line tax selection, rate override and ITC/recoverability.
- Smart Scan auto-selects only a unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates require manual review; scan remains draft-only.
- Immutable line snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals independently store line tax, embedded tax, separately collected tax, TCS and non-creditable tax.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; embedded tax is not added twice.
- Purchase Return prorates original immutable tax snapshots by returned quantity; supplier credit reverses original separately-collected tax; embedded tax stays included in original price; original component snapshot is saved on return line. Return does not recalculate using current tax rules.
- Tax Components report includes purchase and negative purchase-return components; purchase summary exposes the new tax totals.
- Migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL schema test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, PostgreSQL CI wiring added.
- Mixed-component return unit test covers GST, embedded excise, non-creditable VAT and TCS.
- Playwright E2E covers Cloud Purchase Inward tax rule selection and partial Purchase Return. First run exposed only ambiguous Playwright label selection; fixed with exact Supplier label selector in `f1c52a2`.

## Supabase schema
- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied and registered as `031_liquor_purchase_tax_snapshots.sql`.
- Live schema verification and SQL test 020 passed.
- No customer purchase/return transactions, stock, party ledger, tax settings, credentials or secrets changed.

## CI / deployment
- Baseline source `32f70bb94a1492d851f00213c8a4c192bc1c1758`: Cloud Frontend `52237150283` SUCCESS; PostgreSQL Integration `52237150196` SUCCESS on PG15/16/17 including migration 031/schema test 020, RLS/tenant isolation, browser workflows, sync E2E and auth integration.
- PostgreSQL Integration `52237536605` for test source `5e6b94e`: SUCCESS on PG15/16/17.
- Frontend E2E run `52237715384` for `9f953af`: 9 tests passed, new purchase/return test failed before action due strict-mode ambiguity in `getByLabel("Supplier")` matching three fields. Fixed to `getByLabel("Supplier", { exact: true })` in `f1c52a2`.
- Latest Cloud Frontend Validation `52237978118`: QUEUED. Latest Windows Electron `52237978139`: PENDING. Older Electron `52237536549` for `5e6b94e` was still building at last check; newer run supersedes it.
- Vercel exact-source lookup for `9f953af` returned no deployment. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest purchase/return code is not confirmed deployed. No manual deploy/promotion.
- No real purchase/return transaction posted; a designated test tenant is required for reconciliation. Never use customer books.

## Next actions
1. Verify Cloud Frontend run `52237978118`; fix any further E2E failure without weakening tests.
2. Verify Windows Electron run `52237978139` and smoke test.
3. Recheck exact-SHA Vercel deployment when build rate limit clears; no manual promotion.
4. Perform purchase + partial return reconciliation only in a designated test tenant; check supplier ledger, stock, landed cost, snapshots and report.
5. Continue remaining Liquor parity gaps after this workflow is verified.

Preserve Developer/Owner auth, tenant/shop authorization, all business modes, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
