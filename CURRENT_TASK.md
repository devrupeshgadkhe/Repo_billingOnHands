# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest source/test commit:** `0907bd2547e5f903967cac5cf4f3dd0311e95e80`.
**Priority:** complete Cloud Liquor Purchase tax + Purchase Return reversal; maintain all context files and continue implementation without re-planning.

## Implemented
- Server-side purchase tax calculator validates enabled, purchase-scoped, product-applicable and effective-date rules. Server calculates tax; client tax amounts are never trusted. Offline-compatible rate overrides are validated.
- Protected `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage`, returns enabled purchase rules only; viewer-denial test verifies no settings read.
- Cloud Purchase Inward supports per-line tax selection, rate override and ITC/recoverability.
- Smart Scan preselects only one unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates remain manual review; scan remains draft-only.
- Immutable per-line snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals separately store line, embedded, separately collected, TCS and non-creditable tax.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; embedded tax is not added twice.
- Purchase Return prorates original immutable tax snapshots by returned quantity; supplier credit reverses original separately-collected tax; embedded tax remains in original price; full prorated snapshot saved on return line; no current rule recalculation.
- Tax Components report includes purchase line tax and negative purchase-return components; purchase summary exposes new tax totals.
- Migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, PostgreSQL CI wiring added.
- Mixed-component partial-return unit test covers GST, embedded excise, non-creditable VAT and TCS.
- Playwright E2E covers Cloud Purchase Inward saved-rule selection and partial Purchase Return. Stable selectors use Supplier 0, Stock Location 1, Product 2, Rate Basis 3.

## Supabase schema
- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied and registered as `031_liquor_purchase_tax_snapshots.sql`.
- Live schema check and SQL test 020 passed.
- No customer transactions, stock, party ledger, tax settings, credentials or secrets changed.

## CI / deployment
- Cloud Frontend Validation `52238703149` on source `0907bd2`: **SUCCESS** — TypeScript, Liquor tax unit tests, Cloud API tests, production builds, Vercel/Cloud API bundles and all **10 browser E2E tests passed**, including new Purchase Inward + partial Purchase Return tax workflow.
- PostgreSQL Integration `52237150196` on source `32f70bb`: **SUCCESS** on PG15/16/17. PostgreSQL run `52237536605` on source `5e6b94e`: **SUCCESS** on PG15/16/17. Both included migration runner, SQL test 020, RLS/tenant isolation, browser workflows, sync E2E and auth integration.
- Latest Windows Electron run `52238703102`: **PENDING**. Prior Electron run `52238297208` on previous test source `c65b583` remained at Windows installer packaging; do not claim SQLite smoke test/release until latest run completes.
- Vercel exact-source lookup for `0907bd2` returned zero deployments. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest purchase/return code is not confirmed deployed. No manual deployment/promotion.
- No actual purchase/return transaction posted. Read-only Supabase search found no tenant with test/e2e in name or slug; live reconciliation needs a designated test tenant. Never use customer books.

## Next actions
1. Verify Windows Electron run `52238703102`, including SQLite persistence and smoke test.
2. Recheck exact-SHA Vercel deployment when build rate limit clears; no manual promotion.
3. Perform purchase + partial return reconciliation only in a designated test tenant; verify supplier ledger, stock, landed cost, snapshot and tax report.
4. Continue remaining Liquor parity gaps after verification.

Preserve Developer/Owner auth, tenant/shop authorization, every business mode, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
