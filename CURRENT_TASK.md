# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`
**Branch:** `main` only. Never use the scratch repo.
**Latest source/test commit:** `5e6b94ef8221c1e45ee1167faa3c0045607d6c24`.
**User priority:** Finish Cloud Liquor Purchase tax and Purchase Return reversal; keep every handoff/context file current and continue implementation without asking the user to repeat known context.

## Implemented

- Server helper `src/server/cloud/liquorPurchaseTax.ts` calculates saved tax components server-side. Rules must be enabled, apply to purchase, match product type and effective date. Rates are validated, including Offline-compatible operator rate overrides; client-supplied tax amounts are never trusted.
- `GET /liquor/purchase-tax-rules` is protected by `liquor.purchase.manage` and returns only enabled purchase rules. Viewer-denial test verifies no settings read without permission.
- Cloud Purchase Inward has per-line tax-rule selection, rate override and ITC/recoverability selection.
- Smart Scan selects a tax rule only when one unique active GST rule exactly matches scanned rate, product type and invoice date. Ambiguous/unmatched rates remain for manual review; OCR remains draft-only.
- Immutable per-line tax snapshots persist in `liquor_purchase_lines.tax_snapshot`. Receipt totals independently store line tax, embedded tax, separately collected tax, TCS and non-creditable tax. Existing receipt-level charge `tax_total` semantics remain unchanged.
- Separately collected tax is included in supplier payable. Non-creditable non-inclusive tax is included in landed cost. Embedded tax is not added twice.
- Purchase Return prorates the original immutable line snapshot by returned quantity. Supplier credit reverses original separately-collected amounts; embedded tax remains included in original price and is not double-added. Full prorated component snapshot is saved on the return line. No current tax-rule recalculation occurs on return.
- Tax Components reporting includes purchase line tax and negative purchase-return components; purchase summary exposes the additional tax totals.
- Added `docs/sql/031_liquor_purchase_tax_snapshots.sql`, schema test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, and PostgreSQL CI wiring.
- Added comprehensive mixed partial-return unit test covering GST, embedded excise, non-creditable VAT and TCS in commit `5e6b94e`.

## Supabase production schema

- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied on 2026-12-28.
- Registered `031_liquor_purchase_tax_snapshots.sql` in `boh_migrations.schema_migrations`.
- Read-only verification confirmed all new columns/defaults/constraints; live SQL schema test 020 passed.
- No customer purchase/return transactions, stock, party ledger, tax settings, credentials or secrets were changed. Legacy lines receive empty snapshots; new totals default to zero.

## CI verification

- Source commit `32f70bb94a1492d851f00213c8a4c192bc1c1758`:
  - Cloud Frontend Validation `52237150283`: **SUCCESS** — TypeScript, multi-component purchase tax tests, Cloud API tests, production local/cloud builds, server bundles and browser E2E all passed.
  - Cloud PostgreSQL Integration `52237150196`: **SUCCESS** — PostgreSQL 15, 16 and 17 all passed complete schema migration, SQL test 020, RLS/tenant isolation, browser business workflows, sync E2E and real auth integration.
  - A prior PostgreSQL failure `52236867750` was caused by missing aliases in the Tax Components report CTE; corrected in `32f70bb`.
- Latest test commit `5e6b94ef8221c1e45ee1167faa3c0045607d6c24` adds the mixed partial-return test:
  - Cloud Frontend Validation `52237536545`: QUEUED.
  - Cloud PostgreSQL Integration `52237536605`: QUEUED.
  - Windows Electron `52237536549`: PENDING.
- Windows Electron for prior source `32f70bb`, run `52237150199`, was still PENDING at last check. Older Electron run `52236644886` is for prior source `4795104`; it is not evidence for the latest source.
- Vercel deployment lookup for exact source `32f70bb` returned zero deployments. Production alias remains on older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc` (source `873ee994`). Do not claim latest tax work is deployed; no manual deploy/promotion.
- Do not claim full task complete until the new test CI, latest Electron and exact-SHA Vercel status are verified, plus safe end-to-end purchase/partial-return reconciliation in a designated test tenant.

## Immediate next actions

1. Verify latest CI for `5e6b94e`; fix any failure without weakening tests.
2. Verify latest Windows Electron workflow and smoke test.
3. Recheck Vercel build rate limit and exact-SHA deployment; no manual promotion.
4. Perform purchase + partial purchase return reconciliation only in a designated test tenant, never in customer books. Verify supplier ledger, stock, landed cost, return tax snapshot and tax report.
5. Continue remaining Liquor parity gaps after this workflow is genuinely complete.

Preserve Developer/Owner login, tenant/shop authorization, every business mode, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.
