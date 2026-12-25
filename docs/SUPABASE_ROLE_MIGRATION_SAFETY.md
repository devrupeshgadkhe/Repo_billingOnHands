# Supabase / Managed PostgreSQL Migration Safety

**Status (2026-12-25):** migrations 001–027 have been applied to the active Supabase PostgreSQL 17.12 project. CI now includes PostgreSQL 17 validation. Production runtime readiness remains unverified; see [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md).

## Defect corrected by this change

The previous `scripts/migrate-supabase.ts` implementation stripped `CREATE ROLE`, `SET ROLE`, and `ALTER ... OWNER TO` statements before applying migrations. That behavior could leave `SECURITY DEFINER` functions owned by the migration login rather than the restricted `billing_rls_guard` role. It also allowed a migration to be marked applied without proving the intended role/ownership model.

The corrected runner applies the SQL migrations as authored and performs post-migration checks:

- `billing_migration_owner`: NOLOGIN, NOBYPASSRLS, non-superuser.
- `billing_rls_guard`: NOLOGIN, BYPASSRLS, non-superuser.
- `billing_app_runtime`: NOLOGIN, NOBYPASSRLS, non-superuser.
- Every `SECURITY DEFINER` function in `app_private` must be owned by `billing_rls_guard`.
- Migration history is stored in the private `boh_migrations` schema, not in `public`, so the metadata table cannot bypass or pollute the application's explicit RLS table inventory. Existing `public._boh_schema_migrations` history is migrated and the old table is dropped.

Migration 018 repairs ownership for databases where earlier migrations were already marked applied after the old runner stripped ownership statements.

## PostgreSQL schema ownership requirement

PostgreSQL requires the target owner to have CREATE privilege on the containing schema during a function ownership transfer. Migrations 006, 007, 016 and 017 now grant `CREATE` to `billing_rls_guard` only for the ownership-transfer statements and revoke it immediately afterwards. Migration 018 performs the same temporary grant while repairing existing functions.

## Migration connection and TLS

Run migrations using a dedicated administrative migration connection, not the application runtime connection. The migration identity must be allowed to create the reviewed roles and assign function ownership. If the provider does not permit this, the migration stops rather than silently weakening ownership.

Managed database URLs must use `sslmode=require`, `verify-ca`, or `verify-full`. The only insecure exception is the explicit `MIGRATION_ALLOW_INSECURE_LOCAL_DB=1` test override, and it is accepted only for loopback hosts.

The application connection remains a separate login role that is a member of `billing_app_runtime`. Do not use the migration login, `billing_rls_guard`, or a superuser as `CLOUD_DATABASE_URL`.

## Validation

The PostgreSQL 15/16 workflow now invokes the actual `npm run db:migrate` runner against disposable databases, applies migrations 001–018, then checks:

- Full public-table RLS inventory and cross-tenant/shop isolation.
- Security-definer ownership by the restricted guard role.
- Tenant discovery, catalog/stock, restaurant-order, and selective remote-subscription behavior.
- Real authentication/session HTTP flows using the runtime role.

CI success is evidence against disposable PostgreSQL only. It does not prove the target Supabase project's privileges, data migration, backups, or production deployment. Before production use, take a verified backup and run this exact migration on a disposable project with the same provider/role model.


## Active Supabase rollout checkpoint — 2026-12-25

- Active project ref: `eopbuxayflecxeusvhyi`, PostgreSQL 17.12, region `ap-south-1`.
- Repository migrations 001–027 were applied and 27 filenames were recorded in `boh_migrations.schema_migrations`.
- Last verified: 74 public tables with RLS enabled+forced, 71 policies, 0 application rows; Supabase Issues had no warning/critical findings.
- `billing_app_login` role-catalog metadata matches the intended least-privilege shape. This administrative metadata query is not equivalent to an actual login/connection test as that role.
- Vercel Production `/health/ready` currently returns 503 `runtime_role_unverified`; do not call runtime connectivity verified until it returns 200. Keep passwords out of chat and repository docs.
