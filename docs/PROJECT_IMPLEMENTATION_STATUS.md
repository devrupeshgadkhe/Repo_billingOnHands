> **Live-state override (2026-12-29):** This implementation audit is historical. Current repository/branch, main SHA, latest CI, Vercel deployment and active Liquor parity gaps are recorded in [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md), [AI_HANDOFF.md](AI_HANDOFF.md), and [LIQUOR_CLOUD_OFFLINE_PARITY.md](LIQUOR_CLOUD_OFFLINE_PARITY.md). Work only on `main` in `devrupeshgadkhe/Repo_billingOnHands`.

> **Live-state supersession (2026-12-25):** This file's original audit is historical and its old branch/commit/database-not-provisioned claims are no longer current. The live source of truth is [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md), plus the latest `AI_HANDOFF.md` and `AI_WORK_LOG.md`. Latest Production application source SHA is `d9839306c1adc82d75c031ffbe3117be402c1ea7` (subsequent `main` commits update documentation only); Supabase migrations 001–027 are applied; Vercel deployment is READY but `/health/ready` is HTTP 503 `runtime_role_unverified`.

# Billing On Hands — Project Implementation Status

Last updated: 2026-12-03  
Repository: `devrupeshgadkhe/Repo_billingOnHands`  
Working branch: `cloud-migration-phase1`

## Overall status

- Phase 1 — source audit and architecture baseline: **Completed with explicitly documented external verification limits**.
- Phase 2 — cloud database foundation: **In progress (schema, authentication-session and RLS drafts; disposable PostgreSQL 15/16 CI validation passing)**.
- Application source changes for this cloud migration: **None**.
- Production/main changes: **None**.
- Pre-production/Beta changes: **None**.
- Cloud resources, database schema and customer-data migrations: **None**.

## Verified branch heads at audit time

- `main`: `524a91b1bbc847f72650b6d27c8a0ef39640c6b0` (package version 1.1.20).
- `pre-production`: `49bb88d2d8957bace3b295fe60686eb4cfb000e3` (package version 1.1.25).
- `cloud-migration-phase1`: latest Argon2id auth-service validation commit `851b3b75fcb7e3ad8555da4fd4867b56f772467f`.

## Phase 1 completed work

1. Reviewed the current main application architecture, server routes, data model, Electron shell and release workflows.
2. Created/updated architecture, migration, liquor requirements and regression documentation.
3. Completed the endpoint inventory and route-by-route security classification.
4. Inspected local backup, Google Drive webhook, backup status and restore paths.
5. Checked Firebase dependency/config usage and repository hosting configuration.
6. Compared main and pre-production source for Restaurant table-order persistence.
7. Reviewed GitHub branch heads, branch protection metadata and recent workflow runs.
8. Identified package-lock mismatch and test coverage gaps.
9. Documented migration boundaries, risks, test gates and unresolved external checks.

## Critical verified findings

- Main still uses local JSON persistence; it is not cloud multi-tenant ready.
- Main API has no global authentication middleware; inspected data/admin routes have no route-level authorization.
- Password values are stored/compared as plaintext; session tokens are predictable.
- `GET /api/db` exposes the full state; backup and destructive endpoints are not sufficiently protected.
- Wildcard CORS and a bundled Gemini key fallback are present in main source.
- `writeDb()` swallows filesystem errors; backup UI/webhook can report success without verified remote storage.
- Pre-production contains a more complete Restaurant table-order snapshot/restore implementation that is absent from main.
- Pre-production contains two dedicated Restaurant/Munimji E2E scripts, but current CI does not run them.
- `pre-production` has no common Git ancestor with `main`; do not merge it blindly.
- Branch protection is disabled on the inspected branches.
- Pre-production lockfile metadata is inconsistent with package.json.

## CI evidence inspected

- Main workflow run 128 completed successfully; it built and published the stable installer, but did not run lint or functional tests.
- Pre-production workflow run 77 completed successfully; release-channel tests, lint, build, Electron smoke test, beta installer and beta release verification all passed.
- The Restaurant/Munimji E2E scripts are present and documented as passed in TESTING.md, but are not steps in the inspected workflow run. Their execution is not independently confirmed by that CI run.

## Open verification limits

- No local clone/build/test was executed in this audit session.
- No live Vercel dashboard/environment variables were accessed.
- No Google Drive backup or restore was executed against the real backup account.
- No npm audit/Dependabot advisory report was available; dependency security status remains unverified.
- Firebase console/security rules were not accessed.
- No real customer data, production database, cloud secrets or paid services were accessed.
- GitHub source review is not a penetration test.

## Phase 2 entry gates

Before implementing cloud persistence:
1. User approves Phase 2 scope and free-tier provider selection.
2. Reconcile pre-production/main history and identify the authoritative source baseline.
3. Re-run clean install/build on the exact approved baseline; fix lockfile mismatch.
4. Establish automated tests that run in CI, including Restaurant/Munimji regression.
5. Define secure auth/session and tenant/shop authorization architecture before creating public cloud endpoints.
6. Define schema and import dry-run using sanitized fixtures.
7. Obtain explicit approval before creating cloud resources or moving any real business data.

## Latest next step

Prepare Phase 2 database design from the audited `DatabaseState` and business workflows. Do not create a cloud project, modify application code, merge branches or deploy until Phase 2 is separately approved.


## Phase 1 documentation commits

- API security inventory: `8dc7395a13ca22452fa536e162362a2910add779`
- Branch/release audit: `46a84d280aeb363a36de59134b88481ef07d3675`
- Persistent status baseline: `5f99f0bec432dfe23a4c861d8ddde96be5803798`
- Cloud architecture audit addendum: `710ead70400348ac84cd60288e338189090fd45b`
- Regression audit addendum: `42b29a7220a670226e126e6db640a34b1e77f2e0`
- Phase 1 checklist completion: `a2eeb6123cf3e7c8b2c3f393e1f4ff562592ae8d`
- Migration roadmap addendum: `d595a6c9d68b312cc46cc4afd039dc7668ac89c6`

Latest checklist formatting commit: `66d6469c3a442e46e1d153a98c7f8f36fff37d1c`.

This branch contains documentation only. No source code, tests, package manifests, workflows, installer configuration, secrets, or data files were changed.


## Phase 2 progress — database architecture draft

Phase 2 has started as a design-only activity.

Created:
- `docs/PHASE2_DATABASE_DESIGN.md` — tenant/shop model, module boundaries, data rules, stock ledger, Restaurant order persistence, Liquor Shop schema, security model, JSON import mapping and acceptance gates.
- `docs/sql/001_initial_schema_draft.sql` — initial PostgreSQL DDL draft for identity, tenants/shops, master data, inventory, invoices/payments, Restaurant orders, Liquor Shop and audit/idempotency foundations.

Important limitations:
- This is not yet a complete schema for every existing module. Quotations, challans, stock transfers, offers, loyalty ledgers, numbering sequences, tax/TCS compliance configuration and RLS policies are explicitly follow-up migrations after full field/workflow review.
- SQL has not been executed or integration-tested against PostgreSQL. It must first be tested on an isolated database with migration and rollback/forward-only review.
- No Neon project, database, credentials or cloud resource was created.
- No app code, main, pre-production, release, installer or customer data was modified.
- The SQL is a design draft, not a production-ready migration.

Next Phase 2 tasks:
1. Complete field-level mapping for every current `DatabaseState` collection and less-visible modules.
2. Review constraints, indexes, nullability and document numbering rules.
3. Validate SQL against a disposable PostgreSQL instance once provider approval and isolated environment are available.
4. Build seed fixtures and migration reconciliation tests.
5. Only after design approval, implement repository interfaces and test migration tooling.


## Phase 2 progress update — 2026-12-03

Completed a source-type-level field mapping using `src/types.ts` from `main` and compared it against the current PostgreSQL DDL draft.

Created:
- `docs/PHASE2_FIELD_MAPPING.md` — maps every root `DatabaseState` collection and nested business, item, party, invoice, quotation, challan, stock-transfer, loyalty and restaurant types to proposed relational destinations; records gaps and reconciliation rules.

Newly identified schema gaps:
- The initial SQL draft still lacks quotations, delivery challans, stock transfers, offers, party/loyalty ledgers and shop installation metadata.
- Several invoice promotion/loyalty snapshots are not yet represented.
- Item availability, legal/display business name separation, payment compatibility, document numbering and actor membership scoping need decisions.
- Stock balance non-negative constraints must be checked against actual existing workflows/data before being retained.
- The current type mapping does not establish actual API write semantics; server route and frontend persistence inspection remains required.

This is still design-only. No application code, database, cloud resource, customer data, main branch, pre-production branch, installer or release was changed. The SQL remains unexecuted and unvalidated against PostgreSQL.


## Phase 2 progress update — runtime workflow inspection

Inspected the 4,900-line `server.ts` from the `main` snapshot and recorded the route-to-collection inventory and current write side effects in `docs/PHASE2_RUNTIME_WORKFLOW_AUDIT.md`.

Key implementation implications:
- The JSON persistence layer rewrites the entire state and catches write errors without propagating failure; this must not be copied into cloud repository code.
- Invoice create/edit/delete currently performs stock, party balance, loyalty and source-document mutations in one handler. Cloud posting needs a single transaction and idempotency.
- Stock transfer and delivery challan routes mutate inventory directly; transfer stock is clamped rather than rejected when insufficient.
- Main-branch Restaurant table routes persist table metadata and summaries, not durable order-line records.
- Existing import route uses name/phone/barcode matching and is not suitable as a cloud migration importer.
- Munimji can mutate multiple collections and therefore must call authorized business services rather than writing a full state snapshot.

The runtime audit is static inspection only. It does not establish behavior on the pre-production branch and no routes/tests were executed. Next: inspect the client call sites and pre-production Restaurant persistence, then revise the schema from confirmed payloads. Still no source-code, main, pre-production, database, cloud-resource, customer-data or release changes.


## Phase 2 progress update — Restaurant branch compatibility

Compared `server.ts` from `main` and `pre-production` and documented the observed order snapshot shape and lifecycle in `docs/PHASE2_RESTAURANT_COMPATIBILITY_AUDIT.md`.

Confirmed from source:
- Main table routes do not preserve the complete running-order cart snapshot.
- Pre-production stores the running order inside each table record: draft metadata, item lines, extra charges, notes, invoice-number snapshot and update timestamp.
- Pre-production has a stale-empty-payload merge guard and read-after-write verification for a table update.
- Pre-production checkout constructs and appends an invoice in its own Munimji action path and updates tracked stock there. It does not use the standard invoice route in the inspected checkout block; side effects must be compared before service consolidation.
- The beta implementation is still whole-JSON persistence; there is no database row lock/version check in the inspected route.

No functional test was run, and source inspection does not prove the beta flow passes. The migration target remains normalized restaurant order header/lines/charges with a safe legacy snapshot importer. No source code, either branch, database, cloud resources, customer data, installer or release was changed.


## Phase 2 progress update — frontend API contract audit

Inspected the pre-production frontend call sites in `src/App.tsx`, `src/components/InvoicingView.tsx`, `src/components/TablesView.tsx` and `src/types.ts`. Recorded the observed payload contract and proposed cloud use cases in `docs/PHASE2_FRONTEND_API_CONTRACT_AUDIT.md`.

Confirmed:
- The POS saves a full replacement snapshot of the current restaurant cart, not an additive line delta.
- The saved draft includes customer, billing, payment, source challan/quotation and order-type fields in addition to item lines.
- POS checkout currently posts the invoice and clears the table in two separate operations; these are not atomic.
- The pre-production code also has a separate Munimji checkout path, so the two checkout paths need fixture-based equivalence tests before consolidation.
- Table open currently refreshes the entire `/api/db` state rather than requesting one shop-scoped table/order resource.
- A separate `restaurant_order_charges` table, order versioning, source-order uniqueness and an atomic checkout use case are needed in the proposed cloud model.

No source code, SQL, tests, cloud resources, main/pre-production branch, installer or release was changed. The audit is static source review; tests remain to be run.


## Phase 2 progress update — test/CI readiness

Reviewed the `pre-production` package manifest and recorded current test exposure and the minimum regression gates in `docs/PHASE2_TEST_CI_READINESS.md`.

Confirmed from `package.json`:
- Available checks include TypeScript lint, build, release-channel test and Electron smoke test.
- No top-level `test`, `test:e2e`, `test:restaurant` or Playwright command is declared.
- Restaurant save/reopen/add/checkout and idempotency scenarios are not represented as a package-level automated test gate in this snapshot.

This is a package-manifest review, not a complete repository file inventory; no claim is made that no test-related files exist elsewhere. No test/build was run and no dependency, workflow, source, database, cloud resource, main/pre-production branch, installer or release was changed.


## Phase 2 progress update — schema completion draft and validation plan

Created:
- `docs/sql/002_complete_business_modules_draft.sql` — additive PostgreSQL draft for shop onboarding metadata, legal/display name separation, party and loyalty ledgers, offer schemes and applied-offer snapshots, quotations, delivery challans, challan charges, stock transfers, restaurant order draft metadata and charges, item availability, document numbering, import mappings/runs, and cross-document foreign keys.
- `docs/POSTGRESQL_VALIDATION_PLAN.md` — isolated PostgreSQL 15+ apply procedure, catalog checks, positive/negative constraint tests, transaction/concurrency test gates and unresolved business decisions.

Additional integrity constraints in 002:
- Invoice source references are tenant/shop-scoped.
- Restaurant order-to-invoice references are tenant/shop-scoped and unique.
- At most one open/submitted order per table.
- A batch referenced by a stock balance, movement or transfer line must belong to the same item and shop.
- Legacy import identity mapping is unique per tenant/shop/source collection/source ID.

Validation status:
- SQL files were inspected statically only.
- The current execution environment has no PostgreSQL client/server and no Docker/Podman runtime. The SQL has NOT been executed or parsed by PostgreSQL; syntax and constraint validity remain unverified.
- No cloud database or project was created.
- No app source, main, pre-production, customer data, installer or release was changed.

Next gate: validate both DDL files on a fresh disposable PostgreSQL 15+ instance, resolve any SQL errors, then run positive/negative integrity tests. Do not implement cloud persistence until this gate and remaining business decisions are complete.


### Additional schema integrity review

Extended the Phase 2 additive SQL draft to ensure reversal references for stock movements, party-ledger entries and loyalty-ledger entries are constrained to the same tenant and shop. Added the matching negative test to the PostgreSQL validation plan.

This is still unexecuted DDL. The additional constraints improve isolation at the schema layer but do not replace authorization checks or RLS.


## PostgreSQL CI validation update

Added `.github/workflows/postgres-schema-validation.yml`, which applies both draft SQL files on disposable PostgreSQL 15 and 16 service containers. It checks expected schema objects and index validity, and now also runs `docs/sql/tests/001_schema_integrity_negative_tests.sql`.

The first CI run exposed a missing composite unique key on `payments(tenant_id, shop_id, id)`; this was fixed in `001_initial_schema_draft.sql`. Follow-up run #3 passed both DDL apply and schema/index assertions on PostgreSQL 15 and 16.

A further run including the new negative integrity tests is in progress. Until it completes, those tests remain unverified. This CI uses ephemeral GitHub Actions service databases only; no cloud database was provisioned and no production/customer data was involved.


### Schema gap review and restaurant order ownership

Created `docs/PHASE2_SCHEMA_GAP_REVIEW.md` documenting the remaining blockers: RLS/auth context, atomic posting, stock and ledger projections, legacy reconciliation, restaurant checkout semantics, liquor jurisdiction review and operations.

Added a composite constraint so a restaurant table's `active_order_id` must belong to that exact table, not merely to the same shop. Added a negative test for this case and wired it into the PostgreSQL 15/16 CI workflow. Latest run #7 completed successfully on both PostgreSQL 15 and PostgreSQL 16, including the new same-table active-order ownership test.


### Authorization design prepared

Created `docs/PHASE2_TENANT_AUTHORIZATION_MATRIX.md` covering trusted tenant/shop request context, tenant and shop role intent, capability defaults, sensitive-operation approvals, business-mode route gates, API guard sequence, RLS implementation contract and required negative security tests. It is a design proposal only; no RLS policies or application middleware have been implemented.


### Latest PostgreSQL validation run

CI run #9 passed on PostgreSQL 15 and PostgreSQL 16. It applies both draft schema files, checks expected tables/indexes, inserts valid invoice/payment/party-ledger/loyalty-ledger/stock-balance fixtures, then verifies negative tenant/shop, actor, batch, restaurant order and idempotency constraints. This is schema-level test coverage only; business transaction services, RLS, concurrency and import reconciliation remain unimplemented.


### Transactional service contract prepared

Created `docs/PHASE2_TRANSACTIONAL_SERVICE_CONTRACT.md` defining atomic service behavior for invoice posting, payment allocation, stock transfers, challan dispatch/conversion, restaurant order save/checkout, liquor purchase inward, counter sales and daily close. It also defines idempotency, sequence locking, repository interfaces and local JSON adapter compatibility. This is a design artifact; no API endpoints, repository code or SQL posting procedures have been implemented.

### Endpoint-to-capability authorization mapping

Created `docs/PHASE2_ENDPOINT_CAPABILITY_MATRIX.md` mapping the audited API routes to explicit server-side capability requirements, public/bootstrap exceptions, shop/tenant scope, business-mode gates, destructive-operation controls, local-vs-cloud restrictions and acceptance tests.

Important boundary: this is still a design contract. It does not mean the current API routes are protected. Before middleware implementation, the route inventory must be re-scanned against the exact selected source baseline and compared with pre-production-only routes and Munimji action handlers. Unlisted routes must fail closed.

### PostgreSQL RLS security design

Created `docs/PHASE2_RLS_SECURITY_DESIGN.md` after classifying the current DDL tables into global identity, tenant-scoped and shop-scoped groups. The design specifies:
- Separate migration-owner, non-login RLS helper and non-owner `NOBYPASSRLS` API runtime roles.
- Trusted transaction-local `app.user_id`, `app.tenant_id` and `app.shop_id` context.
- Active tenant + shop membership checks, fail-closed policy templates and special handling for `app_users`, `audit_logs` and idempotency records.
- Missing durable session storage and unresolved tenant-owner/shop-membership policy as prerequisites.
- PostgreSQL 15/16 positive/negative RLS test matrix, role/catalog assertions and connection-pool context-leak tests.

This is design-only. No RLS policies, roles, session table, API middleware or cloud resources were created. Existing schema validation CI remains unchanged. The next implementation gate is to settle the API session/context contract and owner-to-shop membership rule, then add the RLS migration and disposable CI tests.

### Authentication/session foundation draft

Created `docs/PHASE2_AUTH_SESSION_ARCHITECTURE.md` defining Argon2id password storage, safe handling of legacy plaintext credentials, opaque 256-bit session tokens with SHA-256 digests, cookie/CSRF rules, idle and absolute expiry proposals, session revocation/rotation, tenant/shop context resolution and authentication test requirements.

Added draft SQL objects:
- `docs/sql/003_auth_sessions_draft.sql`: `app_sessions` and `app_password_reset_tokens`, with digest-length, expiry, revocation-consistency constraints and supporting indexes.
- `docs/sql/tests/002_auth_session_constraints.sql`: positive and negative constraint fixtures.
- Updated PostgreSQL 15/16 schema validation workflow to apply the third draft and run the new tests.

The SQL is still a draft and is validated only through disposable CI. It is not connected to the application; no real user/session data was changed. Cloud login must not accept legacy plaintext credentials; the proposed safe cutover is forced password reset and revocation of legacy sessions. Session lifetimes and Electron credential transport remain decisions requiring approval.

Authentication schema CI evidence:
- GitHub Actions run #13: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47114109270) — **success**.
- PostgreSQL 15 and PostgreSQL 16 jobs both passed.
- Both jobs applied drafts 001, 002 and 003, ran existing tenant/shop integrity negative tests, and ran the new authentication session constraint tests.
- This validates DDL application and listed constraints only; it does not validate password hashing code, live session middleware, cookie/CSRF behavior, RLS or end-to-end login.


## Phase 2 progress update — RLS draft and PostgreSQL 15/16 validation

Created:
- `docs/sql/004_rls_security_draft.sql` — explicit RLS enable + FORCE coverage for all 53 tables in schema drafts 001–003; global/tenant/shop policies; transaction-local context helper functions; active tenant/shop membership predicates; a NOLOGIN BYPASSRLS guard role that owns only the two SECURITY DEFINER membership predicates; and a NOLOGIN NOBYPASSRLS runtime test role.
- `docs/sql/tests/003_rls_behavior_tests.sql` — catalog/role assertions and behavior tests for valid Shop A scope, tenant shop metadata, self-only shop membership visibility, cross-shop and cross-tenant isolation, malformed context fail-closed behavior, scoped insert, cross-scope insert/update rejection, transaction-local context cleanup, and append-only audit logging.
- Updated `.github/workflows/postgres-schema-validation.yml` to apply 004 and run the RLS behavior tests in both PostgreSQL 15 and 16 jobs.

CI evidence:
- Run #17 failed on the first RLS attempt because the SECURITY DEFINER membership helper lacked execute permission on the private current-user helper. The logs were inspected; the failure was not ignored.
- Fixed the helper grant and removed an invalid test query against the deliberately ungranted `app_users` table.
- Run #19: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47116737155) — **success**.
- PostgreSQL 15 and PostgreSQL 16 jobs both completed successfully. Both applied drafts 001–004 and passed schema/index assertions, tenant/shop integrity tests, auth-session constraint tests and the RLS behavior test step.

Security and implementation limits:
- RLS SQL is still a reviewed draft validated only against disposable GitHub Actions databases. It has not been applied to a cloud or production database.
- The CI runtime role is NOLOGIN so the workflow can safely `SET ROLE` to it; a real API login credential/role must be provisioned separately after provider capabilities and deployment design are approved.
- The current behavior tests cover the scenarios listed above; suspended membership, inactive tenant/shop, password-reset function paths, full pooled API request integration, and capability authorization remain additional gates.
- The membership guard has BYPASSRLS by design but is NOLOGIN and owns only two narrow membership-check functions. Provider support and least-privilege role provisioning still require provider-specific review.
- No API middleware, repository code, app source, cloud resource, database credential, production data, installer, release, `main` or `pre-production` was changed.


### RLS inventory completeness follow-up

A second inventory comparison found that `shop_install_metadata`, added by schema draft 002, had not been included in the first RLS policy list. Added it to the RLS enable/FORCE inventory, the shop-scoped policy/grant list and the behavior-test inventory. The behavior test now also fails if any public base table is absent from the explicit RLS inventory.

- Run #22: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47117086810) — **success** on PostgreSQL 15 and 16 with all 54 tables included in the RLS inventory.
- Run #23: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47117179504) — PostgreSQL 15 **success**; PostgreSQL 16 was still initializing its service container at the time of this status update. This run adds the automatic unclassified-public-table assertion.


### Expanded RLS behavior suite — final verification

Expanded `docs/sql/tests/003_rls_behavior_tests.sql` to cover:
- Active tenant membership without shop membership (must not access shop rows).
- Suspended tenant membership and suspended shop membership (must fail closed).
- Active membership against an inactive shop (must fail closed).
- Unscoped INSERT denial.
- Session-row self-scope and rejection of cross-user session creation.
- Audit-log UPDATE and DELETE denial.
- Complete public base-table inventory comparison against the explicit 54-table RLS inventory.

The expanded suite initially exposed a mistaken expected count for tenant-level shop metadata and malformed anonymous-block delimiters in the new test cases. Both were fixed after inspecting GitHub Actions logs.

Final evidence:
- Run #27: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47117957343) — **success**.
- PostgreSQL 15 and PostgreSQL 16 jobs both passed every step: schema drafts 001–004, object/index assertions, tenant/shop integrity tests, authentication-session constraints, expanded RLS behavior tests, and table inventory output.
- The RLS tests run under `SET ROLE billing_app_runtime`, not as the schema owner.

Run #27 is the current verified CI gate for this RLS draft. Application middleware, cloud provider-specific role provisioning, database credentials, live API integration and production deployment remain unimplemented and unauthorized.


## Phase 2 progress update — narrow authentication functions

Created:
- `docs/sql/005_auth_functions_draft.sql` — narrow SECURITY DEFINER functions for auth-user lookup, session creation, session resolution with idle refresh, single-session revocation, bulk revocation, reset-token issuance and atomic password-reset consumption.
- `docs/sql/tests/004_auth_function_tests.sql` — function ownership/ACL assertions and lifecycle tests for login lookup, active session creation/resolution, logout revocation, reset-token one-time use, password-hash replacement, session revocation after reset, locked-account rejection and invalid digest rejection.
- Updated `.github/workflows/postgres-schema-validation.yml` to apply draft 005 and run auth-function lifecycle tests on PostgreSQL 15 and 16.

Privilege boundary:
- The NOLOGIN `billing_rls_guard` role receives only SELECT on `app_users`, SELECT/INSERT/UPDATE on session/reset-token tables, and column-level UPDATE on `app_users(password_hash, updated_at)` for the reset function.
- The ordinary runtime role receives EXECUTE on the narrow functions, not direct SELECT on `app_users` or direct access to reset-token rows.
- All seven functions are owned by the NOLOGIN guard role, use a fixed `pg_catalog` search_path, revoke PUBLIC execution and grant execution to the runtime role.

CI evidence:
- Initial attempts exposed invalid UUID test data and then a missing column-level password UPDATE grant. Both were fixed after inspecting job logs.
- Run #33: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47118837064) — **success**.
- PostgreSQL 15 and 16 jobs both passed every workflow step, including RLS behavior tests and the new authentication function lifecycle tests.

These functions remain draft database artifacts. The Express API does not call them yet; no password hashing package, PostgreSQL driver, cloud credential or live database was added. The next implementation slice is the isolated cloud PostgreSQL pool + transaction/context wrapper, with provider-neutral configuration and explicit local/cloud mode separation. Run lint/build and add API integration tests before registering any cloud routes.


## Phase 2 progress update — isolated cloud transaction foundation

Added isolated cloud foundation modules without changing the existing local JSON route behavior:
- `src/server/cloud/runtimeConfig.ts` — explicit `BOH_STORAGE_MODE=local|cloud` resolution. Local remains the default; cloud mode fails closed without server-side `DATABASE_URL`. The database URL must never be serialized to a renderer/API response.
- `src/server/cloud/tenantTransaction.ts` — provider-neutral pool/client interfaces, explicit BEGIN/COMMIT/ROLLBACK handling, one-connection transaction scope, UUID validation and transaction-local user/tenant/shop RLS context. Tenant-only transactions explicitly set an empty shop context.
- `src/server/cloud/tenantTransaction.test.ts` — eight Node test cases for mode selection, missing configuration, invalid UUIDs, transaction ordering, context values, rollback, commit failure and connection release.
- Added `npm run test:cloud`.
- Added `.github/workflows/cloud-migration-validation.yml` for cloud foundation lint, tests and production build on `cloud-migration-phase1`.

Build evidence:
- First two attempts failed because the UUID validator incorrectly required RFC version/variant bits, while PostgreSQL UUID columns accept any canonical 128-bit UUID value used by the existing test fixtures.
- Relaxed validation to canonical UUID formatting without version/variant restrictions.
- Run #3: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47119473880) — **success**.
- Install dependencies, TypeScript lint, all cloud foundation unit tests and the production Vite/Express build all passed.

Important limits:
- This is an isolated infrastructure abstraction only. It is not yet wired into `server.ts`, no PostgreSQL driver/pool instance is created, and no cloud route is registered.
- Existing local/Electron JSON persistence remains the default and was not changed.
- The workflow uses `npm install` because the repository's package-lock root metadata is already inconsistent with package.json; the runner's lockfile reconciliation is ephemeral and no lockfile rewrite was committed.
- No provider, database, credential, deployment, production data, installer or release was created/changed.


## Phase 2 progress update — cloud session and membership middleware

Added isolated, currently unregistered cloud authentication components:
- `src/server/cloud/authRepository.ts` — typed calls to the narrow SQL auth/session functions; no direct query against `app_users`.
- `src/server/cloud/sessionTokens.ts` — 32-byte cryptographically random base64url tokens and SHA-256 digest generation.
- `src/server/cloud/tenantMembership.ts` — verifies active tenant and selected shop membership through the RLS helper predicates inside transaction-local context.
- `src/server/cloud/authMiddleware.ts` — Express middleware resolves the secure session cookie, validates tenant/shop identifiers, checks active membership and attaches an immutable `cloudPrincipal`. Supports tenant-only routes when explicitly configured.
- Added unit tests for token generation, repository calls, missing/invalid/expired sessions, denied memberships, malformed context, valid principal attachment and tenant-only context.

CI evidence:
- Run #9: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47120185552) — **success**.
- Dependency installation, TypeScript lint, all cloud foundation tests and production application build passed.

Not yet implemented: actual PostgreSQL pool/driver, login/logout HTTP endpoints, cookie issuance/clearing, CSRF/origin protection, rate limiting, route capability checks, cloud route registration or server bootstrap selection. The middleware is not wired into the existing local routes. Local JSON/Electron mode remains unchanged.


## Phase 2 progress update — PostgreSQL driver, TLS pool and runtime lifecycle

Added:
- `pg` and `@types/pg` dependencies.
- `src/server/cloud/dbPool.ts` — provider-neutral PostgreSQL pool adapter implementing the existing `CloudPgPool` contract. It enforces PostgreSQL URL schemes, rejects `sslmode=disable`, strips connection-string SSL overrides and uses certificate-verified TLS (`rejectUnauthorized: true`). Pool size/timeouts are bounded; health check is `SELECT 1`; close ends the pool. Connection strings are not logged or returned.
- `src/server/cloud/dbPool.test.ts` — configuration, TLS, invalid URL, health-check and shutdown tests.
- `src/server/cloud/cloudRuntime.ts` — local mode never creates a PostgreSQL pool; cloud mode fails startup on missing/invalid config or failed health check and closes the pool on failure.
- `src/server/cloud/cloudRuntime.test.ts` — local isolation, cloud health-check, fail-closed startup and shutdown tests.

CI evidence:
- Pool adapter run #12: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131039956) — success.
- Runtime lifecycle run #13: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131433316) — success.
- Runtime lifecycle run #14: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47131443316) — success.
- All runs passed dependency installation, TypeScript lint, cloud unit tests and production application build.

Boundary:
- The PostgreSQL pool and runtime factory are not yet wired into `server.ts`; no cloud API listener/routes are exposed.
- No provider account/database/credential has been provisioned.
- SSL uses strict certificate verification. Provider-specific CA requirements and connection limits still need confirmation before deployment.
- Existing local JSON/Electron persistence remains the default and unchanged.


## Phase 2 progress update — Argon2id password service and login core

Added:
- `argon2` dependency.
- `src/server/cloud/passwordService.ts` — Argon2id hashing and verification, 19 MiB memory cost, time cost 2, parallelism 1, 32-byte hash; new password validation (12–1024 UTF-8 bytes). Verification fails closed for non-Argon2id/invalid hashes. No plaintext fallback.
- `src/server/cloud/authService.ts` — normalized email lookup, active-account requirement, password verification, opaque token generation and session creation. Default session expiry proposals remain 12-hour idle / 7-day absolute. Raw token is returned only to trusted server-side caller for future cookie handling.
- `src/server/cloud/authService.test.ts` — real Argon2id hash/verify plus generic failure behavior and session creation tests.

CI evidence:
- Run #18: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47132107219) — **success**.
- Dependency installation, TypeScript lint, all cloud unit tests and production build passed.

Not yet implemented: login/logout HTTP routes, secure cookie issuance/clearing, CSRF/origin validation, distributed rate limiting, account recovery endpoints, and actual cloud bootstrap registration. Auth service is an isolated server module; no existing local login route or password behavior was changed. Legacy plaintext local passwords are not migrated or accepted by this cloud-only service.


## Phase 2 progress update — secure authentication HTTP routes

Added isolated router `src/server/cloud/authRoutes.ts`:
- `GET /csrf`: HTTPS + exact Origin allowlist; creates a 256-bit CSRF token; sets a Secure/HttpOnly/SameSite=Lax host cookie and returns the token with no-store.
- `POST /login`: HTTPS, exact Origin, Fetch Metadata and CSRF double-submit validation; validates request body; uses IP and hashed-account rate-limit keys; calls Argon2id authentication within a DB transaction; returns generic invalid-credential errors; sets Secure/HttpOnly/SameSite=Lax session cookie and rotates CSRF token.
- `POST /logout`: validates Origin/CSRF, resolves and revokes the current session in a transaction, then clears both cookies.
- Added `SharedRateLimitGate` injection contract. No process-local fallback exists; missing/unavailable shared rate-limit service fails closed. A real shared-store adapter is still unselected/unconfigured.

Added `src/server/cloud/authRoutes.test.ts` with real loopback Express HTTP tests for origin/HTTPS, CSRF, cookie attributes, login, rate limiting, generic errors and logout revocation.

Final CI:
- Run #25: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47136735344) — **success**.
- TypeScript lint: success.
- Cloud unit tests: success (39 tests).
- Production application build: success.

Important boundary: router is not mounted in `server.ts` or any public cloud bootstrap. Tests use a fake PostgreSQL pool and injected authentication/limiter services; real PostgreSQL 15/16 API integration tests remain required. Express proxy trust must be configured only for known TLS proxy hops before mounting. Local login, local JSON persistence and Electron behavior are unchanged. No database/provider provisioning or deployment occurred.


## Phase 2 progress update — shared PostgreSQL login rate limiter

The injected rate-limit contract now has a concrete shared PostgreSQL implementation:
- `src/server/cloud/postgresRateLimit.ts` hashes each IP/account limiter key with SHA-256 and calls only `app_private.consume_cloud_rate_limit(...)`.
- IP policy: 30 attempts / 15-minute window / 15-minute block.
- Account policy: 10 attempts / 15-minute window / 30-minute block.
- The SQL function uses an atomic `INSERT ... ON CONFLICT DO UPDATE` so all API instances sharing the database use the same counter.
- Runtime role can execute the function but cannot read or write the underlying private bucket table directly.
- Added `docs/sql/006_shared_rate_limit.sql` and `docs/sql/tests/005_shared_rate_limit.sql`, plus adapter unit tests.
- The API router still fails closed if the database-backed limiter errors.

CI:
- Cloud foundation run #27: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47137479269) — success (lint, cloud tests, production build).
- PostgreSQL schema run #37: [PostgreSQL Schema Draft Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47137553621) — PostgreSQL 15 and 16 both success. SQL 006 applied; runtime-role privilege and blocked-key behavior tests passed.

This gives the current code a shared-store limiter implementation without selecting Redis or another provider. It still requires the same cloud PostgreSQL database to be provisioned and configured. The auth router remains unmounted; no production database or service was changed.


## Phase 2 progress update — real PostgreSQL authentication API integration

Added:
- `src/server/cloud/authPostgres.integration.test.ts`: boots a real Express HTTP server, uses an actual PostgreSQL runtime login role, inserts an Argon2id test user through a disposable admin connection, and exercises CSRF bootstrap, wrong-password rejection, successful login, session digest persistence, shared PostgreSQL rate-limit buckets and logout revocation.
- `.github/workflows/cloud-auth-integration.yml`: runs the integration test against disposable PostgreSQL 15 and 16 service containers. It applies SQL drafts 001-006, grants LOGIN only to the disposable test role and connects the application pool as `billing_app_runtime`; it does not use a table-owner connection for application requests.
- The integration test found a logout edge case: a one-millisecond future expiry could become past by the time PostgreSQL evaluated it, so the session lookup returned no row and logout did not revoke. Updated logout to use the normal 12-hour idle extension inside the same transaction, then require revocation to return true.

Final CI:
- Cloud foundation run #29: [Cloud Migration Foundation Validation](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396488) — success (TypeScript lint, cloud unit tests and production build).
- Cloud auth integration run #2: [Cloud Authentication PostgreSQL Integration](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47138396507) — PostgreSQL 15 **success**, PostgreSQL 16 **success**. Both applied all six SQL drafts and passed real login/rate-limit/logout HTTP integration.

The initial integration run #1 exposed the logout timestamp issue; it was fixed and both versions passed on run #2. This is the first end-to-end API/database proof for cloud authentication. It does not prove business API routes, tenant/shop business data workflows, production provider configuration or public deployment.

The router remains unmounted. Local JSON/Electron mode is unchanged. No real cloud database, credentials, deployment, `main` or `pre-production` changes were made.


## Phase 2 progress update — isolated cloud API bootstrap and tenant/shop discovery

Added a separate cloud-only Express entry point:
- src/server/cloud/cloudServerConfig.ts validates CLOUD_DATABASE_URL (PostgreSQL with TLS required), exact HTTPS origins, CLOUD_PORT and an explicit bounded CLOUD_TRUST_PROXY_HOPS value.
- src/server/cloud/cloudServer.ts builds a separate API app. It does not import/start server.ts, Vite, Electron, local JSON persistence or local backup jobs.
- src/server/cloud/cloudServerEntry.ts is the dedicated executable entry point.
- package scripts: cloud:dev, build:cloud and cloud:start.
- Cloud bootstrap mounts the existing auth router and authenticated /api/context tenant/shop discovery routes. It applies strict credentialed CORS to the configured origin allowlist and sanitized error responses.
- Before opening the HTTP listener, startup checks the PostgreSQL connection and verifies the login is a non-superuser, NOBYPASSRLS member of billing_app_runtime.
- Added docs/PHASE2_CLOUD_API_BOOTSTRAP.md with environment and security boundaries.

Added tenant/shop discovery:
- src/server/cloud/tenantContextRoutes.ts authenticates the Secure session cookie and resolves/extends the session using the narrow PostgreSQL auth function.
- GET /api/context/tenants lists only active tenant memberships for the authenticated user.
- GET /api/context/tenants/:tenantId/shops lists only shops with active explicit shop membership; foreign or inactive tenant membership returns 403.
- docs/sql/007_tenant_discovery_functions.sql adds SECURITY DEFINER discovery functions that derive identity from app.user_id and accept no caller-supplied user ID.
- docs/sql/tests/006_tenant_discovery_functions.sql verifies tenant/shop discovery isolation using billing_app_runtime.
- authPostgres.integration.test.ts now exercises tenant list, shop list, unauthenticated access and foreign-tenant denial over real HTTP/PostgreSQL.

CI evidence:
- Cloud foundation run #45: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925030 — success (TypeScript lint, cloud unit tests, production build).
- Cloud authentication integration run #22: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47142925131 — PostgreSQL 15 and 16 both success. Both versions applied SQL drafts 001–007, passed cloud unit/config tests, built the standalone cloud bundle, passed tenant/shop discovery SQL isolation tests and real HTTP auth/context integration.

Boundary:
- Cloud API bootstrap is implemented but has not been started or deployed against a persistent provider.
- No Neon database/project, credentials or secrets were created.
- No business APIs are migrated yet; there is no cloud CRUD for invoices, inventory, restaurant or liquor workflows.
- Tenant/shop discovery does not persist a selected shop. Each future shop-scoped API must validate membership and execute business queries inside withTenantTransaction.
- Existing local JSON persistence, Electron, main and pre-production remain unchanged.


## Phase 2 progress update — transaction-bound tenant/shop authorization

Added reusable authorization primitives:
- withAuthorizedTenantTransaction validates the authenticated user's active tenant membership and, when supplied, active shop membership using the PostgreSQL SECURITY DEFINER predicates.
- Membership checks, transaction-local app.user_id/app.tenant_id/app.shop_id settings and business work all run on the same checked-out connection and transaction. A failed check rolls back before protected work runs.
- shopAuthorization.ts defines explicit role defaults for shop_owner, manager, cashier, stock_operator, accountant and viewer.
- Limited-scope and approval-only actions remain denied for non-owner roles until the corresponding scope/approval workflow exists.
- Permission overrides accept only explicit booleans for known capabilities; malformed or unknown entries fail closed.
- withAuthorizedShopTransaction loads the caller's active shop membership under RLS and checks the requested capability before invoking the business callback.
- Cloud API error handling maps authorization failures to a generic 403 without disclosing SQL or membership details.

Tests cover role defaults, overrides, invalid permissions, transaction ordering, rollback on denied membership/capability and real PostgreSQL shop membership/capability enforcement. The RLS draft was also corrected to include shop_install_metadata in the shop-scoped policy/grant inventory; its regression test now verifies scoped access.

CI:
- Cloud foundation run #53: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47144708685 — TypeScript lint, cloud unit tests and production build passed.
- Cloud authentication integration run #34: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47144708944 — PostgreSQL 15 and 16 both passed migrations, unit/config tests, standalone cloud build, tenant/shop isolation and real HTTP integration including capability checks.

These helpers are the authorization foundation for future business routes; no invoice, stock, restaurant or liquor CRUD routes have been migrated.


## Phase 2 progress update — first read-only shop business API

Added a first cloud business endpoint without changing the local client:
- Extracted reusable verified session middleware to src/server/cloud/cloudSession.ts.
- Added GET /api/v2/tenants/:tenantId/shops/:shopId/profile in src/server/cloud/shopProfileRoutes.ts.
- The route derives user identity from the HttpOnly session cookie, validates active tenant and shop membership in the same PostgreSQL transaction, enforces shop.profile.read, and queries business_profiles under RLS.
- The response is a safe profile DTO only: legal/display name, GSTIN, address, state/city/pincode, phone/email, signature text and logo URL. Bank and UPI details and regulatory license fields are not exposed.
- The route is mounted only in cloudServer.ts. Unsafe requests require a constant-time double-submit CSRF token check. Its PATCH operation requires Idempotency-Key, enforces shop.profile.manage, updates the profile and audit log atomically, and replays same-key/same-payload responses while rejecting key reuse with a different payload. Cloud CORS explicitly allows PATCH and the Idempotency-Key header for trusted origins. Existing local server, Electron and frontend calls are unchanged.
- Real PostgreSQL 15/16 HTTP integration seeds a profile, authenticates a cashier, verifies safe profile read and cashier write denial, promotes the test membership to shop_owner, verifies audited profile update, same-key replay and different-payload conflict.

CI:
- Cloud foundation run #66: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47147010698 — success.
- Cloud authentication integration run #50: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47147595665 — PostgreSQL 15 and 16 both success, including standalone cloud build, shop-profile read/update, audit logging, idempotent replay and role denial.

The GET route is read-only. An owner-only PATCH route is also implemented: it requires an Idempotency-Key, validates shop.profile.manage, locks/upserts the profile, writes an audit snapshot and stores the replay response in the same transaction. Settings, items, inventory, invoices, restaurant orders and liquor workflows remain unimplemented in cloud APIs. Party search and create endpoints are now implemented separately below.


## Phase 2 progress update — first party master APIs

Added src/server/cloud/partyRoutes.ts and mounted it only in cloudServer.ts:
- GET /api/v2/tenants/:tenantId/shops/:shopId/parties supports safe search by name, phone or GSTIN, party-type filtering and bounded pagination. It requires party.read and returns only safe party fields.
- POST /api/v2/tenants/:tenantId/shops/:shopId/parties requires party.manage, CSRF validation and Idempotency-Key. It validates party fields, creates the party, writes an audit snapshot and stores the replay response in the same transaction.
- Same-key/same-payload retries replay the original party; same-key/different-payload returns 409. Opening balances are intentionally not accepted because they must be represented by a proper ledger entry.
- Integration coverage verifies cashier read access, cashier create denial, shop_owner creation, audit insertion, replay, conflict and subsequent search.

CI:
- Cloud foundation run #78: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47148913866 — success.
- Cloud authentication integration run #59: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47148913831 — PostgreSQL 15 and 16 both success, including cloud bundle build and real HTTP/PostgreSQL party and profile workflows.

Frontend is not yet wired to these cloud APIs; local JSON/Electron behavior is unchanged.



## Phase 2 progress update — catalog, barcode and stock ledger foundation

Implemented in `src/server/cloud/catalogStockRoutes.ts`, mounted only in `cloudServer.ts`:
- Item search/list with bounded pagination and name/SKU/barcode matching; tenant/shop scoped and requires `catalog.read`.
- Item creation with validated prices, GST, units, SKU and optional first barcode; requires `catalog.manage`, CSRF and Idempotency-Key. Item + barcode + audit snapshot + replay response commit atomically.
- Barcode lookup by exact scanned value and additional barcode registration. Shop-level barcode uniqueness is enforced by the schema.
- Godown list/create. The first godown is marked default; a partial unique index prevents multiple defaults under concurrent creation.
- Stock balance lookup by item and godown, and append-only movement history.
- Manual opening/increase/decrease adjustments require `stock.adjust`, positive quantity and a reason. Item/godown/batch ownership is checked; a conditional balance update prevents negative stock; movement, balance projection, audit and idempotency response commit in one transaction.
- Opening stock is one-time per item/godown/batch; same-key retries replay safely. Insufficient stock returns 409 without changing the ledger.
- Manager and stock_operator receive `stock.adjust`; cashier and viewer remain denied. Runtime database role cannot UPDATE or DELETE stock movement rows; corrections must be compensating movements.

PostgreSQL 15/16 HTTP integration covers cashier denial, item creation/replay/search, barcode lookup, default godown creation, opening stock replay, stock_operator adjustment, insufficient-stock rejection, balances and movement history.

Not implemented yet: item update/archive, barcode deletion/primary reassignment, batch management, inter-godown transfers, purchase/sales posting and frontend wiring. These must be added before calling catalog/stock migration complete. Local JSON and Electron behavior remain unchanged.

Validation evidence for this slice:
- Cloud foundation CI run: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47151333569 — TypeScript lint, cloud unit tests and production app build passed.
- PostgreSQL integration CI run: https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47151556794 — PostgreSQL 15 and 16 both passed migrations 001–008, SQL integrity tests, cloud unit tests, standalone cloud build and real HTTP/PostgreSQL integration including catalog/barcode/stock workflows.
- The new catalog/stock router exists only on cloud-migration-phase1. A check confirmed it is absent from main and pre-production. The main branch was not changed; pre-production has no common ancestor with this working branch and was not touched.



## Cloud catalog and inventory follow-up

The cloud-only catalog/stock API now also includes:
- GET/POST item batches with batch number, manufacture date, expiry date and optional batch purchase/sale/MRP snapshots.
- GET item barcodes, change the primary barcode, and remove an obsolete barcode with an audited, idempotent request.
- Safe item archive endpoint: archival is blocked while positive stock remains, preserving historical references.
- Batch creation is idempotent and audited; batch reads are shop-scoped and require stock.read.
- POST stock transfers moves a specified item/batch quantity between two godowns in one authorized PostgreSQL transaction.
- Each transfer emits paired append-only transfer_out and transfer_in stock movements sharing a transfer ID, updates both balance projections atomically, and writes an audit record.
- Transfer requests require stock.transfer, a reason and an Idempotency-Key. Insufficient source stock is rejected without a partial transfer; same-key retries replay the original response.

Integration coverage was added for batch creation/listing, batch opening stock, transfer movements and idempotent transfer replay. Verified successfully on GitHub Actions: Cloud Migration Foundation Validation run #97 and Cloud Authentication PostgreSQL Integration run #81. The integration workflow applied migrations 001–008 and passed the cloud unit/configuration tests, standalone cloud API build, tenant/shop isolation SQL tests, catalog/stock integrity SQL tests, and the real HTTP/PostgreSQL integration test on both PostgreSQL 15 and PostgreSQL 16.

Still not implemented: item update/edit, batch edit/archive, purchase/sales invoice posting, payment and party ledger posting, frontend API wiring, and cross-business-mode regression. Barcode lifecycle and safe item archive are implemented. Neon provisioning, deployment and production migration remain deferred.


## Cloud catalog follow-up — item edit API

Implemented on `cloud-migration-phase1`:
- PATCH `/api/v2/tenants/:tenantId/shops/:shopId/items/:itemId` requires `catalog.manage`, a valid CSRF-protected session and an `Idempotency-Key`.
- Supports partial updates to item name, SKU, HSN, category, brand, base unit, purchase/sale prices, MRP, wholesale price, GST rate, minimum stock alert and stock-tracking flag.
- Rejects unknown fields, empty patches, malformed values and GST rates above 100. Nullable SKU/category/brand/MRP/wholesale price can be cleared using null or an empty string where applicable.
- Updates are tenant/shop scoped, lock the active item row, write before/after audit snapshots and persist the replayable response in the same PostgreSQL transaction.
- Base unit changes are blocked after stock balance or movement history exists. Disabling stock tracking is blocked while positive stock remains.
- Integration coverage added for cashier denial, successful partial update, retained fields, idempotent replay, idempotency-key conflict, empty-patch validation and inventory safeguards.

Validation is pending the GitHub Actions run for the new commit. This is a cloud-only route; local JSON persistence, Electron startup and local-mode APIs were not changed. The endpoint is not yet wired to the frontend.

Next catalog work: batch edit/archive, then cloud frontend API wiring and broader business-mode regression. Purchase/sales posting and ledger workflows remain separate later stages. Neon provisioning, secrets, production database migration, merge and deployment remain deferred.


## Cloud catalog follow-up — batch edit API

Implemented on `cloud-migration-phase1`:
- PATCH `/api/v2/tenants/:tenantId/shops/:shopId/items/:itemId/batches/:batchId` requires `catalog.manage`, CSRF-protected session and `Idempotency-Key`.
- Supports batch number, manufacture/expiry dates and purchase/sale/MRP price fields with strict validation.
- Updates are scoped to the owning tenant/shop/item, lock the batch row, write before/after audit snapshots and store idempotent responses transactionally.
- Batch number and purchase cost cannot be changed after stock movement or non-zero balance history exists, preventing retroactive changes to inventory identity/valuation.
- Integration tests cover update success, field retention/response values, idempotent replay, invalid date ordering and the stock-history cost guard.
- Batch archive is intentionally not implemented yet: the current batch schema has no active/archive lifecycle flag. It needs a forward migration and explicit behavior for batches with stock/history before it is safe to expose.

Validation: Cloud Migration Foundation Validation #101 and Cloud Authentication PostgreSQL Integration #85 were triggered by the implementation/test commits and are currently running. Do not mark this slice verified until both workflows finish successfully.

## Wine/Liquor mode implementation status and priority

The wine_shop business type and requirements document do not mean the liquor workflow is implemented. The specific Wine/Liquor requirements remain unimplemented: brand+volume product variants, configurable bottle/case conversion, purchase inward and charge allocation/landed cost, TCS treatment, party-specific bottle/case rate cards, wholesale sales, aggregated counter sales, daily closing, and liquor-specific reports.

These requirements are a committed part of this cloud migration and must be delivered in the dedicated Wine/Liquor mode without changing Restaurant, Kirana, Medical, Krushi Seva or other modes. The next domain-design/implementation slice after the shared catalog work is the liquor product/packaging master and its cloud schema/API, followed by purchase inward/landed cost, rate cards, wholesale/counter sales, immutable daily close and reconciliation reports. Regulatory values and rules remain configurable and must be validated against current Maharashtra excise/tax requirements before production use; no rates or statutory rules are to be hard-coded.

Local JSON persistence and Electron remain unchanged. No Neon provisioning, secrets, merge or deployment is authorized or performed.


## Cloud migration checkpoint — 2026-12-04

**Working branch:** cloud-migration-phase1  
**Checkpoint commit:** 60bcbc9f5e39ea7e93509ac09c390ed81139541d

This checkpoint records the current implementation state. It does **not** mean the full cloud migration or production rollout is complete.

### Cloud-only capabilities implemented

- Secure cloud authentication foundation: Argon2id password verification, opaque session cookies, CSRF/origin checks, rate limiting, tenant/shop membership and capability authorization.
- PostgreSQL runtime pool with TLS verification, least-privilege runtime-role checks, transaction-local tenant/shop RLS context and fail-closed startup.
- Tenant/shop discovery and scoped business profile read/update with audit logging and idempotent writes.
- Party master search/create/update, product catalog search/create/update/archive, barcode lifecycle, batch management, godowns, stock balances, append-only stock movements, adjustments and atomic inter-godown transfers.
- General-mode sales/purchase invoice posting, invoice lines, tax calculations, stock movements, party ledger, payment allocations, later settlement and idempotency.
- Wine Shop workflows: liquor product variants, purchase inward with landed-cost charge allocation and TCS metadata, rate cards, wholesale sales, counter sales, stock events, formal sale/purchase returns, daily closing/reversal and date-filtered operational/P&L reports.
- Separate cloud frontend at /cloud.html; the existing local / and Electron/JSON runtime remain separate. Cloud UI currently connects shared product/party/stock/invoice/finance/report flows and dedicated Wine Shop workflows.

### Verification on the checkpoint commit

- Cloud Migration Foundation Validation run [47312231816](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47312231816): **success** — TypeScript lint, cloud unit tests, production frontend/server build and isolated Cloud API container build.
- Cloud Authentication PostgreSQL Integration run [47312231801](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47312231801): **success** on PostgreSQL 15 and 16 — migrations 001–012, cloud unit/configuration tests, standalone Cloud API build, tenant/shop discovery isolation, catalog/stock integrity and real HTTP/PostgreSQL integration including Wine Shop and finance workflows.
- Cloud Frontend Validation run [47268995467](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47268995467): **success** on the latest cloud UI change in this checkpoint series — TypeScript validation, production multi-page build and Chromium browser E2E.
- Integration-test teardown was corrected to remove finance transactions, payment allocations and payments before membership/invoice teardown. PostgreSQL 15/16 integration passed after this correction.
- The integration workflow now supplies disposable database credentials only to the dedicated integration-test step, so the unit-test step does not execute the same PostgreSQL integration test a second time.

### Remaining migration work / production blockers

- Restaurant cloud tables, durable order snapshots, versioned save/reopen, KOT and single-transaction checkout are not yet delivered as connected cloud workflows. Preserve the occupied-table regression acceptance matrix before any restaurant cutover.
- Complete remaining non-liquor modules: quotations, delivery challans, stock-transfer UI, service requests, credit/debit notes and mode-specific workflows not listed as connected above.
- Build and verify local JSON import tooling with dry-run, duplicate detection, ID mapping and financial/stock reconciliation before importing any business data.
- Define and test the offline desktop path (SQLite plus outbox/inbox sync, retries and conflict resolution); current Electron/local JSON behavior remains the existing local mode and is not cloud-synced.
- Production-like acceptance still requires an approved provider/database, runtime secrets, deployment topology, tenant onboarding, monitoring, encrypted backups and a successful restore drill. Maharashtra excise and GST/TCS rules require qualified review before enabling a real Wine Shop.

### Safety boundary

- Latest observed main head remains 524a91b1bbc847f72650b6d27c8a0ef39640c6b0; pre-production remains 49bb88d2d8957bace3b295fe60686eb4cfb000e3.
- All checkpoint changes are confined to cloud-migration-phase1. No merge, production deployment, Neon/Supabase project, live database credential, customer-data migration or installer/release change was performed.
- Keep this branch isolated until the remaining module, import, offline and operational gates are verified. Do not treat CI against disposable PostgreSQL as authorization to deploy or migrate real customer data.

## Restaurant Cloud Migration — implementation slice (2026-12-05)

The restaurant workflow is connected to the dedicated cloud frontend and Cloud API on `cloud-migration-phase1`:

- Table setup, status management (available / reserved / cleaning), and live table overview.
- Durable order save and reopen with item snapshots, customer/notes, optimistic version checks and conflict responses for concurrent edits.
- Re-saving a table cart preserves KOT state for unchanged lines, while new/changed lines remain pending for the next KOT.
- KOT sends only pending lines and records an immutable audit snapshot; repeat sends are rejected when no pending lines remain.
- Kitchen progress is persisted per order line with guarded transitions: sent to kitchen → prepared → served. Status changes increment the order version and create audit entries so connected terminals cannot silently overwrite newer kitchen activity.
- Thermal-printer-friendly 80mm print views are available for KOT dispatch and the completed customer bill, including invoice number, date, table/customer, item quantities, subtotal, tax and total.
- Checkout creates the sales invoice and invoice lines, calculates GST components, updates the party ledger, deducts stock-tracked menu items from the default godown and writes stock movements in the same PostgreSQL transaction. A second checkout request safely returns the existing invoice instead of posting a duplicate.
- Cloud UI exposes Restaurant Tables only for Restaurant shops. Local Electron/JSON routes and other business modes were not changed.

The restaurant checkout uses the configured default godown for stock-tracked menu items. It intentionally fails closed when that location or sufficient stock is unavailable; recipe/ingredient-level consumption is a separate remaining module and is not implied by menu-item stock deduction.

**Verification evidence:**
- Cloud Migration Foundation Validation run [47471083008](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47471083008): TypeScript lint, cloud foundation unit tests, production application build and standalone Cloud API bundle build passed.
- Cloud Authentication PostgreSQL Integration run [47471083082](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47471083082): all migrations, cloud tests, restaurant schema guardrails and real HTTP integration passed on PostgreSQL 15 and 16, including save/reopen, KOT replay protection, prepared/served transitions, invalid transition rejection, atomic checkout, invoice creation and stock deduction.
- Cloud Frontend Validation run [47471343281](https://github.com/devrupeshgadkhe/Repo_billingOnHands/actions/runs/47471343281): TypeScript validation, production multi-page build and Chromium E2E passed, including restaurant save/reopen, KOT dispatch, prepared/served controls, KOT printing, checkout and customer bill printing.

### Remaining Phase 1 gates

- Recipe/ingredient stock consumption, restaurant-specific charges/discounts and split/partial payment workflow.
- Remaining non-liquor modules, local JSON import/reconciliation, offline SQLite sync design and production operational/security gates listed above.


## Flexible Service Centre Cloud Module — implementation slice (2026-12-05)

- Added a dedicated `service_center` business type without changing existing business-type values.
- Added tenant/shop-scoped service job cards with customer and contact snapshots, flexible asset category/type/brand/model/serial-or-registration details, complaint, technician, expected completion, estimate, advance, warranty and internal notes.
- Added job card status workflow: received → inspection → awaiting approval / approved → in progress → ready → delivered, with controlled on-hold and cancellation paths. Transitions are locked, versioned and audited.
- Added flexible service/parts/labour/other line schema and validation. Inventory posting and invoice/payment settlement are not implied; they remain separate integrations to avoid silently consuming stock or creating accounting entries.
- Cloud workspace exposes Service Centre only for shops configured as `service_center`; local Electron/JSON operation is unchanged.
- CI applies the additive schema on PostgreSQL 15/16 and checks the new tables.



## Service Centre completion work — 2026-12-05

Implemented on `cloud-migration-phase1` only:

- Flexible Service Centre job cards with customer/asset intake, technician, inspection/diagnosis, work performed, expected date, estimate, advance and warranty details.
- Service, labour, spare-part and other job lines linked to the shop catalogue. Every line must map to a catalogue item; spare parts must use stock-tracked items, while service/labour/other charges must use non-stock items.
- Inspection diagnosis, work performed, technician, expected date, estimate and warranty terms can be updated with versioning and audit snapshots.
- Final GST sales invoice is posted through the existing invoice workflow and linked to the job card. This reuses the established GST calculation, stock ledger, party ledger, invoice payment allocations and audit trail. Stock-tracked spare parts are deducted only when the invoice is posted.
- Subsequent payments can be received from the job card using the standard invoice payment-allocation endpoint; the job’s advance is carried into the initial invoice payment.
- Job delivery is blocked until a posted sales invoice is linked.
- Warranty claims can be registered only against a billed job within its configured warranty period, with an audited claim status lifecycle.
- Added additive schema migration `014_service_centre_billing_warranty.sql`, forced RLS for warranty claims, and explicit RLS inventory coverage.
- Added real PostgreSQL integration coverage for job creation, job status transitions, invoice posting/linking, parts stock deduction, delivery and warranty claims.
- Added browser E2E coverage for job creation, billing and warranty UI.

Accounting constraint:
- All billable job lines, including labour/service, must map to catalogue items. Configure labour/service catalogue entries as non-stock items; map spare parts to stock-tracked items. This keeps GST and invoice ledgers consistent with the existing invoice engine.
- The job card's advance amount is allocated as the initial invoice payment when the user opens billing; the user can adjust it before posting.

Validation state:
- Earlier CI confirmed migration 014 applies on PostgreSQL 15/16 and the RLS inventory passes after adding `service_warranty_claims`.
- Latest API integration and browser E2E runs are being rerun after fixes discovered by the new Service Centre test coverage. Do not mark this module release-ready until the latest runs complete successfully.

Scope remains unchanged: no main/pre-production changes, no production deployment, no live cloud DB/resource creation, and no installer/release changes. Local/offline Electron persistence remains separate.


## Current implementation status — 2026-12-20

This addendum supersedes earlier statements in this document that described Phase 2 as design-only or said that no application source changes had been made. Those statements remain a historical record of the 2026-12-03 audit, not the current repository state.

### Verified repository changes

- The cloud-only Express application and PostgreSQL access path are implemented separately from the local Electron/JSON server. The cloud application does not import the local server or Electron persistence layer.
- PostgreSQL migrations now include the reviewed tenant/shop identity, membership, session, RLS, role ownership, username authentication, staff management and multi-shop staff assignment work through migration 021.
- New cloud enrollment and login support username-based identity with optional email; legacy email login compatibility is retained.
- Cloud staff APIs support employee creation, role/status changes, password reset with session revocation, and assigning an existing employee to another shop within the same tenant.
- Shop role capabilities have a regression-tested default matrix. The viewer role has explicit read-only regression coverage.
- Cloud PostgreSQL connections require certificate-verified TLS. Startup validates that the database login is a dedicated least-privilege login inheriting the reviewed runtime role and rejects privileged memberships, elevated role attributes, application-table ownership and schema/database creation privileges.
- Cloud API route groups now cover tenant context, shop profile, parties, catalog/stock, liquor workflows, invoices, finance, restaurant, service-centre, sync and staff operations. This is a partial cloud migration, not proof that every local feature has a cloud equivalent.
- The legacy shared serverless JSON workspace and unrestricted legacy `/api/db` path are disabled by default in the Vercel cloud boundary. Legacy Vercel POS/QR/developer-enrollment routes remain unavailable until they are migrated to secure cloud APIs.
- Local JSON write failures now propagate instead of being silently reported as successful persistence.

### Latest verified validation

- PR #21 (`fix(cloud): enforce least-privilege PostgreSQL runtime login`) merged to `main` as `1de6785e1e7e93627da91189c9f3f749cd46e42c`.
- The final PR #21 head `9e34fd2839032a268ce5fd02c2d083044d2c66de` passed Cloud Foundation lint/tests/build and PostgreSQL 15 and PostgreSQL 16 authentication integration workflows.
- Earlier PostgreSQL 15/16 schema and RLS workflows validate migrations and tenant/shop isolation fixtures. These are disposable CI databases, not a production database.
- Vercel preview deployment was blocked by the account's daily deployment quota (`api-deployments-free-per-day`). This is an external deployment limit; it does not establish that a live cloud deployment is healthy.

### Remaining release and production gates

- No production Supabase/Neon database, production credentials, or customer-data migration has been verified by this repository work.
- Cloud runtime credentials and the actual provider-side role grants must be configured and verified before deployment. A passing disposable CI fixture does not prove that an external managed database has the correct login grants.
- The RLS GUC context is established by trusted server transaction code and is a second isolation layer; custom PostgreSQL GUC values are not an independent identity boundary against arbitrary SQL execution. Continue parameterized-query review and injection testing.
- Business posting completeness remains partial: invoice/payment/stock/ledger atomicity, idempotency replay, document sequencing, reconciliation and concurrency need end-to-end fixture coverage per workflow.
- Backups, restore drills, operational monitoring, quotas, audit retention, support procedures and production data export/deletion remain production gates.
- The original Electron offline JSON persistence and installed-customer data must remain supported. Cloud migration must not silently convert local-only installs or move customer data.
- Do not claim the cloud SaaS is production-ready or deployed until a real managed database, runtime role, secrets, deployment, readiness checks, backup/restore and pilot acceptance are verified.

## Current implementation checkpoint — 2026-12-20 (verified follow-up)

This section supersedes the earlier production-provider statements above where they conflict with the verified provider state below.

### Existing Supabase project

- Reuse the existing Supabase project `nnnjhfdjwkdzwwqnzjiq`; do not create another project.
- Provider API reports the project as `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-south-1` (Mumbai).
- Prior live catalog checks recorded 74 public tables with RLS enabled, 69 public RLS policies, and six rows in `public._boh_schema_migrations`.
- Migrations 022 and 023 were applied and verified: anon/authenticated cannot execute `public.rls_auto_enable()`; internal control tables have direct privileges revoked from PUBLIC, anon and authenticated.
- Important: active project + schema/migrations does not mean the application runtime is connected. Runtime credentials, role grants, Vercel environment configuration and a real API/readiness test remain outstanding.

### Existing Vercel project access

- Reuse the existing Vercel project; do not create another project.
- Current connector access lists only the personal team `rpgadkhe123-2119`. The expected `pradipayan` team is not present in the accessible team list.
- The target repository is not linked to a project visible in the accessible personal team. Previous requests against the expected team scope returned access/not-found errors.
- Deployment and environment-variable verification are blocked until the existing Vercel team/project is accessible through the connected account. Do not deploy a duplicate project as a workaround.

### Latest mainline verification

- Main commit: `41841672cf6f959464ede9f2f5286691a44c1ee3`.
- Cloud Authentication PostgreSQL Integration run `50651287125`: success.
- Windows Electron Build & Release run `50651287134`: success; GitHub Release `v1.1.59` published with `BillingOnHand-Setup-1.1.59.exe`.
- The CI PostgreSQL databases are disposable PostgreSQL 15/16 fixtures; they are not the existing Supabase project.
- Browser cloud E2E uses mocked API routes; it verifies UI workflows, not live Supabase behavior.

### Offline/device sync truth

- Bootstrap cursor handling is fixed and covered by tests.
- Cloud sync API has device registration, bootstrap, push, pull, idempotency, quota and conflict checks.
- The desktop `/sync-now` path currently registers the device, performs initial bootstrap and pushes the local outbox. It does not yet pull remote deltas and apply them safely to local JSON.
- The current local outbox entry is a `store_state_delta` containing metadata/counts/checksum rather than complete entity-level mutations. Therefore real two-device data synchronization is not complete and must not be described as working.
- Next implementation gate: define entity-level change capture for all supported local collections, safe remote delta application with pending-local-write protection and conflict handling, then add two-device integration tests. Do not implement unsafe whole-database overwrite/merge.

### Next execution order

1. Complete and test entity-level local change capture and remote pull/apply without losing pending local writes.
2. Verify the existing Supabase runtime role/connection and wire the current cloud API to the existing project using server-only secrets.
3. Restore access to the existing Vercel team/project, configure its environment and deploy the current repository there.
4. Run real health/readiness, enrollment/login, bootstrap, two-device sync, backup/restore and tenant-isolation acceptance tests.
5. Only then assess production readiness. Until then, the desktop installer can be released, but live cloud multi-device sync is not production-verified.

### Supabase runtime-role inspection — 2026-12-20

A live read-only catalog check confirmed:
- 74 public tables exist and all 74 have RLS enabled.
- `billing_app_runtime` exists as a restricted group role, but `rolcanlogin = false`.
- No dedicated LOGIN role inheriting `billing_app_runtime` was found in the current role catalog.
- `billing_rls_guard` is a separate NOLOGIN helper role with BYPASSRLS; it must not be granted to the application login. The runtime role assertion explicitly rejects unexpected/privileged memberships.
- Supabase migration history currently lists the two provider migrations for the applied 022/023 hardening changes.

Therefore, the remaining database connection task is not simply copying a generic Supabase connection string. A dedicated least-privilege LOGIN role must be provisioned with membership in `billing_app_runtime` only, then its secret must be stored server-side in the existing Vercel project's environment. Verify the role assertion and `/health/ready` after access to the existing Vercel project is restored. Do not use the Supabase `postgres` login or the BYPASSRLS helper role as the application connection.
