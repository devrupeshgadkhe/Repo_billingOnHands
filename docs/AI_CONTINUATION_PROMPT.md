# CONTINUE BILLING ON HANDS — AUTHORITATIVE SESSION PROMPT (2026-12-29)

Work directly as implementation co-editor. First read `docs/AI_HANDOFF.md`, `docs/AI_WORK_LOG.md`, and `docs/LIQUOR_CLOUD_OFFLINE_PARITY.md`; then refresh the live `main` HEAD, inspect latest commits and GitHub Actions. Continue without re-planning or asking the user to repeat known requirements.

**Only repo/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`. Never use the scratch repo. Make safe, related, end-to-end implementation batches directly on main using expected-SHA non-force updates. Preserve all existing behavior and tests.

**Current checkpoint:** HEAD at last context refresh `7a17e2db6f2651716955358fe98e9de814ced9f7`. Latest implementation `7a17e2db6f2651716955358fe98e9de814ced9f7` adds Rate Card **Use as template**. It creates a separate editable draft from an existing card; original remains unchanged. Cloud Frontend CI `52464179760` passed. Deactivation feature commit `bd3f56978abee605b011b3a5d1ef8876938c5d19`: frontend `52463815512` passed; PG15/16 passed, PG17 still running; Electron `52463815586` still running. Template Electron `52464179829` queued. Vercel Preview for latest commit not found. Poll before reporting green.

**Active scope:** Wine/Liquor Shop Cloud↔Offline parity only. Next priorities: Rate Card template tests + audited history; standalone Purchase Expenses & TCS; bill edit/cancel/reversal; stock/godown/adjustments; ledgers; 19 reports/exports; daily closing; Smart Scan E2E; Munimji; responsive tests. Keep Sales and Purchases separate. Smart Scan must never auto-post. Munimji read-only except whitelisted navigation.

**Safety gates:** no production DB/customer data writes, migrations, secrets, destructive actions, Production deploy/promotion or rollback without explicit approval. Do not weaken/skip tests or invent excise/tax/legal rules. Never call a batch verified until its relevant CI workflows finish. No unsupported production-ready claims.

After every batch update `docs/AI_HANDOFF.md`, `docs/AI_WORK_LOG.md`, `docs/AI_CONTINUATION_PROMPT.md`, and relevant task/testing docs with exact SHA, run IDs, test outcomes, failures, deployment identity, remaining work and next task. Keep older chronological history but make the newest block authoritative.

---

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

## Authoritative current status — 2026-12-28

- Canonical repository: `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Continue only on this repository; never use the scratch repo.
- Liquor Cloud supports formal Counter Sale Returns linked to original counter receipts/lines, cumulative return caps, immutable tax reversal, stock restoration, Cash/UPI/Bank refund mode, no fictitious party ledger, reporting, finalized-day write locks and advisory-locked Daily Close/reversal.
- Latest verified implementation CI on commit `8fb63c4fb52158a30b09ed0f3f8391038bcd251c`: Cloud Frontend run `52253869238` SUCCESS; Cloud Authentication PostgreSQL Integration run `52253869239` SUCCESS on PostgreSQL 15/16/17; Windows Electron build/smoke/release run `52253869224` SUCCESS.
- This batch adds Cloud API regression coverage: cashier cannot override a saved Liquor wholesale rate even when supplying a reason (must return 400 without invoice or stock mutation); owner can continue with the saved rate. It also posts a NIGHT-shift counter sale from a second godown and verifies its stock movement is attributed to that godown. These new assertions are awaiting CI.
- Migration `docs/sql/032_liquor_counter_sale_returns.sql` is source-controlled but NOT applied to live Supabase. No production deployment, production transaction write, destructive DB action or secret change was performed.
- Remaining external gate: actual Maharashtra liquor licence class, excise registers, applicable tax rates/treatment, invoice/receipt obligations and retention rules need source documents and qualified compliance confirmation. Do not invent statutory rates or claim legal certification. Technical gate after this batch: latest CI green; then inspect any newly exposed failure.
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
# Latest continuation — 2026-12-28: Cloud Liquor Purchase Smart Scan first pass

**Canonical repo:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Latest implementation HEAD before this documentation update: `32b62f4f46ec91a6a1e40da2b685f9fb6f882281`. Application version: `1.1.339`. Do not use the scratch repository.

## Completed in this batch

- Added `src/server/cloud/liquorInvoiceScanner.ts` and tests. Cloud parsing accepts JPG, PNG, WEBP and PDF with a 2.6 MB file limit, validates extracted lines, rejects impossible discounts/quantities/rates, and recomputes totals from line facts.
- Added authenticated route `POST /api/v2/tenants/:tenantId/shops/:shopId/liquor/purchases/scan`. It checks active Wine/Liquor Shop context and `liquor.purchase.manage` permission before calling Gemini. It does not write purchase, stock, ledger or audit transaction rows.
- Cloud uses only server-side `GEMINI_API_KEY`; no browser key, local bundled fallback, or secret was copied into the repository. The scan response is marked `reviewRequired: true` and `posted: false`.
- Reused `InvoiceUploadModal` for Cloud with CSRF token and credentialed fetch, a Cloud-specific file size cap, and truthful review copy. Cloud does not auto-create suppliers/products and does not auto-post.
- Purchase review maps exact/near-exact product names to existing shop products where possible; unmatched products remain for manual selection. Supplier invoice number is saved as supplier reference, not as the internal receipt number. OCR supplier metadata is retained in purchase notes.
- OCR-extracted discount is carried into the Cloud purchase draft. Detected line GST rates and totals are shown to the operator; Cloud currently warns that line-level purchase tax rule mapping is manual/not yet implemented. VAT, excise and TCS still require manual review. No OCR value silently posts to stock or ledger.
- Camera capture now respects the same Cloud file-size limit.

## Verification at handoff

- Cloud Frontend Validation run `52230998095` on implementation commit `32b62f4f46ec91a6a1e40da2b685f9fb6f882281`: **SUCCESS** — TypeScript, Cloud API unit/integration-safe tests (including scanner validation and viewer authorization), production local/cloud builds, Vercel serverless bundle, dedicated Cloud API bundle, and Cloud browser E2E all passed.
- Windows Electron workflow run `52230998086` for implementation commit `32b62f4` is **in progress** (Windows installer packaging/lockfile setup). Earlier Electron run `52230622417` on commit `695910e` has since completed **SUCCESS**. Do not claim the latest Electron workflow passed until `52230998086` completes.
- Vercel production deployment `dpl_HbhyiJUtF5iLM1FYnYzX6GXc9Um7` for commit `695910e` is **READY** and has the production aliases, including `billing-on-hands-cloud.vercel.app`. Latest implementation commit `32b62f4f46ec91a6a1e40da2b685f9fb6f882281` had no matching deployment at the last lookup; verify before claiming it is live.
- Runtime error/fatal log query for deployment `dpl_HbhyiJUtF5iLM1FYnYzX6GXc9Um7` over the last 30 minutes returned no records.
- Vercel project Production environment variable listing (decrypt disabled) did **not** include `GEMINI_API_KEY`. The Cloud scanner therefore returns a controlled 503 until the owner configures this secret in Vercel Production and redeploys. Do not request the key in chat or alter secrets without explicit approval.
- No production secret was changed, no customer transaction data was written, and no database migration was applied in this Smart Scan batch.

## Remaining work / next priorities

1. Configure `GEMINI_API_KEY` in Vercel Production (owner action; keep the value out of chat), then verify the latest deployment and run a test-tenant bill scan.
2. Implement exact configured purchase-tax rule matching, immutable line-level purchase tax snapshots, receipt tax totals, and proportional tax reversal on purchase returns. Do not silently apply OCR rates; match only active rules that apply to purchase and the product/date.
3. Add end-to-end Smart Scan tests for PDF/image, discount preservation, supplier/product matching, tax review, and the no-auto-post boundary.
4. Continue Cloud Liquor tax evidence/Form 127, counter returns, daily close tax breakdown, invoice print tax breakdown, and Offline/Cloud parity.
5. Build tenant/shop-scoped Cloud AI Munimji APIs and role checks; do not reuse local DatabaseState/owner-admin services directly.

Preserve Developer Login, Developer Owner Creation, Owner Login, Cloud Authentication/Enrollment, tenant isolation, all business modes, existing workflows, and production data. No manual production promotion or destructive database changes without approval.

---

# Latest continuation — 2026-12-28: Cloud Liquor Purchase discount foundation

**Canonical repo:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Latest observed main HEAD: `48282b9616d5de543a124a612d686b9fc3ac1fa7` (automated v1.1.336 version bump). No scratch repository.

## Completed in this batch

- Cloud Liquor Purchase line input now accepts an optional absolute `discountAmount`; omitted values remain zero for backward compatibility.
- Server validates non-negative money and rejects a discount greater than the gross line amount. Posted line cost and receipt subtotal are calculated after discount; stock quantity is unchanged; landed cost is based on the discounted line cost plus eligible allocated charges.
- Purchase receipt response now includes gross subtotal, total discount, net subtotal and per-line gross/discount/net amounts.
- Added pure helper `src/server/cloud/liquorPurchaseMath.ts` with tests for ordinary discounts, zero/rounding, over-discount rejection, negative and non-finite inputs.
- Added additive migration `docs/sql/030_liquor_purchase_line_discounts.sql` adding `liquor_purchase_lines.discount_amount numeric(18,2) NOT NULL DEFAULT 0` with a non-negative constraint. Added SQL schema test `docs/sql/tests/019_liquor_purchase_line_discounts.sql` and wired it into `.github/workflows/cloud-auth-integration.yml`.
- Cloud Purchase Inward UI now displays a per-line discount field and submits it to the API.
- Applied additive Supabase migration `liquor_purchase_line_discounts` to project `eopbuxayflecxeusvhyi`. Registered `030_liquor_purchase_line_discounts.sql` in `boh_migrations.schema_migrations`. Direct production schema assertion passed. Existing rows receive default zero; no purchase receipts, stock, ledger or customer transaction data were written.

## Verification state — do not overstate

- Previous Windows Electron run `52222721392` is now **SUCCESS**: all 17 principal steps passed, including Windows installer, SQLite local-storage smoke test, release metadata and GitHub Release upload.
- Current Cloud Frontend Validation run `52228593147` on code SHA `1c7c991e`: still running; TypeScript, Developer session tests, Liquor purchase tax tests, Cloud API tests, production build, Vercel bundle, and dedicated Cloud API bundle had passed; Chromium install/browser E2E was in progress at last check.
- Current Cloud Authentication PostgreSQL Integration run `52228600747`: still running; PostgreSQL 16 matrix job remained in progress. The PostgreSQL 15/16/17 Schema Draft Validation run `52228600797` completed **SUCCESS**. A newer auth integration run `52228611452` was pending after workflow test wiring was updated; it must be checked for the explicit SQL test 019 result.
- Vercel production alias was verified READY on deployment `dpl_9ncy5VZT5KZkacpex8DXZfxLD6fW` for source `c8adf50e` (discount-aware API, pre-UI-field commit); the additive DB migration was already applied. Later UI/docs deployments were queued/building at last check. Refresh deployment status before claiming the latest main is live.

## Remaining Liquor work — do not mark module complete

1. Finish and verify the current Cloud Frontend, Cloud PostgreSQL integration, Windows Electron runs and the latest Vercel production deployment.
2. Cloud Smart Scan is not yet integrated. Existing offline Liquor Smart Scan already provides a good mapping reference in `src/components/liquor/LiquorPurchasesView.tsx`: supplier matching, item matching, case/bottle quantity mapping, discount preservation, exact enabled purchase GST rule matching by rate/product/date, and manual review warnings. Cloud must reuse the existing `InvoiceUploadModal` but send the document to a **Cloud-authenticated, tenant/shop-scoped** scanner API; the local `/api/ai/parse-invoice` endpoint is not a valid Cloud API route. Never auto-post a scan.
3. Extend Cloud purchase lines with exact configured purchase tax-rule selection and immutable line tax snapshots. Never trust OCR tax percentages or client tax amounts; server must validate rule enabled state, purchase scope, product category and effective date, and reject unmatched/ambiguous scanned tax rates until the user resolves them.
4. Continue tax evidence/Form 127, counter-sale formal returns, daily-close tax breakdown, print tax breakdown, and local/offline tax parity.
5. Continue all business-mode regressions; preserve Developer/Owner login, permissions, tenant/shop isolation and existing local workflows.

## Safety and operational constraints

- The user has authorized additive Liquor/Wine Shop migrations. No destructive schema/data changes, secrets changes, test customer transactions, or manual production deployment/promotion without separate approval.
- No customer transaction or stock/ledger data was written in this batch.
- Do not claim CI or production verification based on queued/running jobs or an older deployment.

---

# Billing On Hands — Continuation Rules

Before doing any work, read in this order:
1. `docs/CURRENT_ENVIRONMENT_STATUS.md` (canonical live environment and verification state).
2. The current top section of `docs/AI_HANDOFF.md`.
3. The newest dated entry in `docs/AI_WORK_LOG.md`.
4. The immediate pointer in `CURRENT_TASK.md`.
5. Relevant implementation, architecture, security, migration and test docs; then independently inspect live GitHub `main`, current commits, Actions and Vercel/Supabase state.

Work ONLY in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Never use the scratch repository. Do not create unnecessary branches or PRs. Search existing code, migrations, tests and history before changing anything; do not rebuild completed functionality. Quotations are complete—do not repeat them.

Make safe, substantial end-to-end progress. Preserve current local JSON/Electron behavior, SQLite opt-in, tenant isolation, RLS, accounting/stock invariants and all tests. Do not weaken/skip tests. Keep LAN loopback-only and automatic inbound live merge disabled until their security/invariant requirements are satisfied.

Production safety: no customer-data writes, destructive migrations, secret changes, production deploy/promotion or other irreversible operation without explicit approval. Never ask for or place passwords/tokens in chat or repository files. Secret key presence is not proof of correct value. A READY deployment is not proof of database readiness. Require `GET /health/ready` HTTP 200 and verified Cloud auth/tenant isolation before claiming Cloud production readiness.

After each real implementation batch:
- Run the relevant unit, integration, build, security and E2E checks; inspect exact workflow runs and logs.
- Update `docs/CURRENT_ENVIRONMENT_STATUS.md` when live environment facts change.
- Update `docs/AI_HANDOFF.md` with a concise current actionable handoff.
- Append a dated evidence-based entry to `docs/AI_WORK_LOG.md` (never rewrite history).
- Update relevant setup/runbook/architecture/roadmap/security/readiness docs in the same batch so no active document contradicts verified reality.
- Update `CURRENT_TASK.md` to point to the single highest-priority unfinished task.
- Record exact SHAs, workflow IDs, deployment IDs, tests, blockers and next action. Do not claim success without direct evidence.


## Current priority — 2026-12-27: Verify and complete Smart Scan restoration

The Liquor Shop Purchase Entry screen had become disconnected from the existing AI scanner. The Gemini backend, quota-status endpoint, InvoiceUploadModal, CameraScannerModal, ItemsScanModal and scanner specification documents still exist. Code commit 48dff15e6ac48c1a0d5589f6e8d660e82e41ed43 restores a quota-gated **Smart Scan** button in LiquorPurchasesView, reuses the existing review-first invoice scan flow, and maps supplier/invoice/date/product/case-bottle/rate/discount data into the editable draft. It does not auto-post. GST maps only to an exact enabled configured purchase rule; unresolved matches are flagged. First inspect CI runs 52104168107 (Cloud Frontend Validation) and 52104168169 (Windows Electron) and fix failures. Then verify the workflow with a real, non-production test invoice if available. General Sales/Purchase InvoicingView already had quota-gated Smart Scan; commit 5bee43fd8a998c45a886cd1d31fbf04b978d4f56 standardizes its button name. Next assess Smart Scan availability in Cloud Wine Shop Purchase Inward and other specialized Purchase screens so existing capabilities are consistently accessible without duplicating Gemini services. Never label it “AI Upload”. Do not change secrets, production DB, or deploy without explicit approval.

Keep the previously audited Wine Shop sales-tax parity task as the next separate accounting task after scanner restoration; do not confuse it with this Smart Scan work.


## Latest continuation priority — 2026-12-28: Cloud Liquor sales-tax integration completed; finish release and move to Smart Scan

- The previous 2026-12-27 priority to verify Smart Scan restoration is superseded for this continuation: local Liquor Purchase Entry already has a review-first Gemini Smart Scan, but Cloud Wine Shop Purchase Inward does not yet expose it.
- Cloud sales-tax implementation now exists in current main: server-authoritative configured rules on Counter and Wholesale Sale, immutable line snapshots, original-snapshot Wholesale Return tax reversal, and sales tax reporting. Supabase additive migration 029 is applied and recorded in both Supabase and repository migration history.
- Verify current Electron run 52222721392 (installer packaging/SQLite smoke/release pending at last check), then update docs and Vercel status.
- Next feature batch: Cloud Smart Scan. First add purchase line discount and per-line tax persistence so scanned values cannot be silently dropped. Reuse existing Gemini extraction/review components, but enforce Cloud session, tenant/shop scope, quota and permissions; scanned values remain drafts until explicit user posting.
- After that, design Cloud AI Munimji using tenant-scoped Cloud APIs and role capabilities. Never mount the local Munimji drawer/client directly into Cloud because it uses local DatabaseState.
- Remaining tax gaps: qualifying TCS declaration evidence, counter sale returns, daily-close tax summary, printed tax breakdown and local/offline multi-tax parity. Do not claim the full Liquor module complete until these and all business-mode regressions are verified.
- User explicitly authorized safe implementation and additive production schema migration for this Liquor batch; do not perform destructive data changes, customer test transactions, secret changes, or manual production deployment/promotion without separate approval.


## 2026-12-28 — Electron restore smoke-test correction

- Code/test commit: 449d1c2bd6ebe9bfc661c385fbb83c84635e6cb3 on `main` (`test(electron): verify returned restore safety snapshot`). Latest observed main after the Windows workflow's automatic version bump: e795fa97f1c404a592b4d9fa47dc1929837966fe.
- Previous Windows run 52230998086 failed only at the Electron smoke assertion in `scripts/electron-smoke-test.cjs`: actual backup JSON file count was 2, expected 1. The app's automatic backup system had already created a JSON snapshot; the restore router also creates and returns its own pre-restore safety snapshot. This was a brittle test assumption, not evidence that restore failed.
- Updated the smoke test to read the exact `safetyBackup.fileName` returned by `POST /api/db/restore`, validate the filename stays inside the app-data backup directory, and assert that snapshot contains the original pre-restore business and stock state. It no longer assumes there can be only one backup file.
- Cloud Frontend Validation run 52233067683 for commit 449d1c2: SUCCESS. Windows Electron run 52233067653: still IN PROGRESS at the last check; installer packaging was running and the Electron smoke step had not started. Do not claim Windows Electron success until this run completes.
- No application restore code, customer data, database schema, secrets, Gemini key, or production deployment was changed in this test-only correction. Preserve Gemini API key in its existing location/format; future multi-key support remains a separate requirement.


## 2026-12-28 — Cloud Liquor Purchase Tax + Purchase Return Tax Reversal (implementation in CI)

- User directed this as the immediate next task; implementation is on canonical `main` only.
- Added purchase tax helper/tests (`8c8ef9b`, `b570627`, corrected expectation `6338a59`), secure purchase-tax rules endpoint and server-side selection validation (`aaffd98`, `bab601e`), immutable line/receipt snapshots (`873ee99`), purchase-return tax proration from original snapshots (`ca2562b`), non-creditable tax in landed cost (`cb38c9e`), Cloud purchase tax controls/return summary (`4d626ca`, `e3f29ba`, `9f481be`), and tax report coverage (`e43e397`, `239878d`).
- Added migration `031_liquor_purchase_tax_snapshots.sql`, schema test `020_liquor_purchase_tax_snapshots.sql`, and CI wiring (`4a19f61`, `635528a`, `8635f33`).
- Supabase project `eopbuxayflecxeusvhyi`: migration `liquor_purchase_tax_snapshots` applied successfully; repository migration history entry `031_liquor_purchase_tax_snapshots.sql` registered. Read-only schema inspection confirmed all new columns/defaults/constraints. No customer transaction or stock/ledger rows were written.
- Latest observed main HEAD `239878dd6ff832d6e437ac9c23fa3df943e1f104`. Cloud Frontend Validation `52235147016` in progress at TypeScript validation; Cloud PostgreSQL Integration `52235146982` in progress; Windows Electron `52235146937` pending. Do not claim final verification until all three finish.
- Vercel production deployment for this HEAD not yet verified. No manual production promotion or secret change was performed.


## 2026-12-28 — Cloud Liquor Purchase Tax + Purchase Return Tax Reversal (latest handoff)

- Latest main source: `1745cebfd23642997693df99a49456e978ddf6f9`.
- Added saved-rule server calculation, purchase-manage protected tax-rule endpoint, Cloud line selectors/ITC flag, Smart Scan exact unique GST rule matching, immutable purchase line snapshots, receipt tax totals, non-creditable landed-cost treatment, original-snapshot proportional Purchase Return reversal, and purchase/return tax report components.
- Added helper tests for inclusive/separate tax, disabled/scope/product/effective-date rejection, duplicate selections, non-creditable tax, TCS and original-snapshot proration. Added viewer-denial test for the purchase tax rules endpoint.
- Supabase `eopbuxayflecxeusvhyi`: migration `liquor_purchase_tax_snapshots` applied; `031_liquor_purchase_tax_snapshots.sql` registered in `boh_migrations.schema_migrations`. Live schema test 020 passed. No customer transactions/stock/ledger/tax settings/secrets changed.
- Latest CI runs: Cloud Frontend `52235624596` QUEUED; PostgreSQL Integration `52235624615` QUEUED; Windows Electron `52235624601` PENDING. Older in-progress runs were superseded by later main commits and cancelled; do not count as passes.
- Production alias remains READY on older deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`; newer Vercel Git checks reported `build-rate-limit`. Do not claim latest Purchase Return/UI code is live; no manual deploy/promotion.
- Next: finish latest CI, verify Vercel after build limit clears, then test purchase + partial return only in an authorized test tenant and reconcile supplier ledger, stock, landed cost and tax report.


## 2026-12-28 — Liquor Purchase Tax + Purchase Return reversal handoff refresh

- Latest main HEAD `479510409b0d8c3090ca4a9ccd48f420e098e613`; latest implementation source `5164046ec3a9229e1784290648eca92c8244c568`.
- Purchase tax implementation mirrors Offline: per-line configured rule, operator rate override validated 0–1000%, ITC flag; server calculates tax from validated rule attributes. Smart Scan preselects only a unique exact active GST rule when product is matched; ambiguous/unmatched lines remain manual review.
- Purchase line snapshots, receipt totals, non-creditable landed-cost treatment, immutable snapshot-based proportional Purchase Return reversal, tax component reporting and daily purchase summary fields are implemented.
- Supabase migration `liquor_purchase_tax_snapshots` applied and repository history registered; live schema test 020 passed. No customer transaction/stock/ledger/tax-setting/secret writes.
- Cloud Frontend run `52236644914`: TypeScript, tax tests, Cloud API tests, production builds and server bundles passed; browser E2E in progress. The previous E2E failure on `5164046` was a missing mocked response for the new protected purchase-tax-rules GET; added it to `tests/e2e/cloud/returns.spec.ts` in `4795104`. Rerun PG integration on latest main is required.
- Latest Windows Electron run `52236644886` pending. Production alias remains on older READY deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc` (source `873ee994`); newer Vercel Git checks report `build-rate-limit`. Do not claim latest code is deployed.
- Next: complete latest browser E2E, rerun PostgreSQL 15/16/17 integration on latest main, verify Electron, recheck Vercel when rate limit clears, then perform a safe test-tenant purchase/partial-return reconciliation.


## 2026-12-28 — Latest CI verification after purchase tax report SQL correction

- Corrected the Tax Components report CTE column aliases in commit `32f70bb94a1492d851f00213c8a4c192bc1c1758` (`fix(liquor): alias purchase tax report CTE columns`). Previous run `52236867750` exposed the missing aliases as `column "component_code" does not exist`; the current code explicitly aliases the first UNION branch columns. This was a report SQL defect, not a schema/migration failure.
- Cloud Frontend Validation `52237150283`: **SUCCESS** — TypeScript, Liquor multi-component purchase tax tests, Cloud API unit tests, production local/cloud builds, server bundles, and Cloud browser E2E all passed.
- Cloud Authentication PostgreSQL Integration `52237150196`: PostgreSQL 15 **SUCCESS** and PostgreSQL 17 **SUCCESS**; PostgreSQL 16 passed all substantive test steps including migration runner, SQL test 020, real auth API, browser workflow and local-to-cloud sync E2E; job was still completing runner cleanup at last check.
- Windows Electron run `52237150199` for this source commit remains **PENDING**; older Windows run `52236644886` remains in progress for prior commit `4795104`. Do not claim Electron verification until latest run completes.
- Latest code source commit remains `32f70bb94a1492d851f00213c8a4c192bc1c1758`. Production Vercel deployment/alias for this exact commit has not been confirmed. No manual deployment/promotion.
- Next: verify PostgreSQL 16 job final conclusion; verify latest Electron; confirm Vercel deployment for exact source SHA; then perform safe purchase + partial-return reconciliation in a designated test tenant only. No customer transaction writes.


## 2026-12-28 — Purchase tax + return verification refresh

- Purchase tax and return reversal implementation remains on canonical `main`; latest test commit `5e6b94ef8221c1e45ee1167faa3c0045607d6c24` adds a mixed-component partial-return test (GST, embedded excise, non-creditable VAT and TCS).
- Verified source `32f70bb94a1492d851f00213c8a4c192bc1c1758`: Cloud Frontend run `52237150283` SUCCESS; PostgreSQL integration `52237150196` SUCCESS on PG15/16/17, including migration 031/schema test 020, RLS/tenant isolation, cloud browser workflows and sync E2E.
- Prior SQL report CTE failure `52236867750` was fixed by aliasing first UNION branch columns in commit `32f70bb`.
- New test commit CI: frontend `52237536545` queued; PostgreSQL `52237536605` queued; Windows Electron `52237536549` pending. Latest Electron on source `32f70bb` was still pending as well.
- Exact-SHA Vercel lookup for `32f70bb` returned no deployment. Production alias is still older deployment `dpl_B8TPaZKftgNJskCuASC3MYUgiKwc`, source `873ee994`. No manual deploy or promotion.
- Migration is applied to Supabase `eopbuxayflecxeusvhyi`; live schema test 020 passed. No customer transactions, stock, ledger, tax rules or secrets changed.
- Continue by verifying the new CI/Electron runs, then safe purchase + partial-return reconciliation in a designated test tenant. Keep every context file updated.


## 2026-12-28 — Cloud Purchase/partial Purchase Return browser E2E

- Added Playwright scenario in `tests/e2e/cloud/returns.spec.ts`: choose a saved purchase GST rule, post a Wine Shop purchase payload, select the original receipt, return part of the bottle quantity, and assert tax reversal summary. All requests are mocked; no real/customer data is written.
- Commits `85b094c` and `9f953af`; latest source/test SHA `9f953af3e1c476eb0ddfc84939db67da685470cd`.
- Frontend run `52237715384` queued; Electron run `52237715318` pending. Previous run cancelled when the test's captured state was corrected.
- Verified baseline: Cloud Frontend `52237150283` SUCCESS; PostgreSQL `52237150196` SUCCESS on PG15/16/17 including migration 031/schema test 020 and browser/sync integration.
- Migration 031 applied; no customer transaction, stock, ledger, tax settings or secrets changed. Latest Vercel deployment not verified; no manual deployment.


## 2026-12-28 — E2E selector correction

- Cloud Frontend run `52237715384` completed: 9 E2E tests passed; new purchase/partial-return scenario failed only because Playwright `getByLabel("Supplier")` matched the Supplier select, Supplier name input and Supplier reference input. Corrected to exact label selection in commit `f1c52a2c5097fb3b1b2df4eb5ce57fb2c2b88a72`.
- Latest frontend run `52237978118` queued; latest Windows Electron `52237978139` pending. Previous PG run `52237536605` passed PG15/16/17; baseline frontend `52237150283` and PG `52237150196` passed.
- No actual/customer transaction data was written. Migration 031 remains applied. Vercel still not verified for current source; no manual deployment.


## 2026-12-28 — Stable selectors for Purchase/Return E2E

- Latest test source `c65b5836a04e874d21bdd0c7093c10d48940c29b` changes the Cloud Purchase E2E to use ordered form selects for Supplier, Product and Rate basis; avoids accessible-label ambiguity from nested select option text and similarly prefixed Supplier Name/Reference labels.
- Frontend run `52238297144` queued; Electron `52238297208` pending. Run `52237978118` for previous selector version was still in progress when corrected; treat it as superseded.
- PostgreSQL run `52237536605` passed all three versions; baseline frontend `52237150283` passed. Migration 031 is applied and SQL test 020 passed.
- No test tenant was found in Supabase by read-only slug/name search; do not post test transactions to customer books. Vercel exact source still not confirmed; no manual deploy.


## 2026-12-28 — Latest CI state after stable E2E selectors

- Latest source/test commit `c65b5836a04e874d21bdd0c7093c10d48940c29b`. Cloud Frontend run `52238297144` is IN PROGRESS; TypeScript, unit tests, Cloud API tests, production builds and server bundles passed; browser E2E currently running. Windows Electron `52238297208` is in progress at environment setup; installer and SQLite smoke test not yet complete.
- Supabase migration 031 and schema test 020 are verified. Prior PostgreSQL run `52237536605` passed PG15/16/17; baseline Cloud Frontend `52237150283` passed.
- No test/e2e tenant found in read-only Supabase search. Do not create/post production test transactions without explicit approval. Vercel latest source not confirmed deployed; no manual promotion.


## 2026-12-28 — Purchase E2E form-order correction

- Run `52238297144` failed the new E2E after 9 other tests passed. Artifact snapshot proved the test selected Supplier successfully but then selected Product ID from the second select (Stock Location), leaving Product blank and tax checkbox disabled; the test timed out. No app/API defect was indicated.
- Corrected selectors to Supplier index 0, Stock Location index 1, Product index 2, Rate Basis index 3 in source/test commit `0907bd2547e5f903967cac5cf4f3dd0311e95e80`.
- Latest Cloud Frontend run `52238703149` queued; latest Windows Electron run `52238703102` pending. Previous Electron run `52238297208` was still packaging for prior source.
- Supabase migration 031 and SQL test 020 remain verified; PG runs `52237150196` and `52237536605` passed PG15/16/17. No customer transaction, stock, ledger or secret changed.


## 2026-12-28 — Purchase/Return E2E now passes

- Latest Cloud Frontend Validation `52238703149` on `0907bd2`: **SUCCESS**; all 10 browser E2E tests passed (9.3 seconds), including the new purchase tax selection + partial purchase return reversal scenario. TypeScript, unit tests, Cloud API tests, production builds and server bundles also passed.
- Prior E2E timeouts were test-fixture select ordering, not application behavior; corrected order is Supplier 0, Stock Location 1, Product 2, Rate Basis 3.
- Latest Windows Electron run `52238703102` pending; no SQLite smoke test success claimed. Prior run `52238297208` still packaging when checked.
- PostgreSQL runs `52237150196` and `52237536605` passed PG15/16/17. Migration 031 and SQL test 020 verified.
- Exact-SHA Vercel lookup for `0907bd2` returned no deployment; production alias remains older source `873ee994`. No manual deploy/promotion.
- No customer transactions written; no test/e2e tenant found. Need a designated test tenant for live reconciliation.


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


## Next implementation direction — updated 2026-12-28
Continue ONLY in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Digital Munimji Cloud first slice is committed: shared Offline prompt, multilingual Cloud drawer, tenant/shop-scoped read-only product/price/stock context, server-only Gemini key, response cards and PostgreSQL per-user rate limiting. First inspect final CI status for code commit `611167a3f72d88078b505276c8914b81851a8d01` (Cloud Frontend run `52266377454` passed; PostgreSQL integration and Windows Electron workflows were pending at last verification). Next add Cloud context in capability-gated batches: liquor purchases/sales/returns/daily close, party ledger/dues, offers, finance and reports. Preserve the shared Offline prompt and Offline action executor; never import Local JSON persistence or call `/api/munimji/*` from Cloud. Then add browser voice/audio/TTS, and only after every mutation has a reviewed, capability-gated Cloud endpoint and explicit user confirmation, build the action handoff. No auto-posting. No production migrations, deployments, destructive changes or secret changes without explicit approval. Keep all five context docs current after each verified batch.


## Next-session instructions — 2026-12-28
Continue only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Digital Munimji Cloud currently shares the Offline system prompt, has multilingual chat + browser voice input/speech playback, and capability-scoped read-only shop context. Do not connect Cloud to local JSON storage or local CRUD endpoints. Next: resolve Liquor multi-shift closing/reconciliation policy, then implement Cloud action confirmation/navigation only through existing validated APIs; expand Munimji context to offers, quotations, supplier comparisons, expenses and reports; preserve no-auto-post rule. Liquor software is estimated ~90% technical; migration 032 is unapplied to production, production Gemini/deployment untouched, and Maharashtra legal configuration needs official source review. Latest Cloud Frontend run 52269774762 and PostgreSQL 15/16/17 run 52269774735 passed on code commit 4e66897f0992ae80f479e04fad5c7ce7983b1e48; Windows Electron 52269774643 pending. No production migrations/deployments/secrets/destructive changes without explicit approval.


## Continuation — safe Munimji navigation (2026-12-28)
Safe navigation is now implemented. Continue only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Cloud Munimji may return only a whitelisted NAVIGATE action; CloudApp checks `canShowTab` for the current role. Never enable CRUD until every action maps to an existing validated Cloud API and an explicit confirmation step. The Cloud Frontend run `52271364985` passed all tests on `e6a2403b0af35a22ba08ef9266a7d9252786150d`. Next, resolve the Liquor daily-close multi-shift rule, then expand capability-gated Munimji context and implement confirmation-based Cloud actions. Liquor is ~90% technical, Munimji Cloud parity ~70%; legal compliance and production migration/config remain gated. Do not apply migration 032, deploy, alter secrets or mutate production data without explicit approval.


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


## Verified Cloud E2E / CI follow-up — 2026-12-28

- Canonical repo/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main`. Source fix commit: `a320a5b97be8827605fda8a2de04dcf735a7eb9c`; latest version-only commit before this CI wiring update: `f152e9f7568bc1f8703e34f588285fd1a7e00d51` (v1.1.389).
- Resolved both Cloud browser E2E failures without weakening assertions: Wine Shop product edit now uses an exact accessible label for `Sale price per bottle`; General Business mode uses the actual `Product Master` navigation label. Navigation is intentionally mode-aware: Wine Shop displays `Liquor Products`, General Business displays `Product Master`.
- Cloud Frontend Validation run `52300579608` on `a320a5b`: **SUCCESS**. TypeScript, Cloud unit/API tests, local + Cloud builds, Vercel/serverless bundles, Offline Liquor clean-install acceptance and Cloud browser E2E all passed, including both formerly failing tests.
- Windows Electron run `52300579716` on `a320a5b`: **SUCCESS**. SQLite/local-network checks, TypeScript, web/backend build, Windows installer, Electron SQLite smoke test and release upload passed.
- PostgreSQL 15/16/17 integration run `52292895108` is an older failed run on pre-fix code; its schema/auth/API steps passed, but the shared Cloud browser workflow step failed on the old selectors. The PostgreSQL workflow previously omitted `tests/e2e/cloud/**` from its path filters, so an E2E-only selector fix did not trigger the matrix. This update adds Cloud E2E tests and `playwright.cloud.config.ts` to both push and pull-request path filters. The workflow-file change will trigger a fresh PG15/16/17 matrix; do not claim it passed until all matrix jobs complete.
- Production project `billing-on-hands-cloud` is linked to the canonical repo. Deployment `dpl_HtdAFSjbsCHES3DPobrxAio4GdFc` is **READY / production** for commit `f152e9f7568bc1f8703e34f588285fd1a7e00d51`; aliases include `billing-on-hands-cloud.vercel.app`, `billing-on-hands-cloud-rpgadkhe123-2119.vercel.app` and `billing-on-hands-cloud-git-main-rpgadkhe123-2119.vercel.app`. This does not prove production DB migrations or live Gemini Smart Scan configuration.
- No Supabase migration, production transaction write, destructive DB action or secret change was performed. Keep unapplied migration 032 and other production DB changes gated by explicit approval. Verify the fresh PostgreSQL matrix and deployment triggered by this CI-only follow-up before closing the batch.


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

- Canonical branch: `main`; observed HEAD before this docs update: `8009884db14a120ea126fba194f6ada678ed14b5` (automated version-only bump to v1.1.397). Last source/UI commit: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c`.
- Cloud Frontend Validation `52313382644`: SUCCESS. PostgreSQL Integration `52313382654`: SUCCESS on PostgreSQL 15, 16 and 17. Windows Electron `52313382821`: SUCCESS; the complete `build-windows` job completed.
- CI success is not proof of complete Offline-to-Cloud parity or exhaustive manual acceptance across every business mode/device.
- Remaining parity: User Access has role/status/password management but no full per-employee capability-override UI; server-side capability defaults/overrides and `withAuthorizedShopTransaction` enforcement exist. Wine Purchase Bills, Sales Bills and Purchase Expenses & TCS are report/filter views, not full detail/edit/print workflows; Stock Ledger is read-only. Cloud Settings covers business profile only; device-local printer/updater/LAN/backup functions must remain local, while cloud email/backup need explicit design. Godown edit/delete and richer transfer parity need review. Desktop/Tablet/Mobile acceptance across all business modes remains outstanding.
- Keep Vercel Production gate active; do not deploy until parity gaps, regression/E2E tests and CI are complete and the user explicitly authorizes release. Do not rollback the last known partial Production deployment without explicit instruction.
- No production Supabase migration/data write, destructive action, secret change or Production deployment was performed.
- Next: least-privilege capability matrix API/UI + tests; full Wine bill/expense workflows; settings/godown parity; expanded business-mode/device E2E. Liquor statutory rates/compliance still require source documents and qualified review.
