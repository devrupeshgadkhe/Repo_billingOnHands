# Payment Reversal Foundation — Design and Safety Contract

**Status:** migration 026 drafted and validated only on disposable PostgreSQL CI. Exact-cent reversal planning and net payment activity aggregation are implemented as pure domain engines. The invoice payment-history GET API and Cloud UI now expose reversal details and net allocation only when both reversal tables exist; the legacy-schema fallback remains read-only and backward compatible. No payment-reversal write endpoint, production migration, or production data change is included.

## Verified live baseline (read-only, 2026-12-22)

- Production Supabase project: `nnnjhfdjwkdzwwqnzjiq`, ACTIVE_HEALTHY, PostgreSQL 17.12, region `ap-south-1`.
- `payments`, `payment_allocations`, `invoices`, and `party_ledger_entries` each currently report zero rows.
- `payments` has no reversal state/reference columns.
- `payment_allocations` has a unique (tenant, shop, payment, invoice) key and no reversal state/reference.
- `party_ledger_entries.reversal_of` exists, but there is no unique index enforcing one reversal per source.
- Existing production history is inconsistent across metadata systems: Supabase migration API lists two versions, while the legacy `public._boh_schema_migrations` table contains six filenames (001–006). The migration runner now validates legacy filenames against repository migration files, imports only when canonical history is empty, fails closed on divergence, and retains the legacy table unchanged. The live history still requires operator-led reconciliation and a disposable-clone rehearsal before production use.
- No production SQL was changed. All inspection used SELECT/metadata reads.

## Migration 026 scope

1. Append-only `payment_reversals` header for full/partial reversal, with positive amount, reason, date, actor and tenant/shop-scoped idempotency key.
2. Append-only `payment_allocation_reversals` rows, with composite foreign keys proving tenant/shop/payment/invoice allocation scope.
3. Forced tenant/shop RLS policies for the backend runtime role.
4. Runtime SELECT/INSERT only; no UPDATE/DELETE privileges on reversal history.
5. Unique idempotency and allocation identity constraints plus lookup indexes.

No existing payment/allocation/invoice/ledger row is updated or deleted. The migration is additive and has no backfill.

## Transaction contract required before enabling the endpoint

- Require `payment.receive` for a sale receipt reversal and `payment.make` for a supplier-payment reversal.
- Require a reason (3–500 chars), strict ISO date, positive exact-cent amount, idempotency key, and a source payment within the authorized tenant/shop.
- Lock source payment first; lock its allocation rows and all affected invoices in deterministic invoice-ID order.
- Reject if requested cumulative reversal exceeds the original payment amount or any allocation's unreversed amount.
- Create one reversal header and child allocation reversal rows in the same transaction.
- Reverse allocations deterministically (stable allocation order); any amount not allocated to an invoice remains the unapplied portion of the payment reversal.
- Recalculate each affected invoice's paid/remaining amounts from original allocations minus allocation reversals, using integer cents; derive status as posted/part_paid/paid without converting a reversed payment into a deleted payment.
- Append the opposite party-ledger effect for the reversal and an audit snapshot; never rewrite/delete the original payment or original ledger row.
- Save the idempotent response in the same transaction. A duplicate key with a different request hash returns conflict; a replay returns the original response.
- Roll back every write if any ledger, invoice, or audit write fails.

## Reporting and UI contract

- Payment summaries use transaction-date activity: an original payment contributes positively on its `payment_date`; each reversal contributes negatively on its `reversal_date`. A reversal of an older payment therefore appears as negative activity in the current period. Group by the original payment's direction and mode.
- The pure report engine validates every reversal row (including rows outside the selected reporting period), rejects duplicate reversal IDs, and fails closed if cumulative reversals exceed the source payment amount. All totals use BigInt cents.
- Do not silently treat the payment date and reversal date as the same date. Reports and UI labels must identify the activity-date rule.
- Implemented read-only payment history API/UI: it detects both reversal tables before querying them, shows original payment, each allocation reversal, original allocation and net allocated amount; when migration 026 is absent, it returns the original allocation with zero reversed amount and preserves the existing history workflow. This endpoint performs no writes.
- Invoice outstanding and party balances must use net allocations/ledger effects.
- UI must require a reason and explicit confirmation; show original amount, already reversed, proposed reversal, and remaining reversible amount.
- Do not expose a reversal action until API authorization, transaction behavior, reports, and concurrency tests ship together.

## Explicitly deferred

- Invoice cancellation/reversal, stock movement reversal, loyalty reversal, challan/restaurant/service linked-document transitions, cashback/BOGO reversal, and tax/e-invoice cancellation.
- Production application of migration 026.
- Vercel relinking/deployment and production runtime credential changes.

## Acceptance gates for next batches

1. Apply migration 026 and schema tests to disposable PostgreSQL 15 and 16.
2. Implemented: pure exact-cent allocation/reversal planner and net payment activity engine with boundary, date-window, precision, duplicate-identity and cumulative-over-reversal tests.
3. Implement locked, idempotent API transaction and fault-injection/concurrency tests.
4. Implemented schema-aware payment summary and read-only history API/UI with net reversal presentation; add reversal-write transaction only after migration history reconciliation and the remaining acceptance gates.
5. Run cloud frontend, PostgreSQL 15/16, Electron build/release workflows; verify all before any pilot.
6. Reconcile the live migration metadata and rehearse the full runner on a disposable Supabase clone before requesting any production migration approval.
