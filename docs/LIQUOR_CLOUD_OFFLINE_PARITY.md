## 2026-12-29 — Safe rate-card deactivation

- Added a tenant/shop-scoped POST endpoint at /liquor/rate-cards/:rateCardId/deactivate requiring liquor.rate_card.manage.
- Deactivation is soft (is_active=false), retains the card and rate lines, records before/after snapshots and a mandatory reason in audit_logs, and leaves posted invoice snapshots untouched.
- Repeated deactivation is idempotent; invalid IDs/reasons are rejected before database access. Viewer-denial tests assert no update/audit write occurs.
- Cloud Rate Cards register exposes Deactivate only for active cards and refreshes the register after success. No hard-delete or direct rate mutation is offered.
- This implementation is awaiting full CI; do not mark the batch verified until Cloud Frontend, PostgreSQL 15/16/17 and Windows Electron all pass.
- Editing/version creation from an existing card remains the next rate-card task.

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

# Liquor Shop Cloud ↔ Offline parity migration

Scope: **Wine/Liquor Shop only** until this checklist is complete and regression-tested. Defer all other business modes.

## Migration rules
- Original Offline Liquor screens and workflows are the source of truth; no invented or redesigned flows.
- Cloud uses authenticated tenant/shop-scoped APIs only; never call the Offline local JSON API.
- Match Offline screen structure, labels, field order, actions, validation, print/export behavior, keyboard/touch interactions and role visibility.
- All screens must be responsive at phone, tablet and desktop widths.
- Smart Scan must support upload/camera, review, save-to-draft, re-analyze/scan-again, corrected extraction, and explicit human confirmation before any posting.
- Munimji must answer using live authenticated shop context in Marathi/Hindi/English, navigate only to permitted Liquor tabs, and never claim a transaction was saved unless a separately authorized workflow actually posts it.

## Offline source menu inventory and Cloud mapping

| # | Offline menu / tab | Cloud destination | Current audit status |
|---:|---|---|---|
| 1 | Liquor Dashboard | CloudLiquorDashboard | First pass exists; compare cards, metrics, shortcuts and responsive layout |
| 2 | Liquor Products | CloudLiquorProducts | CRUD and product-list scan exist; compare fields, barcode/pack data, edit, import and print |
| 3 | Suppliers | CloudParties supplier mode | Shared party screen; supplier-specific fields/actions need parity audit |
| 4 | Purchase Entry | CloudOperations purchases | API and first-pass form exist; compare all fields, edit, attachments, tax/charge allocation and print |
| 5 | Purchase Bills | Purchase bills destination | Detailed Cloud list, line/charge drilldown and browser print now added; editable/cancel workflow remains |
| 6 | Expenses / TCS | Purchase expenses & TCS destination | Purchase charge/TCS detail and print now available from posted receipts; standalone expense capture/edit still requires parity review |
| 7 | Stock Management | Cloud stock / stock events | Basic stock and adjustment APIs exist; compare transfers, godowns, preview and breakage |
| 8 | Wholesale Parties | CloudParties customer mode | Shared party screen; verify wholesale ledger/payment/history fields |
| 9 | Wholesale Rate Cards | CloudOperations ratecards | API/form exists; verify CRUD, effective dates, party/product matrix and audit history |
| 10 | Wholesale Sales | CloudOperations wholesale | API/form exists; verify bill detail/edit/print, payment collection and party ledger |
| 11 | Counter Sales | CloudOperations counter | API/form exists; verify shift, payment totals, receipt/print and returns |
| 12 | Sales Bills | Sales bills destination | Detailed Cloud list, line drilldown and browser print now added; editable/cancel workflow remains |
| 13 | Stock Ledger | CloudStockLedger | Read-only listing exists; verify filters, drilldown, exports and adjustment links |
| 14 | Daily Closing | CloudOperations closing | API lifecycle exists; compare day/night reconciliation, counts, variance, immutable close and reversal |
| 15 | Reports | CloudOperations reports | API/report view exists; migrate full report catalog, filters, CSV/print and reconcile all 19 exports |
| 16 | Liquor Settings | CloudLiquorTaxSettings + CloudSettings | Tax settings first pass exists; verify all offline settings and profile/receipt behavior |
| 17 | Digital Munimji | CloudMunimji + cloudMunimjiRoutes | Shop-scoped Gemini assistant exists; verify prompts, live facts, navigation and voice UX |
| 18 | Smart Scan | Cloud invoice/product scanners | Purchase invoice and product-list scans exist; verify re-analysis, save semantics, matching, tax rules and no-auto-post |

## Backend foundations (not equivalent to UI parity)
- Tenant/shop-scoped Liquor APIs cover products, purchases, rate cards, wholesale/counter sales, return-source discovery, formal returns, stock events, daily closing/reversal and reporting.
- Configurable purchase/sale tax engines and immutable tax snapshots exist; do not infer statutory rates from OCR or hard-code Maharashtra excise rules.
- Cloud Munimji receives authenticated shop-scoped product/stock, recent purchase/sale/return, party balance and closing context. It is currently read-only except safe navigation.
- Purchase invoice Smart Scan uses server-side Gemini configuration, human review and draft population; no automatic posting.

## Acceptance gates
1. Each Offline tab has a matching Cloud screen with all fields/actions and role visibility.
2. Full purchase → supplier bill/detail → expenses/TCS → stock ledger reconciliation.
3. Full rate-card → wholesale sale → bill/payment/party ledger workflow.
4. Full counter sale → receipt → return/refund → daily closing workflow.
5. All 19 Offline reports and CSV exports reconcile to Cloud transaction data.
6. Smart Scan: photo/PDF, retry/re-analyze, edited review, product/supplier matching, tax rule matching, save-to-draft, no auto-post; product-list scan reviewed import.
7. Munimji: Marathi/Hindi/English, live product/stock/purchase/sales/party/returns/closing/report context, voice input/output, role-safe navigation and truthful read-only boundaries.
8. Tenant/shop isolation, permission denial, idempotency, concurrency and closed-day locks; denied writes must not change stock, ledger or transactions.
9. Desktop/tablet/mobile screenshots and keyboard/touch tests for every tab.
10. Cloud Frontend, PostgreSQL 15/16/17 and Windows Electron CI green. Production deployment and production DB changes remain separately gated by explicit approval.

## Immediate regression repair
- General-mode purchase navigation is labelled Purchases; Wine Shop retains its separate Purchase menu.
- Playwright tests navigate directly to Purchases and do not rely on the removed document-type switcher.
- Smart Scan Scan Again is exercised as a second extraction attempt before reviewed details are loaded into the purchase draft.

## 2026-12-28 — Wholesale rate-card read/detail parity batch

- Cloud rate-card GET now returns party name and nested product-rate lines (product, bottle/case basis, saved rate and case-size snapshot), grouped per card within the authenticated tenant/shop scope.
- Cloud Rate Cards now shows the saved card register with generic/party-specific assignment, effective period, active status and each product rate; the existing create form remains separate below the register.
- This is list/detail parity only. Rate-card edit, safe deactivation/versioning and historical override audit UI remain open; no destructive delete was introduced.
- Route SQL and UI changes require Cloud Frontend, PostgreSQL 15/16/17 and Windows Electron CI before marking the batch verified.

- Schema cross-check: `liquor_rate_card_lines` has no `created_at` column; line ordering uses its stable UUID `id` instead. The follow-up fix was made before accepting CI results.
