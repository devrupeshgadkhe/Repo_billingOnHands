# Phase 2 — Test and CI Readiness Review

**Branch inspected:** `pre-production`  
**Source reviewed:** `package.json`  
**Status:** static configuration review only.

## 1. Available npm scripts

The inspected package scripts expose:
- `lint` — TypeScript compiler check (`tsc --noEmit`)
- `build` — Vite frontend build plus bundled Express server
- `test:release-channel` — release channel behavior script
- `test:electron` — Electron smoke test script
- packaging and version scripts

There is no top-level `test`, `test:e2e`, `test:restaurant` or Playwright command declared in this package snapshot. No Playwright dependency or Playwright config was found at the likely root paths inspected. This does not prove no test-like script exists anywhere in the repository; it means the package manifest does not currently expose a restaurant test command.

## 2. Current CI readiness conclusion

The restaurant regression matrix in the Phase 2 audits is not currently shown as a required automated gate by the package manifest. Before any restaurant persistence migration:
1. Add a dedicated repeatable test harness (API integration tests first; browser E2E for critical POS journeys).
2. Add fixtures for table, item, party, invoice, charges and order-draft snapshots.
3. Run the same behavioral contract against the current local JSON implementation and the future PostgreSQL implementation.
4. Wire test, lint and build into the pre-production workflow; fail the workflow on any test failure.
5. Keep stable/main release workflow separate and do not change its release channel as part of this work.

## 3. Minimum automated test layers

### API/service integration tests

- Save full order snapshot and reload it.
- Save a second full snapshot and verify replacement rather than duplicate append.
- Reject stale expected version.
- Reject invalid/zero quantities and invalid amounts.
- Checkout atomically creates one invoice, payment/ledger/stock postings and closes the order.
- Retry checkout with the same idempotency key returns the original result without duplicate side effects.
- Failure injected between invoice creation and order closure rolls back the complete transaction.
- A user without shop membership cannot read or mutate the shop's tables/orders.

### Browser/E2E tests

- Open floor table → add item → save → navigate away → reopen → verify item and total.
- Add another item → save → reopen → verify both items.
- Add extra charge, notes, party and billing-mode details → reopen and verify restoration.
- Restart app/server → reopen and verify active order persists.
- Checkout → verify one invoice and table cleaning state.
- Retry checkout → verify no duplicate invoice.
- Attempt table delete/clear while an active order exists → verify protected.
- Run a non-restaurant smoke scenario to guard vertical isolation.

## 4. Safety boundary

No dependencies, test files, workflow files, source code, database or cloud resources were changed. No test or build was executed in this review.
