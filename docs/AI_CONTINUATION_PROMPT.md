# Latest continuation — 2026-12-28: Cloud Liquor Purchase discount foundation

**Canonical repo:** `devrupeshgadkhe/Repo_billingOnHands`, branch `main` only. Latest observed main HEAD: `48282b9616d5de543a124a612d686b9fc3ac1fa7` (automated v1.1.336 version bump). No scratch repository.

## Completed in this batch

- Cloud Liquor Purchase line input now accepts an optional absolute `discountAmount`; omitted values remain zero for backward compatibility.
- Server validates non-negative money and rejects a discount greater than the gross line amount. Posted line cost and receipt subtotal are calculated after discount; stock quantity is unchanged; landed cost is based on the discounted line cost plus eligible allocated charges.
- Purchase receipt response now includes gross subtotal, total discount, net subtotal and per-line gross/discount/net amounts.
- Added pure helper `src/server/cloud/liquorPurchaseMath.ts` with tests for ordinary discounts, zero/rounding, over-discount rejection, negative and non-finite inputs.
- Added additive migration `docs/sql/030_liquor_purchase_line_discounts.sql` adding `liquor_purchase_lines.discount_amount numeric(18,2) NOT NULL DEFAULT 0` with a non-negative constraint. Added SQL schema test `docs/sql/tests/019_liquor_purchase_line_discounts.sql` and wired it into `.github/workflows/cloud-auth-integration.yml`.
- Cloud Purchase Inward UI now displays a per-line discount field and submits it to the API.
- Applied additive Supabase migration `liquor_purchase_line_discounts` to project `eopbuxceusvhyi`? **Correct project ID:** `eopbuxayflecxeusvhyi`. Registered `030_liquor_purchase_line_discounts.sql` in `boh_migrations.schema_migrations`. Direct production schema assertion passed. Existing rows receive default zero; no purchase receipts, stock, ledger or customer transaction data were written.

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
