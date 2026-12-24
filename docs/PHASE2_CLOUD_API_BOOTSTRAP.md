# Cloud API Bootstrap — Phase 2

## Scope

The cloud API is a separate Express application. It does not import or start the local server.ts, Electron, Vite, JSON database persistence, backup jobs, or local business routes. The existing desktop application remains the default and is not switched to cloud mode by the presence of cloud environment variables.

The cloud bootstrap currently mounts:
- GET /health
- /api/auth/* — CSRF bootstrap, login and logout
- GET /api/context/tenants — authenticated user's active tenant memberships
- GET /api/context/tenants/:tenantId/shops — active shops for which the user has explicit active shop membership

No operational billing, stock, restaurant or liquor APIs are mounted yet.

## Required environment

| Variable | Requirement |
|---|---|
| CLOUD_DATABASE_URL | PostgreSQL URL using a dedicated API login that is a member of billing_app_runtime; TLS sslmode=require or stronger |
| CLOUD_ALLOWED_ORIGINS | Comma-separated exact HTTPS origins, no wildcard, path, query or fragment |
| CLOUD_TRUST_PROXY_HOPS | Explicit integer from 0 to 10 matching the exact trusted reverse-proxy hop count |
| CLOUD_PORT | Optional listener port; defaults to 8080 |

Do not use the migration-owner or RLS-guard credentials for CLOUD_DATABASE_URL. The connection must be tested as a non-superuser, NOBYPASSRLS login that is a member of billing_app_runtime. Startup checks this condition and fails before opening the listener if it is not satisfied.

## Commands

- Local cloud-only development: npm run cloud:dev
- Build cloud-only server bundle: npm run build:cloud
- Start built cloud-only server: npm run cloud:start

These commands are separate from npm run dev, npm run build, Electron packaging and the local JSON data path.

## Security boundaries

- Credentialed CORS is limited to CLOUD_ALLOWED_ORIGINS.
- The cloud API trusts only the explicitly configured proxy hop count.
- Authentication cookies are Secure, HttpOnly and SameSite=Lax.
- Tenant/shop discovery derives the user only from a validated server-side session.
- Discovery SQL functions return only active memberships belonging to the current authenticated user; they accept no caller-supplied user ID.
- Tenant/shop discovery does not persist a selected shop. Every future shop-scoped business request must validate membership and execute inside a transaction-local RLS context using withTenantTransaction.
- The API does not run migrations or create a database at startup.

## Current limitations

This is a cloud-only bootstrap and authenticated context-discovery stage, not a production-ready cloud migration. No Neon project, database, secret, public deployment or operational business API has been provisioned. Local persistence and Electron continue to work as before.
