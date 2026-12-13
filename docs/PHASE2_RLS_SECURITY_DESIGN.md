# Phase 2 — PostgreSQL Row-Level Security Design and Test Contract

**Status:** RLS migration draft and PostgreSQL 15/16 disposable-CI behavior tests are implemented; they are not applied to any application, cloud or production database.  
**Working branch:** `cloud-migration-phase1`.  
**Inputs:** `001_initial_schema_draft.sql`, `002_complete_business_modules_draft.sql`, tenant authorization matrix, endpoint capability matrix.

## 1. Objective and security boundary

PostgreSQL RLS is a second isolation boundary behind API authentication and capability authorization. It must prevent accidental cross-tenant and cross-shop reads/writes even when a repository query forgets a scope predicate.

RLS does **not** authenticate a human user by itself. PostgreSQL custom settings such as `app.user_id` are not cryptographic identity: any client holding the database credential can set them. Therefore:
- Only the trusted server API may hold the runtime database credential.
- React, Electron renderer, browser storage and customer devices must never receive database credentials.
- The API must authenticate its session, resolve active memberships from the database, then set transaction-local context.
- SQL injection remains a critical threat; use parameterized queries and narrow repository methods.
- The runtime role must not own protected tables, be a member of owner roles, or have `BYPASSRLS`.

## 2. Schema classification from current drafts

### Global identity tables
- `app_users`: global identity record; no tenant/shop columns. Default runtime policy should permit a user to read only their own safe identity row. User administration must use explicit service methods and safe DTOs; broad user-table access is not granted to ordinary runtime queries.
- Durable session/revocation storage is drafted in `app_sessions` and `app_password_reset_tokens` by `003_auth_sessions_draft.sql`. Session secrets are represented by 32-byte digests, not raw bearer tokens. Application authentication functions and middleware remain unimplemented.

### Tenant-scoped tables
- `tenants`
- `tenant_memberships`
- `shops` (tenant-owned, but a user must also have active tenant membership to list tenant shops)

Tenant-level row visibility requires the transaction tenant context to match and an active membership for the authenticated user. A tenant role alone does not grant shop operational access.

### Shop-scoped tables
All tables containing both `tenant_id` and `shop_id` in the two current DDL drafts are shop-scoped, including:
- `shop_memberships`, `business_profiles`, `shop_settings`
- parties, items, barcodes, batches, godowns, stock balances and movements
- invoices, invoice lines/charges, payments, allocations and miscellaneous transactions
- restaurant tables, orders, order lines and order charges
- liquor profiles, rate cards, purchase receipts/lines/charges, counter sales/lines and daily closings/lines
- party/loyalty ledgers, offers/applied offers, quotations/lines/charges, challans/lines/charges, stock transfers/lines
- document number sequences, migration mappings/runs, idempotency keys
- audit logs (special handling because `shop_id` is nullable)

For these rows, require all of:
1. `tenant_id = app.tenant_id` transaction context.
2. `shop_id = app.shop_id` transaction context.
3. The current authenticated user has active tenant membership for that tenant.
4. The current authenticated user has active shop membership for that exact shop.
5. Tenant and shop are active.

Do not treat `shop_memberships` as proof of membership by itself; membership status and tenant membership status must both be active.

## 3. Database roles

Use separate roles with least privilege:

| Role | Login | BYPASSRLS | Purpose |
|---|---:|---:|---|
| `billing_migration_owner` | No in application | No | Own schema/tables and run reviewed migrations through a controlled migration identity |
| `billing_rls_guard` | No | Yes, tightly controlled | Owner of narrowly scoped SECURITY DEFINER membership-check functions only; no login and no application grants |
| `billing_app_runtime` | No in CI draft | No | NOLOGIN test role used with `SET ROLE`; a separately provisioned API login role/credential is still required after provider review |
| `billing_readonly_ops` | Separate controlled credential | No | Optional operations diagnostics with explicitly scoped grants; not a tenant application identity |

The `BYPASSRLS` attribute on `billing_rls_guard` is a deliberate, high-risk exception needed only if helper functions must inspect membership tables without recursive RLS. It must be NOLOGIN, have no direct application credential, own only the reviewed helper functions, and receive no general table ownership or DDL privileges. If the chosen hosting provider cannot safely support this role model, use a reviewed alternative rather than silently weakening policies.

The runtime role:
- Must not own any protected table or schema.
- Must not be superuser or have `BYPASSRLS`.
- Must not be a member of migration owner, guard, or other privileged roles.
- Receives only required schema usage and table/sequence privileges.
- Must not receive broad grants on `app_users`, secrets, migration internals or audit mutation.
- Must not be allowed to create schemas, functions, extensions, triggers or policies.

Migrations and runtime access use separate credentials. Never put the migration-owner or RLS-guard credential in the API deployment.

## 4. Trusted transaction context

The API must establish context inside the same database transaction that performs all tenant/shop queries:

```sql
BEGIN;
SELECT set_config('app.user_id',   $1, true);
SELECT set_config('app.tenant_id', $2, true);
SELECT set_config('app.shop_id',   $3, true);

-- All tenant/shop reads and writes for this request happen here.
COMMIT;
```

The third argument `true` makes each setting transaction-local (equivalent in lifetime to `SET LOCAL`). Never use session-persistent `SET` on pooled connections.

Rules:
- Set context only after session authentication and active membership validation.
- Validate UUIDs in the API before binding them; database helper functions must fail closed for missing or malformed settings.
- Clear context automatically by ending/rolling back the transaction. A pooled connection must never carry a previous request's tenant/shop context into another request.
- A tenant-level request may set tenant context and leave shop context empty; shop tables must return no rows in that state.
- Reject requests that attempt to switch tenant/shop context halfway through a transaction.
- Do not run unscoped background jobs with the normal runtime role. Give each job a dedicated, explicitly scoped service identity and audit it.

## 5. Policy/function design

Before writing policy SQL, define and review these small helper functions in a locked private schema (for example `app_private`):
- `current_user_id()`: parse `app.user_id`; return NULL for missing/malformed context.
- `current_tenant_id()`: parse `app.tenant_id`; return NULL for missing/malformed context.
- `current_shop_id()`: parse `app.shop_id`; return NULL for missing/malformed context.
- `has_active_tenant_membership(tenant_id)`: true only for current user with active tenant membership and active tenant.
- `has_active_shop_membership(tenant_id, shop_id)`: true only when the active tenant membership, active shop membership and active shop all match.

Membership helper functions that query tables protected by RLS can recurse. If SECURITY DEFINER is used to avoid recursion:
- Own the functions with the dedicated NOLOGIN guard role, not the runtime role.
- Use a fixed safe `search_path` and fully qualified object names.
- Do not accept arbitrary SQL, table names or dynamic identifiers.
- Revoke EXECUTE from PUBLIC and grant it only to the runtime role.
- Return only booleans or the minimum required membership facts; never expose membership rows through helper functions.
- Review function ownership, grants and definitions in CI.

Policy templates:
- Tenant tables: row tenant ID must equal transaction tenant ID and `has_active_tenant_membership(tenant_id)` must be true.
- Shop tables: tenant and shop IDs must both equal transaction context and `has_active_shop_membership(tenant_id, shop_id)` must be true.
- `app_users`: self-row read only for ordinary runtime access; writes through narrowly scoped authentication/user-management services.
- `audit_logs`: tenant context and active tenant membership are required; if `shop_id` is non-NULL, require exact shop context and active shop membership. Ordinary runtime role gets INSERT only through audited service flow; no UPDATE/DELETE.
- `idempotency_keys`: exact tenant/shop scope; do not allow cross-shop key lookup.
- All policies use both `USING` and `WITH CHECK` where applicable. INSERT/UPDATE must reject rows whose tenant/shop values differ from the validated context.
- Enable and FORCE RLS on every tenant-owned table. Missing policy or missing context must result in no rows / denied writes, not a permissive fallback.

Do not create a generic “tenant owner bypass” policy. Tenant owner still needs explicit shop membership for operational shop data, unless a deliberate owner-to-shop membership provisioning rule is approved and represented by membership rows.

## 6. Required schema changes before implementation

1. Add durable `app_sessions` (or equivalent) with hashed opaque token, user ID, expiry, revocation timestamp, creation metadata and indexes. Do not store raw bearer tokens.
2. Decide whether tenant owners are automatically provisioned as shop members; current role matrix leaves this open.
3. Define user-management and membership-management service paths that do not grant ordinary users broad access to `app_users`.
4. Define a dedicated, auditable mechanism for tenant provisioning and migration jobs; no generic runtime RLS bypass.
5. Decide whether audit logs with NULL `shop_id` are tenant events or system events and define who may read them.
6. Define exact table/column grants alongside row policies. RLS does not replace SQL privileges or prevent access to ungranted columns.
7. Confirm provider support for custom roles, `BYPASSRLS`, FORCE RLS and role membership semantics before selecting the final deployment target.

## 7. PostgreSQL 15/16 RLS test matrix

Run on disposable PostgreSQL 15 and 16 databases using the real non-owner runtime role. Never use the schema owner or CI superuser to claim RLS is working.

### Fixture topology
- Tenant A with Shop A and Shop B.
- Tenant B with Shop C.
- User A is active in Tenant A and Shop A only.
- User B is active in Tenant A and Shop B only.
- User C is active in Tenant B and Shop C only.
- User D is a tenant member in Tenant A but has no shop membership.
- User E is a viewer in Shop A.
- Include suspended tenant membership, suspended shop membership and inactive shop fixtures.

### Required positive tests
1. User A with Tenant A / Shop A context can read and write permitted Shop A rows.
2. User B can access Shop B but cannot access Shop A.
3. User C can access Shop C in Tenant B.
4. A tenant member with tenant context can read only permitted tenant-level metadata.
5. A valid tenant-level context without shop context sees no shop operational rows.
6. A viewer can read rows granted by SQL privileges/policies but writes are denied by grants and capability service layer.

### Required negative tests
1. No `app.user_id`, tenant or shop context: no tenant/shop rows and all writes denied.
2. Malformed UUID context: fail closed, not a cast error that leaks data.
3. User A selects Tenant B / Shop C: no rows and no writes.
4. User A selects Shop B in Tenant A without Shop B membership: no rows and no writes.
5. Tenant member without shop membership cannot access any shop-scoped row.
6. Suspended/removed tenant membership cannot access tenant or shop data.
7. Suspended/removed shop membership cannot access that shop.
8. Inactive/suspended tenant or shop cannot be accessed.
9. INSERT with another tenant/shop ID fails RLS WITH CHECK.
10. UPDATE attempting to move a row to another tenant/shop fails.
11. DELETE outside current scope affects zero rows.
12. Runtime role cannot disable RLS, alter policies, create privileged functions or SET ROLE to owner/guard.
13. Runtime role is not owner, not superuser, and has no BYPASSRLS.
14. `FORCE ROW LEVEL SECURITY` applies to table owner in ordinary table access tests; migration/guard exceptions are explicitly tested.
15. Pooled connection reused after COMMIT/ROLLBACK has no prior transaction context.
16. Audit log INSERT is scoped; UPDATE/DELETE by runtime role is denied.
17. `app_users` cannot be enumerated by a normal shop user.
18. A shop owner without an explicit membership row cannot access a shop merely because their tenant role is owner.

### Test harness requirements
- Use explicit `SET ROLE billing_app_runtime` for RLS assertions.
- Assert role attributes from `pg_roles` and ownership via `pg_class`/information schema.
- Test both visible row counts and denied writes.
- Use separate transactions for each context so transaction-local settings are exercised.
- For expected errors, catch only the intended SQLSTATE (RLS violation/insufficient privilege); do not swallow unrelated failures.
- CI must fail if any tenant/shop table in the DDL inventory is not RLS-enabled and FORCE RLS.
- CI must fail if a new tenant-owned table is added without an explicit classification and policy.

## 8. CI rollout sequence

1. Keep existing schema-constraint workflow unchanged as the baseline.
2. Add a separate RLS draft migration only after session/context contract and role design are approved.
3. Extend disposable PostgreSQL 15/16 jobs to create test roles, apply schema and RLS migration, seed isolated fixtures, and run assertions as `billing_app_runtime`.
4. Include catalog assertions for every protected table, FORCE RLS, policy presence, helper function owner/search_path/execute grants, runtime role attributes and forbidden role memberships.
5. Run negative tests in independent transactions and verify connection reuse behavior.
6. Add a CI check that compares the schema table inventory against an explicit RLS classification list.
7. Only after CI passes, implement API transaction-context middleware and repository transaction wrappers; then add API integration tests.

## 9. Exit criteria

RLS design is not considered implemented until:
- Session storage and trusted request-context lifecycle are defined.
- All tables are classified and covered by deny-by-default policies.
- Runtime role is verified as non-owner / NOLOGIN? No: runtime must LOGIN for API, but must be non-owner and NOBYPASSRLS.
- Helper function ownership and grants are independently verified.
- PostgreSQL 15 and 16 RLS positive and negative tests pass under the runtime role.
- API integration tests prove the server sets context only after authentication and membership validation.
- Connection pooling tests prove context cannot leak across requests.

## 10. Current limitations and safety boundary

The current schema drafts contain no durable session table and no RLS policies. The tenant-owner-to-shop membership rule and provider role capabilities are unresolved. Therefore this document deliberately does not add policy SQL or alter existing DDL.

This commit changes documentation only. It does not create a cloud database, credentials, roles, policies, API middleware, application code, production data, installer or release, and does not modify `main` or `pre-production`.


## 11. RLS draft implementation and CI result — 2026-12-03

The policy draft now exists at `docs/sql/004_rls_security_draft.sql`. It enables and forces RLS for the complete 54-table inventory from schema drafts 001–003 and defines:
- Fail-closed parsing of transaction-local user, tenant and shop UUID context.
- Active tenant and active shop membership predicates.
- Separate policies for global identity, tenant metadata, shop membership, operational shop tables, append-only audit logs and user-owned sessions.
- A NOLOGIN `billing_rls_guard` BYPASSRLS role owning only the two SECURITY DEFINER membership predicates. It receives only the membership-table SELECT privileges required by those functions.
- A NOLOGIN, NOBYPASSRLS `billing_app_runtime` role for disposable CI impersonation. Direct access to `app_users` and password-reset tokens is not granted; tenant/shop membership rows are not writable by this role.

The test file `docs/sql/tests/003_rls_behavior_tests.sql` asserts the RLS catalog inventory, FORCE RLS, role attributes, helper ownership, forbidden role memberships and selected positive/negative isolation behaviors.

**Verified CI:** [Run #19](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47116737155) passed on PostgreSQL 15 and 16. Both jobs passed all 13 execution steps, including applying RLS draft 004 and running the RLS behavior tests.

A first attempt, run #17, failed because the guard role could not execute `current_user_id()` from the SECURITY DEFINER predicate. The failure was diagnosed from job logs, fixed with a narrow EXECUTE grant, and re-run successfully in #19.

This is not yet full production-ready authorization. Remaining gates include inactive/suspended membership tests, API authentication/session middleware, transaction-context enforcement in pooled API connections, password-reset SECURITY DEFINER functions, column-level grants review, business capability checks, provider-specific role support and an application integration test suite. No cloud database, credentials, application routes, production data or release were changed.


The inventory follow-up added `shop_install_metadata` to the RLS enable/FORCE and shop-scope policy arrays. The test now compares the complete public base-table catalog against the explicit 54-table inventory so a future table cannot silently be omitted. Run #22 passed on PostgreSQL 15/16; run #23 adds the new catalog completeness assertion (PostgreSQL 15 passed; PostgreSQL 16 was still running at the time of this update).


## 12. Expanded membership/session behavior coverage — verified

The RLS test suite now additionally covers:
- Tenant member with no shop membership cannot access operational rows.
- Suspended tenant membership cannot access shop data.
- Suspended shop membership cannot access shop data.
- An inactive shop cannot be accessed even when a shop-membership row is active.
- Missing context denies shop INSERT.
- Session RLS permits a user to create/read their own session row but rejects a session row for another user.
- Runtime role cannot UPDATE or DELETE audit records.
- The public base-table catalog is compared against the explicit 54-table RLS inventory to catch newly added tables omitted from policy coverage.

**Final CI:** [Run #27](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47117957343) passed completely on PostgreSQL 15 and PostgreSQL 16. Both jobs passed all workflow steps, including the expanded RLS behavior tests.

The earlier test-only failures were corrected and re-run; no failure was waived or treated as success. This still does not prove the future Express API sets trusted context correctly. API session middleware, transaction-bound context, capability checks, provider-specific deployment roles and end-to-end pooled-connection tests remain the next implementation gate.
