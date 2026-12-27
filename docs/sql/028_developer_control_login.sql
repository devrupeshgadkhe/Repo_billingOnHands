-- Migration 028: Dedicated least-privilege Developer Control Database login.
-- This login is used only by the server-side Developer Portal. It is not the
-- customer runtime login and is not a member of billing_app_runtime.
-- BYPASSRLS is paired with explicit grants on the minimum tables required by
-- Developer Portal authentication, enrollment registry and remote provisioning.
-- The login password is provisioned separately through the secret manager and
-- is intentionally never stored in this migration or source control.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'boh_developer_control') THEN
    CREATE ROLE boh_developer_control LOGIN BYPASSRLS CONNECTION LIMIT 5;
  ELSE
    ALTER ROLE boh_developer_control WITH LOGIN BYPASSRLS CONNECTION LIMIT 5;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO boh_developer_control;

-- Developer control-plane tables (RLS remains enabled and forced for all
-- application roles; this dedicated backend login bypasses RLS only on tables
-- for which it receives explicit SQL privileges below).
GRANT SELECT, INSERT, UPDATE ON public.platform_admins TO boh_developer_control;
GRANT SELECT, INSERT, UPDATE ON public.developer_enrollments_registry TO boh_developer_control;
GRANT INSERT ON public.developer_issued_licenses TO boh_developer_control;

-- Narrow operational access required by the Developer Portal's remote-plan
-- provisioning and subscription-management workflows. No access to invoices,
-- products, sales, purchases, inventory, customer PII, or tenant business data.
GRANT SELECT (id, client_id), INSERT (id, name, slug, client_id, status)
  ON public.tenants TO boh_developer_control;

GRANT SELECT, INSERT ON public.tenant_memberships TO boh_developer_control;
GRANT UPDATE (role, status) ON public.tenant_memberships TO boh_developer_control;

GRANT SELECT (id, tenant_id, code), INSERT (id, tenant_id, name, code, business_type, operation_mode, status)
  ON public.shops TO boh_developer_control;

GRANT SELECT, INSERT ON public.shop_memberships TO boh_developer_control;
GRANT UPDATE (role, status) ON public.shop_memberships TO boh_developer_control;

GRANT SELECT, INSERT ON public.tenant_subscriptions TO boh_developer_control;
GRANT UPDATE (plan_tier, cloud_sync_enabled, status, grace_until, max_shops, max_devices, expires_at, updated_at)
  ON public.tenant_subscriptions TO boh_developer_control;

-- The Developer Portal creates an owner app_users record and only needs its
-- generated id back. It cannot read existing user password hashes or profiles.
GRANT INSERT (email, username, password_hash, display_name, status)
  ON public.app_users TO boh_developer_control;
GRANT SELECT (id) ON public.app_users TO boh_developer_control;
