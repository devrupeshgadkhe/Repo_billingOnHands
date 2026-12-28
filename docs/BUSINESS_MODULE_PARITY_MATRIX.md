# Business Module Parity Matrix

Audit date: 2026-12-24  
Repository: `devrupeshgadkhe/Repo_billingOnHands`  
Branch: `main`

This replaces the stale 2026-12-21 matrix. A source component or route is not, by itself, proof of full workflow completion. Status below distinguishes implemented surfaces from tested and operationally verified behavior.

## Shared and cloud-connected modules

| Workflow | Local UI/API | Cloud UI/API | Tests and current evidence | Remaining acceptance |
|---|---|---|---|---|
| Dashboard / overview | Local dashboard and local state API | Cloud overview and tenant/shop context | Cloud E2E general workspace; Postgres auth/RLS CI | Full report/ledger reconciliation and live deployment checks |
| Parties | Local party master and ledger | `CloudParties.tsx`, `partyRoutes.ts` | Cloud route tests; tenant-scoped transactions | Full cross-field parity and broader financial reconciliation |
| Product / catalog | Local item master, barcode/batch fields | `CloudCatalog.tsx`, `catalogStockRoutes.ts` | Cloud API tests and Postgres RLS suite | Full batch/expiry/barcode/vertical-specific acceptance |
| Stock / godowns | Local stock and godown workflows | `CloudStock.tsx`, catalog/stock routes including transfer capability | Cloud route tests; RLS/tenant integration | Full warehouse transfer lifecycle, concurrent write and reconciliation E2E |
| Sales / purchases / returns | Local POS and invoice workflows | `CloudInvoices.tsx`, invoice/liquor routes | Cloud invoice tests and cloud returns E2E | Full legacy field/print/tax parity and full purchase-stock reconciliation |
| Income / expenses | Local transactions | `CloudTransactions.tsx`, `financeRoutes.ts` | Cloud finance route tests | Complete legacy report parity and financial reconciliation |
| Reports / GST | Local reports | `CloudReports.tsx`, reporting endpoints | Report route tests and API coverage | All legacy reports, GST export and production reconciliation |
| Staff / access | Local owner/employee roles and device controls | `CloudStaff.tsx`, `staffRoutes.ts`, tenant/capability authorization | Staff SQL tests, route tests, PostgreSQL 15/16 RLS integration | Full permission-matrix negative tests and live role-grant audit |
| Quotations | Local quotation lifecycle | `CloudQuotations.tsx`, `quotationRoutes.ts` | Route tests and `tests/e2e/cloud/quotations.spec.ts`; route includes edit/status/conversion paths | Only fix a demonstrated defect; **do not restart or rebuild Quotations** |
| Delivery challans | Local challan lifecycle | `CloudDeliveryChallans.tsx`, `deliveryChallanRoutes.ts` | Route tests, `tests/e2e/cloud/delivery-challans.spec.ts`, SQL parity test file | Full operational dispatch/stock reconciliation across all business modes |
| Promotional offers | Local offer/discount schemes | `CloudOffers.tsx`, `offersRoutes.ts` | Route tests and `tests/e2e/cloud/offers.spec.ts` | Broader invoice edge cases and full multi-role E2E |
| Loyalty | Local points earning, ledger and redemption | Cloud loyalty settings API and invoice/offer engine; no separate full cloud ledger workspace certified | Loyalty settings, offer engine and invoice tests | Full cloud ledger, redemption UI and expiry/reconciliation E2E |
| Restaurant | Local tables/KOT/checkout | Cloud restaurant workspace/routes | Cloud restaurant E2E and route tests | Full concurrency, kitchen/checkout and printer acceptance |
| Wine Shop | Local liquor workflows | Cloud purchase inward, rate cards, wholesale, counter sales, returns and closing | Liquor routes and cloud operations tests | End-of-day stock/cash reconciliation on real customer-like fixtures |
| Service Centre | Local jobs/parts/invoices/warranty | Cloud service workspace/routes | Service-centre E2E and route tests | Full warranty/parts/inventory/finance reconciliation |
| E-Way Bill / E-Invoice | Local fields and export foundations | Challan form can store E-Way Bill number; provider-backed generation/validation is not certified | No full provider E2E evidenced | Provider selection, credential handling, generation, cancellation and export acceptance |
| Settings / print / backup | Local settings, thermal print, Google Drive integration and local backup/restore | No complete Cloud settings/print/backup workspace | Local backup store + HTTP tests; Windows Electron smoke | Real backup recovery drill, printer matrix and cloud backup/restore parity |
| Munimji assistant | Local assistant and voice workflows | No tenant-safe Cloud assistant workflow certified | Local tests only | Define cloud tool scope and authorization before migration |

## Local persistence and runtime

- JSON remains the default local persistence driver.
- SQLite is opt-in via `BOH_LOCAL_STORAGE_DRIVER=sqlite`. It stores a checksummed serialized `DatabaseState` envelope and checksummed metadata, not normalized tables for every business entity.
- JSON import preservation, SQLite checksums, transactional rollback, device/session metadata persistence and restart durability have automated tests.
- Atomic local backup snapshots and both restore routes are tested against JSON and SQLite persistence.
- Electron smoke tests exercise the real isolated app-data path. The new backup-file download/restore + safety-snapshot + restart test is in CI Run #534 (pending at audit time).
- SQLite remains opt-in until all seven business modes, installer upgrade/rollback, corruption/recovery and customer-machine acceptance pass.

## Cloud security and deployment evidence

- Cloud API uses exact allowed-origin checks, HttpOnly session cookies, CSRF validation, shared PostgreSQL-backed login rate limiting, active tenant/shop membership checks, capability checks and transaction-local RLS context.
- A static read-through of all mounted shop route groups found their data operations routed through `withAuthorizedShopTransaction` (or a helper wrapping it); no direct `pool.query` was found in the shop route files inspected. This is not a penetration test.
- Cloud Authentication PostgreSQL Integration Run #562 (`51526890126`) passed on PostgreSQL 15 and 16, including schema application, RLS inventory and Cloud API tests. It used disposable CI databases, not production Supabase.
- Cloud Frontend Run #342 (`51190349320`) passed on an older source commit. Run #344 (`51531792150`) failed only because Vite cleared a previously generated Cloud API bundle; the workflow order was corrected. Run #345 (`51532034073`) SUCCESS on current main with TypeScript, Cloud API tests, local/Cloud builds, Vercel/Cloud bundles, syntax checks and Cloud browser E2E.
- Vercel read-only project search for the original repository returned no linked project. The only project matching “billing” in the current Vercel account is `billing-on-hands-2-0`, the scratch-project name; it was not opened for changes, linked, deployed or modified.
- Main branch protection is disabled (`protected:false`).
- The latest recorded Supabase inspection was read-only on 2026-12-22; do not treat it as a current production readiness confirmation. No production migration/deployment was run in this session.

## LAN and production controls

- Local Express server remains loopback-only. LAN Host/Client is deliberately not production-ready and must not be enabled until route-level device authorization, tenant/branch RBAC, origin/host/CORS, firewall/subnet policy, multi-client concurrency, reconnect, backup/restore and host-shutdown E2E gates all pass.
- No production DB/schema/customer data, Vercel deployment, Supabase migration, secret rotation or LAN exposure was changed during this audit.
- Quotations are already implemented across local and cloud surfaces; they are not a pending new feature.


## Verified Cloud UI / Electron CI checkpoint — 2026-12-28 20:29 IST

- Current handoff checkpoint: canonical `main` at `73ceaaec25575fa19b00a51775bdd98e25d7941b` before this documentation update; last source/UI commit `817ee51cd10e10a7d1aded637a7fb111f70a4a8c`, app v1.1.397.
- Verified CI: Cloud Frontend `52313382644` SUCCESS; PostgreSQL integration `52313382654` SUCCESS on 15/16/17; Windows Electron `52313382821` SUCCESS.
- Do not mislabel selected CI/E2E coverage as complete feature parity. Remaining Cloud work includes granular User Access permission UI, complete Wine bill/expense detail-edit-print workflows, Settings parity beyond business profile, Godown edit/delete/advanced transfers, and responsive end-to-end acceptance across all business modes.
- Production gate remains active. No Vercel Production deployment/rollback or production Supabase mutation occurred. Keep this restriction until the gaps and expanded CI are resolved and the user explicitly approves release.
