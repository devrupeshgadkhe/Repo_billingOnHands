-- Migration 023: remove direct Data API privileges from internal control tables.
-- These tables are accessed only by trusted database/server-side roles.
BEGIN;

REVOKE ALL PRIVILEGES ON TABLE
  public._boh_schema_migrations,
  public._boh_serverless_state,
  public.app_password_reset_tokens,
  public.developer_enrollments_registry,
  public.developer_issued_licenses,
  public.platform_admins
FROM PUBLIC, anon, authenticated;

COMMIT;
