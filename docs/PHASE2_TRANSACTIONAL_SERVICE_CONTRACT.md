# Phase 2 — Transactional Service Contract

**Status:** target business API/service design. The first shop profile read/update endpoints are implemented; invoice, payment, inventory, restaurant and liquor repositories/posting services remain unimplemented.  
**Purpose:** define atomic business operations before replacing the JSON snapshot store with PostgreSQL.

## 1. Core rules

1. All writes execute through domain services; HTTP handlers must not mutate database tables directly.
2. Every command receives a validated server-side context: `userId`, `tenantId`, `shopId`, capabilities and request ID.
3. The server derives tenant/shop scope from membership. A request body cannot override it.
4. Every retryable write accepts an idempotency key and a canonical request hash.
5. A document number is allocated by locking its sequence row inside the posting transaction; never use `MAX(number)+1`.
6. Stock movements and their stock-balance projection update in the same transaction.
7. Posted records are reversed with compensating entries; never delete posted financial or stock ledger rows.
8. Audit events for sensitive operations are committed with the business operation.
9. A failure at any step rolls back all changes in that command.
10. Local Electron JSON mode remains behind the same application-level interfaces during the transition.

## 2. Idempotency contract

Header: `Idempotency-Key: <client-generated opaque value>`

At transaction start:
- Insert `(tenant_id, shop_id, idempotency_key, request_hash)`.
- If the key is new, proceed.
- If the key exists with the same hash and a completed response, replay the stored status/body.
- If the key exists with a different hash, return conflict; do not execute.
- If another request is processing the same key, wait/return a retryable conflict according to the API contract.
- Persist response status/body only when the business transaction commits.

The database table draft must be extended with an explicit processing state/lease if the chosen implementation needs durable in-progress ownership. Expiry cleanup must never delete a key while its transaction is active.

## 3. Invoice posting

Proposed command: `POST /api/v2/shops/{shopId}/invoices`

Required input concepts:
- document type, date, party reference/snapshot, billing mode
- line items with item ID, quantity, unit, rate, discount, tax snapshot and optional batch/godown
- charges, discount and applied-offer snapshots
- payment instructions/allocations
- source quotation/challan/order where applicable
- expected version when converting/editing a draft

Transaction sequence:
1. Authenticate and authorize `sales.create` or `purchase.create`.
2. Reserve idempotency key.
3. Lock and increment document-number sequence.
4. Validate all referenced party/items/batches/godowns belong to active shop.
5. Recalculate amounts and tax on server; never trust client totals.
6. Lock relevant stock balance rows in deterministic item/godown/batch order.
7. Enforce stock policy and permission for any override.
8. Insert invoice header, lines and charges with immutable snapshots.
9. Insert stock movements and update stock-balance projection.
10. Insert payment records and allocations, if provided.
11. Insert party ledger, loyalty and offer redemption entries.
12. Update source challan/quotation/restaurant order state as required.
13. Insert audit event and idempotent response.
14. Commit.

Purchase posting reverses the inventory direction and uses supplier-ledger semantics. Returns use explicit return document types and compensating stock/party entries. Do not infer the direction from a free-form string.

## 4. Payment receipt / payment made

Proposed commands:
- `POST /api/v2/shops/{shopId}/payments/received`
- `POST /api/v2/shops/{shopId}/payments/made`

Within one transaction:
1. Authorize payment capability.
2. Reserve idempotency key.
3. Lock target invoices in stable ID order.
4. Validate party and direction match invoice/document type.
5. Validate aggregate allocations do not exceed payment amount or permitted outstanding amount.
6. Insert payment and allocations.
7. Insert party ledger entry.
8. Recalculate invoice paid/remaining/status from allocations.
9. Audit and persist response.
10. Commit.

Unallocated advances remain as party credit/debit according to the approved sign convention. The API must not silently discard an overpayment remainder.

## 5. Stock transfer

Proposed command: `POST /api/v2/shops/{shopId}/stock-transfers/{id}/post`

Within one transaction:
- Lock transfer header and source/destination stock rows.
- Validate transfer is draft and source differs from destination.
- Validate sufficient source stock and batch ownership.
- Insert paired `transfer_out` and `transfer_in` movements for each line.
- Update both stock-balance projections.
- Mark transfer completed and write audit/idempotency response.

Cancellation of a completed transfer creates exact reverse movements and cannot edit or delete the original movements.

## 6. Delivery challan

- Draft create/edit does not affect stock.
- Dispatch posts stock movements once and changes status.
- Retry of dispatch returns the original result through idempotency.
- Conversion to invoice locks the challan, creates the invoice, links both documents and updates conversion status atomically.
- Cancellation of a dispatched challan must reverse its stock movements and record a reason.
- The service must prevent duplicate conversion and prevent dispatch after cancellation.

## 7. Restaurant open-order save and checkout

### Save / add items

Proposed command: `PUT /api/v2/shops/{shopId}/restaurant/tables/{tableId}/order`

Input includes:
- `expectedVersion`
- stable order ID when updating an existing order
- full current order lines, modifiers/portion snapshots, charges and notes
- optional customer and order-type snapshots

Within one transaction:
1. Lock table and active order.
2. Verify table/order relationship and expected version.
3. If stale, return `409 ORDER_VERSION_CONFLICT` with the current server version; do not overwrite.
4. Upsert order header, lines and charges.
5. Increment version and update table occupancy metadata.
6. Audit and persist response.
7. Commit.

The current UI sends a full snapshot, not a delta. The first cloud API should preserve that contract while using a version check; a delta API can be a later optimization.

### Checkout

Proposed command: `POST /api/v2/shops/{shopId}/restaurant/orders/{orderId}/checkout`

One atomic transaction:
- Lock order and table.
- Verify order is open/submitted and expected version matches.
- Recalculate all lines, modifiers, charges and totals on server.
- Create invoice and line snapshots.
- Post any stock/recipe movements and party/payment ledger entries.
- Link invoice to order, mark order billed and release/transition table.
- Store idempotent response and audit event.
- Commit.

This replaces the current two-request pattern (invoice save followed by table clear). If invoice posting fails, the table remains occupied and the saved order remains intact. If the client retries after a timeout, the same invoice response is replayed.

## 8. Liquor shop commands

### Purchase inward

- Validate shop is in `wine_shop` mode and user has liquor purchase permission.
- Validate item has an active liquor profile and bottle/case conversion is valid.
- Capture supplier reference, invoice snapshot, case quantity, loose bottles and bottles-per-case snapshot.
- Allocate freight/hamali/other landed costs using the chosen allocation method.
- Post bottle-unit stock movements and stock balances atomically.
- Preserve original rate and allocation snapshots for audit.

### Counter sale

- Use a single server-calculated sale command for item, bottle quantity, price and payment split.
- Lock stock rows, reject insufficient stock unless an approved override applies.
- Post sale movement and payment/ledger records atomically.
- Prevent the counter-sale path from bypassing normal stock ledger controls.
- If linked to a tax invoice, create/link that invoice in the same transaction.

### Daily close

- Lock the business-date/shift closing record.
- Derive expected opening, receipts, wholesale sales, counter sales, returns, breakage and adjustments from posted source records.
- Store physical count and variance snapshots.
- Finalize only with permission and required reason/approval.
- Reopening/reversing a finalized close requires an explicit audited correction workflow.

Regulatory tax/excise computation remains a separate jurisdiction-reviewed module; this contract does not define tax rates.

## 9. Repository boundary and local compatibility

Introduce interfaces such as:
- `IInvoiceRepository`
- `IPartyRepository`
- `IInventoryRepository`
- `IPaymentRepository`
- `IRestaurantOrderRepository`
- `ILiquorRepository`
- `IUnitOfWork`

Adapters:
- Existing JSON adapter preserves current local Electron behavior during the transition.
- PostgreSQL adapter implements tenant/shop-scoped queries and transactions.
- Domain services depend on interfaces, not on JSON file access or SQL client details.

Do not run uncontrolled dual writes to JSON and PostgreSQL. Migration cutover must be explicit per shop with backup, import, reconciliation and rollback plan.

## 10. Required service-level tests

- Invoice posting succeeds with correct stock, party, payment and ledger effects.
- Any failure during posting rolls back all invoice, stock and ledger changes.
- Duplicate idempotency retry creates exactly one invoice and returns the original response.
- Same key with a different request hash returns conflict.
- Concurrent stock sales cannot oversell or lose updates.
- Concurrent sequence allocation produces unique numbers.
- Payment allocation cannot exceed payment/outstanding limits.
- Challan dispatch and conversion are idempotent and reversible.
- Restaurant save/reopen/add/restart/checkout preserves all prior unpaid lines.
- Stale restaurant version is rejected without overwriting newer order state.
- Two checkout retries produce one invoice and one set of stock movements.
- Liquor inward, counter sale, return, breakage and daily close reconcile to stock and cash.
- Local JSON mode regression suite remains green for non-cloud installations.

## 11. Not implemented

This document defines the target behavior only. No routes, repository interfaces, SQL procedures, RLS policies, UI changes, cloud database or live migration have been created.


## 12. Current implementation boundary

A first read-only shop profile API now exists at GET /api/v2/tenants/:tenantId/shops/:shopId/profile. It uses the verified session middleware, withAuthorizedShopTransaction, shop.profile.read and RLS-scoped business_profiles access. The endpoint is integration-tested on PostgreSQL 15 and 16.

No business write repositories or transactional posting services have been implemented yet. The invoice, payment, stock, challan, restaurant and liquor contracts above remain design requirements, not live endpoints.


The shop profile PATCH endpoint demonstrates the required write pattern: same-transaction tenant/shop membership and capability validation, idempotency reservation/replay, row lock, upsert, audit snapshot and stored response. PostgreSQL 15/16 HTTP integration verifies cashier denial, shop_owner success, same-key replay and different-payload conflict. This is not yet a generalized domain repository or unit-of-work abstraction.


The first party master APIs now demonstrate the same transaction pattern:
- Scoped party search runs under party.read and RLS.
- Party creation requires party.manage, CSRF and Idempotency-Key; it creates the party, audit event and idempotent response atomically.
- Opening balance is not accepted on party creation because it must post a corresponding party-ledger entry in the same transaction.
PostgreSQL 15/16 integration covers role denial, creation, audit, replay, conflicting key reuse and search. This does not implement invoice/payment ledger posting or party balance mutation.



## Catalog and stock ledger implementation notes

The first cloud catalog/stock endpoints are implemented as an initial vertical slice:
- Item creation and optional barcode registration commit together with an audit event and idempotent response.
- Barcode values are unique per tenant/shop; a partial unique index allows only one primary barcode per item.
- Each shop has at most one default godown, enforced by a partial unique index.
- Stock adjustment first ensures a balance projection row exists, then conditionally updates the balance only if the resulting quantity is non-negative. The stock movement, audit event and idempotent response are written in the same transaction.
- Stock movements are append-only for the runtime role (SELECT/INSERT only). Corrections must be represented by compensating/reversal movements, not row mutation.
- Opening stock can be posted once per item/godown/batch. Repeated requests with the same idempotency key replay the original result.
- These manual adjustment endpoints are not a substitute for invoice posting. Purchase, sale, returns, transfers, batch receipts and their stock effects remain future transactional services.
