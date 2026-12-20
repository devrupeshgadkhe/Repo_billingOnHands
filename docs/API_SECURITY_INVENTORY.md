# API Endpoint and Security Inventory

Audit date: 2026-12-03  
Audited source: `main` at `524a91b1bbc847f72650b6d27c8a0ef39640c6b0`  
Server: `server.ts` (4,899 lines)  
Status: Read-only source inspection; no live penetration test was performed.

## Security baseline

- Express configures JSON/urlencoded parsers and a custom CORS middleware.
- CORS currently returns `Access-Control-Allow-Origin: *`.
- No global authentication middleware was found before route registration.
- The inspected route handlers do not establish a verified authenticated principal or enforce tenant/shop membership.
- Therefore, treat every data/admin endpoint below as **unauthenticated at the API layer until proven otherwise**. UI login/role visibility is not server-side authorization.
- `GET /api/db` returns the complete `DatabaseState`, including user records.
- Password login compares the stored `passwordHash` value directly to the submitted password; registration/user creation store the submitted value as-is.
- Login session token format is predictable (`session_<username>_<timestamp>`).
- `writeDb()` catches filesystem errors and does not rethrow/return failure, so callers may respond success after a failed write.
- `readDb()` falls back to demo data and a default admin account if reading/parsing fails. This must not be allowed to mask database corruption in a production migration.

## Route inventory

The following routes were found in `main/server.ts`. All routes except health/version/static assets and carefully controlled first-run/login flows require server-side authentication and authorization.

| Area | Method and path | Required protection / notes |
|---|---|---|
| Authentication | POST `/api/auth/login` | Public entry point; rate-limit, secure password verification, issue opaque expiring session |
| Authentication | POST `/api/auth/register` | Must be closed after controlled first-owner setup; never open public registration |
| Authentication | POST `/api/auth/update` | Authenticated self-service/admin-only; validate old credentials and permissions |
| Users | GET `/api/users` | Owner/admin only; return safe DTOs, never password fields |
| Users | POST `/api/users` | Owner/admin only; hash password before storage |
| Users | PUT `/api/users/:userName` | Owner/admin only; prevent privilege escalation |
| Users | DELETE `/api/users/:userName` | Owner/admin only; audit and prevent deleting last owner |
| Installation | GET `/api/install-status` | Public only if it reveals no sensitive installation details |
| Installation | POST `/api/install/setup` | One-time setup token/local bootstrap guard; prevent remote reinitialization |
| Database | GET `/api/db` | Critical: remove unrestricted whole-database response; replace with scoped APIs |
| Database | GET `/api/db/backup` | Owner-only export; audit and protect sensitive data |
| Backup | GET `/api/backups` | Owner-only; do not expose webhook URL or other secrets |
| Backup | GET `/api/backups/config` | Owner-only; redact webhook secret |
| Backup | POST `/api/backups/config` | Owner-only; validate destination and prevent SSRF |
| Backup | POST `/api/backups/token` | Authenticated token registration; never log token or trust arbitrary email |
| Backup | POST `/api/backups/trigger` | Owner/admin only; rate-limit and verify remote receipt |
| Backup | GET `/api/backups/download/:filename` | Owner-only; validate tenant ownership and file identity |
| Backup | POST `/api/backups/restore/:filename` | Highly privileged; require confirmation, pre-restore snapshot, validation and audit |
| Database | POST `/api/db/restore` | Highly privileged; validate schema and tenant scope |
| Database | POST `/api/db/reset` | Local owner-only/test-only; never expose to cloud tenants |
| Database | POST `/api/db/hard-reset` | Critical destructive operation; local-only or strongly gated |
| Business | POST `/api/business` | Authenticated shop owner; tenant/shop scope |
| Business | POST `/api/business/switch-vertical` | Owner-only; validate data compatibility and audit |
| Settings | GET `/api/settings` | Authenticated shop membership; redact secrets |
| Settings | POST `/api/settings` | Owner/admin permission; validate settings |
| Items | POST `/api/items` | Shop-scoped catalog permission |
| Items | DELETE `/api/items/:id` | Shop-scoped permission; block unsafe deletion of referenced items |
| Parties | POST `/api/parties` | Shop-scoped permission |
| Parties | POST `/api/parties/:id/loyalty-adjust` | Elevated permission; reason and audit record |
| Parties | DELETE `/api/parties/:id` | Shop-scoped permission; protect referenced records |
| Restaurant tables | POST `/api/tables` | Restaurant mode + shop permission; current bulk replace is destructive |
| Restaurant tables | POST `/api/tables/item` | Restaurant mode + shop permission; persist full order snapshot |
| Restaurant tables | POST `/api/tables/seed` | Owner/admin or test-only; must not overwrite live orders |
| Restaurant tables | DELETE `/api/tables/:id` | Owner/admin; reject deletion of occupied tables |
| Offers | GET `/api/offers` | Shop-scoped read |
| Offers | POST `/api/offers` | Shop-scoped create/update |
| Offers | PUT `/api/offers/:id/toggle` | Manager/owner permission |
| Offers | DELETE `/api/offers/:id` | Manager/owner permission |
| Invoices | POST `/api/invoices` | Sales/purchase permissions; transactional stock/balance updates and idempotency |
| Invoices | DELETE `/api/invoices/:id` | Elevated permission; reversal/audit required, not silent delete |
| Reports | GET `/api/reports/daily-eod-summary` | Shop-scoped report permission |
| Reports | POST `/api/reports/send-eod-email` | Owner/manager permission; protect SMTP configuration |
| Godowns | GET `/api/godowns` | Shop-scoped read |
| Godowns | POST `/api/godowns` | Owner/manager permission |
| Godowns | DELETE `/api/godowns/:id` | Owner/manager; protect stock references |
| Stock transfers | GET `/api/stock-transfers` | Shop-scoped read |
| Stock transfers | POST `/api/stock-transfers` | Inventory permission; atomic stock movement |
| Stock transfers | DELETE `/api/stock-transfers/:id` | Elevated permission; reversal/audit |
| Challans | GET `/api/challans` | Shop-scoped read |
| Challans | POST `/api/challans` | Sales/dispatch permission |
| Challans | POST `/api/challans/:id/cancel` | Elevated permission; reverse linked stock correctly |
| Challans | DELETE `/api/challans/:id` | Elevated permission; preserve audit trail |
| Quotations | GET `/api/quotations` | Shop-scoped read |
| Quotations | POST `/api/quotations` | Sales permission |
| Quotations | PATCH `/api/quotations/:id/status` | Sales/manager permission |
| Quotations | DELETE `/api/quotations/:id` | Sales/manager permission |
| Transactions | POST `/api/transactions` | Finance permission; transactional balance updates |
| Transactions | DELETE `/api/transactions/:id` | Elevated permission; reversal/audit |
| AI | GET `/api/ai/engine-signature` | Review for information disclosure; auth if shop-specific |
| AI | GET `/api/ai/quota-status`, GET `/api/scanner/status` | Authenticated user/shop quota; rate-limit |
| AI | POST `/api/ai/parse-invoice`, POST `/api/scanner/parse-bill` | Auth, file validation, rate limits, size limits |
| AI | POST `/api/ai/parse-items-list` | Auth, rate limits and input validation |
| Migration | POST `/api/migration/import-data` | Owner-only; dry-run, tenant scope, idempotency and full audit |
| Munimji | GET `/api/munimji/status` | Authenticated user; expose no secrets |
| Munimji | POST `/api/munimji/test-keys` | Owner-only; never return or log key material |
| Munimji | POST `/api/munimji/process` | Auth, role-aware action allowlist, quotas and audit |
| Munimji | POST `/api/munimji/execute-action` | High risk: server-side permission check for every action |
| System | GET `/api/version` | Public |
| System | GET `/api/health` | Public minimal health response; no config/secret details |
| Static | GET `/assets/*`, GET `/*` | Static client delivery; do not treat as API authorization |

## Backup and persistence findings

1. `performAutoBackup()` writes a local JSON snapshot, then starts Google Drive upload in the background without awaiting remote completion.
2. The webhook uploader treats any HTTP-success response whose body does not explicitly contain `success: true` as a successful “Dispatched” operation. A non-JSON/false response is not proof that Drive stored the file.
3. The frontend `uploadBackupToGoogleDrive()` only parses the trigger response when `res.ok`; if HTTP is non-OK it continues and sets the UI state to success anyway.
4. `GET /api/backups` and `GET /api/backups/config` expose the configured webhook URL.
5. `POST /api/backups/config` accepts a caller-supplied webhook URL; if unauthenticated, this can be abused to make the server send outbound requests to attacker-selected destinations.
6. Backup snapshots are local JSON files; encryption-at-rest and authenticated remote restore were not found in the inspected path.
7. `writeDb()` uses synchronous whole-file writes, no atomic temp-file/rename protocol, no transaction or inter-process locking, and swallows write errors.
8. The current model is a local JSON persistence/backup system, not cloud database replication.

## Priority remediation order

- P0: Secure password hashing, secure sessions, server-side authentication/authorization, protect whole DB and destructive endpoints, remove embedded provider secrets, restrict CORS, prevent webhook SSRF.
- P0: Make write failures visible; atomic persistence; backup success only after verified remote receipt; restore preflight and rollback.
- P1: Tenant/shop authorization in every repository operation; transaction-safe invoices/stock; idempotency and audit logs.
- P1: Remove/replace unrestricted `/api/db`; return safe DTOs only.
- P2: Split monolithic route modules and add generated route inventory tests.

## Limitations

This is a source inventory, not a live penetration test. No production server, live credentials, customer database, Google Drive account or network perimeter was accessed. External Vercel settings and cloud IAM rules remain unverified.


## Follow-up implementation status — 2026-12-20

This inventory is a historical source audit of the 2026-12-03 main snapshot. The following later changes have been merged and must be considered when using the findings above:

- The dedicated Vercel cloud application no longer falls back by default to the legacy shared serverless JSON workspace. The unrestricted legacy `/api/db` and legacy Vercel POS/QR/developer-enrollment routes are unavailable by default pending secure cloud replacements.
- Cloud authentication supports username-first login/enrollment with optional email and legacy email-login compatibility. Cloud staff endpoints implement shop-scoped staff listing, creation, role/status changes, password reset with session revocation and same-tenant multi-shop assignment.
- Cloud routes now exist for tenant context, shop profile, parties, catalog/stock, liquor, invoices, finance, restaurant, service-centre, sync and staff. Each route group must still be assessed against its exact capability, validation, transaction and audit behavior; route existence is not proof of full business workflow completeness.
- PostgreSQL RLS, tenant/shop transaction context, role ownership and PostgreSQL 15/16 isolation regression tests have been added. The GUC context is defense in depth and is not an independent identity boundary against arbitrary SQL execution under the shared runtime login.
- Cloud PostgreSQL TLS certificate verification is enforced. Startup rejects database logins with superuser/BYPASSRLS, role/database creation, replication, privileged role membership, application-table ownership or schema/database creation privileges.
- Local JSON persistence now propagates write errors rather than swallowing them. This does not by itself make the local monolithic API fully authenticated or production-safe for remote exposure.

PR #21, which added the least-privilege database-login startup guard, merged on 2026-12-20. Its final Cloud Foundation and PostgreSQL 15/16 authentication integration checks passed. Vercel preview deployment remained unverified because the account reached its daily deployment quota. No live production penetration test, managed database configuration audit or customer-data migration was performed.

### Current high-priority follow-up

1. Re-audit each cloud route group against the current role-capability matrix and test missing/expired/revoked session, wrong tenant, wrong shop, suspended membership, insufficient capability, malformed IDs and cross-shop referenced IDs.
2. Review all SQL for parameterization and ensure every tenant-scoped query runs on the same connection/transaction that established the validated context.
3. Add workflow-level atomicity/idempotency/reconciliation tests for invoice checkout, payments, stock, challans/transfers, restaurant checkout and liquor workflows.
4. Keep the legacy local Electron API local-only until its own route-level authentication and safe DTO boundary are fully reviewed; do not expose it as a public cloud API.
5. Verify real managed-provider role grants and deployment settings before describing cloud SaaS as production-ready.
