-- Migration 018: repair and verify managed-Postgres RLS role ownership.
-- Required because earlier serverless migration tooling stripped CREATE ROLE and
-- ALTER FUNCTION OWNER statements. This migration is idempotent and fails closed
-- if the migration connection cannot provision/assign the reviewed roles.
BEGIN;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_migration_owner') THEN
    EXECUTE 'CREATE ROLE billing_migration_owner NOLOGIN NOBYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_rls_guard') THEN
    EXECUTE 'CREATE ROLE billing_rls_guard NOLOGIN BYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_app_runtime') THEN
    EXECUTE 'CREATE ROLE billing_app_runtime NOLOGIN NOBYPASSRLS';
  END IF;
END
$roles$;

DO $role_validation$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_migration_owner'
      AND NOT rolsuper AND NOT rolcanlogin AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'billing_migration_owner must be NOLOGIN, NOBYPASSRLS and non-superuser';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_rls_guard'
      AND NOT rolsuper AND NOT rolcanlogin AND rolbypassrls
  ) THEN
    RAISE EXCEPTION 'billing_rls_guard must be NOLOGIN, BYPASSRLS and non-superuser';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_app_runtime'
      AND NOT rolsuper AND NOT rolcanlogin AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'billing_app_runtime must be NOLOGIN, NOBYPASSRLS and non-superuser';
  END IF;
END
$role_validation$;

-- PostgreSQL requires the new function owner to have CREATE on the containing
-- schema at ownership-transfer time. Revoke this temporary privilege immediately.
GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;

DO $function_ownership$
DECLARE
  function_record record;
BEGIN
  FOR function_record IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'app_private'
      AND p.prosecdef
    ORDER BY p.oid::regprocedure::text
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %s OWNER TO billing_rls_guard',
      function_record.signature
    );
  END LOOP;
END
$function_ownership$;

REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

DO $ownership_validation$
DECLARE
  unsafe_functions text[];
BEGIN
  SELECT array_agg(p.oid::regprocedure::text ORDER BY p.oid::regprocedure::text)
    INTO unsafe_functions
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_roles r ON r.oid = p.proowner
  WHERE n.nspname = 'app_private'
    AND p.prosecdef
    AND r.rolname <> 'billing_rls_guard';

  IF unsafe_functions IS NOT NULL THEN
    RAISE EXCEPTION 'SECURITY DEFINER functions must be owned by billing_rls_guard: %',
      unsafe_functions;
  END IF;

  IF has_schema_privilege('billing_rls_guard', 'app_private', 'CREATE') THEN
    RAISE EXCEPTION 'billing_rls_guard must not retain CREATE on app_private';
  END IF;
END
$ownership_validation$;

COMMIT;
