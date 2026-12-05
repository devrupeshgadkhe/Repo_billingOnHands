# CURRENT_TASK.md — Live Development State

## Current Task Information
- **Task ID**: TASK-004
- **Objective**: Enable **Service Centre & Repair Shop (`service_center`)** mode in installation setup, navigation, and local/hybrid workflow, and fix job card creation, persistence (`normalizeDatabaseState`), and background refresh unmount/redirect issues.
- **Status**: COMPLETED & VERIFIED (Compiled, linted, Playwright E2E & cloud unit tests passed, ready to push to `origin/cloud-migration-phase1`)
- **Current Branch**: `cloud-migration-phase1`
- **Synchronization Status**: Pushing to `origin/cloud-migration-phase1` (`https://github.com/devrupeshgadkhe/Repo_billingOnHands.git`).

## Completed Work
- Updated `src/types.ts`, `src/components/InstallSetupView.tsx`, `src/components/SettingsView.tsx`, `src/components/Sidebar.tsx`, `src/components/AccessControlView.tsx`.
- Added & hardened `src/components/ServiceCentreView.tsx` (in-modal error reporting, optional intake lines, Work spare-parts editing, in-app Job Card print preview, delete confirm, GST invoice posting).
- Updated `server.ts` (`VALID_BUSINESS_TYPES`, `generateTemplateData("service_center")`, `normalizeDatabaseState` `serviceJobs` persistence, `/api/service/jobs` CRUD, install/hard-reset `serviceJobs` initialization).
- Updated `src/App.tsx` (`hasLoadedDbRef` to avoid unmounting views on DB refresh, `sessionStorage` active-tab preservation, hardened `handleSaveServiceJob` / `handleDeleteServiceJob`).

## Tests Executed & Results
- `compile_applet` (`npm run build`): **PASSED**
- `lint_applet` (`tsc --noEmit`): **PASSED**
- `npm run test:cloud`: **PASSED** (63 passed, 1 DB-dependent skipped, 0 failed)
- Playwright E2E (`InstallSetupView` -> `service_center` -> `ServiceCentreView` job creation -> page reload persistence -> Work update -> Post GST Invoice): **PASSED**

## Pending / Blocked Work
- Push committed changes to `origin/cloud-migration-phase1`.
