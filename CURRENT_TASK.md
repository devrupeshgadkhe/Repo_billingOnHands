# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Canonical repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest main HEAD:** `479510409b0d8c3090ca4a9ccd48f420e098e613`.
**Latest implementation source commit:** `5164046ec3a9229e1784290648eca92c8244c568`.
**User's immediate priority:** complete Cloud Wine/Liquor Shop Purchase line-level tax and Purchase Return tax reversal, with all handoff/context files maintained.

## Implemented

- Added server-side `src/server/cloud/liquorPurchaseTax.ts` and tests. Rule must be enabled, purchase-scoped, product-type applicable, and effective on receipt date. Tax amounts are calculated server-side from the validated rule and selected rate; client tax amounts are never accepted.
- Preserved Offline Purchase behavior: operator may override the selected rule's rate (validated 0–1000%); rule kind, purchase scope, product applicability, effective dates, inclusive/exclusive treatment and collect-from-buyer behavior remain server-authoritative.
- Added `GET /liquor/purchase-tax-rules`, protected by `liquor.purchase.manage`; added viewer-denial test.
- Cloud Purchase Inward now supports per-line rule selection, rate override and ITC/recoverability selection.
- Smart Scan auto-selects only a unique exact active GST rule match when both product and rate are matched for invoice date; unmatched/ambiguous tax stays for operator review. Scan remains draft-only and never auto-posts.
- Immutable per-line snapshots persist in `liquor_purchase_lines.tax_snapshot`. Receipt totals separately preserve line tax, embedded tax, separately collected tax, TCS and non-creditable tax. Existing receipt-charge `tax_total` semantics are unchanged.
- Separately collected tax is included in supplier payable. Non-creditable, non-inclusive tax is included in landed cost. Embedded tax is not added twice.
- Purchase Return prorates the original line snapshot by returned quantity; supplier credit reverses original separately-collected tax; full component snapshot is stored on the return line. No current tax-rule recalculation occurs on returns.
- Purchase return response reports full component tax reversed and separately collected tax reversed. Tax Components report includes purchase lines and negative purchase-return components. Purchase summary report exposes the new totals.
- Added `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, and PostgreSQL integration workflow wiring.

## Production schema

- Supabase project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied on 2026-12-28.
- Registered `031_liquor_purchase_tax_snapshots.sql` in `boh_migrations.schema_migrations`.
- Read-only live inspection confirmed new columns/defaults and integrity constraints; live SQL test 020 passed after strengthening default checks.
- No customer transactions, stock, party ledger, tax-rule settings, credentials or secrets were changed. Existing purchase lines receive empty snapshots; new receipt totals default to zero.

## Verification — current status

- Latest Cloud Frontend Validation run `52236644914` on commit `4795104`: TypeScript, Developer session tests, Liquor purchase tax tests, Cloud API tests, production local/cloud builds, Vercel serverless bundle and dedicated Cloud API bundle **SUCCESS**; Chromium install/browser E2E still in progress.
- Previous Cloud Frontend run `52236067547` failed at TypeScript because route parser returned an `unknown` ratePercent. Fixed by narrowing to a local numeric variable; latest run TypeScript passes.
- PostgreSQL Integration run `52236205968` on source `5164046`: migration runner and setup/unit tests passed on PG15/16/17, but PG15/16 browser suite failed because the E2E mock did not handle the new `/liquor/purchase-tax-rules` GET (return-post button stayed disabled); 8 other tests passed. Added the missing empty-rules response in `tests/e2e/cloud/returns.spec.ts` commit `4795104`. Rerun PostgreSQL integration against latest main after this fixture fix.
- Windows Electron run `52236644886` on latest main: pending.
- Production alias `billing-on-hands-cloud.vercel.app` still points to READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; this predates final purchase-return/UI changes. New Vercel Git checks return `build-rate-limit`; latest code is not yet confirmed deployed. No manual production deployment/promotion.
- Live schema test 020 passed. Security advisor showed four pre-existing INFO-only internal control-table findings; no new security finding from this migration.

## Next actions

1. Verify latest Cloud Frontend browser E2E completes on `4795104`.
2. Trigger PostgreSQL 15/16/17 integration again on latest main so the new E2E mock and SQL test 020 are verified together.
3. Verify Windows Electron workflow on latest main.
4. Recheck Vercel after build-rate limit clears; do not manually deploy/promote.
5. After a test tenant is available, post a test purchase with configured tax rules and a partial purchase return; reconcile supplier ledger, stock, landed cost and tax report. Never write test transactions into customer books.

Preserve Developer/Owner login, tenant/shop authorization, all business modes, local JSON/Electron behavior, customer data and Gemini key location/format. No destructive changes.


## 2026-12-28 — Latest CI verification after purchase tax report SQL correction

- Corrected the Tax Components report CTE column aliases in commit `32f70bb94a1492d851f00213c8a4c192bc1c1758` (`fix(liquor): alias purchase tax report CTE columns`). Previous run `52236867750` exposed the missing aliases as `column "component_code" does not exist`; the current code explicitly aliases the first UNION branch columns. This was a report SQL defect, not a schema/migration failure.
- Cloud Frontend Validation `52237150283`: **SUCCESS** — TypeScript, Liquor multi-component purchase tax tests, Cloud API unit tests, production local/cloud builds, server bundles, and Cloud browser E2E all passed.
- Cloud Authentication PostgreSQL Integration `52237150196`: PostgreSQL 15 **SUCCESS** and PostgreSQL 17 **SUCCESS**; PostgreSQL 16 passed all substantive test steps including migration runner, SQL test 020, real auth API, browser workflow and local-to-cloud sync E2E; job was still completing runner cleanup at last check.
- Windows Electron run `52237150199` for this source commit remains **PENDING**; older Windows run `52236644886` remains in progress for prior commit `4795104`. Do not claim Electron verification until latest run completes.
- Latest code source commit remains `32f70bb94a1492d851f00213c8a4c192bc1c1758`. Production Vercel deployment/alias for this exact commit has not been confirmed. No manual deployment/promotion.
- Next: verify PostgreSQL 16 job final conclusion; verify latest Electron; confirm Vercel deployment for exact source SHA; then perform safe purchase + partial-return reconciliation in a designated test tenant only. No customer transaction writes.
