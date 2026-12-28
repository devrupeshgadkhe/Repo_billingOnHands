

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


## Current implementation and completion audit — 2026-12-28

The original 2026-12-03 cloud-migration-phase1 tracking note is superseded by the verified main implementation described here. Do not use the older UI-not-wired statements as the current status.

### Implemented on main

- Cloud Liquor UI is present in src/cloud/CloudOperations.tsx: Purchase Inward (including reviewed Smart Scan), Rate Cards, Wholesale Sales, Counter Sales, Stock Events, formal Sale/Purchase Returns, Daily Closing and Reports.
- Tenant/shop-scoped Cloud APIs in src/server/cloud/liquorRoutes.ts cover product master, purchases, rate cards, wholesale/counter sales, return source discovery and formal returns, stock events, closing/reversal and reporting. Writes use capability checks, active Wine/Liquor shop validation, idempotency and audit logs. Purchase, Counter Sale, Wholesale Sale, formal Return and Stock Event posting now obey finalized-day locks; close uses an exclusive advisory lock and reversal reopens the date.
- Purchase-side configurable tax components and line tax snapshots are validated server-side. Purchase returns prorate the original immutable tax snapshot; they do not recalculate using today's rules.
- Sale-side configured tax rules are applied server-side to counter and wholesale sales. Immutable line snapshots are used for return reversals and tax reporting. No arbitrary OCR tax value is trusted as a statutory rule.
- Cloud Purchase Smart Scan uses the existing Gemini scanner and human review; it populates a draft and never posts automatically.
- Shared Cloud API and tax engine date validation rejects impossible calendar dates. The previous Liquor date-validation batch passed Cloud Frontend, Windows Electron and PostgreSQL Integration CI (runs 52246818374, 52246818352, 52246818351).

### Current audit findings — still required before claiming 100%

1. Cloud PostgreSQL lifecycle acceptance already exists in src/server/cloud/authPostgres.integration.test.ts and runs on PostgreSQL 15/16/17. It covers product/purchase/rate-card/counter/wholesale/stock/closing/reversal/re-close/formal wholesale sale return/purchase return/report/party ledger/stock totals. This is verified baseline coverage, not a missing feature. The new integration extension adds configured counter-sale tax snapshot → tax register reconciliation and concurrent stock-contention coverage.
2. Counter-sale formal returns: current formal sale-return source discovery is based on posted Liquor wholesale invoices. Aggregated counter-sale records are not yet eligible as formal original documents. Decide and implement a traceable counter-sale return/receipt workflow without inventing customer identity or statutory receipt requirements.
3. Report reconciliation: baseline stock, purchase/sale return, payment mode, tax component, party outstanding and P&L totals are asserted in the Cloud PostgreSQL lifecycle test. Extend that coverage for configured sale-tax snapshots and concurrent postings; do not treat untested report columns as reconciled.
4. Permissions and concurrency: duplicate idempotency replay and return quantity caps are already covered in the PostgreSQL lifecycle test. The current batch adds simultaneous counter-sale stock contention. Still expand role-specific rate-override, multiple shift/godown and return concurrency coverage.
5. Legal configuration gate: actual licence class, Maharashtra excise registers, tax rates/treatment, invoice/receipt obligations and retention rules require licence/source-document confirmation and qualified compliance review. No statutory rate or rule may be invented or enabled by assumption.

### Current verification boundary

- Local acceptance runner scripts/verify-liquor-shop-e2e.ts exercises the Offline clean-install Liquor flow, including mixed case/loose inward, landed cost/TCS, rate-card resolution/override, wholesale/counter sales, oversell prevention, breakage, stock preview, physical variance, close/reversal, 19 report exports, mobile layout and non-liquor isolation. This is local/Offline coverage, not Cloud PostgreSQL end-to-end proof.
- Cloud Frontend / Windows Electron / PostgreSQL Integration runs for the preceding calendar-date batch are green as listed above. The new purchase-tax/settings strict-date regression batch is pending its own CI.
- No production Liquor transaction, production schema write, deployment, secret change or destructive operation is authorized by this implementation task. Production readiness remains gated on end-to-end reconciliation and legal configuration confirmation.

### Delivery order

1. Verify the Counter Sale Return + finalized-day lock batch across Cloud Frontend, PostgreSQL 15/16/17 and Windows Electron.
2. Complete role-specific rate-override, multiple shift/godown and simultaneous return-concurrency regression coverage.
3. Keep non-Liquor mode isolation and all existing Offline acceptance tests green.
4. Reconcile tax, stock, cash/refund and party-ledger outputs for all configured tax treatments.
5. Obtain the actual licence/compliance inputs before enabling production statutory settings.

## Browser-test and full Liquor acceptance wiring — 2026-12-28

- The first CI pass of counter-return/day-lock implementation exposed stale Playwright selectors: return source options now use source_type:id keys, so test mocks and selectors were updated for wholesale invoice, purchase receipt and counter receipt. Added an explicit Cloud UI counter-return test that selects UPI settlement and verifies the posted payload. Restored distinct sale/purchase tax-reversal feedback.
- Liquor SQL schema tests 018–021 now run before Cloud browser E2E in cloud-auth-integration.yml, preventing a browser failure from skipping schema checks. The full Offline Liquor acceptance runner scripts/verify-liquor-shop-e2e.ts is now wired into cloud-frontend-validation.yml after Chromium installation.
- PostgreSQL Schema Draft Validation run 52251100815 passed PostgreSQL 15/16/17. Cloud Authentication integration run 52251100633 failed at the existing return browser tests because of the stale selectors; SQL tests and API integration were skipped by step ordering. Selector/mocks and workflow ordering are fixed in the follow-up batch; fresh CI is pending.
- Do not weaken tests or mark the Liquor mode 100% complete until the fresh Cloud browser tests, SQL test 021, PostgreSQL lifecycle API test, Windows Electron build and Offline Liquor acceptance runner all pass.

## Offline Liquor RBAC acceptance harness correction — 2026-12-28

- The first CI execution of scripts/verify-liquor-shop-e2e.ts failed at staff1 creation because the script called POST /api/users without the admin Bearer token. The harness now sends adminLogin.token; it does not weaken or bypass the route's authorization.
- Cloud Authentication PostgreSQL Integration run 52251940653 passed on PostgreSQL 15/16/17, including Liquor schema test 021, the full real-PostgreSQL API lifecycle test and Cloud browser return tests. Cloud Frontend run 52251940654 failed only in the Offline Liquor acceptance runner at the missing-token harness step; Cloud browser tests were skipped after that failure. Windows Electron run 52251940658 was still building. The harness fix requires a fresh full CI rerun.

## Offline Liquor demo sample-isolation harness correction — 2026-12-28

- After the staff-creation Bearer-token fix, the Offline Liquor clean-install acceptance passed its core workflow: SKU isolation, supplier purchase, RBAC rate override, wholesale/counter sales, negative-stock protection, breakage, daily close/day lock/reopen, all 19 report/CSV exports and desktop/mobile navigation across 16 views. The separate demo sample-isolation check then failed because the test harness read /api/db without authenticating.
- Updated the harness to login as demo admin, send Authorization: Bearer, and assert HTTP 200 before checking liquor_shop business mode and demo collections. This retains the endpoint's authentication boundary and all sample-isolation assertions. The follow-up Cloud Frontend CI run is pending.

## Concurrent counter-return race test — 2026-12-28

- Added a real PostgreSQL race test that fires two simultaneous one-bottle returns against the last one-bottle balance on the same original counter receipt. Exactly one must post (201) and the other must be rejected (409); stock must be restored only once, with no fictitious party-ledger entry.
- The report reconciliation now expects two partial returns to reverse the full 10.00 sale tax and reduce net revenue to zero before the existing concurrent counter-sale stock race runs.
- Baseline runs before this additional assertion: PostgreSQL lifecycle run 52251940653 SUCCESS on 15/16/17; Cloud Frontend run 52252861474 SUCCESS with Offline Liquor acceptance and Cloud browser E2E; Windows Electron run 52251940658 SUCCESS. The new simultaneous-return assertion is pending a fresh PostgreSQL matrix.

## Concurrent counter-return expected-stock correction — 2026-12-28

- The concurrent return race behaved correctly in PostgreSQL 15/16/17: exactly one of two simultaneous returns posted, the other was rejected, stock was restored once, no party-ledger entry was created, and report totals reconciled to two returns / -10.00 tax / zero net revenue. The concurrent sale race also returned one success and one stock-conflict response.
- The run failed only because the final stock assertion still expected 4.000 after the new second successful return. The correct expected final stock is 5.000; the test assertion is corrected. Fresh PostgreSQL matrix pending. Cloud Frontend run 52253425615 passed Offline Liquor acceptance and Cloud browser E2E.
