# Phase 2 — Runtime API and Persistence Workflow Audit

**Branch inspected:** `main`  
**Source:** `server.ts` at blob `8ec328857ef53de76028257ae24558ac5d9aff23` (4,900 lines)  
**Purpose:** record current runtime persistence behavior before designing repository/service boundaries.  
**Status:** source inspection only; no application code was changed or executed.

## 1. Persistence baseline

- `readDb()` reads and parses the complete local `data/db.json` file, then normalizes the state.
- If the database file is missing, it writes the initial full DatabaseState plus a default admin user.
- On read failure it returns an initial in-memory state with a default admin account.
- `writeDb(data)` serializes and rewrites the entire JSON file.
- `writeDb` catches/logs filesystem errors but does not propagate failure to the route handler. A route can therefore continue to return a success response even when the persistence write failed.
- Writes schedule an automatic backup after a debounce; the backup is not a database transaction and must not be treated as a commit guarantee.
- There is no row-level persistence or transaction boundary in this design. Concurrent requests can read the same old full-state snapshot and overwrite each other's changes.

**Cloud migration consequence:** replace whole-state writes with explicit transactional use cases. Do not implement a thin PostgreSQL adapter that simply loads and rewrites the entire DatabaseState.

## 2. Route-to-collection inventory

| Route group | Current source collection(s) | Current behavior / migration concern |
|---|---|---|
| `/api/auth/*`, `/api/users*` | `users` | Login, registration, update, list, create, edit and delete are tied to local user records. Identity and permissions must be redesigned before exposing cloud access. |
| `/api/install-status`, `/api/install/setup` | `installStatus`, `business`, `tables` and initial state | Setup is currently a local installation workflow. It must become tenant/shop onboarding and must not let a request silently switch a shop's business mode. |
| `/api/db`, `/api/db/backup`, `/api/db/restore`, `/api/db/reset*`, `/api/backups/*` | Full DatabaseState | Whole-database read/export/restore/reset operations are high privilege. They must not be exposed as ordinary shop APIs. |
| `/api/business`, `/api/settings` | `business` | Profile and settings are read/updated as part of the global state. In cloud they must be scoped by tenant and shop, with secrets separated. |
| `/api/items*` | `items` | Item writes currently update the item array. Inventory fields are embedded in item records; cloud version must split catalog, barcode, batch and stock ledger responsibilities. |
| `/api/parties*`, `/api/parties/:id/loyalty-adjust` | `parties` | Party and loyalty balances are mutated directly. Need immutable ledger entries plus transactional projection updates. |
| `/api/tables*` | `tables` | Main branch table endpoints persist table metadata/status and summary fields; the inspected routes do not persist durable order header/line records. |
| `/api/offers*` | `offers` | Offer definitions are stored in an array; invoice application needs an immutable applied-offer snapshot. |
| `/api/invoices*` | `invoices`, `items`, `parties`, `challans`, `quotations` | One route performs invoice edit reversal, stock mutation, party-balance mutation, loyalty mutation, challan/quotation conversion and invoice save. These must be decomposed into one atomic posting service. |
| `/api/godowns*` | `godowns` | Warehouse master CRUD; must be shop-scoped and protected against deletion while referenced by stock. |
| `/api/stock-transfers*` | `stockTransfers`, `items` | Creates and reverses godown stock changes by mutating embedded `godownStock`; needs paired immutable stock movements and a transaction. |
| `/api/challans*` | `challans`, `items` | Challan create/edit/cancel/delete changes stock directly. Conversion to invoice changes challan status in invoice route. Must prevent duplicate posting and preserve source links. |
| `/api/quotations*` | `quotations` | CRUD/status/conversion links; status change and invoice conversion need consistency and idempotency. |
| `/api/transactions*` | `transactions` | Miscellaneous income/expense entries; should be shop-scoped and auditable. |
| `/api/migration/import-data` | `items`, `parties` | Current import uses name/barcode and name/phone/GSTIN matching, mutates existing rows and runs an automatic backup. This is not a dry-run or safe idempotent cloud migration strategy. |
| `/api/munimji/process` | items, parties, transactions, quotations, challans, invoices, offers | AI action flow can touch multiple business collections and write the complete state. Cloud actions require explicit authorization, validated command schemas, and transactional services. |
| `/api/reports/*` | Reads and in one route writes report status | Reports should query shop-scoped posted data; email configuration/credentials must be isolated from general settings. |

## 3. Specific workflow findings

### 3.1 Invoice create/edit/delete

The current `POST /api/invoices` route:

1. Reads the complete database state.
2. If editing, finds the old invoice and reverses its stock changes (except challan-derived invoices).
3. Reverses old party balance and loyalty effects.
4. Removes the old invoice from the array.
5. Assigns an ID if missing.
6. Applies new stock effects; may auto-create an item if a line item is not found.
7. If challan-derived, marks the challan converted and stores invoice references.
8. If quotation-derived, marks the quotation converted and stores invoice references.
9. Applies party balance changes, loyalty point redemption/earning and cashback side effects.
10. Appends invoice and rewrites the entire JSON file.

The delete route reverses stock, party balance and some loyalty effects, restores challan/quotation status, removes the invoice and rewrites the file.

**Migration requirement:** create an invoice posting service that uses one PostgreSQL transaction for invoice header/lines, stock movements, payment allocations, party ledger, loyalty ledger, source-document conversion and idempotency record. Corrections should use reversal/credit-note semantics rather than physically deleting posted financial history. Existing edit/delete behavior must be preserved through an explicit compatibility policy and regression tests.

**Risk to verify:** invoice stock handling uses `Math.max(0, ...)` for sale deductions, which can conceal insufficient stock by clamping at zero. Do not copy this behavior into a ledger model without a product decision and reconciliation tests.

### 3.2 Restaurant tables in main

The inspected main routes:

- `POST /api/tables` replaces the table collection from the submitted array.
- `POST /api/tables/item` creates/updates one table's ID, number, section, capacity, status, currentOrderId, currentOrderTotal and runningItemsSummary.
- `POST /api/tables/seed` adds preset tables.
- `DELETE /api/tables/:id` removes a table.

The main-branch `RestaurantTable` interface does not include an order-line collection. These routes alone cannot restore a complete saved cart. This is consistent with treating durable order header and order lines as separate tables, but the pre-production implementation must be inspected independently before choosing migration compatibility rules.

**Required test:** table order must survive navigation and process restart; reopening must load saved order lines from the server; adding more lines must update the same order with version checking; checkout must convert the order once and create one invoice.

### 3.3 Stock transfer

The current route:
- Checks source and destination godown IDs differ and that at least one line exists.
- Creates a completed voucher and adjusts `item.godownStock`.
- Source stock is clamped at zero rather than rejecting a transfer larger than available stock.
- Cancellation restores source and subtracts from destination, with destination again clamped at zero.
- The voucher is retained with status cancelled.

**Migration requirement:** validate source availability under row locks, write transfer header/lines and paired negative/positive stock movements in one transaction. Never allow a cancellation to create stock from a negative destination balance; post explicit reversal movements and audit the action.

### 3.4 Delivery challan

The current route:
- Editing a challan first restores old pending/active stock and removes the previous challan record.
- Saving a non-cancelled challan deducts stock.
- Challans do not change party balances until converted to an invoice.
- Cancellation restores stock unless already cancelled; converted challans cannot be cancelled directly.
- Deletion restores stock only for pending challans; converted challans cannot be deleted.

**Migration requirement:** challan posting/cancellation and invoice conversion must be idempotent and transactional. Use a durable document status transition plus stock movement source references to prevent duplicate deductions/restorations.

### 3.5 Data import

The current import:
- Takes an automatic backup before import.
- Matches items by case-insensitive name or overlapping barcode.
- Matches parties by name, phone or GSTIN.
- Updates selected existing fields and inserts new rows with generated string IDs.
- Returns aggregate added/updated counts only.

**Migration requirement:** create a new dry-run importer with explicit source-to-target mapping, duplicate/conflict report, stable legacy ID mapping, per-row errors, resumable batches and reconciliation totals. Do not reuse the current name-based merge as the cloud migration engine.

## 4. Architectural changes required before implementation

1. **Identity boundary:** authenticate users and resolve active tenant/shop membership before any data query. Never accept tenant/shop IDs from request body as authorization proof.
2. **Repository layer:** define typed repositories for items, parties, invoices, stock, orders, documents and settings. Do not expose `readDb()/writeDb()` equivalents to cloud route handlers.
3. **Use-case services:** invoice posting, purchase posting, challan posting/conversion, stock transfer, table-order save/checkout and liquor close must own transaction boundaries.
4. **Append-only ledgers:** stock, party account and loyalty history should be append-only; maintain derived balances with safe locking and reconciliation.
5. **Idempotency:** all money/stock-affecting commands must accept an idempotency key and reject same key with a different request hash.
6. **Audit:** record actor, tenant, shop, action, entity, request ID and reason for privileged changes.
7. **Compatibility:** keep local Electron mode working through a separate local repository implementation or adapter; do not require a cloud connection for existing offline/local installs.
8. **Response shaping:** replace `GET /api/db` full-state responses with authorized, paginated, module-specific endpoints. Backup/restore should be owner-only administrative operations.
9. **Concurrency:** use row locks or optimistic version columns for stock, invoice numbers and restaurant orders.
10. **Error handling:** failed database writes must return an error; never send success after a persistence failure.

## 5. Open checks before schema revision

- Inspect all client call sites and payloads for invoice edit/delete, challan conversion, stock transfer, party balance and restaurant table operations.
- Inspect pre-production table-order implementation separately; it is not represented by this main-branch route audit.
- Inspect the actual `normalizeDatabaseState` behavior and sanitized `db.json` fixtures, if available.
- Confirm whether the UI intentionally permits negative stock, and whether current users rely on auto-created invoice items.
- Define posted-vs-draft states and deletion/reversal policy for every financial document.
- Define how offline local mode and cloud mode coexist without silent divergence.

## 6. Safety boundary

This audit is based on static source inspection of the stated `main` snapshot. No route was executed, no automated tests were run, no live data was accessed, and no app code, database, cloud project, `main`, `pre-production`, installer or release was changed.
