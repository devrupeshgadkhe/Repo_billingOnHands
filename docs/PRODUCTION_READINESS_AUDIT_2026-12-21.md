# Production Readiness Audit — 2026-12-21

Repository: `devrupeshgadkhe/Repo_billingOnHands`
Branch: `main`
Purpose: distinguish source/UI presence, API implementation, automated tests, and production verification. This is a source/CI audit, not a live penetration test or customer-data validation.

## Executive conclusion

The application is **not yet fully production-ready**. A feature shown in the legacy local UI, a cloud API route, or a written test plan is not counted as a completed end-to-end workflow. Completion requires a real UI-to-API-to-database workflow and automated regression coverage, with the applicable cloud/local runtime checks passing.

The cloud application is a separate workspace at `/cloud.html`. The existing local Electron application remains a separate offline-capable frontend/backend path. The two frontends are not one shared fully migrated module set.

## Cloud implementation visible in current source

### Cloud frontend components

- Shared: Cloud Parties, Product Catalog, Stock, Sales/Purchase Invoices, Reports, Income/Expenses, Staff.
- Mode-specific: Restaurant Tables, Service Centre.
- Wine Shop: dedicated Wine Shop operations such as purchase inward, rate cards, wholesale, counter sales, stock events, returns and daily closing through `CloudOperations`.
- Cloud authentication uses an HttpOnly session, CSRF token and idempotency keys in `src/cloud/cloudApi.ts`.

### Cloud API route groups mounted by `src/server/cloud/cloudServer.ts`

- Authentication and tenant/shop context.
- Shop profile.
- Parties.
- Catalog and stock.
- Liquor / Wine Shop.
- Sales and purchase invoices.
- Finance transactions.
- Restaurant orders / KOT / checkout.
- Service Centre jobs / invoices / warranty.
- Selective sync.
- Staff management.

Route presence is not evidence that every operation, field, report, permission and edge case in the legacy app is migrated.

### Explicit cloud migration gaps

The current general-business CloudApp does not yet expose all legacy local workflows. The current route mounts and UI do not establish complete cloud parity for:
- Quotations and quotation-to-invoice lifecycle.
- Delivery challans, dispatch and challan-to-invoice lifecycle.
- Offers / discount schemes and loyalty points ledger/redemption.
- E-Way Bill and E-Invoice generation/validation/export workflows.
- Complete batch/expiry operations and all warehouse/godown transfers.
- Full legacy settings, thermal designer, backup/restore, Munimji voice actions and all vertical-specific screens.

Wine Shop operations are more specialized, but each purchase/wholesale/counter/return/day-close workflow still needs full transactional, reconciliation and negative-path validation.

## Local / Electron implementation

- Legacy local React UI and Express API remain the existing desktop application path.
- Existing users still default to JSON persistence.
- SQLite is available only through the guarded `BOH_LOCAL_STORAGE_DRIVER=sqlite` opt-in.
- The current SQLite adapter persists a checksummed `DatabaseState` JSON payload inside SQLite as a compatibility bridge. It is **not yet a normalized relational implementation of all business entities**.
- SQLite focused tests cover initial JSON import and preserved backup, no re-import after initialization, durable close/reopen, malformed JSON refusal, checksum mismatch, missing state row refusal and newer schema refusal.
- Electron SQLite smoke test is a separate release gate; it must pass before enabling SQLite by default.
- LAN Host/Client mode is not implemented. Do not expose the local Express API to LAN until route-level server authentication, device pairing, authorization, CORS/origin and network boundaries are implemented and tested.

## Automated test evidence and gaps

### Existing automated coverage

- Cloud unit/route tests under `src/server/cloud/*.test.ts`.
- PostgreSQL integration workflow `.github/workflows/cloud-auth-integration.yml` exercises PostgreSQL 15/16, schema/RLS SQL tests, cloud tests, browser workflows and a real auth API integration test when its workflow runs.
- Cloud browser E2E tests currently include general business workflows, Wine Shop product/returns, Restaurant table/order/KOT/checkout, and Service Centre job/invoice/payment/warranty workflows.
- Local SQLite focused tests are included in the Windows release workflow.

### CI gaps being closed

- The Cloud Frontend Validation workflow previously targeted the migration branch, not `main`.
- Updated `.github/workflows/cloud-frontend-validation.yml` to run on `main`/ `master` as well, and to execute `npm run test:cloud` in addition to TypeScript, build and browser E2E.
- The resulting Cloud Frontend Validation run must pass before treating this new main-branch gate as verified.
- The PostgreSQL integration workflow remains the deeper database/security gate and should be checked separately for its latest main-branch run.
- Existing test plans and historical roadmap documents are not proof that every listed scenario has been executed.

## Verified status at audit time

- The latest SQLite regression run (#188, commit `f376b311`) passed SQLite migration/persistence tests, TypeScript validation and web/backend build; Windows packaging was still in progress at the time of this audit.
- The prior run #186 failed one newly added test because the test reopened the store, which re-created the missing row. The test setup was corrected; run #188 passed the corrected test.
- Run #187 passed, but it was built from an earlier source snapshot and is not the verification for the corrected test.
- Cloud Frontend Validation was updated to include main and cloud unit tests; its new run (#136) was in progress at the time of this audit.
- Live Vercel deployment, managed PostgreSQL role grants, actual customer-data migration, restore from a real backup, and production penetration testing are not established by these CI results.

## Readiness scoring rules

Report three separate percentages only after reviewing all relevant modules:
1. **Cloud readiness** — cloud frontend coverage, API behavior, PostgreSQL constraints/RLS, auth/authorization, E2E, deployment and operations.
2. **Local readiness** — local UI/API workflows, JSON/SQLite storage, migration, backup/restore, Electron runtime, regression and security.
3. **Overall readiness** — weighted result across Cloud, Local, LAN and all required business workflows.

Do not award full credit for a module based only on UI presence, route presence, build success or a test-plan entry. Mark each workflow as:
- UI only
- API only
- UI + API connected
- Automated test present
- CI verified
- Production/operationally verified

## Next implementation order

1. Finish and verify Windows Electron packaging and SQLite-enabled smoke test.
2. Verify the new Cloud Frontend Validation run on `main` and the PostgreSQL 15/16 integration run.
3. Build a per-module parity matrix with exact UI, API, database, test and CI references.
4. Complete cloud gaps in priority order: quotations/challans, offers/loyalty, batch/expiry and godown workflows, E-Way/E-Invoice, settings/backup and reports.
5. Complete local SQLite migration, reliable backup/restore and local route security before enabling SQLite by default.
6. Implement LAN Host/Client only after local API authentication and device authorization are in place.
7. Run full end-to-end and release acceptance tests before assigning a final production percentage.


## Live Supabase schema verification — 2026-12-22

This addendum records a read-only inspection of the original repository's linked Supabase project `nnnjhfdjwkdzwwqnzjiq`. No SQL writes, migrations, deployment, or customer-data changes were performed.

### CI evidence refresh

For source commit `16145f52e511d988839a3c0b59c9f0b6a0f14dee`, GitHub Actions reports all three required workflows completed successfully:
- Cloud Frontend Validation — run `50861192204`
- Cloud Authentication PostgreSQL Integration — run `50861192181` (PostgreSQL 15/16 matrix)
- Build & Release Windows Electron App — run `50861192356`

The current `main` branch subsequently received release automation commit `709f3f86cd9511ab7cfa15f32a56fb727dd4840c` (`v1.1.156`, `[skip ci]`). The successful runs above validate the source commit, not a new production deployment.

### Live database observations

The Supabase migration-history API currently reports only these two recorded versions:
- `20261220145831` — `restrict_rls_auto_enable_execution`
- `20261220145909` — `revoke_public_access_to_internal_control_tables`

This is not sufficient evidence that the full application schema has a reproducible migration lineage. The live database does contain the application tables inspected below; do not infer that those tables were created by these two recorded migrations.

Read-only inspection confirmed live columns on `invoices`, `invoice_lines`, `payments`, `payment_allocations`, `stock_movements`, `delivery_challans`, `invoice_applied_offers`, and `audit_logs`. The invoice table includes the previously implemented loyalty fields `points_earned`, `points_redeemed`, and `points_discount`. Stock movements include `movement_type`, `source_type`, `source_id`, `source_line_id`, and nullable `reversal_of`; a foreign key from `reversal_of` to `stock_movements.id` exists.

### Invoice cancellation/reversal safety gate

Do **not** implement or enable invoice cancellation yet. The live schema inspection found:
- `payment_allocations` has the allocation identity, payment/invoice references and amount, but no reversal/cancellation state or reversal reference.
- `payments` has no reversal reference/state columns.
- `stock_movements.reversal_of` has a foreign key, but the inspected indexes do not include a unique constraint/index preventing more than one reversal row for the same original movement. Application-level row locking and idempotency would still need to be designed and tested.
- Both `loyalty_ledger_entries` and `party_ledger_entries` have nullable `reversal_of` columns with same-tenant/shop scope foreign keys, and both support a `reversal` entry type. However, their inspected indexes do not enforce one reversal per original row. The current invoice route writes the invoice party-ledger entry, optional loyalty earned/redeemed entries, invoice stock movements, and optional payment + allocation records in one transaction. Payment records and payment allocations have no reversal metadata. The exact stock-balance constraints and every downstream document coupling still need to be verified before implementing cancellation.

A safe cancellation workflow must not silently delete payment allocations, mutate historical payments, or duplicate stock/loyalty reversals. Before implementation, reconcile the migration history and inspect the exact live loyalty ledger constraints, all invoice posting writes, payment allocation writes, stock movement writes, challan conversion coupling, and authorization capabilities. If schema support is insufficient, propose a reviewed migration first; do not apply it to production without explicit approval.

### Operational guardrails reaffirmed

- No production SQL writes or migrations were run during this audit.
- No Vercel project relinking/deployment was performed.
- The separate `Billing-On-Hands-2.0` project remains untouched.
- Existing JSON local storage and opt-in SQLite compatibility behavior remain unchanged.
- Passing CI is not equivalent to production deployment, production-data validation, backup/restore verification, or full production readiness.
