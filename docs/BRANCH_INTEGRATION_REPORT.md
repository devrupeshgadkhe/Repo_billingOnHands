# Branch Integration Report

Target: `dev/finalmerged`

## Integrated branch history

The integration commit preserves the target branch and includes the latest heads of all repository branches as merge parents:

- `main`
- `master`
- `phase-one-migration`
- `pre-production`
- `cloud-migration-phase1`
- `cloud-migration-phase1-fullstack`
- `fix/restaurant-running-bill-snapshot-guard`
- `fix/restaurant-table-bill-number`
- `fix/vercel-build-preview-20261217`
- `fix/voice-rest-build-1.0.76`

## Functional integrations carried into the target tree

- Restaurant running-order snapshot protection retained in the API table update paths.
- Munimji multi-table creation parsing supports spoken counts, explicit table lists and table-number ranges.
- Munimji table-list enrichment and table operation intents are enabled.
- Munimji server CRUD includes table open, seed, create, update, delete, save-order and settle-bill operations.
- POS running-table quick switching and table-open callback wiring are included.
- Exact Vercel Preview and production hostnames are added to cloud CORS allow-list without wildcard origins.
- Latest main release version is synchronized to v1.1.23.
- Additional fullstack preview validation workflow, cloud handler source and Digital Munimji design artifacts are retained.

## Data and signing material

Runtime database snapshots, session files, local Drive configuration and Android signing keystore files are intentionally not copied into the integration branch. These are environment/customer data or signing credentials, not source-code changes.

## Validation

GitHub Actions validation is run against this integration branch after the final merge commit. No Vercel deployment is created by this integration.
