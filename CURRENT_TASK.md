# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Canonical repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Never use the scratch repository.
**Latest observed main HEAD:** `1745cebfd23642997693df99a49456e978ddf6f9`.
**User's immediate priority:** complete Cloud Wine/Liquor Shop Purchase line-level tax and reverse original purchase tax on Purchase Returns. Keep all handoff/context files current.

## Implemented

- Server-side purchase tax calculator `src/server/cloud/liquorPurchaseTax.ts` and unit tests. Only saved enabled rules that apply to purchase, product type/category and receipt date are accepted. Client submits rule IDs and ITC/recoverability choice only; server uses the saved rule rate and attributes.
- Secured `GET /liquor/purchase-tax-rules` endpoint requires `liquor.purchase.manage`. Added viewer-denial test to ensure tax settings are not read without permission.
- Cloud Purchase Inward supports per-line purchase tax selection and recoverable/ITC selection.
- Smart Scan now auto-selects only a unique exact active GST rule match for the scanned line rate, product type and invoice date. Ambiguous/unmatched rates remain for manual review. OCR never auto-posts.
- Immutable line snapshots saved in `liquor_purchase_lines.tax_snapshot`. Receipt totals independently preserve line tax, embedded tax, separately collected tax, TCS and non-creditable tax; existing receipt-charge `tax_total` meaning is unchanged.
- Separately collected line taxes are included in supplier payable. Non-creditable, non-inclusive taxes are included in landed cost; embedded tax is not added twice.
- Purchase Return prorates original line tax snapshots by returned quantity; reverses the original separately-collected tax in supplier credit and retains the full prorated component snapshot. It never recalculates using today's tax rules. Return response reports full tax reversed and separately collected tax reversed.
- Tax Components reporting includes purchase line components and negative purchase-return components. Purchase summary reporting exposes the new tax totals.
- Added migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, schema test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, and PostgreSQL CI wiring.

## Production database

- Supabase project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied successfully on 2026-12-28.
- `boh_migrations.schema_migrations` includes `031_liquor_purchase_tax_snapshots.sql`.
- Read-only live schema inspection confirmed all six new columns/defaults and both integrity constraints. Live SQL schema test 020 executed successfully.
- No customer purchase/return transactions, stock, party ledger, tax settings, secrets or other customer data were changed. Legacy lines get empty snapshots; new totals default to zero.

## CI / deployment — current, do not overstate

- Latest main source commit `1745cebfd23642997693df99a49456e978ddf6f9`.
- Cloud Frontend Validation `52235624596`: QUEUED.
- Cloud Authentication PostgreSQL Integration `52235624615`: QUEUED.
- Windows Electron `52235624601`: PENDING.
- Earlier runs were superseded/cancelled by later commits; do not count those as passing.
- Production alias `billing-on-hands-cloud.vercel.app` still points to READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`. This deployment predates the completed Purchase Return reversal/UI work.
- Vercel Git checks on newer commits returned `build-rate-limit`; latest code is not yet confirmed deployed. Do not manually deploy/promote without approval.
- Live SQL schema test 020 passed. Security advisor showed four pre-existing INFO-only RLS/no-policy findings on internal control tables. Performance advisor showed existing unindexed-FK/unused-index findings across the database; no index/schema tuning was performed in this batch.

## Next actions

1. Let CI run on latest main; fix any failure without weakening tests.
2. Verify PostgreSQL 15/16/17 runs execute migration 031 and SQL test 020.
3. Verify Windows Electron run and browser E2E.
4. Retry/verify Vercel only when account build-rate limit clears; no manual production promotion.
5. After a suitable test tenant is available, perform an explicitly safe test-tenant purchase with configured rule and a partial return; verify supplier ledger, tax report, stock and landed-cost reconciliation. Do not write test transactions into customer books.
6. Update this file and all handoff docs with final exact CI/deployment status.

Preserve Developer/Owner login, tenant/shop authorization, every business mode, local JSON/Electron behavior, existing customer data and Gemini API key location/format. No destructive changes.
