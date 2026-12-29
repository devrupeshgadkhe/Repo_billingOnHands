## Latest checkpoint — 2026-12-29 (post-Preview verification)

- Work remains exclusively in `devrupeshgadkhe/Repo_billingOnHands` on `main`; scratch repo is not in scope. Application source code checkpoint is `ed0cd3319bf71da69de0f24c788874469768658f` (v1.1.404 automatic version bump). Later main commits `7cfb583bed48a1786d2b5dc1d8ab065dcec13f79` and `02d44a7da5bd5b634c38139262a636704e4fbe86` are docs-only context refreshes marked `[skip ci]`; app source is unchanged.
- Implementation fix commit `89c4f67997e0c8aa85b5da0049f2143e3d031a48` corrected Business Settings' initial profile-load race: inputs are disabled until the first GET finishes, and E2E confirms the original profile is loaded before editing.
- Cloud Frontend Validation `52448120474`: **SUCCESS**. TypeScript, Developer session tests, Liquor purchase tax tests, snapshot cursor tests, Cloud API tests, local/cloud production builds, Vercel/Cloud bundles, Offline Liquor clean-install acceptance, and Cloud browser E2E passed.
- PostgreSQL Integration `52448120471`: **SUCCESS** on PG15, PG16 and PG17. Migration/schema, auth/staff, RLS/cross-tenant, sync cursor/advisory lock, Liquor sale/purchase tax snapshots, discounts, counter returns, Cloud browser workflows, desktop-to-cloud sync, tenant/shop isolation, catalog/stock integrity, restaurant lifecycle and real PostgreSQL auth API passed.
- Windows Electron `52448120464`: version bump/tag, SQLite/local-network smoke, TypeScript, web/backend build and icons passed; Windows installer packaging/release still in progress at last check. Prior Electron run `52447342603` completed SUCCESS including Windows installer build, SQLite smoke and GitHub Release upload for v1.1.403.
- Current Preview `dpl_G2NmVcr8FNDxCReuKuF5Mx7oVHA3` for application source `ed0cd331` / v1.1.404 is **READY**: `https://billing-on-hands-cloud-oqe1iflsx-rpgadkhe123-2119.vercel.app`. This includes the profile loading fix. Previous Preview `dpl_2FmuD62mBs9QrSk5He1WsetMePEP` is older v1.1.403.
- Current Production alias `billing-on-hands-cloud.vercel.app` remains on READY deployment `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx`, commit `0dcd4e17` / v1.1.390. Recent main commits have not been promoted; Production is unchanged. **Do not claim the current Liquor Cloud parity work is live in Production.**
- Production runtime inspection: last 30-minute log count was empty. The last 24-hour runtime error view showed one non-fatal pg client.query deprecation warning on `/api/index` on 2026-12-28 at 11:38Z, deployment `dpl_E8BocDeJS43AzEr4u254XV8GSNTP`; no fresh current-Preview incident identified.
- Active scope: Wine/Liquor Shop Cloud ↔ Offline parity. Remaining work: Rate Card edit/deactivate/audit history; standalone Purchase Expenses/TCS; bill edit/cancel/reversal; full stock/godown/adjustment workflows; supplier/wholesale party ledgers; all 19 reports/exports; daily-close reconciliation; complete Smart Scan review/tax matching; Munimji context/voice/role regression; responsive phone/tablet/desktop parity; dedicated PostgreSQL purchase→sale→return→close→report E2E.
- Keep Offline behavior as source of truth; preserve tenant/shop isolation and role permissions; separate Sales/Purchases; Smart Scan review→draft only (never auto-post); Munimji read-only except permitted navigation. Do not invent Maharashtra excise/tax/legal rules. No production DB/data writes, secrets changes, destructive operations or Production promotion without explicit approval and full release gates.
- Older entries below are chronological history; this block supersedes earlier status/deployment claims.

---

## Current verified checkpoint — 2026-12-29

- Canonical repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only; scratch repository remains out of scope. Current main HEAD: `ed0cd3319bf71da69de0f24c788874469768658f` (v1.1.404 auto-version bump). Last implementation commit: `89c4f67997e0c8aa85b5da0049f2143e3d031a48`.
- **Cloud Frontend Validation** run `52448120474`: SUCCESS. TypeScript, Developer session tests, Liquor purchase-tax tests, snapshot cursor tests, Cloud API tests, local/cloud production builds, Vercel/Cloud bundles, Offline Liquor full clean-install acceptance, and Cloud browser E2E all passed. This includes the Business Settings loading race fix: inputs remain disabled until initial profile GET completes, and the E2E verifies the initial profile value before editing.
- **PostgreSQL Integration** run `52448120471`: SUCCESS on PostgreSQL 15, 16 and 17. Schema/migrations, username/auth, staff, RLS/cross-tenant isolation, cloud sync cursor/advisory lock, Liquor sale/purchase tax snapshots, discounts, counter-sale returns, Cloud business browser E2E, local desktop-to-cloud sync, tenant/shop discovery, catalog/stock integrity, restaurant lifecycle, and real PostgreSQL auth API all passed.
- **Windows Electron** run `52448120464`: version bump/tag, SQLite/local-network smoke, TypeScript, web/backend build, and icons passed; Windows installer packaging/release was still in progress at checkpoint. Previous run `52447342603` completed SUCCESS including installer build, SQLite smoke, latest.yml and GitHub Release upload.
- Vercel Preview `dpl_G2NmVcr8FNDxCReuKuF5Mx7oVHA3` for current main `ed0cd331` / v1.1.404 is **BUILDING** at `https://billing-on-hands-cloud-oqe1iflsx-rpgadkhe123-2119.vercel.app`. Previous Preview `dpl_2FmuD62mBs9QrSk5He1WsetMePEP` is READY but on older `4b2590fb` / v1.1.403.
- Current Production alias `billing-on-hands-cloud.vercel.app` is still on READY deployment `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx`, commit `0dcd4e17` / v1.1.390. Recent main commits were not promoted; Git-triggered production-target attempts were canceled by the ignored-build-step gate. **Do not claim current Liquor Cloud work is live in Production.**
- Production runtime inspection: last 30-minute production runtime log grouping was empty. The last 24-hour runtime error view showed one non-fatal pg client.query deprecation warning on `/api/index`, first/last at 2026-12-28 11:38Z on deployment `dpl_E8BocDeJS43AzEr4u254XV8GSNTP`; not a fresh incident on current Preview.
- Active scope remains Wine/Liquor Shop Cloud ↔ Offline parity. Remaining acceptance: Rate Card edit/deactivate/audit history; standalone Purchase Expenses/TCS; bill edit/cancel/reversal; complete stock/godown/adjustment workflows; supplier/wholesale party ledgers; all 19 reports/exports; daily-close reconciliation; full Smart Scan review/tax matching; Munimji context/voice/role regression; responsive phone/tablet/desktop parity; dedicated PostgreSQL purchase→sale→return→close→report E2E.
- Preserve Offline behavior as source of truth, tenant/shop isolation, role permissions, separate Sales/Purchases, Smart Scan review→draft only (never auto-post), Munimji read-only except permitted navigation. Do not invent Maharashtra excise/tax/legal rules. No production DB/data writes, secrets changes, destructive operations or Production promotion without explicit approval and full release gates.
- Older entries below are chronological history; this block supersedes older main SHA, CI, Vercel and production-state claims.

---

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
