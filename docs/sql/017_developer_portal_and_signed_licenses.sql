-- Migration 017: Developer Super-Admin Portal, Enrollment Registry & Signed License Ledger
-- Provider-agnostic PostgreSQL 15+ migration (Supabase / Neon / Cloud SQL / RDS / Self-hosted).
-- Enforces:
--   * Multi-device Developer Super-Admin authentication via public.platform_admins.
--   * Central provider ledger (developer_enrollments_registry & developer_issued_licenses)
--     so the developer can create/switch customers across Local-Only & Remote Cloud plans from any device,
--     while billing_app_runtime has ZERO access to provider tables and Local-Only clients keep ZERO operational data in cloud.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Platform Developer / Super-Admin Accounts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (length(trim(username)) >= 3),
  email text UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL DEFAULT 'Developer Super Admin',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_admins FROM billing_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. Provider Enrollment Registry (Local-Only + Remote Subscribers)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.developer_enrollments_registry (
  client_id text PRIMARY KEY CHECK (client_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$'),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  license_key text NOT NULL UNIQUE,
  customer_name text NOT NULL,
  tenant_slug text NOT NULL,
  shop_name text NOT NULL,
  shop_code text NOT NULL,
  business_type text NOT NULL DEFAULT 'general',
  operation_mode text NOT NULL DEFAULT 'both' CHECK (operation_mode IN ('retail', 'wholesale', 'both')),
  plan_tier text NOT NULL DEFAULT 'local' CHECK (plan_tier IN ('local', 'remote', 'remote_enterprise')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'grace', 'suspended', 'cancelled')),
  owner_name text NOT NULL,
  owner_email text NOT NULL,
  owner_password_hash text NOT NULL,
  max_shops integer NOT NULL DEFAULT 1 CHECK (max_shops > 0),
  max_devices integer NOT NULL DEFAULT 3 CHECK (max_devices > 0),
  cloud_provisioned boolean NOT NULL DEFAULT false,
  provisioning_note text NOT NULL DEFAULT '',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.developer_enrollments_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.developer_enrollments_registry FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.developer_enrollments_registry FROM billing_app_runtime;

-- ---------------------------------------------------------------------------
-- 3. Issued Signed Licenses Audit Ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.developer_issued_licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL REFERENCES public.developer_enrollments_registry(client_id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  license_key text NOT NULL,
  activation_token text NOT NULL,
  plan_tier text NOT NULL CHECK (plan_tier IN ('local', 'remote', 'remote_enterprise')),
  business_type text NOT NULL DEFAULT 'general',
  operation_mode text NOT NULL DEFAULT 'both' CHECK (operation_mode IN ('retail', 'wholesale', 'both')),
  max_shops integer NOT NULL DEFAULT 1 CHECK (max_shops > 0),
  max_devices integer NOT NULL DEFAULT 3 CHECK (max_devices > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'grace', 'suspended', 'cancelled')),
  issued_by text NOT NULL DEFAULT 'developer',
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.developer_issued_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.developer_issued_licenses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.developer_issued_licenses FROM billing_app_runtime;

-- ---------------------------------------------------------------------------
-- 4. Authoritative Entitlement Lookup Function for Authenticated Shop Runtime
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.get_shop_entitlement_snapshot(p_tenant_id uuid, p_shop_id uuid)
RETURNS TABLE(
  client_id text,
  plan_tier text,
  cloud_sync_enabled boolean,
  subscription_status text,
  business_type text,
  operation_mode text,
  max_shops integer,
  max_devices integer,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT
    t.client_id,
    COALESCE(s.plan_tier, 'local') AS plan_tier,
    COALESCE(s.cloud_sync_enabled, false) AS cloud_sync_enabled,
    COALESCE(s.status, 'inactive') AS subscription_status,
    COALESCE(sh.business_type, 'general') AS business_type,
    COALESCE(sh.operation_mode, 'both') AS operation_mode,
    COALESCE(s.max_shops, 1) AS max_shops,
    COALESCE(s.max_devices, 3) AS max_devices,
    s.expires_at
  FROM public.tenants t
  JOIN public.shops sh ON sh.tenant_id = t.id AND sh.id = p_shop_id
  LEFT JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
  WHERE t.id = p_tenant_id
    AND t.status = 'active'
  LIMIT 1;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.get_shop_entitlement_snapshot(uuid, uuid) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;
REVOKE ALL ON FUNCTION app_private.get_shop_entitlement_snapshot(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.get_shop_entitlement_snapshot(uuid, uuid) TO billing_app_runtime;

COMMIT;
