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

# Current task — 2026-12-28 (latest verified continuation)

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Do not use the scratch repository.

**Latest application source:** `91881ecaf82dc9274bb904844833797553b23cfb` (`feat(liquor): show collected tax after cloud sale posting`).  
**Latest main HEAD:** `d201bfa3c96676f43ab37ad89a65cb2d05d02ed3` (automated release bump v1.1.335).  
**Current production Vercel deployment:** `dpl_5odM15Aszxb4Wi4BVaJR1819U4kv`, READY; production alias `billing-on-hands-cloud.vercel.app` points to this deployment.

## Completed in this batch — Cloud Liquor/Wine Shop sales taxation

- Added shared server-side calculator `src/server/cloud/liquorSaleTax.ts` and unit tests for separately collected tax, inclusive tax, no-rule/out-of-scope/effective-date behavior, and partial-return proration.
- Cloud Counter Sale now loads the shop's persisted `liquor_tax_rules`, derives product scope from the Liquor product category (fallback to item category), and calculates tax server-side for the counter-sale date. Client-supplied tax amounts are not trusted. Each line stores an immutable JSONB tax snapshot; counter header stores tax totals; payment-mode totals and grand total include separately collected tax. Response reports tax collected and embedded tax.
- Cloud Wholesale Sale now applies the same configured/effective-date/product-scoped rules. Invoice lines store immutable tax breakdown in `extra_snapshot`; invoice total, `tax_total`, and party-ledger debit reconcile to base amount plus separately collected tax.
- Formal Wholesale Sale Return now prorates the original posted line's tax snapshot (does not recalculate using today's rates), and the credit note/party ledger reverse the original separately collected tax. Sales tax report includes counter sales, wholesale sales, and negative wholesale-return tax components.
- CloudOperations displays tax collected/embedded in the posting confirmation.
- No statutory VAT/excise rates were hardcoded. Rules remain owner-configured; test rules should only be used in a test tenant/shop.

## Database change (approved by user)

- Added `docs/sql/029_liquor_sale_tax_snapshots.sql`.
- Applied additive Supabase migration `20261228041129_liquor_sale_tax_snapshots` to project `eopbuxayflecxeusvhyi`.
- New schema: `liquor_counter_sales.tax_total`, `embedded_tax_total`, and `liquor_counter_sale_lines.tax_snapshot`, with integrity constraints and safe zero/empty defaults.
- Registered `028_developer_control_login.sql` and `029_liquor_sale_tax_snapshots.sql` in `boh_migrations.schema_migrations` so the repository migration runner will not reapply already-applied migrations.
- Added `docs/sql/tests/018_liquor_sale_tax_snapshots.sql` and wired it into Cloud PostgreSQL integration workflow. Test was also run read-only against the live project and passed.
- Production counter sales/lines table counts were zero at verification; no customer transaction, stock, ledger, credential, or secret data was written/changed. Supabase advisor check returned no warning issues.

## Verification evidence

- Cloud Frontend Validation run `52222721278` on source SHA `91881ec`: SUCCESS — TypeScript, developer-session tests, Liquor tax tests, Cloud API tests, production web/server builds, bundle verification, and Cloud browser E2E.
- Cloud Authentication PostgreSQL Integration run `52222716289`: SUCCESS on PostgreSQL 15, 16, and 17; migrations and SQL test 018 ran successfully.
- PostgreSQL Schema Draft Validation run `52222613881`: SUCCESS.
- Windows Electron run `52222721392` on source SHA `91881ec`: IN PROGRESS at Windows executable packaging when this note was written. SQLite migration/persistence/network tests, TypeScript validation, web/Express build, icon verification all passed; Electron installer build, SQLite smoke, release asset upload still pending. Do not claim Electron complete until run finishes.
- Vercel deployment `dpl_5odM15Aszxb4Wi4BVaJR1819U4kv` for main `d201bfa`: READY; production alias verified. No error/fatal runtime logs were found in the last 10-minute query window. This does not replace a successful `/health/ready` HTTP check; last recorded readiness check remains HTTP 503 `runtime_role_unverified` until retested.

## Manual smoke test — test tenant/shop only

1. Owner → Liquor Tax Settings: add a small test rule with effective date today and exact product category/type; enable Counter Sale and Wholesale Sale.
2. Post one Counter Sale; confirm the success banner's tax-collected/embedded amount and counter total/payment mode.
3. Post a Wholesale Sale; confirm invoice total and party ledger debit.
4. Post a partial Wholesale Return; confirm tax is prorated from the original snapshot and ledger credit reconciles.
5. Check Tax/TCS Components report for counter, wholesale, and negative return rows.

Do not create test transactions in live customer books. Tax settings are empty unless the Owner configures them, so no rule means no tax is added. Never use unverified statutory rates.

## Remaining work — do not call the Liquor module complete yet

1. Finish current Electron CI run `52222721392`; refresh latest main after its automated version bump, and verify release assets and latest Vercel deployment.
2. Cloud Smart Scan: integrate the existing Gemini review-first scanner through a Cloud-authenticated, tenant/shop-scoped API; add purchase line discount and per-line tax snapshot parity first. Never auto-post a scan. Current Cloud Purchase API does not yet accept per-line discount/tax data, so do not add a button that drops those values.
3. Cloud AI Munimji: the existing local drawer/client reads and mutates local DatabaseState; do not mount it into Cloud directly. Build a tenant/shop-scoped Cloud assistant with capability checks and approved server actions.
4. Add explicit TCS qualifying-declaration evidence workflow (Form 127 under the 2026 rule); current sale helper does not set an exemption flag, so no client bypass exists. Counter-sale return workflow, separate daily-close tax summary, invoice print tax breakdown, and local/offline multi-tax parity remain to be verified/implemented.
5. Continue all business-mode regression tests; do not change Developer/Owner/Login or tenant isolation.

**Safety:** User explicitly authorized the Liquor implementation and additive production schema migration. Continue safe non-destructive work without asking again. Still do not create test customer transactions, delete/alter customer data, change secrets, or perform manual production deploy/promotion without separate approval.


# Current Task — 2026-12-28 Cloud Wine Shop handover

**Latest source/UI commit:** `54a505900a62e54ba7ecfd4d94f256618e980d44`; latest observed main HEAD: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated v1.1.333 bump).
**Recent verified baseline:** Dashboard shop-heading regression fix `7ce0417788903ea3cb2d7a0ecd3e85bbb7612ee3` passed Cloud Frontend Validation run `52214087318` and Windows Electron run `52214087466`.
**Current UI batch:** `3a695243319aea43f0a9cf31eded97acab2c2ca9` adds `CloudLiquorTaxSettings.tsx`; `54a505900a62e54ba7ecfd4d94f256618e980d44` exposes an owner-only Tax Settings navigation entry and screen. It reuses secured GET/PUT `/settings/liquor-tax`; no database schema/data changes were made.
**Validation verified:** Cloud Frontend Validation run `52218188400`: SUCCESS; Windows Electron run `52218188435`: SUCCESS. The 54a5059 deployment `dpl_BKGENNk5MzopJrYxiPdUbwgNWPQC` was CANCELED by later production deployments; latest main deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC` for `2b5919e` is READY.
**Production safety:** No manual deployment/promotion or database migration/data write was performed.

## Immediate remaining work — do not restart completed work

1. CI and production deployment status for the Tax Settings UI batch have been refreshed and verified as above.
2. Sales tax parity remains unfinished:
   - Counter Sale currently computes quantity × unit rate only and has no tax snapshot column.
   - Wholesale Sale currently writes `tax_amount=0` and posts untaxed totals.
   - Shared engine: `src/server/liquorTaxEngine.ts`; shop rules: `shop_settings.setting_key='liquor_tax_rules'`; settings route exports `readCloudLiquorTaxRules`.
   - Wholesale can store immutable per-line components in `invoice_lines.extra_snapshot`. Counter requires an additive migration to `liquor_counter_sale_lines` (tax snapshot JSONB plus constraints/index as appropriate). Prepare and validate migration in source, but do not apply it to production without explicit approval.
   - Preserve payment-mode totals, party ledger, invoice print, returns, reports and daily closing reconciliation. Never trust client-supplied tax values/rules.
   - Handle TCS exception evidence and effective dates without client boolean bypass.
3. Verify Tax Settings UI against API permissions, empty settings, validation errors, effective dates and TCS statutory validation.
4. Integrate existing Gemini Smart Scan/OCR into Cloud Liquor Purchase (review-first, no auto-post); verify OCR pipeline/API.
5. Add Cloud Digital Munimji only after checking secure tenant/shop-scoped AI APIs and supported actions.
6. Keep UI labels/menu naming consistent; do not redesign menu bar.
7. Run focused tax tests, full Cloud/frontend build and E2E, PostgreSQL schema/integration tests, Electron/SQLite tests, plus unrelated business-mode regression checks.

## Guardrails
- Work only in `devrupeshgadkhe/Repo_billingOnHands` on `main`; no scratch repo.
- Preserve Developer/Owner auth, tenant/shop isolation, employee permissions, all business modes, local JSON/Electron and SQLite compatibility.
- Do not hardcode unverified Maharashtra excise/tax rates. Use configured and legally reviewed rules/source documents.
- No production DB migration/data write, secret change, manual production deploy/promotion or destructive operation without explicit approval.
- Never skip/weaken tests or claim 100% without complete evidence.

---

# Current Task — 2026-12-27

**Canonical environment state:** `docs/CURRENT_ENVIRONMENT_STATUS.md`  
**Actionable handoff:** `docs/AI_HANDOFF.md`  
**Append-only evidence:** `docs/AI_WORK_LOG.md`  
**Continuation rules:** `docs/AI_CONTINUATION_PROMPT.md`

## Immediate priority — Wine Shop sales-tax parity

Continue only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Latest observed main HEAD before this task-pointer correction: `bfa7437489fe12e4d9ffa696a1434d770dc0b8dc`.

The configurable multi-tax purchase milestone is already implemented and CI-verified at source SHA `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`. Do not restart purchase work.

### Confirmed unfinished work
- Cloud Counter Sale accepts no tax inputs and posts quantity × unit-rate totals only.
- Cloud Wholesale Sale writes invoice line `tax_amount=0`, sets `total_amount=amount_before_tax`, and posts the untaxed subtotal to the party ledger.
- Cloud Counter Sale line schema has no tax snapshot column. `invoice_lines.extra_snapshot` is already JSONB and can carry immutable wholesale tax component snapshots.
- Local Liquor Shop Wholesale Sale still uses legacy single `taxPercent`; Local Counter Sale has no tax component snapshot.
- Classic `wine_shop` POS and dedicated Liquor Shop UI/API are distinct paths and must be audited separately.
- Local SQLite stores the full typed application state in a versioned JSON envelope; preserve JSON compatibility and SQLite opt-in. Do not invent relational SQLite columns for sale snapshots.

### Implementation sequence
1. Inspect current tax-rule persistence/configuration, PostgreSQL schema, invoice/receipt print paths, returns, reports and daily-close calculations before changing posting behavior.
2. Implement one shared, server-validated sale-tax contract for Counter and Wholesale, using configured effective-date/product/transaction scopes. Do not trust client-supplied tax amounts or arbitrary tax rule definitions.
3. Add a reviewed PostgreSQL migration for immutable Counter Sale line tax snapshots if required; Wholesale can use the existing invoice-line `extra_snapshot`. Keep tenant/shop FKs and RLS intact.
4. Integrate Local Counter/Wholesale with the same calculation contract while preserving legacy `taxPercent` records and JSON/SQLite compatibility.
5. Apply Section 394 TCS correctly from 2026-04-01 (2%); only accept the qualifying Form 127 written declaration with retained evidence for the statutory manufacturing/processing/production/power-generation exception. Never allow a bare client boolean to bypass TCS.
6. Reconcile payment splits, invoice totals, party ledger, printouts, sale returns, tax reports and daily closing. Add regression tests for every changed path and unrelated business-mode smoke coverage.
7. Run focused tests, full Cloud/frontend builds, PostgreSQL schema/integration tests, Electron/SQLite tests and relevant E2E workflows. Update handoff/work log and environment status with exact evidence.

## Verified baseline
- Wine Shop purchase source SHA: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Cloud Frontend Validation run `52098703324`: SUCCESS.
- Cloud Authentication PostgreSQL Integration run `52098703310`: SUCCESS on PostgreSQL 15/16/17.
- Windows Electron run `52098703325`: SUCCESS.
- These verify repository CI for the purchase milestone only; they do not prove production DB readiness or sales-tax completion.
- Production Cloud readiness remains unverified; the canonical environment note records `/health/ready` HTTP 503 `runtime_role_unverified`. Do not change secrets, deploy, migrate production or write customer data without explicit approval.

## Guardrails
- No scratch repository, unnecessary branch or PR. Safe non-destructive code edits and tests do not need repeated confirmation.
- Preserve every business mode, local JSON/Electron behavior, SQLite opt-in, tenant isolation, RLS, stock/accounting invariants and existing tests.
- Do not weaken or skip tests, hardcode unverified Maharashtra tax rates, or claim completion without current CI evidence.
- No production data writes, destructive migrations, secret changes, production deploy/promotion or LAN exposure without explicit approval.
- Never ask for or put passwords/tokens in chat or repository files.


## Continuation verification — 2026-12-28

- Latest observed `main`: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated release version v1.1.333).
- Cloud Frontend Validation `52218188400` for `54a505900a62e54ba7ecfd4d94f256618e980d44`: SUCCESS.
- Windows Electron `52218188435` for the same source commit: SUCCESS.
- Vercel production deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC`, source SHA `2b5919e5c23acd8172ddc460bbfeb749b362751f`: READY. The direct deployment for `54a5059` was later CANCELED by newer production deployments; latest main is deployed.
- Reconfirmed next implementation gap by reading current main: `liquorRoutes.ts` counter sale still computes payment totals from bottle quantity × unit rate and inserts no tax snapshot; wholesale sale still stores `tax_amount=0`, total equal to untaxed subtotal, and ledger debit equal to subtotal. `liquorTaxEngine.ts` and secured `readCloudLiquorTaxRules` exist but are not yet integrated into these sale-posting routes.
- No code, database migration, customer data, secrets, or production database state changed during this verification. Next work remains server-side sale-tax integration with immutable snapshots and downstream reconciliation; prepare migration only, do not apply it to production without approval.


## 2026-12-28 — Electron restore smoke-test correction

- Code/test commit: 449d1c2bd6ebe9bfc661c385fbb83c84635e6cb3 on `main` (`test(electron): verify returned restore safety snapshot`). Latest observed main after the Windows workflow's automatic version bump: e795fa97f1c404a592b4d9fa47dc1929837966fe.
- Previous Windows run 52230998086 failed only at the Electron smoke assertion in `scripts/electron-smoke-test.cjs`: actual backup JSON file count was 2, expected 1. The app's automatic backup system had already created a JSON snapshot; the restore router also creates and returns its own pre-restore safety snapshot. This was a brittle test assumption, not evidence that restore failed.
- Updated the smoke test to read the exact `safetyBackup.fileName` returned by `POST /api/db/restore`, validate the filename stays inside the app-data backup directory, and assert that snapshot contains the original pre-restore business and stock state. It no longer assumes there can be only one backup file.
- Cloud Frontend Validation run 52233067683 for commit 449d1c2: SUCCESS. Windows Electron run 52233067653: still IN PROGRESS at the last check; installer packaging was running and the Electron smoke step had not started. Do not claim Windows Electron success until this run completes.
- No application restore code, customer data, database schema, secrets, Gemini key, or production deployment was changed in this test-only correction. Preserve Gemini API key in its existing location/format; future multi-key support remains a separate requirement.
