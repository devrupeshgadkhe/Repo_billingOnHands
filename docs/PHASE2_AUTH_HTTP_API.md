# Cloud Authentication HTTP API — Phase 2

**Status:** implemented as an isolated Express router; not registered in the application bootstrap.  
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

## 3. Required deployment conditions before mounting

1. Serve only behind HTTPS. The router rejects requests where Express does not consider `req.secure` true.
2. If TLS terminates at a reverse proxy, configure Express `trust proxy` to the exact known proxy hop/IP ranges. Do not blindly enable trust for arbitrary clients.
3. Supply only exact production frontend origins through configuration.
4. Supply a shared, atomic rate-limit store implementation. A process-local in-memory limiter is not suitable for horizontally scaled or restarted deployments.
5. Use the dedicated non-owner `billing_app_runtime` PostgreSQL role and apply the reviewed SQL migrations first.
6. Keep database credentials server-side only.
7. Add a central error handler that does not disclose SQL, driver, stack or credential details.
8. Add real PostgreSQL 15/16 API integration tests under the non-owner runtime role before exposing this router.
9. Add account recovery/password reset and operational session revocation endpoints before calling the authentication lifecycle complete.

## 4. Test coverage and limitations

`authRoutes.test.ts` uses a real Express HTTP server on loopback with a fake pool and injected authentication/rate-limit dependencies. It covers:
- HTTPS and exact-origin enforcement.
- CSRF bootstrap, missing/mismatched CSRF and cross-origin rejection.
- Secure HttpOnly cookies and CSRF rotation on login.
- IP/account rate-limit keys, denial and rate-store failure.
- Generic invalid-credential response.
- Logout revocation and cookie clearing.

These tests validate HTTP behavior and dependency orchestration. They do not prove PostgreSQL function privileges, real session SQL behavior, shared-store atomicity, TLS termination/proxy configuration or full application bootstrap behavior.

## 5. Explicitly not done

- Router is not imported or mounted by `server.ts`.
- Existing local login/register/password persistence is unchanged.
- No public cloud API listener exists.
- No shared rate-limit provider has been selected or configured.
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

Operational follow-up: schedule retention cleanup for old bucket rows and monitor limiter storage before a sustained public rollout. The adapter is not active until a cloud database is provisioned and the router is mounted in a cloud-only bootstrap.
