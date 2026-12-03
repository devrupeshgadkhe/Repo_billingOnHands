-- Authentication SECURITY DEFINER function tests.
-- Run after 001-005 and RLS behavior fixtures 003 on a disposable database.
\set ON_ERROR_STOP on

-- Add a locked identity to prove session creation fails closed for disabled accounts.
INSERT INTO public.app_users(id,email,password_hash,display_name,status)
VALUES ('g0000000-0000-0000-0000-000000000007','locked@example.test','$argon2id$fixture','Locked User','locked');

DO $$
DECLARE
  function_signatures text[] := ARRAY[
    'app_private.lookup_auth_user(text)',
    'app_private.create_auth_session(uuid,bytea,timestamp with time zone,timestamp with time zone)',
    'app_private.resolve_auth_session(bytea,timestamp with time zone)',
    'app_private.revoke_auth_session(uuid,uuid,text)',
    'app_private.revoke_all_auth_sessions(uuid,text)',
    'app_private.issue_password_reset_token(uuid,bytea,timestamp with time zone)',
    'app_private.consume_password_reset_token(bytea,text)'
  ];
  fn text;
  fn_oid regprocedure;
  owner_name text;
BEGIN
  FOREACH fn IN ARRAY function_signatures LOOP
    fn_oid := to_regprocedure(fn);
    IF fn_oid IS NULL THEN RAISE EXCEPTION 'Missing auth function %', fn; END IF;

    SELECT r.rolname INTO owner_name
    FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
    WHERE p.oid = fn_oid;
    IF owner_name <> 'billing_rls_guard' THEN
      RAISE EXCEPTION 'Auth function % has unexpected owner %', fn, owner_name;
    END IF;

    IF NOT has_function_privilege('billing_app_runtime', fn_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Runtime role cannot execute %', fn;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_proc p,
      LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      WHERE p.oid = fn_oid
        AND a.grantee = 0
        AND a.privilege_type = 'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'PUBLIC still has EXECUTE on %', fn;
    END IF;
  END LOOP;
END $$;

SET ROLE billing_app_runtime;

DO $$
DECLARE
  v_auth record;
  v_session_id uuid;
  v_resolved record;
  v_reset_ok boolean;
  v_revoked_count integer;
BEGIN
  SELECT * INTO v_auth
  FROM app_private.lookup_auth_user('  A@EXAMPLE.TEST  ');

  IF v_auth.user_id <> 'a0000000-0000-0000-0000-000000000001'
    OR v_auth.account_status <> 'active'
    OR v_auth.password_hash <> '$argon2id$fixture' THEN
    RAISE EXCEPTION 'Narrow auth lookup returned unexpected identity data';
  END IF;

  IF EXISTS (
    SELECT 1 FROM app_private.lookup_auth_user('missing@example.test')
  ) THEN
    RAISE EXCEPTION 'Auth lookup returned a non-existent user';
  END IF;

  v_session_id := app_private.create_auth_session(
    v_auth.user_id,
    decode(repeat('c',64),'hex'),
    now() + interval '1 hour',
    now() + interval '2 hours'
  );

  SELECT * INTO v_resolved
  FROM app_private.resolve_auth_session(
    decode(repeat('c',64),'hex'),
    now() + interval '30 minutes'
  );

  IF v_resolved.session_id <> v_session_id
    OR v_resolved.user_id <> v_auth.user_id THEN
    RAISE EXCEPTION 'Session resolver failed to return the active session';
  END IF;

  IF NOT app_private.revoke_auth_session(v_session_id, v_auth.user_id, 'logout') THEN
    RAISE EXCEPTION 'Session revocation did not report success';
  END IF;

  IF EXISTS (
    SELECT 1 FROM app_private.resolve_auth_session(
      decode(repeat('c',64),'hex'), now() + interval '30 minutes'
    )
  ) THEN
    RAISE EXCEPTION 'Revoked session was resolved';
  END IF;

  v_session_id := app_private.create_auth_session(
    v_auth.user_id,
    decode(repeat('e',64),'hex'),
    now() + interval '1 hour',
    now() + interval '2 hours'
  );

  v_reset_ok := app_private.issue_password_reset_token(
    v_auth.user_id,
    decode(repeat('d',64),'hex'),
    now() + interval '1 hour'
  );
  IF NOT v_reset_ok THEN RAISE EXCEPTION 'Reset token issue failed for active user'; END IF;

  IF NOT app_private.consume_password_reset_token(
    decode(repeat('d',64),'hex'),
    '$argon2id$reset-fixture'
  ) THEN
    RAISE EXCEPTION 'Valid reset token was not consumed';
  END IF;

  IF app_private.consume_password_reset_token(
    decode(repeat('d',64),'hex'),
    '$argon2id$replay-fixture'
  ) THEN
    RAISE EXCEPTION 'Password reset token replay was accepted';
  END IF;

  SELECT * INTO v_auth
  FROM app_private.lookup_auth_user('a@example.test');
  IF v_auth.password_hash <> '$argon2id$reset-fixture' THEN
    RAISE EXCEPTION 'Password hash was not updated atomically';
  END IF;

  IF EXISTS (
    SELECT 1 FROM app_private.resolve_auth_session(
      decode(repeat('e',64),'hex'), now() + interval '30 minutes'
    )
  ) THEN
    RAISE EXCEPTION 'Password reset did not revoke existing sessions';
  END IF;

  BEGIN
    PERFORM app_private.create_auth_session(
      'g0000000-0000-0000-0000-000000000007',
      decode(repeat('f',64),'hex'),
      now() + interval '1 hour',
      now() + interval '2 hours'
    );
    RAISE EXCEPTION 'Locked account was allowed to create a session';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM app_private.create_auth_session(
      v_auth.user_id,
      decode(repeat('1',20),'hex'),
      now() + interval '1 hour',
      now() + interval '2 hours'
    );
    RAISE EXCEPTION 'Invalid session digest length was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  v_revoked_count := app_private.revoke_all_auth_sessions(
    v_auth.user_id, 'password_change'
  );
  IF v_revoked_count < 0 THEN
    RAISE EXCEPTION 'Bulk session revocation returned an invalid count';
  END IF;
END $$;

RESET ROLE;
