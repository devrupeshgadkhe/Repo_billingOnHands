# Phase 2 — Frontend API Contract and Restaurant POS Audit

**Branch inspected:** `pre-production`  
**Files inspected:** `src/App.tsx`, `src/components/InvoicingView.tsx`, `src/components/TablesView.tsx`, `src/types.ts`  
**Purpose:** connect server-side behavior to the actual client payloads and identify the minimum cloud API contract.  
**Status:** static inspection only; no app execution or tests.

## 1. Existing frontend persistence contract

### Table metadata and running order

The frontend calls:

- `POST /api/tables/item` from `App.tsx` with a complete `RestaurantTable` object.
- `POST /api/tables/seed` to create sample tables.
- `DELETE /api/tables/:id` to delete a table.
- `GET /api/db` with `cache: no-store` when opening a table from the floor view or Munimji, then finds the table by ID in the returned complete DatabaseState.

The single-table save handler checks `res.ok`, parses the response, throws on error, synchronizes the active POS table from the returned `data.table`, then refreshes the full database state.

### Exact active order snapshot built by the POS

`InvoicingView.persistCurrentOrderToTable()` sends the complete current cart using the table endpoint. The payload contains:

- Table metadata and occupied status.
- Stable `currentOrderId` and `currentOrderInvoiceNumber`.
- `currentOrderDraft`: invoice number/date, selected party ID, party search/name/GSTIN snapshots, notes, payment type, paid amount, cash tendered, custom-paid-amount flag, billing mode, transaction type, original invoice number, source challan/quotation IDs and numbers, order type.
- `currentOrderItems[]`: complete line snapshots from computed invoice lines, enriched with item name, HSN and unit.
- `currentOrderTotal`, `runningItemsSummary`, `currentOrderExtraCharges[]`, `currentOrderNotes`, `currentOrderUpdatedAt`.

The client intentionally **replaces** the table's saved snapshot with the current complete cart on each save; it does not send a delta/additive command. This is important: a cloud endpoint must implement versioned full-snapshot replacement, not append all submitted lines again.

### Restore

When a table is selected, the POS restores:
- invoice number and date;
- transaction and billing mode;
- party identity/display snapshot;
- payment settings and amount fields;
- source challan/quotation references;
- order type;
- saved line snapshots, with compatibility for older line keys such as `qty`, `count`, `name`, `title`, `price` and `rate`.

This confirms that order lines and draft metadata are operational data, not merely table-card display summaries.

### Checkout

The normal POS invoice submit path builds a full `Invoice` object and calls the App-level `onSaveInvoice` callback. It includes:
- invoice header and party snapshots;
- item line snapshots and tax totals;
- extra charges;
- scheme discount/type, cashback and points earned;
- payment type, paid amount and remaining amount;
- notes and source challan/quotation references;
- restaurant table ID/number and order type.

After invoice save succeeds, it separately calls `onSaveTable` to clear the active order and set the table to `cleaning`. This is currently **two separate HTTP operations**, not one atomic checkout. A failure between invoice posting and table clearing can leave an invoice posted while the table still appears occupied. The cloud API should expose a single transactional checkout command that posts the invoice and closes the order together.

### Opening a table

The floor view and Munimji open-table callbacks refresh `GET /api/db` and select the latest table snapshot. This relies on a broad full-state endpoint. Replace it with an authorized `GET /api/shops/:shopId/restaurant/tables/:tableId` (or equivalent shop-context endpoint) returning the table plus its active order and lines.

## 2. Required cloud API contract (proposed, not implemented)

All endpoints below assume authentication middleware resolves tenant and shop membership. Tenant/shop scope must not be trusted from request body.

| Use case | Proposed endpoint | Semantics |
|---|---|---|
| List floor tables | `GET /api/shops/:shopId/restaurant/tables` | Return table metadata and compact active-order summary. |
| Open table | `GET /api/shops/:shopId/restaurant/tables/:tableId` | Return table, active order, complete lines, charges and draft metadata. |
| Create/update table | `PUT /api/shops/:shopId/restaurant/tables/:tableId` | Update table master only; must not overwrite order lines. |
| Save running cart | `PUT /api/shops/:shopId/restaurant/orders/:orderId` | Full-snapshot replace with `expectedVersion` and idempotency key; return new version. |
| Start table order | `POST /api/shops/:shopId/restaurant/tables/:tableId/orders` | Create one active order; enforce one active order per table. |
| Checkout | `POST /api/shops/:shopId/restaurant/orders/:orderId/checkout` | One transaction: lock order/table, verify version, create invoice/payment/stock/ledger postings, mark order checked out, set table cleaning. |
| Cancel/clear order | `POST /api/shops/:shopId/restaurant/orders/:orderId/cancel` | Explicit reason and permission; never silently clear a non-empty active bill. |

The eventual URL scheme may change when the shared API routing convention is designed. The semantics and atomicity requirements should remain.

## 3. Proposed restaurant order persistence model

- `restaurant_tables`: shop-scoped table master, unique table number per shop/section policy, status and version.
- `restaurant_orders`: shop/table, stable legacy order ID, order number, status (open/checkout_pending/checked_out/cancelled), order type, invoice/customer/billing/payment draft snapshot, notes, version, opened/updated/closed timestamps, totals as projections.
- `restaurant_order_lines`: immutable-on-save item and pricing/tax snapshots, quantity, discount, portion, modifiers and kitchen status.
- `restaurant_order_charges`: extra charge title/amount/tax/payer snapshots.
- `restaurant_order_events`: optional but recommended audit history for opened, cart replaced, KOT sent, checkout requested, checked out, cancelled.
- Unique partial constraint: at most one active order per table. Checkout and order mutation must lock the order row and table row.
- A posted invoice must have a unique source order reference so retrying checkout cannot create a second invoice.

## 4. Cross-branch compatibility warning

The current pre-production flow has both:
1. a table-order save action inside the Munimji process handler; and
2. the normal POS full-snapshot save via `POST /api/tables/item`.

Checkout also has two paths:
- normal POS invoice submit followed by a separate table clear/save;
- Munimji `SETTLE_TABLE_BILL/CHECKOUT_TABLE` branch, which builds and appends an invoice directly.

These paths are not yet proven equivalent. Before unifying them, create fixtures that compare resulting invoice, stock, party, payment, promotion, loyalty and table state. Cloud implementation should converge on one checkout use case.

## 5. Key implementation decisions now grounded by source

1. Preserve full order-line snapshots and all current draft fields during migration.
2. Add a dedicated order-charges table; the initial SQL draft does not currently include one.
3. Add order `version` and expected-version checks to prevent stale terminal writes.
4. Checkout must be one transaction, unlike the current two-call POS flow.
5. Keep table master updates separate from order/cart updates so a table editor cannot accidentally erase the running bill.
6. Use source-order uniqueness and idempotency to prevent duplicate invoices on retry.
7. Replace broad `GET /api/db` table refresh with a scoped table/order endpoint.
8. Preserve local Electron behavior during transition; do not switch all modules to cloud at once.

## 6. Tests still required

- Run existing restaurant tests and inspect their coverage.
- Add browser/E2E tests for save, reopen, add, reopen, checkout and retry.
- Verify checkout side effects against normal invoice posting.
- Verify optimistic concurrency with two simultaneous clients.
- Verify table editing, bulk table save and delete cannot erase an active bill.
- Test restaurant and non-restaurant business modes to ensure route scoping prevents cross-module regressions.

## 7. Safety boundary

No app source was changed. No test/build was run. No SQL was executed. No cloud database, tenant, shop or user was created. `main` and `pre-production` were not modified.


## 7. Cloud implementation status note

The cloud-only API now exposes:
- GET /api/v2/tenants/:tenantId/shops/:shopId/profile
- PATCH /api/v2/tenants/:tenantId/shops/:shopId/profile

The read route returns a safe profile DTO. The patch route is restricted by shop.profile.manage, requires an idempotency key, and commits the profile update, audit snapshot and replay response in one PostgreSQL transaction. Both are covered by disposable PostgreSQL 15/16 HTTP integration tests.

The existing frontend is not yet wired to these cloud routes. Local server.ts, JSON persistence and Electron behavior remain unchanged.


The cloud-only API now also exposes scoped party search and create routes. The current frontend has not been switched to these routes; local API and JSON persistence remain unchanged. Party creation deliberately omits opening balance until ledger posting is implemented.



The cloud-only API now exposes item search/create, exact barcode lookup, additional barcode registration, godown list/create, stock balance search, stock movement history and manual stock adjustments. These endpoints are not wired into the React frontend yet; local API/JSON and Electron flows remain unchanged. The frontend contract must preserve the Idempotency-Key and CSRF headers for all unsafe writes.
