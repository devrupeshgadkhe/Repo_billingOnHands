# Branch, CI/CD and Release Audit

Audit date: 2026-12-03  
Repository: `devrupeshgadkhe/Repo_billingOnHands`  
Scope: GitHub branch metadata, source files and recent workflow runs; read-only.

## Current branch heads

| Branch | Head SHA | Package version | Notes |
|---|---|---:|---|
| `main` | `524a91b1bbc847f72650b6d27c8a0ef39640c6b0` | 1.1.20 | Production/stable configuration |
| `pre-production` | `49bb88d2d8957bace3b295fe60686eb4cfb000e3` | 1.1.25 | Beta-specific code and release configuration |
| `cloud-migration-phase1` | `268232014d4067d7c2eda0fd00973ebac0846331` | Inherits main | Seven documentation commits ahead of main; no application source changes |

Important: GitHub reports that `pre-production` has no common ancestor with `main` (the pre-production branch head is a root commit with no parents). A normal compare request returns “No common ancestor”. The existing release-strategy document says the branch was created from main, so the documentation and actual Git history conflict. Do not merge or rebase this branch blindly. A controlled history reconciliation/patch transplant plan is required before production promotion.

Existing restaurant-related branches also exist:
- `fix/restaurant-running-bill-snapshot-guard`
- `fix/restaurant-table-bill-number`

Their full diffs/history should be reviewed before any cherry-pick or migration of restaurant fixes.

## Branch protection

GitHub branch metadata currently reports `protected: false` for:
- `main`
- `pre-production`
- `cloud-migration-phase1`

Required status checks and branch protection are not enabled. This is a release governance risk. Enable protection only after agreeing the required checks and access model.

## Production workflow on main

File: `.github/workflows/build-electron.yml`

Observed behavior:
- Triggers on pushes to `main` and `master`, plus manual dispatch.
- Uses Node.js 20 and `npm ci || npm install`.
- Automatically bumps package/app version.
- Commits and pushes the version change from the workflow.
- Deletes/recreates and force-pushes the release tag.
- Builds and publishes the stable Windows release as latest.

It does not run `npm run lint`, unit tests, API integration tests or restaurant regression tests before publishing. The most recent inspected main build/release run (run 128) completed successfully, but that confirms the build/release workflow only, not functional regression coverage.

## Pre-production workflow

File: `.github/workflows/pre-production.yml` on `pre-production`.

Observed behavior:
- Triggers on pushes to `pre-production` and manual dispatch.
- Uses Node.js 20, installs Playwright, sets a beta version, and runs:
  - `npm run test:release-channel`
  - `npm run lint`
  - `npm run build`
  - icon validation
  - Playwright Electron desktop smoke test
- Builds an isolated Beta installer in `dist-desktop-beta`.
- Publishes/updates the rolling `beta-latest` prerelease and verifies `latest.yml`.

The latest inspected pre-production workflow run 77 for head `49bb88d2d8957bace3b295fe60686eb4cfb000e3` completed successfully; all listed steps completed successfully.

## Stable/Beta separation found in source

- Main package identity: `com.billingonhand.app`, product `BillingOnHand`, output `dist-desktop`, GitHub release provider; stable updater disallows prereleases.
- Pre-production package identity: `com.billingonhand.beta`, product `BillingOnHand-Beta`, output `dist-desktop-beta`, generic feed points to `beta-latest`.
- Beta includes `release-channel.cjs` and routes its Electron user data to `BillingOnHand-PreProduction`.
- Beta `main.cjs` enables prerelease updates and uses the beta feed.

Source configuration is separated, and the latest Beta workflow passed its isolation checks. A real installed-machine test is still required to prove stable and beta installations cannot overwrite one another's data or shortcuts.

## Test coverage discrepancy

The pre-production branch contains:
- `scripts/test-release-channel.cjs`
- `scripts/electron-smoke-test.cjs`
- `scripts/test-restaurant-table-persistence.cjs`
- `scripts/test-munimji-restaurant.cjs`

However, the current `pre-production.yml` workflow runs release-channel tests and Electron smoke tests, but does **not** invoke the two Restaurant/Munimji end-to-end scripts. `TESTING.md` records those scripts as passed, but the inspected workflow run does not independently prove those specific tests ran. Wire them into CI using a disposable isolated data directory before treating Restaurant regression as a release gate.

## Lockfile and dependency reproducibility

The pre-production `package-lock.json` root metadata identifies `react-example@0.0.0`, while `package.json` identifies `billing-on-hand@1.1.25`. The lockfile root dependency list also differs from the package manifest. The workflow's `npm ci || npm install` fallback can hide a stale lockfile by falling back to a non-reproducible install. Regenerate and validate the lockfile in a dedicated feature branch; do not silently change production dependencies during Phase 1.

## Hosting and external integrations

- The main branch tree contains no Vercel, Cloudflare, Render or Netlify project configuration file. This does not prove no dashboard deployment exists; connected hosting settings were not accessible in this audit.
- `firebase` appears as a package dependency and `firebase-applet-config.json` exists, but no Firebase initialization/Firestore/Realtime Database imports or calls were found in the inspected application source. Active Firebase persistence is therefore not established. Firebase security rules and console settings were not inspected.
- No cloud database project/schema was created or accessed.

## Required release governance before implementation

1. Reconcile the unrelated `pre-production` Git history with `main` using a reviewed patch/cherry-pick strategy; do not force-merge.
2. Add branch protection and required CI checks.
3. Add restaurant and Munimji E2E tests to pre-production CI.
4. Repair lockfile reproducibility; make `npm ci` pass without fallback.
5. Keep beta and stable application identity, data directory, release feed and installer paths separate.
6. Require explicit review/approval before any production release.
