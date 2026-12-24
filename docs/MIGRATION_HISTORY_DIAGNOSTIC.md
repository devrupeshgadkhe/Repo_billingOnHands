# Migration History Diagnostic

## Purpose

The live database has historically reported different migration versions through the Supabase migration metadata API and the legacy `public._boh_schema_migrations` table. Do not apply migrations or modify either history table until an operator has reconciled that discrepancy and rehearsed the complete migration runner against a disposable clone.

## Read-only check

After configuring the same PostgreSQL connection environment variables used by the migration runner, run:

```bash
npx tsx scripts/migrate-supabase.ts --check-history
```

This mode:
- Reads the local numbered migration filenames from `docs/sql`.
- Checks whether `boh_migrations.schema_migrations` and `public._boh_schema_migrations` exist.
- Reads filenames from whichever history tables already exist.
- Runs the pure reconciliation checks and reports whether a normal migration run would import validated legacy entries.
- Does not create schemas or tables, import history rows, execute migration SQL, change grants, or modify application data.

The check fails closed if the legacy table contains filenames absent from the repository, duplicate legacy filenames, or entries missing from a non-empty canonical history.

## Required operator procedure

1. Run the diagnostic against a read-only or disposable clone first.
2. Compare its output with the Supabase migration metadata API and the repository's `docs/sql` migration files.
3. Investigate every mismatch; do not manually mark migrations as applied merely to make the runner pass.
4. Rehearse the full migration runner and all SQL integration tests on a disposable clone matching the production PostgreSQL version and relevant roles/extensions.
5. Review the resulting schema diff and role/RLS checks before requesting explicit production migration approval.

The diagnostic is not a migration repair command. A passing result does not prove that the physical schema matches every migration file; it proves only that the two filename histories satisfy the repository's reconciliation rules.
