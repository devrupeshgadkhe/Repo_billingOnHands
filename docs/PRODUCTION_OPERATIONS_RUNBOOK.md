> **Live environment note (2026-12-25):** The active database is Supabase PostgreSQL 17.12 project `eopbuxayflecxeusvhyi`; migrations 001–027 are already applied. Production Vercel deployment exists but `/health/ready` currently returns 503 `runtime_role_unverified`. This runbook's generic pre-production steps must be read with [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md); do not repeat migrations 001–027 on the active project. No production/customer data writes are authorized by this note.

# Cloud API Production Operations Runbook

This runbook applies only to the isolated Cloud API. The Electron/local JSON application is a separate runtime and is not packaged in `Dockerfile.cloud`.

## Runtime artifact

- Build: `docker build -f Dockerfile.cloud -t billing-on-hand-cloud-api:<release> .`
- Container listens on `CLOUD_PORT` (default 8080).
- Liveness: `GET /health`.
- Readiness: `GET /health/ready` (checks PostgreSQL connectivity).
- The container runs as the unprivileged `node` user.
- The cloud image uses `package.cloud.json`; it does not install Electron or the desktop application.

## Required secrets and configuration

Set these values in the deployment platform's secret/environment manager. Never commit real values or bake them into the image.

| Variable | Requirement |
|---|---|
| `CLOUD_DATABASE_URL` | PostgreSQL runtime login URL; must include `sslmode=require`, `verify-ca` or `verify-full`. |
| `CLOUD_ALLOWED_ORIGINS` | Comma-separated exact HTTPS origins, e.g. `https://app.example.com`; no paths or wildcard origins. |
| `CLOUD_TRUST_PROXY_HOPS` | Explicit integer from 0 to 10 matching the actual trusted reverse-proxy chain. |
| `CLOUD_PORT` | Optional listener port; defaults to 8080. |

The runtime database login must be a non-superuser, must not have `BYPASSRLS`, and must be a member of `billing_app_runtime`. Startup refuses an unsafe login. Use a separate administrative migration login for DDL; never use that login in `CLOUD_DATABASE_URL`.

Terminate public TLS at a trusted ingress/load balancer. Do not expose the database publicly beyond the deployment's approved network policy. Restrict ingress to HTTPS and the health endpoints required by the platform.

## Database rollout

1. Create a new database and a separate least-privilege runtime login.
2. For a new/disposable database only, review and apply the complete current migration sequence in `docs/sql` in numeric order (currently through migration 027). The active Supabase project already has migrations 001–027 recorded; do not reapply them there.
3. Run `PostgreSQL Schema Draft Validation` and `Cloud Authentication PostgreSQL Integration` against the target PostgreSQL major version before allowing application traffic.
4. Verify the runtime login can connect, is a member of `billing_app_runtime`, is not superuser and has no RLS bypass.
5. Confirm the tenant/shop seed process uses approved onboarding credentials and never a shared superuser.

Do not edit an already-applied migration. Add a new numbered migration for subsequent schema changes.

## Backup and recovery requirements

Before production onboarding, the database provider must have:
- Automated encrypted backups and point-in-time recovery (PITR) enabled for the selected retention period.
- Documented RPO and RTO approved by the business owner.
- A restore target isolated from production.
- A successful restore drill using a recent backup, including migration-version verification and application smoke tests.
- A documented procedure to pause writes, restore, validate tenant/shop counts and balances, and reopen traffic.

A backup configuration is not accepted as complete until a restore has been executed and recorded. Keep backup credentials separate from application credentials. Never use the application runtime login for backup administration.

## Deployment and rollback

1. Build the immutable image and record its source commit SHA.
2. Deploy to a staging environment connected to a disposable/staging database.
3. Wait for `/health/ready` to report ready.
4. Run the browser smoke tests and PostgreSQL integration suite against staging.
5. Review logs, database connections, error rate and latency before promoting the same image digest.
6. For rollback, redeploy the last known-good image. Do not automatically reverse schema migrations; use a forward-fix migration or restore procedure approved by the database owner.

## Verification commands

```bash
npm install --no-audit --no-fund
npm run lint
npm run test:cloud
npm run build
npm run test:e2e:cloud
docker build -f Dockerfile.cloud -t billing-on-hand-cloud-api:local .
```

The Playwright browser suite uses mocked API responses for UI navigation and form smoke coverage. The PostgreSQL integration workflow separately exercises the backend against real PostgreSQL 15 and 16 services.

## Monitoring and incident response

- Alert on readiness failures, repeated 5xx responses, database connection exhaustion, elevated latency, and failed scheduled backups.
- Retain structured application and ingress logs without passwords, cookies, CSRF tokens, full payment references or customer secrets.
- Rotate runtime credentials after suspected exposure; invalidate affected sessions as part of incident containment.
- Review audit logs for privileged operations, stock adjustments, invoice posting, return documents and daily-close reversals.
- Reconcile invoice totals, party-ledger balances and stock movements after any restore or incident.

## Business and statutory sign-off

Before enabling a real Wine/Liquor Shop:
- Have a Maharashtra excise professional review the applicable licence, stock register, permitted pack sizes, sales restrictions, and reporting obligations.
- Have a GST/accounting professional review purchase tax/TCS treatment, invoice and return documents, tax calculations and ledger presentation.
- Obtain business-owner approval for permissions, day-close ownership, reversal policy and retention periods.

The software team cannot self-certify statutory compliance. Record the reviewers, date, scope and outcome before production activation.

## Release gate

A release is eligible for production only when all automated CI workflows pass on the exact release commit, staging API/database acceptance passes, backup restore is demonstrated, monitoring and rollback are configured, and the business/statutory sign-offs above are recorded.
