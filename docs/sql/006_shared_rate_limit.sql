-- Billing On Hand: shared PostgreSQL-backed cloud login rate limiter.
-- Apply only after drafts 001-005 on an isolated PostgreSQL 15+ database.
BEGIN;

CREATE TABLE app_private.cloud_rate_limit_buckets (
  key_hash bytea PRIMARY KEY CHECK (octet_length(key_hash) = 32),
  window_started_at timestamptz NOT NULL,
  attempt_count integer NOT NULL CHECK (attempt_count > 0),
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX cloud_rate_limit_updated_at_idx
  ON app_private.cloud_rate_limit_buckets(updated_at);

GRANT SELECT, INSERT, UPDATE ON app_private.cloud_rate_limit_buckets
  TO billing_rls_guard;

CREATE FUNCTION app_private.consume_cloud_rate_limit(
  p_key_hash bytea,
  p_max_attempts integer,
  p_window_seconds integer,
  p_block_seconds integer
)
RETURNS TABLE(allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window_started_at timestamptz;
  v_attempt_count integer;
  v_blocked_until timestamptz;
  v_window_expired boolean;
BEGIN
  IF p_key_hash IS NULL
    OR octet_length(p_key_hash) <> 32
    OR p_max_attempts IS NULL OR p_max_attempts < 1 OR p_max_attempts > 10000
    OR p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400
    OR p_block_seconds IS NULL OR p_block_seconds < 1 OR p_block_seconds > 604800 THEN
    RAISE EXCEPTION 'Invalid cloud rate-limit input'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO app_private.cloud_rate_limit_buckets AS current_bucket (
    key_hash, window_started_at, attempt_count, blocked_until, updated_at
  )
  VALUES (p_key_hash, v_now, 1, NULL, v_now)
  ON CONFLICT (key_hash) DO UPDATE
  SET
    window_started_at = CASE
      WHEN current_bucket.window_started_at
        <= v_now - make_interval(secs => p_window_seconds)
      THEN v_now
      ELSE current_bucket.window_started_at
    END,
    attempt_count = CASE
      WHEN current_bucket.window_started_at
        <= v_now - make_interval(secs => p_window_seconds)
      THEN 1
      ELSE LEAST(current_bucket.attempt_count + 1, p_max_attempts + 1)
    END,
    blocked_until = CASE
      WHEN current_bucket.blocked_until IS NOT NULL
        AND current_bucket.blocked_until > v_now
      THEN current_bucket.blocked_until
      WHEN current_bucket.window_started_at
        <= v_now - make_interval(secs => p_window_seconds)
      THEN NULL
      WHEN current_bucket.attempt_count + 1 > p_max_attempts
      THEN v_now + make_interval(secs => p_block_seconds)
      ELSE NULL
    END,
    updated_at = v_now
  RETURNING
    current_bucket.window_started_at,
    current_bucket.attempt_count,
    current_bucket.blocked_until
  INTO v_window_started_at, v_attempt_count, v_blocked_until;

  IF v_blocked_until IS NOT NULL AND v_blocked_until > v_now THEN
    RETURN QUERY SELECT
      false,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::integer);
  ELSE
    RETURN QUERY SELECT true, 0;
  END IF;
END;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.consume_cloud_rate_limit(bytea, integer, integer, integer)
  OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;
REVOKE ALL ON FUNCTION app_private.consume_cloud_rate_limit(bytea, integer, integer, integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.consume_cloud_rate_limit(bytea, integer, integer, integer)
  TO billing_app_runtime;

COMMIT;
