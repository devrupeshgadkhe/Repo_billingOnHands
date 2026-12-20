-- Migration 023: remove direct Data API privileges from internal control tables.
-- These tables are accessed only by trusted database/server-side roles.
-- Some managed-only control tables are absent in a fresh PostgreSQL test database.
BEGIN;

DO $migration$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    '_boh_schema_migrations',
    '_boh_serverless_state',
    'app_password_reset_tokens',
    'developer_enrollments_registry',
    'developer_issued_licenses',
    'platform_admins'
  ]
  LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',
        table_name
      );
    END IF;
  END LOOP;
END;
$migration$;

COMMIT;
