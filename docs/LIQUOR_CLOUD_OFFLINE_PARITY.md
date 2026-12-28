# Liquor Shop Cloud ↔ Offline parity migration

Scope: Liquor Shop only. Do not start other business modes until this checklist is complete and regression-tested.

## Migration rules
- Use the original Offline Liquor screens and workflows as the source of truth. Do not redesign or invent new business flows.
- Keep Cloud data access on authenticated tenant/shop-scoped Cloud APIs. Do not call the Offline local JSON API from Cloud.
- Match Offline screen structure, labels, field order, actions, validation, print/export behavior, and role/permission visibility.
- Every migrated menu must be responsive at phone, tablet, and desktop widths.
- Complete visual/menu migration first, then finish and verify end-to-end actions for every menu.
- Never auto-post Smart Scan or Munimji-generated drafts. Require human review and explicit confirmation.

## Offline source menu inventory
Source component: `src/components/liquor/LiquorWorkspace.tsx` and the components it renders.

| # | Offline menu / tab | Source component | Cloud destination | Status |
|---:|---|---|---|---|
| 1 | Liquor Dashboard | `LiquorDashboard.tsx` | `CloudLiquorDashboard.tsx` | Migrated first pass; responsive; CI pending |
| 2 | Liquor Products | `LiquorProductsView.tsx` | Cloud product master | Pending full screen parity |
| 3 | Suppliers | `LiquorSuppliersView.tsx` | Cloud party/supplier menu | Pending |
| 4 | Purchase Entry | `LiquorPurchasesView.tsx` | Cloud purchase workflow | Pending |
| 5 | Purchase Bills | `LiquorPurchasesView.tsx` | Cloud purchase workflow | Pending |
| 6 | Expenses / TCS | `LiquorPurchasesView.tsx` | Cloud transaction/purchase workflow | Pending |
| 7 | Stock Management | `LiquorStockLedgerView.tsx` | Cloud stock | Pending |
| 8 | Wholesale Parties | `LiquorWholesaleView.tsx` | Cloud party/rate-card workflow | Pending |
| 9 | Wholesale Rate Cards | `LiquorWholesaleView.tsx` | Cloud rate cards | Pending |
| 10 | Wholesale Sales | `LiquorWholesaleView.tsx` | Cloud wholesale workflow | Pending |
| 11 | Counter Sales | `LiquorCounterSalesView.tsx` | Cloud counter workflow | Pending |
| 12 | Sales Bills | `LiquorCounterSalesView.tsx` | Cloud counter workflow | Pending |
| 13 | Stock Ledger | `LiquorStockLedgerView.tsx` | Cloud stock ledger | Pending |
| 14 | Daily Closing | `LiquorDailyClosingView.tsx` | Cloud Full-Day Closing | Pending full UI parity |
| 15 | Reports | `LiquorReportsView.tsx` | Cloud Liquor Reports | Pending |
| 16 | Liquor Settings | `LiquorSettingsView.tsx` | Cloud Liquor Settings | Pending |

## First migration batch — Dashboard
- Added `src/cloud/CloudLiquorDashboard.tsx` and routed Wine Shop Overview to it.
- Uses the existing Liquor summary and products APIs; shows today's counter/wholesale sales, purchase totals, inventory value/bottle count, wholesale receivables, Full-Day Closing state, out-of-stock items, recent activity, and permission-filtered menu shortcuts.
- Dashboard menu labels now follow Liquor terminology rather than generic Cloud workspace labels.
- Added phone/tablet/desktop responsive styles in `src/cloud/cloud.css`.
- Do not claim full dashboard parity until CI and browser screenshots/acceptance tests pass. Out-of-stock is a factual zero/negative stock signal; do not label it as the Offline configurable low-stock threshold until that field is returned by the Cloud API.

## Verification gates
- TypeScript + production build.
- Cloud API tests and PostgreSQL 15/16/17 integration.
- Browser checks at narrow phone, tablet, and desktop viewports.
- Compare every menu against its Offline source component, including role-based menu visibility and keyboard/touch interactions.
- Verify all business writes through existing Cloud APIs and check tenant/shop isolation.
