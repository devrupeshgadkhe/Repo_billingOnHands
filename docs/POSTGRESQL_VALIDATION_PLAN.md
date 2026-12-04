# PostgreSQL Schema Validation Plan — Phase 2

**Scope:** validate `001_initial_schema_draft.sql`, `002_complete_business_modules_draft.sql`, authentication/RLS migrations, and additive liquor migrations `009`–`012`.  
**Current status:** CI-validated on PostgreSQL 15 and 16 through migrations `001`–`012`, including schema integrity checks and the cloud API integration suite. Production database acceptance remains separate.  
**Target:** disposable PostgreSQL 15+ database; never point these draft files at production or a user's live database.

## 1. What is ready

- `001_initial_schema_draft.sql` defines the identity/tenant/shop foundation, master data, stock, invoice/payment, restaurant, liquor, audit and idempotency tables.
- `002_complete_business_modules_draft.sql` adds the previously missing quotations, delivery challans, stock transfers, offers, party/loyalty ledgers, shop installation metadata, restaurant order charges, document sequences and import-run/mapping tables.
- The second draft adds scoped foreign keys for invoice source documents and restaurant order links.
- Batch ownership is constrained so a stock balance/movement/transfer line cannot reference a batch belonging to a different item in the same shop.

## 2. Validation environment

Use a disposable local PostgreSQL 15+ instance or a temporary development database explicitly created for schema testing. Do not use production credentials.

Record:
- PostgreSQL server version.
- Database name and creation timestamp.
- Git commit SHA and SHA-256 of both SQL files.
- Full command output and exit code.
- Constraint/index counts after applying each migration.

Example using a local PostgreSQL installation:

```bash
createdb boh_phase2_validation
psql --version
psql -v ON_ERROR_STOP=1 -d boh_phase2_validation -f docs/sql/001_initial_schema_draft.sql
psql -v ON_ERROR_STOP=1 -d boh_phase2_validation -f docs/sql/002_complete_business_modules_draft.sql
```

If any command fails, stop. Drop and recreate only the disposable validation database before retrying; do not edit a partially migrated database by hand and then claim a clean pass.

## 3. Schema smoke checks

Run after both SQL files succeed:

```sql
SELECT current_setting('server_version');

SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;

SELECT conrelid::regclass AS table_name, conname, contype, convalidated
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace
ORDER BY conrelid::regclass::text, conname;

SELECT indexrelid::regclass AS index_name, indrelid::regclass AS table_name,
       indisunique, indisvalid
FROM pg_index
WHERE indrelid::regclass::text LIKE 'public.%'
ORDER BY indrelid::regclass::text, indexrelid::regclass::text;
```

Expected critical tables include:
- `tenants`, `app_users`, `tenant_memberships`, `shops`, `shop_memberships`
- `items`, `item_batches`, `godowns`, `stock_balances`, `stock_movements`
- `parties`, `party_ledger_entries`, `loyalty_ledger_entries`
- `invoices`, `invoice_lines`, `payments`, `payment_allocations`
- `quotations`, `delivery_challans`, `stock_transfers`, `offer_schemes`
- `restaurant_tables`, `restaurant_orders`, `restaurant_order_lines`, `restaurant_order_charges`
- liquor module tables, `document_number_sequences`, `migration_record_mappings`, `migration_runs`

## 4. Required negative tests

Use a rollback-wrapped fixture script and assert each invalid insert/update fails:

1. A shop referencing a tenant that does not exist.
2. A shop membership whose user is not a member of the same tenant.
3. An invoice whose party belongs to another shop.
4. An invoice line whose item belongs to another shop.
5. A stock balance whose godown belongs to another shop.
6. A stock balance/movement/transfer line whose batch belongs to a different item.
7. A restaurant table referencing an order from another shop.
8. An invoice referencing a challan or quotation from another shop.
9. A reversal entry referencing a stock, party-ledger or loyalty-ledger row from another shop.
10. Two open/submitted orders for the same restaurant table.
11. A restaurant table pointing to an order belonging to a different table.
12. Two active stock rows for the same item/godown/batch identity (including NULL batch).
13. Duplicate invoice number for same shop and document type.
14. Duplicate idempotency key for same shop.
15. Negative/zero quantities where prohibited by the schema.

A test passes only when the database rejects the invalid operation with the expected constraint. Capture SQLSTATE and constraint name; do not treat any arbitrary failure as a pass.

## 5. Required positive tests

1. Create tenant → owner user → tenant membership → shop → shop membership.
2. Create profile, settings and installation metadata for the shop.
3. Create one item, batch and godown; create stock balance and a matching stock movement.
4. Create party and opening party-ledger entry.
5. Create quotation with lines and charges; link a converted invoice.
6. Create delivery challan with lines/charges; link a converted invoice.
7. Create stock transfer and lines; transaction service must later create paired stock movements.
8. Create offer and invoice applied-offer snapshot.
9. Create restaurant table, open order, order lines and extra charges; attach invoice and close order.
10. Create loyalty earn/redeem ledger entries and reconcile the resulting balance.
11. Create liquor SKU profile, rate card, purchase receipt, counter sale and daily closing.
12. Insert migration run and stable source-to-target mapping.

## 6. Transaction and concurrency tests (not DDL-only)

The schema alone does not prove posting safety. After service procedures exist, test:

- Two concurrent sales against the same stock balance: no lost update or oversell.
- Two concurrent requests allocating the same document number: unique sequential numbers, no duplicates.
- Two terminals saving the same table order: stale `expectedVersion` is rejected.
- Two simultaneous checkout retries: exactly one invoice and one set of stock/ledger movements.
- Failure injection midway through invoice posting: all related writes roll back.
- Transfer posting/cancellation: source and destination movements net correctly.
- Import rerun with the same source identifiers: no duplicate target records.

## 7. Items requiring design approval before production

- Legacy customer/supplier balance sign convention and opening ledger conversion.
- Whether negative stock is permitted for any shop/mode; current draft has non-negative stock balance constraint.
- Invoice/quotation/challan numbering formats, financial-year boundary and reset rules.
- Whether party type can be both customer and supplier in the actual UI.
- Mixed payment behavior and whether a single payment can be allocated across multiple invoices.
- Whether restaurant KOT/course/modifier/void workflows require more normalized tables.
- Liquor pack conversion, excise/tax treatment and statutory registers for the applicable jurisdiction.
- Data retention, privacy and backup/restore requirements.
- Exact RLS policies after the server-side authentication and active shop context are implemented.

## 8. Current limitations and honest status

- GitHub Actions has applied the migration chain, including `012_liquor_formal_returns.sql`, to disposable PostgreSQL 15 and 16 services. Schema assertions cover migrations `001`–`012` (PostgreSQL Schema Draft Validation run #57). The cloud PostgreSQL API integration suite passes on PostgreSQL 15 and 16 (Cloud Authentication PostgreSQL Integration run #192), including Wine Shop purchase/sale/returns/closing and general-mode invoice/payment flows.
- The integration suite now exercises formal sale return, supplier purchase return, idempotent replay, over-return rejection, stock movement and party-ledger sign reversal, as well as non-Wine-Shop isolation.
- CI validation does not prove performance under production load, backup/restore, network resilience, cloud provider configuration, or statutory compliance.
- No Neon database, production cloud project, credentials, customer tenant, or customer data was created or touched.
- The local Electron/JSON mode and `main` / `pre-production` branches remain outside this migration branch.

**Exit gate:** before production use, run the migration chain on a newly provisioned target database, verify provider networking/SSL and least-privilege roles, complete backup-and-restore drills, browser E2E, load/concurrency tests, and obtain Maharashtra excise/tax review.


## 9. CI validation observations (2026-12-03)

- First PostgreSQL 15/16 CI attempt exposed a real DDL defect: `payment_allocations` referenced `payments(tenant_id, shop_id, id)`, but the referenced composite key was not unique. The first run failed at `001_initial_schema_draft.sql` while creating `payment_allocations`.
- Fixed `payments` by adding `UNIQUE (tenant_id, shop_id, id)` to the initial schema draft.
- Follow-up run **#3** applied both SQL drafts and passed schema-object/index assertions on PostgreSQL 15 and PostgreSQL 16.
- Added `docs/sql/tests/001_schema_integrity_negative_tests.sql` and wired it into the CI workflow to test cross-shop item references, shop actor membership, item/batch mismatch, duplicate active restaurant orders, duplicate idempotency keys and cross-shop stock reversals.
- The negative-test CI run completed successfully on PostgreSQL 15 and 16 (run #5). After adding the same-table restaurant active-order ownership constraint and its negative test, run #7 also completed successfully on PostgreSQL 15 and 16.

- Run #9 passed on both PostgreSQL versions after adding valid invoice-line, payment-allocation, party-ledger, loyalty-ledger and stock-balance fixtures; the same run also re-executed the negative constraint cases.
