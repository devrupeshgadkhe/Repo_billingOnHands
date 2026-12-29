> **Current automation note (2026-12-29):** Automated Cloud, PostgreSQL 15/16/17 integration, Offline Liquor acceptance, Cloud browser E2E, and Windows Electron workflows are present. Use `package.json`, `.github/workflows/`, `playwright.cloud.config.ts`, and the latest [AI_HANDOFF.md](AI_HANDOFF.md) checkpoint as the authoritative executable test inventory; the manual plan below is supplementary and its older statement that no automated test script exists is obsolete.

# Billing On Hand — Regression Test Plan

## Purpose

Protect current business modes while introducing cloud storage, multi-tenancy, offline sync and Wine/Liquor Shop. The repository has a written end-to-end test plan, but package.json currently has no automated test script. The existing test document is a manual plan until it is reconciled with the current implementation and automated.

## Test layers

1. Unit tests for calculations, validation, permissions, unit conversion and stock movement.
2. API integration tests with isolated test databases and tenants.
3. UI end-to-end tests for critical user journeys.
4. Electron smoke tests for local server, data path, printing and update channel.
5. Security tests for unauthenticated requests, tenant boundaries and role enforcement.
6. Migration tests using sanitized JSON fixtures and reconciliation reports.

## Business-mode regression matrix

| Mode | Critical tests |
|---|---|
| Kirana/general | Product, party autocomplete, purchase, sale, stock, GST/non-GST, returns and printing |
| Restaurant | Take Order → Save to Table → reopen occupied table → verify old and new items → View Bill → checkout → printed bill; stock and table status reconcile |
| Medical | Batch/expiry tracking, batch stock, purchase and sale |
| Krishi Seva | Products, units, licence settings and purchase/sale |
| Garment | Variant attributes, product search and billing |
| Electronics | Product and implemented serial/IMEI workflows |
| Mall/wholesale | Barcode POS, godown and wholesale pricing |
| Wine Shop | Case/bottle conversion, inward, landed cost, party rates, wholesale, counter sales and daily closing |
| Common | Login, users, permissions, reports, backup/restore and import |

## Mandatory restaurant regression

A previously reported beta defect showed occupied-table items in the table list but an empty cart after reopening the bill/sales screen. Checkout risked printing only newly added items. This is release-blocking until tests prove:
- Reopening an occupied table restores every unpaid item.
- Adding items preserves existing unpaid items.
- Save-to-table does not duplicate or discard lines.
- View Bill and checkout use the same complete order snapshot.
- Successful checkout changes stock once and closes/clears the table correctly.
- Failed/duplicate requests cannot lose or double-charge the order.

## Cloud and security tests

- Unauthenticated calls are rejected for all protected endpoints.
- User A cannot read or mutate another tenant/shop data by altering IDs or request payloads.
- Cross-tenant product, party, invoice and shop references are rejected.
- Roles are enforced on the server, not only in the UI.
- Password hashes and secrets never appear in responses/logs.
- Expired/revoked sessions are rejected.
- CORS only allows configured origins.
- Duplicate sync submissions are idempotent.
- Concurrent stock updates cannot oversell or lose updates.
- Backup restore reproduces record counts and financial/stock totals.

## Liquor acceptance

Use the scenarios in LIQUOR_SHOP_REQUIREMENTS.md, including rounding, partial cases, mixed case/loose receipts, returns, breakage, tax allocation, closing finalization and corrections.

## Release gates

- TypeScript lint/build alone is not sufficient.
- Schema migrations must run on clean and previous-version databases.
- Import dry-run must report imported, updated, skipped and rejected rows plus financial/stock reconciliation.
- Failed imports must be safely retryable without duplicates.
- Beta must pass common and mode-specific critical tests before a final release.


## Verified implementation comparison — 2026-12-03

### Main versus pre-production

The main branch's `RestaurantTable` shape contains table status, current order ID, total and summary, but does not define the full saved line/draft snapshot fields. In the inspected pre-production branch, the implementation adds:
- `currentOrderItems`, `currentOrderDraft`, invoice number, extra charges, notes and update timestamp.
- Server normalization and table endpoints that preserve those fields.
- `restoreTableOrderToPOS()` to restore saved line items and billing/customer metadata, with legacy-summary and total-only recovery fallbacks.
- A restore guard based on table ID and explicit open-session key, preventing background state refresh from overwriting the active cart.
- Save-to-table logic that persists the complete cart snapshot and tracks a cart signature to prevent duplicate/lost items.
- App-level handling that replaces the active table with the server-verified table snapshot after save.

This is a meaningful source-level fix present in pre-production and absent from main. It is not proof that the fix is in production. Do not copy/merge the entire pre-production branch because its Git history has no common ancestor with main; first reconcile history and isolate the minimal tested changes.

### Regression automation available

Pre-production contains `scripts/test-restaurant-table-persistence.cjs` and `scripts/test-munimji-restaurant.cjs`. The first covers Save to Table immediate persistence, reopen/restore, invoice/customer/notes/charges, consecutive saves, multi-table isolation, dirty-cart overwrite guard, KOT, simulated HTTP 500, checkout/cleaning, and retail non-regression. The second covers Munimji table CRUD/order/settlement and related UI navigation.

The current pre-production workflow does not execute either script. `TESTING.md` records previous passes, but the inspected successful GitHub Actions run does not independently prove those scripts ran. Add both to CI using a disposable database/data directory and collect artifacts. Do not run a test that deletes/rewrites a real local `data/db.json`.

### Test evidence boundary

The latest pre-production workflow run 77 passed its configured release-channel test, TypeScript validation, build, Electron smoke test, isolated installer and beta release metadata verification. It did not execute the Restaurant/Munimji E2E scripts. The latest main build workflow passed build/release steps but does not run lint or functional regression tests.
