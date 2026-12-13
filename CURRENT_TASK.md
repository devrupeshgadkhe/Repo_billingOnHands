# CURRENT_TASK.md

## Current Status: COMPLETED & VERIFIED
- **Feature**: Dedicated Customer Table Ordering Portal & Zero-Leakage QR Ordering Workflow
- **Verification**:
  1. `scripts/verify-customer-table-order-e2e.ts`: PASSED (5/5 automated tests passed)
     - `GET /api/public/table-menu?tableId=tbl_1`: verified menu returned without auth
     - `POST /api/public/table-order`: verified KOT generated and table status updated to occupied
     - Database persistence: verified table total and KOT log updated
     - Browser isolation: verified zero ERP/admin sidebar leakage on `?table=tbl_1`
     - Security barrier: verified unauthenticated visitor removing `?table=` is blocked by `LoginView`
  2. `scripts/verify-sample-data-isolation-e2e.ts`: PASSED (all 10 verticals verified)
  3. `scripts/verify-cloud-readiness-e2e.ts`: PASSED (core unit + Chromium E2E passed)
  4. Build & Lint: `compile_applet` and `lint_applet` (`tsc --noEmit`) succeeded cleanly.
