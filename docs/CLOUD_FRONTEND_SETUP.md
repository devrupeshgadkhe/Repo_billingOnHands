# Cloud Workspace Frontend — Setup and Readiness

## Current implementation boundary

The cloud UI is a separate Vite entry at `/cloud.html`. The existing `/index.html` entry continues to load the local-first application. The Electron startup path, local JSON database and local authentication are not redirected to the cloud UI.

The cloud frontend currently includes:
- HTTPS + CSRF bootstrap and cookie-based cloud sign-in, including session restoration after page reload.
- Authenticated organization and shop discovery and organization/shop selection.
- Shared Product Master, Party Master (create/edit), Stock Management and Business Reports screens for non-liquor business modes, using the same tenant/shop-scoped APIs.
- Shared non-liquor Sales & Purchase Invoices with GST/non-GST line calculations, discounts, cash/UPI/bank/card/cheque/other payment allocations, stock movements, party-ledger postings, later invoice-balance settlement and invoice/tax/payment/outstanding/stock reports.
- Wine Shop-only operational workspace guard.
- Wine Shop product listing, search and create workflow.
- Purchase Inward with bottle/case quantities and configurable charge/tax/TCS metadata.
- Generic and party-specific Rate Cards with effective dates.
- Wholesale Sales with rate-card resolution and permission-gated manual overrides.
- Counter Sales with cash, UPI, card and other payment splits.
- Stock Events for breakage, wastage, sale/purchase return stock movements and adjustments.
- Daily Closing with physical bottle counts, immutable close records and owner-only reversal.
- Date-filtered purchase, counter sale, wholesale, outstanding, stock valuation, closing, tax/TCS and P&L reports.
- Cloud API client with credentialed requests, CSRF header and idempotency keys.
- CI validation for TypeScript, the production multi-page build, Playwright Chromium browser flows for cloud session restoration, Wine Shop product editing and formal Sale Return, plus general-mode product/party create-edit/stock/invoice/payment/report workflows.
- Separate `Dockerfile.cloud` and minimal `package.cloud.json` for the Cloud API container, database-backed `/health/ready` endpoint and container healthcheck. See `docs/PRODUCTION_OPERATIONS_RUNBOOK.md` for environment, rollout, backup, restore and rollback requirements.

These are connected cloud workflows, not placeholders. The active Supabase database is provisioned, but these workflows have not yet been accepted against it: the Production runtime readiness check currently returns HTTP 503 `runtime_role_unverified`. Browser E2E coverage is also incomplete; see the current status and blockers below.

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

## Current Supabase database and deployment status (2026-12-25)

The Cloud database is no longer deferred or a Neon target. The active managed database is Supabase project `Billing-On-Hands` (`eopbuxayflecxeusvhyi`), PostgreSQL 17.12 in `ap-south-1`. Repository migrations `docs/sql/001` through `027` have been applied; the migration history contains 27 entries. Last verified inventory: 74 public tables, all RLS enabled and forced, 71 policies, and 0 application rows.

The Vercel Production project `billing-on-hands-cloud` has the required environment-variable keys, including `CLOUD_DATABASE_URL`; secret values are not read by routine audits. A Production deployment is READY, but its actual `GET /health/ready` check returned HTTP 503 `runtime_role_unverified`. Therefore database connectivity and the runtime role assertion are not yet accepted. See [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md) for exact IDs, CI evidence and next steps.

For this repository's dedicated Cloud API, `src/server/cloud/cloudServerConfig.ts` reads `CLOUD_DATABASE_URL`, requires TLS, and the runtime must authenticate as the restricted `billing_app_login` member of `billing_app_runtime`. Do not use a superuser or migration/guard role. Never place real credentials in source or documentation.

## Production blockers still requiring completion

- Formal Sale Return and Purchase Return documents are now available in the Wine Shop cloud UI. They link to original wholesale invoices or supplier receipts, enforce remaining-quantity limits, update stock, post party-ledger reversals and retain audit/idempotency records. Stock Events are limited to breakage, wastage and stock adjustments.
- Complete non-liquor document modules beyond invoices (quotations, delivery challans, restaurant table/KOT orders, service requests, transfers, expenses, credit/debit notes and mode-specific screens). Shared non-liquor Product/Party/Stock and sales/purchase invoice/payment workflows are now connected.
- Expand browser E2E coverage beyond the current session-restoration, Wine Shop product edit/return, and general-mode product/party/stock smoke flows to purchase, rate cards, wholesale/counter sales, stock reconciliation, closing/reversal, reports, permissions and tenant/shop isolation.
- Complete production-like PostgreSQL acceptance testing against the active Supabase project after the Vercel runtime connection/role verification is fixed; CI compilation and disposable-database migration/schema validation are not a substitute for live acceptance.
- Review Maharashtra excise and tax rules against the actual licence category with a qualified domain professional. The system stores configurable tax/TCS metadata and does not infer statutory rates.
- Review deployment topology, backups, monitoring, secrets and disaster recovery.

Cloud Frontend Validation has passed after the formal return UI was added. PostgreSQL schema validation has also passed with migration `012`. Live API/database behavior still requires the PostgreSQL integration workflow to pass on the current commit and then target-environment acceptance.

Do not mark Phase 1 production-ready until the blockers above are resolved, the PostgreSQL 15/16 integration suite passes against the target database, browser E2E passes, operational controls are verified, and the relevant excise/tax review is signed off.
