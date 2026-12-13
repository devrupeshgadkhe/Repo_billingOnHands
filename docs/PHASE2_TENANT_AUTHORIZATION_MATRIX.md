# Tenant / Shop Authorization Matrix — Phase 2 Design

**Status:** design proposal with partial implementation: authenticated tenant/shop discovery, transaction-bound membership checks and a role-capability baseline exist; business APIs and full staff/approval workflows are not yet migrated.  
**Scope:** Billing On Hand cloud API and future PostgreSQL access control.

## 1. Trusted request context

The API must establish this context from the authenticated server session, not from request-body values:

- `user_id`: authenticated app user.
- `tenant_id`: selected tenant for which the user has an active tenant membership.
- `shop_id`: selected shop for which the user has an active shop membership, unless the route is tenant-level.
- `tenant_role`, `shop_role`: roles loaded from database membership records.
- `permissions`: effective capability set derived from role defaults plus owner-approved overrides.
- `request_id`: trace ID for logs and audit.

The client may request a tenant/shop selection, but the server must verify membership on every selection and bind the validated values into the request context. Never trust tenant/shop IDs in query/body as authorization evidence.

## 2. Role intent

### Tenant roles

| Role | Intended authority |
|---|---|
| `owner` | Full tenant control, subscription/account settings, tenant membership and all shops |
| `admin` | Manage tenant operations and shops; cannot transfer ownership or close tenant |
| `member` | No automatic shop access; access only through explicit shop membership |
| `viewer` | Tenant-level read-only metadata; shop data still requires shop membership |

Tenant role alone does not automatically grant access to shop operational records. The user must also have an active `shop_memberships` row.

### Shop roles

| Role | Intended authority |
|---|---|
| `shop_owner` | Full shop authority, settings, staff and all operational modules |
| `manager` | Daily operations, catalog, sales, purchases, stock, reports and staff permissions within delegated scope |
| `cashier` | POS sales, customer lookup, permitted receipts/refunds and own shift operations |
| `stock_operator` | Item/batch/godown operations, inward, stock counts, transfers and approved adjustments |
| `accountant` | Invoices, payments, party ledgers, expenses, tax/financial reports; no catalog/security administration |
| `viewer` | Read-only access to explicitly permitted shop screens and reports |

## 3. Capability matrix (initial defaults)

Capabilities are server-side constants/policies. UI hiding is not authorization.

| Capability | Shop owner | Manager | Cashier | Stock operator | Accountant | Viewer |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `shop.profile.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `shop.profile.manage` | Yes | Limited | No | No | No | No |
| `staff.read` | Yes | Yes | No | No | No | No |
| `staff.manage` | Yes | Limited | No | No | No | No |
| `catalog.read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `catalog.manage` | Yes | Yes | No | Limited | No | No |
| `party.read` | Yes | Yes | Yes | Limited | Yes | Yes |
| `party.manage` | Yes | Yes | Limited | No | Limited | No |
| `sales.create` | Yes | Yes | Yes | No | No | No |
| `sales.edit_draft` | Yes | Yes | Limited | No | Limited | No |
| `sales.cancel_posted` | Yes | Approval | No | No | Approval | No |
| `purchase.create` | Yes | Yes | No | Limited | Yes | No |
| `payment.receive` | Yes | Yes | Yes | No | Yes | No |
| `payment.make` | Yes | Yes | No | No | Yes | No |
| `stock.read` | Yes | Yes | Limited | Yes | Yes | Yes |
| `stock.adjust` | Yes | Approval | No | Limited | No | No |
| `stock.transfer` | Yes | Yes | No | Yes | No | No |
| `reports.operational.read` | Yes | Yes | Limited | Limited | Yes | Limited |
| `reports.financial.read` | Yes | Limited | No | No | Yes | No |
| `offers.manage` | Yes | Yes | No | No | No | No |
| `restaurant.order.manage` | Yes | Yes | Yes | No | No | No |
| `restaurant.kot.manage` | Yes | Yes | Yes | No | No | No |
| `liquor.purchase.manage` | Yes | Yes | No | Limited | Yes | No |
| `liquor.counter_sale.create` | Yes | Yes | Yes | No | No | No |
| `liquor.rate_card.manage` | Yes | Yes | No | No | Limited | No |
| `liquor.day_close.finalize` | Yes | Approval | No | No | Approval | No |
| `audit.read` | Yes | Limited | No | No | Limited | No |
| `shop.settings.manage` | Yes | Limited | No | No | No | No |

"Limited" and "Approval" must be implemented as explicit scoped capabilities, not interpreted as free-form role-name checks. The exact defaults require owner review before production.

## 4. Sensitive operation controls

Require an explicit permission and audit record for:
- Posted invoice cancellation/reversal and backdated edits.
- Negative-stock override and stock adjustment.
- Manual party/loyalty balance adjustment.
- Price override below configured floor.
- Liquor rate-card changes and daily close finalization.
- User invitation, role changes, permission overrides and shop mode changes.
- Import activation, rollback and restore.
- Export of full customer or financial data.

For approval-required operations, capture initiator, approver, reason, before/after values and request ID. Do not allow the same user to approve their own request unless the shop owner has explicitly enabled that policy.

## 5. Business-mode gates

The selected shop's `business_type` controls which module routes are available. It is not an authorization substitute.

- General retail: catalog, parties, invoices, purchases, payments, stock and reports.
- Restaurant: restaurant table/order/KOT endpoints only when restaurant mode is enabled; open-order persistence and checkout are atomic service operations.
- Wine/liquor shop: liquor SKU/rate card/inward/counter sale/day-close endpoints only when `wine_shop` mode is enabled.
- Switching mode requires shop-owner permission, an impact preview, an audit event and no destructive deletion of existing mode data.

## 6. API enforcement sequence

Every route should use shared middleware/service guards in this order:

1. Authenticate session; reject missing, expired or revoked sessions.
2. Load active user status.
3. Resolve tenant membership and verify it is active.
4. Resolve shop membership when route is shop-scoped.
5. Check required capability and any approval policy.
6. Validate request payload and ownership of referenced IDs within the same tenant/shop.
7. Execute the operation inside a transaction.
8. Write audit event and idempotency result in that transaction where required.

Avoid route-by-route ad hoc checks. Centralize authorization and repository scoping.

## 7. RLS implementation contract

RLS is a second isolation layer behind API authorization.

- Create a non-owner runtime database role with `NOBYPASSRLS`; migrations run as a separate owner role.
- Enable and eventually `FORCE ROW LEVEL SECURITY` on tenant-owned tables.
- Begin a database transaction, set validated context using transaction-local settings, and execute all repository queries before commit.
- Policies must fail closed if context is absent or malformed.
- Policies must verify membership state in addition to matching tenant/shop IDs.
- Tenant-level tables and shop-level tables need separate policy templates.
- Test using the actual non-owner runtime role; table-owner tests do not prove RLS.
- Never expose database credentials to React, Electron renderer or browser storage.

Proposed transaction context keys:
- `app.user_id`
- `app.tenant_id`
- `app.shop_id`

RLS policies must not be written until the API session contract and role matrix are approved. A caller-supplied custom setting is not itself proof of identity; only trusted server code may set it, and the runtime role must not be exposed directly to untrusted clients.

## 8. Required security tests

1. No session: every protected route rejects the request.
2. Suspended/disabled user: login and existing session are rejected.
3. Tenant A user cannot enumerate Tenant B shops or records.
4. Tenant member without shop membership cannot read shop data.
5. Shop A cashier cannot read or mutate Shop B records, even in same tenant.
6. Viewer cannot create/update/delete operational records.
7. Cashier cannot cancel a posted invoice or alter liquor rate cards.
8. Stock operator cannot change party balances or financial settings.
9. Business-mode-disabled endpoints reject requests.
10. Missing RLS context returns no rows and denies writes.
11. Runtime database role cannot bypass RLS or access owner-only tables.
12. Concurrent permission revocation is respected on subsequent requests.
13. Audit records capture sensitive operations and cannot be altered by ordinary shop roles.

## 9. Open decisions

- Confirm whether tenant owner should automatically receive shop membership for all shops or whether membership rows are created explicitly.
- Confirm manager's ability to manage staff and approve reversals.
- Confirm cashier refund/cancel limits and cash drawer/shift rules.
- Confirm whether accountants may edit invoices or only payments/ledger metadata.
- Confirm multi-user approval thresholds for high-value operations.
- Confirm whether a user may be a member of multiple tenants and many shops (schema supports this).


## 10. Implementation status note

The authenticated discovery slice is now implemented separately from the broader authorization matrix:
- Tenant listing is derived from the authenticated session and active tenant memberships.
- Shop listing requires an active tenant membership plus explicit active shop membership.
- SQL discovery functions expose only the current session user's memberships and have PostgreSQL 15/16 CI coverage.
- This does not implement the capability matrix, tenant/shop selection persistence, business API guards, or transactional business operations. Those remain future implementation stages.


## 11. Implemented role-capability baseline

The initial server-side baseline now lives in src/server/cloud/shopAuthorization.ts:
- shop_owner receives the declared capabilities by default.
- manager receives daily operational capabilities, but posted-invoice cancellation, stock adjustment, liquor rate-card/day-close finalization, audit and settings administration remain denied pending explicit approval/scope workflows.
- cashier receives POS, payment receipt and restaurant order/KOT capabilities; financial reporting, posted cancellation and rate-card administration remain denied.
- stock_operator receives catalog/stock read and stock transfer; limited stock adjustment and purchasing actions remain denied until their scopes are explicit.
- accountant receives purchase/payment and financial-report capabilities; posted cancellation and limited party/rate-card edits remain denied.
- viewer receives read-only profile/catalog/party/stock capabilities.

Known boolean overrides are supported as a data contract, but there is no staff permission-management endpoint yet. Overrides must be owner-approved and audited when that workflow is implemented. Unknown roles, malformed permission JSON and unknown capability keys fail closed. Approval workflows and limited-scope capabilities are intentionally not inferred from role names.
