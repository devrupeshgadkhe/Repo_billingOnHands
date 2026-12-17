# Cloud Authentication HTTP API — Phase 2

**Status:** implemented and mounted only in the separate cloudServer.ts bootstrap; not mounted in the local server.ts and not deployed publicly.  
**Branch:** `cloud-migration-phase1` only.  
**Production status:** no cloud deployment, database provisioning, or production route exposure.

## 1. Router contract

Module: `src/server/cloud/authRoutes.ts`  
Factory: `createCloudAuthRouter(options)`

The caller mounts the returned router at `/api/auth` only from a future cloud-only bootstrap. This router must not be mounted in the existing local/Electron application.

Required options:
- `pool`: server-side PostgreSQL pool implementing `CloudPgPool`.
- `allowedOrigins`: exact HTTPS origins, no path, query or wildcard.
- `rateLimiter`: an atomic shared-store implementation of `SharedRateLimitGate`. No in-memory fallback is provided. Store failure fails login closed with HTTP 503.

Optional test/configuration seams:
- authentication service override, cookie-name override, clock and CSRF-token generator.

## 2. Endpoints

### GET /csrf
- Requires HTTPS and an exact allowlisted Origin.
- Rejects cross-site Fetch Metadata.
- Generates 32 random bytes encoded as base64url.
- Sets `__Host-boh_csrf` as HttpOnly, Secure, SameSite=Lax, Path=/.
- Returns the same token in a no-store JSON response; the client keeps it in memory and sends it in `X-CSRF-Token` for state-changing requests.
- No CORS wildcard is configured by this router.

### POST /login
- Requires HTTPS, allowlisted Origin, same-origin Fetch Metadata (when supplied), CSRF cookie and matching `X-CSRF-Token`.
- Validates email/password shape and size.
- Applies separate IP and normalized-account rate-limit keys. Account identifiers are SHA-256 hashed before use as limiter keys.
- Calls the Argon2id-backed authentication service inside one database transaction.
- Uses a generic 401 response for invalid credentials.
- Sets `__Host-boh_session` as HttpOnly, Secure, SameSite=Lax, Path=/ with absolute session expiry.
- Rotates the CSRF token and returns only `authenticated` and the new CSRF token. It does not return password hashes, token digests, raw session IDs or the session token in JSON.

### POST /logout
- Requires HTTPS, allowlisted Origin and valid CSRF double-submit token.
- Resolves the current session digest and revokes the session within the same database transaction.
- Clears session and CSRF cookies with matching host-cookie attributes.
- Is idempotent for missing/expired sessions.

## 3. Required deployment conditions before public deployment

1. Serve only behind HTTPS. The router rejects requests where Express does not consider `req.secure` true.
2. If TLS terminates at a reverse proxy, configure Express `trust proxy` to the exact known proxy hop/IP ranges. Do not blindly enable trust for arbitrary clients.
3. Supply only exact production frontend origins through configuration.
4. The shared PostgreSQL rate-limit adapter is implemented; provision the target PostgreSQL database and verify its atomic function before deployment. A process-local in-memory limiter is not used.
5. Use the dedicated non-owner `billing_app_runtime` PostgreSQL role and apply the reviewed SQL migrations first.
6. Keep database credentials server-side only.
7. The cloud bootstrap includes a central sanitized error handler; retain this behavior in any deployment adapter.
8. Real PostgreSQL 15/16 API integration tests now pass under the non-owner runtime role; repeat them against the reviewed migration set before release.
9. Add account recovery/password reset and operational session revocation endpoints before calling the authentication lifecycle complete.

## 4. Test coverage and limitations

`authRoutes.test.ts` uses a real Express HTTP server on loopback with a fake pool and injected authentication/rate-limit dependencies. It covers:
- HTTPS and exact-origin enforcement.
- CSRF bootstrap, missing/mismatched CSRF and cross-origin rejection.
- Secure HttpOnly cookies and CSRF rotation on login.
- IP/account rate-limit keys, denial and rate-store failure.
- Generic invalid-credential response.
- Logout revocation and cookie clearing.

The unit tests validate HTTP behavior and dependency orchestration. In addition, `authPostgres.integration.test.ts` now runs the login, shared rate-limit and logout flow against disposable PostgreSQL 15 and 16, connecting as the non-owner `billing_app_runtime` role. It verifies real session digest persistence and revocation. These CI tests do not prove target-provider TLS/proxy settings, production scaling or full application bootstrap behavior.

## 5. Explicitly not done

- Router is not imported or mounted by `server.ts`.
- Existing local login/register/password persistence is unchanged.
- No public cloud deployment exists; the listener is available only through the separately configured cloud entry point.
- The shared PostgreSQL rate-limit adapter is implemented; a persistent provider database is not yet provisioned or configured.
- No provider database or secrets have been provisioned.
- No production deployment or changes to `main` / `pre-production`.


## 6. Shared rate-limit implementation

The `SharedRateLimitGate` contract now has a PostgreSQL implementation:
- `PostgresCloudRateLimitGate` hashes keys with SHA-256 and calls `app_private.consume_cloud_rate_limit`.
- IP keys use 30 attempts per 15 minutes with a 15-minute block.
- Account keys use 10 attempts per 15 minutes with a 30-minute block.
- The database function performs atomic upserts, so counters are shared across all API instances using the same database.
- The API runtime role receives EXECUTE on the function only; direct access to the private bucket table is denied.
- SQL migration 006 and SQL behavior tests run in PostgreSQL 15 and 16 CI.

Operational follow-up: schedule retention cleanup for old bucket rows and monitor limiter storage before a sustained public rollout. The adapter is mounted in the cloud-only bootstrap but cannot run until a cloud database is provisioned.


## 7. Real PostgreSQL integration evidence

Workflow `.github/workflows/cloud-auth-integration.yml` runs on disposable PostgreSQL 15 and 16 containers:
- Applies schema/RLS/auth/rate-limit drafts 001–006.
- Enables a disposable login for `billing_app_runtime`.
- Tests actual HTTP CSRF bootstrap, invalid and successful login, session token digest persistence, PostgreSQL shared rate-limit writes, logout and revocation.
- Uses a separate admin connection only for test-user setup and verification; application HTTP requests use the non-owner runtime role.

Both database versions passed in [Cloud Authentication PostgreSQL Integration run #2](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396507). The general cloud lint/unit/build workflow also passed in [run #29](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396488).

This is a disposable CI proof, not a production database or deployment. Broader tenant/shop business-route integration tests remain pending.


## 8. Cloud-only bootstrap and tenant context discovery

The router is now mounted in the dedicated cloud-only application at src/server/cloud/cloudServer.ts. It remains deliberately unmounted from the local server.ts and Electron startup path.

The cloud-only entry point:
- Requires CLOUD_DATABASE_URL with PostgreSQL TLS, exact HTTPS CLOUD_ALLOWED_ORIGINS and explicit CLOUD_TRUST_PROXY_HOPS.
- Applies strict credentialed CORS only for the origin allowlist.
- Verifies at startup that the connected login is a non-superuser, NOBYPASSRLS member of billing_app_runtime.
- Mounts /api/auth and the authenticated /api/context discovery router.
- Does not execute migrations or create a database.

Tenant discovery routes:
- GET /api/context/tenants lists active tenant memberships for the authenticated session user.
- GET /api/context/tenants/:tenantId/shops lists only active shops where the user also has explicit active shop membership.
- SQL migration 007 adds narrow SECURITY DEFINER list functions. They derive the user from app.user_id and do not accept a caller-supplied user ID.
- SQL test 006 verifies tenant/shop discovery isolation under billing_app_runtime.
- The real PostgreSQL HTTP integration test verifies tenant listing, shop listing, unauthenticated rejection and foreign-tenant denial.

CI:
- Cloud foundation run #45: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925030 — success.
- Cloud auth integration run #22: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925131 — PostgreSQL 15 and 16 success, including migrations 001–007, cloud unit/config tests, standalone bundle build and real auth/context HTTP tests.

The bootstrap is not deployed or connected to a persistent database. Neon provisioning and secrets remain deferred. Business data routes are not yet implemented. Tenant/shop discovery does not save a selected shop; future business routes must validate membership and establish transaction-local RLS context.
