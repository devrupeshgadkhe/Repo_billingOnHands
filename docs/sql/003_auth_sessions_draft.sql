-- Draft authentication/session persistence schema.
-- Apply after 001_initial_schema_draft.sql and 002_complete_business_modules_draft.sql.
-- Design artifact only; not yet connected to application authentication.

CREATE TABLE app_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revocation_reason text CHECK (
    revocation_reason IS NULL OR revocation_reason IN (
      'logout',
      'password_reset',
      'password_change',
      'compromised',
      'admin',
      'membership_change',
      'rotation',
      'account_disabled'
    )
  ),
  rotated_to_session_id uuid REFERENCES app_sessions(id) ON DELETE RESTRICT,
  created_ip_hash bytea,
  user_agent_summary text,
  CONSTRAINT app_sessions_token_hash_length CHECK (octet_length(token_hash) = 32),
  CONSTRAINT app_sessions_created_ip_hash_length CHECK (
    created_ip_hash IS NULL OR octet_length(created_ip_hash) = 32
  ),
  CONSTRAINT app_sessions_idle_before_absolute CHECK (idle_expires_at <= absolute_expires_at),
  CONSTRAINT app_sessions_last_seen_before_absolute CHECK (last_seen_at <= absolute_expires_at),
  CONSTRAINT app_sessions_revocation_consistency CHECK (
    (revoked_at IS NULL AND revocation_reason IS NULL)
    OR (revoked_at IS NOT NULL AND revocation_reason IS NOT NULL)
  ),
  CONSTRAINT app_sessions_no_self_rotation CHECK (
    rotated_to_session_id IS NULL OR rotated_to_session_id <> id
  )
);

CREATE INDEX idx_app_sessions_user_active
  ON app_sessions (user_id, absolute_expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX idx_app_sessions_idle_expiry
  ON app_sessions (idle_expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE app_password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CONSTRAINT app_password_reset_token_hash_length CHECK (octet_length(token_hash) = 32),
  CONSTRAINT app_password_reset_expiry_after_creation CHECK (expires_at > created_at),
  CONSTRAINT app_password_reset_used_after_creation CHECK (
    used_at IS NULL OR used_at >= created_at
  )
);

CREATE INDEX idx_app_password_reset_user_active
  ON app_password_reset_tokens (user_id, expires_at)
  WHERE used_at IS NULL;
