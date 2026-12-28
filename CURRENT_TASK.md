# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest source/test commit:** `c65b5836a04e874d21bdd0c7093c10d48940c29b`.
**Priority:** finish Cloud Liquor Purchase tax and Purchase Return reversal; keep all handoff/context files current; continue implementation without re-planning.

## Implemented
- Server-side purchase tax calculator validates enabled, purchase-scoped, product-applicable, effective-date rules. Server calculates tax; client tax amounts are never trusted. Offline-compatible rate overrides are validated.
- Protected `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage`, returns enabled purchase rules only; viewer-denial test verifies no settings read.
- Cloud Purchase Inward supports per-line tax selection, rate override and ITC/recoverability.
- Smart Scan preselects only one unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates remain manual review; scan remains draft-only.
- Immutable per-line snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals separately store line, embedded, separately collected, TCS and non-creditable tax.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; embedded tax is not added twice.
- Purchase Return prorates the original immutable tax snapshot by returned quantity; supplier credit reverses original separately-collected tax; embedded tax remains inside original price; full prorated snapshot saved on return line; no current rule recalculation.
- Tax Components report includes purchase line tax and negative purchase-return components; purchase summary exposes new tax totals.
- Migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, PostgreSQL CI wiring added.
- Mixed-component partial-return unit test covers GST, embedded excise, non-creditable VAT and TCS.
- Playwright E2E covers Cloud Purchase Inward saved-rule selection and partial Purchase Return. The first run exposed label ambiguity; selectors now use stable ordered `.co-form select` controls for Supplier, Product and Rate basis (`c65b583`).

## Supabase schema
- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied and registered as `031_liquor_purchase_tax_snapshots.sql`.
- Live schema check and SQL test 020 passed.
- No customer transactions, stock, party ledger, tax settings, credentials or secrets changed.

## CI / deployment
- Source `32f70bb94a1492d851f00213c8a4c192bc1c1758`: Cloud Frontend `52237150283` SUCCESS; PostgreSQL Integration `52237150196` SUCCESS on PG15/16/17 (migration runner, SQL test 020, RLS/tenant isolation, browser workflows, sync E2E and real auth API).
- PostgreSQL Integration `52237536605` on source `5e6b94e`: SUCCESS on PG15/16/17.
- Frontend E2E run `52237715384` on `9f953af`: 9 tests passed; new test failed at first selector due ambiguous Supplier label. Corrected first with exact label then stabilized all three purchase form select locators in `c65b583`.
- Run `52237978118` on `f1c52a2` was still in progress when the stable selector correction was pushed; latest Cloud Frontend run `52238297144` is QUEUED. Latest Windows Electron run `52238297208` is PENDING. Older Electron runs are superseded.
- Vercel exact-source lookup for `f1c52a2` returned no deployment. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest code is not confirmed deployed. No manual deployment/promotion.
- No real purchase/return transaction posted; production search found no tenant named/slugs matching test/e2e. A designated test tenant is needed for live reconciliation; do not use customer books.

## Next actions
1. Verify latest Cloud Frontend run `52238297144`; fix E2E issues without weakening assertions.
2. Verify latest Windows Electron `52238297208` and smoke test.
3. Recheck exact-SHA Vercel deployment after rate limit clears; no manual promotion.
4. Perform purchase + partial return reconciliation only in a designated test tenant; verify supplier ledger, stock, landed cost, snapshot and report.
5. Continue remaining Liquor parity gaps after verification.

Preserve Developer/Owner auth, tenant/shop authorization, every business mode, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
