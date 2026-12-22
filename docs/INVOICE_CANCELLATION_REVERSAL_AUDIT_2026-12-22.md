# Invoice Cancellation / Reversal — Safety Audit (2026-12-22)

## Scope and safety boundary

This is a read-only audit of the original `devrupeshgadkhe/Repo_billingOnHands` repository and its linked production Supabase project. No production rows, schema, migrations, deployment configuration, or Vercel linkage were changed.

The current implementation target remains `main`. This audit does not implement an invoice cancellation endpoint because the live schema does not yet provide a complete, concurrency-safe reversal lifecycle for all financial side effects.

## Repository and verification baseline

- Repository: `devrupeshgadkhe/Repo_billingOnHands`
- Branch: `main`
- HEAD at audit start: `dce237fe0c0f1bce1348f81a2e8a7ba8b82bae14` (release automation, v1.1.158)
- Business implementation under review: `src/server/cloud/invoiceRoutes.ts`
- Latest business commit before release automation: `08cfbf33ed05d901becb916a5e626c22629a5b95`
- That commit's Cloud Frontend Validation, Cloud Authentication PostgreSQL Integration, and Windows Electron Build & Release workflows all completed successfully.
- Release automation commits `85fa322` (v1.1.157) and `dce237f` (v1.1.158) followed the successful business commit.

## Existing invoice posting side effects

The invoice POST handler creates these records inside one authorized tenant/shop transaction:

1. Invoice header and invoice lines.
2. Stock balance updates and `stock_movements` for tracked items (sales decrease stock; purchases increase stock). Challan-derived sales invoices do not post stock a second time.
3. Loyalty ledger rows for redeemed and earned points, when enabled and applicable.
4. Applied-offer snapshot in `invoice_applied_offers`.
5. Party ledger invoice entry.
6. Optional payment rows, payment allocations, and corresponding party-ledger payment entries.
7. Audit log and idempotency response.

The separate invoice payment endpoint locks the invoice, allocates a payment, updates paid/remaining amounts and status, adds a party-ledger entry, and writes an audit log.

## Live schema evidence (read-only Supabase inspection)

- `invoices.status` supports `draft`, `posted`, `part_paid`, `paid`, `cancelled`, and `reversed`.
- `invoices.document_type` also supports `sale_return` and `purchase_return`, although the current generic invoice POST handler accepts only `sale` and `purchase`.
- `stock_movements.reversal_of` exists and is tenant/shop scoped by foreign key. There is no unique index on `reversal_of` to enforce one reversal per original movement.
- `party_ledger_entries.reversal_of` and `loyalty_ledger_entries.reversal_of` exist; both ledgers support a `reversal` entry type. Neither has a unique index enforcing one reversal per original entry.
- `payments` has no reversal/void status, reversal reference, or cancellation metadata.
- `payment_allocations` has no reversal/void status or reversal reference. It has a unique key for (tenant, shop, payment, invoice), not a reversal lifecycle.
- Invoice-linked records include invoice lines, invoice charges, applied-offer snapshots, payment allocations, party-ledger rows, loyalty-ledger rows, stock movements, delivery-challan conversion references, restaurant-order invoice references, and service-job invoice references.
- Invoice return relationships use `original_document_id` or `original_purchase_receipt_id` and are constrained by the return-source check.
- No database triggers were found on the inspected invoice/payment/ledger/stock/challan/restaurant tables; the application transaction owns the posting side effects.

## Why cancellation is blocked for now

Changing only `invoices.status` would leave financial and inventory effects active. Deleting payment rows or allocations would erase the audit trail and can distort payment reporting. Reversing only the invoice's stock movement is also incomplete when a sale has already been returned, stock has been consumed/transferred, or the invoice came from a dispatched Delivery Challan.

The current report payment summary reads from `payments` independently of invoice status. Therefore, a cancelled invoice's payment would still appear in payment reports unless payment reversals are modelled and reporting is updated together.

The invoice may also be referenced by a converted Delivery Challan, Restaurant Order, service job, or return document. These linked workflows need explicit state-transition rules before cancellation can be offered.

## Required design before implementation

1. Define permitted invoice classes and states. At minimum, decide separately how unpaid, partially paid, fully paid, challan-converted, restaurant-order, service-job, sale-return, and purchase-return documents behave. Do not assume paid/part-paid invoices can be safely cancelled.
2. Add an append-only payment reversal model (or explicit reversal rows) that preserves original payment/allocation history, supports refunds/unapplied amounts, and gives payment reports a consistent net view.
3. Add database-enforced uniqueness for each reversal source (stock, party ledger, loyalty ledger, and payment reversal) after duplicate historical data is audited. Use tenant/shop-scoped constraints and safe migration rollout.
4. Define stock reversal eligibility against current stock movements and downstream movements. A reversal must not create negative/incorrect stock or bypass batch/godown constraints.
5. Define loyalty reversal behavior for earned and redeemed points, including the case where earned points have already been spent. A cancellation must not silently create a negative loyalty balance.
6. Define challan, restaurant-order, service-job, offer/cashback/BOGO, and return-document transition behavior.
7. Implement one idempotent, row-locked, tenant-authorized transaction that writes every reversal row plus before/after audit snapshots; add frontend confirmation and history; test rollback at every write boundary.
8. Update all operational, party, stock, tax, and payment reports to use the resulting canonical status/net accounting rules.

## Safe next implementation sequence

- First: finalize the payment reversal data model and migration on a non-production validation database; reconcile the existing migration history before any production migration.
- Second: add ledger/stock reversal uniqueness and concurrency tests.
- Third: implement a narrowly scoped unpaid direct invoice cancellation workflow, only after linked-document and stock eligibility rules are enforced.
- Fourth: extend to paid/part-paid invoices only after payment/refund reversal and reports are implemented and tested.
- Keep production Supabase read-only until migration history is reconciled and a reviewed migration is ready.

## Verification performed

- Read current `main` source for invoice posting and invoice payment handlers.
- Read current Delivery Challan cancellation implementation and existing tests.
- Queried live Supabase information_schema for columns, constraints, foreign keys, indexes, and triggers using SELECT-only statements.
- Queried GitHub Actions for the latest challan audit commit; all three relevant workflows succeeded.
- No application source, production database, migration, deployment, or environment setting was modified by this audit.
