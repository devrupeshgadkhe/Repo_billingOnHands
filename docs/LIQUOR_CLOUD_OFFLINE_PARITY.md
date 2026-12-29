## Latest continuation status — 2026-12-29

- Active scope remains Wine/Liquor Shop Cloud ↔ Offline parity only; other business modes are deferred.
- Current main HEAD: `4b2590fbda77ff73f4c4be2e28a933222f8d3fd8` (v1.1.403 automatic version bump); last implementation commit `0400c8bb0b9ee7fb7475be5f167be92c76c1a75c`.
- Cloud Frontend Validation `52447342532`: **SUCCESS**, including Offline Liquor clean-install acceptance and Cloud browser E2E. PostgreSQL Integration `52447342593`: PG15 **SUCCESS**, PG17 **SUCCESS**, PG16 **FAILED** only on the profile mock read-after-write assertion; schema/RLS/auth/sync/Liquor SQL steps passed. The profile mock now makes GET return the captured PATCH state and verifies Refresh; awaiting CI.
- Windows Electron `52447342603`: SQLite/local network smoke, TypeScript and web/backend build passed; installer packaging/release still running at checkpoint.
- Preview `dpl_2FmuD62mBs9QrSk5He1WsetMePEP` for v1.1.403 was **BUILDING** at `https://billing-on-hands-cloud-qrj9vu28w-rpgadkhe123-2119.vercel.app`; previous READY preview is older commit `817b7db4`. Production was not deployed; production-target attempts were canceled by ignored-build-step.
- Remaining gaps: Rate Card edit/deactivate/audit history; standalone expenses/TCS; bill lifecycle; stock/godown/adjustments; supplier/wholesale party ledgers; all 19 reports/exports; daily-close reconciliation; complete Smart Scan review/tax matching; Munimji context/voice/role regression; responsive acceptance; isolated Cloud PostgreSQL purchase→sale→return→close→report E2E.
- Keep Smart Scan human-review/draft only, Munimji read-only except allowed navigation, and do not invent Maharashtra liquor/excise rules. Production remains gated on full parity, green CI, tested Preview and explicit release approval.

---

## Latest continuation status — 2026-12-29

- Active scope remains Wine/Liquor Shop Cloud ↔ Offline parity only; all other business modes are deferred.
- Latest main HEAD at inspection: `d90c5b63c8a8bcd774a2cd702b7a3158daa2761f` (v1.1.402 auto-version bump). Last implementation CI commit: `817b7db4ebec10c4cac5a6c7d5dc17a5d376fe9e`.
- Last CI: Cloud Frontend SUCCESS; Windows Electron SUCCESS; PostgreSQL 15 SUCCESS, PostgreSQL 16/17 FAILED on two Cloud browser E2E assertions (ambiguous Dashboard heading; profile save fixture/read-after-write assertion). These tests are being corrected; do not call parity/release green until all matrix jobs pass.
- Preview deployment `dpl_FefYCpnNNgecJbqrRnoFhBPkanZs` is READY for commit `817b7db4`; it does not represent the later `main` HEAD and is not Production.
- Remaining gaps: rate-card edit/deactivate/audit history; standalone expenses/TCS; bill lifecycle; complete stock/godown/adjustment workflows; party ledgers; all 19 reports/exports; closing reconciliation; full Smart Scan review/tax workflow; Munimji context/voice/role regression; responsive acceptance; isolated PostgreSQL Cloud end-to-end purchase→sale→return→close→report.
- Never auto-post scanned documents. Never infer statutory liquor/excise tax rules. No Production deployment or destructive/production DB operation until parity and all CI gates are green and release approval is explicit.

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
