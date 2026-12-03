-- Authentication/session schema constraint tests.
-- Runs after 001, 002 and 003 in disposable PostgreSQL CI; all fixtures roll back.

BEGIN;

INSERT INTO app_users (id, email, password_hash, display_name)
VALUES ('d0000000-0000-4000-8000-000000000001', 'session-test@example.invalid', 'test-only-hash', 'Session Test');

-- Valid opaque-token digest and bounded expiry record.
INSERT INTO app_sessions (
  id, user_id, token_hash, last_seen_at, idle_expires_at, absolute_expires_at
) VALUES (
  'd1000000-0000-4000-8000-000000000001',
  'd0000000-0000-4000-8000-000000000001',
  decode(repeat('ab', 32), 'hex'),
  now(), now() + interval '1 hour', now() + interval '7 days'
);

INSERT INTO app_password_reset_tokens (
  id, user_id, token_hash, expires_at
) VALUES (
  'd2000000-0000-4000-8000-000000000001',
  'd0000000-0000-4000-8000-000000000001',
  decode(repeat('cd', 32), 'hex'),
  now() + interval '30 minutes'
);

DO $$
BEGIN
  -- Digest length must be exactly 32 bytes.
  BEGIN
    INSERT INTO app_sessions (user_id, token_hash, idle_expires_at, absolute_expires_at)
    VALUES ('d0000000-0000-4000-8000-000000000001', decode('abcd', 'hex'), now() + interval '1 hour', now() + interval '1 day');
    RAISE EXCEPTION 'Expected short session digest to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Idle expiry cannot exceed absolute expiry.
  BEGIN
    INSERT INTO app_sessions (user_id, token_hash, idle_expires_at, absolute_expires_at)
    VALUES ('d0000000-0000-4000-8000-000000000001', decode(repeat('ef', 32), 'hex'), now() + interval '8 days', now() + interval '7 days');
    RAISE EXCEPTION 'Expected idle expiry beyond absolute expiry to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- A revocation reason and timestamp must be supplied together.
  BEGIN
    INSERT INTO app_sessions (user_id, token_hash, idle_expires_at, absolute_expires_at, revoked_at)
    VALUES ('d00000000-0000-4000-8000-000000000001', decode(repeat('12', 32), 'hex'), now() + interval '1 hour', now() + interval '1 day', now());
    RAISE EXCEPTION 'Expected incomplete revocation metadata to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Reset token digest must also be exactly 32 bytes.
  BEGIN
    INSERT INTO app_password_reset_tokens (user_id, token_hash, expires_at)
    VALUES ('d0000000-0000-4000-8000-000000000001', decode('abcd', 'hex'), now() + interval '30 minutes');
    RAISE EXCEPTION 'Expected short reset-token digest to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$$;

ROLLBACK;
