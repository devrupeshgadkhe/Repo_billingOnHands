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
