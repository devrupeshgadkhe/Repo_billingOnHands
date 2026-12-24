-- Billing On Hand: authenticated tenant/shop discovery functions.
-- Apply after 001-006. These functions expose only the current session user's
-- active memberships; caller-supplied user IDs are never accepted.
BEGIN;

CREATE FUNCTION app_private.list_my_tenants()
RETURNS TABLE(
  tenant_id uuid,
  tenant_name text,
  tenant_slug text,
  tenant_role text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT t.id, t.name, t.slug, tm.role
  FROM public.tenant_memberships tm
  JOIN public.tenants t ON t.id = tm.tenant_id
  WHERE tm.user_id = app_private.current_user_id()
    AND tm.status = 'active'
    AND t.status = 'active'
  ORDER BY t.name, t.id;
$$;

CREATE FUNCTION app_private.list_my_shops(p_tenant_id uuid)
RETURNS TABLE(
  shop_id uuid,
  shop_name text,
  shop_code text,
  business_type text,
  operation_mode text,
  currency_code text,
  shop_role text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT s.id, s.name, s.code, s.business_type, s.operation_mode,
         s.currency_code, sm.role
  FROM public.shops s
  JOIN public.shop_memberships sm
    ON sm.tenant_id = s.tenant_id AND sm.shop_id = s.id
  JOIN public.tenant_memberships tm
    ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
  JOIN public.tenants t ON t.id = s.tenant_id
  WHERE s.tenant_id = p_tenant_id
    AND sm.user_id = app_private.current_user_id()
    AND sm.status = 'active'
    AND tm.status = 'active'
    AND s.status = 'active'
    AND t.status = 'active'
  ORDER BY s.name, s.id;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.list_my_tenants() OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.list_my_shops(uuid) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.list_my_tenants() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.list_my_shops(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.list_my_tenants() TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.list_my_shops(uuid) TO billing_app_runtime;

COMMIT;
