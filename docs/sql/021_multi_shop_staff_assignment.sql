-- Migration 021: assign an existing tenant employee to an additional shop.
-- User identity and password remain tenant-wide; shop roles and access remain shop-scoped.
BEGIN;

-- Re-activating a previously removed shop membership resets its shop-specific overrides.
GRANT UPDATE (role, permissions, status) ON public.shop_memberships TO billing_rls_guard;

CREATE FUNCTION app_private.list_assignable_shop_staff(p_tenant_id uuid, p_shop_id uuid)
RETURNS TABLE(user_id uuid, username text, display_name text, assigned_shop_count bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor_id uuid := app_private.current_user_id();
BEGIN
  IF p_tenant_id IS DISTINCT FROM app_private.current_tenant_id()
    OR p_shop_id IS DISTINCT FROM app_private.current_shop_id()
    OR NOT EXISTS (
      SELECT 1
      FROM public.shop_memberships actor
      JOIN public.tenant_memberships tm
        ON tm.tenant_id = actor.tenant_id AND tm.user_id = actor.user_id
      JOIN public.shops sh ON sh.tenant_id = actor.tenant_id AND sh.id = actor.shop_id
      JOIN public.tenants t ON t.id = actor.tenant_id
      WHERE actor.user_id = v_actor_id
        AND actor.tenant_id = p_tenant_id
        AND actor.shop_id = p_shop_id
        AND actor.role = 'shop_owner'
        AND actor.status = 'active'
        AND tm.status = 'active'
        AND sh.status = 'active'
        AND t.status = 'active'
    ) THEN
    RAISE EXCEPTION 'Only an active shop owner may view assignable employees'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, count(DISTINCT other_shop.shop_id)
  FROM public.app_users u
  JOIN public.tenant_memberships tm
    ON tm.tenant_id = p_tenant_id AND tm.user_id = u.id AND tm.status = 'active'
  JOIN public.shop_memberships other_shop
    ON other_shop.tenant_id = p_tenant_id
   AND other_shop.user_id = u.id
   AND other_shop.shop_id <> p_shop_id
   AND other_shop.role <> 'shop_owner'
   AND other_shop.status = 'active'
  WHERE u.status = 'active'
    AND NOT EXISTS (
      SELECT 1
      FROM public.shop_memberships current_shop
      WHERE current_shop.tenant_id = p_tenant_id
        AND current_shop.shop_id = p_shop_id
        AND current_shop.user_id = u.id
        AND current_shop.status = 'active'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.shop_memberships owner_membership
      WHERE owner_membership.tenant_id = p_tenant_id
        AND owner_membership.user_id = u.id
        AND owner_membership.role = 'shop_owner'
        AND owner_membership.status = 'active'
    )
  GROUP BY u.id, u.username, u.display_name
  ORDER BY lower(u.display_name), u.id;
END;
$$;

CREATE FUNCTION app_private.assign_existing_shop_staff(p_user_id uuid, p_role text)
RETURNS TABLE(user_id uuid, username text, display_name text, role text, status text, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor_id uuid := app_private.current_user_id();
  v_tenant_id uuid := app_private.current_tenant_id();
  v_shop_id uuid := app_private.current_shop_id();
BEGIN
  IF p_user_id IS NULL OR p_role IS NULL
    OR p_role NOT IN ('manager','cashier','stock_operator','accountant','viewer') THEN
    RAISE EXCEPTION 'Invalid employee assignment input' USING ERRCODE = '22023';
  END IF;

  IF v_actor_id IS NULL OR v_tenant_id IS NULL OR v_shop_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.shop_memberships actor
      JOIN public.tenant_memberships tm
        ON tm.tenant_id = actor.tenant_id AND tm.user_id = actor.user_id
      JOIN public.shops sh ON sh.tenant_id = actor.tenant_id AND sh.id = actor.shop_id
      JOIN public.tenants t ON t.id = actor.tenant_id
      WHERE actor.user_id = v_actor_id
        AND actor.tenant_id = v_tenant_id
        AND actor.shop_id = v_shop_id
        AND actor.role = 'shop_owner'
        AND actor.status = 'active'
        AND tm.status = 'active'
        AND sh.status = 'active'
        AND t.status = 'active'
    ) THEN
    RAISE EXCEPTION 'Only an active shop owner may assign employees'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.app_users u
    JOIN public.tenant_memberships tm
      ON tm.user_id = u.id AND tm.tenant_id = v_tenant_id AND tm.status = 'active'
    JOIN public.shop_memberships existing_staff
      ON existing_staff.user_id = u.id
     AND existing_staff.tenant_id = v_tenant_id
     AND existing_staff.shop_id <> v_shop_id
     AND existing_staff.role <> 'shop_owner'
     AND existing_staff.status = 'active'
    WHERE u.id = p_user_id
      AND u.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM public.shop_memberships owner_membership
        WHERE owner_membership.tenant_id = v_tenant_id
          AND owner_membership.user_id = u.id
          AND owner_membership.role = 'shop_owner'
          AND owner_membership.status = 'active'
      )
  ) THEN
    RAISE EXCEPTION 'Employee must already be an active staff member in another shop of this tenant'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.shop_memberships(tenant_id, shop_id, user_id, role, permissions, status)
  VALUES (v_tenant_id, v_shop_id, p_user_id, p_role, '{}'::jsonb, 'active')
  ON CONFLICT ON CONSTRAINT shop_memberships_tenant_id_shop_id_user_id_key
  DO UPDATE SET role = EXCLUDED.role, permissions = '{}'::jsonb, status = 'active';

  RETURN QUERY
  SELECT sm.user_id, u.username, u.display_name, sm.role, sm.status, sm.created_at
  FROM public.shop_memberships sm
  JOIN public.app_users u ON u.id = sm.user_id
  WHERE sm.tenant_id = v_tenant_id
    AND sm.shop_id = v_shop_id
    AND sm.user_id = p_user_id;
END;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.list_assignable_shop_staff(uuid,uuid) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.assign_existing_shop_staff(uuid,text) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.list_assignable_shop_staff(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.assign_existing_shop_staff(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.list_assignable_shop_staff(uuid,uuid) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.assign_existing_shop_staff(uuid,text) TO billing_app_runtime;

COMMIT;
