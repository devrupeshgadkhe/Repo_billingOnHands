# Phase 2 — Restaurant Pre-production Compatibility Audit

**Branches compared:** `main` and `pre-production`  
**Files inspected:** `server.ts` from both branch snapshots.  
**Purpose:** determine the real shape of the currently implemented restaurant running bill before normalizing it into PostgreSQL tables.  
**Status:** static source inspection only; no tests or routes executed.

## 1. Branch behavior difference

### Main snapshot

The `RestaurantTable` type and main `/api/tables*` routes persist:
- table ID, number, section, capacity and status
- current order ID
- current order total
- running item summary

The main table API sanitization does not persist `currentOrderItems`, `currentOrderDraft`, extra charges, notes or update timestamp. It therefore does not contain enough durable data in this path to reconstruct a complete active cart.

### Pre-production snapshot

The pre-production normalizer and table APIs additionally preserve:
- `currentOrderInvoiceNumber`
- `currentOrderDraft` (object snapshot with invoice/date/customer/billing/order/payment fields)
- `currentOrderItems[]` (item ID/name, HSN, unit, quantity, custom price, discount, discount type, GST rate, portion label)
- `currentOrderExtraCharges[]`
- `currentOrderNotes`
- `currentOrderUpdatedAt`

The pre-production single-table update route also:
- merges an accidentally empty incoming item snapshot with the existing active occupied order when the order ID is unchanged;
- preserves total, summary, charges, notes, invoice number, draft and update timestamp in that stale-payload case;
- reads the table back after `writeDb` and compares persisted items, charges, draft, total, notes, invoice number and update timestamp before returning success.

This verification is useful protection against the existing JSON write helper swallowing a filesystem error. It is not a substitute for a database transaction or concurrent-write protection.

## 2. Pre-production order lifecycle inspected

The `/api/munimji/process` action handler includes these restaurant actions:

### Save/add to table

- Resolves a table by table ID or normalized table number.
- Requires at least one incoming item.
- Starts from existing `currentOrderItems`.
- Resolves item/catalog details and price, then merges matching item + portion lines by increasing quantity.
- Calculates order line totals and extra charges.
- Sets table occupied, retains/creates order ID and invoice number, stores items, total, running summary, notes, updated timestamp and draft metadata.
- Returns a result that is later persisted through the full JSON state write.

### Checkout/settle table

- Loads the saved `currentOrderItems` from the table and rejects an empty order.
- Builds invoice item snapshots and totals, applies the tracked-item stock deduction, creates a sale invoice, and updates customer balance for unpaid named-customer bills.
- Clears the active order fields and changes table status to `cleaning`.
- The handler writes the resulting full state.

### Clear/free table

The table status action clears active order ID, invoice number, draft, total, summary, item lines, extra charges, notes and update timestamp when a table is marked available or cleaning.

## 3. Important design conclusion

Pre-production does **not** yet store restaurant orders in separate normalized `restaurant_orders` and `restaurant_order_lines` tables. It stores the full running-order snapshot embedded inside each `RestaurantTable` JSON record.

For migration, treat that embedded snapshot as the source record and transform it as follows:

| Pre-production field | Proposed cloud destination |
|---|---|
| table identity/number/section/capacity/status | `restaurant_tables` |
| `currentOrderId` | `restaurant_orders.legacy_order_id` (or explicit legacy mapping) |
| `currentOrderInvoiceNumber` | `restaurant_orders.order_number` or separate draft invoice-number snapshot; do not assume it is a posted invoice number |
| `currentOrderDraft` | Explicit typed order fields plus a versioned `draft_snapshot` JSONB during compatibility period |
| `currentOrderItems[]` | `restaurant_order_lines`, retaining item/name/HSN/unit/qty/price/discount/tax/portion snapshots |
| `currentOrderExtraCharges[]` | `restaurant_order_charges` (new table recommended) |
| `currentOrderNotes` | `restaurant_orders.notes` |
| `currentOrderTotal` | Recalculated projection; compare with saved value and report mismatch |
| `runningItemsSummary` | Derived display projection; do not use as financial source |
| `currentOrderUpdatedAt` | `restaurant_orders.updated_at` / imported legacy timestamp |

Keep an explicit legacy source ID and a migration mapping so the import can be rerun without duplicating orders.

## 4. Gaps and risks that still need tests

1. The pre-production save/checkout actions are inside a very large Munimji process handler; inspect frontend action payloads and all code paths that call it before defining the stable API contract.
2. Save-to-table and checkout currently mutate the same whole JSON state. No row lock or optimistic version check prevents two terminals from overwriting each other's table order.
3. The checkout path shown updates stock and appends an invoice directly. It does not call the normal `POST /api/invoices` handler, so the two invoice paths may diverge in party ledger, loyalty, cashback, promotion, challan/quotation and other side effects. Compare exact behavior before unifying them.
4. Checkout payment handling currently normalizes payment type to cash/bank/unpaid; mixed/split tender is not represented in this route's shown invoice construction.
5. Current order line normalization permits zero quantity and uses numeric coercion defaults. Cloud posting must validate positive quantities and reject malformed prices/tax values.
6. Table clear/free actions can clear a running order snapshot. Cloud implementation must require a safe state transition and must not discard unbilled order lines accidentally.
7. The route's saved-order verification is a JSON read-after-write comparison, not an atomicity guarantee.

## 5. Required regression matrix before any restaurant cutover

- Save one item to a new table; navigate away; reopen; verify line, price, quantity and total.
- Add a second item; reopen; verify first and second items remain.
- Add the same item/portion again; verify quantity aggregation and totals.
- Add a different portion (Half/Full); verify separate line.
- Add extra charges and notes; navigate/reopen; verify they remain.
- Close/restart the application; reopen; verify all active table orders.
- Checkout once; verify one invoice, correct stock movement, party/payment effects and table cleaning state.
- Retry the same checkout request; verify no duplicate invoice or stock deduction.
- Attempt two simultaneous updates; verify conflict handling instead of lost update.
- Attempt to clear/delete an occupied table; verify the active bill is protected.
- Test a restaurant shop and at least one non-restaurant shop to ensure vertical isolation.

## 6. Safety boundary

No changes were made to either branch. This document does not assert that the beta flow passes functional tests; it records the implementation observed in source. The restaurant E2E suite still needs to be run and wired into CI before migration or release.
