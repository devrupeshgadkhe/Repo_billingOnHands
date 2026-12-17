# Phase 2 — Source-to-Database Field Mapping

**Status:** source-type mapping completed for the current `main` branch snapshot. This is a design review artifact; it does not change application code or execute SQL.

**Source reviewed:** `src/types.ts` on `main` (DatabaseState and its nested interfaces). The mapping below is based on declared TypeScript types. Runtime route behavior, serialization, legacy data samples, and write transactions still require separate verification against `server.ts` and actual data fixtures.

## 1. Root DatabaseState mapping

| Current property | Type | Proposed relational destination | Mapping notes / unresolved points |
|---|---|---|---|
| `business` | `BusinessProfile` | `shops`, `business_profiles`, `shop_settings` | `businessType` and `operationMode` belong on shop; legal/contact/license fields on business profile; print, loyalty, scheme, scheduled-email and default billing settings need versioned settings records. |
| `items` | `Item[]` | `items`, `item_barcodes`, `item_batches`, `stock_balances` | Do not persist `stockQuantity` and `godownStock` as independent sources of truth. Rebuild from stock movements/balances. Item's default batch fields need a defined legacy/default-batch rule. |
| `parties` | `Party[]` | `parties`, party ledger entries, loyalty ledger | `initialBalance` is opening balance; `currentBalance` must be derived/reconciled from opening balance and posted invoices/payments/adjustments. Loyalty summary fields should be projections from immutable loyalty ledger entries. |
| `invoices` | `Invoice[]` | `invoices`, `invoice_lines`, `invoice_charges`, `payments`, `payment_allocations`, stock movements | Preserve invoice and line snapshots. Current embedded `items[]` becomes child lines. `bogoFreeItems` needs a dedicated promotion-award table or a versioned structured snapshot; do not discard it. |
| `godowns` | `Godown[]` | `godowns` | Direct mapping, preserving legacy ID, default flag and created timestamp. |
| `stockTransfers` | `StockTransferVoucher[]` | New `stock_transfers`, `stock_transfer_lines` | Missing from initial SQL draft. Posting must create paired source/destination stock movements atomically. Preserve status, voucher number, driver, vehicle, names and batch/expiry/cost snapshots. |
| `offers` | `OfferScheme[]` | New `offer_schemes` | Missing from initial SQL draft. Target type/value and date window need typed columns; preserve optional promotion parameters. Invoice application needs immutable applied-offer snapshot. |
| `challans` | `DeliveryChallan[]` | New `delivery_challans`, `delivery_challan_lines`, `challan_charges` | Missing from initial SQL draft. Include transport/weight/packaging and hamali/freight payer status. Conversion to invoice must be linked and idempotent. |
| `quotations` | `Quotation[]` | New `quotations`, `quotation_lines`, `quotation_charges` | Missing from initial SQL draft. Preserve valid-until, status, conversion references and party contact/address snapshots. |
| `users` | `UserAccount[]` | `app_users`, `tenant_memberships`, `shop_memberships` | Current `username/passwordHash/name/role/permissions` shape is not a safe cloud identity model. Password values must be verified as hashes and re-hashed/migrated safely; never copy raw legacy values into `password_hash`. Module permissions require a compatibility mapping. |
| `transactions` | `MiscTransaction[]` | `misc_transactions` | Direct mapping for date, income/expense, category, amount, payment type and notes. Legacy `cash/bank` maps to payment mode; preserve exact legacy IDs. |
| `tables` | `RestaurantTable[]` | `restaurant_tables`, `restaurant_orders`, `restaurant_order_lines` | Table itself maps directly; `currentOrderId/currentOrderTotal/runningItemsSummary` are state/projection, not the authoritative cart. Existing open order header and lines must be migrated from actual runtime data before replacing the current local cart flow. |
| `installStatus` | `InstallStatus` | Shop onboarding/installation metadata | Missing explicit destination in SQL draft. Treat as shop-level setup metadata, not a global tenant flag. Do not use it as an authorization source. |

## 2. Nested source types and field mapping

### Business profile and settings

- `BusinessProfile.name` → `business_profiles.legal_name` (confirm whether this is legal name or display/trade name; likely split into `legal_name` and `display_name`).
- `gstin/address/state/city/pincode/phone/email/signatureText` → business profile columns.
- License fields `drugLicenseNo`, `fertilizerLicenseNo`, `seedLicenseNo`, `pesticideLicenseNo`, `fssaiNo`, `exciseLicenseNo` → explicit business profile columns.
- `logoUrl` → object-storage key/URL, not a large base64 database value. A migration must detect and upload existing base64 logos before replacing them.
- Bank and UPI fields → structured, access-controlled settings; do not expose in public shop responses.
- `thermalConfig`, `loyaltyConfig`, `schemeConfig`, `scheduledEmailConfig`, `defaultBillingMode`, `defaultGstSlab` → versioned `shop_settings` keys. SMTP credentials must be moved to encrypted secret storage; never store or return plaintext `smtpConfig.pass`.

### Item, batch and barcode

- Item core: name, HSN, category, brand, unit, purchase/sale/MRP/wholesale prices, minimum wholesale quantity, box packing ratio/unit, GST rate, minimum stock alert, restaurant dietary/half-price/kitchen/short-code/availability fields.
- `barcodes[]` and `barcodeEntries[]` may overlap. Import must deduplicate by barcode while retaining barcode type, label and primary flag; conflicts must be reported, not silently overwritten.
- `batches[]` maps to `item_batches`; quantity belongs in stock balances/movements by item, godown and batch, not duplicated in batch master.
- `batchNumber/expiryDate/mfgDate` represent a default/active batch on the item. Migration rule must determine whether to create a batch record or preserve as a non-stock default snapshot.
- `stockQuantity` and `godownStock` are legacy stock projections. Compare their totals to migrated stock ledger before cutover.
- `isAvailable` is a restaurant/menu availability flag and should not be confused with item active status. Add a distinct nullable `is_available` field if current UI relies on it.

### Party and ledger

- `Party.type` currently allows only customer or supplier, while draft SQL allows customer/supplier/both. Keep the broader database enum only if application behavior intentionally supports both; otherwise migrate with explicit compatibility handling.
- `initialBalance` maps to opening ledger entry, preserving sign and whether positive means receivable/payable according to party type. The current comment says “positive = we receive/pay”, so direction must be clarified per customer vs supplier before conversion.
- `currentBalance`, `loyaltyPoints`, `totalPointsEarned`, `totalPointsRedeemed` are derived balances. Add immutable party-ledger and loyalty-ledger tables, then reconcile computed values against legacy fields.
- `LoyaltyLedgerEntry`: date, invoice reference/number, type (EARNED/REDEEMED/ADJUSTMENT/EXPIRED), signed points, balance-after and description. Proposed SQL draft currently has no loyalty ledger table.

### Invoice and financial records

- Invoice header includes invoice number/date, party snapshot, document type, subtotal, tax totals, extra charges, total, payment type, paid/remaining amounts, notes, original invoice number, source challan/quotation references, non-GST/billing mode, restaurant table/order type.
- Invoice line includes item snapshot, HSN, quantity/unit, price, flat line discount, batch/expiry/manufacture snapshots, GST rate, pre-tax amount, tax, CGST/SGST/IGST, total, and optional portion label.
- Add explicit fields/tables for `pointsRedeemed`, `pointsDiscount`, `pointsEarned`, `schemeDiscount`, `schemeTypeApplied`, `cashbackEarned`, and BOGO awarded items. The draft currently omits several of these.
- Current `paymentType` only allows cash/bank/unpaid, but SQL supports mixed and payments support UPI/card/cheque/other. Confirm UI capabilities and implement a compatibility mapping; do not infer payment split from a single legacy value.
- Invoice number uniqueness must be scoped by shop, document type and financial year only after the actual numbering convention is inspected. Use a transactional sequence allocator, not `MAX(number)+1`.
- Negative/zero/rounding behavior for returns, discounts, tax and adjustments needs real fixture-based tests before strict CHECK constraints are finalized.

### Quotations, delivery challans and stock transfers

- Quotation status: draft/sent/accepted/converted/rejected/expired. Preserve all party snapshots, validity, item tax snapshots, charges, discount, terms and conversion link.
- Challan purpose: dispatch/approval/job_work/branch_transfer/exhibition/other. Preserve all weight, packaging, vehicle, transporter, driver, LR, e-way bill, dispatch/ship-to, hamali/freight values and payer statuses.
- Stock transfer status: completed/cancelled. A completed voucher must have a pair of ledger postings per line; a cancelled voucher must not change stock. Any cancellation after posting should create reversal movements rather than deleting history.

### Restaurant orders

- Restaurant table statuses: available/occupied/reserved/cleaning.
- Table `currentOrderId/currentOrderTotal/runningItemsSummary` are convenience fields. The source of truth must be durable order header + order lines.
- Order lines must snapshot item name, quantity, unit, unit price, portion label, modifiers, kitchen station, line status and notes. The initial SQL draft has most fields but needs confirmation against actual order/cart structures in the client and server.
- Required regression: create order → save to table → leave screen/restart session → reopen same table → verify all existing lines and totals → add more lines → save/reopen → checkout → verify invoice and stock postings. Repeat with two simultaneous sessions to test optimistic locking/version conflict.
- Do not migrate only `RestaurantTable` records; inspect the actual persisted open-order/cart payloads and route handlers first.

### Liquor shop extension

- Existing item core + `liquor_item_profiles` can represent SKU, bottle volume (ml), base bottle unit and case pack count.
- Purchase receipts must snapshot supplier, case/loose quantities, pack conversion, bottle count, rate basis, landed cost allocation and any source-document references.
- Counter sale lines need per-line payment mode only if mixed payment within one counter slip is supported; otherwise payment split belongs at counter-sale header/payment child table.
- Daily closing lines need explicit reconciliation formula and signed variance semantics. Define whether wholesale sales are already represented by normal invoices to avoid double counting in closing totals.
- All excise/tax/permit calculations remain configurable and subject to current jurisdiction-specific legal review; no rates or registers should be hard-coded from assumptions.

## 3. Gaps identified in the current SQL draft

The current `001_initial_schema_draft.sql` is a useful base but is not yet a complete representation of `DatabaseState`. Before it can be called a migration candidate, add/review:

1. Quotations, quotation lines and charges.
2. Delivery challans, challan lines and hamali/freight charge/payer data.
3. Stock transfers and lines with atomic paired stock movements.
4. Offer schemes and applied promotion snapshots.
5. Party ledger and loyalty ledger, including opening-balance entries.
6. Invoice loyalty/promotion fields and BOGO awarded-item snapshots.
7. Shop-level install/onboarding metadata.
8. Distinct item availability flag, if relied on by restaurant UI.
9. Safe representation of display name vs legal name.
10. Document numbering/financial-year sequence table and allocation procedure.
11. Clarify payment compatibility and support split/mixed payments without losing legacy semantics.
12. Verify all date/time parsing and decimal precision against actual serialized records.
13. Confirm item/barcode uniqueness scope and whether duplicate barcode values across items are currently allowed.
14. Review stock balance CHECK constraint: negative stock may currently be possible in some workflows; do not reject existing data without explicit business decision.
15. Add tenant/shop-scoped foreign keys to actor references where required; current actor FKs only point to global `app_users`.
16. Design RLS only after request identity and tenant/shop context are implemented; RLS is not present in this draft.

## 4. Data migration and reconciliation rules

- Every imported record receives a new UUID and retains the old ID in `legacy_id` or a dedicated migration mapping table.
- Migration must be idempotent: rerunning a batch must not duplicate a party, item, invoice or movement.
- Import in dependency order: tenant/user/membership → shop/profile/settings → godowns → parties/items/barcodes/batches → opening ledger/stock → invoices/lines/payments → quotations/challans/transfers/offers → restaurant tables/orders → liquor records.
- Produce a dry-run report with source count, imported count, skipped count, duplicate count, validation errors and financial/quantity reconciliation.
- Reconcile item stock by item + godown + batch; party balance by party and direction; invoice totals/tax/paid/remaining; loyalty point balances; and restaurant open orders.
- Never overwrite the source `db.json` during migration. Keep a timestamped, verified backup and a tested restore path.
- Do not enable dual-write until conflict resolution, idempotency, retry behavior and offline/local mode strategy have been tested.

## 5. Next verification tasks

1. Inspect `server.ts` routes and all reads/writes to each DatabaseState collection to establish actual runtime behavior.
2. Inspect frontend order/cart persistence and current JSON fixtures, especially restaurant open orders and liquor-mode records.
3. Extend the SQL draft with missing tables and fields only after those behaviors are confirmed.
4. Validate the full SQL on an isolated PostgreSQL 15+ instance, then run migration/constraint tests. No cloud project or production database is authorized by this design document.
5. Add import dry-run and reconciliation tests before changing any production persistence code.

## Safety boundary

This phase is documentation and schema design only. No changes to `main` or `pre-production`, no database provisioning, no app source changes, no customer data migration, and no installer/release changes are made by this artifact.
