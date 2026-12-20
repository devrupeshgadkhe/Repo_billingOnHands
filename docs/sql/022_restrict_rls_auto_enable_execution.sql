-- Migration 022: restrict the automatic RLS event-trigger function to trusted database administration.
-- The event trigger remains enabled for CREATE TABLE commands in public.
-- Direct RPC execution by anon/authenticated is unnecessary and must not be exposed.
BEGIN;

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

COMMIT;
