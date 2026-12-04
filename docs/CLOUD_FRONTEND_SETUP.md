# Cloud Workspace Frontend — Setup and Readiness

## Current implementation boundary

The cloud UI is a separate Vite entry at `/cloud.html`. The existing `/index.html` entry continues to load the local-first application. The Electron startup path, local JSON database and local authentication are not redirected to the cloud UI.

The cloud frontend currently includes:
- HTTPS + CSRF bootstrap and cookie-based cloud sign-in.
- Authenticated organization and shop discovery.
- Organization/shop selection.
- Wine Shop-only workspace guard.
- Wine Shop product listing, search and create workflow.
- Cloud API client with credentialed requests, CSRF header and idempotency keys.
- Separate CI validation for TypeScript and the production multi-page build.

The remaining cloud transaction screens (purchase inward, rate cards, wholesale sale, counter sale, stock events, daily close and reports) must be connected before calling the user interface complete. Their backend APIs remain available and protected. The current placeholder pages do not submit transactions.

## Build and access

- Local app: `/` (unchanged)
- Cloud app: `/cloud.html`
- Build: `npm run build`
- TypeScript check: `npm run lint`

The cloud page is intentionally not exposed from the local Electron menu. Deploy it only as a separate cloud web experience after the cloud API has been configured.

## Required frontend configuration

Set the Vite build variable:

- `VITE_CLOUD_API_BASE_URL`: HTTPS base URL of the cloud API, without a trailing slash. If the cloud UI and API share the same origin, leave it empty.

Build the cloud frontend after setting the variable. The value is embedded at build time and must never contain database credentials or server secrets.

## Required cloud API configuration

The cloud API must be configured separately with:
- `CLOUD_DATABASE_URL`: TLS PostgreSQL connection string for the restricted runtime database role.
- `CLOUD_ALLOWED_ORIGINS`: exact HTTPS origin of the cloud frontend (scheme + host + optional port, no path).
- `CLOUD_TRUST_PROXY_HOPS`: explicit trusted proxy hop count.
- Shared rate-limit storage and the other server runtime settings documented in `docs/PHASE2_CLOUD_API_BOOTSTRAP.md`.

The API and frontend should be deployed on the same site (for example, sibling subdomains under one registrable domain) so the secure SameSite=Lax cookies are sent by browsers. Do not weaken cookie settings to make unrelated cross-site deployments work.

## Database remains deferred

No Neon project, database, credentials, tenant, shop or user is provisioned by this frontend work. Once a Neon database is created later:
1. Apply migrations `001` through `011` in order using an administrative migration role.
2. Verify the runtime login is a non-superuser and has NOBYPASSRLS.
3. Configure the cloud API environment variables and allowed frontend origin.
4. Configure `VITE_CLOUD_API_BASE_URL`, build and deploy the cloud UI.
5. Run the PostgreSQL 15/16 integration suite and cloud UI smoke tests before inviting users.

## Production blockers still requiring completion

- Complete guided frontend workflows for all liquor transactions and reports.
- Connect cloud product/party/stock and shared business screens for non-liquor modes.
- Implement formal sale/purchase return documents with party-ledger reversals.
- Add browser E2E coverage for login, tenant/shop isolation, product creation, purchase, sales, stock reconciliation, closing and reports.
- Review Maharashtra excise and tax rules against the actual licence category with a qualified domain professional. The system stores configurable tax/TCS metadata and does not infer statutory rates.
- Review deployment topology, backups, monitoring, secrets and disaster recovery.

Do not mark Phase 1 production-ready until these items are resolved and the database-backed acceptance suite passes.
