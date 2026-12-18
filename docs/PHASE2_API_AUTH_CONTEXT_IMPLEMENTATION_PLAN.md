# Phase 2 — API Authentication and Trusted Database Context Implementation Plan

**Status:** isolated cloud foundation and authentication/context routers are implemented; auth/context routes are mounted only in cloudServer.ts, not in the local server or a public deployment.  
**Working branch:** `cloud-migration-phase1`.  
**Inputs:** `PHASE2_AUTH_SESSION_ARCHITECTURE.md`, `PHASE2_RLS_SECURITY_DESIGN.md`, `PHASE2_TENANT_AUTHORIZATION_MATRIX.md`, `PHASE2_ENDPOINT_CAPABILITY_MATRIX.md`, and current `server.ts`.

## 1. Exact current-source findings

The current branch still contains the local/offline Express application source. The cloud database draft is not wired into it.

Verified in `server.ts`:
- Express 4 application setup uses wildcard CORS and has no global authentication middleware.
- `/api/auth/login` loads the JSON database, compares `passwordHash === password`, and returns a predictable `session_<username>_<timestamp>` token.
- `/api/auth/register`, `/api/auth/update`, and user administration routes persist raw password values in `passwordHash`.
- `GET /api/users` returns the user objects, including passwordHash.
- `GET /api/db` returns the complete DatabaseState without a global auth gate.
- `writeDb()` catches filesystem errors and logs them without propagating failure to the route.
- Local JSON database access is spread across many route handlers; a repo-wide rewrite would create unnecessary regression risk.

Verified in `package.json`:
- Express 4.21.2 and TypeScript 5.8 are present.
- PostgreSQL driver `pg` and its TypeScript types are now installed. Argon2 password verification is not installed yet. The repository has no Playwright command in the package scripts.
- Existing `lint` and `build` scripts are available.

These findings apply to the source inspected on `cloud-migration-phase1`; they do not mean a cloud API has been implemented.

## 2. Non-negotiable compatibility boundary

1. Preserve the existing Electron/local JSON mode as the offline-compatible mode.
2. Cloud mode must be an explicit server-side runtime configuration, not an automatic replacement for local persistence.
3. The Electron renderer, browser frontend and customer devices must never receive PostgreSQL credentials.
4. No cloud request may call `readDb()` or `writeDb()` as a fallback.
5. No local request may silently switch from JSON persistence to cloud persistence.
6. Do not migrate or rewrite existing local user passwords in place.
7. Do not change main, pre-production, releases, installer configuration or customer data.

Proposed runtime split:
- `local`: existing JSON persistence and current offline workflow remain isolated.
- `cloud`: PostgreSQL repositories, session authentication, tenant/shop context and route capability checks are mandatory.
- Invalid or missing cloud configuration must fail startup; it must not silently fall back to local JSON or a demo admin account.

## 3. Cloud authentication flow

### 3.1 Login

1. Accept normalized email/username and password over HTTPS only.
2. Apply IP + account rate limits before credential verification.
3. Call a narrow database authentication function to retrieve only the matching user ID, password hash and account status. Do not grant broad runtime SELECT access to `app_users`.
4. Verify the password with Argon2id in the trusted API process.
5. On success, generate a cryptographically random 32-byte opaque token.
6. Store only SHA-256(token) in `app_sessions`; never store or log the raw token.
7. Return the raw token only in an HttpOnly, Secure, SameSite=Lax cookie. Add CSRF protection to state-changing cookie-authenticated requests.
8. Return a safe user DTO; never return password hashes or internal session digests.

The narrow authentication function draft now exists in `docs/sql/005_auth_functions_draft.sql`. It provides user lookup, session create/resolve/revoke and reset-token issue/consume operations with fixed safe search_path, guard ownership, revoked PUBLIC execution and runtime-only grants. The lifecycle tests pass in PostgreSQL 15/16 CI. The API still does not call these functions.

### 3.2 Request authentication

1. Read the session cookie and hash the token in the API.
2. Resolve the digest through a narrow SECURITY DEFINER function that returns only the minimal session/user identity and validity state.
3. Reject expired, revoked, disabled-account or invalid sessions.
4. Resolve active tenant membership and the selected active shop membership.
5. Do not trust tenant/shop IDs supplied by the client without verifying membership.
6. Create a request principal containing immutable user, tenant, shop and capability data.
7. For database work, open one transaction, set transaction-local `app.user_id`, `app.tenant_id`, and `app.shop_id`, execute all repository operations through that same transaction, then commit/rollback.
8. Do not use session-persistent PostgreSQL `SET`; transaction-local context must disappear on commit/rollback and pooled connection reuse.

### 3.3 Logout and revocation

- Logout revokes the current session and clears the cookie.
- Password reset/change revokes all active sessions for that user.
- Account disable and membership removal/suspension must revoke or invalidate affected sessions.
- Session rotation must preserve a one-way lineage and reject reuse of revoked tokens.
- Password-reset tokens are verified only through narrow authentication functions; the runtime role receives no direct table grant.

## 4. Proposed code boundaries

Avoid a broad rewrite of the 4,900-line `server.ts`. Introduce isolated cloud modules and wire them through a small bootstrap branch:

- `src/server/cloud/dbPool.ts`: PostgreSQL pool lifecycle and startup validation.
- `src/server/cloud/authRepository.ts`: narrow authentication/session function calls.
- `src/server/cloud/sessionService.ts`: token generation, hashing, expiry, revocation.
- `src/server/cloud/authMiddleware.ts`: session validation and immutable request principal.
- `src/server/cloud/tenantTransaction.ts`: transaction wrapper and transaction-local context.
- `src/server/cloud/capabilityMiddleware.ts`: route capability enforcement.
- `src/server/cloud/cloudRoutes.ts`: cloud-only route registration.
- `src/server/local/localRoutes.ts` (or an equivalent isolated registration boundary): preserve existing local route behavior without moving all handlers at once.

Use a provider-neutral PostgreSQL driver only after confirming the target provider's connection, SSL, pooling and role-membership behavior. The provider has not been selected or provisioned.

## 5. Route classification before middleware rollout

| Route group | Cloud-mode policy |
|---|---|
| Login/session resolve | Public entry point with strict rate limits; session resolution through narrow DB functions |
| Register/tenant bootstrap | Disabled by default; explicit invitation or first-owner bootstrap service only |
| User listing/creation/role changes | Authenticated admin capability; safe DTOs; never expose password hashes |
| `/api/db` full state | Local-mode only; no equivalent cloud full-database endpoint |
| Backup/restore/reset | Local-only or separate audited cloud export/import service; never inherit local file semantics |
| Business/stock/invoice/restaurant/liquor APIs | Authenticated tenant + shop principal, capability checks, business-mode gates, RLS transaction |
| Munimji/AI actions | Same user/shop capability and transaction rules as equivalent manual operations |
| Health/readiness | Minimal non-sensitive status only; no tenant or secret information |

The endpoint capability matrix remains the source for detailed route permissions. Route inventory must be rescanned before each implementation slice; unknown cloud routes fail closed.

## 6. Required SQL additions before coding login

The current SQL drafts include session and password-reset tables, RLS, and tested narrow authentication functions. These functions are database-side only; the API must call them through a trusted pool/transaction layer. Their scope is:
- Lookup of one user by normalized email for password verification.
- Resolve session by token digest, rejecting expiry/revocation/disabled user.
- Create session after successful password verification.
- Revoke one session and revoke all sessions for a user.
- Consume a password-reset token and update the password hash atomically.
- Resolve active tenant/shop memberships without exposing unrestricted membership tables.

Every SECURITY DEFINER function must:
- Have a fixed safe search_path and fully qualified table references.
- Have a tightly scoped NOLOGIN owner.
- Revoke EXECUTE from PUBLIC.
- Grant EXECUTE only to the intended runtime role.
- Return only the minimum fields required by the caller.
- Be covered by positive, negative and catalog/grant tests on PostgreSQL 15 and 16.

## 7. Implementation sequence and build gates

### Slice A — database auth functions
- Add SQL draft 005 and negative/positive tests.
- Validate PostgreSQL 15 and 16 in GitHub Actions.
- Do not touch app routes in this slice.

### Slice B — cloud infrastructure modules
- Add PostgreSQL pool and transaction wrapper with dependency injection.
- Add unit tests for rollback, commit, context setting and context cleanup.
- Run `npm run lint` and `npm run build`.
- Keep modules unused by local mode until cloud bootstrap is explicitly selected.

### Slice C — authentication/session API
- Implement Argon2id verification, opaque session cookie, CSRF, rate limiting and revocation.
- Add API integration tests using disposable PostgreSQL 15/16.
- Test login failure, locked user, expired/revoked session, reset, logout, rotation and session leakage.
- Run lint, build and all PostgreSQL CI jobs.

### Slice D — tenant/shop context and route protection
- Register cloud-only routes behind auth, membership and capability middleware.
- Add cross-tenant, cross-shop and role-capability negative API tests.
- Verify pooled connections do not leak context.
- Keep local JSON route behavior and Electron workflows unchanged; run their existing lint/build/smoke gates.

### Slice E — module-by-module migration
- Migrate one vertical at a time with transaction services and idempotency.
- Start with master data and simple transactions; invoice, stock, Restaurant and Liquor workflows follow only after service-level regression tests.
- Do not dual-write JSON and PostgreSQL until reconciliation, idempotency and conflict handling are proven.

## 8. Current blockers and safety gates

- Provider and free-tier deployment target remain unselected.
- Provider-specific custom-role, BYPASSRLS, FORCE RLS, SSL and connection-pool semantics need verification.
- Narrow auth SECURITY DEFINER functions are drafted and tested in PostgreSQL 15/16 CI.
- The Argon2id password service, server-side login/session core and isolated HTTP login/logout/CSRF router now exist. The router requires an injected shared-store rate limiter; no provider adapter is selected. Cookie/origin/CSRF behavior is covered with fake-pool HTTP tests, but PostgreSQL API integration tests and bootstrap registration remain pending.
- Session/tenant middleware and the auth/context routers are mounted only in the isolated cloud application; no business cloud routes exist yet.
- A disposable PostgreSQL 15/16 API integration workflow now exercises cloud login, shared rate limiting and logout using the non-owner runtime role. Broader business-route API integration tests remain pending.
- Existing local routes are still insecure if exposed as a public multi-tenant API; do not expose the current server publicly as cloud mode.

## 9. Current completion statement

The PostgreSQL schema, session and RLS drafts have passed disposable PostgreSQL 15/16 CI, including the expanded RLS behavior suite. This proves SQL draft application and the listed database-level constraints/policies only.

It does not prove cloud login, cookies, CSRF, API middleware, capabilities, transaction services, local/cloud mode separation or business workflow parity. The next safe coding slice is isolated cloud infrastructure modules: a provider-neutral PostgreSQL pool, transaction-bound tenant/shop context and explicit local/cloud mode separation. Then wire auth/session middleware to the tested functions and add API integration tests before exposing cloud routes.


## 10. Cloud transaction foundation — implemented and CI-verified

The first isolated cloud infrastructure slice is now present:
- `src/server/cloud/runtimeConfig.ts`: explicit local/cloud mode resolution; local default; cloud requires `DATABASE_URL`; no silent fallback.
- `src/server/cloud/tenantTransaction.ts`: provider-neutral pool/client contracts, transaction lifecycle, rollback behavior and transaction-local RLS context.
- `src/server/cloud/tenantTransaction.test.ts`: eight unit tests.
- `npm run test:cloud` and `.github/workflows/cloud-migration-validation.yml` run TypeScript lint, cloud tests and the production build.

The first two CI attempts caught an over-restrictive UUID validator. It was corrected to validate canonical PostgreSQL UUID formatting without imposing UUID version/variant bits. **Run #3** passed: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47119473880). Lint, unit tests and production build all passed.

No database driver, actual pool, cloud route, authentication middleware or server bootstrap integration has been added. Local JSON/Electron behavior remains unchanged.

The next slice requires provider-neutral PostgreSQL client wiring and a request-principal/authentication adapter. Do not wire cloud mode into public routes until provider connection semantics, server-only credentials, session cookie/CSRF behavior, tenant/shop selection and API integration tests are ready.


## 11. Session and membership middleware — integrated in isolated cloud context routes

Added:
- `authRepository.ts` to call the narrow SQL auth/session functions.
- `sessionTokens.ts` to create 32-byte opaque base64url tokens and SHA-256 digests.
- `tenantMembership.ts` to verify active tenant/shop membership within transaction-local RLS context.
- `authMiddleware.ts` to resolve the session cookie, validate tenant/shop headers, reject inactive memberships and attach a frozen `req.cloudPrincipal`.

Unit tests cover valid/invalid/missing sessions, denied membership, malformed tenant/shop identifiers, tenant-only routes and immutable principal attachment. Run #9 passed TypeScript lint, cloud unit tests and the production build: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47120185552).

The session middleware is used by the cloud-only tenant context router. Login/logout, secure cookies, CSRF and PostgreSQL shared rate limiting are implemented in later steps. The cloud routes remain separate from `server.ts`; business APIs and provider deployment are still pending.


## 12. PostgreSQL pool and runtime lifecycle — implemented, not bootstrapped

Added `pg` + `@types/pg` and:
- `src/server/cloud/dbPool.ts`: real PostgreSQL pool adapter, TLS certificate verification, PostgreSQL URL validation, TLS downgrade rejection, bounded pool settings, health check and graceful close.
- `src/server/cloud/cloudRuntime.ts`: local mode never constructs a pool; cloud mode requires valid server-side configuration and passes a database health check before runtime creation; pool is closed if startup verification fails.
- Unit tests cover TLS enforcement, invalid URL rejection, local/cloud separation, health checks, startup failure cleanup and shutdown.

CI:
- Pool adapter run #12 passed: [run #12](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131039956).
- Runtime run #13 passed: [run #13](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131433316).
- Runtime run #14 passed: [run #14](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131443316).
- Each passed dependency installation, TypeScript lint, cloud tests and production build.

No provider-specific provisioning has occurred. The pool/runtime factory is wired into `cloudServer.ts` only, not `server.ts`. The cloud API can be started separately once its environment and database are configured, but no public deployment exists. Provider-specific TLS/CA and connection-pooling behavior still require verification. Local JSON/Electron remains default and untouched.

Next safe slice: add API-side Argon2id password verification and session service, with rate-limit and CSRF/origin contracts. Before exposing endpoints, complete integration tests against disposable PostgreSQL 15/16 using the non-owner runtime role, then add a cloud-only bootstrap branch without changing local route behavior.


## 13. Argon2id password service and login core — implemented, not exposed

Added the `argon2` dependency and `passwordService.ts`:
- Argon2id only; 19 MiB memory cost, 2 iterations, parallelism 1, 32-byte output.
- New password validation enforces 12–1024 UTF-8 bytes.
- Verification fails closed for legacy plaintext or non-Argon2id hashes. No plaintext compatibility fallback.

Added `authService.ts`:
- Normalizes email, retrieves only the narrow auth-user record, requires active account status, verifies password, generates a 32-byte opaque token and creates a session storing only its SHA-256 digest.
- Returns the raw token only to the trusted server-side caller; it is not returned to a client by this module.
- Session lifetimes use the previously proposed 12-hour idle / 7-day absolute values; these remain configuration proposals, not final product decisions.

Tests include real Argon2id hash/verify, wrong-password rejection, legacy hash rejection, email normalization and session expiry/digest behavior.

CI run #18 passed dependency install, TypeScript lint, cloud unit tests and production build: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47132107219).

No HTTP login/logout routes, cookie issuance, CSRF/origin checks, distributed rate limiting, reset endpoints or server bootstrap registration have been added. Existing local JSON login and password behavior are unchanged. Do not expose this core until the remaining HTTP security controls and PostgreSQL integration tests are implemented.


## 14. Secure authentication HTTP router — implemented and mounted only in the isolated cloud application

Added `src/server/cloud/authRoutes.ts` and `authRoutes.test.ts`.
- `GET /csrf`: exact HTTPS origin, secure HttpOnly CSRF cookie, token returned no-store for in-memory client use.
- `POST /login`: HTTPS, Origin/Fetch Metadata, CSRF double-submit, request validation, IP + hashed-account rate-limit keys, Argon2id authentication inside a DB transaction, generic 401 and secure HttpOnly session cookie. CSRF token rotates on successful login.
- `POST /logout`: Origin/CSRF validation, session resolution + revocation in one transaction, secure cookie clearing.
- Rate limiting is an injected `SharedRateLimitGate` contract only. There is deliberately no unsafe process-local fallback; missing or failed store returns 503. A production shared atomic store adapter remains unselected.

Detailed contract and deployment prerequisites: `docs/PHASE2_AUTH_HTTP_API.md`.

Validation:
- Initial CI attempts found TypeScript discriminated-union/test-harness issues and one test expectation mismatch for Express cookie clearing. All were corrected using GitHub job logs.
- Final run #25 passed: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47136735344).
- TypeScript lint passed; all 39 cloud tests passed; production application build passed.

Not yet done:
- Router is mounted only in `cloudServer.ts`; it is not mounted in `server.ts` or deployed publicly.
- Real PostgreSQL 15/16 login/rate-limit/logout API integration tests now pass using `billing_app_runtime`; business API integration and tenant/shop transaction tests remain pending.
- Shared PostgreSQL rate limiting is implemented. Production proxy-hop and HTTPS origin values still require deployment configuration.
- Password reset HTTP flow and operational session management remain to be added.
- Existing local login and Electron/local JSON behavior remain unchanged.


## 15. Shared PostgreSQL rate limiter — implemented and CI-verified

The rate-limit interface now has a concrete adapter:
- `PostgresCloudRateLimitGate` uses the existing cloud PostgreSQL pool.
- Raw IP/account limiter keys are SHA-256 hashed before SQL; no raw email is sent to the limiter table.
- IP policy: 30 attempts per 15 minutes, 15-minute block.
- Account policy: 10 attempts per 15 minutes, 30-minute block.
- SQL migration 006 adds a private bucket table and atomic SECURITY DEFINER function. The runtime role can execute the function but cannot directly access the bucket table.
- No Redis or process-local store is required; multiple API instances share counters through the same PostgreSQL database.

Validation:
- Cloud foundation run #27 passed lint, all cloud unit tests and production build: [run #27](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47137479269).
- PostgreSQL run #37 passed on PostgreSQL 15 and 16, including migration 006, runtime-role grant isolation, independent key buckets and blocked-attempt behavior: [run #37](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47137553621).

The rate limiter is implemented but not active in a deployed service because no persistent cloud DB is provisioned; the router is mounted only in the isolated cloud bootstrap. Retention/cleanup scheduling for old bucket rows is an operational follow-up before sustained production use.


## 16. Real PostgreSQL authentication API integration — implemented and CI-verified

Added `authPostgres.integration.test.ts` and workflow `.github/workflows/cloud-auth-integration.yml`.
- Uses disposable PostgreSQL 15 and 16 service containers.
- Applies SQL drafts 001–006.
- Creates a disposable login for `billing_app_runtime`; HTTP API requests connect as this non-owner role.
- Seeds an Argon2id test account through a separate disposable admin connection.
- Exercises actual HTTP CSRF bootstrap, invalid-password response, successful login, session digest persistence, PostgreSQL shared rate-limit writes, logout and session revocation.
- Does not provision or access a persistent cloud database.

The first integration attempt exposed a real logout edge case: a 1 ms expiry timestamp could be in the past by the time PostgreSQL evaluated it. Logout now uses the standard idle-expiry extension within the same transaction and fails if revocation does not succeed.

Final CI:
- Cloud foundation run #29 passed lint, cloud unit tests and production build: [run #29](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396488).
- Cloud auth integration run #2 passed on PostgreSQL 15 and 16: [run #2](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396507).

This proves the auth HTTP flow against the draft SQL and non-owner runtime role on disposable PostgreSQL. It does not prove business routes, tenant/shop data access, target-provider connection/TLS settings, production scaling or deployment. The auth router is mounted only in the isolated cloud bootstrap; local/Electron behavior remains untouched.


## 17. Isolated cloud API bootstrap — implemented and CI-verified

Added a dedicated cloud application entry point, separate from the local server and Electron:
- Strict cloud-prefixed environment validation, PostgreSQL TLS requirement, exact HTTPS origin allowlist and explicit proxy-hop configuration.
- Strict credentialed CORS, 1 MB JSON body limit, sanitized error responses and cloud health endpoint.
- Startup verifies database connectivity and rejects superuser/BYPASSRLS logins or logins that are not members of billing_app_runtime.
- Dedicated cloud:dev, build:cloud and cloud:start commands.
- Existing auth router is mounted only in the cloud-only application; it is not mounted in server.ts.

## 18. Authenticated tenant/shop discovery — implemented and CI-verified

- Added session-authenticated GET /api/context/tenants and GET /api/context/tenants/:tenantId/shops.
- Added SQL migration 007 with narrow SECURITY DEFINER functions. Identity is taken from transaction-local app.user_id; no user ID is accepted from the client.
- Explicit active tenant membership and explicit active shop membership are both required.
- Added SQL negative/isolation tests and real HTTP integration coverage for allowed tenant/shop discovery, unauthenticated rejection and foreign-tenant denial.

Validation:
- Cloud foundation run #45 passed lint, cloud unit/configuration tests and production build: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925030
- Cloud auth integration run #22 passed on PostgreSQL 15 and 16, including SQL drafts 001–007, standalone cloud bundle build, tenant/shop discovery isolation and real HTTP auth/context flow: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925131

Still pending: tenant/shop context selection for business requests, authorization capabilities, business repositories/routes, transactional workflows, broad tenant/shop RLS integration, password reset HTTP flow, production provider setup and deployment. No persistent cloud database was provisioned.


## 19. Transaction-bound tenant/shop authorization and role capabilities

Added:
- withAuthorizedTenantTransaction validates active tenant membership and optional active shop membership before setting tenant/shop RLS context. Validation and protected work share one transaction and connection.
- shopAuthorization.ts defines explicit defaults for all six shop roles.
- withAuthorizedShopTransaction reads the current user's membership under RLS and enforces a requested capability before the callback.
- Only known boolean permission overrides are accepted. Limited and approval-dependent capabilities fail closed until their workflows are implemented.
- Authorization failures are converted to a generic HTTP 403 by the cloud bootstrap.

Tests cover transaction order, rollback, role defaults, overrides, malformed permissions and real PostgreSQL capability enforcement. Shop setup metadata was added to the shop RLS policy inventory and regression-tested.

Cloud foundation run #53 passed TypeScript lint, cloud unit tests and production build. PostgreSQL 15 and 16 integration run #34 both passed migrations, cloud unit/config tests, standalone cloud bundle build, tenant/shop discovery isolation and real HTTP auth/context/capability tests.
