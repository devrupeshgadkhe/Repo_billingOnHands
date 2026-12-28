

## Liquor Shop progress batch — 2026-12-28

- Hardened the shared Liquor Cloud API date validator across purchase receipts, rate-card effective dates, counter sales, wholesale invoices, returns, stock events, daily closing and report ranges. Impossible dates such as 2026-02-30 are now rejected rather than being normalized by JavaScript Date parsing.
- Added API-level regression tests for impossible dates, malformed formats, valid dates and leap days.
- This is an incremental change awaiting CI; do not mark complete until Cloud Frontend Validation and Electron workflows finish successfully. Existing local full Liquor E2E covers stock, purchase, wholesale, counter sale, return, close/reopen, all 19 reports, desktop/mobile navigation and business-mode isolation. Dedicated Cloud PostgreSQL end-to-end coverage remains a subsequent batch.
- No production data, secrets, deployment or destructive database operations changed.


## Verified implementation continuation — 2026-12-28 (Liquor Shop)

- Canonical repository remains `devrupeshgadkhe/Repo_billingOnHands`, branch `main`; starting HEAD for this batch: `f2b8689cef88d1c1c7f398bf046f05397428fa0b` (automated release version commit `f2b8689`, v1.1.355).
- Rechecked the current Liquor Shop Cloud implementation rather than relying on the older 2026-12-03 migration note: Cloud UI routes are present for purchase inward, rate cards, wholesale sales, counter sales, stock events, formal sale/purchase returns, daily closing/reversal and reports. Configurable tax rules are stored per shop; sale tax is calculated server-side and immutable sale/purchase tax snapshots are used for returns/reporting.
- Rechecked local acceptance runner `scripts/verify-liquor-shop-e2e.ts`: it exercises clean liquor setup, product identity/barcodes, mixed case/loose-bottle inward, landed cost/TCS handling, duplicate supplier invoice rejection, rate-card resolution and override authorization, payment, counter oversell prevention, counter sale, breakage, stock preview, physical variance, close lock/reversal, 19 report exports, mobile layout and non-liquor isolation.
- Current Cloud Frontend Validation run `52243853253` on `a4206264c4dab0991888cd6f38ea7b761d246563` succeeded, including TypeScript, Liquor purchase-tax tests, Cloud API tests, production builds, Vercel and Cloud bundles, and Cloud browser E2E. Electron run `52243853213` was still packaging the Windows installer at the time of this update; do not call it passed until completed.
- Identified and fixed a real shared tax-engine validation gap in this batch: date validation previously checked only the YYYY-MM-DD shape and could accept impossible dates such as 2026-02-30. The engine now validates a real calendar date, with invalid-date and leap-day regression tests.
- Important remaining release gate: Cloud has no dedicated browser-driven end-to-end scenario that posts a full liquor purchase → wholesale/counter sale → return → daily close → report using an isolated PostgreSQL test tenant. The existing local E2E and Cloud API/unit/integration-safe suites are not equivalent to that Cloud workflow. Production Maharashtra licence/excise/tax compliance settings also require owner/domain-professional confirmation; no statutory rule should be invented or enabled by assumption.
- No production deployment, production transaction write, secret change, or destructive database operation was performed in this batch. Continue only on `main`; verify every new commit with Cloud Frontend Validation, PostgreSQL schema/integration validation where applicable, and Electron CI.
# Billing On Hand — Wine / Liquor Shop Requirements

Status: requirements baseline for design; this document does not claim that the feature is implemented.

## Product placement

Wine/Liquor Shop is a dedicated business mode inside Billing On Hand, not a separate application. Its data and UI behavior must be isolated from Restaurant, Kirana, Medical, Krishi Seva and other modes. The source already includes wine_shop as a business type and describes bottle sizing/case conversion; the full workflow remains to be built and verified.

## Product and packaging master

Each product/brand/size variant needs brand, product name, size/volume, base stock unit (bottle), case conversion (bottles per case), optional pack conversion, product code/barcode, active status and configured prices. Historical transactions must retain the conversion/rate snapshot that applied when they were created.

## Purchase inward

Capture supplier/source, receipt date and reference, product/size/pack, cases and loose bottles, base quantity, purchase rate and rate unit, applicable purchase-side tax components (including TCS only where applicable), freight, hamali/loading/unloading and other charges, payment details, notes and optional supporting document.

### Landed cost

Landed cost per bottle = (allocable purchase cost + allocated non-creditable costs) / received bottle quantity.

Preserve each original charge and its allocation basis. Tax treatment must be configurable and legally reviewed. Do not automatically classify every TCS/tax component as an expense or include creditable tax in landed cost. Store gross, recoverable/creditable and non-creditable treatment separately. Do not hard-code rates before confirming current law and source documents.

## Wholesale parties and rate cards

- Manually maintain wholesale party records.
- Configure party-specific product/size rates.
- Support bottle and case rate units with explicit conversion.
- Selecting a party suggests its saved rate card.
- Authorized rate overrides require a reason and retain the actual applied rate.
- Track party-wise cases/quantity, value, payments and outstanding.
- Support formal bill/invoice when required or requested; any unbilled workflow must be validated against applicable rules.

## Counter sales

- Ordinary counter sales can be recorded as a daily/shift aggregate without a customer identity for every small transaction, subject to legal recordkeeping requirements.
- Record product/size, quantity, rate, value and payment-mode totals.
- Provide a proper invoice/receipt for exceptional larger/customer-requested sales.
- Every counter sale creates bottle-level stock movement.
- Prevent negative stock except through an authorized, audited exception.

## Stock ledger and daily closing

Closing stock = Opening + Receipts + Returns In + Adjustments In - Wholesale Issues - Counter Sales - Returns Out - Adjustments Out.

Daily closing shows opening stock, inward receipts, wholesale party-wise issues, counter sales, returns, breakage/wastage, adjustments, calculated closing, physical count, variance, payment-mode totals, cost valuation and gross margin estimate. Finalized closing is immutable; corrections use reversal/adjustment records with actor, reason and timestamp.

## Reports

- Daily/monthly sales.
- Brand/size-wise stock and stock movement.
- Purchase inward and supplier summary.
- Party-wise wholesale sales and outstanding.
- Counter sales.
- Tax/TCS component register based on configured treatment.
- Stock valuation and landed-cost report.
- Gross profit/margin estimate.
- Daily closing and physical variance.
- Audit trail for corrections and voids.

## Regulatory boundary

Liquor operations are jurisdiction- and licence-specific. Do not invent excise duty, TCS rates, permitted pack sizes, registers, sale restrictions or invoice rules. Before production release, confirm the actual licence category, Maharashtra/state excise requirements, tax treatment, approved stock/sales registers and retention rules using current official sources or qualified compliance review. Compliance settings must be versioned and auditable.

## Acceptance scenarios

1. Receive mixed cases and loose bottles; verify bottle-level stock.
2. Allocate freight/hamali across multiple receipt lines with disclosed allocation basis.
3. Verify landed cost and receipt totals reconcile.
4. Select a wholesale party and verify its product rate is suggested.
5. Override a rate with permission and reason; verify history.
6. Record aggregate counter sales without a customer record; verify stock decreases.
7. Generate a formal invoice for a larger sale.
8. Close the day and reconcile opening plus movements to closing.
9. Record physical count variance with authorized adjustment.
10. Reconcile monthly and party-wise reports to source transactions.
11. Verify cross-tenant isolation.
12. Verify all non-liquor modes remain unaffected.


## Implementation tracking (cloud migration)

Updated 2026-12-03. The Wine/Liquor workflow is **partially implemented on `cloud-migration-phase1`**. Do not treat this as production-ready or as a completed liquor module.

### Implemented cloud backend slices

- Dedicated cloud-only route module: `src/server/cloud/liquorRoutes.ts`; mounted only in the cloud API. Local JSON/Electron routes are not modified.
- Product master:
  - `GET/POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/products`
  - `PATCH /api/v2/tenants/:tenantId/shops/:shopId/liquor/products/:itemId`
  - Brand/name, volume ml, bottle base unit, bottles per case, pack details, SKU and configured prices.
- Migration `010_liquor_product_identity.sql` backfills and uniquely enforces brand + product name + volume variants.
  - Conversion is locked after stock/purchase/rate-card history; create a new product variant instead.
- Purchase inward:
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/purchases`
  - Case + loose bottle inward, bottle/case purchase rate, supplier snapshot, godown, freight/hamali/loading/unloading/other charges and proportional allocation.
  - Only non-creditable charges enter landed cost. TCS/withheld amounts are excluded from landed cost and retained as a separate tax component.
  - Migration `009_liquor_tax_component_support.sql` adds configurable component code, taxable base and percentage metadata. No statutory rate is hard-coded.
- Rate cards:
  - `GET/POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/rate-cards`
  - Generic or customer-specific bottle/case rates; case conversion snapshot stored per line.
- Wholesale sales:
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/wholesale-sales`
  - Applies effective party/generic rate cards, controlled price overrides with reason, posts sale invoice, stock movements and party ledger entry.
- Counter sales:
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/counter-sales`
  - Aggregated bottle sales, cash/UPI/card/other split, stock validation and stock deduction.
- Stock events:
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/stock-events`
  - Controlled breakage, wastage, sale return, purchase return and stock adjustment events; appends signed stock movements and audit records.
- Daily closing:
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/closings`
  - Calculates opening + inward + returns − wholesale − counter − breakage + adjustments, stores physical count/variance and finalizes the close.
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/closings/:closingId/reverse` — owner-authorized, reason-required reversal. Reversed closes remain in the audit trail and the date/shift can be closed again.
  - Migration `011_liquor_daily_close_reversal.sql` adds reversal metadata and a partial unique index so a reversed date/shift can be finalized again.
- Reports:
  - `GET /api/v2/tenants/:tenantId/shops/:shopId/liquor/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD`
  - Daily/monthly purchase and sales summaries, wholesale/party outstanding, TCS components, stock valuation, COGS, gross profit and breakage/wastage expense estimate.
- All write operations use shop-scoped authorization, idempotency keys and audit logs. Every liquor route checks the selected shop is an active `wine_shop`; non-wine modes are denied.
- PostgreSQL 15 and 16 integration coverage exercises product master/duplicate variants/conversion lock, purchase inward/TCS, rate cards, wholesale invoice/party ledger, counter sales, breakage stock events, daily close/reversal/re-close, report totals and non-wine mode denial. Cloud foundation lint, unit tests and production build also pass.

### Remaining before production-ready completion

- Dedicated frontend screens and end-to-end user workflows for product master, purchase inward, rate cards, wholesale, counter sales, daily close and reports. The existing React/Electron application still uses its local `/api/db` state path; it is not yet wired to these cloud endpoints.
- Formal sale/purchase return documents linked to original invoices and corresponding party-ledger reversals; stock event adjustments are currently supported without full return-document linkage.
- Configurable statutory/excise/tax rules and compliance review by a Maharashtra liquor-domain professional before live use; current TCS/tax fields store supplied metadata only and do not calculate statutory rates.
- Full P&L treatment for discounts, returns, expenses and tax liabilities; current gross profit is a stock-cost estimate from posted movement cost snapshots.
- Broader automated tests for concurrent posting, permission override boundaries, returns, multiple godowns/shifts, partial stock and tax edge cases.
- Full acceptance and non-liquor regression suite.

Required delivery order:
1. Complete and verify the product master slice, including PostgreSQL 15/16 integration.
2. Purchase inward: supplier/source, mixed case/loose bottle quantities, charge components and transparent cost allocation; separately classify recoverable vs non-creditable tax/TCS.
3. Party rate cards and wholesale posting with bottle/case pricing, permissioned overrides and party ledger.
4. Aggregated counter/shift sales with bottle-level stock movements and optional formal receipt/invoice where permitted.
5. Immutable daily close, audited reversal/adjustment workflow, stock/cash reconciliation and liquor-specific reports.
6. Frontend screens, mode isolation and acceptance tests for all 12 scenarios, plus regression tests for every non-liquor mode.

All liquor-specific routes must require the selected shop's `wine_shop` business mode in addition to their capability. Local Mode and all non-liquor modes must remain unaffected. No excise/TCS rate is hard-coded; legal settings and production rules still require current Maharashtra compliance review.
