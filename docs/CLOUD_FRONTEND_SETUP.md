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

These are connected cloud workflows, not placeholders. They have not yet been proven against a provisioned production-like database or browser-based end-to-end tests.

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
1. Apply migrations `001` through `012` in order using an administrative migration role.
2. Verify the runtime login is a non-superuser and has NOBYPASSRLS.
3. Configure the cloud API environment variables and allowed frontend origin.
4. Configure `VITE_CLOUD_API_BASE_URL`, build and deploy the cloud UI.
5. Run the PostgreSQL 15/16 integration suite and cloud UI smoke tests before inviting users.

## Production blockers still requiring completion

- Formal Sale Return and Purchase Return documents are now available in the Wine Shop cloud UI. They link to original wholesale invoices or supplier receipts, enforce remaining-quantity limits, update stock, post party-ledger reversals and retain audit/idempotency records. Stock Events are limited to breakage, wastage and stock adjustments.
- Complete non-liquor document modules beyond invoices (quotations, delivery challans, restaurant table/KOT orders, service requests, transfers, expenses, credit/debit notes and mode-specific screens). Shared non-liquor Product/Party/Stock and sales/purchase invoice/payment workflows are now connected.
- Expand browser E2E coverage beyond the current session-restoration, Wine Shop product edit/return, and general-mode product/party/stock smoke flows to purchase, rate cards, wholesale/counter sales, stock reconciliation, closing/reversal, reports, permissions and tenant/shop isolation.
- Complete production-like PostgreSQL acceptance testing after the database is provisioned; CI compilation and migration/schema validation are not a substitute for live acceptance.
- Review Maharashtra excise and tax rules against the actual licence category with a qualified domain professional. The system stores configurable tax/TCS metadata and does not infer statutory rates.
- Review deployment topology, backups, monitoring, secrets and disaster recovery.

Cloud Frontend Validation has passed after the formal return UI was added. PostgreSQL schema validation has also passed with migration `012`. Live API/database behavior still requires the PostgreSQL integration workflow to pass on the current commit and then target-environment acceptance.

Do not mark Phase 1 production-ready until the blockers above are resolved, the PostgreSQL 15/16 integration suite passes against the target database, browser E2E passes, operational controls are verified, and the relevant excise/tax review is signed off.
