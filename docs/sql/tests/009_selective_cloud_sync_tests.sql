-- Selective Cloud Sync & Subscription Entitlement Verification Tests (PostgreSQL 15+)
-- Run against a disposable database after 001..016.
BEGIN;

DO $$
DECLARE
  v_local_tenant uuid := gen_random_uuid();
  v_remote_tenant uuid := gen_random_uuid();
  v_local_shop uuid := gen_random_uuid();
  v_remote_shop uuid := gen_random_uuid();
  v_user_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.app_users(id, email, password_hash, display_name, status)
  VALUES (v_user_id, 'sync-test@example.test', '$argon2id$v=19$m=19456,t=2,p=1$fake$fake', 'Sync Tester', 'active');

  INSERT INTO public.tenants(id, name, slug, client_id, status)
  VALUES
    (v_local_tenant, 'Local Only Store', 'local-only-store', 'CLIENT-LOCAL-001', 'active'),
    (v_remote_tenant, 'Remote Cloud Store', 'remote-cloud-store', 'CLIENT-REMOTE-001', 'active');

  INSERT INTO public.tenant_memberships(tenant_id, user_id, role, status)
  VALUES
    (v_local_tenant, v_user_id, 'owner', 'active'),
    (v_remote_tenant, v_user_id, 'owner', 'active');

  INSERT INTO public.shops(id, tenant_id, name, code, business_type, status)
  VALUES
    (v_local_shop, v_local_tenant, 'Local Shop', 'MAIN', 'kirana', 'active'),
    (v_remote_shop, v_remote_tenant, 'Remote Shop', 'MAIN', 'liquor_shop', 'active');

  INSERT INTO public.shop_memberships(tenant_id, shop_id, user_id, role, status)
  VALUES
    (v_local_tenant, v_local_shop, v_user_id, 'shop_owner', 'active'),
    (v_remote_tenant, v_remote_shop, v_user_id, 'shop_owner', 'active');

  -- Only v_remote_tenant gets an active remote subscription; v_local_tenant stays local-only
  INSERT INTO public.tenant_subscriptions(tenant_id, client_id, plan_tier, cloud_sync_enabled, status, started_at)
  VALUES
    (v_local_tenant, 'CLIENT-LOCAL-001', 'local', false, 'inactive', NULL),
    (v_remote_tenant, 'CLIENT-REMOTE-001', 'remote', true, 'active', clock_timestamp());

  IF app_private.has_active_remote_subscription(v_local_tenant) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Local-only tenant must NEVER pass has_active_remote_subscription';
  END IF;

  IF app_private.has_active_remote_subscription(v_remote_tenant) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Active remote subscriber must pass has_active_remote_subscription';
  END IF;
END $$;

ROLLBACK;
