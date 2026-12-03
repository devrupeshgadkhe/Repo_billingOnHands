# Billing On Hand — Cloud Architecture Audit

Audit date: 2026-12-03  
Audited ref: main (read-only)  
Audit branch: cloud-migration-phase1  
Observed package version: 1.1.20  
Status: Phase 1 documentation; no application code changed.

## Executive summary

The application is React + TypeScript + Vite, with an Express/Node API and Electron desktop shell. The inspected server uses a local JSON file at data/db.json as its primary persistence mechanism. Existing domains include business profile, products, parties, invoices, transactions, godowns, stock transfers, quotations, challans, offers and restaurant tables. The wine_shop business type already exists, but the full liquor workflow is not implemented merely by having this enum.

The repository is not ready for public multi-tenant cloud deployment. Critical blockers are missing server-side authentication/authorization, plaintext passwords, wildcard CORS, whole-file JSON persistence, lack of tenant isolation, and no configured automated test script.

## Verified findings

| Area | Current implementation | Implication |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Can remain shared UI for web/PWA and Electron. |
| API | Express 4; server.ts is approximately 4,900 lines | Large monolithic API; extract domain services incrementally. |
| Desktop | Electron main.cjs and preload.cjs; context isolation on and Node integration off | Preserve shell and stable updater. |
| Persistence | DB_PATH points to data/db.json; readDb/writeDb use synchronous filesystem operations | Not suitable for concurrent multi-user cloud transactions. |
| Hosting bind | Non-Electron server binds 0.0.0.0; Electron binds 127.0.0.1 | Hosted API is network-exposed and must be secured first. |
| CORS | Access-Control-Allow-Origin is set to * | Replace with exact production origin allowlist. |
| Passwords | Login compares stored passwordHash directly with submitted password; registration/user endpoints store submitted password as-is | Passwords are plaintext, despite the property name. |
| Session | Login returns session_username_timestamp style token | Predictable and not a secure verifiable session. |
| Authorization | Inspected Express middleware contains body parsers and CORS only; no global auth guard. User-management and data routes have no route-level auth checks in inspected handlers. | UI permissions are not sufficient; enforce access on server for every protected endpoint. |
| Full-state endpoint | GET /api/db returns the complete DatabaseState, including user records | Critical unauthenticated data exposure risk. Must be replaced by scoped APIs; never return password hashes. |
| User endpoints | GET /api/users returns user records; create/update responses can include the stored passwordHash | Must return safe DTOs only and require owner/admin authorization. |
| Backups | Backup list/config/trigger/download/restore endpoints are not guarded in inspected route handlers. The config response exposes the webhook URL. | Backup data and restore actions must be tenant-scoped and strongly authorized. |
| Backup status | Client backup helper can set status to success after a non-OK HTTP response because it only parses response when res.ok and then proceeds to success state | Current UI status is not proof that a cloud backup completed. Verify backup artifact existence and remote receipt. |
| Backup storage | Server creates local JSON snapshots and attempts webhook/Drive upload | This is a backup workflow, not a transactional cloud database or multi-tenant sync layer. |
| AI secret | Server contains an encoded bundled Gemini key fallback and writes it to a local key file | Remove embedded secrets from distributable builds; use server-side secret management. |
| Business modes | wine_shop exists in BusinessProfile and BUSINESS_TYPES. Installation lock fixes one mode per local install. | Cloud mode must be shop/tenant configuration, not a global install lock. |
| Data model | DatabaseState is a large aggregate with nested arrays | Needs normalized relational schema and compatibility adapters. |
| Build/test | package scripts include build and lint; no test script is defined | Add unit/API/E2E automation before migration. |
| Release | package version 1.1.20; Electron updater points to the repository and allowPrerelease is false | Keep stable and beta update channels separate. |

## P0 blockers before cloud pilot

1. Hash passwords using Argon2id or bcrypt; define a safe legacy-account migration/reset process.
2. Add authentication middleware and route-level authorization to every data, backup, restore, reset, import, user and AI endpoint.
3. Replace predictable tokens with secure sessions/tokens, expiry, revocation and logout.
4. Replace wildcard CORS with an explicit allowlist.
5. Enforce tenant/shop membership on the server for every query and mutation.
6. Ensure responses never expose password hashes, database credentials, provider keys or webhook secrets.
7. Replace JSON writes with transactional persistence and concurrency control.
8. Add immutable stock movement records, idempotency keys and audit logs for financial/inventory actions.
9. Establish verified backup and restore before production migration.
10. Treat the current bundled AI key as compromised for future architecture purposes: remove it from source/builds and rotate/revoke the provider credential before any hosted deployment.

## Recommended target architecture

- Client: existing React/Vite UI as web/PWA and within the Electron shell.
- API: retain Node/Express initially, split into domain modules incrementally.
- Cloud database: Neon PostgreSQL Free for development/pilot, subject to current quotas and independent backup.
- Offline desktop: introduce SQLite after cloud data contracts and sync rules are stable.
- Tenant model: tenant account → one or more shops → memberships, roles and users.
- Each shop owns its business mode and operational data.
- Every tenant-owned row carries tenant_id and, where applicable, shop_id. Verify membership in API; use PostgreSQL RLS as defence in depth.
- No privileged database credential may be shipped to browser or desktop clients.

## Migration principles

1. Do not rewrite every module at once.
2. Keep local JSON mode usable until a tested import/export path exists.
3. Add repository interfaces and migrate one domain at a time.
4. Keep stable Electron releases separate from beta builds and update feeds.
5. Do not let browser clients connect directly to Neon using privileged credentials.
6. Treat Wine/Liquor Shop as a dedicated module inside the same product.
7. Validate applicable Maharashtra excise and tax rules using current official guidance or qualified compliance review; do not invent rates or registers.

## Audit limitations

This is a source-code review, not a penetration test. No live customer database, production environment variables, hosting settings, Neon account, Google Drive account or production logs were accessed. Complete route inventory, deployment workflow inspection, dependency scan and backup/restore verification remain open Phase 1 work.


## Final source-audit addendum — 2026-12-03

### API and security inventory

The complete route list and per-route protection requirements are now recorded in [API_SECURITY_INVENTORY.md](API_SECURITY_INVENTORY.md). The audit confirms no global auth middleware and no route-level principal/tenant authorization in the inspected main handlers. The unrestricted `/api/db`, user endpoints, backup/restore, reset, import, AI and Munimji action endpoints are high-risk until protected.

### Persistence and failure handling

Additional verified findings:
- `writeDb()` catches filesystem errors and does not report failure to callers. Routes may therefore respond as if a mutation succeeded when persistence failed.
- `readDb()` falls back to demo data and a default admin account when the file cannot be read/parsed. Production must fail closed and preserve the corrupt source for recovery rather than silently returning demo state.
- JSON persistence is whole-file, synchronous, non-transactional and has no multi-process lock or atomic replace protocol.
- Local backup snapshots are created before a background upload; the background upload is not awaited by the mutation.
- Webhook response handling can label a non-confirmed response as “Dispatched” success. The client can also mark a backup successful when the trigger endpoint returns a non-OK response.

### Branch and release findings

See [BRANCH_AND_RELEASE_AUDIT.md](BRANCH_AND_RELEASE_AUDIT.md). Main is 1.1.20; pre-production is 1.1.25. Pre-production has no common Git ancestor with main despite an existing strategy document claiming it was created from main. Branch protection is disabled on main, pre-production and the audit branch. Main CI publishes without lint/functional tests; pre-production CI runs lint/build/release-channel/Electron smoke, but not the dedicated Restaurant/Munimji E2E scripts.

### External integration findings

- Firebase is declared as a dependency and a Firebase app config file exists, but no active Firebase initialization/database calls were found in inspected source. Console rules remain unverified.
- No Vercel/Cloudflare/Render/Netlify config file was found in the main repository tree. A dashboard deployment may still exist; it was not accessible in this audit.
- The pre-production lockfile root metadata does not match package.json and omits manifest dependencies. The `npm ci || npm install` workflow fallback masks this reproducibility issue.

### Audit conclusion

The source audit is complete enough to establish the target architecture and phase gates. The app is **not ready for public cloud deployment**. Resolve P0 security, persistence, backup, branch-history, lockfile and CI coverage issues before a cloud pilot. This audit did not modify application source or access production data/secrets.
