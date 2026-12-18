# Phase 2 — PostgreSQL Database Architecture & Schema Design

Status: Design draft for review; **not deployed**  
Date: 2026-12-03  
Source baseline: `main` `524a91b1bbc847f72650b6d27c8a0ef39640c6b0`  
Current model inspected: `src/types.ts` — `DatabaseState`

## 1. Scope and safety boundary

This phase defines the relational model and migration contract only.

- No Neon/Supabase/other cloud project has been created.
- No database, table, user, credential, secret or paid service has been created.
- No SQL has been executed against a live database.
- No app source, main, pre-production, installer or customer data has been changed.
- The companion SQL file is a **draft migration artifact** for review and isolated testing later. It is not evidence of a successful live migration.

Provider choice remains Neon PostgreSQL Free for an initial development/pilot evaluation, subject to checking current quotas, sleeping/compute behavior, connection limits, backups and terms immediately before setup. Do not promise production capacity or permanent free usage.

## 2. Product and tenancy model

One product supports multiple independent tenants and multiple shops per tenant.

```
Tenant (business account / organization)
 ├── Tenant Members (users and tenant roles)
 └── Shops
      ├── Shop Members (shop-specific roles and permissions)
      ├── Business Profile / Settings
      ├── Catalog / Parties / Godowns
      ├── Sales / Purchases / Payments / Ledgers
      ├── Stock Ledger / Batches / Transfers
      └── Mode-specific modules
           ├── Restaurant tables, orders, KOT
           └── Liquor product packs, wholesale, counter sales, daily close
```

### Rules

1. Tenant is the top-level data ownership boundary. A user may belong to more than one tenant in a future release.
2. A tenant may own many shops.
3. Every operational record belongs to exactly one tenant and one shop.
4. Business mode belongs to the shop, not the user's account, device or global installation.
5. A shop can have only one active business mode at a time. Switching mode is an audited owner-only operation with a compatibility check; it must not erase module data.
6. User identity is separate from tenant membership and shop membership.
7. Tenant owner/admin roles do not remove the need for shop-level permission checks.
8. Database credentials remain server-only. The React/Electron renderer must never connect directly to PostgreSQL.
9. Tenant/shop IDs must be derived from the authenticated server-side session, not trusted from request body/query parameters.
10. Every repository query and mutation must include tenant and shop scope. Composite foreign keys in the schema prevent cross-shop references.

## 3. Proposed schema modules

| Module | Tables | Purpose |
|---|---|---|
| Identity | `app_users`, `tenants`, `tenant_memberships`, `shops`, `shop_memberships` | Identity, tenant/shop membership and access scope |
| Shop config | `business_profiles`, `shop_settings` | Legal/business profile and per-shop configuration |
| Master data | `parties`, `items`, `item_barcodes`, `item_batches`, `godowns` | Customer/supplier, products, identifiers, batches and warehouses |
| Inventory | `stock_balances`, `stock_movements` | Current quantity projection and immutable movement ledger |
| Sales/purchase | `invoices`, `invoice_lines`, `invoice_charges`, `payments`, `payment_allocations` | Sales, purchase, returns, line snapshots, charges and settlement |
| Other business | `quotations`, `quotation_lines`, `delivery_challans`, `challan_lines`, `misc_transactions` | Existing general modules |
| Warehouse | `stock_transfers`, `stock_transfer_lines` | Inter-godown movement |
| Restaurant | `restaurant_tables`, `restaurant_orders`, `restaurant_order_lines` | Persistent open table orders and KOT workflow |
| Liquor | `liquor_item_profiles`, `liquor_rate_cards`, `liquor_rate_card_lines`, `liquor_purchase_receipts`, `liquor_purchase_lines`, `liquor_counter_sales`, `liquor_counter_sale_lines`, `liquor_daily_closings`, `liquor_daily_closing_lines` | Pack conversion, wholesale pricing, inward, counter sale and closing |
| Governance | `audit_logs`, `idempotency_keys` | Traceability and safe retry |

## 4. Core data decisions

### IDs and money

- Use UUID primary keys for new records; keep legacy string IDs in a dedicated `legacy_id` column during import.
- Use `NUMERIC(18,2)` for monetary amounts and `NUMERIC(18,3)` for quantities/weights. Never use floating-point for persisted money.
- Store currency code per shop (default INR), timezone per shop (default Asia/Kolkata), and timestamps as `TIMESTAMPTZ`.
- Store business dates as `DATE`; do not derive historical business date from the server's UTC date.
- Invoice numbers and document numbers are unique within a shop and document type, not globally.
- Preserve item/customer name, HSN/tax and rate snapshots on document lines so historic documents do not change when master data changes.

### Inventory ledger

- `stock_movements` is the source of truth for stock change.
- `stock_balances` is a transactionally maintained projection for fast display/search.
- Every receipt, sale, purchase return, sale return, transfer, breakage, wastage and adjustment produces a movement.
- Each movement has a source type/id, signed base quantity, unit, optional batch and actor.
- Posting a business document and creating its stock movements must happen in one database transaction.
- A transfer creates a negative movement at the source and positive movement at the destination in the same transaction.
- Do not allow negative stock by default. Any override must require permission, reason and audit event.
- Voids/cancellations must reverse movements; do not delete posted ledger rows.

### Invoices and payments

- One invoice header with separate line and charge tables.
- Support existing invoice types: sale, purchase, sale_return, purchase_return.
- Preserve item/party text snapshots and all tax components from the original document.
- Payments are separate records. A payment can be allocated to one or more invoices; partial payments and advances are supported.
- Invoice paid/remaining values are reconciled from payment allocations, with cached totals updated in the same transaction.
- Use an idempotency key for create/post endpoints to prevent duplicate bills after retry.

### Restaurant open orders — explicit regression requirement

- Open restaurant orders are first-class records, not a transient cart held only in React state.
- Each order is tied to one table and has a status such as open, submitted, billed, cancelled.
- Order lines preserve item/rate/quantity/modifier snapshots.
- Reopening a table loads the server's persisted order header and lines; it must not depend on a short summary string.
- Saving an existing table order updates/reconciles the same open order rather than creating a duplicate.
- Checkout posts the final invoice and stock/recipe effects atomically, then marks the order billed and releases the table.
- Concurrent updates use `version` optimistic locking; stale writes return a conflict instead of silently replacing another device's cart.
- A regression test must cover Save to Table → close view → reopen → add more items → reopen again → checkout; assert every original and newly added line appears exactly once.
- The known main/pre-production history mismatch must be reconciled before copying any existing Restaurant fix. The schema must support the verified pre-production behavior without blindly merging that branch.

## 5. Liquor Shop data model

Liquor is a shop business mode within the same product and shared inventory ledger.

### Product/packaging

- Each sellable brand + size is a distinct item/SKU (for example a specific brand's 180 ml, 375 ml and 750 ml variant).
- `liquor_item_profiles` stores volume in ml, base unit (bottle), bottles per case, optional pack description and product category.
- All inventory quantities are normalized to the base unit (bottles) for liquor SKUs.
- Case purchase/sale is converted to base bottle quantity using the conversion snapshot saved on the transaction line.
- Never assume all cases contain the same number of bottles. Conversion is per SKU/pack and may be effective-dated.
- Historical purchase/sale lines retain the applied pack size and conversion factor even if the product setup later changes.

### Purchase inward and landed cost

- `liquor_purchase_receipts` captures supplier/source, receipt date, supplier reference, document number and posting status.
- `liquor_purchase_lines` captures SKU, case count, loose bottles, conversion factor, received bottles, rate basis, unit rate and line amount.
- Charges are stored individually with charge category and allocation basis. Freight, hamali/loading/unloading and other charges must not be silently combined.
- Tax/TCS components require configurable treatment flags (creditable, non-creditable, withheld/receivable, informational) and source references. Do not hard-code current rates or legal treatment.
- Landed cost is calculated from eligible allocable cost divided by received base quantity. Persist the calculation inputs and final snapshot.
- Posting receipt creates stock movements in the same transaction. Draft receipts do not affect stock.

### Wholesale rate cards

- A rate card belongs to a shop and can optionally target a party/customer.
- Lines are item/size-specific and have a rate basis such as per bottle or per case.
- Selecting a wholesale party can suggest its current effective rate.
- Overrides require permission, reason, actor and audit entry.
- Every posted sale retains the applied rate, rate basis and conversion snapshot.

### Counter sales and daily close

- Counter sales can be recorded as individual lines grouped into a shift/day aggregate without requiring a named customer for every transaction, if legally permitted for the actual licence.
- Each line records SKU, bottle quantity, applied rate, payment mode and total. It posts a bottle-level stock movement.
- A formal invoice can be generated when required/requested and must link to the underlying sale without double-decrementing stock.
- Daily closing stores opening stock, inward, wholesale issues, counter sales, returns, breakage/wastage, adjustments, calculated closing, physical count and variance.
- Finalized closing is immutable. Corrections use a new adjustment/reversal with reason and audit record.
- Daily close reconciliation is computed from movements, not manually typed totals alone.

### Regulatory boundary

This schema does not decide Maharashtra excise compliance, licence conditions, permitted sizes, register formats, tax/TCS rates or whether a particular unbilled counter-sale flow is lawful. These must be confirmed against current official requirements for the actual licence category and reviewed before production. Store compliance rule versions and source evidence when introduced.

## 6. Configuration and JSONB policy

Use relational columns for searchable, reportable, permission-sensitive and financially material data. JSONB is allowed only for bounded configuration or provider-specific metadata, with validation and versioning.

Acceptable examples:
- Thermal print layout settings.
- Scheduled report preferences.
- Shop-specific UI feature settings.
- Historical raw import payload retained for audit (access restricted).

Do not put invoices, invoice lines, stock movements, users, memberships, payment allocations or whole `DatabaseState` documents into one JSONB column as the production data model.

## 7. Security and access model

1. Authenticate the user with a secure server-managed session/token; password hashing and session lifecycle are Phase 3.
2. Resolve tenant membership and shop membership server-side for every request.
3. Use least-privilege roles: tenant owner/admin; shop owner/manager/cashier/stock operator/viewer; feature permissions remain explicit.
4. Enforce tenant/shop filters in the service/repository layer and composite foreign keys in PostgreSQL.
5. Add PostgreSQL Row Level Security as defense-in-depth after the server session-to-database context design is tested. Do not assume RLS alone replaces API authorization.
6. Never return password hashes, API keys, webhook URLs or database credentials.
7. Log sensitive actions (permission changes, stock adjustment, invoice void, rate override, daily close, restore/import) with actor, reason and timestamp.
8. Restrict direct client database access. No PostgreSQL connection string in Vite environment variables or Electron renderer bundle.

## 8. Migration from current JSON DatabaseState

### Mapping

| Current `DatabaseState` property | Proposed destination |
|---|---|
| `business` | `shops` + `business_profiles` + `shop_settings` |
| `items` | `items`, `item_barcodes`, `item_batches`, optional `liquor_item_profiles` |
| `parties` | `parties` |
| `invoices` | `invoices`, `invoice_lines`, `invoice_charges`, `payments`, `payment_allocations` |
| `godowns` | `godowns` |
| `stockTransfers` | `stock_transfers`, `stock_transfer_lines` |
| `offers` | `offers` (schema extension to be designed from full interface) |
| `challans` | `delivery_challans`, `challan_lines` |
| `quotations` | `quotations`, `quotation_lines` |
| `users` | `app_users`, `tenant_memberships`, `shop_memberships`; force password reset/secure credential migration because existing values are plaintext |
| `transactions` | `misc_transactions` |
| `tables` | `restaurant_tables`; active carts/orders migrated into `restaurant_orders` and `restaurant_order_lines` only after source data is inspected |
| `installStatus` | local installation metadata only; not a cloud tenant authority |

### Import process

1. Export an immutable backup from a copied/sanitized local fixture.
2. Parse and validate the source against the exact `DatabaseState` version.
3. Create a new tenant and shop in a staging database.
4. Import masters first, preserving every legacy ID in `legacy_id`.
5. Import batches/godowns and opening stock; reconcile opening quantities to stock ledger.
6. Import parties, documents and payments in dependency order.
7. Import restaurant open orders only after confirming the current legacy shape and mapping.
8. Generate a dry-run report: source count, imported count, skipped rows, duplicate IDs, invalid references and monetary/quantity totals.
9. Compare invoices, balances and item/godown stock totals exactly (within defined quantity precision).
10. Obtain explicit owner approval before activation. Keep the original JSON backup unchanged and recoverable.

No dual-write is allowed until idempotency, conflict handling and reconciliation are implemented. Do not import real customer data in Phase 2.

## 9. Open design decisions before implementation

- Final PostgreSQL provider and current free-tier limits.
- Whether tenant owner can create unlimited shops or shop count is plan-limited.
- User email uniqueness and account recovery policy.
- Multi-currency requirements (default INR; confirm if INR-only initially).
- Invoice numbering policy per shop, financial year and document type.
- Exact offer/loyalty ledger schema after full workflow audit.
- Exact tax component model for liquor, including source-backed treatment.
- Whether liquor counter sales are shift-based, transaction-based or both for the actual business.
- Whether offline desktop sync is a later SQLite outbox phase (recommended) or a limited online-only cloud pilot first.
- Final restaurant order/KOT schema after reconciliation of pre-production code history.

## 10. Phase 2 acceptance gates

- [ ] Owner → tenant → multiple shops model reviewed.
- [ ] Shop-level business mode and permissions reviewed.
- [ ] Every operational table includes tenant/shop ownership.
- [ ] Cross-tenant and cross-shop foreign-key isolation tests designed.
- [ ] Invoice/stock posting transaction boundaries reviewed.
- [ ] Restaurant open-cart persistence and optimistic concurrency tests specified.
- [ ] Liquor case/bottle conversion and historical snapshots specified.
- [ ] Landed-cost allocation and tax/TCS compliance treatment reviewed.
- [ ] Daily closing and immutable adjustment workflow reviewed.
- [ ] Import mapping and reconciliation report format approved.
- [ ] SQL draft tested on an isolated PostgreSQL instance with migrations up/down or documented forward-only policy.
- [ ] No live customer data or production resources touched.

## 11. Recommended implementation order after approval

1. Reconcile branch history and lockfile/test baseline.
2. Establish isolated PostgreSQL test database.
3. Run schema migration tests and schema constraints.
4. Implement tenant-aware repository layer behind current API.
5. Implement identity and authorization before exposing endpoints.
6. Implement master data and inventory transaction layer.
7. Implement invoices/payments and reconciliation.
8. Implement Restaurant orders using durable order header/lines.
9. Implement Liquor inward, rate cards, counter sales and daily close.
10. Add import dry-run, reconciliation, rollback and pilot tooling.

**Do not start production cloud deployment or migrate real customer data solely because this design document exists.**
