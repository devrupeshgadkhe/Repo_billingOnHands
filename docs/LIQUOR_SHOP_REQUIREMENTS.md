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

### Implemented backend slice — product master

- Dedicated cloud-only route module: `src/server/cloud/liquorRoutes.ts`.
- Routes are mounted only in the standalone cloud API; local JSON/Electron routes are not modified.
- Product list, create and update endpoints:
  - `GET /api/v2/tenants/:tenantId/shops/:shopId/liquor/products`
  - `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/products`
  - `PATCH /api/v2/tenants/:tenantId/shops/:shopId/liquor/products/:itemId`
- Product identity captures brand, name, volume in ml, bottle base unit, bottles per case, pack description/category, SKU and configured purchase/sale/MRP/wholesale prices.
- Product create/update uses the existing shop capability gate, CSRF/session middleware, tenant/shop transaction scope, audit log and idempotency key.
- Every route checks the selected shop is an active `wine_shop`; a non-liquor shop cannot use these endpoints.
- Bottle volume and case conversion are blocked from editing after stock or purchase/rate-card history exists; create a new variant instead.
- PostgreSQL integration tests cover non-wine shop denial, product creation/listing, and idempotent create/update.

### Not implemented yet

- Purchase inward and landed-cost allocation (including configurable TCS/tax treatment).
- Party-specific rate cards and wholesale sale posting/party ledger.
- Aggregate counter/shift sales with bottle-level stock movements.
- Daily close, immutable close/reversal workflow, physical stock variance.
- Liquor-specific reporting and frontend screens/workflows.
- Full acceptance and non-liquor regression suite.

Required delivery order:
1. Complete and verify the product master slice, including PostgreSQL 15/16 integration.
2. Purchase inward: supplier/source, mixed case/loose bottle quantities, charge components and transparent cost allocation; separately classify recoverable vs non-creditable tax/TCS.
3. Party rate cards and wholesale posting with bottle/case pricing, permissioned overrides and party ledger.
4. Aggregated counter/shift sales with bottle-level stock movements and optional formal receipt/invoice where permitted.
5. Immutable daily close, audited reversal/adjustment workflow, stock/cash reconciliation and liquor-specific reports.
6. Frontend screens, mode isolation and acceptance tests for all 12 scenarios, plus regression tests for every non-liquor mode.

All liquor-specific routes must require the selected shop's `wine_shop` business mode in addition to their capability. Local Mode and all non-liquor modes must remain unaffected. No excise/TCS rate is hard-coded; legal settings and production rules still require current Maharashtra compliance review.
