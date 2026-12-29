# AUTHORITATIVE START HERE — 2026-12-29 (latest continuation)

- Canonical repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Never use `Billing-On-Hands-2.0` scratch repository. Before every source write, refresh main HEAD and use a non-force expected-SHA update.
- Current main HEAD at this context refresh: `7a17e2db6f2651716955358fe98e9de814ced9f7`. Latest implementation commit: `7a17e2db6f2651716955358fe98e9de814ced9f7` — `feat(liquor): create rate card versions from templates`. Parent was `6c55e0f2ecea30e85c0d7702a2b8b57865ddf920` (Electron automatic version bump after the prior feature batch).
- New Rate Card UI action **Use as template** copies party and product rate lines/rate basis/unit rates into a separate draft, sets effective-from to today, clears effective-to, and leaves the source card unchanged. User must review and save; no automatic deactivation. This feature has no dedicated new E2E assertion yet; Cloud Frontend CI is green for the commit, but this is not a full functional acceptance claim.
- Prior implementation `bd3f56978abee605b011b3a5d1ef8876938c5d19` added tenant/shop-scoped, permission-gated, reason-required, audited soft deactivation of Rate Cards. No hard delete; historical card lines and posted invoice snapshots remain intact.
- CI: Cloud Frontend run `52464179760` for `7a17e2d` = **SUCCESS**. Electron run `52464179829` was queued / jobs not yet returned at last check. For deactivation commit `bd3f569`: Cloud Frontend `52463815512` = **SUCCESS**; PostgreSQL integration `52463815570` had PG15/PG16 SUCCESS and PG17 still in progress; Windows Electron `52463815586` still in progress. Do not mark the full deactivation batch green until remaining PG17 and Electron finish. New commit's PG matrix may not have been triggered because the deactivation commit's PG run was still in progress; inspect Actions before claiming.
- Vercel Preview for `7a17e2d` was not found at last lookup. Production has not been deployed/promoted; do not claim latest work is live. Keep project `billing-on-hands-cloud` Production gate and existing production alias untouched.
- Next tasks, in order: (1) poll outstanding PG17/Electron and new commit CI; inspect failures/logs and fix without weakening tests; (2) add focused tests for template-copy behavior and Rate Card audit-history read/UI with tenant/shop + permission isolation; (3) build standalone Purchase Expenses & TCS workflow (not a report-only filter; keep separate from Purchase Bills and Sales); then bill edit/cancel/reversal, godown/stock adjustment parity, ledgers, reports, closing, Smart Scan E2E, Munimji and responsive acceptance.
- Source of truth for detailed acceptance: `docs/LIQUOR_CLOUD_OFFLINE_PARITY.md`. Read `docs/AI_HANDOFF.md`, `docs/AI_WORK_LOG.md`, and this prompt before resuming; then inspect live main and latest Actions. Keep these three context files plus `CURRENT_TASK.md` / `TESTING.md` aligned after every batch.
- Hard constraints: Offline behavior is source of truth; preserve all existing business modes and workflows, tenant/shop RLS and role capabilities; Sales and Purchases remain distinct; Smart Scan is review→draft only, never auto-post; Munimji is read-only except whitelisted navigation. No production DB/data writes, migrations, secret changes, destructive operations, production deployment/promotion or rollback without explicit approval. Never invent Maharashtra excise/tax/legal rules.
- Do not claim full parity or production readiness from a green frontend run. Record exact commit, CI run IDs/status, test coverage, remaining failures, Preview/Production deployment identity and next task.

---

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

# Current handoff — Internal Cloud Developer Portal routing and provisioning (2026-12-27)

## User's confirmed product boundary
- Exactly one internal Pradipayan Software Solutions Developer/Super-Admin Portal. It is company-only and is not a customer registration or customer-facing portal.
- Developer creates multiple Businesses/Tenants and their Owner accounts. Each customer receives only their own Business login; the Owner creates separate Employee accounts and permissions.
- Keep all existing business modes and tenant isolation intact. Never re-enable the legacy Vercel JSON workspace bridge.

## Implemented on `main`
- Mounted the existing Developer Enrollment router into the dedicated Cloud Express app at `/api/enrollment` and `/api/developer`; routed those paths through the Vercel Cloud handler instead of the legacy-workspace 503 path.
- Cloud mode now uses a separate server-only `BOH_CONTROL_DATABASE_URL` for privileged platform-admin, owner provisioning, tenant/shop membership and developer-registry operations. It does not grant additional privileges to `billing_app_runtime` or reuse the customer runtime DB credential.
- Cloud mode does not use `/tmp` as a persistent Developer credential or enrollment store. First Developer Super-Admin bootstrap is an atomic PostgreSQL insert protected by a transaction advisory lock; password must be at least 12 characters.
- Cloud mode hides local-instance controls and rejects ephemeral first-run admin claims when the control database is missing. Business create/list/update operations fail closed without the control DB or registry tables.
- Developer registry persistence/query errors now surface instead of being silently ignored.
- New Owner identity creation no longer reuses an existing username/email account for a different tenant; unique conflicts return HTTP 409.
- UI now explains the required private control-database setup and only offers the persistent first-admin claim when the control DB is configured.

## Verified source / CI / deployment
- Application changes are on `devrupeshgadkhe/Repo_billingOnHands`, `main`; code fix commit `03093f7ac2ea3d2ce9cac89b27b1b4c1b31298f4`; automated version commit `173b39de457cc65470a61380bbc1e01534f875c3` (v1.1.314).
- Cloud Frontend Validation run `52109652809`: SUCCESS, including TypeScript, Developer session tests, Cloud API tests, production builds, Vercel/Cloud bundles, and Cloud browser E2E.
- Cloud Authentication PostgreSQL Integration run `52109652754`: SUCCESS on PostgreSQL 15, 16 and 17.
- Windows Electron run `52109622903`: TypeScript and Web/API build passed; Windows packaging/release step was still in progress at this handoff. Do not claim Windows installer/SQLite smoke/release upload success until the run finishes.
- Vercel project `billing-on-hands-cloud` production deployment for commit `173b39d` reached READY and aliases the existing production domain. No manual deployment action was initiated; Git integration deployed the main push.

## Remaining external configuration blocker
- Read the Vercel Production environment-variable names only (secret values were not read). Existing keys include `CLOUD_DATABASE_URL`, `DATABASE_URL`, `BOH_STORAGE_MODE`, `CLOUD_ALLOWED_ORIGINS`, and `CLOUD_TRUST_PROXY_HOPS`. `BOH_CONTROL_DATABASE_URL` is not present.
- Add `BOH_CONTROL_DATABASE_URL` as a Vercel **server-only Secret** using a dedicated privileged Supabase/PostgreSQL control-plane connection (not the `billing_app_runtime` connection). Do not expose it with `NEXT_PUBLIC_` or `VITE_`. Once configured, `/cloud.html?view=enroll` will show the persistent first-time Developer Super-Admin setup form; choose a password of at least 12 characters.
- No Vercel secrets, Supabase data, production schema, migrations, customer data, or production database permissions were changed in this batch.

## Not yet implemented / next development work
- The required 30-day trial still needs to start at the Owner's first successful login (not tenant creation), with server-side entitlement enforcement, business lock screen after expiry, and Developer-only unlock/control.
- Verify complete Owner → Employee creation/role permissions and tenant isolation end-to-end after first Business provisioning.
- Do not mark the Developer Portal/Business onboarding end-to-end complete until the control DB secret is configured and a real test Business + Owner login have been verified.
---
# CURRENT HANDOFF — Smart Scan restoration (2026-12-27)

## Active user requirement
The user is actively using Liquor Shop Operations and reported that automatic AI purchase scanning is missing. Restore the existing Gemini-based purchase document scan workflow under the user-facing name **Smart Scan** (never label the feature “AI Upload”). Keep the flow review-first: scanned supplier/invoice/items populate the draft purchase form; the user verifies/edits everything and explicitly posts the purchase. Do not auto-post scanned documents.

## Verified existing foundation
- The existing server-side Gemini engine and endpoints remain in `server.ts`: `GET /api/ai/quota-status`, `POST /api/ai/parse-invoice` (also scanner aliases), and `POST /api/ai/parse-items-list`.
- Existing UI building blocks remain: `src/components/InvoiceUploadModal.tsx`, `CameraScannerModal.tsx`, and `ItemsScanModal.tsx`.
- The root scanner specifications remain: `AI_INVOICE_SCANNER_MASTER_PROMPT.txt` and `AI_OCR_PURCHASE_BILL_MODEL_GUIDE.txt`.
- The actual gap was the isolated Liquor Shop purchase workflow: `LiquorPurchasesView` did not import or open the existing invoice scanner modal.

## Restoration batch
- Code commits: `48dff15e6ac48c1a0d5589f6e8d660e82e41ed43` — Liquor Purchase Smart Scan entry point; `5bee43fd8a998c45a886cd1d31fbf04b978d4f56` — consistent **Smart Scan** label in the general Sales/Purchase invoice screen (that screen already had the quota-gated scanner integration).
- `LiquorPurchasesView` now checks the existing quota-status endpoint and only shows **Smart Scan** when Gemini scanning is available.
- Existing invoice upload/review/camera flow is reused. On confirmation, supplier is matched by GSTIN/name, invoice number/date are filled, and extracted lines are matched to Liquor Shop products. Case/bottle quantities and rates populate the editable draft.
- GST is attached only when an enabled purchase GST rule matches the product scope, rate and invoice date. Unmatched products or unconfigured taxes are flagged for manual review. The scan never posts a bill automatically.
- General `InvoicingView` already had the existing quota-gated scan workflow for both Sales and Purchase; its visible button was labelled “Scan Bill”. Commit `5bee43fd8a998c45a886cd1d31fbf04b978d4f56` now labels it **Smart Scan** consistently.
- No Gemini backend, secrets, production DB, migrations, customer records, or deployment were changed.

## Verification state
- GitHub Actions for code commit `48dff15e6ac48c1a0d5589f6e8d660e82e41ed43`: Cloud Frontend Validation run `52104168107` was queued at the last check; Windows Electron run `52104168169` was in progress. Do not claim CI passed until both are completed and their logs are inspected.
- No local npm/typecheck/build execution was available in this session.
- Next: inspect exact CI results/logs, fix any compile or runtime issues, then consider the same Smart Scan entrypoint for Cloud Wine Shop Purchase Inward and other sales/purchase workflows without duplicating the Gemini engine. Preserve all other business modes.

---

# Current continuation — 2026-12-27: Wine Shop sales-tax integration audit

**Repository:** `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Latest verified application code SHA remains `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`; the current documentation HEAD before this note was `1ad09c6047ab942e966e915b0448da7c1c6e0b95`. Do not use a scratch repository.

- Purchase-side configurable multi-tax implementation remains as recorded below. This does **not** complete the Wine Shop tax module.
- Re-audited the live Cloud sales paths. Counter-sale request allowlist accepts only sale number/date/shift/stock location/lines; it has no tax component input. Counter-sale line totals and payment-mode totals are calculated only from quantity × unit rate, and its response/audit snapshot has no tax breakdown.
- Wholesale-sale request allowlist likewise has no tax component input. Wholesale invoice subtotal is the line amount sum; invoice header total is set equal to subtotal; invoice line `tax_amount` is explicitly written as zero; line `extra_snapshot` currently stores rate basis/rate/override information only. Wholesale party-ledger debit also uses the untaxed subtotal.
- Cloud Wine Shop UI currently shows tax/charge rows only in Purchase Inward. Counter Sale and Wholesale Sale forms do not expose sale-tax components and their submit payloads omit them.
- Therefore no claim is made that sale TCS, VAT/GST/Excise/custom taxes, immutable sale tax snapshots, invoice print, reports or daily closing are complete. Schema inspection is now complete: PostgreSQL `liquor_counter_sale_lines` has no tax snapshot column, so a reviewed migration is required for immutable counter-sale snapshots; `invoice_lines.extra_snapshot` is already JSONB and can hold wholesale snapshots. Local SQLite stores versioned application JSON in `boh_local_state`, so local snapshots should extend typed JSON state compatibly rather than add a relational line-table migration. Invoice/receipt print, return, report and daily-close consumers still need inspection. Any new migration must be committed and CI-validated first; do not apply it to the active Supabase project without explicit production-migration approval.
- TCS legal rule remains: from 2026-04-01, 2% on sale of alcoholic liquor; Form 127/section 394(2) exemption requires the qualifying written declaration for manufacturing/processing/production/power-generation use. The sales endpoints have not yet wired declaration evidence/validation. Do not permit a bare client boolean to bypass statutory TCS.
- Verified the previously pending Windows Electron run: `52098703325` is now **SUCCESS**. Cloud Frontend Validation `52098703324` is **SUCCESS**. Cloud Authentication PostgreSQL Integration `52098703310` is **SUCCESS** on PostgreSQL 15, 16 and 17. These are CI results for the purchase-side source, not production deployment verification.
- No production Supabase migration, production data write, or Vercel deployment was performed. The canonical production `/health/ready` status in `docs/CURRENT_ENVIRONMENT_STATUS.md` remains the authority; CI success does not prove Cloud DB runtime readiness.
- Next implementation batch: inspect the schema and local/classic Wine Shop sale flows; design one shared configurable sale-tax calculation contract; wire Counter + Wholesale server validation and totals; persist immutable component snapshots (including TCS/declaration evidence); update invoice/receipt printouts, reports, returns and daily closing; then test Cloud/Local parity and Electron packaging. Never hardcode non-statutory rates or customer prices.

---

# Current continuation — 2026-12-27: Wine Shop configurable multi-tax purchase work

**Repository:** `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest application code commit: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`. This section supersedes older tax-module notes below; keep the existing production-environment status unchanged.

- User's tax/price rule: no hardcoded VAT/GST/Excise/customer prices. Tax Rules and purchase rates must remain customer-editable; multiple tax components can be selected per purchase bill. Legal defaults may be suggested and edited, with clear compliance warnings.
- Local Liquor Shop Purchase now supports multiple VAT/GST/TCS/Excise/Other/custom tax components per line, editable rate per bill, price-inclusive calculation, recoverable-tax flag, effective-date/product-type validation, saved component snapshots, tax summary breakdown and legacy single-rate compatibility.
- Cloud Wine Shop Purchase Inward now exposes separate VAT, GST, TCS, Excise, Other and Custom charge rows. Taxable base × rate auto-calculates amount; amount remains editable. Informational charges (e.g. tax already embedded in supplier price) are recorded but excluded from purchase grand total.
- Liquor Tax Rule Master now persists and validates rules server-side. Default VAT/GST/Excise/Other templates start at zero; TCS default is 2% effective 2026-04-01 and remains editable.
- Legal correction: Income-tax Act, 2025 section 394 and Finance Act 2026 apply 2% TCS to sale of alcoholic liquor from 2026-04-01. Section 394(2)/Form 127 exception is for a qualifying resident buyer's written declaration for manufacturing, processing, production or power generation—not a general personal-retail exemption. Do not reintroduce the old personal-use exemption for transactions on/after 2026-04-01.
- Verification: Cloud Frontend Validation run `52098703324` SUCCESS; Cloud Authentication PostgreSQL Integration run `52098703310` SUCCESS on PostgreSQL 15, 16 and 17. Windows Electron run `52098703325` is still pending; do not claim Electron packaging/release complete until it finishes.
- No Supabase production migration or customer-data write was performed. Production deployment/readiness is not verified by these repository CI runs; continue to use `docs/CURRENT_ENVIRONMENT_STATUS.md` for production facts.
- Important remaining work: integrate tax components into Cloud and local wholesale/counter sales; apply current TCS rules with Form 127 declaration evidence; preserve immutable tax snapshots in sales invoices, printouts, reports and daily closing; audit classic Wine Shop POS and Cloud/Local parity. Do not call the Wine Shop tax module complete yet.

---

# Current verified continuation — 2026-12-25 (supersedes older environment notes below)

**Read first:** `docs/CURRENT_ENVIRONMENT_STATUS.md`. It is the canonical live record for Supabase, Vercel, current main SHA, CI and runtime readiness. Older handoff entries are historical and must not override it.

- Repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Application source/deployment SHA: `d9839306c1adc82d75c031ffbe3117be402c1ea7`; context-document commits have subsequently advanced `main`.
- Active Supabase project: `Billing-On-Hands`, ref `eopbuxayflecxeusvhyi`, PostgreSQL 17.12, region `ap-south-1`. Migrations 001–027 applied; 74 public tables, all RLS enabled+forced; 71 policies; 27 migration-history rows; 0 application rows at last count.
- Active Vercel project: `billing-on-hands-cloud`. Production redeployment `dpl_HXXzCWnWmJxUWWcyNT24GuU2dGF8` is READY on source `d983930...`.
- Production env keys `CLOUD_DATABASE_URL`, `DATABASE_URL`, `BOH_STORAGE_MODE`, origin and proxy settings exist. Secret values were not decrypted; existence does not verify correctness.
- IMPORTANT: canonical `GET /health/ready` returned HTTP 503 `runtime_role_unverified`. Do not claim Cloud DB connection/readiness. Role metadata for `billing_app_login` looks least-privilege in an administrative catalog query, but the Vercel runtime's actual login/password/role assertion has not been proven. Diagnose privately without asking for or storing passwords.
- Latest CI: PostgreSQL Schema #153 / `51774647413` SUCCESS; Windows Electron #647 / `51774647357` SUCCESS; Cloud Auth PostgreSQL #678 / `51774642867` SUCCESS. See current environment status for exact SHAs and scope.
- Immediate priority: resolve Vercel runtime DB connection/role verification, then verify readiness 200, Cloud auth, tenant isolation and safe CRUD. Do not change production data or weaken security.
- Keep local JSON/Electron unchanged, SQLite opt-in, LAN loopback-only, no automatic inbound live merge, and no scratch repo. Quotations are complete; do not repeat quotation implementation.

---

# Latest continuation — 2026-12-25: Fresh Supabase PostgreSQL 17 foundation

- Continue only in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Do not use the deleted/old Supabase projects or any scratch repository.
- User deleted the previous Supabase project(s) and selected organization `dxrcrmfhiisxlilrlauq`. A new Free-tier project was created: `Billing-On-Hands`, project ref `eopbuxayflecxeusvhyi`, region `ap-south-1`, PostgreSQL `17.12`, status `ACTIVE_HEALTHY`. Use this as the only current Supabase target.
- User supplied Transaction Pooler host: `aws-1-ap-south-1.pooler.supabase.com` (port 6543).
- Applied repository SQL migrations `docs/sql/001` through `027` to the fresh project. The first attempt at migration 004 failed because the Supabase managed `postgres` role could not SET ROLE to `billing_rls_guard`. Created the reviewed non-login roles and granted `billing_rls_guard` membership to `postgres`; migration 004 then succeeded. Migrations 005–027 all succeeded.
- Added `boh_migrations.schema_migrations` with the exact 27 repository filenames so the repository's `npm run db:migrate` runner will recognize the already-applied SQL and not attempt to recreate tables.
- Verified: 74 public tables; all 74 have RLS enabled and forced; 71 public RLS policies; 27 repository migration-history rows; 0 application rows; Supabase Issues check returned no warning/critical findings.
- Roles: `billing_migration_owner` NOLOGIN/NOBYPASSRLS; `billing_rls_guard` NOLOGIN/BYPASSRLS; `billing_app_runtime` NOLOGIN/NOBYPASSRLS. Added `billing_app_login` LOGIN, NOBYPASSRLS, member of `billing_app_runtime`. Its password is intentionally unset; do not request or expose a DB password in chat.
- Vercel project remains `billing-on-hands-cloud` (project `prj_rOTD5XrKrcTrB3g7tRiVHy04ZOYk`, team `team_CQcoP8XxmknjPSewmdZXEGNG`). Existing production environment currently contains only the origin/proxy settings; no `DATABASE_URL` or `BOH_STORAGE_MODE` has been added. Do not switch production to cloud mode or redeploy until a secure password is set for `billing_app_login` and the encrypted Vercel `DATABASE_URL` is configured. Application code expects `DATABASE_URL` and `BOH_STORAGE_MODE=cloud`; migration runner separately accepts `CLOUD_DATABASE_URL`.
- Connection URL shape (never include actual password in repo/docs): `postgresql://billing_app_login.eopbuxayflecxeusvhyi:<PASSWORD>@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require`. `postgresTls.ts` enforces certificate verification. Use only this least-privilege login, never `postgres`, for application runtime.
- Added PostgreSQL 17 to the matrices in `.github/workflows/cloud-auth-integration.yml` and `.github/workflows/postgres-schema-validation.yml`; commits: `e1f83e9ef2312698b0937b24b100430f94795a9f`, `e9f5bf33fec3eab77742bbfbf2b5c4edf0ebc82e`. Verify resulting Actions runs before claiming PG17 CI success.
- Next: user sets a strong password for `billing_app_login` directly in Supabase SQL Editor (do not send it in chat), then adds encrypted `DATABASE_URL` and plain `BOH_STORAGE_MODE=cloud` to Vercel Production. Only then deploy/verify health, auth, tenant isolation, and CRUD. Production env/deployment has not yet been switched.

---

# Latest continuation — 2026-12-24: Verified secondary-device Cloud snapshot restore

- Repository: `devrupeshgadkhe/Repo_billingOnHands`; branch `main` only. Scratch repository unused. Quotations untouched.
- Latest application source SHA: `d950a59a94e73826315347136bac0597228b22e0`. App version remains `1.1.298` (automated version commit `56a1dd3cf6ae5a0a096a0473310260ff74f7a962`). The source SHA is the latest non-version application/UI/test change; latest commits after it are not expected.
- Read and re-audited the existing cloud snapshot GET endpoint, snapshot table/RLS, local backup restore route, SQLite/JSON persistence and inbound inbox. No duplicate snapshot endpoint or restore engine was created.
- Added Owner/Admin-only `POST /api/cloud-sync/snapshot-preview`: memory-only cloud login, registered-device snapshot download, strict response shape, SHA-256 verification, exact entity-count reconciliation, migration UUID and positive safe cursor validation. It does not write local business data.
- Preview is refused if this device has operational records or pending/conflicted/rejected outbox entries. This is intentionally fail-closed; do not auto-merge local customer data.
- Settings UI shows the verified entity counts/checksum and requires explicit DialogContext confirmation. It then calls the existing `/api/db/restore` endpoint, which creates a complete pre-restore safety backup before writing JSON/SQLite state, then commits the cursor only after exact entity-count reconciliation. Workspace reloads after success.
- Cursor commit now requires a fresh authenticated snapshot preview held in process memory for at most 15 minutes, with exact checksum/count/cursor match. It cannot be advanced by an arbitrary Owner/Admin POST without a fresh preview; successful commit consumes the preview.
- SQL RLS regression coverage now explicitly asserts that only the authorized remote shop can read its own snapshot checksum/payload/cursor metadata. No schema migration/DDL changed.
- Important commits:
  - `e74302ba9c9e6117dfe60c3a730fe2d56a574093` — authenticated, verified cloud snapshot preview.
  - `0ddeecd4b903c54045dc6fb058fa236a72fafb4b` — require local Owner/Admin.
  - `f69d449391c9f7472b2436908201f2d98a1c5f49` — Settings preview + explicit restore UI.
  - `2995cec849960d380c89aed6b7dd21b00fab918f` — route/checksum/count/authorization tests.
  - `7d26e0a6b28e75d8f971d198c611943d05d22653` — PostgreSQL CI test registration.
  - `b8aca880ffb075a5b154aef328db7e6a958c3de4` — snapshot RLS metadata assertion.
  - `d15833d463761a0a47484cabb76237b704c8cd3b` — frontend CI test registration.
  - `6f3b845401136f948d4332870669e1017848761a` — require fresh verified preview before cursor advancement.
  - `4903cbee4dbd696e8b19c8d5b555e9220048c661` — regression test for cursor replay/preview requirement.
  - `d950a59a94e73826315347136bac0597228b22e0` — app confirmation dialog + workspace reload.
- CI:
  - Cloud Frontend Validation #439, run `51586681883`: SUCCESS. TypeScript, new snapshot route tests (6/6), Cloud API suite (266 total; 264 passed, 0 failed, 2 pre-existing skipped), local + Cloud build, Vercel bundle, Cloud API bundle, and browser E2E (9/9).
  - Cloud Authentication PostgreSQL Integration #622, run `51586660085`: SUCCESS on PostgreSQL 15 and 16. Both matrices passed schema runner, RLS/tenant isolation, cloud API tests, local sync tests, new snapshot preview/cursor tests (6/6), sync advisory-lock concurrency, browser business workflows (9/9), local desktop-to-cloud orchestration E2E, and real PostgreSQL auth integration.
  - PostgreSQL Schema Draft Validation #130, run `51586232969`: SUCCESS on PostgreSQL 15 and 16, including updated snapshot RLS metadata assertion.
  - Previous Windows Electron #638 / run `51583435219`: SUCCESS (installer, SQLite smoke, latest.yml, release upload). Latest Windows Electron #646 / run `51586681910`: PENDING with no job started at latest check. Do not claim the current source SHA has a new Windows installer until #646 completes.
  - Earlier frontend/auth/schema runs were cancelled by subsequent rapid pushes and superseded by #439/#622/#130. No failing tests were skipped or weakened.
  - Vercel status checks still FAIL for `repo-billing-on-hands` and `billing-on-hands-cloud-migration` with `build-rate-limit`. No production deploy was attempted.
- Safety: no production DB/customer data, Supabase schema/data, Vercel deployment, secrets, or LAN settings changed. Only SQL test documentation was changed. LAN remains loopback-only.
- Readiness estimate updated after verified capability: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%. This reflects a real but bounded secondary-device restore capability; it does not imply automatic inbound entity merge, full conflict resolution, LAN readiness or production deployment readiness. Do not add a flat 5% for every commit.
- Next highest-priority task: entity-specific inbound delta review/apply with immutable invoice/payment/stock invariants, conflict resolution UX, duplicate/replay protection and backup/rollback tests. Keep automatic live merge disabled until these pass.

---

# Latest continuation — 2026-12-24: Safe single-shop bootstrap guard

- Work only in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Quotations were not changed; no scratch repository.
- Latest application source/test SHA: `059ca10b27d6fb544ca6f8159150601a7622693d`; automated app version: `1.1.296` (version commit `56bb76e9c041f32254b2d500dda7e470973a473a`). Later main commits, if any, are documentation-only.
- Audited the existing snapshot download route and existing local inbound staging. They already exist; neither was reimplemented.
- Fixed a critical bootstrap safety gap: a different device could otherwise attempt a second full-shop bootstrap upload. Bootstrap now takes a shop-scoped PostgreSQL transaction advisory lock, preserves successful idempotent replay, and rejects a new bootstrap when a snapshot already exists with `409 SHOP_ALREADY_BOOTSTRAPPED`. The rejected idempotency reservation is removed. This prevents a secondary device's empty/local-only database from replacing the established cloud snapshot.
- Local sync now surfaces an actionable error: do not upload this device's local DB; download/restore the existing cloud snapshot first. No automatic snapshot application was added.
- Regression coverage proves the original bootstrap succeeds, the same idempotency retry returns the cached success, a separately registered second device cannot replace the snapshot, and the rejected reservation is cleaned up.
- Relevant commits:
  - `5ca01f79bfbaabc5f944d168f88a212caf153906` — shop-scoped bootstrap advisory lock.
  - `4cd570df227d8d1350b3a421572db9e6e879779b` — reject a second shop bootstrap.
  - `1d52ec25ed3003cb263ed9ceb0c3c208b9d352d2` — secondary-device overwrite regression test.
  - `060e9f9354a3eaa3c93a38bbae241c6a49d1626d` — local sync conflict explanation.
  - `059ca10b27d6fb544ca6f8159150601a7622693d` — preserve idempotent retry semantics in the test mock.
- CI:
  - Cloud Frontend #432, run `51583435218`: SUCCESS. TypeScript, API suite (266 total; 264 passed, 0 failed, 2 skipped), local/cloud builds, Vercel/Cloud bundles, and 9/9 browser E2E passed.
  - Cloud Authentication PostgreSQL #616, run `51583435252`: SUCCESS on PostgreSQL 15 and 16. Both matrices passed schema/migration runner, RLS/tenant isolation, cloud unit tests, sync concurrency, business workflow browser tests, local desktop-to-cloud orchestration E2E and auth integration.
  - Earlier Cloud Frontend #431 (`51583300718`) failed because the new test mock treated expired-idempotency cleanup like rejected-reservation cleanup; fixed in `059ca10...`, and #432 passed. The initial Cloud Auth #615 (`51583300692`) was superseded by #616 after the test-mock correction.
  - Windows Electron #638, run `51583435219`: PENDING / no job had started at the latest check. Do not declare the whole batch complete until it passes.
  - GitHub commit status still reports Vercel checks failed for both `repo-billing-on-hands` and `billing-on-hands-cloud-migration` with `build-rate-limit`. These are not application test passes and no production deployment was attempted.
- Safety: no migration DDL, production DB/customer data, production Vercel/Supabase deployment, secrets, or LAN exposure changed. LAN remains loopback-only. Quotations untouched.
- Readiness stays evidence-based: Local 70%, Cloud 55%, LAN 0%, Production Operations 30%, Client Delivery 63%, Overall 50%. This guard closes a data-overwrite hazard but does not complete secondary-device snapshot download/restore or entity-specific inbound apply; do not award an arbitrary +5% for a push.
- Next single priority: complete authenticated secondary-device snapshot download + safe local restore/staging, with backup-before-restore and replay/conflict tests. Do not add automatic live merge until entity-specific accounting/stock invariants are implemented and tested.

---

# Latest continuation — 2026-12-24: Desktop-to-Cloud inbound sync

- Work only in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. No scratch repository. Quotations were not changed.
- Latest application source SHA: `66dbfcc5b85449039d3628e86f742d000207d876`; automated application version `1.1.295`. Main has documentation-only commits after this source SHA.
- Main feature: local desktop sync now pulls remote delta pages after the existing bootstrap/push phase and durably stages them in `sync-inbox.json`. It does NOT auto-apply remote payloads to the live billing database.
- Pull page bounds: 10 changes and 20 MB per page; maximum 10 pages per run. The local inbox is capped at 5,000 entries / 50 MB. Cursor advancement occurs only after atomic inbox persistence succeeds. Repeated sequence + same payload is idempotent; same sequence + changed payload fails closed.
- Inbox writes use a same-directory temporary file and atomic rename. Corrupt inbox records block status/pull instead of being silently discarded. The local sync endpoint serializes sync-now runs in-process and returns 409 for overlap.
- Settings now reports queued local outbox changes and remote inbox changes pending review. Sync result reports newly staged inbound changes and whether more pages remain.
- PostgreSQL RLS test `docs/sql/tests/009_selective_cloud_sync_tests.sql` now checks remote device pull-cursor advancement and proves a local-only device cannot advance a cloud cursor.
- First-run owner setup policy: a custom owner credential can replace the documented temporary `admin/admin123` account only when there is exactly one such owner and no business data. Existing real owner credentials or any populated/multi-user store remain protected.
- Local session resolution now prefers the local session cookie / explicit local-session token before a different Authorization bearer token. This permits a developer bearer token and the local owner session cookie to coexist without bypassing owner-session authorization. The developer portal remains behind the owner-session gate and also enforces its own developer token.
- Cloud Authentication CI now runs the actual local desktop-to-cloud sync orchestration E2E and dedicated first-run owner / developer-auth tests. E2E verifies setup, enrollment, local activation, bootstrap/push, remote pull staging, cursor/status, and rejection of overlapping sync calls.
- No schema migration/DDL was changed or applied. No production database/customer data, production deployment, secrets, or LAN exposure was changed. LAN remains loopback-only. No Quotations work was repeated.

## Verified CI for source SHA 66dbfcc5b85449039d3628e86f742d000207d876

- Cloud Frontend Validation #611, run `51579327843`: SUCCESS.
- Cloud Authentication PostgreSQL Integration #611, run `51579328064`: SUCCESS on PostgreSQL 15 and 16. Both matrices passed migration/RLS, auth, tenant/shop isolation, concurrency, business workflow browser tests, first-run owner policy tests, developer control-plane auth tests, local sync cursor tests, and the new desktop-to-cloud E2E.
- New desktop-to-cloud E2E passed on both PostgreSQL versions.
- Windows Electron #633, run `51579328049`: SUCCESS. Windows executable packaging, Electron + SQLite smoke, `latest.yml` validation and GitHub Release upload all passed.
- Release `v1.1.295` (`Billing On Hand v1.1.295`) is published with `BillingOnHand-Setup-1.1.295.exe` (132,305,762 bytes) and `latest.yml`. Release ID `496056328`.
- The Windows workflow auto-created version commit `2e4814376fc0eebb3b6e2afcf6728e0215922ed5` (`v1.1.295`). Run #633 built source SHA `66dbfcc5b85449039d3628e86f742d000207d876`; documentation-only commits later advanced main HEAD without changing application source.

## Important implementation commits

- `19ed2a3f9b7103e46b2b719236bd0893e23d5e59` — durable inbound delta staging.
- `74f23e7a029847fc792c912db6c876011ba3398b` — inbox tests.
- `e1a10c47da89752dc83426d3a7bf93f26f0694e9` — Settings inbox visibility.
- `58631ca321d1c5fdbd3f87251428a728a19dcd4e` — pull cursor RLS tests.
- `018e3c3277fbd51837abe548078dd41d5bbf7cc8` — fail-closed inbox validation.
- `d6f9cb54d664ca94a60989e16dae48f8a8631795` — 10-change / 20 MB pull pages.
- `9f6c24ce70842b5fa9d1cd4e1fd2b67e69aa9446` — concurrent sync guard.
- `d38dde4eed71e4e78a27013d619a936dc8704172` — safe temporary-owner replacement policy.
- `514a391b74deeb149f1f450f57f00d5862e786c8` — local session cookie precedence with a developer bearer token.
- `66dbfcc5b85449039d3628e86f742d000207d876` — final enrollment E2E fixture aligned to username/password fields.
- `2e4814376fc0eebb3b6e2afcf6728e0215922ed5` — version v1.1.295.

## Known remaining work / next priority

- Windows #633 is complete and release v1.1.295 is published; next focus is cloud snapshot bootstrap and inbound apply/conflict resolution.
- Implement safe new-device cloud snapshot bootstrap/download; a new device must not upload an empty local database over an already bootstrapped shop.
- Implement entity-specific inbound apply/merge, stock/accounting conflict resolution, retry/replay recovery and review/resolve UX. Inbox staging is not full multi-device sync.
- Add backup/restore coverage for sync sidecar files and a defined device inactivity-expiry policy.
- Keep LAN loopback-only until pairing, origin, firewall, multi-client, concurrency and backup/restore security tests are complete.
- Readiness estimates remain evidence-based: Local 70%, Cloud 55%, LAN 0%, Production Operations 30%, Client Delivery 63%, Overall 50%. Do not add an arbitrary 5 percentage points per commit; only change overall/client-delivery scores when a complete production capability is verified. The inbound staging foundation advanced, but automatic apply and new-device snapshot bootstrap are still missing.

# Latest verified continuation — 2026-12-24

- Repository/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only.
- Latest main HEAD at handoff update: `090c253fcea914a6218fb26942b52c23678cb910`.
- Application source fix SHA: `019d741bea5dbc540d50ebff34865f6583539cf1`.
- Current application version: `1.1.285` (automated version commit `090c253fcea914a6218fb26942b52c23678cb910`).
- Latest Cloud Frontend Validation #396, run `51572535678`: SUCCESS. TypeScript, developer-session tests, 266 Cloud API tests (264 passed, 2 skipped, 0 failed), local/cloud builds, Vercel bundle, dedicated Cloud bundle, and 9/9 browser E2E passed.
- Latest Cloud Authentication PostgreSQL Integration #580, run `51572535934`: SUCCESS on PostgreSQL 15 and 16. Both matrices passed schema/migrations, RLS tests, Cloud unit tests, migration-history checks, local-to-cloud cursor tests, advisory-lock concurrency tests, browser workflows, tenant/shop isolation, catalog/stock integrity, restaurant order lifecycle, and real PostgreSQL auth API integration.
- PostgreSQL Schema Draft Validation #128, run `51572044413`: SUCCESS on PostgreSQL 15 and 16 (51/51 steps each); includes expanded sync-table RLS test coverage.
- Windows Electron #600, run `51572535724`: IN PROGRESS at Windows executable packaging. Completed so far: dependency install, automated version/tag, offline SQLite/local network policy tests, TypeScript, web/backend build, icon validation. Installer packaging, Electron SQLite smoke and release upload remain pending. Do not claim the overall batch fully complete until this run concludes.
- Intermediate failures were fixed, not suppressed: #392 TypeScript baseVersion narrowing; #393 parser-test CSRF expectation and checksum error-code contract; #395/#579 invalid entity-ID control-character regex. Final fixes are included in source SHA `019d741...`; final Cloud #396 and PG #580 pass.
- New files: `src/server/cloud/syncPayloadValidation.ts`, `src/server/cloud/syncPayloadValidation.test.ts`.
- Changed: `src/server/cloud/cloudServer.ts`, `src/server/cloud/cloudServer.test.ts`, `src/server/cloud/syncRoutes.ts`, `src/server/cloud/syncRoutes.test.ts`, `docs/sql/tests/009_selective_cloud_sync_tests.sql`.
- Bootstrap request limit is 50 MB on the dedicated Cloud API; incremental push 2 MB; other Cloud API JSON requests remain 1 MB. Vercel platform ingress limits may be lower and chunked bootstrap remains a separate requirement.
- Added iterative JSON depth/node/array/string/object-key validation, strict mutation DTO checks, clear 400/413 parser responses, and PostgreSQL RLS visibility coverage across `client_sync_devices`, `sync_shop_watermarks`, `sync_inbox`, `sync_change_log`, and `shop_sync_snapshots`.
- No migration DDL was changed or applied. No production database/customer data, Supabase/Vercel deployment, secrets, or LAN exposure was changed. LAN remains loopback-only. Quotations were not reworked.
- Existing Cloud Sync status UI remains read-only; this batch does not complete the desktop-to-cloud sync client orchestration.
- Next priority after Windows #600: implement/verify the actual local desktop outbox → cloud bootstrap/push/pull/retry/conflict/recovery workflow with Electron and PostgreSQL end-to-end tests. Define cloud device inactivity-expiry policy separately before adding expiry semantics.

## Latest verified progress — Cloud Sync status and RLS coverage (2026-12-24; Windows CI pending)

- Reconciled live main and updated the previous Cloud Sync batch. Current main HEAD at this note: e6aa202e4335e4f97222a7c264d509a12bf24715 (automated v1.1.281 version commit). The last application source/UI commit is fb3ee83e1ae518061bd319b2469d7be533edeff7; the latest SQL test fixture commit is b5d3b6268786bf6050e3beaf922fc1a0a3d62fcc.
- Cloud workspace frontend now calls the existing authorized GET sync-status endpoint for the selected tenant/shop and shows remote-plan eligibility, subscription status, bootstrap migration state and latest sequence. The view is read-only. The client safely handles incomplete/malformed status responses and clears stale requests on selection changes.
- Backend API test coverage now verifies sync status denies unrelated tenant and unassigned shop contexts (403). Existing local-only entitlement and remote multi-device sync tests remain intact.
- SQL test docs/sql/tests/009_selective_cloud_sync_tests.sql now verifies actual billing_app_runtime RLS on sync_shop_watermarks: remote shop sees only its own row, cross-shop and local-only contexts see no rows, and local-only writes are denied. Fixtures use unique synthetic IDs to avoid collision with the global RLS suite. No migration/schema DDL was changed or applied.
- Relevant commits: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1 (frontend status/API negative tests/RLS test foundation); 65da1dae8be2925767a03ca24641ac6b7f2d40b1 (initial SQL quote repair); b0e140be201f569f6153ed953fc46d8a961dc71e (named dollar quote repair); fb3ee83e1ae518061bd319b2469d7be533edeff7 (UI defensive rendering and service-centre E2E sync-status fixture/assertions); b5d3b6268786bf6050e3beaf922fc1a0a3d62fcc (unique SQL fixtures).
- CI verified:
  - Cloud Frontend #383 (51570184333) SUCCESS: TypeScript, developer-session tests, Cloud API tests, local/cloud production builds, Vercel/API bundles, bundle checks and browser E2E. All 9 Cloud browser tests passed, including the service-centre flow with the new sync-status UI assertion.
  - PostgreSQL Schema Draft Validation #127 (51570245718) SUCCESS: PostgreSQL 15 and 16 each passed all 51 steps.
  - Cloud Authentication PostgreSQL #566 (51570245614) SUCCESS: PostgreSQL 15 and 16 each passed all 28 steps, including migration runner, RLS inventory, selective cloud sync entitlement/RLS test, Cloud API tests, sync cursor/concurrency tests and browser workflows.
  - Windows Electron #587 (51570184454) IN PROGRESS on the latest branch head refreshed by the workflow. Local SQLite/network/security tests, TypeScript, Web/API build and icon validation passed; Windows installer packaging remains in progress. Do not mark the entire batch complete until #587 completes installer, Electron SQLite smoke and release upload.
- CI failures during development were investigated and corrected, not hidden: #124/#563 failed due malformed anonymous SQL dollar quoting; #125/#564 failed due an extra delimiter character; #126/#565 failed due fixed fixture IDs colliding with the earlier global RLS suite. #127/#566 now pass. Cloud #382 failed because an existing E2E route mock returned an incomplete sync-status object and the new UI dereferenced missing fields; the UI now handles incomplete responses and the E2E mock explicitly returns the API contract; #383 passes 9/9. Windows #580 from the prior Developer Session batch was a version-push race, superseded by #585 SUCCESS.
- No production DB/customer data, production migration, Supabase/Vercel deployment, secrets, release channel or local persisted data changed. LAN remains loopback-only; JSON remains default; SQLite opt-in. Quotations implementation was not changed; the existing quotation regression E2E was only run as part of the normal Cloud suite.
- Next task after Windows CI: audit Cloud Sync mutation/bootstrap DTO allowlists, payload bounds and device revocation/expiry end-to-end. Do not infer that a read-only sync status panel means full desktop-to-cloud sync delivery is complete.

## Production readiness checkpoint (unchanged; estimates, not test coverage percentages)

- Local Single-PC / Electron: 70%
- Cloud SaaS: 55%
- LAN Host/Client: 0% (loopback-only)
- Production operations: 30%
- Client delivery readiness: 63%
- Overall production readiness: 50%

## Latest batch — Cloud Sync entitlement visibility and runtime RLS verification (2026-12-24; CI pending)

- Baseline after the Developer Portal session batch: main 15f2a7f7061eaa6ac4f226af54aa6d45347d24e2; its verification completed: Cloud #381 (51568009253) SUCCESS (17/17 steps) and Windows Electron #585 (51568022115) SUCCESS (20/20 steps, including installer, SQLite smoke and release upload). The latest auto-version checkpoint before this batch was 91ddb71c72f52f491f4cc07d3b68bda343a8e713 (v1.1.279).
- Audited Cloud Sync route authorization, API tests, migration 016 RLS policies, migration 017, sync concurrency tests and the Cloud workspace frontend. The sync status endpoint already enforced active tenant/shop membership; however, the Cloud workspace did not expose the selected shop's subscription/sync readiness status. The existing SQL entitlement test only checked the helper function, not the actual billing_app_runtime RLS behavior.
- Frontend: added typed CloudSyncStatus and getSyncStatus() in src/cloud/cloudApi.ts; src/cloud/CloudApp.tsx now fetches the selected shop's status with stale-request cancellation and displays plan, subscription, migration/bootstrap status and latest sequence. It is read-only; no sync mutations or plan changes are exposed.
- Backend/API tests: extended src/server/cloud/syncRoutes.test.ts to assert that sync status returns 403 for an unrelated tenant and a shop without active membership. Existing local-only/remote entitlement and multi-device push/pull tests remain intact.
- Database verification: extended docs/sql/tests/009_selective_cloud_sync_tests.sql with synthetic fixed fixtures and actual runtime-role checks against sync_shop_watermarks: authorized remote shop sees only its own watermark; cross-shop and local-only contexts see none; local-only write is denied. No schema migration was changed or applied.
- Source commit: 61f80d9bed5a9ab8955cf380ad87f62dd55a38e1 (feat(cloud): expose sync entitlement and verify sync RLS). First SQL-test attempt failed in #124 (51569815306) and #563 (51569629615) because the generated test had malformed anonymous dollar-quote terminators; corrected with named dollar quoting in 65da1dae8be2925767a03ca24641ac6b7f2d40b1 (test(db): fix sync RLS SQL test quoting). These failures were test-script syntax, not migration/schema failures; do not hide them.
- Automated release version commit ab2501b0f9fea0d7fe4a296e4b922a818ee150a0 bumped to v1.1.280. At documentation update time, main HEAD was 65da1dae8be2925767a03ca24641ac6b7f2d40b1.
- CI for the source batch: Cloud Frontend #382 (51569629602) IN PROGRESS (TypeScript, production builds, Vercel/API bundles and bundle syntax checks passed; browser E2E running); Windows Electron #586 (51569629618) IN PROGRESS (local security/SQLite/network tests, TypeScript, web/API build and icon checks passed; installer packaging running); PostgreSQL Schema Draft Validation #124 (51569629628) FAILED only in the SQL test quoting and has been superseded by #125 (51569815306) QUEUED; Cloud Authentication PostgreSQL #563 (51569629615) FAILED at the same SQL test and has been superseded by #564 (51569815268) QUEUED. Do not declare this batch complete until #382, #586, #125 and #564 finish successfully.
- No production DB/customer data, Supabase production migration, Vercel deployment, secrets, release channel, or local persisted data changed. No production schema migration was modified. JSON remains default; SQLite opt-in; LAN remains loopback-only; Quotations untouched.
- Next after CI: inspect Cloud Sync bootstrap and mutation DTO allowlists/size limits, and confirm sync client/device lifecycle integration end-to-end. Do not assume the Cloud workspace status card means local desktop-to-cloud sync has been fully productized.

## Latest batch — Developer Portal session expiry and revocation (2026-12-24; CI pending)

- Reconciled live `main` and read the handoff/work log before coding. The prior Cloud Sync / Developer bootstrap employee-authorization batch is now CI-verified: Cloud Frontend #376 (`51563865489`) SUCCESS and Windows Electron #579 (`51563865453`) SUCCESS, both on source `ac052672ad1892072a9b0bea22f767f211e031a1`. Windows completed installer packaging, Electron SQLite smoke and release upload; Cloud browser E2E completed.
- Audited `src/server/cloudEnrollmentRouter.ts`, `licenseService.ts`, local developer auth integration, `CloudEnrollment.tsx`, migration 017 and existing tests/history. Found a revocation/expiry bypass: the router stored issued tokens in an in-memory map with a 12-hour expiry, but fell back to stateless signature verification when a token was absent from the map. That fallback made explicit revocation ineffective and allowed tokens to remain accepted after process restart/map loss.
- Added `src/server/developerSessionStore.ts`: issued tokens must exist in the active registry; expiry is checked at every authorization; expired records are pruned; one token can be revoked without affecting other sessions. Removed stateless-token fallback from Developer Portal authorization. A server restart now invalidates outstanding developer sessions (users must sign in again), intentionally favoring revocation safety over cross-process stateless persistence.
- Added `POST /api/enrollment/logout` to revoke the current developer bearer token. The Developer Portal Sign Out button now calls this endpoint before clearing in-memory UI state. The developer token remains memory-only in the browser; no localStorage persistence was introduced.
- Added deterministic tests in `src/server/developerSessionStore.test.ts` for active resolution, exact expiry boundary, single-token revocation, invalid issuance and expired-session pruning. Added this test to both Cloud Frontend Validation and Windows Electron local security test steps.
- Commits: registry `061d0730f7bb3a6ba95ab68992a6513e42527336`; tests `8c6b9638b46685416eb0e382ecf6efd48429fef2`; router enforcement/logout `cc5ff91ba0081ed0e4b3d1a51f2f38a5cb297fb3`; Developer Portal UI logout `353146e78499efa43d0b26d30c3e82672c7f90fe`; Cloud CI test registration `2e81c060cc86e5a6281b229b94f782299bfc1406`; Windows CI test registration `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`.
- Latest `main` HEAD: `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`. Latest application change: `353146e78499efa43d0b26d30c3e82672c7f90fe`; latest router/security source: `cc5ff91ba0081ed0e4b3d1a51f2f38a5cb297fb3`. CI pending: Cloud #377 (`51568009253`) queued on test-registration commit `2e81c060...`; Windows #580 (`51568022115`) pending on latest main `15f2a7f...`. Older runs on intermediate commits were superseded/cancelled, not failures. Do not declare this batch complete until both latest relevant workflows pass.
- No DB migration or schema change was needed: session registry is deliberately process-local; no production database, customer data, Supabase deployment, Vercel deployment, secrets or release channel was changed. No destructive operation. LAN remains loopback-only; JSON remains default and SQLite opt-in; Quotations untouched.
- Next priority after CI: audit Cloud Sync v2 tenant/shop authorization and migration 016/017 RLS/capability boundaries against route handlers and integration tests. Do not apply migrations to production without approval.

## Latest batch — cloud sync and developer bootstrap authorization (2026-12-24; CI pending)

- Re-read this handoff/work log and reconciled live `main`: HEAD before this batch was `8108d768345fae2ab498f1beac8f044ab48951cd` (automated version-only v1.1.276 commit; its source parent is `d5142ba5cf8fe26708ed1883d3a1efd940b69318`). The previous diagnostics/LAN discovery batch is now CI-verified: Cloud #372 (`51559959094`) SUCCESS and Windows #574 (`51559959045`) SUCCESS, including installer, Electron SQLite smoke and release upload.
- Audited the 9 local Cloud Sync routes and 8 Developer Enrollment routes. Found employee sessions could read the full sync outbox/bootstrap package, call sync/activation/subscription operations, inspect developer status, attempt first-run developer-admin claim and brute-force developer unlock. Customer registry read/write and local-instance apply already require a developer token; those checks were retained.
- Extended `src/server/localModulePermissions.ts`: every `/cloud-sync/*` endpoint and `/enrollment|developer/(status|claim-admin|unlock)` now has an explicit Owner/Admin-only policy. This is enforced after live local session auth and before the mounted router; ordinary Settings permissions cannot override it.
- Added route policy tests covering all 9 Cloud Sync endpoints and both Developer Portal mount prefixes for Owner/Admin allow and Manager/Cashier denial. Extended Electron smoke to assert employee HTTP 403 for Cloud Sync status/outbox/bootstrap/sync/license operations and Developer status/claim/unlock.
- `src/components/SettingsView.tsx` now hides Cloud Plan & Sync controls and skips AI/server/cloud status requests for non-owner employees. The Cloud validation workflow now triggers for `src/components/**` and `src/App.tsx`. No database migration or persistent data shape change; no production DB/customer data, deployment, secrets or LAN binding changed. LAN remains loopback-only; JSON default/SQLite opt-in; Quotations untouched.
- Source commits: policy `fc4c70060b46897a9946bdc9ea70c6a25f5a1046`; unit tests `a38aad3a268866601eb798719a54d22e73b5fd4e`; Electron smoke `bd5c80d73081f51e54fe79b6bb98e3d91dbfd90f`; employee UI gating `cb1b95c3b274734806efaf0a9edeb150392da883`; Cloud workflow UI path coverage `ac052672ad1892072a9b0bea22f767f211e031a1`.
- Latest-source CI after UI/CI workflow changes: Windows #579 (`51563865453`) PENDING with no job assigned yet. Cloud #376 (`51563865489`) IN PROGRESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`: TypeScript, Cloud API tests, local/cloud production build, Vercel bundle, dedicated Cloud API bundle and bundle syntax checks PASSED; Chromium install is running and browser E2E remains. Earlier #577 (`51563645678`), #578 (`51563824005`) and Cloud #375 (`51563645739`) were superseded/cancelled by newer commits, not test failures. No failing assertion observed in this batch; latest Windows installer/Electron smoke/release still pending.
- Next: finish CI, then audit the cloud sync v2 tenant/shop endpoints and developer authorization/session expiry/revocation separately. Keep production DB untouched; no production deployment without approval.

## Latest batch — employee access controls for AI diagnostics and LAN discovery (2026-12-24)

- Live main was reconciled before implementation. Previous employee bootstrap projection is CI-verified: Cloud #368 (`51557575993`) SUCCESS and Windows #570 (`51557575879`) SUCCESS; Windows #569 (`51557467199`) also SUCCESS. Each Windows run completed the SQLite/local security tests, TypeScript, Web/API build, installer packaging, Electron smoke and release upload.
- Audited all 83 direct `/api` route registrations in `server.ts`, the route-level guards and the Liquor, Local Device, Cloud Enrollment and Local Sync routers. The previous module gate left unknown paths session-only. Found unclassified AI diagnostics/key-pool status and key-test endpoints, AI parsing routes, and LAN server discovery.
- Extended `src/server/localModulePermissions.ts`: invoice scanners now require `purchases.create`; item-list parsing requires `items.create`; AI engine/quota diagnostics, Munimji pool status/key tests, and LAN server discovery are explicitly Owner/Admin-only. Owner/Admin bypass remains; staff cannot gain these operations by enabling ordinary Settings permissions.
- Added unit coverage in `src/server/localModulePermissions.test.ts` for parser mapping and Owner/Admin-only decisions (including Manager/Cashier denial). Extended Electron smoke in `scripts/electron-smoke-test.cjs` to assert employee HTTP 403 for Munimji status/key testing, AI engine signature/quota and LAN server info. No production DB, persisted data, schema/migrations, cloud deployment, secrets or LAN binding changed. LAN remains loopback-only.
- Commits: initial helper `526d3dd357de90006d8d2619515ed13b38e55a24`; regex correction `49ef6ef393f61bd2dbfae12bbcdeefef23dc1674`; route tests `e0be9a35b7f3ec3df8772d83a3a0e6e0e42cfa04`; Electron smoke `d5142ba5cf8fe26708ed1883d3a1efd940b69318` (latest application source).
- CI for latest source `d5142ba5cf8fe26708ed1883d3a1efd940b69318`: Cloud #372 (`51559959094`) is IN PROGRESS; TypeScript and Cloud API unit/integration-safe tests have PASSED, production build is running, Vercel/API bundles and browser E2E remain. Windows #574 (`51559959045`) remains PENDING with no job assigned yet. Do not call this batch complete until both workflows finish, especially Windows Electron smoke and release. No failing assertion observed so far.
- Remaining: broad route audit is not a proof that every nested DTO and every mounted router is fully least-privilege. Continue with a route-by-route coverage matrix and integration tests; investigate Cloud Sync/Enrollment/Developer auth separately. Do not change Quotations. Keep loopback-only.

## Latest batch — role-based local bootstrap data minimization (2026-12-24)

- Previous local module capability batch is now fully CI-verified: Cloud Frontend #364 (`51555130999`) SUCCESS (15/15 steps) and Windows Electron #564 (`51555130940`) SUCCESS (20/20 steps, including installer, Electron SQLite smoke, release metadata and GitHub Release upload), both on application source `6696ed81b13fe24b5fce7b968bb99241c3801b50`.
- Implemented `src/server/localDatabaseProjection.ts` and mounted it on `GET /api/db`. Owner/admin retain full state (user directory still password-hash-redacted); non-owner employees now receive only arrays permitted by their exact module `view` capabilities. User directory is omitted from employee bootstrap and remains available through the separately protected `/api/users` endpoint. Sales/purchase invoices and liquor purchases/sales/returns/payments are filtered by their respective capabilities; liquor product purchase-cost fields and excise license number are redacted when not authorized; daily closings, rate cards, supplier ledgers and audit logs are restricted.
- Added `src/server/localDatabaseProjection.test.ts` with owner/admin bypass, module-by-module filtering, invoice type separation, liquor sub-ledger/cost redaction, no-permission defaults, custom manager permissions and non-mutation checks. Extended Electron smoke fixture with a limited cashier and assertions that only granted data is returned. Windows CI now explicitly includes this test file.
- No frontend component change was necessary: the projection preserves the existing `DatabaseState` response shape using empty arrays for denied collections; App bootstrap continues using the same contract. No DB migration/schema change is required because this is an API response projection over the existing JSON/SQLite DatabaseState envelope; persisted data is never rewritten.
- Commits: projection helper `ee80c79ab421798cec359a531ed5ceb733e274d0`; projection tests `1d6dbac36297620f87b467f27d0603d84f65a664`; server route integration `a6f209f55a41f27c39bb24291168c8819c2aec3b`; Windows test registration `7886adbfd74c3ed64d7f4b9f6fae6b12af477d75`; Electron smoke coverage `86f39ec2c6dd42fd32fae0ab5bea12195a65e1d5`; TypeScript union correction `3ed39cbd1570d5b51d5cf44784077c9e537917f7`.
- CI update: Windows #565 (`51557321786`) FAILED at TypeScript on the initial helper-only commit: `localDatabaseProjection.ts(36,63)` referenced `settings`, missing from `LocalPermissionModule`. Corrected by adding `dashboard`, `access_control`, and `settings`; no tests were weakened. Cloud #368 (`51557575993`) is SUCCESS on `3ed39cbd1570d5b51d5cf44784077c9e537917f7`, all 15 steps passed (TypeScript, Cloud API tests, builds/bundles, browser E2E). Windows #569 (`51557467199`) refreshed to latest branch head before versioning: its auto-version commit `c0553edbb9200f65fcacbe97d339936a6dc17ea3` has parent `3ed39cbd...`; local security/SQLite/network tests, TypeScript, Web/API build and icon validation passed; Windows packaging remains in progress and Electron smoke/release are pending. Windows #570 (`51557575879`) remains pending for the same source SHA. Do not declare batch complete until the latest-source Windows installer + Electron smoke/release is successful.
- Earlier Cloud run #367 (`51557467143`) was cancelled by the newer fix commit; Windows #569 remains active in installer packaging after refreshing to the latest source. Superseded Windows runs #566–#568 and Cloud #366 were cancelled by newer commits; not failures.
- No production DB/customer data, migrations, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.
- Remaining review: role projection is now enforced for the `/api/db` bootstrap, but continue auditing dedicated endpoints and nested module DTOs for any path that bypasses the same capability model. `GET /api/db` filtering does not replace per-route authorization.

# Billing On Hands — Authoritative AI Handoff

Last reconciled: 2026-12-24 (Asia/Kolkata)
Repository: https://github.com/devrupeshgadkhe/Repo_billingOnHands
Branch: `main`
Purpose: durable continuation state. Read this file and the latest entry in `docs/AI_WORK_LOG.md` before coding. This file takes precedence over stale historical status text elsewhere; preserve older audit files as history.

## Non-negotiable project identity and safety
- Work ONLY in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. Never use the scratch repository `Billing-On-Hands-2.0`.
- Existing product: Billing On Hands; React + TypeScript + Vite, Express/Node API, Electron Windows installer, local JSON + opt-in SQLite, cloud PostgreSQL/Supabase and Vercel entry points.
- Do not change production database/schema/customer data or perform production deploys without explicit approval. No destructive migration, reset, data wipe, secret rotation or release-channel change without approval.
- Never commit secrets, credentials, real customer data or database dumps.
- Preserve existing behavior, tests, local JSON compatibility and Electron bridges. Do not weaken/delete/skip tests to get green.
- Keep local API loopback-only until the full LAN security and multi-client acceptance gates below pass.
- Do not mix ClinicFlow or Poultry LMS 360 into this repository.
- User prefers substantial related end-to-end batches, direct safe commits to main, no unnecessary branches/PRs, and concise reports with exact evidence.

## Current in-progress batch — local employee module capabilities (2026-12-24)

- New helper `src/server/localModulePermissions.ts` maps local business API routes to explicit module/action permissions; owner/admin bypass, all other roles require the exact capability to be `true`. Legacy accounts without a stored permission matrix receive the existing role defaults at session resolution.
- Middleware is mounted after the live-session gate and before business route handlers. Mapped route families: items, parties, tables/kitchen consumptions, godowns/stock transfers, offers, quotations, sales/purchases (invoice type aware), challans, transactions, reports and service jobs (sales capability). Liquor routes retain their existing router-level `requirePerm` checks.
- The AI Munimji `/process` endpoint was found to execute universal CRUD writes as well as AI processing; it now requires Owner/Admin, matching the protected `/execute-action` endpoint.
- Tests: `src/server/localModulePermissions.test.ts` covers route mapping, HTTP action mapping, sale/purchase invoice capability selection, strict boolean checks, module isolation and middleware 403/allow decisions. Electron smoke now asserts an employee receives 403 from `/api/munimji/process`.
- Commits: helper `47a664fa20bc234da1a16a6460536cb4143e9254`; unit tests `5c83295bf53fb584d5a5e6500c72e1f978a678e3`; server integration `d2882713c0116c44fe6776eacf7d6a02955ffcd4`; CI test registration `d99974d97f574d561322bf9d35da40604497f978`; middleware tests `c8e45c9e12fd6d68fc16e637c592ac407077c57b`; Munimji owner gate `d10c09e2ad5e4d584597d88daa507352b6881d2b`; Electron smoke assertion `6696ed81b13fe24b5fce7b968bb99241c3801b50` (source HEAD before docs update).
- CI: Cloud Frontend Validation #364 (`51555130999`) is now SUCCESS on latest source SHA `6696ed81b13fe24b5fce7b968bb99241c3801b50`; all 15 steps passed, including TypeScript, Cloud API tests, local/cloud builds, Vercel/API bundles, syntax checks and browser E2E. Windows Run #564 (`51555130940`) remains PENDING behind Windows Run #558 (`51554913876`), which is still building the installer for an earlier helper-only commit. #558 has passed local security tests, TypeScript, Web/API build and icon validation; installer packaging is in progress, with Electron smoke/release pending. Only #564 can verify the latest integration; do not mark the batch complete until #564 finishes.
- Important remaining gap: `GET /api/db` still returns the full business-state payload (password hashes redacted) to authenticated employees. Fine-grained filtering/data minimization of that bootstrap payload is not part of this batch and remains a priority. Also review unclassified local API endpoints before claiming full route coverage.
- No migrations, production DB/customer data, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.

## Latest verified checkpoint — 2026-12-24

- Latest application/source commit: `9d3285e9930b4fede7ef4b79059b711de1f72179`; latest workflow-generated version commit: `4cff021b053c8ffd5285167681d364e1bce9a116` (v1.1.268; parent is the source commit). Subsequent commits are documentation-only reconciliation; always fetch live `main` before continuing. Branch protection remains disabled (`protected:false`).
- Completed a high-priority local API authentication batch. Added `src/server/localApiAuth.ts` and tests: HttpOnly, SameSite=Strict, 30-day local session cookie; cookie parsing/clearing; exact public route allowlist; global live-session gate for local business APIs. Existing localStorage bearer sessions are exchanged through `POST /api/auth/session`; `POST /api/auth/logout` revokes one token. Local JSON/SQLite storage format is unchanged.
- Server enforcement in `server.ts`: all local business API routes registered after first-run setup now require a valid session. Explicit public exceptions are only QR menu/order and health/version. Existing auth, user-directory and device routes retain their own guards. Public registration is closed once an owner exists; the first registered user becomes owner. `GET /api/db` redacts password hashes.
- Owner/admin-only operations now include backup export/list/config/trigger/download/restore, database reset/hard-reset, business and vertical changes, settings, migration import, manual loyalty adjustment and Munimji write execution. First-run setup cannot replace an existing business dataset or replace existing owner credentials.
- Frontend bootstrap in `src/App.tsx` now checks install status first, exchanges a saved session before loading business data, loads `/api/db` only after authentication, and clears local session state on logout/401.
- New/updated verification: `src/server/localApiAuth.test.ts`, `src/server/localSessionStore.test.ts`, `src/server/localBackupRouter.test.ts`, and `scripts/electron-smoke-test.cjs`. Windows workflow now explicitly runs the local API auth test. Electron smoke covers anonymous 401s, employee 403s for owner-only actions, password-hash redaction, setup data-preservation guard and authenticated restore/backup paths.
- Key source commits: `4a927301c5df7924a796508d753a5a53dbbbd5fe` (auth module), `783c2b097fdbb68252602295a6cc4efca7621b29` (server gate), `b82c72dcbbb44a8a042a00da1df8e88179f5126e` (frontend bootstrap), `ec9b2f3476cdcf95f028080f3a7e025f3e58953b` (first-run data guard), `bc55a6d103a230aaac9f731ececa17255790b856` (sensitive owner gates), `9d3285e9930b4fede7ef4b79059b711de1f72179` (latest Electron smoke assertions).
- Cloud Frontend Validation #360 (`51538697851`) SUCCESS, all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`: TypeScript, Cloud API tests, local/cloud builds, Vercel bundle, Cloud API bundle, syntax checks and browser E2E.
- Windows Run #555 (`51538339883`) event SHA is `737fa3f598afe8e67cb0dd2c977bb9aa98272567`, but its successful “Refresh to Latest Branch Head” and generated version commit `4cff021b053c8ffd5285167681d364e1bce9a116` (whose parent is `9d3285e...`) show it refreshed to the latest source. Local security tests, TypeScript, Web/API build and icon validation passed; Windows executable packaging was still running at last poll. Electron smoke and release upload remain pending.
- Windows Run #557 (`51538698060`) is pending on source SHA `9d3285e9930b4fede7ef4b79059b711de1f72179`. Do not declare the batch complete until Windows installer + Electron smoke + release steps finish. Superseded Windows runs #551–#554 and #556 were cancelled by newer pushes; they are not test failures.
- Readiness estimates remain conservative and unchanged pending Windows smoke: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production readiness 50%. Fine-grained server-side employee capability checks across every business route and role-based data minimization are still incomplete.
- No production DB/schema/customer data, Supabase migration, Vercel deployment, secret rotation or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations are complete and were not touched.

## Historical repository checkpoint (superseded by latest verified checkpoint above)
- Default branch: `main`; latest code/release automation HEAD before this documentation batch: `8e548d51b1843198afd8de46b6ef97a6bfe4dc96`. Documentation batch then added `40a33bde` (handoff), `085524b7` (work log), and `10ea0d3e` (continuation prompt); re-read live main HEAD before the next code change.
- Parent application commit: `6c243194ab26f43c0e79dccab186d3aa4e859df9` (paired-device management exposed in Access Control).
- Previous UI commit: `5baf87a2aea9243bf30f6a78448e3f1c7921584f`.
- Latest observed auto-version commit: `8e548d51...`, release version automation message v1.1.250. A separately fetched package.json at the same audit time showed v1.1.251; re-read package.json and branch HEAD before relying on version numbers.
- GitHub reports `main` branch protection disabled (`protected:false`, no required checks). Treat this as a governance risk; do not claim branch protection.
- Run #519 (`51330579798`) for commit `5baf87a...` completed SUCCESS. All 17 workflow steps passed: dependency setup, Electron dependencies, version/tag, SQLite migration/persistence/network policy, Typecheck, Web/API build, icon validation, Windows installer, Electron SQLite smoke, release metadata and GitHub Release upload.
- Run #520 (`51330614092`) for `6c243194...`: COMPLETED SUCCESS. All 17 workflow steps passed, including SQLite/network security tests, TypeScript validation, Web/API build, Windows installer, Electron SQLite smoke, release metadata and GitHub Release publishing.
- Run #518 (`51328150592`) SUCCESS for SQLite auth metadata persistence batch; Run #517 (`51328119603`) SUCCESS. Run #516 (`51326926487`) FAILED on transient Windows EBUSY cleanup; bounded cleanup retry was added and subsequent run #518 passed.
- Repo has a large docs history; several older docs are stale and conflict with newer code and work log. Reconcile by source/tests/latest CI, not by blindly trusting old status labels.

## Product and architecture decisions
- One product with business modes: Restaurant/Cafe, Wine Shop, Grocery/Kirana, Medical/Pharmacy, Service Centre, Krushi Seva Kendra, Poultry/Feed Mixing (and any additional modes already present in source). Do not create separate apps per vertical.
- Target delivery: cloud SaaS plus offline/local use. Local offline customers need Single PC and eventually LAN Host/Client; cloud customers need tenant/shop isolation and multi-device sync.
- Local login preference: Tenant Code + Username + Password, not email-first. Owner creates distinct employee accounts, roles/permissions and branches.
- Local JSON remains default. SQLite is opt-in using `BOH_LOCAL_STORAGE_DRIVER=sqlite`; do not flip default without full regression, migration, recovery and release gates.
- SQLite currently uses a checksummed serialized DatabaseState compatibility payload, plus checksummed `boh_local_metadata`; this is not yet a normalized relational implementation of all business entities.
- Supabase project previously read-only inspected: `nnnjhfdjwkdzwwqnzjiq`, Mumbai `ap-south-1`, ACTIVE_HEALTHY; first six legacy migration filenames matched draft migrations; canonical migration history table was absent at that inspection. Re-inspect before any migration. No production schema/data changes were authorized.
- Vercel live project/deployment was not verified in the latest project checks; do not claim current production deployment.
- Cloud app and local Electron app are separate execution paths; do not assume every local feature has cloud parity.

## Completed implementation — do not re-implement without a demonstrated defect/gap
The following are known completed work areas based on commit history, source notes and CI evidence. "Completed" means do not rebuild from scratch; only add a narrowly scoped fix when current source, a failing test, or an explicit acceptance gap proves it is needed.

### Business functionality
- Core local billing/POS, catalog, parties, purchase/sales workflows, GST/tax, returns, reporting and business-mode support exist in the original application.
- Quotations/Estimates lifecycle and quotation-to-invoice work has been developed. The user explicitly confirms they believe quotation work is complete. Prior Cloud Quotations parity and related payment reversal/sync work are recorded as completed in the accumulated session history. **Do not schedule Quotations as a fresh feature or redo it.** Older audit documents claim missing Cloud Quotations; those are historical and conflict with later work. Before any quotation change, inspect current source, migrations, tests and commits, and report a specific missing acceptance criterion first.
- Delivery Challan foundations and cloud parity/invoice integrity migrations/tests are present.
- Offers/discount schemes and Loyalty Settings, invoice points earning, loyalty ledger/redemption UI/API, BigInt-safe redemption arithmetic, negative-path tests, rounding and challan restrictions have been implemented in prior main commits.
- Wine Shop specialized workflows, Restaurant workflows, Service Centre workflows and other vertical-specific functionality have substantial prior implementation and test history. Do not rebuild whole verticals from old audit gap lists.
- Invoice posting side-effects, payment allocations/reversals and their integrity work have had multiple batches; invoice cancellation/reversal safety audit exists at `docs/INVOICE_CANCELLATION_REVERSAL_AUDIT_2026-12-22.md`. Cancellation must not be treated as safe unless every stock, payment, party, loyalty, offer, challan, restaurant and service-job side effect is reversed atomically and idempotently.

### Local security / offline / Electron work
- Local session tokens are opaque; only SHA-256 token digests are stored at rest; 30-day expiry; legacy token migration; per-user/session revocation.
- User administration routes require a live session and owner/admin or explicitly authorized manager. Manager privilege boundaries and self-update constraints have been hardened.
- Local device registry: SHA-256-only one-time pairing code, 10-minute expiry, replay prevention, device identity and revocation, atomic writes and fail-closed corruption behavior.
- Pairing API: owner/admin code issuance; employee username/password credential exchange; code consumed before issuing device-bound session; device list/revocation routes.
- SQLite metadata table `boh_local_metadata` uses transactional upserts and SHA-256 checksum validation. In SQLite mode, local session digests, pairing codes/device records/revocations persist in SQLite metadata; legacy JSON metadata is imported without deleting original files. Revocation is rechecked during session verification.
- SQLite tests cover metadata checksum tampering, restart persistence of device-bound sessions, pairing and revocation. Windows workflow runs these suites.
- Electron smoke and installer/release workflow has passed in prior runs, including Run #519. This does not certify all customer machine/restore/LAN acceptance.
- Loopback-only network policy and origin/DNS-rebinding checks are present. SQLite mutation serialization is single-process only; do not infer multi-process/LAN locking.

### Pairing endpoint hardening — latest code batch
- Added bounded process-local sliding-window throttling to unauthenticated `POST /api/local-devices/pair`: 8 attempts per 15 minutes per source IP and per IP+username key; returns HTTP 429 with `Retry-After`; source address comes from the socket (not forwarded headers); successful pairing clears the account key.
- Added `src/server/localPairingRateLimit.ts` and tests for limits/window expiry, key isolation/reset, key-cardinality bounds and invalid configuration.
- Added the new test to `.github/workflows/build-electron.yml`. Commits: `1f022b26`, `f6492a9e`, `aceb929a`, `a9dcdedb`.
- Limitation: limiter state is process-local and resets on restart. It is defense-in-depth only while the API remains loopback-only; it is not a LAN/multi-process security solution. CI for this batch must complete before considering it verified.

## Latest UI batch
- `src/components/LocalDeviceManagement.tsx` added one-time pairing code generation, device listing, copy, expiry display and revoke confirmation.
- Integrated into `src/components/AccessControlView.tsx`.
- Commits `5baf87a...` and `6c24319...`. Run #519 passed on first UI commit; Run #520 was still running for integration commit at last observation.

## Known not-yet-certified / next engineering gates
These are pending verification or implementation, not permission to assume a specific design:
1. Verify the new pairing-attempt throttling batch in CI; inspect exact head SHA and all steps. Fix only demonstrated failures.
2. Audit local pairing/device API contracts against UI response shape and authorization. Add route-level integration tests for issue/list/pair/revoke, invalid credentials, replay, expiry, unauthorized roles, device-bound session revocation and persistence restart.
3. Add/verify end-to-end multi-client LAN Host/Client acceptance: server-side auth and per-route RBAC, device pairing, tenant/branch boundaries, strict origin/host/CORS controls, firewall/subnet policy, reconnect behavior, concurrent stock/invoice/payment writes, backup/restore and host shutdown. Until every gate passes, remain loopback-only.
4. Finish Single-PC SQLite opt-in acceptance across all business modes: JSON→SQLite migration, backup identity, restore, rollback/recovery, restart persistence, corruption refusal, full business regression and installer upgrade path. Keep JSON default until all gates pass.
5. Reconcile cloud business parity against current implementation and tests by module, not by recreating already-built features. Quotations are not a new task.
6. Cloud multi-tenant security: verify every API uses trusted server-derived tenant/shop context, role capability checks, RLS and negative cross-tenant tests. Presence of schema drafts/routes is not proof of production readiness.
7. Payment/invoice cancellation and reversal: enforce uniqueness/idempotency and concurrency across stock movements, payment allocations, party and loyalty ledgers; preserve audit history. Follow the 2026-12-22 safety audit.
8. Verify live Supabase/Vercel deployment only through read-only checks first; no production changes without explicit approval.
9. Security/release governance: branch protection is currently disabled; dependencies/advisories and secrets exposure require a current audit. Do not print secrets.
10. Run the actual CI workflows relevant to each change; record the exact run ID, commit SHA, job steps and result.

## Source-of-truth priority / anti-duplication rules
1. Live `main` source + current migrations + tests + exact latest CI results.
2. This `docs/AI_HANDOFF.md` and latest dated `docs/AI_WORK_LOG.md` entry.
3. Specific recent audit reports, only for the scope/date they inspected.
4. Older `PROJECT_CONTEXT.md`, `CURRENT_TASK.md`, `TESTING.md` and roadmaps are historical until reconciled; several contain stale or contradictory statuses.
- Before coding any module: search its components, API routes, migrations, tests and recent commit history. Compare to this ledger. If already implemented, do not rebuild.
- A source file or SQL draft alone does not prove completion. Classify each workflow as: Implemented; Test-covered; CI-verified; Production-verified. Keep these separate.
- Never move a completed item back to Pending just because an older document says it is missing.
- Never raise readiness percentages without a defined denominator and evidence-backed checklist. The old 58% Production / 60% Client Delivery figures are unverified estimates; do not repeat them as measured facts.
- Update this handoff and append one dated work-log entry after every meaningful implementation/audit batch. Include commit SHA, changed files, tests, workflow IDs, results, remaining blockers. Do not duplicate entire history; append delta and keep this file concise.
- Keep `CURRENT_TASK.md` and `TESTING.md` updated when meaningful current status/test evidence changes.

## Documentation checkpoint
- Created `docs/AI_HANDOFF.md` (authoritative state), `docs/AI_WORK_LOG.md` (append-only dated deltas), and `docs/AI_CONTINUATION_PROMPT.md` (copy/paste prompt). All three were fetched back from GitHub after creation to verify they exist on main.
- Their creation commits: `40a33bdeedfdb46dd7173241a0324e9263b5296a`, `085524b778aac26316450683c3443873f7573c21`, `10ea0d3e6d29e9dfa22a8646a62d5eaa948ac1c8`.

## Immediate next action
Finish Windows Runs #555 (`51538339883`) and #557 (`51538698060`); verify the Electron smoke, Windows installer and release steps against the latest source. Inspect and fix only demonstrated failures; do not weaken tests. Then begin the next security batch: granular server-side employee capability authorization and data minimization across local business APIs, with negative tests for each role. Keep LAN loopback-only and do not restart Quotations.


## 2026-12-27 — Maharashtra Wine/Liquor tax engine foundation in progress
- User asked to audit and implement multi-component tax support for Maharashtra Wine Shop/Liquor Shop.
- Confirmed current local Liquor Shop model exposes a single `taxPercent` for purchase/wholesale lines and no tax fields on counter-sale lines. `LiquorSettings` had only a TCS landed-cost toggle; the classic `wine_shop` mode uses the general POS path rather than the dedicated LiquorWorkspace. Do not assume the two business modes share the same UI/API.
- Added a configurable, effective-date/product/transaction-scoped tax-rule model and pure calculation helper. It distinguishes VAT, GST, TCS, Excise and Other; handles price-inclusive components without adding them again; and excludes TCS for personal-consumption retail buyers.
- No statutory rate is seeded or hardcoded. Rates must be verified against current Maharashtra notifications and the shop's transaction/licence category before activation.
- This is a foundation only; transaction posting, invoice snapshots, reports, printouts, classic Wine Shop POS and Cloud parity remain to be integrated and tested. Do not call the tax module complete.

- Legal correction for TCS: Income-tax Act, 2025 section 394 (effective 1-Apr-2026), as amended by Finance Act 2026, specifies 2% TCS on sale of alcoholic liquor by the seller. Section 394(2) provides a written-declaration exemption for qualifying manufacturing/processing/production/power-generation use, not a general personal-retail exemption. The TCS engine now applies 2% to retail and wholesale buyers from 1-Apr-2026 unless that documented declaration applies; historical pre-1-Apr-2026 personal-retail treatment remains date-scoped.


# Continuation update — 2026-12-27: Sales-tax integration audit (not complete)

- Re-read the current main branch. Latest observed HEAD: `9fd74a53a0e6dec1067a60584fa5950ac190cc42` (automated version bump v1.1.306, `[skip ci]`). The preceding Wine Shop multi-tax source milestone remains `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Verified the three CI workflows for that source milestone: Cloud Frontend Validation `52098703324` SUCCESS; Cloud Authentication PostgreSQL Integration `52098703310` SUCCESS on PostgreSQL 15/16/17; Windows Electron `52098703325` SUCCESS, including TypeScript, web/API build, SQLite migration/persistence/network-policy checks, Windows installer, Electron SQLite smoke, latest.yml and release upload.
- Confirmed backend gaps by inspecting the live `src/server/cloud/liquorRoutes.ts`: counter-sale request accepts only sale metadata and lines with item/quantity/rate/payment mode; it computes payment totals from quantity × rate and inserts no tax component snapshots or TCS details. Wholesale-sale route currently computes subtotal and writes invoice lines with `tax_amount=0`, `total_amount=amount_before_tax`; `extra_snapshot` records rate-basis metadata only. Neither sales route currently consumes the configurable multi-tax rules from purchase work.
- Cloud reports currently aggregate purchase tax components only; sales tax/TCS components are not included in the tax component report. Existing sales revenue and daily-close totals are based on current untaxed counter/wholesale totals.
- Required next implementation: shared server-side sale-tax resolver/validator, date/product/transaction scoping, editable per-bill selected components/rates with statutory validation, Form 127 declaration evidence for any section 394 exception, immutable per-line snapshots, correct payable/collection/payment reconciliation, counter and wholesale invoice presentation/print, sale-return tax reversals, tax reports and closing reconciliation. Audit classic Wine Shop POS and local Liquor Shop POS before claiming parity.
- Important schema constraint: inspect current migrations and SQLite migration chain before choosing persistence. Do not assume counter sale lines support tax JSON. If a new migration is required, add reviewed PostgreSQL + SQLite migrations and regression tests; do not apply any production Supabase migration or write customer data without explicit approval.
- No sales tax integration code was changed in this audit. No production DB/deployment/customer data was changed. Do not claim Wine Shop tax module complete. Preserve this exact gap as the next task; do not restart purchase implementation.
- TCS legal rule supersedes older contradictory historical notes in this file: from 2026-04-01, section 394 TCS on alcoholic liquor is 2%; the Form 127 declaration exception is restricted to qualifying manufacturing/processing/production/power-generation use, not ordinary personal retail. Keep date-scoped historical treatment and do not reintroduce a general personal-use exemption.


# Continuation update — 2026-12-28: Tax Settings CI/deployment verification

- Latest observed `main` HEAD: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated version v1.1.333).
- Owner-only Cloud Liquor Tax Settings UI source commits: `3a695243319aea43f0a9cf31eded97acab2c2ca9` and `54a505900a62e54ba7ecfd4d94f256618e980d44`.
- Cloud Frontend Validation run `52218188400`: SUCCESS; Windows Electron run `52218188435`: SUCCESS.
- Latest Vercel production deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC` for current main SHA `2b5919e5c23acd8172ddc460bbfeb749b362751f`: READY. Deployment for the earlier `54a5059` source was CANCELED as a superseded deployment; current main is deployed.
- Re-read the live sale routes: Cloud Counter Sale remains untaxed (payment mode totals are based on quantity × unit rate; no line tax snapshot), and Cloud Wholesale Sale remains untaxed (`invoice_lines.tax_amount=0`, `total_amount=amount_before_tax`, ledger debit equals subtotal). Existing tax engine/settings persistence are not yet consumed by sale posting.
- No production DB migration, customer data write, secret change, or manual deployment action was performed. Sales-tax posting, immutable snapshots, returns/reports/daily-close reconciliation remain the next implementation priority.


# Continuation update — 2026-12-28: Cloud Liquor sale-tax posting implemented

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


## 2026-12-28 — Added Cloud Purchase/partial Purchase Return browser E2E

- Added Playwright scenario to `tests/e2e/cloud/returns.spec.ts`: select an active purchase GST rule, post a Wine Shop purchase payload, switch to Purchase Return, select the original receipt, return part of the bottle quantity, and assert the returned tax reversal summary. Mocked API state is kept local to the test and no real/customer data is written.
- Commits: `85b094c` (test) and `9f953af` (test assertion state correction).
- Latest main source/test SHA: `9f953af3e1c476eb0ddfc84939db67da685470cd`. Frontend run `52237715384` queued; Electron run `52237715318` pending. Older runs were cancelled by later commits.
- Prior verified baseline remains: Cloud Frontend `52237150283` SUCCESS and PostgreSQL `52237150196` SUCCESS on PG15/16/17, including schema test 020 and browser/sync integration.
- Migration 031 remains applied; no customer transaction, stock, ledger, tax settings or secrets changed. Vercel latest source not deployed/verified; no manual deployment.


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


## Digital Munimji Cloud implementation — 2026-12-28
- Implemented Cloud Digital Munimji entry point and multilingual drawer in `src/cloud/CloudMunimji.tsx`, mounted in the selected shop workspace. The client calls only the authenticated Cloud API via `src/cloud/cloudApi.ts`; switching tenant/shop clears its conversation state.
- Added `POST /api/v2/tenants/:tenantId/shops/:shopId/munimji/command` in `src/server/cloud/cloudMunimjiRoutes.ts`. Every request requires a valid Cloud session, active tenant/shop membership and `catalog.read` capability through `withAuthorizedShopTransaction`. The context query is constrained by the authenticated tenant and shop and supplies active product count, up to 100 product variants, prices and summed stock balances.
- Extracted the exact existing Offline Munimji system prompt into `src/services/munimjiSystemPrompt.ts`. Offline `processMunimjiCommand` now imports that shared constant; Cloud imports the same prompt and appends a higher-priority read-only safety override. Existing Offline CRUD/action execution and local data storage were not connected to Cloud or changed by this extraction.
- Cloud Gemini access reads only server-side `GEMINI_API_KEY`; optional model override is `BOH_MUNIMJI_GEMINI_MODEL` (default `gemini-2.5-flash`). No key is returned to the browser and no local bundled fallback key, local key files, or VITE Gemini variables are used by this Cloud route. Missing server key returns 503.
- Added shared PostgreSQL per-user/shop AI rate limiting (30 commands / 15 minutes) using `PostgresCloudRateLimitGate`; added bounded input/history, response intent/card allow-list and card-size limits. All responses set `actionPayload: null`; the Cloud assistant cannot post sales/purchases, edit stock, close shifts or mutate records. Mutation commands must be completed through normal authorized Cloud workflows and their confirmation steps.
- Added route tests for tenant/shop-scoped context, response non-execution, invalid input, missing server key and rate-limit denial. Cloud drawer supports Marathi, Hindi and English text chat and displays Offline-style response cards. Voice input, audio/TTS, broader finance/party/offer/report context, and validated action handoff remain future work; do not claim full Offline parity yet.
- Verification for code commit `611167a3f72d88078b505276c8914b81851a8d01`: Cloud Frontend Validation run `52266377454` SUCCESS, including TypeScript validation, Cloud API tests, local+Cloud production builds, Vercel/server bundles, Offline Liquor clean-install acceptance and Cloud browser E2E. The PostgreSQL integration and Windows Electron workflows for this exact commit were still pending at the time of this note; verify their final status before making a full CI claim. The earlier TypeScript run `52266246607` failed on two type issues; both were corrected in `c3b52e2` and `611167a` and the successful run above includes those fixes.
- No production deployment, production database migration, live data change or secret modification was performed. Cloud Gemini must still be configured and tested in the deployment environment before enabling live usage.


## Verified current status — 2026-12-28
- Canonical repo/branch: `devrupeshgadkhe/Repo_billingOnHands` / `main` only. Latest code commit: `4e66897f0992ae80f479e04fad5c7ce7983b1e48`.
- Cloud Munimji shares the exact Offline system prompt via `src/services/munimjiSystemPrompt.ts`. Offline local CRUD executor and local JSON DB remain local-only; Cloud never calls `/api/munimji/*`.
- Cloud drawer supports Marathi/Hindi/English text, browser voice-to-text and optional browser speech playback. Context is tenant/shop-scoped and capability-gated: product/sale price/stock; Liquor recent purchases, counter sales, wholesale invoices, returns, daily closings and authorized party balances. Purchase cost/party balances require financial-report permission; customer phone numbers are not sent to Gemini.
- Gemini key is server-only; per-user/shop PostgreSQL rate limiting is enabled. Cloud remains read-only with `actionPayload: null`; no AI transaction auto-posting.
- Munimji Cloud parity estimate: ~65%. Remaining: safe navigation/action confirmation through existing Cloud APIs, offers/quotations, supplier comparison, expenses/P&L, stock leakage/self-test, deeper other-mode context and continuous audio streaming.
- Liquor Shop software coverage estimate: ~90% technical implementation (not legal/production certification). Offline clean-install acceptance passes. Cloud browser E2E covers counter sale → counter return (UPI) → daily close → reports; PostgreSQL 15/16/17 integration validates Liquor schema/API lifecycle, tax snapshots, stock, ledger, isolation and concurrency.
- Remaining Liquor gates: agree/verify multi-shift closing reconciliation; live stock/cash/tax/party-ledger reconciliation; migration `032_liquor_counter_sale_returns.sql` remains unapplied to production; production Gemini/deployment config not changed; obtain official Maharashtra licence/excise/tax/receipt/retention documents and qualified review. Do not claim legal compliance.
- CI for `4e66897f0992ae80f479e04fad5c7ce7983b1e48`: Cloud Frontend run `52269774762` SUCCESS; Cloud Authentication PostgreSQL run `52269774735` SUCCESS on PostgreSQL 15/16/17; Windows Electron run `52269774643` pending at this update. No production deployment, live migration, destructive DB operation or secret change performed.


## Follow-up verification — 2026-12-28 (Munimji safe navigation)
- Added a strict Cloud navigation-only action contract. Gemini output parser accepts only whitelisted `NAVIGATE` targets; every CRUD/post/return/close/transfer/payment action is discarded. Cloud UI checks the target against the current employee's role-visible tabs before navigating and closes the assistant drawer after successful navigation.
- Added unit coverage for allowed navigation, unknown targets and rejected mutation payloads; browser E2E covers opening Reports from Munimji.
- Current code after this batch: Cloud Frontend run `52271364985` SUCCESS on `e6a2403b0af35a22ba08ef9266a7d9252786150d`, including TypeScript, Cloud API tests, production bundles, Offline Liquor clean-install E2E and all Cloud browser E2E (the earlier `52270986700` failure was only a Playwright strict-heading selector ambiguity; fixed in `e6a2403`). PostgreSQL integration run `52270986596` on `926c8e8` passed Cloud API/unit stages on PostgreSQL 15/16/17 but its browser E2E stage failed on that same ambiguous selector; the corrected Cloud Frontend E2E now passes. Windows Electron run `52270986661` was still packaging at this update; a newer run for `e6a2403` is queued.
- Munimji Cloud parity estimate updated to ~70%: shared Offline prompt, multilingual chat, browser voice typing/speech playback, capability-scoped shop context and safe role-visible navigation are implemented. Remaining: approved confirmation-based business actions through existing Cloud APIs, broader context for offers/quotations/supplier comparisons/expenses/P&L/stock leakage/self-test and continuous audio streaming.
- Liquor technical estimate remains ~90%. Do not mark 100%: multi-shift closing/reconciliation policy, live production reconciliation, production migration 032 approval, production Gemini/deployment validation and official Maharashtra licence/excise/tax/receipt/retention review remain open. No production changes.


## Liquor Full-Day Closing verification handoff — 2026-12-28
- Canonical repo/branch remains `devrupeshgadkhe/Repo_billingOnHands` / `main`.
- Policy: ONE `FULL_DAY` closing per business date, combining DAY + NIGHT. UI hides the closing shift selector; server always persists `FULL_DAY`; cash/UPI/card totals include the whole business date; date lock blocks any further sale after finalization. Reversal remains authorized/audited.
- Added NIGHT-only sale → FULL_DAY close → blocked post-close sale integration coverage. Fixture is isolated in a secondary godown/date and uses a posted adjustment-in to seed one test bottle, preserving other test stock balances.
- Latest tested source commit `5d602b4fae2f406171f0f1e7a770d9a448d2e197`. Cloud Frontend `52282635931` SUCCESS, including Offline Liquor clean-install acceptance and Cloud browser E2E. PostgreSQL integration `52282636351` SUCCESS on PG15/16/17, including real API integration and SQL schema tests 018–021.
- Windows Electron: run `52282328613` still in packaging at handoff; run `52282635890` pending. Check before claiming final Windows verification.
- Production Vercel latest READY deployment observed at commit `76bce1d3e7ed4618ecabda332c5be3ed88a764c0`; no new production deployment was manually requested. Vercel production env metadata has no `GEMINI_API_KEY`; do not request or print secret values. User must configure it in Vercel or explicitly authorize a safe secret setup workflow.
- Supabase project `eopbuxayflecxeusvhyi` migration list currently has migrations through 031; migration `032_liquor_counter_sale_returns.sql` is absent. Production aggregate query returned zero existing sale_return/purchase_return records. Still do not apply 032 without explicit user approval.
- Estimated Liquor technical implementation ~92%, not 100% production/legal readiness. Remaining: Electron SUCCESS; explicit migration approval/application; production Gemini key and smoke test; real production reconciliation; Maharashtra licence/excise/tax/receipt/retention source documents and qualified review. No production DB change, secret change or destructive action was made.


## Final CI follow-up — Liquor / Windows Electron (2026-12-28)
- Windows Electron run `52282328613` SUCCESS: Windows executable packaging, SQLite smoke test, `latest.yml` metadata and GitHub Release upload all completed. The workflow refreshed to current `main` before building.
- Code commit `5d602b4fae2f406171f0f1e7a770d9a448d2e197`: Cloud Frontend `52282635931` SUCCESS; PostgreSQL integration `52282636351` SUCCESS across PG15/16/17. Cloud Frontend includes Offline Liquor clean-install acceptance and Cloud browser E2E.
- Remaining production-only blockers: migration 032 explicit approval/application, production `GEMINI_API_KEY` configuration and smoke test, live stock/cash/tax/party-ledger reconciliation, and Maharashtra licence/excise/tax/receipt/retention review. No production DB migration or secret change has been made.


## Read-only production audit — 2026-12-28
- Supabase project migration history is through 031; 032 absent. Production Liquor profile, purchase receipt, counter sale and closing tables currently contain zero rows; sale_return/purchase_return invoices also zero. There is no real Liquor dataset to reconcile until the first tenant's opening stock and operations are entered.
- Vercel production env metadata has no `GEMINI_API_KEY` (decryption was not requested). Ask owner to add it in Vercel Project Settings; never ask them to paste the secret into chat.
- Supabase advisor findings: four INFO-only RLS-enabled/no-policy internal tables (deny-by-default), plus INFO-level unindexed Liquor foreign keys. Review an additive index migration separately before scaling; do not alter production schema without approval.
- No live migration, secret edit, or production data mutation was performed during this audit.


## Owner-approved production change — migration 032 (2026-12-28)
- Owner explicitly approved migration 032. Successfully applied `liquor_counter_sale_returns` to Supabase project `eopbuxayflecxeusvhyi`; migration history version `20261228113357` now records it.
- Verified both columns, composite foreign key, expanded `invoices_return_source_check`, and settlement-mode check. No existing rows needed transformation; no transaction data was deleted/updated.
- Cloud Smart Scan and Cloud Digital Munimji use the same `process.env.GEMINI_API_KEY` server-side source as the existing Offline key path. No new secret store or database persistence is being added. Vercel Production env metadata lacks `GEMINI_API_KEY`; until the owner configures that variable in the existing Vercel project, production Gemini smoke tests cannot pass. Never copy the offline bundled fallback key into Cloud or the browser.
- Cloud Munimji still uses the shared Offline system prompt, but Cloud's authenticated shop context and read-only action boundary differ from Offline's local JSON executor. To reach parity, implement confirmed Cloud API workflows with existing tenant/shop authorization; do not directly invoke the Offline executor in Cloud.


## Shared Gemini source + full-day Munimji settlement context — 2026-12-28
- Added `src/server/geminiKey.ts` as the shared server-side resolver for the existing `GEMINI_API_KEY` environment variable. Offline `server.ts`, Cloud Digital Munimji, and Cloud Liquor Smart Scan now share this resolver. Cloud does not read or create a separate key file, database row, or browser-side key; it fails closed when the existing env variable is absent. Do not copy the Offline bundled fallback key into Cloud.
- Liquor Digital Munimji context now includes a 7-business-day posted counter-sales summary grouped by business date across DAY + NIGHT: transaction count, total, cash, UPI and card. The prompt explicitly treats this as authoritative full-day aggregate instead of summing the limited recent-sales sample. The new summary is withheld when the employee lacks operational-read permission.
- Latest main code commit `b9f3d695e7fc78e693f749fe995f6991aa6afe35`. Cloud Frontend Validation `52286958920` SUCCESS; PostgreSQL 15/16/17 integration `52286958925` SUCCESS. Windows Electron run `52286958897` is queued/pending; previous Windows success `52282328613` predates the shared resolver change, so do not claim latest Windows verification until run `52286958897` passes.
- Cloud Digital Munimji still does not execute business mutations like the Offline local JSON action executor. Cloud action parity must be implemented as explicit, reviewable actions through the existing authenticated tenant/shop Cloud APIs; do not wire the Offline executor into Cloud.


## Liquor Cloud ↔ Offline menu migration started — 2026-12-28
- User directed a strict sequence: migrate Liquor Shop only first, one Offline menu at a time; match original Offline UI/workflows and phone/tablet/desktop responsiveness; after menu/UI parity complete, finish end-to-end functional parity and regression; only then start other business modes.
- Source of truth: `src/components/liquor/LiquorWorkspace.tsx` and its child views. Full 16-entry source menu inventory and per-menu status are tracked in `docs/LIQUOR_CLOUD_OFFLINE_PARITY.md`.
- First menu batch: created `src/cloud/CloudLiquorDashboard.tsx`; Wine Shop Overview now renders this dedicated Liquor dashboard instead of generic Cloud hero. It uses existing tenant/shop-scoped Liquor report and product APIs, has role-filtered menu shortcuts, Liquor-specific labels, and responsive phone/tablet/desktop styles. It shows posted sales, stock value/bottles, wholesale receivables, Full-Day Closing status, zero-stock products and recent sales.
- The dashboard is a first-pass migration, not yet certified full parity. Offline's configurable low-stock alert threshold and full audit-log feed are not yet surfaced by Cloud; zero-stock items are labelled accurately, not falsely called low-stock. CI run `52289268523` was running at the time of this note; do not claim success until its conclusion is successful.
- Continue strictly one menu at a time from the parity tracker. Keep Cloud data on tenant/shop-scoped Cloud APIs; do not wire Offline local JSON APIs into Cloud. Finish UI parity before broad functional parity, then test all migrated menus across screen sizes and role permissions.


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


## 2026-12-28 — Sales/Purchases separation requirement and implementation

- User confirmed Cloud must preserve the Offline application's separate Sales and Purchases workspaces; a combined Sales & Purchase screen is not acceptable.
- General Cloud navigation now labels the purchase destination **Purchases** (not the ambiguous duplicate **Purchase Bills** label).
- Cloud invoice workspace headings and descriptions are now transaction-specific: **Sales Invoices** vs **Purchase Invoices**.
- When CloudApp routes into Sales or Purchases, the workspace is locked to that document type; the combined Document type selector is hidden. Existing API separation, permissions, customer/supplier party filtering, scan endpoint documentType, and invoice listing remain keyed to the selected workspace.
- Added Playwright coverage asserting distinct navigation, headings, and absence of a document-type switcher in each workspace.
- This is a focused separation correction, not completion of overall Offline-to-Cloud parity. Smart Scan re-analysis/review behavior and the remaining seven-mode/device parity matrix still require implementation and verification. No production deployment or database mutation performed.


## 2026-12-28 — Wine/Liquor Shop becomes the only active migration scope

- User paused the other six business modes and directed full Wine/Liquor Shop Cloud migration first, including Offline-equivalent Sales, Purchases, Products/Brand Master, stock, parties, rate cards, bills, expenses/TCS, returns, closing, reports, Munimji and Smart Scan.
- docs/LIQUOR_CLOUD_OFFLINE_PARITY.md is the current detailed screen-by-screen acceptance matrix. Existing backend APIs do not count as full UI parity.
- Audit found Purchase Bills and Sales Bills are currently report/filter destinations rather than complete bill detail/edit/print workflows. Purchase Expenses & TCS is also a report/filter destination, not a complete transaction workflow.
- Cloud Munimji is shop-scoped Gemini and read-only except safe navigation. Purchase invoice Smart Scan has review and Scan Again; re-analysis must be tested as a second extraction, with explicit save-to-draft and no auto-post.
- Current main before this regression repair: 9d750da8c7fc4d244d5492e26edc63f666a6f304. CI for 85f1692778a5ed15bb186e530adfcbbad3557d9d failed because tests still expected the removed combined Sales/Purchase heading/selector and general navigation label resolver still overrode Purchases. This batch repairs those mismatches and adds a second Smart Scan extraction attempt to E2E.
- No production deployment, secret change, live database mutation or destructive operation authorized.


## 2026-12-28 — Liquor bill detail and print migration batch

- Added tenant/shop-scoped Liquor document read API for posted purchase receipts, Purchase Expenses/TCS components, wholesale sales invoices and counter receipts. Reads enforce Liquor capability checks and date validation.
- Added Cloud bill lists with line-item and purchase-charge drilldown plus browser print for Purchase Bills, Purchase Expenses & TCS, and Sales Bills. Purchase Expenses view filters to receipts with charges or tax components.
- These are read/detail/print workflows only. Posted-document edit/cancel/reversal behavior is not yet implemented; do not treat this batch as full bill parity.
- Added a negative authorization test proving a viewer cannot read bill details. CI is required before marking this batch verified.


## Latest verified checkpoint — 2026-12-28 (Liquor Shop only)

- Canonical repository: devrupeshgadkhe/Repo_billingOnHands, branch main. Verified source commit: 61ca4787e366a58bc5729a60214dfc9e71103f0b.
- Current user scope: pause the other six business modes; finish Wine/Liquor Shop Cloud parity first. Preserve the Offline Liquor screens/workflows as the source of truth.
- Cloud Frontend Validation run 52331024755: SUCCESS. Includes TypeScript, Cloud API/unit tests, local+Cloud production builds, Vercel/server bundles, Offline Liquor clean-install acceptance and Cloud browser E2E.
- Cloud Authentication PostgreSQL Integration run 52331024749: SUCCESS on PostgreSQL 15, 16 and 17, including schema/RLS/concurrency and Cloud browser business-flow tests.
- Windows Electron workflow run 52331024716 for this commit: PENDING at last check. An older Electron workflow run 52330479635 was still in progress; do not claim Windows CI green for 61ca until the run completes.
- Added separate Sales and Purchases Cloud workspaces; Wine Shop retains its distinct Purchase menu. Smart Scan E2E now runs a second extraction using Scan Again before loading the reviewed result into the purchase draft; no automatic posting.
- Added tenant/shop-scoped Liquor bill reads and Cloud list/detail/print views for Purchase Bills, Purchase Expenses & TCS and Sales Bills. This does NOT yet include posted-document edit/cancel/reversal. Do not call these workflows fully migrated.
- Remaining Liquor parity work includes full purchase/sales bill lifecycle, expense/TCS standalone workflows, rate-card CRUD/history, supplier/wholesale-party parity, stock/godown/adjustment parity, all Offline reports/exports, complete settings/receipt print behavior, detailed Munimji task/domain coverage, Smart Scan save/re-analysis acceptance beyond purchase draft, and full Desktop/Tablet/Mobile journeys.
- Munimji remains authenticated and shop-scoped, uses server-side Gemini, supports Marathi/Hindi/English, voice typing/output, business context and role-safe navigation. It is currently read-only except navigation; it must never claim that a transaction was saved.
- No Production deployment/rollback, production Supabase migration/data mutation, destructive action, or secret change. Keep the Vercel Production gate and require explicit release approval after all Liquor parity gates pass.


## 2026-12-28 — Wholesale rate-card detail register (in progress)

- Rate-card Cloud read endpoint now joins party, rate-card lines and product names and groups lines per card; UI renders effective period, status, assignment and per-product rates above the create form.
- Edit/deactivate/history actions are not yet implemented. Verify successful seeded-row SQL execution in PostgreSQL integration before considering this parity complete.
- User scope remains Wine/Liquor Shop only; keep other business modes deferred and do not deploy Production.

- Schema verification correction: rate-card line table has no `created_at`; ordering changed to `l.id` before CI acceptance.
