## Authoritative current status — 2026-12-28

- Canonical repository: `devrupeshgadkhe/Repo_billingOnHands`, branch `main`; current HEAD: `8fb63c4fb52158a30b09ed0f3f8391038bcd251c`. Do not switch to the scratch repository.
- Liquor Cloud now supports formal Counter Sale Returns linked to original counter receipts/lines, cumulative return caps, immutable tax reversal, stock restoration, Cash/UPI/Bank refund mode, no fictitious party ledger, and reporting. Purchase/Counter/Wholesale/Return/Stock Event writes enforce finalized-day locks; Daily Close and reversal use exclusive advisory locks.
- Cloud and Offline Liquor acceptance are wired into CI. Cloud Frontend run `52253425615` SUCCESS (production bundles, Offline Liquor clean-install acceptance, demo sample isolation, Cloud browser E2E). Cloud Authentication PostgreSQL run `52251940653` SUCCESS on PostgreSQL 15/16/17 (Liquor schema test 021, Cloud browser return tests and real PostgreSQL lifecycle API test).
- Latest added concurrent Counter Return race test: run `52253425627` failed only on a stale final stock expectation (`4.000` instead of the correct `5.000` after the additional successful return). The expectation was corrected in HEAD `8fb63c4`; rerun `52253869239` is in progress. Latest Windows Electron run `52253869224` is pending; prior feature build `52251940658` succeeded.
- Migration `docs/sql/032_liquor_counter_sale_returns.sql` is source-controlled but NOT applied to live Supabase. No production deployment, production transaction write, destructive DB action or secret change was performed.
- Remaining gates: finish the latest CI matrix; add explicit Cloud role-specific rate-override and multiple shift/godown regression coverage; confirm actual Maharashtra licence/excise/tax/receipt requirements from source documents or qualified review. Do not invent statutory rates. Do not claim production-certified/100% complete before these gates close.
- Older status/failure notes below are chronological history; this block is the current source of truth.



## Liquor Shop progress batch — 2026-12-28

- Hardened the shared Liquor Cloud API date validator across purchase receipts, rate-card effective dates, counter sales, wholesale invoices, returns, stock events, daily closing and report ranges. Impossible dates such as 2026-02-30 are now rejected rather than being normalized by JavaScript Date parsing.
- Added API-level regression tests for impossible dates, malformed formats, valid dates and leap days.
- This is an incremental change awaiting CI; do not mark complete until Cloud Frontend Validation and Electron workflows finish successfully. Existing local full Liquor E2E covers stock, purchase, wholesale, counter sale, return, close/reopen, all 19 reports, desktop/mobile navigation and business-mode isolation. Dedicated Cloud PostgreSQL end-to-end coverage remains a subsequent batch.
- No production data, secrets, deployment or destructive database operations changed.


## Verified implementation continuation — 2026-12-28 (Liquor Shop)

- Canonical repository remains `devrupeshgadkhe/Repo_billingOnHands`, branch `main`; starting HEAD for this batch: `f2b8689cef88d1c1c7f398bf046f05397428fa0b` (automated release version commit `f2b8689`, v1.1.355).
- Rechecked the current Liquor Shop Cloud implementation rather than relying on the older 2026-12-03 migration note: Cloud UI routes are present for purchase inward, rate cards, wholesale sales, counter sales, stock events, formal sale/purchase returns, daily closing/reversal and reports. Configurable tax rules are stored per shop; sale tax is calculated server-side and immutable sale/purchase tax snapshots are used for returns/reporting.
- Rechecked local acceptance runner `scripts/verify-liquor-shop-e2e.ts`: it exercises clean liquor setup, product identity/barcodes, mixed case/loose-bottle inward, landed cost/TCS handling, duplicate supplier invoice rejection, rate-card resolution and override authorization, payment, counter oversell prevention, counter sale, breakage, stock preview, physical variance, close lock/reversal, 19 report exports, mobile layout and non-liquor isolation.
- Current Cloud Frontend Validation run `52243853253` on `a4206264c4dab0991888cd6f38ea7b761d246563` succeeded, including TypeScript, Liquor purchase-tax tests, Cloud API tests, production builds, Vercel and Cloud bundles, and Cloud browser E2E. Electron run `52243853213` was still packaging the Windows installer at the time of this update; do not call it passed until completed.
- Identified and fixed a real shared tax-engine validation gap in this batch: date validation previously checked only the YYYY-MM-DD shape and could accept impossible dates such as 2026-02-30. The engine now validates a real calendar date, with invalid-date and leap-day regression tests.
- Important remaining release gate: Cloud has no dedicated browser-driven end-to-end scenario that posts a full liquor purchase → wholesale/counter sale → return → daily close → report using an isolated PostgreSQL test tenant. The existing local E2E and Cloud API/unit/integration-safe suites are not equivalent to that Cloud workflow. Production Maharashtra licence/excise/tax compliance settings also require owner/domain-professional confirmation; no statutory rule should be invented or enabled by assumption.
- No production deployment, production transaction write, secret change, or destructive database operation was performed in this batch. Continue only on `main`; verify every new commit with Cloud Frontend Validation, PostgreSQL schema/integration validation where applicable, and Electron CI.
## 2026-12-28 — Cloud Smart Scan: implementation + CI verification

**Implementation commits:** `8fbad272d69b28f7c3b53e6d3fce9f5f07f39638`, `67c9d782c937e8481d3fdf8f4faae2631ea1cef2`, `55e007d8aa5a42007d52af8ba8961fc0fa19b1b5`, `0865028538bd6093cb9c2fb0a3c60bdbc2de7076`. Follow-up E2E spec commit: `5271b31e7eeffaf6855397274171d0dc2dfe3b81`; extra scanner test commit: `16a19fbbab193d02beba595dc0d678d1e30b0c41`.

### Cloud Smart Scan now implemented in standard Sales & Purchase editor
- Reuses the existing Offline `InvoiceUploadModal` for file/camera selection, extraction, review and confirm-to-draft handoff.
- Cloud scan status + parse APIs are tenant/shop scoped and require existing `sales.create` or `purchase.create` capability.
- Server-only Gemini parsing uses the repository's existing scanner schema/model order and unchanged `GEMINI_API_KEY` environment variable. The key is never sent to the browser, moved or logged.
- JPG, PNG, WEBP and PDF are accepted; file/base64/name are validated; the 4 MB JSON parser allowance is restricted to the scan route.
- Extracted invoice number/date, matched party and matched product lines (quantity/rate/discount/GST) populate the existing Cloud draft. Unmatched party/product remains for manual selection. No invoice is auto-posted.
- Quota status controls Smart Scan visibility; unavailable/invalid/quota-exhausted service hides the button.
- Wine Shop's dedicated scan and purchase tax snapshot flow remains separate and unchanged.

### Verification
- Cloud Frontend Validation run `52241648774` on commit `0865028538bd6093cb9c2fb0a3c60bdbc2de7076`: **SUCCESS**. TypeScript, Cloud API unit tests (including scanner validation), local/cloud production builds, Vercel bundle, dedicated Cloud API bundle and existing browser E2E suite all passed.
- PostgreSQL Integration run `52241648883`: PostgreSQL 15 and 17 jobs **SUCCESS**. PostgreSQL 16 completed schema/RLS/sync/build steps successfully but its Chromium install was cancelled, so that matrix job's browser section did not complete.
- Electron run `52241648703`: **CANCELLED**, not a failure and not a verified Electron pass.
- Added a dedicated browser spec `tests/e2e/cloud/invoices-scan.spec.ts` for PDF → scan → review → draft population and asserting no auto-post. This spec is on main but was added after the successful Cloud Frontend run; it has not yet been confirmed by CI. Re-run a workflow that includes it before claiming its E2E pass.
- No production database transaction, customer data write, production deployment or manual promotion was performed.

### Remaining feature parity
- Cloud currently leaves unmatched supplier/product for manual selection; Offline post-review auto-registration is not yet mirrored. Implement via existing Cloud party/catalog APIs and permissions only after the user's review.
- Validate all business modes and restaurant item-role/stock behavior against Offline.
- Digital Munimji Cloud API/drawer remains outstanding. Reuse `munimjiPool.ts` command/intent/enrichment logic; no new prompt, command, calculations or action vocabulary. Cloud context adapter and server-side authorization/action mapping are required before enabling it.

## 2026-12-28 — Cloud Smart Scan implementation batch (latest code; CI re-run required)

**Source commits:** `8fbad272d69b28f7c3b53e6d3fce9f5f07f39638`, import correction `67c9d782c937e8481d3fdf8f4faae2631ea1cef2`, and TypeScript callback correction `55e007d8aa5a42007d52af8ba8961fc0fa19b1b5` on `main`.

### Implemented
- Added tenant/shop-authorized Cloud invoice scan status and parse endpoints. Both require the existing `sales.create` or `purchase.create` capability for the selected document type.
- Added server-side Gemini image/PDF parsing using the existing repository scanner schema/model order and `GEMINI_API_KEY` environment variable. No key material is moved, logged, bundled or returned to the browser.
- Added isolated 4 MB JSON allowance for the scan endpoint; JPG, PNG, WEBP and PDF are supported with base64/file-name validation.
- Cloud Sales & Purchase Invoices reuse the existing Offline `InvoiceUploadModal` for camera/file selection, extraction, human review and confirm-to-populate behavior.
- Scan results populate invoice number/date, matching party, and matched product lines/quantity/rate/discount/GST in the Cloud invoice editor. Unmatched party/product remains for manual selection. OCR never posts an invoice; user must explicitly post using the existing invoice form.
- Scan button is shown only when the authorized Cloud quota probe reports availability; scan quota/auth failures hide it.
- Added `cloudInvoiceScanner.test.ts` for input validation. Wine Shop-specific scan/tax snapshot route remains untouched.

### Remaining parity work — feature is NOT complete
- Offline's post-review auto-registration of new supplier/product records is not yet mirrored; Cloud currently leaves unmatched records for manual selection. Complete only through existing Cloud party/catalog APIs and their permissions after review.
- Verify all business modes, restaurant item-role/stock behavior, and complete field mapping against Offline fixtures.
- Add route-level authorization, quota visibility, and browser E2E tests for JPG/PDF → review → populate; no real transaction writes in tests.
- Digital Munimji Cloud API/drawer is still outstanding. Reuse `munimjiPool.ts` command/intent/enrichment behavior; do not invent prompt, command, calculations or action vocabulary. Cloud data adapter and server-side permission enforcement remain prerequisites.

### Verification
- Initial Cloud Frontend Validation run `52241295650` failed TypeScript at `CloudInvoices.tsx` in the scan-to-party matching callback. Corrected in commit `55e007d8aa5a42007d52af8ba8961fc0fa19b1b5`.
- No CI run for the corrected commit was returned by the workflow lookup at the time of this note. Do not report CI success until a fresh run passes.
- Windows Electron run `52241295636` was still in progress for the earlier scan batch; recheck it.
- No production deployment/promotion and no production database writes were performed.

# Current task — 2026-12-28: Cloud Liquor Purchase Tax + Purchase Return Tax Reversal

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only.
**Latest source/test commit:** `0907bd2547e5f903967cac5cf4f3dd0311e95e80`.
**Priority:** complete Cloud Liquor Purchase tax + Purchase Return reversal; maintain all context files and continue implementation without re-planning.

## Implemented
- Server-side purchase tax calculator validates enabled, purchase-scoped, product-applicable and effective-date rules. Server calculates tax; client tax amounts are never trusted. Offline-compatible rate overrides are validated.
- Protected `GET /liquor/purchase-tax-rules` requires `liquor.purchase.manage`, returns enabled purchase rules only; viewer-denial test verifies no settings read.
- Cloud Purchase Inward supports per-line tax selection, rate override and ITC/recoverability.
- Smart Scan preselects only one unique active GST rule matching OCR rate, matched product type and invoice date; ambiguous/unmatched rates remain manual review; scan remains draft-only.
- Immutable per-line snapshots stored in `liquor_purchase_lines.tax_snapshot`; receipt totals separately store line, embedded, separately collected, TCS and non-creditable tax.
- Separately collected tax is included in supplier payable; non-creditable non-inclusive tax is included in landed cost; embedded tax is not added twice.
- Purchase Return prorates original immutable tax snapshots by returned quantity; supplier credit reverses original separately-collected tax; embedded tax remains in original price; full prorated snapshot saved on return line; no current rule recalculation.
- Tax Components report includes purchase line tax and negative purchase-return components; purchase summary exposes new tax totals.
- Migration `docs/sql/031_liquor_purchase_tax_snapshots.sql`, SQL test `docs/sql/tests/020_liquor_purchase_tax_snapshots.sql`, PostgreSQL CI wiring added.
- Mixed-component partial-return unit test covers GST, embedded excise, non-creditable VAT and TCS.
- Playwright E2E covers Cloud Purchase Inward saved-rule selection and partial Purchase Return. Stable selectors use Supplier 0, Stock Location 1, Product 2, Rate Basis 3.

## Supabase schema
- Project `eopbuxayflecxeusvhyi`: additive migration `liquor_purchase_tax_snapshots` applied and registered as `031_liquor_purchase_tax_snapshots.sql`.
- Live schema check and SQL test 020 passed.
- No customer transactions, stock, party ledger, tax settings, credentials or secrets changed.

## CI / deployment
- Cloud Frontend Validation `52238703149` on source `0907bd2`: **SUCCESS** — TypeScript, Liquor tax unit tests, Cloud API tests, production builds, Vercel/Cloud API bundles and all **10 browser E2E tests passed**, including new Purchase Inward + partial Purchase Return tax workflow.
- PostgreSQL Integration `52237150196` on source `32f70bb`: **SUCCESS** on PG15/16/17. PostgreSQL run `52237536605` on source `5e6b94e`: **SUCCESS** on PG15/16/17. Both included migration runner, SQL test 020, RLS/tenant isolation, browser workflows, sync E2E and auth integration.
- Latest Windows Electron run `52238703102`: **PENDING**. Prior Electron run `52238297208` on previous test source `c65b583` remained at Windows installer packaging; do not claim SQLite smoke test/release until latest run completes.
- Vercel exact-source lookup for `0907bd2` returned zero deployments. Production alias remains older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; latest purchase/return code is not confirmed deployed. No manual deployment/promotion.
- No actual purchase/return transaction posted. Read-only Supabase search found no tenant with test/e2e in name or slug; live reconciliation needs a designated test tenant. Never use customer books.

## Next actions
1. Verify Windows Electron run `52238703102`, including SQLite persistence and smoke test.
2. Recheck exact-SHA Vercel deployment when build rate limit clears; no manual promotion.
3. Perform purchase + partial return reconciliation only in a designated test tenant; verify supplier ledger, stock, landed cost, snapshot and tax report.
4. Continue remaining Liquor parity gaps after verification.

Preserve Developer/Owner auth, tenant/shop authorization, every business mode, Offline/Electron JSON behavior, customer data and Gemini key location/format. No destructive changes or customer test transactions.


## 2026-12-28 — Binding implementation rule: Offline AI feature parity

The user explicitly requires that Digital Munimji and Smart Scan reuse the existing, working Offline App logic. Do not invent new business rules, command meanings, response behavior, extraction fields, matching behavior, or review steps. Treat Offline implementation as the source of truth and adapt only the transport, persistence, authorization, and runtime boundary needed for Cloud.

### Offline source-of-truth files audited on main
- Smart Scan UI/review/extraction client: `src/components/InvoiceUploadModal.tsx`.
- Standard sales/purchase invoice integration: `src/components/InvoicingView.tsx`.
- Wine Shop purchase scan integration: `src/components/liquor/LiquorPurchasesView.tsx`.
- Existing scanner specification: `AI_INVOICE_SCANNER_MASTER_PROMPT.txt` and `AI_OCR_PURCHASE_BILL_MODEL_GUIDE.txt`.
- Digital Munimji drawer, Marathi/Hindi/English, speech, camera, chat, display cards and editor callbacks: `src/components/MunimjiDrawer.tsx`.
- Existing command processing, database-context construction, response enrichment, voice processing and action vocabulary: `src/server/munimjiPool.ts`.
- Existing frontend service contract: `src/services/munimjiClient.ts`.
- Existing Offline integration and action application: `src/App.tsx` (including `handleApplyMunimjiBill` and `MunimjiDrawer` callbacks).

### Cloud state observed during this audit
- Cloud entry is `src/cloud/CloudApp.tsx`; Cloud document flows include `src/cloud/CloudInvoices.tsx` and `src/cloud/CloudOperations.tsx`.
- Cloud API router registration is in `src/server/cloud/cloudServer.ts`. It currently registers business routers but no Digital Munimji router.
- Existing Cloud Smart Scan is a Wine/Liquor Shop purchase-specific path: `src/server/cloud/liquorInvoiceScanner.ts` and `src/server/cloud/liquorRoutes.ts` route `POST /tenants/:tenantId/shops/:shopId/liquor/purchases/scan`. This is not proof of full Offline Smart Scan parity across all business modes and sales/purchase flows.
- Cloud must preserve the Offline flow: photo/PDF → extraction → review → populate the correct entry editor. Never auto-post a scan or let OCR mutate stock, ledger, or transactions.
- Cloud authorization and reads/writes must remain tenant/shop scoped and use existing capability checks. The Cloud adapter must not import local filesystem-backed state or local-only side effects.
- The local Munimji pool has desktop/server key-pool and filesystem behavior. Do not directly expose it to the browser or reuse its local file/key fallback path in Cloud. Reuse the existing command engine and behavior through a safe shared/pure boundary or a Cloud adapter that preserves the same engine semantics. Keep the Gemini key in its existing configured location/format; never print, move, bundle, or expose key material.
- Preserve existing role/permission checks; actions suggested by Munimji must be authorized by the Cloud API and must retain the Offline confirmation/review semantics. Read-only answers and navigation must not be turned into mutations.
- Digital Munimji must retain the Offline Marathi/Hindi/English command behavior, voice input/output, chat history behavior, cards, and bill-to-editor handoff wherever supported by browser capabilities. Cloud must degrade gracefully when a browser/device capability is unavailable without changing the business command logic.

### Next implementation sequence (source-parity first)
1. Build a source-to-Cloud parity map from the Offline files above: every command intent/action, data dependency, card, callback, and Smart Scan field/review step. Do not create new intents or tax/business rules.
2. Extract/reuse the existing Munimji command logic behind a transport-independent boundary; supply only tenant/shop-authorized Cloud data and enforce action capabilities server-side. Keep Gemini credentials server-only and preserve the current key configuration.
3. Extend Smart Scan Cloud support from the existing Wine Shop-only endpoint to the same Offline sales/purchase invoice flows and business modes, reusing the existing `InvoiceUploadModal` review/population behavior and the established scanner prompt/schema. Retain existing Wine Shop tax snapshot logic where it applies; do not replace it with generic tax calculations.
4. Wire the Cloud drawer and editor/navigation callbacks to the existing Cloud screens, with the same permission visibility rules as the Cloud employee role. Do not modify Developer Login, Developer Owner Creation, Owner Login, Cloud Authentication/Enrollment.
5. Add parity tests using Offline fixtures as expected outputs: command/intent/action equivalence, Marathi/Hindi/English, voice fallback, cards/navigation, tenant isolation, denied actions, image/PDF extraction, field preservation, review-only/no-auto-post, and business-mode coverage.
6. Run TypeScript, unit/API tests, browser E2E and relevant PG integration; only then report implemented status. Keep these five context files updated after each verified batch.

**Audit status:** This entry records the user's binding requirement and the source files/current Cloud gap only. It does not claim the remaining Cloud parity implementation is complete or that new tests have passed.

## 2026-12-28 — Cloud Smart Scan follow-through

- Cloud Smart Scan continues to reuse the existing Offline `InvoiceUploadModal` review workflow and server-side Gemini scanner. The reviewer must confirm extracted details before the Cloud invoice draft is populated; the invoice is never auto-posted.
- After review confirmation, Cloud now matches supplier/customer by GSTIN or name and, for users with management access, registers a missing party through the tenant/shop-scoped Cloud Party API. It similarly registers missing scanned catalog items through the Cloud Catalog API, preserving extracted HSN, unit, purchase rate, GST rate and stock-tracking choice. These writes happen only after human review and remain separate from invoice posting.
- Users without management capability are not granted elevated access by Smart Scan; unmatched parties/products remain for manual selection. Cloud API capability checks remain authoritative.
- Added E2E coverage for PDF scan → review → new party/item registration → populated invoice draft → no invoice POST. Cloud Frontend Validation run 52243853253 on commit a4206264c4dab0991888cd6f38ea7b761d246563 passed TypeScript, unit/integration-safe tests, local/cloud builds, Vercel and Cloud API bundles, and all 11 browser E2E tests.
- The preceding Cloud Frontend Validation run 52243603389 on 45b70489c9d0200598ef327b33186a1c6225edc6 also passed. Electron run 52243603462 was still building its Windows executable when this note was written; the newer Electron run for a4206264c4dab0991888cd6f38ea7b761d246563 was queued.
- Digital Munimji Cloud is **not implemented**. The existing Offline engine remains in the local server path and depends on local DatabaseState/CRUD persistence. Do not expose local JSON CRUD to Cloud. Next work must reuse `processMunimjiCommand`, build a tenant/shop-authorized live Cloud data adapter, and map actions only to existing capability-checked Cloud APIs; preserve the current Gemini key location and never expose key material.

## Liquor Shop audit + implementation batch — 2026-12-28

- Re-audited the live main source, Cloud Liquor UI, API routes, tax engines/settings, migrations, local acceptance runner and current Actions. The Cloud UI already exposes Purchase Inward, Rate Cards, Wholesale Sales, Counter Sales, Stock Events, formal Returns, Daily Closing and Reports; the older 2026-12-03 tracking section was stale and is superseded by the updated LIQUOR_SHOP_REQUIREMENTS.md.
- Latest baseline before this batch: 040a688254bdab813a4433f5e8e706010dbc71c7 (v1.1.357). Previous Liquor date-validation commit 5a909e3c718661b018f55e9b97367413e214980f is verified by Cloud Frontend run 52246818374, Windows Electron run 52246818352, and Cloud Authentication PostgreSQL run 52246818351: all SUCCESS.
- New audit finding fixed in this batch: two remaining tax-date parsers used Date.parse() only, which can normalize impossible dates (for example 2026-02-30) rather than reject them. liquorPurchaseTax.ts now verifies exact calendar round-trip; liquorTaxSettingsRoutes.ts applies the same strict validation to effective-from/effective-to dates.
- Added regression tests for impossible purchase tax dates, impossible tax-rule effective dates and valid leap days. This closes the remaining direct tax-engine/settings date-validation inconsistency; it does not invent or change any tax rate.
- Verified Cloud PostgreSQL end-to-end coverage already exists in src/server/cloud/authPostgres.integration.test.ts and is executed by cloud-auth-integration.yml on PostgreSQL 15/16/17. It covers Liquor product create/replay, purchase inward and stock, rate-card create/replay, counter sale, wholesale sale and party ledger, stock event, daily close/reversal/re-close, report totals, formal wholesale sale return, purchase return, return caps, returned stock and party-ledger reversal. Do not repeat this as a missing feature. (2) Formal sale-return source discovery currently supports posted wholesale invoices; aggregate counter-sale records are not formal return sources. This must remain a deliberate product/compliance decision because an aggregate shift sale is not an individual customer receipt. (3) The existing PostgreSQL scenario reconciles base purchase/sales/returns/stock/ledger/report totals, but did not yet verify a configured sale-tax snapshot flowing into the tax register or simultaneous counter-sale stock contention; this batch adds those two integration assertions. (4) Actual Maharashtra licence class, excise registers, tax treatment, invoice/receipt obligations and retention still require source documents and qualified compliance review; do not guess rates or registers.
- Local Liquor acceptance runner scripts/verify-liquor-shop-e2e.ts remains the existing Offline full clean-install suite, including stock, purchases, rate cards, sales, returns, close/reversal, 19 report exports, mobile layout and non-liquor isolation; it is not a substitute for Cloud PostgreSQL workflow validation.
- No production data, secrets, destructive schema change, production deployment or customer transaction was touched. Continue only on main; update all six continuity/requirements documents after each verified batch.
- Verification for this new batch is PENDING until the CI workflows triggered by its commit complete. Do not report this batch as passed before then.

## Liquor audit correction + PostgreSQL verification extension — 2026-12-28

- Corrected an earlier audit note: a full Cloud Liquor PostgreSQL lifecycle test already exists in src/server/cloud/authPostgres.integration.test.ts; cloud-auth-integration.yml runs it on PostgreSQL 15, 16 and 17. The test covers purchase inward, rate cards, counter and wholesale sales, stock movement, daily close/reversal/re-close, report reconciliation, formal wholesale sale return, purchase return, return quantity cap, stock and party ledger.
- The strict purchase-tax and tax-settings calendar-date batch is on commit 7fc1c9f176c470d09da9a57f8ecc7b3cf0b60bc9. Cloud Frontend run 52248782761: SUCCESS. Cloud Authentication PostgreSQL run 52248782620: SUCCESS on PostgreSQL 15, 16 and 17. Windows Electron run 52248782692 was still building the Windows executable at the time of this note; do not claim the full Windows batch passed until the run completes.
- Added an additional PostgreSQL integration scenario to verify configured sale-tax rule → counter-sale immutable tax snapshot → tax-register report amount, and two simultaneous counter sales against insufficient combined stock (exactly one must post; the other must receive 409 and stock must not go negative). This extension is pending CI on its own commit.
- The only identified product workflow gap from this audit is formal return eligibility for aggregated counter sales. The current source model intentionally uses wholesale invoice line IDs for formal sale returns; do not attach a shift aggregate to a fictitious customer receipt or invent legal receipt rules. Decide only against the Offline workflow and the actual licence/receipt requirement.
- No production data, secrets, destructive schema change or production deployment was touched. The new concurrency and tax assertions use synthetic integration fixtures only.

## Liquor daily-close transaction lock parity — 2026-12-28

- Cloud now enforces the Offline day-close rule for every posted Liquor transaction date: Purchase Inward, Counter Sales, Wholesale Sales, formal Returns and Stock Events acquire a shared PostgreSQL transaction advisory lock and reject a date with any finalized closing (HTTP 409).
- Daily Closing takes the matching exclusive advisory lock before computing/finalizing, so it waits for in-flight transactions and prevents new postings from racing past the close. Authorized close reversal takes the exclusive lock too; after reversal, the date can accept transactions again. Idempotency replays return their original response before the close check; date-locked new requests persist a deterministic 409 response.
- Expanded the PostgreSQL lifecycle test to prove a counter sale is rejected after close and that sale/purchase returns are accepted only after the close is reversed; re-close now happens after the returns so the closing includes them.
- This batch, together with Counter Sale Return parity, is pending Cloud Frontend, PostgreSQL 15/16/17, Windows Electron and Offline regression CI. Migration 032 remains unapplied to live Supabase; no deployment or production data mutation.

## Liquor return browser-test correction + acceptance wiring — 2026-12-28

- The first CI pass of commit 1bc0e951 found a real Playwright compatibility regression: the Cloud Return source selector now uses source_type:id keys, but the existing E2E mocks and selectors still supplied bare IDs and the old wholesale-only label. Updated mocks/selectors for wholesale_invoice, purchase_receipt and counter_sale; restored the explicit purchase-tax reversal message; added a Cloud UI E2E test for Counter Sale Return with UPI settlement. No tests were weakened or removed.
- Reordered Liquor SQL schema tests 018–021 ahead of cloud browser tests in cloud-auth-integration.yml so schema assertions still execute if a later browser test fails.
- Wired scripts/verify-liquor-shop-e2e.ts into cloud-frontend-validation.yml after Chromium installation. This brings the full Offline Liquor clean-install/acceptance workflow (including Counter Sale Return and close/reversal checks) into CI.
- PostgreSQL Schema Draft Validation run 52251100815 passed PostgreSQL 15/16/17. The first Cloud Authentication integration run 52251100633 failed only at the existing Cloud browser return tests because of the selector mismatch; subsequent Liquor schema steps and the full API integration test were skipped by workflow order. The fix and reordered steps are now pending a fresh CI run. Windows Electron run 52251100647 was still building at the time of this note.
- Keep migration 032 source-controlled only; do not apply to live Supabase or deploy until explicit approval. No production data was changed.

## Offline Liquor acceptance RBAC harness fix — 2026-12-28

- The first run of the newly wired Offline Liquor acceptance runner reached the existing RBAC setup but failed while creating staff1: the script's direct POST /api/users omitted the admin Bearer token. Fixed the test harness to pass adminLogin.token in Authorization. The RBAC assertions remain unchanged; no authentication checks were bypassed.
- Commit d395a86ed98f056f253bd106894a8f3637a82a90: Cloud Authentication PostgreSQL Integration run 52251940653 SUCCESS on PostgreSQL 15/16/17. In every matrix job, Liquor schema test 021 and the real PostgreSQL API lifecycle integration test passed; the Cloud return browser tests (including counter-return UPI UI) also passed.
- Cloud Frontend run 52251940654 failed only at Offline Liquor Shop full clean-install acceptance because of the missing test-harness token; the subsequent Cloud browser step was skipped. The token fix is pending fresh CI. Windows Electron run 52251940658 was still building at the time of this note.
- No test was weakened or skipped intentionally; the next run must pass the full Offline Liquor acceptance, Cloud browser tests and Windows Electron before claiming the batch green.

## Offline Liquor demo-isolation harness authentication fix — 2026-12-28

- After fixing staff1 setup authorization, the full Offline Liquor clean-install workflow passed all core scenarios: SKU isolation, supplier purchase, RBAC rate override, wholesale/counter sales, negative-stock protection, breakage, daily close/day lock/reopen, all 19 reports/CSV exports and 16-view desktop/mobile navigation. The runner then failed in its separate demo sample-isolation check because it read /api/db without a local session token.
- Fixed the sample-isolation harness to login as the demo admin, send Authorization: Bearer, and assert the database endpoint returns 200 before inspecting businessType/items/liquorShop sample collections. No auth middleware or test assertion was removed.
- This follow-up is pending Cloud Frontend CI. The Cloud Auth PostgreSQL matrix for commit d395a86 passed PostgreSQL 15/16/17, including migration test 021, Cloud return browser tests and the full real-PostgreSQL API integration. Windows Electron for d395a86 was still building at the time of this note.

## Concurrent counter-return race regression — 2026-12-28

- Expanded the real PostgreSQL lifecycle test to issue two simultaneous one-bottle returns against the same original counter receipt after only one bottle remained. Required result: exactly one HTTP 201 and one HTTP 409, one stock restoration only, no customer party-ledger entry, and no return quantity beyond the original two bottles.
- The same test now reconciles both return documents, the combined -10.00 tax reversal and zero net sales revenue, then verifies the existing concurrent counter-sale stock contention from the resulting stock balance.
- Previous verification: Cloud Authentication PostgreSQL Integration run 52251940653 SUCCESS on PostgreSQL 15/16/17, including schema test 021 and the real API lifecycle test before this additional race assertion. Cloud Frontend run 52252861474 SUCCESS, including the full Offline Liquor acceptance and Cloud browser E2E. Windows Electron run 52251940658 SUCCESS; newer Windows run 52252860906 was pending.
- This additional simultaneous-return assertion is pending a fresh PostgreSQL 15/16/17 integration run. Do not mark the final batch fully green until it passes.

## Concurrent counter-return stock expectation correction — 2026-12-28

- The new PostgreSQL race assertions themselves passed: two concurrent one-bottle returns against the final one-bottle balance produced exactly one 201 and one 409, restored stock only once, created no party-ledger row, and reconciled two returns with -10.00 tax and zero net revenue. The subsequent concurrent counter-sale race also produced exactly one 201 and one 409.
- CI then failed on one stale final-stock expectation: after adding the second successful return, the correct starting balance for the two concurrent six-bottle sales is 11.000, so the final balance is 5.000, not the old 4.000. Updated only that assertion; no application logic or test was weakened.
- Cloud Frontend run 52253425615 SUCCESS, including Offline Liquor acceptance and Cloud browser E2E. Cloud Auth PostgreSQL run 52253425627 failed on the stale 4.000 assertion in PostgreSQL 15/16/17 after all preceding schema/browser/API assertions passed. The corrected 5.000 expectation is pending a fresh PostgreSQL matrix.
