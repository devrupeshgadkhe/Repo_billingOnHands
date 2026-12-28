# Liquor Shop Requirements and Current Implementation Status

Status: Core Offline and Cloud Liquor workflows are implemented on canonical `main`. Cloud Frontend run `52253869238`, PostgreSQL 15/16/17 run `52253869239`, and Windows Electron build/smoke/release run `52253869224` all passed. This batch adds Cloud cashier rate-override denial and second-godown NIGHT-shift lifecycle tests; its CI is pending. This is not legal/production certification: Maharashtra licence/excise/tax/receipt requirements still need source-document confirmation. Migration 032 is source-controlled only and has NOT been applied to live Supabase.

## Product placement

Wine/Liquor Shop is a dedicated business mode inside Billing On Hand, not a separate application. Its data and UI behavior are isolated from Restaurant, Kirana, Medical, Krishi Seva and other modes. Core product, purchase, rate-card, wholesale/counter sale, stock, return, closing and reporting workflows are implemented locally and in Cloud; see the current audit below.

## Product and packaging master

Each product/brand/size variant needs brand, product name, size/volume, base stock unit (bottle), case conversion (bottles per case), optional pack conversion, product code/barcode, active status and configured prices. Historical transactions must retain the conversion/rate snapshot that applied when they were created.

## Purchase inward

Capture supplier/source, receipt date and reference, product/size/pack, cases and loose bottles, base quantity, purchase rate and rate unit, applicable purchase-side tax components (including TCS only where applicable), freight, hamali/loading/unloading and other charges, payment details, notes and optional supporting document.

### Landed cost

Landed cost per bottle = (allocable purchase cost + allocated non-creditable costs) / received bottle quantity.

Preserve each original charge and its allocation basis. Tax treatment must be configurable and legally reviewed. Do not automatically classify every TCS/tax component as an expense or include creditable tax in landed cost. Store gross, recoverable/creditable and non-creditable treatment separately. Do not hard-code rates before confirming current law and source documents.

## Wholesale parties and rate cards

- Manually maintain wholesale party records.
- Configure party-specific product/size rates.
- Support bottle and case rate units with explicit conversion.
- Selecting a party suggests its saved rate card.
- Authorized rate overrides require a reason and retain the actual applied rate.
- Track party-wise cases/quantity, value, payments and outstanding.
- Support formal bill/invoice when required or requested; any unbilled workflow must be validated against applicable rules.

## Counter sales

- Ordinary counter sales can be recorded as a daily/shift aggregate without a customer identity for every small transaction, subject to legal recordkeeping requirements.
- Record product/size, quantity, rate, value and payment-mode totals.
- Provide a proper invoice/receipt for exceptional larger/customer-requested sales.
- Every counter sale creates bottle-level stock movement.
- Prevent negative stock except through an authorized, audited exception.

## Stock ledger and daily closing

Closing stock = Opening + Receipts + Returns In + Adjustments In - Wholesale Issues - Counter Sales - Returns Out - Adjustments Out.

Daily closing shows opening stock, inward receipts, wholesale party-wise issues, counter sales, returns, breakage/wastage, adjustments, calculated closing, physical count, variance, payment-mode totals, cost valuation and gross margin estimate. Finalized closing is immutable; corrections use reversal/adjustment records with actor, reason and timestamp.

## Reports

- Daily/monthly sales.
- Brand/size-wise stock and stock movement.
- Purchase inward and supplier summary.
- Party-wise wholesale sales and outstanding.
- Counter sales.
- Tax/TCS component register based on configured treatment.
- Stock valuation and landed-cost report.
- Gross profit/margin estimate.
- Daily closing and physical variance.
- Audit trail for corrections and voids.

## Regulatory boundary

Liquor operations are jurisdiction- and licence-specific. Do not invent excise duty, TCS rates, permitted pack sizes, registers, sale restrictions or invoice rules. Before production release, confirm the actual licence category, Maharashtra/state excise requirements, tax treatment, approved stock/sales registers and retention rules using current official sources or qualified compliance review. Compliance settings must be versioned and auditable.

## Acceptance scenarios

1. Receive mixed cases and loose bottles; verify bottle-level stock.
2. Allocate freight/hamali across multiple receipt lines with disclosed allocation basis.
3. Verify landed cost and receipt totals reconcile.
4. Select a wholesale party and verify its product rate is suggested.
5. Override a rate with permission and reason; verify history.
6. Record aggregate counter sales without a customer record; verify stock decreases.
7. Generate a formal invoice for a larger sale.
8. Close the day and reconcile opening plus movements to closing.
9. Record physical count variance with authorized adjustment.
10. Reconcile monthly and party-wise reports to source transactions.
11. Verify cross-tenant isolation.
12. Verify all non-liquor modes remain unaffected.


## Current implementation and completion audit — 2026-12-28

The original 2026-12-03 cloud-migration-phase1 tracking note is superseded by the verified main implementation described here. Do not use the older UI-not-wired statements as the current status.

### Implemented on main

- Cloud Liquor UI is present in src/cloud/CloudOperations.tsx: Purchase Inward (including reviewed Smart Scan), Rate Cards, Wholesale Sales, Counter Sales, Stock Events, formal Sale/Purchase Returns, Daily Closing and Reports.
- Tenant/shop-scoped Cloud APIs in src/server/cloud/liquorRoutes.ts cover product master, purchases, rate cards, wholesale/counter sales, return source discovery and formal returns, stock events, closing/reversal and reporting. Writes use capability checks, active Wine/Liquor shop validation, idempotency and audit logs. Purchase, Counter Sale, Wholesale Sale, formal Return and Stock Event posting now obey finalized-day locks; close uses an exclusive advisory lock and reversal reopens the date.
- Purchase-side configurable tax components and line tax snapshots are validated server-side. Purchase returns prorate the original immutable tax snapshot; they do not recalculate using today's rules.
- Sale-side configured tax rules are applied server-side to counter and wholesale sales. Immutable line snapshots are used for return reversals and tax reporting. No arbitrary OCR tax value is trusted as a statutory rule.
- Cloud Purchase Smart Scan uses the existing Gemini scanner and human review; it populates a draft and never posts automatically.
- Shared Cloud API and tax engine date validation rejects impossible calendar dates. The previous Liquor date-validation batch passed Cloud Frontend, Windows Electron and PostgreSQL Integration CI (runs 52246818374, 52246818352, 52246818351).

### Current audit findings — remaining gates before claiming 100%

1. Cloud PostgreSQL lifecycle acceptance in src/server/cloud/authPostgres.integration.test.ts covers product/purchase/rate-card/counter/wholesale/stock/closing/reversal/re-close, formal wholesale/purchase/counter returns, tax register, party ledger, P&L, stock totals, idempotency and concurrency. The latest extension tests two simultaneous counter returns against the final eligible bottle; exactly one posts and the other returns 409. This race, the one-time stock restoration, zero party-ledger creation, -10.00 tax reversal, zero net revenue and concurrent counter-sale stock contention all passed in run 52253869239 on PostgreSQL 15/16/17.
2. Counter-sale formal returns are implemented: posted counter receipts appear as formal sale-return sources; return lines link to original counter-sale line IDs; cumulative returned quantity is checked under source row locks; original tax snapshots are prorated; stock is restored; Cash/UPI/Bank refund mode is persisted; no fictitious customer party-ledger row is created.
3. Report reconciliation covers sale-tax snapshots, tax reversal, net P&L revenue, returns, stock and party ledger. Offline acceptance covers 19 report/CSV exports. Cloud has a real PostgreSQL API lifecycle test and a Cloud browser return flow; there is not yet one single browser-driven Cloud scenario covering every step from purchase through close/report.
4. Permissions and concurrency: Offline acceptance covers RBAC rate override. The current batch adds a real PostgreSQL Cloud API test that temporarily assigns the tenant member the cashier role, attempts a changed saved wholesale rate with an override reason, and asserts HTTP 400, no invoice, and no stock change; it restores owner role before the authorized saved-rate sale. It also receives stock into a second godown, posts a NIGHT-shift counter sale there, and asserts the remaining stock and stock movement belong to that godown. These new assertions await CI. Further shift-specific close/reconciliation coverage remains to inspect.
5. Legal configuration gate: actual licence class, Maharashtra excise registers, tax rates/treatment, invoice/receipt obligations and retention rules require licence/source-document confirmation and qualified compliance review. No statutory rate or rule may be invented or enabled by assumption.

### Current verification boundary

- Offline Liquor acceptance is wired into cloud-frontend-validation.yml and passed in runs 52252861474 and 52253425615: clean setup, SKU isolation, purchase, RBAC rate override, wholesale/counter sales, negative-stock protection, breakage, daily close/day lock/reopen, 19 report/CSV exports, 16-view desktop/mobile navigation and demo sample isolation.
- Cloud browser return tests passed in Cloud Authentication PostgreSQL matrix run 52251940653 (PostgreSQL 15/16/17), including the new counter-return UPI UI flow. Cloud Frontend run 52253425615 also passed production bundles, Offline acceptance and Cloud browser E2E.
- PostgreSQL schema tests 018–021 passed on PostgreSQL 15/16/17 in run 52251940653. The real Cloud API lifecycle test passed on 15/16/17 in that run. The newer simultaneous-counter-return race assertion then exposed only a stale final-stock expectation (4.000 vs correct 5.000); the assertion is fixed and run 52253869239 is in progress.
- Windows Electron run 52253869224 completed SUCCESS, including Windows executable build, SQLite smoke test and release artifact publication. No production Liquor transaction, production schema write, deployment, secret change or destructive operation has been authorized. Migration 032 remains unapplied to live Supabase. Production readiness remains gated on latest CI, end-to-end reconciliation and legal configuration confirmation.

### Delivery order

1. Run Cloud Frontend and PostgreSQL 15/16/17 CI for the newly added Cloud cashier-override denial and secondary-godown NIGHT-shift lifecycle assertions; fix any real failures without weakening tests.
2. Review shift-level daily closing/report behavior and role matrix for any remaining Liquor-only gaps.
3. Keep non-Liquor mode isolation and the full Offline Liquor acceptance runner green.
4. Reconcile tax, stock, cash/refund and party-ledger outputs for every configured tax treatment.
5. Obtain actual licence/compliance inputs before enabling production statutory settings; apply migration 032 only after explicit approval.

## Browser-test and full Liquor acceptance wiring — 2026-12-28

- The first CI pass of counter-return/day-lock implementation exposed stale Playwright selectors; test mocks and selectors were updated for wholesale invoice, purchase receipt and counter receipt. Added an explicit Cloud UI counter-return test that selects UPI settlement and verifies the posted payload. Restored distinct sale/purchase tax-reversal feedback. The latest Cloud browser tests pass.
- Liquor SQL schema tests 018–021 now run before Cloud browser E2E in cloud-auth-integration.yml, preventing a browser failure from skipping schema checks. The full Offline Liquor acceptance runner scripts/verify-liquor-shop-e2e.ts is now wired into cloud-frontend-validation.yml after Chromium installation.
- PostgreSQL Schema Draft Validation run 52251100815 passed PostgreSQL 15/16/17. Cloud Authentication integration run 52251100633 failed at the existing return browser tests because of the stale selectors; SQL tests and API integration were skipped by step ordering. Selector/mocks and workflow ordering are fixed in the follow-up batch; fresh CI is pending.
- These earlier failures were resolved in subsequent commits. Latest Cloud Frontend run 52253869238 and PostgreSQL matrix run 52253869239 pass; Offline Liquor acceptance, demo sample isolation, Cloud browser tests and SQL/API lifecycle tests are green. Windows Electron feature build 52251940658 passed; latest Windows run 52253869224 remains queued.

## Offline Liquor RBAC acceptance harness correction — 2026-12-28

- The first CI execution of scripts/verify-liquor-shop-e2e.ts failed at staff1 creation because the script called POST /api/users without the admin Bearer token. The harness now sends adminLogin.token; it does not weaken or bypass the route's authorization.
- Cloud Authentication PostgreSQL Integration run 52251940653 passed on PostgreSQL 15/16/17, including Liquor schema test 021, the full real-PostgreSQL API lifecycle test and Cloud browser return tests. Cloud Frontend run 52251940654 failed only in the Offline Liquor acceptance runner at the missing-token harness step; Cloud browser tests were skipped after that failure. Windows Electron run 52251940658 was still building. The harness fix requires a fresh full CI rerun.

## Offline Liquor demo sample-isolation harness correction — 2026-12-28

- After the staff-creation Bearer-token fix, the Offline Liquor clean-install acceptance passed its core workflow: SKU isolation, supplier purchase, RBAC rate override, wholesale/counter sales, negative-stock protection, breakage, daily close/day lock/reopen, all 19 report/CSV exports and desktop/mobile navigation across 16 views. The separate demo sample-isolation check then failed because the test harness read /api/db without authenticating.
- Updated the harness to login as demo admin, send Authorization: Bearer, and assert HTTP 200 before checking liquor_shop business mode and demo collections. This retains the endpoint's authentication boundary and all sample-isolation assertions. The follow-up Cloud Frontend CI run is pending.

## Concurrent counter-return race test — 2026-12-28

- Added a real PostgreSQL race test that fires two simultaneous one-bottle returns against the last one-bottle balance on the same original counter receipt. Exactly one must post (201) and the other must be rejected (409); stock must be restored only once, with no fictitious party-ledger entry.
- The report reconciliation now expects two partial returns to reverse the full 10.00 sale tax and reduce net revenue to zero before the existing concurrent counter-sale stock race runs.
- Baseline runs before this additional assertion: PostgreSQL lifecycle run 52251940653 SUCCESS on 15/16/17; Cloud Frontend run 52252861474 SUCCESS with Offline Liquor acceptance and Cloud browser E2E; Windows Electron run 52251940658 SUCCESS. The new simultaneous-return assertion is pending a fresh PostgreSQL matrix.

## Concurrent counter-return expected-stock correction — 2026-12-28

- The concurrent return race behaved correctly in PostgreSQL 15/16/17: exactly one of two simultaneous returns posted, the other was rejected, stock was restored once, no party-ledger entry was created, and report totals reconciled to two returns / -10.00 tax / zero net revenue. The concurrent sale race also returned one success and one stock-conflict response.
- The run failed only because the final stock assertion still expected 4.000 after the new second successful return. The corrected 5.000 expectation passed in PostgreSQL matrix run 52253869239 on 15/16/17. Cloud Frontend run 52253869238 passed Offline acceptance and Cloud browser E2E.


## Authoritative handoff update — 2026-12-28 14:50 IST

- Canonical repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Current main HEAD observed: `9634d10f415b38c644d3ec14ee56b6581e2166d8` (automated version-only commit); latest implementation commit: `696e6102df9508fb950297601b962f071442b510`.
- Verified on implementation commit `696e6102`: Cloud Frontend Validation run `52261171999` SUCCESS; Windows Electron Build/Release run `52261172031` SUCCESS; Cloud Authentication PostgreSQL Integration run `52261172067` SUCCESS. These include the latest Liquor cashier saved-rate override denial and second-godown NIGHT-shift stock attribution assertions.
- Digital Munimji audit: Offline implementation exists in `src/components/MunimjiDrawer.tsx`, `src/services/munimjiClient.ts`, `src/server/munimjiPool.ts`, and `server.ts`. Local processing uses `processMunimjiCommand(req, DatabaseState)`, `buildDatabaseContext(DatabaseState)`, Gemini key/model rotation, Marathi/Hindi/English text/voice handling, display cards, heuristic fallback and a separate local CRUD executor. Local `/api/munimji/process` and `/api/munimji/execute-action` are owner/admin local APIs backed by `readDb()`; they are NOT Cloud-safe endpoints.
- Cloud Digital Munimji is NOT yet integrated. CloudApp currently has no Munimji drawer/control and there is no tenant/shop-scoped Cloud Munimji route. Do not claim integration complete. Do not point Cloud UI at local `/api/munimji/*` endpoints, and do not pass Cloud requests through the local JSON database or local CRUD executor.
- Correct integration design: reuse the existing Offline Munimji intent/system prompt, multilingual behavior, response-card contract and business heuristics where compatible, but provide a Cloud-specific tenant/shop-scoped data adapter and API. Enforce authenticated membership + per-shop capabilities server-side on every request. Keep Gemini credentials server-only; Cloud must use configured server environment keys (no browser keys and no bundled local fallback). Start with read-only queries and safe navigation; transaction mutations must go through existing validated Cloud business APIs with explicit confirmation and capability checks, never local CRUD. Voice/TTS should remain optional and gracefully degrade.
- Existing Cloud purchase Smart Scan is a separate Gemini feature; it does not mean Digital Munimji is integrated. Earlier handoff noted Vercel Production lacked `GEMINI_API_KEY`; recheck deployment environment only through metadata, never request or expose secret values. No secret changes or production deployment without explicit approval.
- Wine/Liquor Shop estimate: approximately **85% technical implementation complete** (feature coverage estimate, not legal/production certification). Offline workflows include product identity, purchase, rate cards, wholesale/counter sales, stock events, returns, daily close/reversal and 19 report/CSV exports. Cloud includes tenant/shop-scoped APIs/UI, configurable purchase/sale tax rules and immutable tax snapshots, formal returns, stock/day locks, idempotency/audit and concurrency protections. Latest Frontend, PostgreSQL 15/16/17 integration, and Electron workflows above passed.
- Remaining Liquor gates: complete shift-specific close/report reconciliation and a single browser-driven Cloud purchase → sale → return → close → report acceptance journey; confirm production tax/stock/cash/party-ledger reconciliation; verify latest Vercel production deployment and Cloud Gemini configuration; obtain actual Maharashtra licence/excise/tax/receipt/retention source documents and qualified review. Migration `032_liquor_counter_sale_returns.sql` is source-controlled; do not apply to live Supabase without the required approval. No legal compliance certification may be claimed.
- Treat older status blocks below this section as chronological history, not current state. Keep this section refreshed after every verified implementation batch.


## Digital Munimji integration note — 2026-12-28
- Shared Offline Munimji prompt has been extracted and reused by the Cloud assistant. Cloud currently provides read-only product/price/stock answers in Marathi, Hindi and English, scoped to the selected shop and protected by Cloud session, membership, `catalog.read`, server-only Gemini configuration and PostgreSQL rate limiting.
- Do not mark Digital Munimji as complete or as full Offline parity. Voice/audio/TTS, broader liquor purchase/sale/party/ledger/offer/report context and safe action handoff through existing Cloud APIs with explicit confirmation remain open.
- Liquor Shop implementation remains approximately 85% technically covered; legal/excise validation and complete shift-close/report acceptance are not complete. Cloud Frontend Validation run `52266377454` passed for code commit `611167a3f72d88078b505276c8914b81851a8d01`; PostgreSQL and Electron workflows for that commit were pending at the time of this note.


## Liquor Shop status update — 2026-12-28
- Technical feature coverage estimate is now approximately **90%**, not legal or production certification.
- Offline full clean-install acceptance passes. Cloud UI/API cover product master, purchases/Smart Scan review, rate cards, wholesale/counter sales, stock events, formal returns, daily close/reversal and reports.
- Cloud browser E2E now covers counter sale → formal counter return with UPI refund → daily close → reports. PostgreSQL 15/16/17 integration validates the real API/schema lifecycle, tax snapshot reversal, stock restoration, party ledger, idempotency, tenant isolation and concurrency.
- Digital Munimji can answer from selected-shop Liquor purchase/sales/returns/closing context and authorized party balances; it cannot post transactions.
- Remaining: multi-shift close/reconciliation policy; production stock/cash/tax/ledger reconciliation; migration 032 approval/application; server-side production Gemini configuration; official Maharashtra licence/excise/tax/receipt/retention source documents and qualified review. No statutory/legal 100% claim until confirmed.
- Current code CI: Cloud Frontend `52269774762` SUCCESS; PostgreSQL 15/16/17 `52269774735` SUCCESS; Windows Electron `52269774643` pending.


## Liquor + Munimji follow-up verification — 2026-12-28
- Cloud browser journey coverage now includes Counter Sale → Counter Return (UPI) → Daily Closing → Reports. Offline Liquor clean-install E2E still passes, including all 19 reports, desktop/mobile views and non-liquor isolation.
- Cloud Frontend run `52271364985` SUCCESS on `e6a2403b0af35a22ba08ef9266a7d9252786150d`. It includes all Cloud E2E, including Munimji voice, response cards and safe Reports navigation. A previous run failed only on a non-exact Playwright heading selector and was corrected.
- Liquor remains ~90% technical coverage, not 100% legal/production certification. Still open: one-day/multi-shift close policy and reconciliation, live production stock/cash/tax/party ledger reconciliation, explicit approval/application of migration 032, production Gemini configuration and Maharashtra official licence/excise/tax/receipt/retention review.


## Full-Day Closing and final verification update — 2026-12-28

- Closing policy is settled: one closing per business date, named `FULL_DAY`, combining DAY and NIGHT shifts. Cloud UI hides the shift selector for closing and sends `FULL_DAY`; the API enforces `FULL_DAY` regardless of request input. Counter cash/UPI/card totals aggregate the whole business date without shift filtering. Finalized dates remain locked; reversal is audited and re-closing is supported.
- Added real PostgreSQL integration coverage for a NIGHT-only sale on an otherwise isolated date: it verifies the response is `FULL_DAY`, the NIGHT sale is included in stock/cash totals, and another sale is rejected after closing. The scenario uses a separate godown and audited opening adjustment so it does not contaminate other tax/stock fixtures.
- Cloud Frontend Validation run `52282635931` SUCCESS on test commit `5d602b4fae2f406171f0f1e7a770d9a448d2e197`; includes TypeScript, Cloud API tests/builds, Offline Liquor full clean-install acceptance and Cloud browser E2E. Cloud Authentication PostgreSQL Integration run `52282636351` SUCCESS on PostgreSQL 15/16/17, including all Liquor schema tests and the real PostgreSQL API integration scenario.
- Windows Electron run `52282328613` was still packaging at this update; a later run `52282635890` was pending. Do not claim Windows release verification until one concludes SUCCESS.
- Production Vercel deployment `billing-on-hands-cloud` was READY on commit `76bce1d3e7ed4618ecabda332c5be3ed88a764c0`; later commits in this batch are test-only and Electron version metadata. Production Vercel environment metadata did not contain `GEMINI_API_KEY`, so Cloud Gemini Smart Scan still needs its production key configured and smoke-tested. No secret value was read or changed.
- Supabase project migration inventory currently ends with `liquor_purchase_tax_snapshots` (031); `032_liquor_counter_sale_returns.sql` is not applied. A read-only aggregate query found no existing sale_return or purchase_return rows in production, but this does not replace a backup/approval gate. Do not apply migration 032 to production without explicit approval.
- Liquor software implementation estimate: approximately **92%**. This is a code/test coverage estimate, not production certification. Remaining gates: Windows Electron final run; explicit approval and application of migration 032; production Gemini key + smoke test; production stock/cash/tax/party-ledger reconciliation; official Maharashtra licence/excise/tax/receipt/retention documents and qualified compliance review. No legal or production 100% claim until these are complete.


## Windows release verification — 2026-12-28
- Windows Electron run `52282328613` completed SUCCESS. The refreshed-main build passed Windows executable packaging, Electron + SQLite local-storage smoke test, `latest.yml` metadata validation and GitHub Release upload. Cloud Frontend `52282635931` and PostgreSQL 15/16/17 integration `52282636351` also completed SUCCESS for code commit `5d602b4fae2f406171f0f1e7a770d9a448d2e197`.
- This closes the Windows CI gate for the Liquor implementation batch. It does not close production migration, Gemini configuration, live reconciliation or statutory compliance gates listed above.


## Read-only production gate audit — 2026-12-28
- Supabase migration inventory for project `eopbuxayflecxeusvhyi` ends at `liquor_purchase_tax_snapshots` (031); 032 is absent. Read-only aggregate checks show zero rows in `liquor_item_profiles`, `liquor_purchase_receipts`, `liquor_counter_sales`, `liquor_daily_closings`, and zero `sale_return`/`purchase_return` invoice rows. Therefore there is no live Liquor ledger to reconcile yet; reconcile after a real tenant's opening stock and transactions are loaded.
- Vercel Production environment metadata for `billing-on-hands-cloud` contains no `GEMINI_API_KEY`; values were not decrypted. Cloud Gemini Smart Scan cannot be production-smoke-tested until the key is configured by the owner in Vercel.
- Supabase advisor returned four INFO-only RLS-enabled/no-policy findings on internal control tables (deny-by-default behavior) and performance INFO findings including unindexed Liquor foreign keys. Review/add indexes in a separately tested additive migration before scaling; no live schema changes were made.


## Production migration 032 applied — 2026-12-28
- Owner explicitly approved migration 032. Applied Supabase migration `liquor_counter_sale_returns` to project `eopbuxayflecxeusvhyi` using the repository SQL from `docs/sql/032_liquor_counter_sale_returns.sql`.
- Post-apply verification confirmed both new columns (`original_counter_sale_id`, `liquor_return_settlement_mode`), the composite FK, expanded return-source check and settlement-mode check exist. Migration history now records version `20261228113357` as `liquor_counter_sale_returns`.
- Preflight found no pre-existing rows using the new return linkage, so the check/FK extension did not require data repair. No existing transaction rows were updated or deleted.
- Smart Scan and Cloud Digital Munimji both read the same server-side `GEMINI_API_KEY` environment variable; no separate database, file, or pool storage is being introduced for Cloud. Vercel Production environment metadata currently has no such variable, so production Gemini calls remain unavailable until the owner adds the existing key to the existing Vercel project environment. Never embed a fallback API key in Cloud code or expose it to browser code.


## Liquor Cloud Product Master + Smart Scan — 2026-12-28 (implementation; CI pending)

- Canonical repo/branch remain `devrupeshgadkhe/Repo_billingOnHands` / `main`.
- Added `src/cloud/CloudLiquorProducts.tsx` and routed Wine/Liquor Cloud Product Master to it. The screen now follows the Offline Liquor product-master pattern: brand/product and size SKU rows, search, category/status filters, add/edit form, case-to-bottle conversion, purchase/sale/MRP/wholesale price fields and responsive table layout.
- Added Cloud Gemini product-list Smart Scan: JPG/PNG/WEBP/PDF upload (2.6 MB UI bound; server validates base64 and 3.7M-character bound), server-side existing configured Gemini key resolver, structured product extraction, draft review/edit/select, and explicit user-triggered import. Scan response is `reviewRequired: true`, `created: false`; scan never creates products or posts stock. Import uses existing tenant/shop product-create API and may partially create earlier selected rows if a later row fails; UI reports this and refreshes before retry.
- New server module: `src/server/cloud/liquorProductScanner.ts`; route: `POST /tenants/:tenantId/shops/:shopId/liquor/products/scan`, permission-gated by `liquor.purchase.manage` and restricted to active Wine/Liquor shops. Uses `getConfiguredGeminiApiKey()`; no browser key, new key store, database key, file persistence or additional Gemini credential path introduced.
- Cloud JSON body parser explicitly allows the same bounded 4 MB request envelope for the new product scan route.
- Scanner validation tests added in `src/server/cloud/liquorProductScanner.test.ts`: accepted file types/base64 bounds, unsupported properties, normalized extracted facts, invalid values and unknown bottle facts remain zero for human completion.
- Implementation commits: `ca17d6e` scanner; `62ab555` tenant/shop permission-gated route; `391d5f0` upload parser allowance; `656ed70` Cloud product UI + scan review; `97c20f8` CloudApp routing; `88d0c85` scanner tests.
- CI for final code commit `88d0c858604fbeae712cce9ccd32000887f86d96`: Cloud Frontend run `52292687641` queued/in progress; PostgreSQL integration `52292687529` pending; Windows Electron `52292687480` pending. Do not mark this batch green until all relevant jobs conclude successfully.
- Product Smart Scan import currently requires the user to review and complete any missing required brand, volume and case-pack values before import. The current Liquor product API schema does not yet expose every Offline-only product field (e.g. barcode/stock opening fields); do not claim complete parity for those unsupported fields. Next: fix any CI failures, add route-level authorization tests for product scan, verify E2E scan/review/import without live Gemini by mocking the parser, then expand Cloud fields only alongside matching tenant-scoped backend support.
- Preserve Offline database isolation. Do not call local `/api/ai/parse-items-list` from Cloud and do not store Gemini credentials in browser, DB, or files.


### Product Smart Scan follow-up — 2026-12-28

- Follow-up commits after the initial product-scanner batch: `830714f` strips review-only `selected` metadata before calling the strict Cloud product-create API; `4a019b7` adds a route-level regression test proving a viewer is denied before Gemini is invoked; `31bc4cc` enables direct mobile rear-camera capture on the product scan file input.
- The product scanner unit tests and route authorization test are now present. Cloud Frontend run `52292943270` and Windows Electron run `52292943407` are pending for code head `31bc4ccd20bac7b1ca988687a490f9724fd6e4dd`; PostgreSQL integration run `52292895108` is pending for backend/test head `4a019b7d49ed137508267399234bca0416423119`. Earlier frontend attempts were cancelled by newer pushes; do not count cancelled runs as verification.
- Remaining parity gap is explicit: Cloud product data/API currently lacks some Offline-only master fields (notably separate bottle/case barcodes, opening stock and minimum-stock alert, plus any Offline fields not represented by the Liquor Cloud product schema). Add only with reviewed tenant-scoped schema/API support; do not simulate opening stock through product creation.


## Product UI not visible — deployment root-cause investigation (2026-12-28)

- User reported that Cloud Product Master/Smart Scan and migrated Liquor menus were not visible; the live UI still showed old menus.
- Verified canonical main source: `src/cloud/CloudApp.tsx` imports `CloudLiquorProducts` and, in the Wine Shop (`wine`) render branch, the `products` tab routes to `<CloudLiquorProducts tenantId={tenantId} shopId={shopId} canManage={canManage} canScan={canPurchase}/>`. The Liquor menu label resolver names this tab `Liquor Products`. Smart Scan button is conditional on `canScan`, which is set from the existing `canPurchase` role gate. Thus the main source contains the route and the control; user-visible absence was not evidence of a missing import.
- Confirmed Vercel project `billing-on-hands-cloud` is linked to the correct repository `devrupeshgadkhe/Repo_billingOnHands`, but its last Production deployment was still commit `ca17d6e` (scanner backend only), not the newer main commits containing the Cloud product UI. This stale Production deployment explains why the user's existing cloud URL still rendered old UI/menu labels. Do not confuse with the separate old `billing-on-hands-2-0` project, which is linked to scratch repo `Billing-On-Hands-2.0`.
- Created a non-production Vercel preview deployment for main commit `279a2684dfbb022056c165089f4585f746884449`: deployment ID `dpl_4v9Ujg1B66jev43MxRCU4j65fLBS`, URL `https://billing-on-hands-cloud-qsmlvftiy-rpgadkhe123-2119.vercel.app`. Build reached successful Vite transformation and frontend output, but final Vercel state was still BUILDING at the last check. Do not call it READY until get_deployment confirms.
- Existing CI on code commit `31bc4cc`: Windows Electron run `52292943407` succeeded; Cloud Frontend run `52292943270` failed and PostgreSQL integration run `52292895108` failed across PG15/16/17 because shared browser E2E tests used stale pre-Liquor-menu labels and selectors (Product Master, Returns, Purchase Inward, Reports). Updated `tests/e2e/cloud/returns.spec.ts` in commit `d7f5aa6` to use Liquor Products, Sales / Purchase Returns, Purchase Entry & Bills, Liquor Reports, assert Smart Scan is visible, and match current product-update notice. Rerun CI for this correction before considering it verified. Failures in E2E are real test failures; do not skip tests.
- Production deployment/alias promotion was intentionally not performed. User's prior safety constraints require explicit approval for production deploys. After preview READY and CI green, request/obtain explicit approval before promoting/deploying to the production alias. No DB, secrets, or production data changed during this investigation.


## Cloud menu migration progress — 2026-12-28

- Canonical work remains on `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `019ee45dd7253ebe25f4b6d9acb7ca4ac455241b`.
- Cloud general-business navigation now mirrors the Offline menu labels and routes: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. Stock adjustment is integrated under Godowns & Stock instead of a duplicate top-level general menu. Restaurant mode uses Menu Items.
- Cloud invoices are separately opened from Sales & POS and Purchase Bills. Product / Menu Master now supports search, barcode listing/creation/primary selection, and batch number/manufacture/expiry/price records using existing shop-scoped APIs. Godowns UI supports location listing/creation, atomic single-item transfers and movement history. Business Settings edits legal/trade profile, GSTIN, address, contact and invoice signature. User Access menu is visible to owner/manager; only owner can administer staff.
- Wine Shop navigation labels were aligned with Offline: Products / Brand Master, Suppliers, Stock Management, Purchase Entry & Bills, Wholesale Rates, Wholesale Sales, Counter Sales, Stock Ledger, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Some Offline Wine submenus still need distinct Cloud screens: Purchase Bills, Purchase Expenses & TCS, Sales Bills and Wholesale Parties. Current Stock Ledger/adjustment separation and reports filters need the next parity batch.
- Verified E2E corrections: menu label selectors now follow the Offline navigation; Service Centre invoice action uses an exact selector. Product form retains the Offline-compatible `Product name` label.
- Cloud Frontend Validation run `52310038212`: **SUCCESS**. PostgreSQL integration run `52310038244`: **SUCCESS** on PostgreSQL 15, 16 and 17, including Cloud browser workflow and desktop-to-cloud sync orchestration tests. Windows Electron run `52310038278` was pending at the time of this note; do not claim Electron passed until its final conclusion is checked.
- Vercel Production auto-build protection is configured on `billing-on-hands-cloud` using `scripts/vercel-production-gate.cjs`. Git-triggered Production builds are skipped unless the commit message contains `[deploy-production]`. No manual promotion/deployment was made after the gate. An earlier Git auto-deployment remains active: `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx`, commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`. The alias was not rolled back; ask before changing live production traffic.
- **Parity is not complete yet.** Remaining work includes distinct Wine Shop submenus above, full User Access permission matrix parity, richer Godown fields/edit/delete/multi-line transfer vouchers, complete Settings parity, and business-mode/device responsive acceptance. Do not deploy Production until these are implemented and verified, per the user's instruction. No production DB migration, destructive DB action or secret change was performed.


## Offline-to-Cloud menu migration — verified batch, 2026-12-28

- Canonical repository and branch: `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c` (version-only automation may advance main afterward; inspect live HEAD before the next write).
- General Cloud menu navigation now mirrors the Offline labels and destinations: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. General Stock Adjustments are a sub-view under Godowns & Stock; the duplicate top-level Stock menu is hidden. Restaurant uses Menu Items. Owner/manager menu visibility remains role-gated; only Owner gets staff administration controls.
- Cloud Catalog supports search, product/menu CRUD, barcode listing/addition/primary selection, and batch manufacture/expiry/price records via existing shop-scoped APIs. Godowns UI includes location listing/creation, transfers, movement history and a Stock Adjustments sub-view. Cloud business profile updates legal/trade name, GSTIN, address, contact and invoice signature.
- Wine Shop Cloud navigation now has distinct destinations for Products / Brand Master, Suppliers, Purchase, Purchase Bills, Purchase Expenses & TCS, Stock Management, Wholesale Parties, Wholesale Rates, Wholesale Sales, Counter Sales, Sales Bills, Stock Ledger, Stock Adjustments, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Supplier and wholesale-party lists are separately filtered. Purchase/Sales Bills and Purchase Expenses/TCS are currently filtered report views; Stock Ledger is a read-only movement view, not yet a full editable bill-detail experience.
- Long sidebar navigation is scrollable on desktop and mobile, so lower Wine menus remain reachable. E2E tests cover general menu/catalog/barcode/batch/godown/profile flows and Wine menu destinations.
- Cloud Frontend Validation run `52313382644`: **SUCCESS** (TypeScript, builds, server bundles and Cloud browser E2E). PostgreSQL integration run `52313382654`: **SUCCESS** on PostgreSQL 15, 16 and 17, including browser and sync orchestration coverage.
- Windows Electron workflow `52313382821` was pending at the time of this note; check its final result before claiming desktop validation.
- Vercel Production gate remains configured on `billing-on-hands-cloud` via `scripts/vercel-production-gate.cjs`; production Git builds are skipped unless the commit message contains `[deploy-production]`. Latest Git pushes have only produced canceled Vercel builds, not a new READY Production deployment. Current active Production deployment is still `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx` on commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`; the alias has not been rolled back.
- **Do not deploy yet.** Remaining parity includes full per-menu User Access permission matrix, complete Settings parity (email/backup/printer/updater distinction; device-local features should remain local), full bill-detail/edit/print actions for the new Wine bill views, and responsive acceptance across every business mode/device. No production database migration, destructive action or secret change was performed.


## Verified Cloud UI / Electron CI checkpoint — 2026-12-28 20:29 IST

- Canonical `main` before this docs commit: `b5607693813d3c6ad6a32b741702f3c2f070e20f`; previous source/UI commit under CI: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c`; package version v1.1.397.
- Cloud Frontend Validation `52313382644`: SUCCESS. PostgreSQL Integration `52313382654`: SUCCESS on PostgreSQL 15/16/17. Windows Electron `52313382821`: SUCCESS (complete Windows build/release job).
- This CI is not exhaustive Offline-to-Cloud parity certification. Remaining: full User Access capability override UI; Wine Purchase/Sales bill detail/edit/print and Purchase Expenses & TCS workflow (current screens are report filters); Cloud Settings beyond business profile; Godown edit/delete and richer transfers; full responsive E2E for all business modes.
- Preserve the Vercel Production gate. No Production deploy/rollback, Supabase production migration/data mutation, destructive action or secret change was made. Release only after parity, expanded E2E and green CI plus explicit user authorization.
- Continue with least-privilege capability matrix, complete Wine workflows, Settings/Godown parity and Desktop/Tablet/Mobile tests. Liquor legal/excise/tax compliance needs source documents and qualified review; do not invent rates.
