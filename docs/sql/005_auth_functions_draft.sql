-- Billing On Hand: narrow cloud authentication function draft.
-- Apply only after 001-004 in an isolated PostgreSQL 15+ database.
-- Password hashing/verification remains in the trusted API; SQL never sees plaintext.
BEGIN;

-- The existing NOLOGIN BYPASSRLS guard owns only these narrowly scoped functions.
-- Its table privileges are limited to identity/session/reset-token operations.
GRANT SELECT ON public.app_users TO billing_rls_guard;
GRANT UPDATE (password_hash, updated_at) ON public.app_users TO billing_rls_guard;
GRANT SELECT, INSERT, UPDATE ON public.app_sessions TO billing_rls_guard;
GRANT SELECT, INSERT, UPDATE ON public.app_password_reset_tokens TO billing_rls_guard;
GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;

CREATE FUNCTION app_private.lookup_auth_user(p_email text)
RETURNS TABLE(user_id uuid, password_hash text, account_status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.id, u.password_hash, u.status
  FROM public.app_users AS u
  WHERE u.email_normalized = lower(trim(p_email))
  LIMIT 1;
$$;

CREATE FUNCTION app_private.create_auth_session(
  p_user_id uuid,
  p_token_hash bytea,
  p_idle_expires_at timestamptz,
  p_absolute_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_session_id uuid;
BEGIN
  IF p_user_id IS NULL
    OR p_token_hash IS NULL
    OR octet_length(p_token_hash) <> 32
    OR p_idle_expires_at IS NULL
    OR p_absolute_expires_at IS NULL
    OR p_idle_expires_at <= clock_timestamp()
    OR p_absolute_expires_at <= p_idle_expires_at THEN
    RAISE EXCEPTION 'Invalid authentication session input'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.app_users u
    WHERE u.id = p_user_id AND u.status = 'active'
  ) THEN
    RAISE EXCEPTION 'User is not eligible for a session'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.app_sessions (
    user_id, token_hash, idle_expires_at, absolute_expires_at
  )
  VALUES (
    p_user_id, p_token_hash, p_idle_expires_at, p_absolute_expires_at
  )
  RETURNING id INTO v_session_id;

  RETURN v_session_id;
END;
$$;

CREATE FUNCTION app_private.resolve_auth_session(
  p_token_hash bytea,
  p_new_idle_expires_at timestamptz
)
RETURNS TABLE(session_id uuid, user_id uuid, absolute_expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_token_hash IS NULL
    OR octet_length(p_token_hash) <> 32
    OR p_new_idle_expires_at IS NULL
    OR p_new_idle_expires_at <= clock_timestamp() THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.app_sessions AS s
  SET last_seen_at = clock_timestamp(),
      idle_expires_at = LEAST(p_new_idle_expires_at, s.absolute_expires_at)
  FROM public.app_users AS u
  WHERE s.user_id = u.id
    AND s.token_hash = p_token_hash
    AND s.revoked_at IS NULL
    AND s.idle_expires_at > clock_timestamp()
    AND s.absolute_expires_at > clock_timestamp()
    AND u.status = 'active'
  RETURNING s.id, s.user_id, s.absolute_expires_at;
END;
$$;

CREATE FUNCTION app_private.revoke_auth_session(
  p_session_id uuid,
  p_user_id uuid,
  p_reason text DEFAULT 'logout'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_rows integer;
BEGIN
  UPDATE public.app_sessions
  SET revoked_at = clock_timestamp(),
      revocation_reason = p_reason
  WHERE id = p_session_id
    AND user_id = p_user_id
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$$;

CREATE FUNCTION app_private.revoke_all_auth_sessions(
  p_user_id uuid,
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_rows integer;
BEGIN
  IF p_reason NOT IN (
    'logout','password_reset','password_change','compromised',
    'admin','membership_change','rotation','account_disabled'
  ) THEN
    RAISE EXCEPTION 'Invalid session revocation reason'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.app_sessions
  SET revoked_at = clock_timestamp(),
      revocation_reason = p_reason
  WHERE user_id = p_user_id
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

CREATE FUNCTION app_private.issue_password_reset_token(
  p_user_id uuid,
  p_token_hash bytea,
  p_expires_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_token_hash IS NULL
    OR octet_length(p_token_hash) <> 32
    OR p_expires_at IS NULL
    OR p_expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Invalid password reset token input'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.app_users u
    WHERE u.id = p_user_id AND u.status = 'active'
  ) THEN
    RETURN false;
  END IF;

  UPDATE public.app_password_reset_tokens
  SET used_at = clock_timestamp()
  WHERE user_id = p_user_id AND used_at IS NULL;

  INSERT INTO public.app_password_reset_tokens(user_id, token_hash, expires_at)
  VALUES (p_user_id, p_token_hash, p_expires_at);

  RETURN true;
END;
$$;

CREATE FUNCTION app_private.consume_password_reset_token(
  p_token_hash bytea,
  p_new_password_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_user_id uuid;
BEGIN
  IF p_token_hash IS NULL
    OR octet_length(p_token_hash) <> 32
    OR p_new_password_hash IS NULL
    OR p_new_password_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid password reset request'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.app_password_reset_tokens
  SET used_at = clock_timestamp()
  WHERE token_hash = p_token_hash
    AND used_at IS NULL
    AND expires_at > clock_timestamp()
  RETURNING user_id INTO v_user_id;

  IF v_user_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.app_users
  SET password_hash = p_new_password_hash,
      updated_at = clock_timestamp()
  WHERE id = v_user_id AND status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Password reset user is not active'
      USING ERRCODE = '42501';
  END IF;

  PERFORM app_private.revoke_all_auth_sessions(v_user_id, 'password_reset');
  RETURN true;
END;
$$;

ALTER FUNCTION app_private.lookup_auth_user(text) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.create_auth_session(uuid, bytea, timestamptz, timestamptz) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.resolve_auth_session(bytea, timestamptz) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.revoke_auth_session(uuid, uuid, text) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.revoke_all_auth_sessions(uuid, text) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.issue_password_reset_token(uuid, bytea, timestamptz) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.consume_password_reset_token(bytea, text) OWNER TO billing_rls_guard;

REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.lookup_auth_user(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.create_auth_session(uuid, bytea, timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.resolve_auth_session(bytea, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.revoke_auth_session(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.revoke_all_auth_sessions(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.issue_password_reset_token(uuid, bytea, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.consume_password_reset_token(bytea, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app_private.lookup_auth_user(text) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.create_auth_session(uuid, bytea, timestamptz, timestamptz) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.resolve_auth_session(bytea, timestamptz) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.revoke_auth_session(uuid, uuid, text) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.revoke_all_auth_sessions(uuid, text) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.issue_password_reset_token(uuid, bytea, timestamptz) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.consume_password_reset_token(bytea, text) TO billing_app_runtime;

COMMIT;

-- CI validation marker: paired with PostgreSQL 15/16 auth-function lifecycle tests.
