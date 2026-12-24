# Phase 2 — Authentication Session and Request Context Contract

**Status:** design contract; no authentication implementation or credential migration has been performed.  
**Working branch:** `cloud-migration-phase1`.  
**Inputs:** API security inventory, tenant/shop authorization matrix, endpoint capability matrix and RLS security design.

## 1. Security goals

Replace the current insecure authentication behavior identified in the audit:
- Password values are currently compared/stored as plaintext.
- Session token format is predictable.
- Route handlers do not establish a verified server-side principal.
- Tenant/shop identity must not be trusted from request body or renderer state.

The target contract is a server-side session with an opaque random bearer secret, a one-way token digest in PostgreSQL, explicit expiry/revocation, and tenant/shop context derived from active membership records.

This design does not claim that the current application has these controls.

## 2. Password storage and verification

### New accounts and password changes
- Use Argon2id with a maintained, audited implementation.
- Use library-generated salts; never create salts manually or reuse a salt between accounts.
- Store only the encoded Argon2id hash string and its parameters.
- Set a reviewed minimum password length and maximum input byte limit; do not silently truncate.
- Verify passwords with the library's constant-time verification API.
- Rehash on successful login when the stored parameters are below the current policy.
- Never log passwords, hashes, reset tokens or authentication request bodies.

### Existing legacy records
The audit found plaintext-like values in the existing `passwordHash` field and direct equality comparison. Do not treat these values as secure hashes and do not automatically wrap plaintext in a hash without a controlled migration plan.

Before cloud cutover:
1. Require a password reset for affected legacy accounts, or use a separately approved one-time migration flow that verifies the old credential only over TLS and immediately replaces it with an Argon2id hash.
2. Invalidate all legacy predictable sessions.
3. Do not copy plaintext credentials into PostgreSQL, logs, backups, analytics or migration reports.
4. Record migration completion as a boolean/timestamp only; never record the old password or its value.
5. If account ownership cannot be verified safely, use a verified email recovery process.

The default safe cutover is forced password reset and revocation of all legacy sessions.

## 3. Opaque session token lifecycle

### Token creation
- Generate 32 random bytes from Node.js `crypto.randomBytes(32)` (256 bits of entropy).
- Encode as base64url without padding.
- Return the raw token only once to the client in a secure cookie.
- Store `SHA-256(token)` as a fixed 32-byte digest (or canonical hex) in the database; never store the raw token.
- Use a key identifier/version if token format rotation is needed, but do not reduce entropy.
- Session IDs are UUIDs and are not authentication secrets.

### Session lifetime
Initial proposed policy, subject to product/security approval:
- Idle timeout: 12 hours since last activity.
- Absolute lifetime: 7 days from creation.
- Rotate session token after successful login, privilege change, password change/reset, tenant/shop membership change, and step-up authentication.
- Revoke current session on logout.
- Revoke all user sessions after password reset, suspected compromise, account lock/disable, or administrator security action.
- Do not extend absolute expiry when refreshing idle expiry.

These durations are proposals, not confirmed product decisions.

### Cookie transport
For browser/Electron renderer sessions:
- Cookie name: `__Host-boh_session` where the deployment can satisfy host-cookie requirements.
- `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain` attribute.
- In local HTTP development only, use an explicit development cookie configuration; never weaken production settings based on an untrusted request header.
- Do not put session tokens in localStorage, sessionStorage, URLs, query strings or renderer-accessible JavaScript state.
- Enforce TLS in cloud deployments and restrict CORS to known origins with credentials only where needed.
- Cookie-authenticated state-changing requests require CSRF protection (origin validation plus a synchronizer/double-submit token strategy); SameSite is defense-in-depth, not the only control.
- Rotate token and cookie on login and privilege changes to prevent fixation.

If native Electron requires a non-cookie transport, design a separate OS-protected credential store and IPC boundary. Do not expose the session token to arbitrary renderer scripts or persist it in plain configuration files.

## 4. Proposed session table

Add an `app_sessions` table in a future reviewed schema migration, separate from user profile data.

| Column | Type / rule | Purpose |
|---|---|---|
| `id` | UUID primary key | Non-secret session identifier |
| `user_id` | UUID FK to `app_users(id)`, RESTRICT | Session owner |
| `token_hash` | BYTEA NOT NULL UNIQUE, exactly 32 bytes | SHA-256 digest of raw token |
| `created_at` | TIMESTAMPTZ NOT NULL | Creation time |
| `last_seen_at` | TIMESTAMPTZ NOT NULL | Idle timeout |
| `idle_expires_at` | TIMESTAMPTZ NOT NULL | Current idle deadline |
| `absolute_expires_at` | TIMESTAMPTZ NOT NULL | Non-extendable deadline |
| `revoked_at` | TIMESTAMPTZ NULL | Revocation time |
| `revocation_reason` | TEXT NULL, allowlisted values | Logout, password_reset, compromised, admin, membership_change, rotation |
| `rotated_to_session_id` | UUID NULL, self-FK | Optional rotation lineage |
| `created_ip_hash` | BYTEA NULL | Optional privacy-reviewed abuse correlation; never raw IP by default |
| `user_agent_summary` | TEXT NULL, bounded and sanitized | Optional security diagnostics; no full fingerprinting |

Constraints and indexes:
- Unique `token_hash`.
- `octet_length(token_hash) = 32`.
- `idle_expires_at <= absolute_expires_at`.
- `last_seen_at <= absolute_expires_at`.
- Index active sessions by `user_id`, `revoked_at`, `absolute_expires_at`.
- Index expiry cleanup by `absolute_expires_at` and `idle_expires_at`.
- No tenant/shop IDs are stored as authoritative membership in the session. Active tenant/shop context is resolved at request time from membership tables.
- Do not store raw tokens, passwords, reset secrets or API keys in this table.

A session's tenant/shop selection may be held as a non-authoritative UI preference, but every request must revalidate active memberships and shop status. A client-supplied selector is only a requested context, never proof of access.

## 5. Authentication request lifecycle

### Login
1. Validate request shape, normalize email, enforce request size and rate limits.
2. Look up account by normalized email; use a generic failure response for unknown user, wrong password, locked or disabled account.
3. Verify Argon2id hash. For legacy plaintext accounts, reject cloud login and initiate the approved reset/recovery flow.
4. Confirm account status is active and any required email verification.
5. Create a new session record and set secure cookie.
6. Update last-login metadata without exposing it to other users.
7. Return a minimal safe user DTO and available tenant/shop memberships; never return hash/session digest.

### Authenticated request
1. Extract cookie/token from the permitted transport.
2. Hash the presented raw token and look up a non-revoked, non-expired session.
3. Confirm user remains active and not locked/disabled.
4. Resolve requested tenant and shop from explicit route/header selector only as an identifier, then verify active tenant membership and active shop membership in database.
5. Verify shop and tenant status.
6. Build immutable server-side request principal: user ID, session ID, tenant ID, shop ID, tenant role, shop role, capability set.
7. Begin one database transaction; set transaction-local `app.user_id`, `app.tenant_id`, `app.shop_id`.
8. Perform authorized business operation in the same transaction.
9. Commit/rollback and release connection. Context must disappear automatically at transaction end.
10. Update session activity with throttling (for example, no more than once per few minutes) without extending absolute lifetime.

Do not trust role, permission, tenant ID, shop ID, owner flag or user ID supplied in JSON body, query parameters or arbitrary headers.

### Logout and revocation
- Logout revokes the current session in the database and clears the cookie with matching attributes.
- Password reset, account disable/lock, suspected compromise and membership changes revoke all affected sessions.
- A removed/suspended shop membership must block access immediately even if the session remains valid for other shops.
- Use a session version/security stamp on the user record only as an additional revocation mechanism, not as a substitute for session rows.

## 6. Tenant and shop selection

- A user may belong to multiple tenants and multiple shops.
- Login returns only the user's active membership choices, with safe names/IDs/roles.
- The client selects a tenant/shop; the server validates the selection on every request or on a securely cached, short-lived membership snapshot with immediate revocation semantics.
- Tenant-level endpoints require tenant membership but no shop context.
- Shop-level endpoints require active tenant membership AND active shop membership for the exact shop.
- Tenant owner does not automatically gain shop data access unless a shop membership row exists or an explicitly approved provisioning rule creates one.
- Switching shop context cannot change the principal mid-transaction.
- If a shop is inactive/suspended or membership is revoked, reject with a generic authorization response and do not disclose whether unrelated IDs exist.

## 7. Session and recovery endpoints

Proposed endpoints (names are design placeholders; map them to the final API contract before implementation):

| Endpoint | Policy |
|---|---|
| `POST /api/auth/login` | Public, rate-limited; secure cookie issued |
| `POST /api/auth/logout` | Authenticated; revoke current session |
| `GET /api/auth/me` | Authenticated; safe user and membership summary |
| `GET /api/auth/sessions` | Authenticated; list own sessions with sanitized metadata |
| `DELETE /api/auth/sessions/:id` | Revoke own session; admin action for another user's sessions requires separate capability |
| `POST /api/auth/password/change` | Authenticated; verify current password, change hash, revoke other sessions |
| `POST /api/auth/password/forgot` | Public, rate-limited; generic response to prevent account enumeration |
| `POST /api/auth/password/reset` | Single-use, hashed, short-lived reset token; revoke all sessions |
| `POST /api/auth/tenant/select` | Authenticated; verify active tenant membership |
| `POST /api/auth/shop/select` | Authenticated; verify active tenant and shop memberships |

Password reset tokens must be generated with cryptographic randomness, stored only as digests, expire quickly, be single-use and be delivered through a verified recovery channel. Do not log reset URLs or tokens.

## 8. Rate limiting and abuse controls

- Login: per-IP and per-normalized-account throttles, progressive delay, generic errors; avoid permanent lockout that attackers can weaponize.
- Forgot/reset: per-IP and per-account throttles; generic response and no account-existence signal.
- Session creation: cap concurrent sessions per account with user-visible revocation controls.
- Enforce request body limits and strict validation.
- Audit security events: login success/failure, session creation/revocation, password reset/change, account lock/disable, membership change and context denial. Never log credentials or bearer tokens.
- Use privacy-conscious retention for IP/device metadata and document retention/deletion.

## 9. Required automated tests

### Password tests
1. New password is never stored in plaintext.
2. Each account hash uses a unique generated salt.
3. Correct password verifies; wrong password fails.
4. Hash rehash policy upgrades old parameters after successful verification.
5. Legacy plaintext credential is rejected from cloud login and enters reset/recovery flow.
6. Passwords and hashes are absent from API responses and logs.

### Session tests
1. Token uses cryptographically secure random bytes and sufficient entropy.
2. Only token digest is stored; raw token is not in database/logs.
3. Unknown, malformed, expired, idle-expired and revoked tokens are rejected.
4. Idle expiry cannot exceed absolute expiry.
5. Logout revokes current session and clears cookie.
6. Password reset revokes every active session.
7. Token rotates after login and privilege-sensitive changes.
8. Session fixation/replay tests fail safely.
9. Cookie attributes are correct in production configuration.
10. CSRF validation rejects cross-origin state-changing requests.
11. A pooled DB connection does not retain previous request context after commit/rollback.

### Tenant/shop tests
1. User cannot select a tenant without active membership.
2. Tenant member cannot select a shop without active shop membership.
3. Revoked/suspended membership blocks the next request.
4. Tenant owner without shop membership cannot access shop rows.
5. Switching tenant/shop cannot affect an in-flight transaction.
6. Request body role/user/tenant/shop spoofing has no effect on the server principal.

## 10. Implementation order and gates

1. Approve password policy, session lifetimes, cookie strategy and Electron transport.
2. Add `app_sessions` and reset-token schema in a separate migration draft; validate constraints in disposable PostgreSQL 15/16 CI.
3. Implement password hashing and legacy credential reset strategy in an isolated auth service.
4. Implement session repository, token digest lookup, expiry/revocation and secure cookie/CSRF middleware.
5. Implement membership resolution and immutable request principal.
6. Add transaction wrapper that sets transaction-local RLS context.
7. Add API integration tests for every auth and tenant/shop boundary.
8. Only then implement RLS policies and run them under the real non-owner runtime role.
9. Preserve local Electron/offline mode through an explicit local auth adapter; do not reuse cloud DB credentials or weaken cloud security.

No cloud cutover until the auth and RLS tests pass and the existing local application workflows are regression-tested.

## 11. Unresolved product/security decisions

- Final idle and absolute session lifetimes.
- Whether browser and Electron use the same cookie/session transport.
- Email verification and password recovery delivery provider.
- Concurrent session limit and device/session management UI.
- Whether tenant owner membership automatically provisions shop-owner membership.
- Local-only authentication behavior and secure local credential storage.
- Password minimum length and Argon2id parameter policy.
- Whether account lockout thresholds are global or adaptive.

## 12. Safety boundary

This document is design-only. It does not change application authentication, password data, user records, API routes, SQL schema, cloud resources, production data, installer or release. It does not modify `main` or `pre-production`.
