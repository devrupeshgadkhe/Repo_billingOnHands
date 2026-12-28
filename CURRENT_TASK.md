# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Canonical repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Never use the scratch repository.
**Latest observed main HEAD:** `239878dd6ff832d6e437ac9c23fa3df943e1f104`.
**User's immediate priority:** complete Cloud Wine/Liquor Shop Purchase line-level tax and reverse the original purchase tax snapshot on Purchase Returns. Update all handoff/context docs and verify CI before reporting completion.

## Implemented in this batch (CI still running at handoff)

- Added `src/server/cloud/liquorPurchaseTax.ts` and tests. Purchase tax is calculated server-side from enabled saved rules applying to `purchase`, product category/type, and receipt date. Client sends only rule IDs and the recoverable/ITC choice; it cannot submit its own rates or tax amounts.
- Added a purchase-permission protected `GET /liquor/purchase-tax-rules` route. It exposes only enabled rules scoped to purchases.
- Cloud Purchase Inward now supports per-line configured tax-rule selection and recoverable/ITC selection. Smart Scan still populates a draft only; operators review and select the appropriate saved rules before posting.
- Purchase line snapshots are stored in `liquor_purchase_lines.tax_snapshot`. Receipt totals now separately preserve line tax, embedded tax, separately collected tax, line TCS, and non-creditable tax. Existing `tax_total` semantics for receipt-level charges are unchanged.
- Separately collected line tax is included in supplier payable total. Non-creditable, non-inclusive line tax is included in landed cost. Embedded tax is not added a second time.
- Purchase Return now prorates the original line's immutable tax snapshot by returned bottle quantity, adds the original separately-collected tax to the return credit, stores a purchase-return tax snapshot in the return line, and reports the tax reversed. It does not recalculate against today's tax master.
- Tax Components reporting includes purchase line tax and negative purchase-return tax components.
- Added migration `docs/sql/031_liquor_purchase_tax_snapshots.sql` and PostgreSQL schema test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`; wired the schema test into Cloud PostgreSQL integration workflow.

## Production schema

- Supabase project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied successfully on 2026-12-28.
- Repository migration history `boh_migrations.schema_migrations` contains `031_liquor_purchase_tax_snapshots.sql`.
- Read-only verification confirmed `tax_snapshot`, all five receipt-level line-tax total columns, and both integrity constraints exist.
- No purchase/return transactions, stock, party ledger, customer data, secrets, or tax-rule settings were changed. Existing purchase lines receive an empty JSON tax snapshot; receipt tax totals default to zero.

## Verification — do not overstate

- Cloud Frontend Validation run `52235147016`: **IN PROGRESS** at TypeScript validation; install dependencies passed. Liquor purchase-tax tests, Cloud API tests, builds and browser E2E had not run yet at last check.
- Cloud Authentication PostgreSQL Integration run `52235146982`: **IN PROGRESS**.
- Windows Electron run `52235146937`: **PENDING**.
- Supabase security advisor returned only four pre-existing INFO-level `rls_enabled_no_policy` findings on internal control tables; no new issue from the purchase-tax migration was reported.
- Latest Vercel production deployment for this main HEAD has not yet been verified. Do not claim latest code is live or production-ready.

## Immediate next actions

1. Refresh run `52235147016`; fix any TypeScript/test/build/E2E failures rather than weakening tests.
2. Refresh PostgreSQL run `52235146982`; verify migration and SQL test 020 on PostgreSQL 15/16/17.
3. Refresh Electron run `52235146937`; verify SQLite/desktop regression coverage.
4. Verify Vercel deployment and alias for the latest main source; no manual production promotion.
5. Add/verify focused Cloud API tests for rule mismatch, disabled/expired rule rejection, ITC handling, snapshot persistence and purchase-return proration if current CI exposes gaps.
6. Update this file and the handoff/work-log/environment/continuation docs with exact final run IDs and results.

Preserve Developer/Owner login, tenant/shop authorization, all business modes, local JSON/Electron behavior, existing tax rules and all customer records. Keep Gemini key in its current location/format. Do not create customer test transactions or change secrets.
