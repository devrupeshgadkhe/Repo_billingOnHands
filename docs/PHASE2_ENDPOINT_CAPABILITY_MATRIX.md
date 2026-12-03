# Phase 2 — API Endpoint-to-Capability Matrix

**Status:** design contract with common session/membership/capability enforcement implemented and the first shop profile read/update endpoints live in the cloud-only API; remaining audited routes are not migrated.  
**Source baseline:** `docs/API_SECURITY_INVENTORY.md` (main snapshot `524a91b1bbc847f72650b6d27c8a0ef39640c6b0`) and `docs/PHASE2_TENANT_AUTHORIZATION_MATRIX.md`.  
**Working branch:** `cloud-migration-phase1`.

This document translates the audited route inventory into explicit server-side capability requirements. It is a deny-by-default implementation specification, not evidence that routes are currently protected.

## 1. Enforcement rules

1. Every route is denied unless explicitly classified below. A route added later must be added to this matrix before it can be considered complete.
2. Public routes are limited to minimal health/version, login, and safe installation status. Registration/setup must be controlled bootstrap operations, not open public account creation.
3. Resolve identity from a verified server session. Resolve tenant/shop membership from the database. Never accept a tenant/shop ID or role from the request body as proof of access.
4. Check capability on the server for every request, including AI/Munimji actions and nested operations. UI visibility is not a security boundary.
5. For shop-scoped operations, verify both active tenant membership and active shop membership, then scope all referenced records to the same tenant and shop.
6. For a mode-specific route, require both its capability and the selected shop's enabled business mode.
7. “Approval” means a separate approval workflow with initiator, approver, reason, expiry and audit trail. It must not be implemented as a broad boolean permission.
8. Until an operation has an explicit safe policy, deny it. Do not silently fall back to owner or manager access.

## 2. Capability vocabulary

The following existing capabilities are reused from the role matrix:

- `shop.profile.read`, `shop.profile.manage`, `shop.settings.manage`
- `staff.read`, `staff.manage`
- `catalog.read`, `catalog.manage`
- `party.read`, `party.manage`
- `sales.create`, `sales.edit_draft`, `sales.cancel_posted`
- `purchase.create`, `payment.receive`, `payment.make`
- `stock.read`, `stock.adjust`, `stock.transfer`
- `reports.operational.read`, `reports.financial.read`
- `offers.manage`, `restaurant.order.manage`, `restaurant.kot.manage`
- `liquor.purchase.manage`, `liquor.counter_sale.create`, `liquor.rate_card.manage`, `liquor.day_close.finalize`
- `audit.read`

Additional capabilities required to cover the audited endpoints:

| Capability | Purpose |
|---|---|
| `auth.session.revoke_own` | Revoke current user's own session |
| `tenant.members.read` | Read tenant membership metadata |
| `tenant.members.manage` | Invite, suspend, remove and assign tenant roles |
| `tenant.shops.manage` | Create/configure shops and manage tenant-level shop metadata |
| `shop.users.read` | Read shop staff safe DTOs |
| `shop.users.manage` | Add/update/deactivate shop users and role assignments |
| `backup.read` | Read backup status/metadata without secrets |
| `backup.create` | Trigger a backup and verify its completion |
| `backup.restore` | Restore a validated backup; requires step-up authentication and audit |
| `backup.config.manage` | Change backup destination/configuration; SSRF-safe allowlist required |
| `database.export` | Export scoped business data |
| `database.restore` | Restore scoped business data; break-glass only |
| `database.reset.local` | Local-only destructive reset; unavailable to cloud tenants |
| `migration.preview` | Run import dry-run and reconciliation preview |
| `migration.execute` | Execute an approved, idempotent import |
| `ai.parse` | Use document/item parsing endpoints |
| `ai.quota.read` | Read the caller's own AI/scanner quota |
| `ai.keys.manage` | Configure provider keys without exposing secret values |
| `munimji.use` | Use read-only assistant features |
| `munimji.execute` | Execute an allowlisted business action through authorized services |
| `system.diagnostics.read` | Read non-sensitive diagnostics |
| `shop.vertical.switch` | Switch business mode after impact preview and audit |
| `finance.transaction.create` | Create expense/income/other financial transactions |
| `finance.transaction.reverse` | Reverse a posted financial transaction |
| `documents.challan.dispatch` | Dispatch a delivery challan |
| `documents.challan.cancel` | Cancel/reverse a dispatched challan |
| `documents.quotation.manage` | Create/update/status-change quotations |
| `inventory.godown.manage` | Manage godown master data |
| `inventory.stock.seed` | Seed demo/test stock data; disabled in live tenant context |
| `party.loyalty.adjust` | Manually adjust loyalty balance with reason/audit |
| `offers.read` | Read active shop offers |
| `reports.email.send` | Send authorized operational/financial reports |

These are proposed capability identifiers. Role defaults and any approval thresholds must be explicitly approved before production use.

## 3. Endpoint matrix

| Area | Method and path | Required capability / policy | Scope and notes |
|---|---|---|---|
| Authentication | POST `/api/auth/login` | Public entry point | Rate limit; verify modern password hash; issue opaque expiring session |
| Authentication | POST `/api/auth/register` | `tenant.members.manage` OR one-time bootstrap token | Disable public registration after initial owner setup |
| Authentication | POST `/api/auth/update` | `auth.session.revoke_own` for own credential/session change; `shop.users.manage` for admin reset | Verify old credential for self-service; prevent privilege escalation |
| Users | GET `/api/users` | `shop.users.read` | Return safe DTOs only; never return password hashes, tokens or provider secrets |
| Users | POST `/api/users` | `shop.users.manage` | Create user and shop membership atomically |
| Users | PUT `/api/users/:userName` | `shop.users.manage` | Prevent last-owner removal and self-escalation |
| Users | DELETE `/api/users/:userName` | `shop.users.manage` | Deactivate/revoke sessions; preserve audit history |
| Installation | GET `/api/install-status` | Public, minimal response only | Do not disclose secrets, filesystem paths or internal configuration |
| Installation | POST `/api/install/setup` | One-time local bootstrap token; cloud setup via privileged provisioning | Must become unavailable after setup; never remotely reinitialize a live tenant |
| Database | GET `/api/db` | **Deny / remove** | Do not expose complete DatabaseState. Replace with scoped resource APIs |
| Database | GET `/api/db/backup` | `database.export` + `backup.read` | Tenant/shop-scoped export, audit, redaction and secure download |
| Backup | GET `/api/backups` | `backup.read` | Safe metadata only; redact webhook URLs/tokens |
| Backup | GET `/api/backups/config` | `backup.config.manage` or safe read capability | Return redacted configuration; never return credentials |
| Backup | POST `/api/backups/config` | `backup.config.manage` | Validate destination against allowlist; block SSRF/private-network targets |
| Backup | POST `/api/backups/token` | `backup.config.manage` | Token registration only; do not echo or log token |
| Backup | POST `/api/backups/trigger` | `backup.create` | Report success only after verified remote receipt/checksum |
| Backup | GET `/api/backups/download/:filename` | `backup.read` | Resolve file by server-side backup ID and tenant ownership; never trust path |
| Backup | POST `/api/backups/restore/:filename` | `backup.restore` | Step-up auth, pre-restore snapshot, integrity validation, audit and rollback plan |
| Database | POST `/api/db/restore` | `database.restore` | Break-glass workflow; validate tenant scope and schema version |
| Database | POST `/api/db/reset` | `database.reset.local` | Local test/development only; reject in cloud deployment |
| Database | POST `/api/db/hard-reset` | **Deny in cloud** | Local-only break-glass; never available to ordinary tenant roles |
| Business | POST `/api/business` | `shop.profile.manage` | Current shop only; validate legal/display identity |
| Business | POST `/api/business/switch-vertical` | `shop.vertical.switch` | Owner-only policy, impact preview, audit; do not delete old-mode data |
| Settings | GET `/api/settings` | `shop.profile.read` | Shop-scoped; redact secrets |
| Settings | POST `/api/settings` | `shop.settings.manage` | Validate setting allowlist; secret values write-only |
| Items | POST `/api/items` | `catalog.manage` | Shop-scoped; validate SKU/barcode uniqueness |
| Items | DELETE `/api/items/:id` | `catalog.manage` | Deny if referenced; use archive/deactivation where appropriate |
| Parties | POST `/api/parties` | `party.manage` | Shop-scoped |
| Parties | POST `/api/parties/:id/loyalty-adjust` | `party.loyalty.adjust` | Require reason, before/after ledger entries and audit |
| Parties | DELETE `/api/parties/:id` | `party.manage` | Deny if referenced by documents; prefer archive |
| Restaurant tables | POST `/api/tables` | `restaurant.order.manage` | Restaurant mode only; avoid destructive bulk replacement |
| Restaurant tables | POST `/api/tables/item` | `restaurant.order.manage` | Restaurant mode only; persist versioned full-order snapshot |
| Restaurant tables | POST `/api/tables/seed` | `inventory.stock.seed` + explicit test/local environment | Disabled for live tenants; never overwrite occupied tables |
| Restaurant tables | DELETE `/api/tables/:id` | `restaurant.order.manage` plus owner/manager policy | Restaurant mode only; reject occupied tables |
| Offers | GET `/api/offers` | `offers.read` | Shop-scoped; expose only fields needed by client |
| Offers | POST `/api/offers` | `offers.manage` | Shop-scoped |
| Offers | PUT `/api/offers/:id/toggle` | `offers.manage` | Shop-scoped |
| Offers | DELETE `/api/offers/:id` | `offers.manage` | Archive if referenced by historical invoice |
| Invoices | POST `/api/invoices` | `sales.create` or `purchase.create` according to document type | Atomic posting service; tenant/shop scoped; idempotency key required |
| Invoices | DELETE `/api/invoices/:id` | `sales.cancel_posted` or corresponding purchase reversal capability | No physical delete of posted financial documents; reason, reversal and audit |
| Reports | GET `/api/reports/daily-eod-summary` | `reports.operational.read` and/or `reports.financial.read` by returned sections | Filter each section independently; never leak financial totals to operational-only role |
| Reports | POST `/api/reports/send-eod-email` | `reports.email.send` | Shop-scoped recipient allowlist and audit; SMTP secrets server-only |
| Godowns | GET `/api/godowns` | `stock.read` | Shop-scoped |
| Godowns | POST `/api/godowns` | `inventory.godown.manage` | Deny duplicate/invalid location |
| Godowns | DELETE `/api/godowns/:id` | `inventory.godown.manage` | Deny if stock or historical references remain |
| Stock transfers | GET `/api/stock-transfers` | `stock.read` | Shop-scoped |
| Stock transfers | POST `/api/stock-transfers` | `stock.transfer` | Atomic paired ledger movements; insufficient stock policy enforced |
| Stock transfers | DELETE `/api/stock-transfers/:id` | `stock.transfer` plus reversal approval for posted transfer | Reverse ledger entries; never delete movement history |
| Challans | GET `/api/challans` | `sales.create` (read scope) | Shop-scoped; consider dedicated `documents.challan.read` |
| Challans | POST `/api/challans` | `sales.create` | Create draft challan |
| Challans | POST `/api/challans/:id/cancel` | `documents.challan.cancel` | Approval/reason and stock reversal; idempotent |
| Challans | DELETE `/api/challans/:id` | **Deny for dispatched/converted documents**; draft removal under `sales.create` | Prefer void/archive with audit |
| Quotations | GET `/api/quotations` | `sales.create` (read scope) | Shop-scoped; consider dedicated `documents.quotation.read` |
| Quotations | POST `/api/quotations` | `documents.quotation.manage` | Shop-scoped |
| Quotations | PATCH `/api/quotations/:id/status` | `documents.quotation.manage` | Validate legal status transitions |
| Quotations | DELETE `/api/quotations/:id` | `documents.quotation.manage` | Draft only; preserve converted/history references |
| Transactions | POST `/api/transactions` | `finance.transaction.create` | Atomic ledger posting; classify income/expense/transfer |
| Transactions | DELETE `/api/transactions/:id` | `finance.transaction.reverse` | Reverse with reason; no physical deletion after posting |
| AI | GET `/api/ai/engine-signature` | Public only if static/non-sensitive; otherwise `system.diagnostics.read` | Must not reveal keys, internal paths or provider configuration |
| AI | GET `/api/ai/quota-status`, GET `/api/scanner/status` | `ai.quota.read` | Caller/tenant scoped; enforce quotas server-side |
| AI | POST `/api/ai/parse-invoice`, POST `/api/scanner/parse-bill` | `ai.parse` | File validation, size/type limits, rate limits and data-retention rules |
| AI | POST `/api/ai/parse-items-list` | `ai.parse` | Validate payload and quota |
| Migration | POST `/api/migration/import-data` | `migration.preview` for dry-run; `migration.execute` for apply | Owner-only approval, stable legacy IDs, reconciliation, idempotency and audit |
| Munimji | GET `/api/munimji/status` | `munimji.use` | Caller-scoped status; no secrets |
| Munimji | POST `/api/munimji/test-keys` | `ai.keys.manage` | Owner-only; verify key without returning/logging it |
| Munimji | POST `/api/munimji/process` | `munimji.use` | Read operations only unless an action is separately authorized |
| Munimji | POST `/api/munimji/execute-action` | `munimji.execute` AND capability required by each underlying action | Allowlist actions; re-check permission in the called business service; audit every mutation |
| System | GET `/api/version` | Public | Static version only |
| System | GET `/api/health` | Public | Minimal liveness only; no DB credentials, tenant data or config |
| Static | GET `/assets/*`, GET `/*` | Public static content | SPA/static files only; APIs must not be accidentally served through fallback |

## 4. Cross-cutting capability rules

### Read/write separation
- A write capability must not implicitly grant unrestricted list/export access.
- Reports must authorize each data category independently.
- User and settings responses must use explicit safe DTOs.

### Destructive and financial actions
- Posted invoice cancellation, payment reversal, stock adjustment, challan cancellation, restore and import execution require reason + audit.
- Approval-required actions need a distinct approval record; the initiator cannot self-approve by default.
- Idempotency keys and business transactions must commit atomically with the resulting document/ledger changes.

### Business-mode restrictions
- Restaurant routes require `business_type = restaurant`.
- Liquor routes require `business_type = wine_shop`.
- Mode checks are additional to, never a replacement for, capability checks.
- The audited current route inventory did not expose separate liquor-specific API routes; when those endpoints are introduced, they must be added to this matrix and require the `liquor.*` capabilities before implementation.

### Local vs cloud deployment
- Local Electron mode may retain explicitly documented local-owner bootstrap and local reset functions.
- Cloud tenant mode must not expose global JSON database export/restore/reset endpoints.
- Local mode and cloud mode must share business rules where possible, but must not share a privileged cloud DB credential with the renderer.

## 5. Route inventory gaps to resolve before middleware implementation

1. Re-run a route-registration scan against the exact source revision selected for implementation; this matrix currently maps the route inventory audited from `main`.
2. Compare pre-production-only routes and Munimji action names against this list. Add every route/action explicitly.
3. Replace overloaded read capabilities for challans/quotations with dedicated read capabilities if the frontend has distinct read-only screens.
4. Split daily EOD summary by operational and financial sections at the API response level.
5. Identify every endpoint that accepts a user/tenant/shop identifier and document whether it is identity, target resource, or untrusted selector.
6. Define tenant-owner automatic shop membership policy and role defaults before enforcing the matrix.
7. Review all approval thresholds and local/cloud behavior with the product owner.

## 6. Acceptance tests required

- Unlisted API route is denied by default.
- Each route rejects a missing/expired/revoked session except explicitly public routes.
- A valid session without tenant membership cannot access tenant data.
- A tenant member without shop membership cannot access shop endpoints.
- A user from another shop cannot read, update, delete or infer the existence of a resource by changing its ID.
- Each role can perform only its approved capabilities; viewer is read-only.
- Mode-specific route rejects a shop configured for another business mode.
- Munimji cannot bypass capability checks by embedding a mutation in natural-language instructions.
- Backup/config/restore responses never disclose tokens, webhook credentials or filesystem paths.
- Cloud mode rejects reset and whole-database snapshot routes.
- Financial reversals and restore operations require idempotency, reason and audit trail.
- The same capability rules apply to direct API calls, not just the UI.

## 7. Safety boundary

This document is a design specification only. No middleware, endpoint, database policy, cloud resource, production data, application source behavior, installer, release, `main` or `pre-production` branch was changed by authoring this matrix.


## 4. Implementation status update

The first read-only business route is now implemented separately from the local server:
- GET /api/v2/tenants/:tenantId/shops/:shopId/profile requires an authenticated session, active tenant membership, active shop membership and shop.profile.read.
- It returns a safe DTO and omits bank/UPI details and regulatory license fields.
- The route is mounted only in cloudServer.ts and has real PostgreSQL 15/16 integration coverage.
- No write routes or other business resources are migrated yet. The remaining endpoint matrix stays a deny-by-default design contract.


The first implemented profile endpoints are:
- GET /api/v2/tenants/:tenantId/shops/:shopId/profile — requires shop.profile.read.
- PATCH /api/v2/tenants/:tenantId/shops/:shopId/profile — requires shop.profile.manage and Idempotency-Key; profile update, audit snapshot and replay response commit in one transaction. Same key/same payload replays; same key/different payload returns 409. Cashier denial and shop_owner success are covered by HTTP integration tests.

Both routes are mounted only in cloudServer.ts and are covered by real PostgreSQL 15/16 integration tests. No other business endpoint in this matrix should be treated as implemented.


The following party endpoints are also implemented:
- GET /api/v2/tenants/:tenantId/shops/:shopId/parties — party.read; safe search, party-type filter and bounded pagination.
- POST /api/v2/tenants/:tenantId/shops/:shopId/parties — party.manage; CSRF, Idempotency-Key, validation, audit snapshot and stored replay response.
- Opening balance is intentionally excluded from party creation until its ledger-entry posting flow is implemented.
Both endpoints are covered by PostgreSQL 15/16 HTTP integration tests. No party update/archive or ledger/payment endpoints are implemented yet.



Catalog and stock endpoints now implemented in the cloud-only API:
- GET /api/v2/tenants/:tenantId/shops/:shopId/items — catalog.read; name/SKU/barcode search with bounded pagination.
- GET /api/v2/tenants/:tenantId/shops/:shopId/items/barcode/:barcode — catalog.read; exact barcode lookup.
- POST /api/v2/tenants/:tenantId/shops/:shopId/items — catalog.manage; validated item creation, optional first barcode, audit and idempotency.
- PATCH /api/v2/tenants/:tenantId/shops/:shopId/items/:itemId — catalog.manage; partial item update with field validation, immutable base-unit guard after inventory history, positive-stock guard for disabling stock tracking, before/after audit and idempotent replay.
- PATCH /api/v2/tenants/:tenantId/shops/:shopId/items/:itemId/batches/:batchId — catalog.manage; batch metadata and sale/MRP snapshot updates with audited idempotency; batch number and purchase-cost changes are blocked after stock movement/balance history.
- POST /api/v2/tenants/:tenantId/shops/:shopId/items/:itemId/barcodes — catalog.manage; additional barcode registration with audit and idempotency.
- GET/POST /api/v2/tenants/:tenantId/shops/:shopId/godowns — stock.read / stock.adjust; list and create stock locations.
- GET /api/v2/tenants/:tenantId/shops/:shopId/stock — stock.read; current item/godown/batch balances.
- GET /api/v2/tenants/:tenantId/shops/:shopId/stock/movements — stock.read; append-only movement history.
- POST /api/v2/tenants/:tenantId/shops/:shopId/stock/adjustments — stock.adjust; one-time opening stock or reasoned in/out adjustment, atomic balance+movement+audit+idempotency.

Manager and stock_operator default roles include stock.adjust; cashier and viewer do not. Stock movement UPDATE/DELETE are revoked from billing_app_runtime. Item update/archive, barcode removal/primary reassignment, batch management, transfers, and invoice/purchase-driven stock posting are not implemented.
