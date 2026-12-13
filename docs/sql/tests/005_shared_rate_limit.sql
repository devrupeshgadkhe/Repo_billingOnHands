-- Shared PostgreSQL rate-limit function tests. Run after SQL draft 006.
BEGIN;
SET LOCAL ROLE billing_app_runtime;

DO $$
DECLARE
  v_allowed boolean;
  v_retry integer;
  v_hash bytea := decode(repeat('42', 32), 'hex');
  v_other_hash bytea := decode(repeat('43', 32), 'hex');
  i integer;
BEGIN
  IF has_table_privilege(current_user, 'app_private.cloud_rate_limit_buckets', 'SELECT') THEN
    RAISE EXCEPTION 'Runtime role must not read rate-limit bucket table directly';
  END IF;

  IF NOT has_function_privilege(
    current_user,
    'app_private.consume_cloud_rate_limit(bytea,integer,integer,integer)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Runtime role must be able to call the narrow rate-limit function';
  END IF;

  FOR i IN 1..2 LOOP
    SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
    FROM app_private.consume_cloud_rate_limit(v_hash, 2, 900, 60);
    IF NOT v_allowed OR v_retry <> 0 THEN
      RAISE EXCEPTION 'Attempt % should be allowed', i;
    END IF;
  END LOOP;

  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM app_private.consume_cloud_rate_limit(v_hash, 2, 900, 60);
  IF v_allowed OR v_retry < 1 THEN
    RAISE EXCEPTION 'Third attempt should be blocked with a positive retry delay';
  END IF;

  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM app_private.consume_cloud_rate_limit(v_hash, 2, 900, 60);
  IF v_allowed OR v_retry < 1 THEN
    RAISE EXCEPTION 'Blocked key should remain blocked';
  END IF;

  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM app_private.consume_cloud_rate_limit(v_other_hash, 2, 900, 60);
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'A separate key digest must have an independent bucket';
  END IF;

  BEGIN
    PERFORM * FROM app_private.consume_cloud_rate_limit(
      decode('01', 'hex'), 2, 900, 60
    );
    RAISE EXCEPTION 'Expected malformed digest to be rejected';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
END
$$;

ROLLBACK;
