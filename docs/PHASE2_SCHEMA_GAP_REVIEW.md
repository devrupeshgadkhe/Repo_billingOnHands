# Phase 2 — Schema Gap Review and Remaining Design Gates

**Date:** 2026-12-03  
**Branch:** `cloud-migration-phase1`  
**Status:** DDL applies on PostgreSQL 15 and 16 in CI; current integrity-test workflow is rerunning after the latest restaurant table/order constraint. This is not production approval.

## 1. Validated foundation

The current draft consists of:
- `docs/sql/001_initial_schema_draft.sql`: 35 initial tables.
- `docs/sql/002_complete_business_modules_draft.sql`: 17 additional tables plus scoped constraints and indexes.
- `docs/sql/tests/001_schema_integrity_negative_tests.sql`: negative constraint tests.
- `.github/workflows/postgres-schema-validation.yml`: disposable PostgreSQL 15/16 schema apply and integrity test workflow.

The first CI attempt found a missing composite unique key on `payments(tenant_id, shop_id, id)`. That was corrected. Follow-up CI run #3 successfully applied both drafts and passed schema-object/index checks on PostgreSQL 15 and 16. A subsequent CI run passed the first set of negative integrity tests on both versions. The latest draft further enforces that a table's `active_order_id` must refer to an order for that exact table; its regression test passed in CI run #7 on both PostgreSQL 15 and PostgreSQL 16.

## 2. Schema integrity already enforced in the draft

- Operational records carry tenant and shop scope.
- Composite foreign keys prevent many cross-shop master/document references.
- Shop actors are constrained to shop memberships for the covered posting and ledger records.
- Tenant-level audit actors must be tenant members.
- Batch references in stock balances, movements and transfer lines must match the same item and shop.
- Ledger reversal references are constrained to the same tenant and shop.
- At most one open/submitted restaurant order can exist for a table.
- A table's active order must belong to that same table.
- Invoice source quotation/challan/restaurant order references are scoped to the same tenant/shop.
- Document number and idempotency identities are unique within their intended shop scope.

These are database-level integrity checks, not a substitute for API authorization or RLS.

## 3. Remaining gaps before production use

### A. Authentication, authorization and RLS — BLOCKER

- No RLS policies are included or enabled yet.
- No trusted server-side request context or tenant/shop session contract is implemented.
- Role/permission matrix still needs to be mapped from current UI operations.
- Password hashing, password reset, session rotation, expiry, revocation and rate limiting need an implementation plan.
- Existing JSON store contains plaintext-like password handling according to the source audit; migration must hash/reset credentials and must never copy raw passwords into `password_hash`.
- The app must never trust tenant/shop IDs supplied by the renderer without validating active membership on the server.

### B. Transactional posting services — BLOCKER

- DDL does not maintain `stock_balances` from `stock_movements`; a transaction-safe repository/service or database procedure is required.
- Invoice posting, payment allocation, party ledger, loyalty, offer redemption and stock movement must commit or roll back as one unit.
- Challan dispatch/cancel/conversion and stock transfer post/cancel need atomic ledger operations.
- Restaurant checkout must atomically create the invoice, post stock/ledger effects, link the invoice to the order, mark the order billed and release the table.
- Idempotency-key reservation, request-hash conflict detection and stored response replay need server behavior.
- Document sequence row locking and allocation function are not implemented.
- Payment allocations must be checked so aggregate allocations do not exceed the payment amount or invoice outstanding amount.

### C. Domain rules and reconciliation — BLOCKER

- Party-ledger debit/credit sign convention must be verified against real legacy examples for customers, suppliers and parties marked both.
- Opening balances and existing party balances need reconciliation rules.
- Cached invoice paid/remaining values and party/loyalty balances need defined projection/rebuild logic.
- Invoice arithmetic constraints and rounding rules need to match existing billing behavior, including inclusive/exclusive tax, discounts and charges.
- Legacy document numbering and financial-year rules are not yet mapped.
- Negative-stock policy and permitted overrides need owner-level business decisions.
- Importer needs deterministic legacy-ID mapping, duplicate reports, dry-run, rollback/retry and opening-stock reconciliation.

### D. Restaurant workflow completeness

- The current order header includes a draft JSON snapshot for fields in the existing POS payload, while durable lines and charges are normalized.
- Modifier, portion, kitchen routing, KOT/course, void/re-fire, split bill, merge table and multi-terminal behavior require fixture-based review.
- The current frontend performs invoice save and table clear as separate HTTP operations; cloud API must replace this with a single atomic checkout operation.
- Optimistic version conflict behavior is a service/API contract, not yet implemented.

### E. Liquor shop workflow and regulatory review

- SKU bottle/case conversion and bottle volume need explicit validation and unit conversion rules.
- Purchase inward, landed cost allocation, wholesale invoice, counter sale, breakage/returns and day closing need end-to-end reconciliation fixtures.
- Counter-sale and wholesale transactions must use the same stock ledger and cannot bypass inventory posting.
- State-specific excise, permitted price/rate structures, statutory registers, invoice/tax treatment and retention obligations require review against current official rules for the actual operating jurisdiction. No rates or compliance assumptions are hard-coded in this draft.
- Shift opening/closing, cashier handover and cash/UPI/card variance workflows need business sign-off.

### F. Operational readiness

- Backup encryption, retention, point-in-time recovery and restore drills are not implemented.
- Indexes need query-plan review against representative data volumes.
- Connection pooling, transaction timeouts, audit retention, structured logs, monitoring and quota alerts remain open.
- Data deletion/export and account closure policies are not designed.
- Multi-shop and multi-terminal concurrency tests remain to be implemented.

## 4. Recommended next sequence

1. Complete PostgreSQL 15/16 CI with the latest same-table restaurant active-order test.
2. Add positive fixture/reconciliation tests for invoice/payment, stock movement/balance, transfers, challan conversion, restaurant checkout and liquor inward/counter-sale/day-close.
3. Write the API authorization matrix and trusted tenant/shop context design.
4. Design RLS policies from that matrix and test cross-tenant/cross-shop access with non-owner database roles.
5. Define atomic posting service contracts and idempotency/document numbering behavior.
6. Only after these gates, build the PostgreSQL repository behind the existing persistence interface and keep local JSON/Electron compatibility.

## 5. Safety boundary

- No cloud database/project/credential has been created.
- CI uses short-lived disposable PostgreSQL service containers only.
- No real customer data has been used.
- No application source code, `main`, `pre-production`, installer or release has been changed.
- SQL remains a development schema draft until all gates above pass.


### Latest fixture validation result

CI run #9 passed on PostgreSQL 15 and 16. Besides schema application and negative isolation checks, the disposable fixture successfully inserted a valid invoice line, payment allocation, party-ledger entry, loyalty-ledger entry and stock-balance row. This is DDL/constraint fixture coverage only; it does not validate business posting services, balance projections, concurrency, RLS or production data migration.


## Current implementation delta — 2026-12-20

The blocker list above is a historical 2026-12-03 review and is not fully current. The following foundations have since been implemented and validated in repository CI:

- Tenant/shop RLS policies, active membership helper functions, transaction-local request context and PostgreSQL 15/16 RLS behavior tests.
- Dedicated database roles for migration ownership, RLS guard functions and application runtime, including managed-PostgreSQL role ownership repair.
- Username-based cloud authentication with optional email and legacy email-login compatibility; session and password handling are implemented in the cloud auth path.
- Cloud staff creation, role/status management, password reset/session revocation and same-tenant multi-shop staff assignment.
- A server-side shop role capability matrix with exhaustive default-role regression coverage and viewer read-only tests.
- Cloud API route groups for profile, parties, catalog/stock, liquor, invoices, finance, restaurant, service centre, sync and staff.
- Certificate-verified PostgreSQL TLS and a cloud startup guard for least-privilege runtime login.

The above does not close the following business/operational gates: real provider role configuration, production deployment, full end-to-end posting reconciliation, idempotent response replay, document numbering, multi-terminal concurrency, backup/restore drills, monitoring, regulatory review and real-data migration. The RLS GUC context is defense in depth; it is not a cryptographic identity boundary against arbitrary SQL executed as the shared runtime login.

The latest least-privilege startup guard is merged as PR #21 (`1de6785e1e7e93627da91189c9f3f749cd46e42c`). Its final Cloud Foundation and PostgreSQL 15/16 authentication workflows passed. Vercel preview was not verified because the account hit its daily deployment quota. No production database or customer data was used.
