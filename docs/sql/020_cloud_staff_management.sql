-- Migration 020: secure username-based cloud staff management.
-- Staff accounts have no email requirement; passwords are Argon2id hashes created by the trusted API.
BEGIN;

GRANT INSERT ON public.app_users, public.tenant_memberships, public.shop_memberships TO billing_rls_guard;
GRANT EXECUTE ON FUNCTION app_private.current_tenant_id() TO billing_rls_guard;
GRANT EXECUTE ON FUNCTION app_private.current_shop_id() TO billing_rls_guard;
GRANT UPDATE (role, status) ON public.shop_memberships TO billing_rls_guard;

CREATE FUNCTION app_private.create_shop_staff(
  p_username text,
  p_password_hash text,
  p_display_name text,
  p_role text
)
RETURNS TABLE(user_id uuid, username text, display_name text, role text, status text, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor_id uuid := app_private.current_user_id();
  v_tenant_id uuid := app_private.current_tenant_id();
  v_shop_id uuid := app_private.current_shop_id();
  v_user_id uuid;
BEGIN
  IF v_actor_id IS NULL OR v_tenant_id IS NULL OR v_shop_id IS NULL
    OR p_username IS NULL OR lower(trim(p_username)) !~ '^[a-z0-9][a-z0-9._-]{2,31}$'
    OR p_password_hash IS NULL OR p_password_hash NOT LIKE '$argon2id$%'
    OR p_display_name IS NULL OR length(trim(p_display_name)) NOT BETWEEN 2 AND 120
    OR p_role IS NULL OR p_role NOT IN ('manager','cashier','stock_operator','accountant','viewer') THEN
    RAISE EXCEPTION 'Invalid staff account input' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.shop_memberships sm
    JOIN public.tenant_memberships tm
      ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
    JOIN public.shops sh ON sh.tenant_id = sm.tenant_id AND sh.id = sm.shop_id
    JOIN public.tenants t ON t.id = sm.tenant_id
    WHERE sm.user_id = v_actor_id
      AND sm.tenant_id = v_tenant_id
      AND sm.shop_id = v_shop_id
      AND sm.role = 'shop_owner'
      AND sm.status = 'active'
      AND tm.status = 'active'
      AND sh.status = 'active'
      AND t.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only an active shop owner may create staff accounts'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.app_users(email, username, password_hash, display_name, status)
  VALUES (NULL, lower(trim(p_username)), p_password_hash, trim(p_display_name), 'active')
  RETURNING id INTO v_user_id;

  INSERT INTO public.tenant_memberships(tenant_id, user_id, role, status)
  VALUES (v_tenant_id, v_user_id, 'member', 'active');

  INSERT INTO public.shop_memberships(tenant_id, shop_id, user_id, role, permissions, status)
  VALUES (v_tenant_id, v_shop_id, v_user_id, p_role, '{}'::jsonb, 'active');

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, sm.role, sm.status, sm.created_at
  FROM public.app_users u
  JOIN public.shop_memberships sm ON sm.user_id = u.id
  WHERE u.id = v_user_id AND sm.tenant_id = v_tenant_id AND sm.shop_id = v_shop_id;
END;
$$;

CREATE FUNCTION app_private.list_shop_staff(p_tenant_id uuid, p_shop_id uuid)
RETURNS TABLE(user_id uuid, username text, display_name text, role text, status text, created_at timestamptz)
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
      WHERE actor.user_id = v_actor_id
        AND actor.tenant_id = p_tenant_id
        AND actor.shop_id = p_shop_id
        AND actor.role IN ('shop_owner','manager')
        AND actor.status = 'active'
        AND tm.status = 'active'
        AND EXISTS (SELECT 1 FROM public.shops sh WHERE sh.tenant_id = p_tenant_id AND sh.id = p_shop_id AND sh.status = 'active')
        AND EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id AND t.status = 'active')
    ) THEN
    RAISE EXCEPTION 'Staff list access is not permitted' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, sm.role, sm.status, sm.created_at
  FROM public.shop_memberships sm
  JOIN public.app_users u ON u.id = sm.user_id
  JOIN public.tenant_memberships tm
    ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
  WHERE sm.tenant_id = p_tenant_id
    AND sm.shop_id = p_shop_id
    AND sm.role <> 'shop_owner'
    AND tm.status = 'active'
  ORDER BY lower(u.display_name), u.id;
END;
$$;

CREATE FUNCTION app_private.update_shop_staff(
  p_user_id uuid,
  p_role text,
  p_status text
)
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
  IF p_user_id IS NULL OR p_role IS NULL OR p_status IS NULL
    OR p_role NOT IN ('manager','cashier','stock_operator','accountant','viewer')
    OR p_status NOT IN ('active','suspended','removed') THEN
    RAISE EXCEPTION 'Invalid staff update input' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.shop_memberships sm
    JOIN public.tenant_memberships tm ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
    JOIN public.shops sh ON sh.tenant_id = sm.tenant_id AND sh.id = sm.shop_id
    JOIN public.tenants t ON t.id = sm.tenant_id
    WHERE sm.user_id = v_actor_id AND sm.tenant_id = v_tenant_id
      AND sm.shop_id = v_shop_id AND sm.role = 'shop_owner' AND sm.status = 'active'
      AND tm.status = 'active' AND sh.status = 'active' AND t.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only an active shop owner may update staff'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.shop_memberships sm
  SET role = p_role, status = p_status
  WHERE sm.user_id = p_user_id
    AND sm.tenant_id = v_tenant_id
    AND sm.shop_id = v_shop_id
    AND sm.role <> 'shop_owner'
  RETURNING
    sm.user_id,
    (SELECT u.username FROM public.app_users u WHERE u.id = sm.user_id),
    (SELECT u.display_name FROM public.app_users u WHERE u.id = sm.user_id),
    sm.role,
    sm.status,
    sm.created_at;
END;
$$;

CREATE FUNCTION app_private.reset_shop_staff_password(
  p_user_id uuid,
  p_password_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor_id uuid := app_private.current_user_id();
  v_tenant_id uuid := app_private.current_tenant_id();
  v_shop_id uuid := app_private.current_shop_id();
BEGIN
  IF p_user_id IS NULL OR p_password_hash IS NULL OR p_password_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid staff password reset input' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.shop_memberships sm
    JOIN public.tenant_memberships tm ON tm.tenant_id = sm.tenant_id AND tm.user_id = sm.user_id
    JOIN public.shops sh ON sh.tenant_id = sm.tenant_id AND sh.id = sm.shop_id
    JOIN public.tenants t ON t.id = sm.tenant_id
    WHERE sm.user_id = v_actor_id AND sm.tenant_id = v_tenant_id
      AND sm.shop_id = v_shop_id AND sm.role = 'shop_owner' AND sm.status = 'active'
      AND tm.status = 'active' AND sh.status = 'active' AND t.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only an active shop owner may reset staff passwords'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.app_users u
  SET password_hash = p_password_hash, updated_at = clock_timestamp()
  WHERE u.id = p_user_id
    AND EXISTS (
      SELECT 1 FROM public.shop_memberships sm
      WHERE sm.user_id = u.id AND sm.tenant_id = v_tenant_id
        AND sm.shop_id = v_shop_id AND sm.role <> 'shop_owner' AND sm.status <> 'removed'
    );
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM app_private.revoke_all_auth_sessions(p_user_id, 'password_change');
  RETURN true;
END;
$$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
ALTER FUNCTION app_private.create_shop_staff(text,text,text,text) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.list_shop_staff(uuid,uuid) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.update_shop_staff(uuid,text,text) OWNER TO billing_rls_guard;
ALTER FUNCTION app_private.reset_shop_staff_password(uuid,text) OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;

REVOKE ALL ON FUNCTION app_private.create_shop_staff(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.list_shop_staff(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.update_shop_staff(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.reset_shop_staff_password(uuid,text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app_private.create_shop_staff(text,text,text,text) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.list_shop_staff(uuid,uuid) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.update_shop_staff(uuid,text,text) TO billing_app_runtime;
GRANT EXECUTE ON FUNCTION app_private.reset_shop_staff_password(uuid,text) TO billing_app_runtime;

COMMIT;
