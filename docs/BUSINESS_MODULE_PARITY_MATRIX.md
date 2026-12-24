# Business Module Parity Matrix

Audit date: 2026-12-21  
Repository: `devrupeshgadkhe/Repo_billingOnHands`  
Branch: `main`

This matrix is based on the current source tree. "Present" means a source component or route exists; it does not certify complete business behavior. A module is end-to-end verified only when the applicable frontend, API, persistence, automated regression and runtime checks have all been exercised.

## Shared business modules

| Workflow | Local UI | Cloud UI | Cloud API | Persistence / verification status |
|---|---|---|---|---|
| Dashboard / overview | Present: `src/components/DashboardView.tsx` | Present: overview workspace | Tenant/shop context and dashboard-related route data; full dashboard parity not established | Local state API exists; cloud E2E currently passes general business suite, but parity is partial |
| Party master | Present: `PartiesView.tsx` | Present: `CloudParties.tsx` | Present: `partyRoutes.ts` | Cloud route tests exist; full cross-field and ledger parity not yet certified |
| Product / item master | Present: `ItemsView.tsx` | Present: `CloudCatalog.tsx` | Present: `catalogStockRoutes.ts` | Cloud tests exist; legacy batch/barcode/vertical-specific parity not fully verified |
| Stock management | Present in Items and stock workflows | Present: `CloudStock.tsx` | Present: `catalogStockRoutes.ts` and liquor routes | Batch/expiry, godown and stock-adjustment edge cases remain incomplete in Cloud |
| Sales / POS | Present: `InvoicingView.tsx` and POS flows | Present: `CloudInvoices.tsx` | Present: `invoiceRoutes.ts` | Cloud browser E2E passes; full legacy invoice field, print, tax and return parity not certified |
| Purchase bills | Present in invoicing workflows | Present through Cloud invoice workspace; Wine Shop has dedicated inward | Present: `invoiceRoutes.ts`, `liquorRoutes.ts` | Purchase-to-stock and reconciliation negative paths need broader verification |
| Income / expenses | Present: `TransactionsView.tsx` | Present: `CloudTransactions.tsx` | Present: `financeRoutes.ts` | Cloud route tests exist; report reconciliation and complete ledger parity remain to verify |
| Reports / GST | Present: `ReportsView.tsx` | Present: `CloudReports.tsx` | Data sourced from existing cloud domain routes | Cloud reporting coverage is partial; all legacy report variants not migrated |
| Staff / access | Present: `AccessControlView.tsx` | Present: `CloudStaff.tsx` | Present: `staffRoutes.ts` plus auth/tenant context | Cloud role-scoped UI/API exists; full permission matrix parity and negative-path audit pending |
| Settings / print / backup | Present: `SettingsView.tsx`, Google Drive backup service and print configuration | No complete equivalent workspace | No complete cloud settings/backup API surface established | Cloud parity gap; local backup restore and print acceptance still required |

## Local-only or not-yet-migrated workflows

| Workflow | Local source | Cloud status | Next required work |
|---|---|---|---|
| Quotations and conversion to invoice | `QuotationsView.tsx`, quotation types in `src/types.ts` | No Cloud UI or dedicated Cloud route mounted | Implement tenant-scoped schema, lifecycle API, UI, conversion invariants and E2E |
| Delivery challans and conversion | `DeliveryChallansView.tsx`, challan types in `src/types.ts` | No Cloud UI or dedicated Cloud route mounted | Implement dispatch/approval/job-work/transfer lifecycle and stock effects with tests |
| Offers / discount schemes | `OffersView.tsx`, offer and scheme types in `src/types.ts` | No Cloud UI or dedicated Cloud route mounted | Migrate rule evaluation and invoice integration; test date, target and stacking rules |
| Loyalty ledger / redemption | Loyalty configuration, party ledger and invoice fields in `src/types.ts` | No complete Cloud API/UI parity established | Add immutable ledger, redemption limits, expiry and reconciliation |
| Godowns / transfers | `GodownsView.tsx`, godown and stock-transfer types | No complete Cloud UI/API workflow established | Implement warehouse balances, transfer issue/receive and audit trail |
| E-Way Bill / E-Invoice | Invoice and challan data fields exist locally | No complete Cloud workflow established | Define provider integration, validation, cancellation and export requirements |
| Munimji assistant | `MunimjiDrawer` in local app | Not established in Cloud | Decide secure cloud tool/action scope and tenant-safe access before migration |
| Vertical-specific local modules | Restaurant tables/KOT, Service Centre, Liquor workspace | Restaurant, Service Centre and Wine Shop Cloud workflows exist | Continue scenario-by-scenario parity and negative-path testing |

## Cloud route inventory

Mounted in `src/server/cloud/cloudServer.ts`:

- Authentication and tenant context.
- Shop profile.
- Parties.
- Catalog and stock.
- Liquor / Wine Shop.
- Sales and purchase invoices.
- Finance transactions.
- Restaurant.
- Service Centre.
- Selective sync.
- Staff.

A dedicated Cloud quotation route is now mounted for create/list. Status lifecycle and quotation-to-invoice conversion are still missing. No dedicated Cloud route is currently mounted for delivery challans, offers/loyalty or godown transfers; complete settings/backup and E-Way/E-Invoice are also not established.

## Storage and runtime

- Local app continues to support existing JSON persistence.
- SQLite is opt-in through `BOH_LOCAL_STORAGE_DRIVER=sqlite`; the current adapter stores a checksummed serialized `DatabaseState` compatibility payload inside SQLite, not normalized business tables.
- Windows Electron release workflow #188 passed the SQLite migration/persistence tests, Windows packaging, SQLite-enabled Electron smoke test, release metadata and GitHub Release publish.
- Cloud Frontend Validation workflow #136 passed TypeScript, Cloud API tests, production build and Cloud browser E2E.
- Windows build #189 is a newer run and must be checked separately before its release result is treated as verified.
- PostgreSQL 15/16 integration, deployed Vercel runtime, real customer-data migration and restore-from-real-backup remain separate operational gates.
- LAN Host/Client is not implemented. Do not expose the local Express API to LAN until authentication, device pairing, authorization, origin/CORS restrictions and network boundaries are implemented and tested.

## Completion scoring

Do not award a module full credit for a visible menu item, a route, a successful build or a test-plan document alone. Track each workflow across:

1. UI coverage
2. API behavior and authorization
3. Database constraints and persistence
4. Automated positive and negative tests
5. CI verification
6. Runtime / operational acceptance

Overall readiness must include Cloud, Local, LAN and all required business workflows. Percentages should be calculated only after this matrix is expanded to individual operations and each criterion is evidenced.
