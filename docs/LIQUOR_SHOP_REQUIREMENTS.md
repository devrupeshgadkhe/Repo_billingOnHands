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
