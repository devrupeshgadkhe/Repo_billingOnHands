# Latest continuation — 2026-12-24: Typed entity-level local Cloud outbox (CI verified)

- Repository: `devrupeshgadkhe/Repo_billingOnHands`; branch `safety/outbox-corruption-guard-20261224`; Draft PR #34. This work extends the existing backup-sidecar and metadata-only inbound review batch; no scratch repo and no Quotations work.
- Live `main` remains `3587791ae10f3af6df7d27075114386b54548f62`. The branch head tested by final CI is `8f86a283f18453b7e833aaaef746b55de13ecc37`. PR #34 remains open/Draft/unmerged because merging to main could trigger Production deployment; no merge without explicit approval.
- Root cause addressed: local writes previously emitted only a `store_state_delta` summary/checksum, not the actual changed business entities. The local write path now diffs previous and next `DatabaseState` and writes entity-level outbox mutations.
- Entity transport includes business profile/settings, items, parties, invoices, transactions, stock transfers, godowns, offers, delivery challans, restaurant tables, kitchen stock issues, service jobs and Liquor Shop products/suppliers/purchases/wholesale parties/rate cards/rate overrides/wholesale sales/counter sales/stock movements/returns/payments/daily closings/audit log records. User credentials are excluded. Quotations are deliberately excluded and unchanged.
- New/deleted/updated rows become `post`/`void`/`upsert` or `adjust` mutations as appropriate. Deletion tombstones preserve original payload metadata, including liquor business dates so Cloud closed-day guards still run.
- Cloud push responses now return authoritative entity versions. Idempotent retries recover the version through a tenant/shop-scoped join from `sync_inbox` to `sync_change_log`. Local outbox records persist that version and use it as the next `baseVersion`.
- Push batches send only the earliest pending mutation per entity. Subsequent edits are version-chained and sent on later syncs; if a mutation conflicts/rejects, later pending edits for that entity are blocked rather than silently pushed against a stale version. Missing version acknowledgements fail closed and do not mark versioned master mutations synced.
- Local writes persist the outbox alongside business state; if outbox persistence fails, the code attempts to restore the previous local business state and reports failure instead of silently losing the outbound mutation. Backup restore uses a suppression option so restored state is not echoed back as new cloud mutations.
- Settings shows pending outbox counts grouped by entity. Incoming changes remain metadata-only/review-only; no automatic apply to invoices, payments, stock or other live business records has been enabled.
- Database: no DDL or schema migration was necessary. Existing `sync_change_log.version`, tenant/shop RLS and `sync_inbox.sync_seq` are reused. No production database/customer data changed.
- New tests: `src/server/localSyncOutbox.test.ts` (7 cases: typed diff, no quotation delta, version chaining, single-entity batching, authoritative acknowledgement, conflict blocking, pre-bootstrap queueing, tombstone closed-day metadata, duplicate-ID rejection). Existing local sync, inbox review, backup sidecar, cloud push, concurrency and PostgreSQL RLS suites also ran.
- Final CI on code SHA `8f86a283f18453b7e833aaaef746b55de13ecc37`:
  - Cloud Frontend Validation #493 / run `51602168057`: SUCCESS (20/20 steps).
  - Cloud Authentication PostgreSQL Integration #676 / run `51602167897`: SUCCESS on PostgreSQL 15 and 16 (32/32 steps each), including local-to-cloud sync cursor tests and desktop-to-cloud orchestration E2E.
  - PostgreSQL Schema Draft Validation #151 / run `51602168034`: SUCCESS on PostgreSQL 15 and 16 (51/51 steps each).
  - Cloud Migration Foundation Validation #339 / run `51602168052`: SUCCESS (12/12 steps), including TypeScript, typed-outbox tests, cloud tests, production build and isolated Cloud API container build.
- Intermediate CI failures were corrected, not bypassed: updated the advisory-lock test for the joined inbox/version query; fixed tombstone payload typing and assertions; retained pre-bootstrap deltas to preserve the existing enrollment E2E contract; updated the mock Cloud push response to include the required version acknowledgement; fixed the migration workflow step structure. Final SHA has no failing CI jobs.
- Preview/production: the linked `billing-on-hands-cloud` preview is generated for the branch; existing `repo-billing-on-hands` and `billing-on-hands-cloud-migration` Vercel checks still report the 24-hour build rate limit. No Production deployment, domain/DNS, secrets or Supabase changes.
- LAN remains loopback-only. No destructive migration, production data change or production deployment occurred.
- Evidence-based readiness estimate: Local 70%, Cloud 65%, LAN 0%, Production Operations 30%, Client Delivery 70%, Overall 55%. Cloud +5 points reflects typed outbound entity transport and version acknowledgements; overall moves less because inbound apply/conflict resolution, LAN security and production operations remain incomplete. These are estimates, not acceptance test scores.
- Next priority: entity-specific inbound apply/conflict resolution, starting with low-risk master data only after local/cloud version reconciliation, immutable invoice/payment/stock rules, replay protection, backup/rollback and multi-device E2E tests are proven. Keep all incoming changes review-only until then.

---

# Latest continuation — 2026-12-24: Metadata-only inbound Cloud delta review (CI pending)

- Repository: `devrupeshgadkhe/Repo_billingOnHands`; working branch: `safety/outbox-corruption-guard-20261224`, Draft PR #34. The branch is based on live `main` and keeps the already-verified local sync backup sidecar batch together with this related inbound-review safety layer. No scratch repository; Quotations untouched.
- Baseline `main` HEAD before this batch: `3587791ae10f3af6df7d27075114386b54548f62` (`v1.1.299`). Draft PR #34 remains unmerged; do not merge without explicit approval because the linked Vercel project may trigger a Production deployment on main.
- Re-audited the local inbox schema, pull validation, Cloud entity-version/closed-day guards, local Owner/Admin middleware, Settings UI and existing PostgreSQL RLS test before changing code.
- Added a metadata-only Owner/Admin `GET /api/cloud-sync/inbox-review` endpoint with bounded pagination (1–100 entries), safe cursor validation, corrupt-inbox fail-closed behavior, and no write path. It omits payload values and hashes from the response.
- Added shared entity review classification based on the Cloud sync service's existing entity policy: versioned master, closed-day guarded, or unclassified. Every entry is explicitly `reviewOnly: true` and `applyAllowed: false`; unclassified entities stay blocked from apply.
- Settings now displays staged inbound entries with entity type/id, operation, version, timestamps and payload-field count only. It does not show customer/payment/stock payload values and has no apply/resolve action. Automatic merge remains disabled.
- Added unit and HTTP route tests for classification, pagination, invalid cursors/limits, duplicate sequence rejection, Owner/Admin denial, payload minimization and byte-for-byte inbox immutability.
- Extended the PostgreSQL sync RLS regression fixture to assert that entity-specific change-log metadata and payload are visible only to the authorized shop. This is test-only SQL; no schema DDL or production database changes.
- Added the new tests to Cloud Frontend, Cloud Auth PostgreSQL and Windows Electron test commands. Windows Electron remains push-only; it is not expected to run on this draft PR branch.
- Feature commits: `acfa6ebe420f8c845e4df2d17134663cbe4ce291` (entity policy classifier), `3b4311d859bd9a68dc94f64d23baaed972c90f28` (review model), `e272393f6fede7fee720d873c354e720aadcb250` (unit/HTTP tests), `d69f9ed4face34503eb953f33b8c99819748a056` (Owner/Admin API), `b4823055c8edb5ef9d2c3c5c9de947a0cef057c6` (Settings UI), `e455d4143c6411a93633b13b2da2c4497535da35` (Cloud Frontend CI), `86404a6662bffc0c11480d51ffd6a8fc8822dea9` (Cloud Auth CI), `973d6a93dd79fe5c586a7276a63279d5cf6b581b` (Windows test registration), `88fce4688f074d849d9c53f44ae87cf9993353dc` (PostgreSQL RLS regression).
- CI verified on branch HEAD `17026df6ccc28eb6ddcdbb3bd51658acf985c980`: Cloud Frontend Validation #474 / run `51594897115` SUCCESS; Cloud Authentication PostgreSQL Integration #657 / run `51594897196` SUCCESS on PostgreSQL 15 and 16 (32/32 steps each); PostgreSQL Schema Draft Validation #132 / run `51594897191` SUCCESS on PostgreSQL 15 and 16; Cloud Migration Foundation Validation #319 / run `51594897189` SUCCESS. The new five-case inbox review test file ran in Cloud Frontend and Cloud Auth test commands. No failed tests on the final head; earlier intermediate runs were cancelled/superseded by later pushes.
- Safety: no production DB/customer data, cloud schema/migrations, Supabase data, secrets, or LAN exposure changed. LAN remains loopback-only. The new Vercel project preview for this branch is READY (`billing-on-hands-cloud-b2gdz8apv-rpgadkhe123-2119.vercel.app`, target `null`, commit `17026df6...`); it is not a Production deployment. Existing `repo-billing-on-hands` and `billing-on-hands-cloud-migration` Vercel checks still report a 24-hour build rate limit. No incoming entity is applied or removed; cursor and inbox are unchanged by review.
- Readiness remains evidence-based and unchanged for now: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%. This review UI is not automatic multi-device merge or production acceptance.
- Next: verify all CI runs, then design entity-specific apply/resolve only after invoice/payment/stock accounting invariants, replay protection, backup and rollback semantics have dedicated tests. Keep apply disabled until then.

---

# Latest continuation — 2026-12-24: Local backup/restore preserves Cloud Sync queues (CI verified)

- Repository: `devrupeshgadkhe/Repo_billingOnHands`; work remains isolated to the existing draft PR #34 branch `safety/outbox-corruption-guard-20261224`, based on main `3587791ae10f3af6df7d27075114386b54548f62`. Do not merge or deploy to Production without explicit approval. Scratch repo unused; Quotations untouched.
- New Vercel project `billing-on-hands-cloud` (project `prj_rOTD5XrKrcTrB3g7tRiVHy04ZOYk`) is linked to the original repository. Preview deployment `dpl_5UmGW5yhW1Uy5AMDHxXVwq3RqYLC` was READY; no Production domain, env var, secret, database, Supabase, or Production deployment was changed. The project is in the same Hobby team; old Vercel checks remain rate-limited. Since Git integration may deploy main, keep this PR unmerged until Production release behavior is explicitly safe/approved.
- Audited existing local backup store/router, `/api/db/backup`, automated backup + Google Drive export, JSON/SQLite persistence, local sync config, inbox/outbox readers, and existing tests. Previously the backup paths only serialized business `DatabaseState`; `sync-inbox.json` and `sync-outbox.json` were omitted. Restoring a business backup could therefore lose the local staged inbound/outbound queue context.
- Added `src/server/localSyncBackup.ts`: versioned, SHA-256-protected queue bundle with client/device/tenant/shop identity; validates all entries and hashes; excludes credentials, entitlement signature, device identity/config and active sync cursor from import. Restores are permitted only for the exact same client/device/tenant/shop identity.
- Restore merges rather than replaces queues: same mutation ID/sequence must have identical immutable content; conflicting queue content rejects before DB write; current conflict/rejected outbox states are preserved; a previously acknowledged mutation is never downgraded to pending. Cursor, cloud login and device identity are retained from the current installation.
- Wired sidecar bundle into manual `GET /api/db/backup`, automated snapshots and Google Drive backup payload, backup-file download/restore, and uploaded JSON `/api/db/restore`. Before restore, a full safety snapshot now includes current queues. If queue write fails after business DB write, queue writer rolls back and router attempts to restore the previous business DB state; safety snapshot remains.
- Settings UI now explains the same-device restore rule and reports queue reconciliation counts. Legacy business-only backups remain compatible and leave current queues untouched. Backups containing a foreign device/shop bundle are rejected rather than copying cloud identity.
- Hardened inbox sidecar reads to reject symlinks, non-regular files and files above 50 MB. Corrected the writer's error message to match its actual 50 MB limit.
- Tests added:
  - `src/server/localSyncBackup.test.ts`: identity-bound bundle, checksum tampering, idempotent queue merge, no synced-to-pending downgrade, foreign device rejection, sequence conflict and legacy backup compatibility.
  - `src/server/localBackupRouter.test.ts`: JSON + SQLite restore merges queues, safety backup captures pre-restore queues, uploaded JSON restore path, foreign-device rejection before write, and DB rollback when queue apply fails.
  - `src/server/localBackupStore.test.ts`: reject tampered embedded sync sidecars.
  - `src/server/localSyncReadiness.test.ts`: inbox symlink and oversized file rejection.
  - Cloud Frontend and Windows test workflows include these sidecar tests. Windows workflow is push-only and is not run from the draft PR branch to avoid its version/tag/release side effects.
- Main code changes are not yet merged; PR branch latest at this handoff note is `204593186b8705213786d86d75e26a154baec3ca`. Major implementation commits: `737556bf70090b8c2b8d10adc49a112f74372014`, `61e4f4e22591136088feb0db04fc18659ee8f67b`, `9ce66439abec5078cf150cdcff3579c17b815c4a`, `89df8ff7894e8617db78757108e1af8b6974b468`, `a971d944a9450046b28b23b5a96584cb844f9ce3`, `00b6dbc0f5a3b1c816f4f2dc066eeba83ba705bc`, `1ee4447db0c8535be67affccfd4d66f8f754c87f`, `a130d75c350708e266b35f08d6c349a8edc00a26`, `486006dc30b4fccc54db2580e4e686072cade188`, `72ada0cfe00574a00e48c11b042af5eb0499da64`, `7a6b8be5542ed878db9e91b8fee04db6926c25db`, `204593186b8705213786d86d75e26a154baec3ca`.
- Workflow registration commits: `e03e44428680c34d1138d464486b3ffbecd6d518` (Cloud Frontend) and `bb9f6f8b7ba3bfdbf6de50a688293f9671d27aef` (Windows).
- CI corrections (no tests skipped): Cloud Frontend #461 / `51590596325` found the oversized-inbox assertion was being wrapped as a generic read error; fixed reader control flow in `3db13e681ce862c8db4a3eb677ae9e04fbd83797`. Cloud Frontend #464 / `51590820308` then showed the symlink rejection correctly returned the more precise `not a regular file` error while its test expected `cannot be read`; corrected the test expectation in `59c464e426b3604fdc5df3c0d7ecc17b685438cf`. Each run passed 22/23 in that step; all other tests passed. Cloud Auth #647 / `51590820219` is on the pre-test-assertion source and may be superseded. Run full CI again on latest PR head; do not claim batch verified until all sidecar/SQLite tests, TypeScript, Cloud API suite, builds and browser E2E pass. Windows Electron test command is registered but intentionally not run on this draft PR.
- No production database/customer data, cloud DB schema/migrations, Supabase, Vercel Production deployment, DNS, secrets, or LAN configuration changed. No destructive operation. LAN remains loopback-only.
- Readiness percentages remain unchanged until the draft PR is safely merged and the Windows release path is separately verified: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%.
- Next priority after CI: continue the documented entity-specific inbound delta review/apply design, but start with a strictly read-only review/validation layer for supported entity types. Do not auto-apply invoice/payment/stock mutations until explicit immutable accounting, stock, replay and rollback invariants plus tests exist.

---

# Latest continuation — 2026-12-24: Fail-closed local sync outbox protection (CI verified; draft PR open)

- Repository remains `devrupeshgadkhe/Repo_billingOnHands`; no scratch repository. This safety batch is on `safety/outbox-corruption-guard-20261224`, based on live main `3587791ae10f3af6df7d27075114386b54548f62`. It is not merged to main yet.
- New Vercel project `billing-on-hands-cloud` was created and linked to the original repository's `main`; project ID `prj_rOTD5XrKrcTrB3g7tRiVHy04ZOYk`. Creation used link-only mode; no deployment, domains, environment variables, secrets, Supabase or production settings were changed. It is in the same Hobby team, so it does not bypass the existing team/account build-rate limit. Git pushes to main would be eligible for production deployment; do not merge this batch until the no-production-deploy constraint is addressed/approved.
- Audit found a fail-open bug: `readLocalOutbox()` silently returned an empty array for corrupt JSON or a non-array structure. That could make snapshot preview incorrectly believe no unsent local changes existed.
- Changed `src/server/localSyncReadiness.ts`: strict outbox structure/entry validation; recognized status, identity, operation, payload hash, timestamp, cursor and version checks; 5,000-entry / 25 MB bounds; fail-closed read errors; atomic same-directory temp-file write with restrictive file/directory modes. Snapshot preview now returns `409 LOCAL_OUTBOX_CORRUPT` and never contacts Cloud if the outbox is unreadable. `GET /status` returns `503 SYNC_OUTBOX_CORRUPT` rather than reporting an empty queue; inbox corruption also returns an explicit 503.
- Changed `src/components/SettingsView.tsx` to surface the status API's safety error to Owner/Admin instead of silently leaving stale status visible.
- Added pure validation/read/write regression tests in `src/server/localSyncReadiness.test.ts`; added route tests proving corrupt outbox blocks snapshot preview before any Cloud request and status is unavailable. Updated `.github/workflows/cloud-frontend-validation.yml` to execute the local outbox/inbox safety test file explicitly (it was not included in `test:cloud`).
- Batch commits (branch):
  - `a642f152abfc72c6b403f5a5a9b8520c691c7a02` — strict outbox validation, fail-closed reader, atomic writer, API guards.
  - `930133745be11483ff40a3fe927e006c819e8cfe` — outbox validation tests.
  - `ce6ef87c2c2d9949b28a1dc267e5eb390ffa65ef` — snapshot-preview/status route regressions.
  - `39426a862589c77420da0abb9e3a07dbd9906577` — Settings UI error visibility.
  - `791c306e4551fb7730c54f5a5bfd9b360fa4d5db` — correct control-character validation.
  - `c1c2aff123459911824fa9af9750f4441639fa98` — CI registration for local queue tests.
  - `6927a3c028ea63b835969b21a31b3e2f967ab0d7` — use lstat and reject symlink/non-regular outbox files; only ENOENT is treated as an absent queue.
  - `85e84e55c93b6754e0644acca399a2bff69be207` — symlinked-outbox regression test.
- CI verified for source SHA `0292527163a4535e1467060e343bf2216efdf68d`:
  - Cloud Frontend Validation #444 / run `51588598691`: SUCCESS. TypeScript, developer-session tests, snapshot restore route tests, new local outbox/inbox tests, Cloud API unit suite, local/cloud builds, Vercel and Cloud API bundles, browser E2E all passed.
  - Cloud Authentication PostgreSQL Integration #627 / run `51588598726`: SUCCESS on PostgreSQL 15 and 16. Complete schema runner, tenant/RLS isolation, sync entitlement and concurrency, snapshot tests, cloud business browser E2E, local desktop-to-cloud orchestration E2E, tenant/shop discovery, catalog/stock, restaurant lifecycle and real PostgreSQL auth integration passed.
  - Draft PR #34 remains open and unmerged: `https://github.com/devrupeshgadkhe/Repo_billingOnHands/pull/34`. The current main remains `3587791ae10f3af6df7d27075114386b54548f62`.
  - New Vercel preview deployment `dpl_5UmGW5yhW1Uy5AMDHxXVwq3RqYLC` is READY at `https://billing-on-hands-cloud-lqb5dskkj-rpgadkhe123-2119.vercel.app`; target is preview (`null`), not production. No production deployment occurred. Existing old Vercel project checks still show `build-rate-limit`.
  - Windows Electron #646 / run `51586681910`: SUCCESS on application source SHA `d950a59a94e73826315347136bac0597228b22e0`; auto-version commit advanced main to v1.1.299.
- No DB schema/migration, production data, Supabase, LAN, or production deployment changed. LAN remains loopback-only. Quotations untouched.
- Readiness remains unchanged until CI passes: Local 70%, Cloud 60%, LAN 0%, Production Operations 30%, Client Delivery 68%, Overall 53%. This is a safety hardening candidate, not a verified delivery capability increase.
- Next: configure and verify a production-deployment gate on the new Vercel project so routine main pushes cannot release production without explicit approval. Only then merge PR #34. After that, continue entity-specific inbound delta review/apply with invoice/payment/stock invariants and conflict/replay/backup tests. Keep auto-apply disabled.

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
