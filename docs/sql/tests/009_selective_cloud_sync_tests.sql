-- Selective Cloud Sync & Subscription Entitlement Verification Tests (PostgreSQL 15+)
-- Run against a disposable database after 001..016.
BEGIN;

DO $sync_rls$
DECLARE
  v_local_tenant uuid := '91000000-0000-0000-0000-000000000001';
  v_remote_tenant uuid := '92000000-0000-0000-0000-000000000002';
  v_local_shop uuid := '93000000-0000-0000-0000-000000000003';
  v_remote_shop uuid := '94000000-0000-0000-0000-000000000004';
  v_user_id uuid := '95000000-0000-0000-0000-000000000005';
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
END $sync_rls$;

-- Seed one watermark per tenant, then verify the actual runtime RLS policy.
INSERT INTO public.sync_shop_watermarks(tenant_id, shop_id, next_seq)
VALUES
  ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003',4),
  ('92000000-0000-0000-0000-000000000002','94000000-0000-0000-0000-000000000004',9);

-- Seed one row in every sync table governed by the shared forced-RLS policy.
INSERT INTO public.client_sync_devices(tenant_id, shop_id, client_id, device_id, device_name, platform)
VALUES
  ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003','CLIENT-LOCAL-001','DEV-LOCAL-RLS','Local Device','desktop'),
  ('92000000-0000-0000-0000-000000000002','94000000-0000-0000-0000-000000000004','CLIENT-REMOTE-001','DEV-REMOTE-RLS','Remote Device','desktop');

INSERT INTO public.sync_inbox(tenant_id, shop_id, client_id, device_id, mutation_id, entity_type, entity_id, operation, payload_hash, status)
VALUES
  ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003','CLIENT-LOCAL-001','DEV-LOCAL-RLS','mutation-local-rls-0001','item','local-item','upsert',repeat('a',64),'applied'),
  ('92000000-0000-0000-0000-000000000002','94000000-0000-0000-0000-000000000004','CLIENT-REMOTE-001','DEV-REMOTE-RLS','mutation-remote-rls-0001','item','remote-item','upsert',repeat('b',64),'applied');

INSERT INTO public.sync_change_log(tenant_id, shop_id, sync_seq, entity_type, entity_id, operation, payload)
VALUES
  ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003',1,'item','local-item','upsert','{"sku":"LOCAL-ONLY"}'::jsonb),
  ('92000000-0000-0000-0000-000000000002','94000000-0000-0000-0000-000000000004',1,'item','remote-item','upsert','{"sku":"REMOTE-ONLY"}'::jsonb);

INSERT INTO public.shop_sync_snapshots(tenant_id, shop_id, client_id, device_id, source_checksum, payload, sync_seq_at_snapshot)
VALUES
  ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003','CLIENT-LOCAL-001','DEV-LOCAL-RLS',repeat('c',64),'{}'::jsonb,1),
  ('92000000-0000-0000-0000-000000000002','94000000-0000-0000-0000-000000000004','CLIENT-REMOTE-001','DEV-REMOTE-RLS',repeat('d',64),'{}'::jsonb,1);

SET LOCAL ROLE billing_app_runtime;
SELECT set_config('app.user_id','95000000-0000-0000-0000-000000000005',true);
SELECT set_config('app.tenant_id','92000000-0000-0000-0000-000000000002',true);
SELECT set_config('app.shop_id','94000000-0000-0000-0000-000000000004',true);

DO $sync_rls$
DECLARE
  visible_rows integer;
  table_name text;
BEGIN
  SELECT count(*) INTO visible_rows FROM public.sync_shop_watermarks;
  IF visible_rows <> 1 THEN
    RAISE EXCEPTION 'Remote shop must see exactly its own sync watermark, got %', visible_rows;
  END IF;

  PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
  SELECT count(*) INTO visible_rows FROM public.sync_shop_watermarks;
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Cross-shop sync watermark became visible, got % rows', visible_rows;
  END IF;

  PERFORM set_config('app.tenant_id','91000000-0000-0000-0000-000000000001',true);
  PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
  SELECT count(*) INTO visible_rows FROM public.sync_shop_watermarks;
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Local-only tenant must not see cloud sync watermarks, got % rows', visible_rows;
  END IF;

  BEGIN
    INSERT INTO public.sync_shop_watermarks(tenant_id, shop_id, next_seq)
    VALUES ('91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000003',5);
    RAISE EXCEPTION 'Local-only tenant unexpectedly inserted a cloud sync watermark';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- All sync tables must expose exactly the active remote shop's row only.
  PERFORM set_config('app.tenant_id','92000000-0000-0000-0000-000000000002',true);
  PERFORM set_config('app.shop_id','94000000-0000-0000-0000-000000000004',true);
  FOREACH table_name IN ARRAY ARRAY[
    'client_sync_devices',
    'sync_shop_watermarks',
    'sync_inbox',
    'sync_change_log',
    'shop_sync_snapshots'
  ]
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO visible_rows;
    IF visible_rows <> 1 THEN
      RAISE EXCEPTION 'Remote shop must see exactly one own row in %, got %', table_name, visible_rows;
    END IF;

    PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
    EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO visible_rows;
    IF visible_rows <> 0 THEN
      RAISE EXCEPTION 'Cross-shop rows leaked from %, got %', table_name, visible_rows;
    END IF;

    PERFORM set_config('app.tenant_id','91000000-0000-0000-0000-000000000001',true);
    PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
    EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO visible_rows;
    IF visible_rows <> 0 THEN
      RAISE EXCEPTION 'Local-only tenant unexpectedly saw rows in %, got %', table_name, visible_rows;
    END IF;

    PERFORM set_config('app.tenant_id','92000000-0000-0000-0000-000000000002',true);
    PERFORM set_config('app.shop_id','94000000-0000-0000-0000-000000000004',true);
  END LOOP;

  -- Snapshot retrieval must expose the exact shop-scoped immutable snapshot metadata.
  SELECT count(*) INTO visible_rows
  FROM public.shop_sync_snapshots
  WHERE source_checksum = repeat('d', 64)
    AND sync_seq_at_snapshot = 1
    AND payload = '{}'::jsonb;
  IF visible_rows <> 1 THEN
    RAISE EXCEPTION 'Remote shop must read exactly its own verified snapshot metadata, got % rows', visible_rows;
  END IF;

  -- Entity-specific inbound review metadata and payload remain tenant/shop isolated.
  SELECT count(*) INTO visible_rows
  FROM public.sync_change_log
  WHERE entity_type = 'item'
    AND entity_id = 'remote-item'
    AND operation = 'upsert'
    AND payload = '{"sku":"REMOTE-ONLY"}'::jsonb;
  IF visible_rows <> 1 THEN
    RAISE EXCEPTION 'Remote shop must read exactly its own item delta metadata and payload, got %', visible_rows;
  END IF;

  PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
  SELECT count(*) INTO visible_rows
  FROM public.sync_change_log
  WHERE entity_type = 'item' AND entity_id = 'remote-item';
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Cross-shop item delta metadata or payload leaked, got % rows', visible_rows;
  END IF;

  PERFORM set_config('app.tenant_id','91000000-0000-0000-0000-000000000001',true);
  SELECT count(*) INTO visible_rows
  FROM public.sync_change_log
  WHERE entity_type = 'item' AND entity_id = 'local-item';
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Local-only tenant unexpectedly read item delta metadata or payload, got % rows', visible_rows;
  END IF;
  PERFORM set_config('app.tenant_id','92000000-0000-0000-0000-000000000002',true);
  PERFORM set_config('app.shop_id','94000000-0000-0000-0000-000000000004',true);

  -- Pull acknowledgements may advance only the active remote device cursor.
  UPDATE public.client_sync_devices
  SET last_pulled_seq = 7
  WHERE tenant_id = '92000000-0000-0000-0000-000000000002'
    AND shop_id = '94000000-0000-0000-0000-000000000004'
    AND device_id = 'DEV-REMOTE-RLS';
  GET DIAGNOSTICS visible_rows = ROW_COUNT;
  IF visible_rows <> 1 THEN
    RAISE EXCEPTION 'Active remote device must be able to persist its pull cursor, updated % rows', visible_rows;
  END IF;

  PERFORM set_config('app.tenant_id','91000000-0000-0000-0000-000000000001',true);
  PERFORM set_config('app.shop_id','93000000-0000-0000-0000-000000000003',true);
  UPDATE public.client_sync_devices
  SET last_pulled_seq = 8
  WHERE tenant_id = '91000000-0000-0000-0000-000000000001'
    AND shop_id = '93000000-0000-0000-0000-000000000003'
    AND device_id = 'DEV-LOCAL-RLS';
  GET DIAGNOSTICS visible_rows = ROW_COUNT;
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Local-only device must not advance a cloud pull cursor, updated % rows', visible_rows;
  END IF;
END $sync_rls$;

RESET ROLE;
ROLLBACK;
