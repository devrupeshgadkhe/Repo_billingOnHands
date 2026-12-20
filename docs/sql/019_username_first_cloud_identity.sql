-- Migration 019: username-first cloud identity with legacy email compatibility.
-- Existing email accounts remain valid; new cloud accounts may use username only.
BEGIN;

ALTER TABLE public.app_users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS username text;

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS username_normalized text
  GENERATED ALWAYS AS (NULLIF(lower(trim(username)), '')) STORED;

ALTER TABLE public.app_users
  ADD CONSTRAINT app_users_username_format
  CHECK (username IS NULL OR username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$');

ALTER TABLE public.app_users
  ADD CONSTRAINT app_users_identity_required
  CHECK (email_normalized IS NOT NULL OR username_normalized IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_users_username_normalized
  ON public.app_users(username_normalized)
  WHERE username_normalized IS NOT NULL;

ALTER TABLE public.developer_enrollments_registry
  ALTER COLUMN owner_email DROP NOT NULL;

ALTER TABLE public.developer_enrollments_registry
  ADD COLUMN IF NOT EXISTS owner_username text;

ALTER TABLE public.developer_enrollments_registry
  ADD CONSTRAINT developer_enrollments_owner_username_format
  CHECK (owner_username IS NULL OR owner_username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$');

CREATE OR REPLACE FUNCTION app_private.lookup_auth_user(p_identifier text)
RETURNS TABLE(user_id uuid, password_hash text, account_status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.id, u.password_hash, u.status
  FROM public.app_users AS u
  WHERE u.email_normalized = lower(trim(p_identifier))
     OR u.username_normalized = lower(trim(p_identifier))
  ORDER BY CASE WHEN u.username_normalized = lower(trim(p_identifier)) THEN 0 ELSE 1 END
  LIMIT 1;
$$;

GRANT SELECT ON public.app_users TO billing_rls_guard;
GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.lookup_auth_user(text) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;
REVOKE ALL ON FUNCTION app_private.lookup_auth_user(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.lookup_auth_user(text) TO billing_app_runtime;

COMMIT;
