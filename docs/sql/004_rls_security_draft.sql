-- Billing On Hand: RLS security draft
-- Design/CI artifact only. Apply only to an isolated disposable database after review.
-- Requires PostgreSQL 15+. The CI test runs as billing_app_runtime, never as table owner.
BEGIN;

-- Provision least-privilege roles idempotently. The migration connection must
-- have CREATEROLE (and permission to assign BYPASSRLS); otherwise fail closed.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_migration_owner') THEN
    EXECUTE 'CREATE ROLE billing_migration_owner NOLOGIN NOBYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_rls_guard') THEN
    EXECUTE 'CREATE ROLE billing_rls_guard NOLOGIN BYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_app_runtime') THEN
    EXECUTE 'CREATE ROLE billing_app_runtime NOLOGIN NOBYPASSRLS';
  END IF;
END
$roles$;

DO $role_validation$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_migration_owner'
      AND (rolsuper OR rolcanlogin OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'billing_migration_owner must be NOLOGIN, NOBYPASSRLS and non-superuser';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_rls_guard'
      AND NOT rolsuper AND NOT rolcanlogin AND rolbypassrls
  ) THEN
    RAISE EXCEPTION 'billing_rls_guard must be NOLOGIN, BYPASSRLS and non-superuser';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'billing_app_runtime'
      AND NOT rolsuper AND NOT rolcanlogin AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'billing_app_runtime must be NOLOGIN, NOBYPASSRLS and non-superuser';
  END IF;
END
$role_validation$;

CREATE SCHEMA app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;
GRANT USAGE ON SCHEMA app_private TO billing_app_runtime, billing_rls_guard;
GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
GRANT USAGE ON SCHEMA public TO billing_rls_guard;

-- The guard can inspect only the four membership/tenant tables needed by
-- SECURITY DEFINER predicates. It owns no application tables and cannot log in.
GRANT SELECT ON public.tenants, public.tenant_memberships,
  public.shops, public.shop_memberships TO billing_rls_guard;

CREATE FUNCTION app_private.current_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE v text;
BEGIN
  v := nullif(current_setting('app.user_id', true), '');
  IF v IS NULL THEN RETURN NULL; END IF;
  BEGIN RETURN v::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
  END;
END;
$$;

CREATE FUNCTION app_private.current_tenant_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE v text;
BEGIN
  v := nullif(current_setting('app.tenant_id', true), '');
  IF v IS NULL THEN RETURN NULL; END IF;
  BEGIN RETURN v::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
  END;
END;
$$;

CREATE FUNCTION app_private.current_shop_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE v text;
BEGIN
  v := nullif(current_setting('app.shop_id', true), '');
  IF v IS NULL THEN RETURN NULL; END IF;
  BEGIN RETURN v::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
  END;
END;
$$;

CREATE FUNCTION app_private.has_active_tenant_membership(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT p_tenant_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.tenant_memberships tm
      JOIN public.tenants t ON t.id = tm.tenant_id
      WHERE tm.tenant_id = p_tenant_id
        AND tm.user_id = app_private.current_user_id()
        AND tm.status = 'active'
        AND t.status = 'active'
    );
$$;

CREATE FUNCTION app_private.has_active_shop_membership(
  p_tenant_id uuid,
  p_shop_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT p_tenant_id IS NOT NULL
    AND p_shop_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shop_memberships sm
      JOIN public.tenant_memberships tm
        ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
      JOIN public.shops s
        ON s.tenant_id = sm.tenant_id AND s.id = sm.shop_id
      JOIN public.tenants t ON t.id = sm.tenant_id
      WHERE sm.tenant_id = p_tenant_id
        AND sm.shop_id = p_shop_id
        AND sm.user_id = app_private.current_user_id()
        AND sm.status = 'active'
        AND tm.status = 'active'
        AND s.status = 'active'
        AND t.status = 'active'
    );
$$;

ALTER FUNCTION app_private.has_active_tenant_membership(uuid) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.has_active_shop_membership(uuid, uuid) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.current_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.current_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.current_shop_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.has_active_tenant_membership(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.has_active_shop_membership(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app_private.current_user_id() TO billing_app_runtime, billing_rls_guard;
GRANT EXECUTE ON FUNCTION app_private.current_tenant_id() TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.current_shop_id() TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.has_active_tenant_membership(uuid) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.has_active_shop_membership(uuid, uuid) TO billing_app_runtime;

-- Every table from schema drafts 001-003 is explicitly classified and forced
-- through RLS. The CI test compares this inventory against pg_class.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tenants','app_users','tenant_memberships','shops','shop_memberships','shop_install_metadata',
    'business_profiles','shop_settings','parties','items','item_barcodes',
    'item_batches','godowns','stock_balances','stock_movements','invoices',
    'invoice_lines','invoice_charges','payments','payment_allocations',
    'misc_transactions','restaurant_tables','restaurant_orders',
    'restaurant_order_lines','liquor_item_profiles','liquor_rate_cards',
    'liquor_rate_card_lines','liquor_purchase_receipts','liquor_purchase_lines',
    'liquor_purchase_charges','liquor_counter_sales','liquor_counter_sale_lines',
    'liquor_daily_closings','liquor_daily_closing_lines','audit_logs',
    'idempotency_keys','party_ledger_entries','loyalty_ledger_entries',
    'offer_schemes','invoice_applied_offers','quotations','quotation_lines',
    'quotation_charges','delivery_challans','challan_lines','challan_charges',
    'stock_transfers','stock_transfer_lines','restaurant_order_charges',
    'document_number_sequences','migration_record_mappings','migration_runs',
    'app_sessions','app_password_reset_tokens'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Global identity: direct runtime access to app_users is deliberately not
-- granted. The self-row policy is defense in depth for future narrow grants.
CREATE POLICY app_users_self_read ON public.app_users
  FOR SELECT TO billing_app_runtime
  USING (id = app_private.current_user_id());

-- Tenant-level rows. Membership management itself is not writable by the
-- ordinary runtime role; provisioning must use a separately reviewed service.
CREATE POLICY tenants_active_member_read ON public.tenants
  FOR SELECT TO billing_app_runtime
  USING (
    id = app_private.current_tenant_id()
    AND app_private.has_active_tenant_membership(id)
  );

CREATE POLICY tenant_memberships_self_read ON public.tenant_memberships
  FOR SELECT TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND user_id = app_private.current_user_id()
    AND app_private.has_active_tenant_membership(tenant_id)
  );

CREATE POLICY shops_active_tenant_read ON public.shops
  FOR SELECT TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND app_private.has_active_tenant_membership(tenant_id)
  );

-- A user may read only their own active membership row for the selected shop.
CREATE POLICY shop_memberships_self_read ON public.shop_memberships
  FOR SELECT TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND shop_id = app_private.current_shop_id()
    AND user_id = app_private.current_user_id()
    AND app_private.has_active_shop_membership(tenant_id, shop_id)
  );

-- All shop-owned operational tables use the same fail-closed scope predicate.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'shop_install_metadata','business_profiles','shop_settings','parties','items','item_barcodes',
    'item_batches','godowns','stock_balances','stock_movements','invoices',
    'invoice_lines','invoice_charges','payments','payment_allocations',
    'misc_transactions','restaurant_tables','restaurant_orders',
    'restaurant_order_lines','liquor_item_profiles','liquor_rate_cards',
    'liquor_rate_card_lines','liquor_purchase_receipts','liquor_purchase_lines',
    'liquor_purchase_charges','liquor_counter_sales','liquor_counter_sale_lines',
    'liquor_daily_closings','liquor_daily_closing_lines','idempotency_keys',
    'party_ledger_entries','loyalty_ledger_entries','offer_schemes',
    'invoice_applied_offers','quotations','quotation_lines','quotation_charges',
    'delivery_challans','challan_lines','challan_charges','stock_transfers',
    'stock_transfer_lines','restaurant_order_charges','document_number_sequences',
    'migration_record_mappings','migration_runs'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY tenant_shop_isolation ON public.%I FOR ALL TO billing_app_runtime USING (tenant_id = app_private.current_tenant_id() AND shop_id = app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id, shop_id)) WITH CHECK (tenant_id = app_private.current_tenant_id() AND shop_id = app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id, shop_id))',
      t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO billing_app_runtime', t);
  END LOOP;
END $$;

-- Audit records are append-only for the application role. Tenant-level events
-- have NULL shop_id; shop events require the exact active shop membership.
CREATE POLICY audit_logs_scoped_read ON public.audit_logs
  FOR SELECT TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND app_private.has_active_tenant_membership(tenant_id)
    AND (
      shop_id IS NULL
      OR (
        shop_id = app_private.current_shop_id()
        AND app_private.has_active_shop_membership(tenant_id, shop_id)
      )
    )
  );

CREATE POLICY audit_logs_scoped_insert ON public.audit_logs
  FOR INSERT TO billing_app_runtime
  WITH CHECK (
    tenant_id = app_private.current_tenant_id()
    AND app_private.has_active_tenant_membership(tenant_id)
    AND (
      shop_id IS NULL
      OR (
        shop_id = app_private.current_shop_id()
        AND app_private.has_active_shop_membership(tenant_id, shop_id)
      )
    )
  );
GRANT SELECT, INSERT ON public.audit_logs TO billing_app_runtime;

-- Session rows are visible/mutable only for the authenticated user context.
CREATE POLICY app_sessions_self_scope ON public.app_sessions
  FOR ALL TO billing_app_runtime
  USING (user_id = app_private.current_user_id())
  WITH CHECK (user_id = app_private.current_user_id());
GRANT SELECT, INSERT, UPDATE ON public.app_sessions TO billing_app_runtime;

-- Password-reset token operations are reserved for reviewed authentication
-- SECURITY DEFINER functions; no direct table grants are issued here.

-- The runtime role is deliberately not granted access to app_users or reset
-- tokens. It cannot manage tenant/shop memberships or alter RLS configuration.
GRANT SELECT ON public.tenants, public.tenant_memberships, public.shops,
  public.shop_memberships TO billing_app_runtime;

COMMIT;

-- CI trigger marker: RLS migration is validated by the updated PostgreSQL 15/16 workflow.
