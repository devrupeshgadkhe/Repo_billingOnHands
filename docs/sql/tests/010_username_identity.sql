-- Username identity constraints and lookup compatibility (PostgreSQL 15+).
BEGIN;

DO $username_identity$
DECLARE
  v_username_id uuid := gen_random_uuid();
  v_legacy_id uuid := gen_random_uuid();
  v_found uuid;
BEGIN
  INSERT INTO public.app_users(id, email, username, password_hash, display_name, status)
  VALUES (v_username_id, NULL, 'BoH.TestUser', '$argon2id$test-placeholder', 'Username Test', 'active');

  SELECT user_id INTO v_found
  FROM app_private.lookup_auth_user('boh.testuser');
  IF v_found IS DISTINCT FROM v_username_id THEN
    RAISE EXCEPTION 'Username lookup did not resolve case-insensitively';
  END IF;

  BEGIN
    INSERT INTO public.app_users(email, username, password_hash, display_name, status)
    VALUES (NULL, 'boh.testuser', '$argon2id$test-placeholder', 'Duplicate Username', 'active');
    RAISE EXCEPTION 'Duplicate normalized username was accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  INSERT INTO public.app_users(id, email, username, password_hash, display_name, status)
  VALUES (v_legacy_id, 'legacy@example.test', NULL, '$argon2id$test-placeholder', 'Legacy Email', 'active');

  SELECT user_id INTO v_found
  FROM app_private.lookup_auth_user('LEGACY@example.test');
  IF v_found IS DISTINCT FROM v_legacy_id THEN
    RAISE EXCEPTION 'Legacy email lookup stopped working';
  END IF;
END
$username_identity$;

ROLLBACK;
