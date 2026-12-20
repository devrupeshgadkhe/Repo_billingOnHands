-- Migration 022: restrict the automatic RLS event-trigger function to trusted database administration.
-- Some managed environments install this helper outside the application migration set.
-- Fresh PostgreSQL test databases therefore treat the helper as optional.
-- Revoke direct RPC execution when present; keep its event-trigger binding unchanged.
BEGIN;

DO $migration$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$migration$;

COMMIT;
