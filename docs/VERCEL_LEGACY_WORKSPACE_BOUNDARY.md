# Vercel Legacy Workspace Boundary

## Default behavior

The Vercel request handler serves the PostgreSQL-backed cloud API routes (`/api/auth/*`, `/api/context/*`, and `/api/v2/*`) through the cloud application. It no longer falls through to the legacy Express JSON workspace by default.

The legacy workspace is a single global JSON state (`db.json`, sessions, install lock, and cloud-sync configuration). It is not tenant/shop-scoped and must not be used as the persistence layer for a multi-tenant SaaS deployment. Therefore, all requests that would fall through to that legacy workspace receive HTTP 503 with `LEGACY_WORKSPACE_DISABLED` unless an operator explicitly opts in.

## Temporary migration switch

`BOH_ENABLE_LEGACY_VERCEL_WORKSPACE=true` (or `1`) temporarily restores the old Vercel fallback. This switch is for isolated migration/staging diagnostics only. It re-enables shared legacy workspace behavior and is **not safe for a production multi-tenant deployment**. Do not set it on the production Vercel project.

## Compatibility

- Electron and local Node deployments are unchanged; they do not use `vercelHandler` and continue using their local on-disk workspace.
- PostgreSQL cloud APIs continue through the existing cloud handler and retain their runtime database-role checks.
- Vercel legacy endpoints—including username/password local POS APIs, `/api/db`, developer enrollment, licensing fallback, and public restaurant QR menu/order APIs—are unavailable by default until each is migrated to a tenant/shop-scoped cloud implementation.
- The developer portal UI may still load, but its legacy `/api/enrollment/*` operations will return the boundary response until a dedicated cloud control-plane API is implemented.

## Required follow-up before re-enabling any route

1. Replace global JSON state with tenant/shop-scoped PostgreSQL repositories and verified tenant context.
2. Move developer enrollment/licensing to a separately authorized control-plane API with durable storage.
3. Replace public table QR identifiers with signed, expiring, tenant/shop/table-scoped tokens; resolve item names and prices server-side.
4. Add integration tests proving cross-tenant reads and writes are rejected.
5. Remove the temporary opt-in and legacy Vercel bridge after migration.
