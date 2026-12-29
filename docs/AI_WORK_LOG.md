## 2026-12-29 — Context refresh + Rate Card version template

- Canonical repo `devrupeshgadkhe/Repo_billingOnHands`, branch `main`; observed main HEAD before this docs-only refresh: `7a17e2db6f2651716955358fe98e9de814ced9f7`.
- Implementation commit: `7a17e2db6f2651716955358fe98e9de814ced9f7` — added **Use as template** to the Cloud Liquor Rate Card register. It copies party and source lines into a new independent draft, maps rate basis/unit rate, resets effective-from to today and effective-to to blank, and does not alter/deactivate the source card. Operator reviews and saves.
- Previous commit `bd3f56978abee605b011b3a5d1ef8876938c5d19` added audited soft deactivation with mandatory reason, permission check, idempotent behavior and no hard delete.
- Verification: Cloud Frontend run `52464179760` for template commit **SUCCESS**. Deactivation frontend `52463815512` **SUCCESS**. Deactivation PostgreSQL run `52463815570`: PG15 and PG16 **SUCCESS**, PG17 **in progress** at last poll. Deactivation Windows Electron `52463815586` **in progress**. Template Electron `52464179829` queued / no jobs returned at last poll. Preview for `7a17e2d` not found at last lookup. No dedicated test specifically asserts template-copy state yet; add it before treating this feature as fully accepted.
- No Production deploy/promotion, production DB change, customer data mutation, secret change or destructive operation.
- Next: finish CI polling and resolve failures; add Rate Card template + audit history tests/UI with permission/tenant scoping; then implement standalone Purchase Expenses & TCS.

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

- Previous Cloud Sync / Developer bootstrap authorization batch verified: Cloud #376 (`51563865489`) SUCCESS and Windows Electron #579 (`51563865453`) SUCCESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`; Windows installer, Electron SQLite smoke and release upload passed; Cloud browser E2E passed.
- Root cause found in `cloudEnrollmentRouter.ts`: in-memory 12-hour session map was bypassed by stateless signed-token verification when the token was not in the map. This undermined revocation and allowed previously issued tokens to remain valid after a server restart.
- Implemented process-bound `DeveloperSessionStore`, strict active-registry-only authorization, exact expiry enforcement, expired-record pruning, single-token revoke, and `POST /api/enrollment/logout`. Developer Portal UI Sign Out now invokes server revocation and clears in-memory state. A process restart intentionally invalidates all outstanding developer sessions.
- Added `developerSessionStore.test.ts` covering active tokens, exact expiry boundary, one-token revocation, invalid issuance and pruning. Registered the test in Cloud and Windows workflows.
- Commits: `061d0730f7bb3a6ba95ab68992a6513e42527336`, `8c6b9638b46685416eb0e382ecf6efd48429fef2`, `cc5ff91ba0081ed0e4b3d1a51f2f38a5cb297fb3`, `353146e78499efa43d0b26d30c3e82672c7f90fe`, `2e81c060cc86e5a6281b229b94f782299bfc1406`, `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`.
- Latest main HEAD before docs reconciliation: `15f2a7f7061eaa6ac4f226af54aa6d45347d24e2`. Cloud #377 (`51568009253`) QUEUED; Windows #580 (`51568022115`) PENDING. These runs cover the current batch; no success claim until both complete. Intermediate runs cancelled by newer pushes are superseded, not failures.
- No DB/schema migration or production DB/customer data change. No cloud deployment, secret or release-channel change. LAN loopback-only; JSON default, SQLite opt-in; Quotations untouched.
- Next: complete CI, then audit Cloud Sync v2 tenant/shop authorization, migration 016/017 RLS and capability boundaries with integration tests. Production migrations remain approval-gated.

## Latest batch — cloud sync and developer bootstrap authorization (2026-12-24; CI pending)

- Re-read this handoff/work log and reconciled live `main`: HEAD before this batch was `8108d768345fae2ab498f1beac8f044ab48951cd` (automated version-only v1.1.276 commit; its source parent is `d5142ba5cf8fe26708ed1883d3a1efd940b69318`). The previous diagnostics/LAN discovery batch is now CI-verified: Cloud #372 (`51559959094`) SUCCESS and Windows #574 (`51559959045`) SUCCESS, including installer, Electron SQLite smoke and release upload.
- Audited the 9 local Cloud Sync routes and 8 Developer Enrollment routes. Found employee sessions could read the full sync outbox/bootstrap package, call sync/activation/subscription operations, inspect developer status, attempt first-run developer-admin claim and brute-force developer unlock. Customer registry read/write and local-instance apply already require a developer token; those checks were retained.
- Extended `src/server/localModulePermissions.ts`: every `/cloud-sync/*` endpoint and `/enrollment|developer/(status|claim-admin|unlock)` now has an explicit Owner/Admin-only policy. This is enforced after live local session auth and before the mounted router; ordinary Settings permissions cannot override it.
- Added route policy tests covering all 9 Cloud Sync endpoints and both Developer Portal mount prefixes for Owner/Admin allow and Manager/Cashier denial. Extended Electron smoke to assert employee HTTP 403 for Cloud Sync status/outbox/bootstrap/sync/license operations and Developer status/claim/unlock.
- `src/components/SettingsView.tsx` now hides Cloud Plan & Sync controls and skips AI/server/cloud status requests for non-owner employees. The Cloud validation workflow now triggers for `src/components/**` and `src/App.tsx`. No database migration or persistent data shape change; no production DB/customer data, deployment, secrets or LAN binding changed. LAN remains loopback-only; JSON default/SQLite opt-in; Quotations untouched.
- Source commits: policy `fc4c70060b46897a9946bdc9ea70c6a25f5a1046`; unit tests `a38aad3a268866601eb798719a54d22e73b5fd4e`; Electron smoke `bd5c80d73081f51e54fe79b6bb98e3d91dbfd90f`; employee UI gating `cb1b95c3b274734806efaf0a9edeb150392da883`; Cloud workflow UI path coverage `ac052672ad1892072a9b0bea22f767f211e031a1`.
- Latest-source CI after UI/CI workflow changes: Windows #579 (`51563865453`) PENDING with no job assigned yet. Cloud #376 (`51563865489`) IN PROGRESS on source `ac052672ad1892072a9b0bea22f767f211e031a1`: TypeScript, Cloud API tests, local/cloud production build, Vercel bundle, dedicated Cloud API bundle and bundle syntax checks PASSED; Chromium install is running and browser E2E remains. Earlier #577 (`51563645678`), #578 (`51563824005`) and Cloud #375 (`51563645739`) were superseded/cancelled by newer commits, not test failures. No failing assertion observed in this batch; latest Windows installer/Electron smoke/release still pending.
- Next: finish CI, then audit the cloud sync v2 tenant/shop endpoints and developer authorization/session expiry/revocation separately. Keep production DB untouched; no production deployment without approval.

## 2026-12-24 — Employee access controls for AI diagnostics and LAN discovery (CI pending)

- Audited 83 direct `/api` route registrations in `server.ts` and inspected mounted Liquor, Local Device, Cloud Enrollment and Local Sync routers. Found session-only unclassified AI diagnostics/key-pool status, key testing, AI parsing and LAN server-discovery endpoints.
- Local permission mapping now assigns invoice scanning to `purchases.create`, catalog parsing to `items.create`, and makes AI engine/quota diagnostics, Munimji status/key testing and LAN server discovery Owner/Admin-only. Owner/Admin-only is a dedicated policy flag, not a normal Settings capability.
- Added `localModulePermissions.test.ts` cases for parser mappings and Manager/Cashier denial; Electron smoke now checks 403 for employee access to the sensitive diagnostics and server-info endpoints.
- Commits: `526d3dd357de90006d8d2619515ed13b38e55a24`, `49ef6ef393f61bd2dbfae12bbcdeefef23dc1674`, `e0be9a35b7f3ec3df8772d83a3a0e6e0e42cfa04`, `d5142ba5cf8fe26708ed1883d3a1efd940b69318`.
- Prior bootstrap minimization verified: Cloud #368 (`51557575993`) SUCCESS; Windows #569 (`51557467199`) and #570 (`51557575879`) SUCCESS with installer, Electron SQLite smoke and release steps.
- Current-source CI: Cloud #372 (`51559959094`) IN PROGRESS; TypeScript and Cloud API unit/integration-safe tests PASSED, production build running, Vercel/API bundles and browser E2E pending. Windows #574 (`51559959045`) remains PENDING with no job assigned. Batch remains CI-pending; no failures observed yet. No tests weakened/skipped.
- No database migrations or persisted customer data changes; no production deployment or secrets changes. LAN remains loopback-only. Quotations untouched.

# AI Development Work Log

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


## Current in-progress batch — local employee module capabilities (2026-12-24)

- New helper `src/server/localModulePermissions.ts` maps local business API routes to explicit module/action permissions; owner/admin bypass, all other roles require the exact capability to be `true`. Legacy accounts without a stored permission matrix receive the existing role defaults at session resolution.
- Middleware is mounted after the live-session gate and before business route handlers. Mapped route families: items, parties, tables/kitchen consumptions, godowns/stock transfers, offers, quotations, sales/purchases (invoice type aware), challans, transactions, reports and service jobs (sales capability). Liquor routes retain their existing router-level `requirePerm` checks.
- The AI Munimji `/process` endpoint was found to execute universal CRUD writes as well as AI processing; it now requires Owner/Admin, matching the protected `/execute-action` endpoint.
- Tests: `src/server/localModulePermissions.test.ts` covers route mapping, HTTP action mapping, sale/purchase invoice capability selection, strict boolean checks, module isolation and middleware 403/allow decisions. Electron smoke now asserts an employee receives 403 from `/api/munimji/process`.
- Commits: helper `47a664fa20bc234da1a16a6460536cb4143e9254`; unit tests `5c83295bf53fb584d5a5e6500c72e1f978a678e3`; server integration `d2882713c0116c44fe6776eacf7d6a02955ffcd4`; CI test registration `d99974d97f574d561322bf9d35da40604497f978`; middleware tests `c8e45c9e12fd6d68fc16e637c592ac407077c57b`; Munimji owner gate `d10c09e2ad5e4d584597d88daa507352b6881d2b`; Electron smoke assertion `6696ed81b13fe24b5fce7b968bb99241c3801b50` (source HEAD before docs update).
- CI: Cloud Frontend Validation #364 (`51555130999`) is now SUCCESS on latest source SHA `6696ed81b13fe24b5fce7b968bb99241c3801b50`; all 15 steps passed, including TypeScript, Cloud API tests, local/cloud builds, Vercel/API bundles, syntax checks and browser E2E. Windows Run #564 (`51555130940`) remains PENDING behind Windows Run #558 (`51554913876`), which is still building the installer for an earlier helper-only commit. #558 has passed local security tests, TypeScript, Web/API build and icon validation; installer packaging is in progress, with Electron smoke/release pending. Only #564 can verify the latest integration; do not mark the batch complete until #564 finishes.
- Important remaining gap: `GET /api/db` still returns the full business-state payload (password hashes redacted) to authenticated employees. Fine-grained filtering/data minimization of that bootstrap payload is not part of this batch and remains a priority. Also review unclassified local API endpoints before claiming full route coverage.
- No migrations, production DB/customer data, Vercel/Supabase deployment, secrets or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only. Quotations untouched.


## 2026-12-24 — Local API session authentication and privileged-operation authorization (Windows CI pending)

- Added `src/server/localApiAuth.ts` and `.test.ts`: HttpOnly/SameSite=Strict local session cookie, cookie parser/clear, exact public-route allowlist and live-session gate. Added single-token revocation and cookie token extraction to `LocalSessionStore`.
- Server-wide gate now protects local business API routes after install setup. QR table menu/order and health/version remain explicit public exceptions; login/setup/device-pairing and existing separately guarded user/device routes retain their dedicated flow.
- Login now sets the cookie; existing localStorage bearer sessions are exchanged at startup; logout revokes the current token. Frontend no longer fetches full business data before authentication. Password hashes are redacted from `/api/db`.
- Added owner/admin gates to backup export/list/config/trigger/download/restore, reset/hard-reset, business/vertical changes, settings, migration import, manual loyalty adjustment and Munimji writes. Public first-run setup refuses to replace existing data or replace existing owner credentials.
- Electron smoke now tests anonymous 401s, employee 403s on owner-only actions, public-registration closure, password-hash redaction, first-run preservation and authenticated backup/restore. Windows workflow explicitly includes `localApiAuth.test.ts`.
- Main implementation commits include `4a927301c5df7924a796508d753a5a53dbbbd5fe`, `783c2b097fdbb68252602295a6cc4efca7621b29`, `b82c72dcbbb44a8a042a00da1df8e88179f5126e`, `ec9b2f3476cdcf95f028080f3a7e025f3e58953b`, `bc55a6d103a230aaac9f731ececa17255790b856`, and latest smoke source `9d3285e9930b4fede7ef4b79059b711de1f72179`.
- Cloud Frontend Run #360 (`51538697851`) SUCCESS, all 15 steps on source `9d3285e9930b4fede7ef4b79059b711de1f72179`.
- Windows Run #555 (`51538339883`) refreshed to source `9d3285e...` (confirmed by auto-version commit `4cff021b053c8ffd5285167681d364e1bce9a116` parent). Local security tests, TypeScript, Web/API build and icons passed; Windows packaging remained in progress at last poll. Electron smoke/release not yet verified. Windows Run #557 (`51538698060`) pending on same source.
- Auto-version commit `4cff021b053c8ffd5285167681d364e1bce9a116` sets v1.1.268 and has application source `9d3285e9930b4fede7ef4b79059b711de1f72179` as its parent; subsequent main commits are documentation-only reconciliation.
- Readiness unchanged pending full Windows acceptance: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall 50%. Fine-grained employee capability authorization remains next.
- No production database/schema/customer data, Supabase/Vercel deployment, secret rotation or LAN exposure changed. JSON default, SQLite opt-in, LAN loopback-only. Quotations not touched.



## 2026-12-24 — SQLite all-mode serialization and installer data-retention acceptance (Windows CI pending)

- Added mode-driven JSON→SQLite compatibility acceptance based on the live `BUSINESS_TYPES` registry (11 registered modes), including import, durable write/reopen, core records, optional Restaurant/Service Centre/Liquor payloads and preservation of the original JSON file.
- Added simulated app upgrade/rollback persistence checks against the same SQLite user-data path and static NSIS checks that app data is retained and update uninstall only removes the install lock. This is not yet a real NSIS install/upgrade/rollback test.
- Test commits: `9a4e34bd53557be31e8993d437f7bda7401e8968` (initial coverage), `428fc1b0df7b63a5b7b477c40657c730f3818f45` (fixture typing), `7d311d14a51651decba0ea67fc1ff0030c7ba38b` (omit absent optional payloads from serialized fixtures).
- Initial failures were evidence-based: Run #537 (`51533417331`) exposed JSON omission of an explicit undefined property; Cloud Run #346 (`51533417186`) exposed two TypeScript fixture type errors. Corrected fixtures without weakening assertions.
- Cloud Run #348 (`51533647426`) SUCCESS, all 15 steps, including Cloud API tests and browser E2E.
- Windows Run #538 (`51533544318`) passed SQLite/local security tests, TypeScript, Web/API build and icon validation; installer packaging was still in progress at the latest poll. Windows Run #539 (`51533647244`) is pending for corrected latest source. Do not report full batch success until #539 completes.
- CI auto-version commit: `d808d4604c5bd32456c32a653c18503a0f31bbdf` (v1.1.265). Live main at this checkpoint: `d808d4604c5bd32456c32a653c18503a0f31bbdf`.
- Readiness unchanged: Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production 50%. Full real installer rollback, all vertical business workflow E2E and customer-machine recovery remain open.
- No production DB/data/deployment changes; SQLite remains opt-in, JSON default, LAN loopback-only. Quotations not touched.

## 2026-12-24 — Previous backup/Electron and Cloud CI verification

Append-only delta log for Billing On Hands. Read newest entry first, then `docs/AI_HANDOFF.md`. Do not duplicate old work: each entry records only new changes, verification and next checkpoint.

## 2026-12-24 — Documentation-only HEAD reconciliation

- Updated the handoff's live main SHA to the current docs-only commit `2a4b589f3d894ff4312fa7bb1ee4ba070f31c06e`.
- This commit changes no application source or tests. Windows Run #536 (`51532034115`) remains in progress on the immediately preceding application/workflow source; Cloud Run #345 (`51532034073`) and Windows Run #534 (`51531205245`) are SUCCESS.
- No new CI is required for this docs-only SHA correction; commit uses `[skip ci]`. No production data/deployment changes.

## 2026-12-24 — Backup Electron acceptance and Cloud CI verified

- Run #534 (`51531205245`) SUCCESS, all 20 steps. Expanded Electron smoke verified uploaded-JSON restore, real app-data backup download and file restore, safety snapshot contents, SQLite item/party persistence, restart durability, installer, metadata and GitHub Release upload.
- Published release `v1.1.262`: `BillingOnHand-Setup-1.1.262.exe` (132,294,305 bytes) and `latest.yml` both uploaded.
- Cloud Frontend Run #345 (`51532034073`) SUCCESS, all 15 steps: TypeScript, Cloud API tests, local build, Vercel serverless build, dedicated Cloud API build, syntax checks, Chromium and Cloud browser E2E.
- Cloud Run #344 (`51531792150`) failed because the Vite build cleared the earlier `dist/cloud-server.cjs`; step order corrected in `9a9eda57029c76dc69d9411eca339f4ab1ca086c`, and #345 passed.
- Current main `17b3843a5064e087a7c1970745e58531026e0dfc`; Windows Run #536 (`51532034115`) is running a full verification on current main. #535 was cancelled after a newer commit superseded it.
- Readiness audit and parity matrix updated. Estimates remain Local 70%, Cloud 55%, LAN 0%, operations 30%, client delivery 63%, overall production readiness 50%.
- No production DB/data, Supabase migration, Vercel deployment, secret rotation or LAN exposure. JSON default, SQLite opt-in, LAN loopback-only.
- Next: after #536, expand Single-PC SQLite acceptance across all seven business modes and installer upgrade/rollback; keep SQLite opt-in.

## 2026-12-24 — Cloud bundle CI order correction

- Cloud Frontend Run #344 (`51531792150`) passed TypeScript, Cloud API tests, local build, dedicated Cloud API build and Vercel serverless bundle build, then failed the final syntax-check step because `npm run vercel-build` (Vite build) cleared `dist/cloud-server.cjs` created by the preceding Cloud API build.
- This is a CI step-order issue, not an application TypeScript/build failure. Reordered the steps so Vercel build runs first, Cloud API bundle is generated afterwards, then both artifacts are syntax-checked.
- No tests were skipped; browser E2E was skipped by the workflow after the failed syntax check. New Cloud run pending.
- Main before correction: `e570574c4b455ac541e159a512fe5c8428311205`. Windows Run #534 (`51531205245`) still running installer packaging; new backup-file Electron smoke has not yet executed.
- No production deployment, Supabase migration, customer-data or LAN change.

## 2026-12-24 — Cloud build gate and readiness audit

- Re-read live handoff/work log, current main, cloud app/router modules, migrations/tests, Cloud/Electron workflows and recent commit history.
- Run #533 (`51530217313`) completed SUCCESS with all 20 steps, including the existing Electron SQLite smoke and GitHub Release upload.
- Added Electron backup-file acceptance in `f00f7e594e54591799fd57704aeab1d367c18409`; Run #534 (`51531205245`) is still running. It passed local security/SQLite/network tests, TypeScript and Web/API build; Windows packaging is in progress. New smoke covers app-data backup download/file restore, safety snapshot contents, SQLite item/party state and restart durability.
- Refreshed the Cloud Frontend Validation workflow in `ee94537ab08c942c391c03585755c018260b88c1`: broader shared-source triggers, `npm run build:cloud`, `npm run vercel-build` and generated-bundle syntax checks. Cloud Frontend Run #344 (`51531792150`) queued; Windows Run #535 (`51531792133`) pending.
- Updated the stale module parity matrix: Cloud quotations, delivery challans and offers already have UI/API/test surfaces; do not rebuild Quotations. Added current readiness audit and conservative score.
- Current estimates: local 70%, cloud 55%, LAN 0%, production operations 30%, client delivery 63%, overall production readiness 50%. Basis and limitations in `docs/PRODUCTION_READINESS_AUDIT_2026-12-24.md`.
- Read-only Vercel discovery returned no project linked to the original repo; only `billing-on-hands-2-0` was found, not modified. Main branch protection disabled. No production Supabase/DB/customer data or deployment changes.
- Next: complete #534 and #344/#535; then expand Single-PC SQLite acceptance across all seven business modes and installer upgrade/rollback while keeping SQLite opt-in.

## 2026-12-24 — Packaged Electron backup-file restore acceptance (CI pending)

- Re-read live handoff/work log, main HEAD, backup router/store, backup UI restore confirmation, Electron main/preload, data-path wiring, existing smoke test, SQLite adapter, release workflow and current CI.
- Run #533 (`51530217313`) has passed local security/SQLite/network tests, TypeScript, Web/API build and icon validation; Windows installer build is still running at the time this batch was prepared.
- Existing Electron smoke already covered JSON-to-SQLite import, uploaded JSON restore, integrity and restart durability. It did not exercise the actual `data/backups` directory through the backup-file download and restore endpoints.
- Extended `scripts/electron-smoke-test.cjs` to exercise download no-store/attachment headers, validated backup-file restore, pre-restore snapshot contents and snapshot survival across Electron restart using isolated temporary app data. It also checks restored items and party balance in SQLite.
- No schema migration is needed: the tested restore uses the existing DatabaseState envelope and existing SQLite transactional writer. No production DB/data, Supabase, Vercel deployment or LAN exposure changed. JSON remains default, SQLite opt-in, LAN loopback-only.
- CI pending. Do not declare this Electron acceptance complete until the Windows installer and Electron smoke step pass on the new commit.
- Next: after CI, expand single-PC SQLite acceptance to all seven business modes and installer upgrade/rollback paths; keep SQLite opt-in until that gate passes.

## 2026-12-24 — Restore HTTP integration: second CI type finding

- Correction commit `931eba42f86445b2da9cbdcf314afbce80898830` fixed the malformed server.ts mount boundary.
- Run #532 (`51529980061`) then passed the complete local security/backup suite, but TypeScript caught two unsafe direct casts from `Record<string, unknown>` to `DatabaseState` in the HTTP test harness.
- Changed only the two test-fixture casts to pass through `unknown`; no production logic or test assertions were weakened.
- CI rerun pending. The HTTP integration batch remains unverified until all build/installer/Electron steps pass.
- Main before this test-only correction: `d8e1400d04f995be70beef64b708998409283fd1`.

## 2026-12-24 — Restore HTTP integration: CI syntax finding and correction

- Run #531 (`51529648431`) executed the complete local security + backup suite: 62 tests passed, 0 failed, 0 skipped.
- TypeScript then caught a malformed replacement boundary in `server.ts` from the router extraction; all downstream build/installer steps were skipped. This is an implementation error, not a test failure.
- Corrected the server catch block and moved the router mount to a clean statement boundary. No tests were weakened or removed.
- Re-run CI pending; do not mark this HTTP batch complete until TypeScript, Web/API build, Windows installer and Electron SQLite smoke pass.
- Current baseline before correction: `0ab4a43f1c7be076274479fd3f167c7835c64eb7` (automated version v1.1.259).

## 2026-12-24 — Backup/restore HTTP integration and persistence contract (CI pending)

- Re-read the live handoff/work log, current main, restore routes, backup store, SQLite store, existing device-router HTTP test pattern, package scripts and Windows CI workflow.
- Backup/recovery batch is now fully CI-verified: Runs #529 (`51527013148`) and #530 (`51527121798`) both SUCCESS; both include all local security/backup tests, TypeScript, Web/API build, Windows installer, Electron SQLite smoke, release metadata and GitHub Release upload.
- Current baseline before this batch: `874e5638a99c1498d978f27f2c5fada6b00d4774` (v1.1.258 auto-version commit). Branch protection remains disabled.
- Extracted download and both restore HTTP handlers into dependency-injected `src/server/localBackupRouter.ts`; production server mounts the router while preserving existing URL paths and business-mode lock behavior.
- Added HTTP tests for backup-file restore and uploaded JSON restore, JSON and SQLite persistence adapters, pre-restore snapshot visibility, abort-without-write when snapshot creation fails, malformed payloads, traversal/missing files and download cache headers.
- No production DB, customer data, Supabase migration, Vercel deploy or LAN exposure changed. LAN remains loopback-only; JSON default and SQLite opt-in.
- CI pending; do not declare this batch complete until the Windows workflow is green.
- Next after CI: test backup/restore from packaged Electron against actual app-data directory and add fault-injection coverage for interrupted filesystem writes, without changing storage defaults.

## 2026-12-24 — Backup/recovery CI findings and tree recovery

- Backup batch commits: `2e7fb315` initial code batch; `6147ff70` restored full parent tree with all nine changed files; `74ff7b95` fixed the TypeScript test fixture type; `597ba6a9` corrected SQLite RAISE message quoting.
- Important process incident: initial Git tree creation omitted base_tree_sha and produced a 15-entry tree. Run #527 (`51526706897`) failed at setup-node because package-lock.json was absent. Immediately restored the full parent tree plus intended edits in `6147ff70`; verified tree contains 411 entries, package.json, package-lock.json and src/App.tsx. No production/customer data was modified. Do not repeat; always fetch parent commit tree SHA before create_tree.
- Run #528 (`51526890086`) failed in backup test due double-quoted SQLite RAISE message. Cloud Frontend Run #343 (`51526890025`) also caught the test fixture type mismatch. Fixed in `74ff7b95` and `597ba6a9`.
- Run #529 (`51527013148`) now passes the local security + new backup test step, TypeScript validation and Web/API build. Windows installer still running at log time; Electron SQLite smoke and release publishing pending.
- Run #530 (`51527121798`) queued on the same corrected backup test commit.
- PostgreSQL Schema Draft Validation #123 (`51526890010`) SUCCESS: PG15 and PG16, 51 steps each. Cloud Auth Integration #562 (`51526890126`) SUCCESS: PG15 and PG16, 28 steps each. CI containers only; no production Supabase migration.
- No tests skipped or weakened. No production schema/data/deployment changed. SQLite remains opt-in; JSON default; LAN loopback-only.
- Next: complete #529/#530 Windows installer + Electron SQLite smoke + release verification; then inspect the resulting release HEAD and update final evidence.

## 2026-12-24 — Atomic local backup and pre-restore recovery batch (CI pending)

- Re-read live handoff/work log, main HEAD, recent commits and Actions. Baseline `ff9e5395820d233b9f74e11ea4e1975af729f12b`; Run #526 (`51336007698`) SUCCESS, all 20 workflow steps. Pairing/device route batch is verified.
- Audited local SQLite store, backup service/UI, server backup/download/restore APIs, workflow and tests. No backup-specific tests existed.
- Found same-second backup filename overwrite risk, direct-to-final-file writes, scattered filename validation, unbounded reads, and no guaranteed pre-restore recovery snapshot for either restore API.
- Added `src/server/localBackupStore.ts`: atomic temp-write + fsync + hard-link publication, collision-safe suffixes, strict filename validation, regular-file and 100 MB bounds, required-state validation and best-effort retention.
- Integrated automated backups, backup download, file restore and uploaded-payload restore. Both restore endpoints now save a local recovery snapshot before `writeDb`; if snapshot creation fails, active JSON/SQLite data is not replaced.
- Updated restore confirmation UI to explain the safety snapshot.
- Added `src/server/localBackupStore.test.ts` for atomic/collision behavior, path traversal/malformed files, retention, recovery snapshot surviving simulated SQLite write failure, successful restore and SQLite restart persistence. Registered in Windows CI.
- Code commit and workflow run pending; do not mark verified until CI completes. No tests weakened/skipped.
- No Supabase production migrations, customer data, Vercel deployment or production DB changes. SQLite stays opt-in; LAN remains loopback-only.
- Next: validate CI; then test full restore flows on JSON and SQLite in Electron before changing storage defaults.

## 2026-12-23 — Local device route integration and UI authorization alignment

- Baseline main included the successful pairing-rate-limit batch (Run #524, `51333148262`) and prior Run #521 (`51333045092`); both SUCCESS.
- Extracted paired-device issue/list/pair/revoke endpoints from `server.ts` into dependency-injected `src/server/localDeviceRouter.ts`; mounted it with the existing live-session/Owner-Admin middleware, persistent registry/session stores, credential verifier and rate limiters.
- Added HTTP integration tests for unauthenticated and Manager denial, Owner/Admin access, invalid credentials, one-time code/replay, expiry, no-store responses, device list, device-bound session creation, revoke and session invalidation.
- Fixed a frontend/backend mismatch: LocalDeviceManagement UI is now Owner/Admin-only, matching server policy.
- Commits: `5b203b35a6cfdef730b9582031fd43a587bc19e5` (router, tests, server integration, UI, CI registration); `a0381bdeddd2c9b735ea81545f8d63b54b6240e9` (test isolation fix).
- CI Run #525 (`51335753872`) FAILED only in the expiry test assertion: a revoked device from the preceding test remained in the shared registry. 50/51 tests passed; changed assertion to compare with the baseline device count rather than assuming an empty shared registry. No production code regression indicated by that failure.
- CI Run #526 (`51336007698`) queued for the corrected test commit. Await full workflow before marking batch CI-verified.
- Run #525 auto-versioned to v1.1.254 and pushed tag before tests; later release steps were skipped after failure.
- No production DB/data/deployment changes. SQLite remains opt-in; JSON remains default; LAN remains loopback-only.
- Next: verify Run #526. If green, proceed to next security gap: device-pairing endpoint contract and server authorization negative cases beyond the tested local router, then broader SQLite backup/restore acceptance.

## 2026-12-23 — Continuity audit and baseline

- Re-read live repository metadata, `main` branch head, recent commit list, root tree, workflow runs, and existing project context/audit documents.
- Repository: `devrupeshgadkhe/Repo_billingOnHands`; default branch `main`; observed HEAD `8e548d51b1843198afd8de46b6ef97a6bfe4dc96`. HEAD is an automated version bump from parent `6c243194ab26f43c0e79dccab186d3aa4e859df9`.
- Branch protection is disabled according to GitHub branch metadata.
- Run #519 (`51330579798`) for `5baf87a2aea9243bf30f6a78448e3f1c7921584f`: SUCCESS; all workflow steps passed, including TypeScript, web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Run #520 (`51330614092`) for `6c243194ab26f43c0e79dccab186d3aa4e859df9`: IN PROGRESS at audit time. Must poll before claiming latest integration verified.
- Run #518 (`51328150592`) SUCCESS for SQLite auth metadata durability batch; Run #517 (`51328119603`) SUCCESS. Run #516 failed on transient Windows EBUSY cleanup; retry fix passed in #518.
- Reconciled recent history: SQLite metadata durability, local sessions, pairing registry and Device Management UI already exist. Quotations have substantial completed work; user explicitly says quotation work is complete. Do not repeat the old audit's Cloud Quotations gap as current fact or start quotations again without source/test evidence of a specific defect.
- Existing documentation includes stale/conflicting statements: root `PROJECT_CONTEXT.md` and `CURRENT_TASK.md` mix older states; `docs/PRODUCTION_READINESS_AUDIT_2026-12-21.md` and `docs/BUSINESS_MODULE_PARITY_MATRIX.md` predate later quotation and loyalty work. Keep them as historical evidence; this handoff is the current continuation baseline.
- Added and re-fetched the three continuity files on main: `docs/AI_HANDOFF.md`, `docs/AI_WORK_LOG.md`, `docs/AI_CONTINUATION_PROMPT.md` (creation commits `40a33bde`, `085524b7`, `10ea0d3e`).
- No production Supabase schema/data, Vercel deployment or customer data was changed in this audit.
- Next: poll #520; inspect pairing/device routes against UI; add only missing integration tests; keep LAN loopback-only.

## 2026-12-23 — Pairing endpoint abuse-resistance batch

- Baseline main HEAD: `7301e41769cab00ec91cf60f5f43b49bcad0cedc`; previous Run #520 (`51330614092`) was rechecked and is SUCCESS with all 17 steps, including TypeScript, Web/API build, Windows installer, Electron SQLite smoke and release publishing.
- Audit found no pairing-specific rate limit in `server.ts`; the unauthenticated employee pairing endpoint verified username/password and then consumed a one-time code without attempt throttling.
- Added bounded process-local sliding-window limiter: 8 attempts/15 minutes per socket source and per source+username; HTTP 429 + Retry-After; successful pairing clears account-key attempts. Does not trust forwarded IP headers. Process-local limitation explicitly retained; LAN stays disabled.
- Files/commits: `src/server/localPairingRateLimit.ts` (`1f022b26`), tests (`f6492a9e`), `server.ts` (`aceb929a`), workflow test registration (`a9dcdedb`).
- Tests authored: allowed-window threshold/expiry, independent keys and clear, bounded cardinality/empty key, invalid configuration. Not yet executed in this environment; require GitHub Actions.
- Production database/data/deployment unchanged. No production or LAN configuration changed.
- Next: poll CI triggered by latest code/workflow commit; inspect TypeScript, local security test step, Web/API build, Windows packaging and Electron smoke. If green, continue with extracted route-level API tests and multi-client architecture design, without enabling LAN.

## Append template

### YYYY-MM-DD — Short batch title
- Baseline HEAD:
- Change/decision:
- Files/commits:
- Tests executed:
- CI workflow/run IDs and exact outcomes:
- Production/cloud side effects (must explicitly state none, or list approved action):
- Remaining blockers:
- Next single action:


## 2026-12-24 — Cloud Sync payload hardening and RLS coverage

**Repository:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main`.

**Commits**
- `f62730a7d8c9024317bfbb99409bd82ec339b344` — bounded JSON validator.
- `03618e68afda4ada03eef9c6960b12b58f86d6ff` — validator unit tests.
- `5535bccfd6a59ac48b9423ec52ff2dd5f273b756` — sync route validation.
- `e8a6c42252f69668e4289f76a9b179d923828aa1` — endpoint-specific Cloud JSON parsers.
- `092bbfa4b08dbeb29205f7b445b2d076ad6e8881` — body-size parser tests.
- `5123407b89213cf58b6b67d851a09ab9a010ba22` — sync route negative-path tests.
- `a210c536f814219f67ad7ee685c3398fa5bb05f9` — timestamp regex correction.
- `01e15224421fe15fe4d18ef97ceb7f8597c76a3c` — parser route regex correction.
- `b9391cb8a7059e87e274f30daaccb2af5b329f73` — strict device metadata validation.
- `22b12ec63e72c78f40557fa40bbee883a2d4a982` — expanded SQL RLS tests for five sync tables.
- `277c0f8e15946c06093e0627ad5b9f4ffb6c6356` — TypeScript-safe strict baseVersion validation.
- `e1de53d49145296a35225d4f72aa16afd3cbe421` — preserved INVALID_CHECKSUM error contract.
- `fec56bc3c190db4581214674a982dcee914b0e34` — corrected large-bootstrap parser test CSRF context.
- `019d741bea5dbc540d50ebff34865f6583539cf1` — corrected entity-ID control-character regex; final Cloud/PG CI passes.
- `090c253fcea914a6218fb26942b52c23678cb910` — automated application version bump to v1.1.285.

**Validation**
- Cloud Frontend #396 / `51572535678`: SUCCESS; 266 Cloud API tests (264 pass, 2 skipped, 0 fail), 9/9 Cloud browser E2E, TypeScript, local/cloud builds, Vercel and Cloud bundles.
- Cloud Authentication PostgreSQL #580 / `51572535934`: SUCCESS on PostgreSQL 15 and 16; RLS, sync concurrency, browser business workflows and real PostgreSQL auth integration passed.
- PostgreSQL Schema #128 / `51572044413`: SUCCESS on PostgreSQL 15 and 16; 51/51 steps each, including the expanded sync RLS SQL test.
- Windows Electron #600 / `51572535724`: pending at installer packaging as of this log. Do not claim full batch completion until installer, Electron SQLite smoke and release upload finish.

**Failures and corrections**
- Cloud #392 and Windows #595 initially found `baseVersion: unknown` TypeScript error; narrowed explicitly to `number | null`.
- Cloud #393 found a parser test missing CSRF context and a changed checksum error-code contract; both corrected.
- Cloud #395 and PostgreSQL #579 found entity IDs containing digits were rejected due to incorrectly escaped control-character regex; corrected in `019d741...`. Final Cloud #396 and PG #580 succeeded. No tests were weakened or skipped to obtain green CI.

**Safety**
- No schema migration/DDL changes or production DB operations. SQL fixtures run only in CI test databases.
- No production Vercel/Supabase deployment or secret changes. LAN remains loopback-only. Quotations were not touched.


## 2026-12-24 — Desktop-to-Cloud inbound delta staging, first-run setup and auth E2E

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Implementation**
- Added bounded remote pull validation, durable local inbox, payload hashing/idempotency, sequence collision detection, corrupt-inbox fail-closed handling, atomic file replacement, bounded pull paging, cursor persistence after inbox write, and per-installation sync overlap protection.
- Added Settings UI inbox pending count and sync result reporting.
- Added local PostgreSQL RLS tests for remote device pull cursor updates and local-only device denial.
- Added first-run policy permitting custom credentials to replace only the single documented temporary owner on a pristine blank store.
- Fixed local-session token selection so a local owner cookie is still validated when Authorization carries a separate developer bearer token. The developer portal remains owner-session gated and requires its own developer token.
- Added owner-session + developer-token boundary tests and wired the full desktop-to-cloud E2E into Cloud Authentication PostgreSQL CI.

**Key commits**
- `19ed2a3f9b7103e46b2b719236bd0893e23d5e59` — inbound sync inbox/pull foundation.
- `74f23e7a029847fc792c912db6c876011ba3398b` — inbox unit tests.
- `e1a10c47da89752dc83426d3a7bf93f26f0694e9` — frontend inbox status.
- `58631ca321d1c5fdbd3f87251428a728a19dcd4e` — SQL RLS pull cursor coverage.
- `018e3c3277fbd51837abe548078dd41d5bbf7cc8` — strict inbox read validation.
- `d6f9cb54d664ca94a60989e16dae48f8a8631795` — pull page size/byte bounds.
- `9f6c24ce70842b5fa9d1cd4e1fd2b67e69aa9446` — sync overlap lock.
- `d38dde4eed71e4e78a27013d619a936dc8704172` — first-run temporary owner policy.
- `514a391b74deeb149f1f450f57f00d5862e786c8` — owner cookie precedence with developer bearer.
- `66dbfcc5b85449039d3628e86f742d000207d876` — final E2E enrollment fixture.
- `2e4814376fc0eebb3b6e2afcf6728e0215922ed5` — auto version bump v1.1.295.

**CI**
- Cloud Frontend #611 / `51579327843`: SUCCESS.
- Cloud Authentication PostgreSQL #611 / `51579328064`: SUCCESS on PostgreSQL 15 and 16. Both ran and passed the new local desktop-to-cloud E2E, sync cursor tests, owner setup policy, developer auth boundary, RLS, concurrency and business workflow tests.
- Windows Electron #633 / `51579328049`: still IN PROGRESS at Windows executable packaging when logged. All earlier setup, SQLite/network policy, TypeScript, web/backend build and icon steps passed; smoke, latest.yml and release upload pending.
- Intermediate E2E failures were corrected without skipping tests: temporary default owner replacement was too strict for a pristine blank database; developer portal E2E lacked owner-session cookie context; local session cookie was being masked by a different developer Authorization bearer; the test used stale email/password enrollment selectors and a network-idle wait. Final PG15/16 E2E runs passed.

**Safety**
- No migration DDL applied or production DB/customer data changed.
- No production deployment or secret changes.
- LAN remains loopback-only. Quotations untouched.
- Inbound remote payloads are staged only; no automatic live billing-state merge.

**Next**
- Complete Windows #633.
- Then implement new-device snapshot bootstrap/download and safe entity-specific inbound apply/conflict resolution. Include sidecar backup/restore and device expiry policy.


## 2026-12-24 — Safe single-shop bootstrap guard for secondary devices

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Finding**
- Existing Cloud snapshot download API and local inbound delta staging already existed. They were inspected and not recreated.
- A new device with no local `lastBootstrapAt` could enter the first-bootstrap path even when the shop already had a cloud snapshot. That created a risk that a secondary device's empty/local database could replace the established cloud snapshot.

**Implementation**
- Added a shop-scoped PostgreSQL transaction advisory lock before bootstrap work so competing initial bootstrap requests for the same shop serialize.
- Kept existing idempotent retries replayable.
- After idempotency replay handling, reject a distinct bootstrap request when the shop already has a snapshot: HTTP 409 / `SHOP_ALREADY_BOOTSTRAPPED`.
- Delete the rejected request's idempotency reservation so it does not remain stuck as an in-progress key.
- Local `/sync-now` now maps this code to a clear instruction to download/restore the existing cloud snapshot; it does not upload the secondary device's local database.
- Added route regression coverage for initial bootstrap, successful retry, a separately registered second device, rejected overwrite, unchanged snapshot/change-log counts, and rejected-key cleanup.

**Commits**
- `5ca01f79bfbaabc5f944d168f88a212caf153906` — shop-scoped bootstrap advisory lock.
- `4cd570df227d8d1350b3a421572db9e6e879779b` — reject second shop bootstrap.
- `1d52ec25ed3003cb263ed9ceb0c3c208b9d352d2` — secondary-device overwrite regression test.
- `060e9f9354a3eaa3c93a38bbae241c6a49d1626d` — local sync conflict message.
- `059ca10b27d6fb544ca6f8159150601a7622693d` — fix idempotency cleanup behavior in test mock.

**Tests / CI**
- Cloud Frontend #431 / `51583300718`: FAILED; 263 passed, 1 failed, 2 skipped. The mock deleted the cached idempotency record during expired-key cleanup, making the established retry fail. Corrected without skipping/weaking tests.
- Cloud Frontend #432 / `51583435218`: SUCCESS; TypeScript, 266 API tests (264 passed, 0 failed, 2 skipped), local/cloud production builds, Vercel/Cloud bundles, and 9/9 browser E2E.
- Cloud Authentication PostgreSQL #616 / `51583435252`: SUCCESS on PostgreSQL 15 and 16. Both passed the complete schema runner, RLS/tenant isolation, sync tests/concurrency, business browser E2E, local desktop-to-cloud orchestration E2E, and auth integration.
- Initial Cloud Authentication #615 / `51583300692` was superseded by #616 after the test-mock correction.
- Windows Electron #638 / `51583435219`: PENDING; no job had started at last check. Do not mark the complete release/desktop batch finished until it passes.
- Vercel commit checks remain FAILED for `repo-billing-on-hands` and `billing-on-hands-cloud-migration` with `build-rate-limit`; no production deployment was attempted.

**Safety**
- No migration DDL or production DB/customer data changed.
- No production Supabase/Vercel deployment, secrets, or LAN exposure changed.
- LAN remains loopback-only. Quotations untouched.

**Remaining / next**
- This prevents duplicate bootstrap overwrite but does not yet complete new-device cloud snapshot download/restore or inbound entity apply.
- Next: authenticated secondary-device snapshot download, local staging/restore with a pre-restore backup, and replay/conflict tests. Keep automatic live apply disabled until stock/accounting invariants are defined and tested.
- Readiness unchanged: Local 70%, Cloud 55%, LAN 0%, Production Operations 30%, Client Delivery 63%, Overall 50%. Do not inflate readiness by +5% per commit; this batch is a verified safety guard, not complete multi-device restore capability.



## 2026-12-24 — Authenticated secondary-device Cloud snapshot restore

**Repository/branch:** `devrupeshgadkhe/Repo_billingOnHands` / `main`.

**Baseline and findings**
- Re-read current handoff/work log and inspected live main, commits, Cloud sync snapshot API, PostgreSQL RLS test, local sync client, local backup/restore API, SQLite persistence and Settings UI.
- Existing snapshot GET endpoint and local safety-backup restore route were already present; they were reused, not rebuilt. Existing inbound delta staging remains review-only.
- Existing bootstrap protection prevents a second device from overwriting a shop snapshot. This batch completes the next missing leg: secure snapshot preview and explicit local restore.

**Implementation**
- Added Owner/Admin-only `POST /api/cloud-sync/snapshot-preview` with cloud CSRF/login, registered device snapshot GET, checksum verification, exact entity-count reconciliation, migration UUID validation and positive safe cursor validation.
- Preview does not mutate local DB. It fails closed if local operational records exist or local outbox has pending/conflict/rejected entries.
- Settings UI displays checksum/cursor/entity counts and requires an explicit danger confirmation before restore.
- Restore uses the existing `/api/db/restore` endpoint, which writes a pre-restore safety backup before replacing JSON/SQLite state. After successful restore, a separate cursor-commit endpoint verifies exact counts and the preview's checksum/cursor.
- Cursor commit requires a fresh authenticated preview in server memory (15-minute expiry), exact metadata match, and consumes the preview after success. Arbitrary cursor advancement without a preview returns `SNAPSHOT_PREVIEW_REQUIRED`.
- Added SQL RLS assertion for the remote shop's own snapshot metadata (checksum, payload, sequence). No schema DDL/migration changed.
- Settings uses the app's confirmation dialog and reloads workspace after successful restore.

**Commits**
- `e74302ba9c9e6117dfe60c3a730fe2d56a574093` — authenticated cloud snapshot preview.
- `0ddeecd4b903c54045dc6fb058fa236a72fafb4b` — Owner/Admin gate.
- `f69d449391c9f7472b2436908201f2d98a1c5f49` — Settings UI preview/restore.
- `2995cec849960d380c89aed6b7dd21b00fab918f` — snapshot route and validation tests.
- `7d26e0a6b28e75d8f971d198c611943d05d22653` — Cloud Auth CI registration.
- `b8aca880ffb075a5b154aef328db7e6a958c3de4` — SQL snapshot RLS metadata assertion.
- `d15833d463761a0a47484cabb76237b704c8cd3b` — Cloud Frontend CI registration.
- `6f3b845401136f948d4332870669e1017848761a` — fresh-preview cursor-commit guard.
- `4903cbee4dbd696e8b19c8d5b555e9220048c661` — fresh-preview cursor-commit regression test.
- `d950a59a94e73826315347136bac0597228b22e0` — confirmation dialog and reload UX.
- Automated app version: `1.1.298`, version commit `56a1dd3cf6ae5a0a096a0473310260ff74f7a962`.

**Tests and CI**
- Cloud Frontend #439 / run `51586681883`: SUCCESS. TypeScript; snapshot tests 6/6; Cloud API 266 total (264 passed, 0 failed, 2 existing skipped); local/cloud builds; Vercel and dedicated Cloud bundles; browser E2E 9/9.
- Cloud Authentication PostgreSQL #622 / run `51586660085`: SUCCESS on PostgreSQL 15 and 16. Both passed schema/migration runner, RLS, cloud API suite, local sync tests, snapshot preview/cursor tests 6/6, advisory-lock concurrency, browser business E2E 9/9, desktop-to-cloud orchestration E2E and real PostgreSQL auth integration.
- PostgreSQL Schema Draft Validation #130 / run `51586232969`: SUCCESS on PostgreSQL 15 and 16, including the SQL snapshot metadata RLS assertion.
- Windows Electron #646 / run `51586681910`: PENDING / no job started at last check. Previous #638 / `51583435219` was SUCCESS for v1.1.297; it does not validate this latest source SHA. Do not mark current Windows release verified until #646 completes.
- Vercel checks remain failed on both projects with `build-rate-limit`; no production deploy was attempted.

**Failures/cancellations**
- Intermediate Cloud Frontend #436 and Cloud Auth #620 completed successfully before the cursor-preview hardening; later rapid commits cancelled superseded runs #437/#438/#621. Final code is verified by #439 and #622. No tests skipped or weakened to obtain green CI.
- Windows #643–#645 were cancelled by subsequent pushes; latest Windows run is #646.

**Safety**
- No production DB/customer data or Supabase schema/data touched; no production deployment, secret or LAN changes. SQL change was test-only. LAN remains loopback-only. Quotations untouched.

**Readiness / next**
- Evidence-based estimate: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%. This is a bounded verified improvement, not an automatic +5% per push; automatic entity apply, conflict resolution, LAN and deployment remain unverified.
- Next: entity-specific inbound delta review/apply with immutable invoice/payment/stock invariants, conflict UX, replay protection and backup/rollback tests. Keep live auto-merge disabled until the invariants pass.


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

---

# 2026-12-25 — Supabase/Vercel runtime checkpoint and context correction

- Repository: `devrupeshgadkhe/Repo_billingOnHands`; branch `main`; application source/deployment SHA `d9839306c1adc82d75c031ffbe3117be402c1ea7` (subsequent `main` commits are context-document updates).
- Added `docs/CURRENT_ENVIRONMENT_STATUS.md` as the canonical current environment/verification record. It supersedes stale environment statements in earlier historical sections.
- Active Supabase: project `Billing-On-Hands`, ref `eopbuxayflecxeusvhyi`, PostgreSQL 17.12, ap-south-1. Migrations 001–027 applied; last verified 74 public tables, all RLS enabled+forced, 71 policies, 27 migration rows, 0 application rows. Previous refs are obsolete.
- Read-only catalog audit for `billing_app_login` shows LOGIN, NOBYPASSRLS, membership in `billing_app_runtime`, and no unexpected/privileged memberships, protected identity-table privileges, public table ownership or CREATE privileges. This audit ran through the administrative SQL connection and is not proof of the Vercel runtime's actual connection identity.
- Vercel Production env key inventory shows `CLOUD_DATABASE_URL`, `DATABASE_URL`, `BOH_STORAGE_MODE`, `CLOUD_ALLOWED_ORIGINS`, and `CLOUD_TRUST_PROXY_HOPS` exist. Secret values were not decrypted/read.
- Production deployment `dpl_HXXzCWnWmJxUWWcyNT24GuU2dGF8` reached READY on source `d983930...` and received the canonical production alias. However, `GET /health/ready` returned HTTP 503 `{"status":"not_ready","database":"runtime_role_unverified"}`. The Vercel handler maps any Cloud runtime role-check failure to this response; the underlying exception is not exposed. Cloud DB readiness is NOT verified.
- CI: PostgreSQL Schema #153 / run `51774647413` SUCCESS on `e9f5bf33...`; Windows Electron #647 / run `51774647357` SUCCESS on `e9f5bf33...`; Cloud Authentication PostgreSQL #678 / run `51774642867` SUCCESS on `e1f83e9...`. These are not production DB readiness tests.
- Next: privately validate/rotate the `CLOUD_DATABASE_URL` credential if required, confirm runtime authenticates as `billing_app_login`, re-test readiness 200, then test Cloud auth, tenant isolation and safe CRUD. Never request or store passwords in chat/docs. No customer data or destructive DB operation was performed in this checkpoint.
- No application source changed in this documentation checkpoint. Do not claim Cloud SaaS go-live or tenant CRUD acceptance.


## 2026-12-27 — Maharashtra Wine/Liquor multi-tax foundation

**Scope:** Started the user's requested Wine Shop / Liquor Shop tax audit in `devrupeshgadkhe/Repo_billingOnHands` on `main`.

**Verified findings**
- `LiquorPurchaseItem` and `LiquorWholesaleSaleItem` currently store one `taxPercent` / `taxAmount`; counter sale lines do not store tax.
- Dedicated `LiquorSettings` only has a TCS-in-landed-cost boolean and no configurable VAT/GST/Excise/TCS rule master.
- Classic `wine_shop` routes through the general POS; dedicated `LiquorWorkspace` is currently mounted for `liquor_shop`. Both paths must be addressed for parity.
- Official Maharashtra VAT schedule (published as at 31-Mar-2025) lists 65% for foreign liquor excluding wine and country liquor, 40% for wine, and 20% for specified bulk wine. The Maharashtra State Excise MRP calculator is product/category-specific and shows VAT as part of MRP computation; current effective rates must be validated before production activation.
- Income-tax Act 2025 section 394 lists 2% TCS on alcoholic liquor from 1-Apr-2026, with a specific exception for retail purchase for personal consumption. Do not apply TCS indiscriminately to walk-in retail bills.
- GST is not applicable to alcoholic liquor for human consumption; retain GST only for any separately GST-taxable non-alcoholic goods/services.

**Foundation changes**
- Added typed effective-dated tax rules scoped by product type and transaction type.
- Added a pure tax calculation helper for multiple VAT/GST/TCS/Excise/Other components, price-inclusive components, TCS personal-retail exclusion, and summary totals.
- Added focused unit tests covering multi-component totals, TCS retail exemption, scope/effective dates, inclusive-price handling, and invalid input.
- Added a tax-rule configuration editor in Liquor Shop settings. New rules default disabled and at 0%; no unverified statutory rates are preloaded.

**Not yet complete**
- The tax-rule master is not yet connected to purchase, wholesale, counter sale, classic Wine Shop POS, invoice snapshots, printouts, reports, daily closing or Cloud APIs.
- No existing bills or production data were changed.
- Run the focused tests and TypeScript build/CI before considering this foundation verified. Continue with server-side transaction integration and immutable tax snapshots next.

**TCS legal-rule correction (2026-12-27)**
- Rechecked the amended Income-tax Act, 2025 section 394 directly. From 1-Apr-2026, sale of alcoholic liquor is subject to 2% TCS collected by the seller. The statutory section 394(2) declaration exception is for qualifying manufacturing/processing/production/power-generation use and is not a general personal-retail exemption.
- Updated the tax engine to collect TCS from retail and wholesale buyers from 1-Apr-2026, with a separate explicit flag for the statutory written-declaration exemption. Historical pre-1-Apr-2026 personal-retail treatment remains date-scoped.
- New Liquor Shop defaults now seed an enabled 2% TCS rule effective 1-Apr-2026 across purchase and sale scopes. Other rates remain unseeded/disabled pending current State notification verification.


## 2026-12-27 — Wine Shop configurable multi-tax purchase implementation

- Worked only in `devrupeshgadkhe/Repo_billingOnHands`, branch `main`. No scratch repository used.
- Extended LiquorSettings with configurable tax rules and added server-side validation/persistence for VAT, GST, TCS, Excise and custom rules. Added zero-rate editable templates for non-TCS components; current TCS default is 2% effective 2026-04-01 and can be edited.
- Local Liquor Shop purchase lines now support multiple selected tax components, per-bill rate overrides, recoverable/non-creditable flags, inclusive tax handling, effective-date/product-type checks and immutable tax component snapshots. Purchase edits restore saved selections. Legacy taxPercent records remain supported.
- Cloud Wine Shop Purchase Inward now exposes named VAT/GST/Excise/TCS/Other/Custom charge choices, multiple independent charge rows, editable taxable base/rate/amount and tax treatment. Informational charges are excluded from grand total to avoid adding tax already embedded in supplier price a second time.
- Added focused purchase-tax regression tests for multiple components, editable rates, TCS separation, inclusive tax, effective dates and product scope. Added Cloud purchase charge total test for informational components.
- Corrected legal TCS behavior after checking the amended Income-tax Act, 2025 section 394 and Finance Act 2026: 2% on alcoholic liquor from 1-Apr-2026; section 394(2) Form 127 exception is for qualifying manufacturing/processing/production/power-generation use, not ordinary personal retail. Historical pre-1-Apr-2026 treatment remains date-scoped.
- Main application code SHA: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- CI: Cloud Frontend Validation `52098703324` SUCCESS (TypeScript, focused liquor purchase-tax tests, Cloud tests, local/cloud/Vercel builds and browser E2E); Cloud Authentication PostgreSQL Integration `52098703310` SUCCESS on PostgreSQL 15/16/17. Windows Electron `52098703325` PENDING at time of this log; prior Windows run was still packaging and is not evidence for the latest source.
- No Supabase schema migration was added/applied; no production database/customer data was modified.
- Next: integrate tax/TCS into counter and wholesale sale posting, invoice snapshots/printouts, reports and daily closing; then verify Windows Electron packaging and Cloud/Local parity. This is a purchase-entry milestone, not full Wine Shop tax completion.


## 2026-12-27 — Sales-tax integration audit and CI closure (implementation still pending)

- Rechecked `devrupeshgadkhe/Repo_billingOnHands` on `main`. Latest observed HEAD: `9fd74a53a0e6dec1067a60584fa5950ac190cc42` (automated v1.1.306 version bump, `[skip ci]`); multi-tax purchase source SHA: `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`.
- Verified CI for the purchase milestone: Cloud Frontend Validation `52098703324` SUCCESS; Cloud Authentication PostgreSQL Integration `52098703310` SUCCESS on PostgreSQL 15, 16 and 17; Windows Electron `52098703325` SUCCESS. Windows job `build-windows` completed all steps including offline SQLite migration/persistence/network policy, TypeScript, Web/API build, installer, Electron SQLite smoke, latest.yml and release upload.
- Backend audit of `src/server/cloud/liquorRoutes.ts`: counter sales currently validate only item, bottle quantity, unit rate and payment mode; server computes payment totals from quantity × unit rate and persists no tax/TCS component snapshots. Wholesale sales currently set invoice-line `tax_amount=0`, `total_amount=amount_before_tax`; line `extra_snapshot` contains rate-basis/override metadata, not tax components. Neither path integrates the purchase tax rule master.
- Report audit: tax component aggregation is presently purchase-only. Sales tax/TCS reporting and explicit tax reconciliation in daily close are outstanding. Current counter and wholesale totals remain untaxed.
- No sales implementation was committed in this audit; no production database, migration or customer data was changed. The Wine Shop tax module is therefore NOT complete.
- Next work must integrate a shared, server-validated sale tax engine into Cloud and Local counter/wholesale sales; persist immutable line-level component snapshots; collect TCS correctly with evidence-backed Form 127 exception; update invoice/receipt print, sale returns, reports and daily close; and audit classic Wine Shop POS parity. Inspect PostgreSQL and SQLite schema/migrations first; add migration(s) only when necessary, never apply to production without approval. Keep rates/customer prices editable and avoid unverified statutory rates.
- Legal TCS note: section 394 rate is 2% from 2026-04-01; Form 127 exception is only for qualifying manufacturing/processing/production/power-generation use, not ordinary personal retail. This corrects older contradictory text above.


## 2026-12-27 — Wine Shop sales-tax audit and CI reconciliation

- Rechecked live `main` in the original repository only. Purchase-side multi-tax work remains the latest application code at `0ef2a833bb1a62c6dae494f0aa1c537731a8696d`; no sales-tax source code was changed in this audit.
- Confirmed Cloud Counter Sale currently accepts no tax fields, calculates cash/UPI/card/other totals from quantity × rate only, and stores no tax component breakdown in its response/audit snapshot.
- Confirmed Cloud Wholesale Sale currently accepts no tax fields, sets invoice header total equal to untaxed subtotal, writes invoice-line `tax_amount=0`, and posts the untaxed subtotal to the party ledger. Existing invoice-line `extra_snapshot` contains rate metadata only.
- Confirmed CloudOperations exposes multiple tax/charge rows for Purchase Inward only; Counter and Wholesale forms do not include sale-tax rows in their payloads.
- This is an audit finding, not an implementation completion. Counter-sale schema, classic/local Wine Shop POS, print templates, reports and daily-close aggregations still require inspection before deciding the safe persistence design. No migration was added or applied.
- CI reconciliation: Cloud Frontend Validation `52098703324` SUCCESS; Cloud Authentication PostgreSQL Integration `52098703310` SUCCESS on PostgreSQL 15/16/17; Windows Electron `52098703325` SUCCESS (the previous note's PENDING status is superseded).
- No production DB/customer data, Supabase schema, Vercel deployment or secrets were changed. Production readiness remains as documented in `CURRENT_ENVIRONMENT_STATUS.md`.
- Next: implement configurable tax calculation and immutable component snapshots across counter/wholesale sales, Form 127 evidence checks, invoice/receipt printouts, returns, tax reports and daily closing; then verify Cloud/Local parity and all relevant CI.


## 2026-12-27 — Sale-tax schema inspection and task-pointer correction

- Revalidated current `main` at `bfa7437489fe12e4d9ffa696a1434d770dc0b8dc`; the three purchase-milestone CI workflows remain SUCCESS: Cloud Frontend `52098703324`, PostgreSQL Integration `52098703310` (15/16/17), Windows Electron `52098703325`.
- Inspected PostgreSQL draft schema: `liquor_counter_sale_lines` currently has no tax snapshot field; `invoice_lines.extra_snapshot` is already JSONB and is suitable for wholesale line snapshots without a new invoice-line column. A reviewed PostgreSQL migration is required before persisting counter-sale tax snapshots.
- Inspected local persistence: SQLite uses the versioned `boh_local_state` JSON envelope rather than per-business relational tables. Local sale tax snapshots should extend the typed JSON state compatibly; do not invent a separate SQLite line-table migration.
- Confirmed existing `LiquorTaxRule` / `calculateLiquorTaxBreakdown` supports transaction, product and effective-date scopes and the statutory TCS rate behavior, but the posting routes still need to load/validate authoritative configured rules and retain Form 127 evidence. A client-provided boolean must not be treated as sufficient exemption proof.
- Corrected stale root `CURRENT_TASK.md` that still pointed at the earlier Vercel runtime investigation; it now points to Wine Shop sales-tax parity and lists the verified schema constraints and safe implementation order.
- Documentation-only commit: `fde8238480846b267c25b3bd99d9325713342614`. No application code, SQL migration, production database, customer data, secrets or deployment changed. No tests were run because this commit changes only the task pointer.
- Next implementation: locate and verify the authoritative Cloud tax-rule persistence/configuration path, then implement shared validated Cloud + Local Counter/Wholesale tax snapshots, payment/ledger reconciliation and regression tests. Keep the sale tax module marked incomplete until print, returns, reports and daily-close parity are covered.


## 2026-12-27 — Liquor Shop Purchase Smart Scan restoration (CI pending)

- User reported that the automatic AI purchase scan was missing from the Liquor Shop Operations workflow and requested the familiar capability restored under the name “Smart Scan” (not “AI Upload”).
- Inspected the original repository's current source. The Gemini scanner was not deleted wholesale: server.ts still provides /api/ai/quota-status, /api/ai/parse-invoice (and scanner aliases), /api/ai/parse-items-list; InvoiceUploadModal, CameraScannerModal and ItemsScanModal remain; scanner architecture specifications remain in AI_INVOICE_SCANNER_MASTER_PROMPT.txt and AI_OCR_PURCHASE_BILL_MODEL_GUIDE.txt.
- Root cause: the dedicated Liquor Shop UI component src/components/liquor/LiquorPurchasesView.tsx had no connection to InvoiceUploadModal, so the scan feature was inaccessible in this business-mode workflow.
- Implemented commit 48dff15e6ac48c1a0d5589f6e8d660e82e41ed43: added quota-gated Smart Scan button to Liquor Shop New Purchase Entry; reused existing Gemini invoice upload/review/camera modal; maps supplier by GSTIN/name, invoice number/date, product match, case/bottle quantity, unit rate and discount into editable purchase draft lines. GST selection is only mapped when an enabled purchase GST rule exactly matches the product scope, rate and effective date. Unmatched products and unconfigured GST are flagged for manual review. No automatic posting.
- CI runs triggered for this commit: Cloud Frontend Validation 52104168107 (queued at last check); Windows Electron 52104168169 (in progress at last check). Inspect completion and job logs before claiming success. No local test/build was run.
- No backend changes, key/secret changes, production database migrations/writes, Vercel deployment, or customer data changes.
- Follow-up: verify CI; manually validate Smart Scan UI with available Gemini quota; check quantity-unit mapping for the supplier invoice formats used by Liquor Shop; then assess Cloud Wine Shop Purchase Inward and other sales/purchase menu entrypoints for consistent access.


## 2026-12-27 — Consistent Smart Scan naming across Sales/Purchase

- Verified that the standard Sales and Purchase invoice screen (src/components/InvoicingView.tsx) already contained a quota-gated InvoiceUploadModal integration for both transaction types. Its visible action was labelled “Scan Bill”, which obscured the feature's consistent product name.
- Commit 5bee43fd8a998c45a886cd1d31fbf04b978d4f56 changes the user-facing label and tooltip to “Smart Scan” for both Sales and Purchase without changing scanner logic.
- Liquor Shop's dedicated purchase screen remains separately restored by 48dff15e6ac48c1a0d5589f6e8d660e82e41ed43.
- CI for the Liquor Smart Scan code commit remains in progress at the time of this note; inspect Cloud Frontend Validation 52104168107 and Windows Electron 52104168169 before claiming verification. No local test/build run was available.


## 2026-12-27 — Cloud Party validation, mobile navigation and role menus

- User reported that a newly created Cloud Wine Shop could log in successfully, but Party creation returned “Party contains unsupported properties.” Root cause confirmed in `src/cloud/CloudParties.tsx`: the create payload included `isActive`, while `src/server/cloud/partyRoutes.ts` intentionally allows that field only on PATCH/update. Commit `9126147a1d8002497d40879bf5065e80673b470d` removes `isActive` from POST while preserving it for updates. Server validation/security contract was not weakened.
- Commit `92d5946d24b15aca87e2062fe5edbade69ac3aa3` adds a mobile hamburger/off-canvas navigation drawer to Cloud and filters menus using the shop role's capabilities. Commit `4cc8786e84b47f1bd66ee0773b3a83f4cc69275a` adds the matching responsive drawer/overlay styling, following the original local app's mobile sidebar pattern.
- Verification: Cloud Frontend Validation run `52124514610` for commit `4cc8786` completed SUCCESS. Vercel production deployment for `4cc8786` (`dpl_5dq5pUqCWF9mLK8KzUJnBEMMENmu`) was still BUILDING at the last check; do not ask the user to test the new UI until it is READY and the production alias is assigned. Windows Electron workflow `52124514624` was still pending at the last check.
- Confirmed remaining parity gap: local Liquor Purchase already uses Gemini Smart Scan through `InvoiceUploadModal` (photo/PDF, review-before-apply, supplier/invoice/date/product/quantity/rate/discount extraction and tax/product review warnings). Cloud `CloudOperations` Purchase Inward has no Smart Scan control and Cloud API has no corresponding AI parse route. Cloud Wine Shop purchase line/API schema also currently lacks line-level discount support; do not add a scanner button that silently drops extracted discount/tax details. Restore the existing Smart Scan review flow and required field parity before claiming it complete. Do not change the original customer workflow or auto-post scanned bills.
- No production database schema/data, customer records, credentials or secrets were changed in this batch.


## 2026-12-28 — Owner Tax Settings UI validation and deployment refresh

- Refreshed current `main`: `2b5919e5c23acd8172ddc460bbfeb749b362751f` (automated v1.1.333 release bump).
- Cloud Frontend Validation run `52218188400` for `54a505900a62e54ba7ecfd4d94f256618e980d44`: SUCCESS.
- Windows Electron run `52218188435` for the same source: SUCCESS.
- Current main Vercel production deployment `dpl_HBc27MzEwQoVVAzJVsh51rRXrdHC` (source SHA `2b5919e5c23acd8172ddc460bbfeb749b362751f`) is READY. The older direct deployment for `54a5059` was CANCELED as superseded; latest main is deployed.
- Rechecked sale-posting gap: Cloud Counter Sale and Wholesale Sale still do not use the persisted configurable tax rules. Counter has no line tax snapshot; Wholesale stores zero tax and posts untaxed totals. The tax engine and settings API exist, but sale posting and downstream reconciliation remain unimplemented.
- No application code or production data/schema changed in this verification pass.


## 2026-12-28 — Cloud Liquor sales taxation, snapshots, returns and reporting

- Added shared server-authoritative sale tax calculator and tests for inclusive/exclusive tax, configured-rule matching, effective dates, no-rule behavior and original-snapshot return proration.
- Integrated configured rules into Cloud Counter Sale and Wholesale Sale. Counter lines persist JSONB tax snapshots; header tax totals and payment-mode totals include collected tax. Wholesale invoice line snapshots are stored in `extra_snapshot`; invoice total and party ledger use the collected amount.
- Formal wholesale sale returns prorate original tax snapshots and reverse the original tax amount; reports now include counter, wholesale and negative wholesale-return tax components. CloudOperations shows collected/embedded tax in post confirmation.
- Additive migration `20261228041129_liquor_sale_tax_snapshots` applied to Supabase project `eopbuxayflecxeusvhyi`; repository migration history registered for 028 and 029. No customer transaction/stock/ledger writes or secrets changed.
- Added SQL schema test 018 and wired it into Cloud PostgreSQL integration. Live schema test passed. Cloud Frontend Validation 52222721278 SUCCESS; Cloud Authentication PostgreSQL Integration 52222716289 SUCCESS on PG15/16/17; PostgreSQL Schema Draft Validation 52222613881 SUCCESS.
- Windows Electron run 52222721392 still running at Windows installer packaging; previous steps including SQLite tests, TypeScript and web build passed. Await installer, SQLite smoke and release upload before claiming Electron verification.
- Vercel deployment dpl_5odM15Aszxb4Wi4BVaJR1819U4kv for main d201bfa READY and production alias confirmed. Runtime error/fatal log query returned none; /health/ready has not been rechecked (last known HTTP 503 runtime_role_unverified).
- Next: finish Electron run; then implement Cloud Smart Scan with purchase discount/per-line tax persistence and review-first behavior, followed by a properly tenant-scoped Cloud AI Munimji. Preserve local AI client boundaries and never auto-post scans.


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


## Work log — Digital Munimji Cloud first implementation (2026-12-28)
1. Audited Offline Munimji prompt, processor, local database context and action executor. Extracted the exact 12,121-character system prompt into shared `src/services/munimjiSystemPrompt.ts`; Offline processor now references it without changing the local action executor.
2. Added Cloud-only authenticated command API and shop-scoped context builder for active product catalogue and stock, using existing Cloud transaction and capability enforcement. No Local JSON DB or Offline endpoint is called.
3. Added a multilingual Cloud drawer with message history and Offline-style cards. Added server-only Gemini key handling, configurable server model, read-only policy override, response validation and shared PostgreSQL rate limiting.
4. Added Cloud route tests. First TypeScript run exposed two type errors (message sender literal widening and rate-limit discriminant narrowing); fixed both. Final Cloud Frontend Validation run `52266377454` on code commit `611167a3f72d88078b505276c8914b81851a8d01` passed TypeScript, Cloud API tests, both app builds, Vercel bundle, Cloud API bundle, Offline Liquor clean-install acceptance and Cloud browser E2E.
5. Remaining: check PostgreSQL integration and Windows Electron run outcomes for the same code commit; configure/test server-side Gemini in a non-production preview or approved environment; add voice/audio/TTS and permission-aware finance, party ledger, offers, quotations, reports and liquor shift context; only then implement explicit-confirmation action handoff through existing Cloud business routes. No live database/deployment/secret changes were made.


## Work log — Digital Munimji / Liquor acceptance batch (2026-12-28)
1. Shared the exact Offline Munimji prompt with Cloud while leaving local action execution unchanged.
2. Added capability-aware Liquor context for purchase receipts, counter sales, wholesale invoices, returns, daily closings and party balances; restricted cost and balances to financial-report permission and omitted customer phone numbers from Gemini context.
3. Added browser voice typing (Marathi/Hindi/English) and optional speech playback to Cloud Munimji.
4. Added tests for role-scoped data, financial data boundaries, voice transcription, response cards and the Cloud Liquor browser journey (counter sale → return → daily close → reports).
5. Latest code commit `4e66897f0992ae80f479e04fad5c7ce7983b1e48`: Cloud Frontend run `52269774762` SUCCESS; PostgreSQL integration run `52269774735` SUCCESS on 15/16/17. Windows Electron run `52269774643` pending.
6. Remaining Munimji work: approved action confirmation/navigation via Cloud routes, broader offers/quotations/supplier/finance/report context and continuous audio. Remaining Liquor gates: shift policy/reconciliation, production migration approval, production environment validation and Maharashtra compliance review. No production changes.


## Follow-up work log — safe Munimji navigation (2026-12-28)
- Added a whitelist-only `NAVIGATE` action contract to Cloud Munimji. The parser rejects unknown tabs and all mutation action payloads. CloudApp validates the target against `canShowTab` for the active employee role before switching tabs; the drawer closes on success.
- Added parser unit tests for safe/unknown/mutation payloads and Playwright coverage for Reports navigation.
- The first browser run failed only because the test selector matched both the Reports page title and “Business reports” subtitle. Changed the assertion to exact heading match. Corrected Cloud Frontend run `52271364985` passes all stages on commit `e6a2403b0af35a22ba08ef9266a7d9252786150d`.
- PostgreSQL integration run `52270986596` on previous commit `926c8e8` passed Cloud API/unit stages on PG15/16/17; only the same browser selector assertion failed. A Windows Electron build for `926c8e8` was still in progress; the corrected `e6a2403` build was queued.


## Work log — Liquor Full-Day Closing acceptance (2026-12-28)
1. Confirmed and enforced the single `FULL_DAY` closing policy across DAY + NIGHT; closing API ignores client shift and persists `FULL_DAY`. Cash/UPI/card aggregation is business-date-wide.
2. Added PostgreSQL integration scenario for a NIGHT-only sale, one Full-Day close, stock/cash reconciliation and post-close rejection. Isolated it to a secondary godown and separate business date; test fixture seeds one bottle through a normal audited stock adjustment.
3. Corrected only test fixture expectations when the initial scenario overlapped a later tax test date and when the secondary godown had no remaining bottle. No production business logic was weakened.
4. Final CI for test commit `5d602b4fae2f406171f0f1e7a770d9a448d2e197`: Cloud Frontend `52282635931` SUCCESS (including Offline Liquor clean-install acceptance + Cloud browser E2E); PostgreSQL Integration `52282636351` SUCCESS on PG15/16/17.
5. Production blockers remain: Windows Electron release verification pending; Supabase migration 032 not applied and requires explicit approval; Vercel production env metadata lacks `GEMINI_API_KEY`; live financial/stock reconciliation and official Maharashtra licence/excise/tax/receipt/retention review are outstanding. No production database, secret or deployment change was performed.


## Work log — Windows release verification for Liquor batch (2026-12-28)
- Windows Electron run `52282328613` completed SUCCESS after refreshing to current main: executable packaging, Electron SQLite smoke test, update metadata and GitHub Release upload all passed.
- Same feature batch CI: Cloud Frontend `52282635931` SUCCESS; PostgreSQL 15/16/17 integration `52282636351` SUCCESS. Offline Liquor clean-install acceptance and Cloud browser E2E passed in Cloud Frontend; NIGHT-only Full-Day close integration passed in the PostgreSQL matrix.
- Remaining gates are production authorization/configuration and external reconciliation/compliance, not a known failing code test: approve/apply migration 032; configure production Gemini key; reconcile production ledgers/stock/cash/tax; obtain official Maharashtra compliance inputs.


## Work log — owner-approved Liquor migration 032 (2026-12-28)
- Received explicit user approval and applied `docs/sql/032_liquor_counter_sale_returns.sql` to Supabase project `eopbuxayflecxeusvhyi` as migration `liquor_counter_sale_returns` (version `20261228113357`).
- Verified both new columns and all three constraints after application. No existing return rows required backfill; no transaction rows were modified/deleted.
- Confirmed Smart Scan and Cloud Digital Munimji both read `GEMINI_API_KEY` from the same server-side environment variable. No alternate secret store is being introduced. Production Vercel env currently lacks the variable, so configure it in the existing project before production smoke testing.


## Work log — shared Gemini resolver and Liquor Munimji full-day totals (2026-12-28)
- Centralized the existing server `GEMINI_API_KEY` env resolution in `src/server/geminiKey.ts`; Offline server, Cloud Munimji and Cloud Liquor Smart Scan now call the same helper. It only reads the existing server environment variable and does not persist the key elsewhere.
- Added permission-gated `dailySettlementSummary` to Liquor Munimji context: last seven posted business dates, grouped across all shifts, with transaction count and full-day gross/cash/UPI/card sums. Updated the model instruction and unit tests; cashier without `reports.operational.read` receives no summary.
- CI on main commit `b9f3d695e7fc78e693f749fe995f6991aa6afe35`: Cloud Frontend `52286958920` SUCCESS; PostgreSQL 15/16/17 integration `52286958925` SUCCESS. Windows Electron `52286958897` pending at the time of this log update.


## Work log — Liquor Cloud Offline menu parity, menu 1 (2026-12-28)
- User clarified that Cloud Liquor menus/UI are not yet Offline parity or fully responsive. New sequence is Liquor-only, migrate all Offline menus one by one, match Offline UI and responsive behavior, then finish/test all functionality; other business modes follow only after Liquor is complete.
- Added `docs/LIQUOR_CLOUD_OFFLINE_PARITY.md` with the 16-menu inventory from `LiquorWorkspace.tsx` and migration/verification gates.
- Migrated first-pass Liquor Dashboard: new `CloudLiquorDashboard.tsx`, dedicated Wine Shop Overview route, Offline-aligned Liquor terminology, tenant/shop-scoped summary/product data, authorized menu shortcuts, and responsive CSS at phone/tablet/desktop widths.
- Cloud Frontend CI run `52289268523` was in progress at note time. Dashboard parity is not certified until CI/browser acceptance is complete. Next menu work is Products; do not start other business modes.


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
