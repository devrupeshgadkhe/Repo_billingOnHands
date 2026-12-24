-- Migration 023: remove direct Data API privileges from internal control tables.
-- These tables are accessed only by trusted database/server-side roles.
-- Managed-only tables and Supabase API roles may be absent in plain PostgreSQL CI.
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
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', table_name);

      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon', table_name);
      END IF;

      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM authenticated', table_name);
      END IF;
    END IF;
  END LOOP;
END;
$migration$;

COMMIT;
