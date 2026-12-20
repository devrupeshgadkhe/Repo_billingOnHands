-- Migration 016: Single-DB Multi-Tenant Selective Cloud Sync, ClientId Identity & Subscription Entitlements
-- Provider-agnostic PostgreSQL 15+ migration (works on Neon, Cloud SQL, AWS RDS, Supabase, or self-hosted Postgres).
-- Enforces the core business rule:
--   * Only active Remote Plan subscribers store operational/sync data in the shared cloud database.
--   * Non-remote/local-only tenants never persist rows in the shared PostgreSQL sync tables.
--   * Upgrading from Local-Only to Remote Plan executes a one-time idempotent whole-DB bootstrap followed by delta sync.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. External clientId identity on tenants
-- ---------------------------------------------------------------------------
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS client_id text;

UPDATE public.tenants
SET client_id = 'CL-' || upper(substr(replace(id::text, '-', ''), 1, 10))
WHERE client_id IS NULL OR trim(client_id) = '';

ALTER TABLE public.tenants
  ALTER COLUMN client_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenants_client_id_key' AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_client_id_key UNIQUE (client_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenants_client_id_format_check' AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_client_id_format_check
      CHECK (client_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$');
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Subscription & Cloud Entitlement Registry (source of truth for sync gate)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE RESTRICT,
  client_id text NOT NULL UNIQUE,
  plan_tier text NOT NULL DEFAULT 'local'
    CHECK (plan_tier IN ('local', 'remote', 'remote_enterprise')),
  cloud_sync_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('inactive', 'active', 'grace', 'suspended', 'cancelled')),
  max_shops integer NOT NULL DEFAULT 1 CHECK (max_shops > 0),
  max_devices integer NOT NULL DEFAULT 3 CHECK (max_devices > 0),
  started_at timestamptz,
  expires_at timestamptz,
  grace_until timestamptz,
  migration_status text NOT NULL DEFAULT 'not_started'
    CHECK (migration_status IN ('not_started', 'in_progress', 'completed', 'failed')),
  initial_migrated_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((plan_tier = 'local' AND cloud_sync_enabled = false) OR plan_tier <> 'local'),
  CHECK (client_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$')
);

ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_subscriptions_member_read ON public.tenant_subscriptions;
CREATE POLICY tenant_subscriptions_member_read ON public.tenant_subscriptions
  FOR SELECT TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND app_private.has_active_tenant_membership(tenant_id)
  );

-- billing_app_runtime may inspect its own subscription, never self-upgrade it.
REVOKE INSERT, UPDATE, DELETE ON public.tenant_subscriptions FROM billing_app_runtime;
GRANT SELECT ON public.tenant_subscriptions TO billing_app_runtime;

-- ---------------------------------------------------------------------------
-- 3. Security-definer entitlement & clientId helpers (owned by billing_rls_guard)
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.tenants, public.tenant_subscriptions, public.shops TO billing_rls_guard;

CREATE OR REPLACE FUNCTION app_private.has_active_remote_subscription(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenants t
    JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
    WHERE t.id = p_tenant_id
      AND t.status = 'active'
      AND s.cloud_sync_enabled = true
      AND s.plan_tier IN ('remote', 'remote_enterprise')
      AND (
        (
          s.status = 'active'
          AND (s.expires_at IS NULL OR s.expires_at > clock_timestamp())
        )
        OR (
          s.status = 'grace'
          AND s.grace_until IS NOT NULL
          AND s.grace_until > clock_timestamp()
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION app_private.resolve_remote_client_context(p_client_id text)
RETURNS TABLE(
  tenant_id uuid,
  client_id text,
  plan_tier text,
  cloud_sync_enabled boolean,
  subscription_status text,
  migration_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT
    t.id AS tenant_id,
    t.client_id,
    COALESCE(s.plan_tier, 'local') AS plan_tier,
    COALESCE(s.cloud_sync_enabled, false) AS cloud_sync_enabled,
    COALESCE(s.status, 'inactive') AS subscription_status,
    COALESCE(s.migration_status, 'not_started') AS migration_status
  FROM public.tenants t
  LEFT JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
  WHERE t.client_id = trim(p_client_id)
    AND t.status = 'active'
  LIMIT 1;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.has_active_remote_subscription(uuid) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.resolve_remote_client_context(text) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.has_active_remote_subscription(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.resolve_remote_client_context(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app_private.has_active_remote_subscription(uuid) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.resolve_remote_client_context(text) TO billing_app_runtime;

-- ---------------------------------------------------------------------------
-- 4. Registered sync devices, watermarks, outbox/inbox & delta feed
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_sync_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  client_id text NOT NULL,
  device_id text NOT NULL,
  device_name text NOT NULL,
  platform text NOT NULL DEFAULT 'desktop'
    CHECK (platform IN ('desktop', 'web', 'mobile', 'server')),
  app_version text NOT NULL DEFAULT '',
  last_pulled_seq bigint NOT NULL DEFAULT 0 CHECK (last_pulled_seq >= 0),
  last_pushed_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, device_id)
);

CREATE TABLE IF NOT EXISTS public.sync_shop_watermarks (
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  next_seq bigint NOT NULL DEFAULT 1 CHECK (next_seq >= 1),
  bootstrap_run_id uuid,
  last_bootstrap_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, shop_id),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.sync_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  client_id text NOT NULL,
  device_id text NOT NULL,
  mutation_id text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('upsert', 'post', 'void', 'adjust', 'bootstrap')),
  base_version integer CHECK (base_version IS NULL OR base_version >= 0),
  payload_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('applied', 'conflict', 'rejected')),
  sync_seq bigint,
  error_code text,
  result_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_timestamp timestamptz,
  processed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, mutation_id)
);

CREATE TABLE IF NOT EXISTS public.sync_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  sync_seq bigint NOT NULL CHECK (sync_seq > 0),
  mutation_id text,
  device_id text,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('upsert', 'post', 'void', 'adjust', 'bootstrap')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, sync_seq)
);

CREATE INDEX IF NOT EXISTS sync_change_log_pull_idx
  ON public.sync_change_log(tenant_id, shop_id, sync_seq ASC);

CREATE TABLE IF NOT EXISTS public.shop_sync_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  migration_run_id uuid REFERENCES public.migration_runs(id) ON DELETE RESTRICT,
  client_id text NOT NULL,
  device_id text NOT NULL,
  source_checksum text NOT NULL,
  entity_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  reconciliation_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  sync_seq_at_snapshot bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 5. Local-to-Cloud module parity tables for full DB migration
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.liquor_wholesale_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  invoice_number text NOT NULL,
  sale_date date NOT NULL,
  party_id uuid,
  party_name_snapshot text NOT NULL DEFAULT '',
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  discount_total numeric(18,2) NOT NULL DEFAULT 0,
  tax_total numeric(18,2) NOT NULL DEFAULT 0,
  grand_total numeric(18,2) NOT NULL DEFAULT 0,
  paid_amount numeric(18,2) NOT NULL DEFAULT 0,
  outstanding_amount numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted', 'cancelled', 'reversed')),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id) REFERENCES public.parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS public.liquor_wholesale_sale_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  wholesale_sale_id uuid NOT NULL,
  item_id uuid NOT NULL,
  case_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK (case_quantity >= 0),
  loose_bottles numeric(18,3) NOT NULL DEFAULT 0 CHECK (loose_bottles >= 0),
  total_bottles numeric(18,3) NOT NULL CHECK (total_bottles > 0),
  unit_rate numeric(18,4) NOT NULL CHECK (unit_rate >= 0),
  rate_source text NOT NULL DEFAULT 'standard',
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0),
  FOREIGN KEY (tenant_id, shop_id, wholesale_sale_id)
    REFERENCES public.liquor_wholesale_sales(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id)
    REFERENCES public.items(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.liquor_rate_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  wholesale_sale_id uuid,
  item_id uuid NOT NULL,
  party_id uuid,
  expected_rate numeric(18,4) NOT NULL,
  applied_rate numeric(18,4) NOT NULL,
  reason text NOT NULL,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES public.items(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.liquor_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  return_number text NOT NULL,
  return_date date NOT NULL,
  return_type text NOT NULL CHECK (return_type IN ('purchase_return', 'wholesale_return', 'counter_return')),
  reference_id uuid,
  party_id uuid,
  total_bottles numeric(18,3) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, return_number)
);

CREATE TABLE IF NOT EXISTS public.liquor_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  payment_direction text NOT NULL CHECK (payment_direction IN ('supplier_paid', 'wholesale_received')),
  party_id uuid,
  reference_id uuid,
  payment_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL,
  reference_number text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.kitchen_stock_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  issue_date date NOT NULL,
  item_id uuid,
  item_name_snapshot text NOT NULL,
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  kitchen_station text NOT NULL DEFAULT 'Main Kitchen',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 6. Forced RLS on all sync & new operational tables (requires active remote plan)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'client_sync_devices',
    'sync_shop_watermarks',
    'sync_inbox',
    'sync_change_log',
    'shop_sync_snapshots',
    'liquor_wholesale_sales',
    'liquor_wholesale_sale_lines',
    'liquor_rate_overrides',
    'liquor_returns',
    'liquor_payments',
    'kitchen_stock_issues'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_shop_remote_sync_isolation ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY tenant_shop_remote_sync_isolation ON public.%I FOR ALL TO billing_app_runtime ' ||
      'USING (tenant_id = app_private.current_tenant_id() AND shop_id = app_private.current_shop_id() ' ||
      'AND app_private.has_active_shop_membership(tenant_id, shop_id) ' ||
      'AND app_private.has_active_remote_subscription(tenant_id)) ' ||
      'WITH CHECK (tenant_id = app_private.current_tenant_id() AND shop_id = app_private.current_shop_id() ' ||
      'AND app_private.has_active_shop_membership(tenant_id, shop_id) ' ||
      'AND app_private.has_active_remote_subscription(tenant_id))',
      t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO billing_app_runtime', t);
  END LOOP;
END $$;

COMMIT;
