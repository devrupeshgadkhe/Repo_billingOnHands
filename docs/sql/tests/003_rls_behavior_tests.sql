-- RLS behavior tests. Run after migrations 001–018 on disposable PostgreSQL.
-- Fixtures are isolated and synthetic. Assertions run as billing_app_runtime.
\set ON_ERROR_STOP on

DO $$
DECLARE
  expected text[] := ARRAY[
    'tenants','app_users','tenant_memberships','shops','shop_memberships','shop_install_metadata',
    'business_profiles','shop_settings','parties','items','item_barcodes',
    'item_batches','godowns','stock_balances','stock_movements','invoices',
    'invoice_lines','invoice_charges','payments','payment_allocations','payment_reversals','payment_allocation_reversals',
    'misc_transactions','restaurant_tables','restaurant_orders',
    'restaurant_order_lines','service_jobs','service_job_lines','service_warranty_claims','liquor_item_profiles','liquor_rate_cards',
    'liquor_rate_card_lines','liquor_purchase_receipts','liquor_purchase_lines',
    'liquor_purchase_charges','liquor_counter_sales','liquor_counter_sale_lines',
    'liquor_daily_closings','liquor_daily_closing_lines','audit_logs',
    'idempotency_keys','party_ledger_entries','loyalty_ledger_entries',
    'offer_schemes','invoice_applied_offers','quotations','quotation_lines',
    'quotation_charges','delivery_challans','challan_lines','challan_charges',
    'stock_transfers','stock_transfer_lines','restaurant_order_charges',
    'document_number_sequences','migration_record_mappings','migration_runs',
    'app_sessions','app_password_reset_tokens',
    'tenant_subscriptions','client_sync_devices','sync_shop_watermarks','sync_inbox',
    'sync_change_log','shop_sync_snapshots','liquor_wholesale_sales',
    'liquor_wholesale_sale_lines','liquor_rate_overrides','liquor_returns',
    'liquor_payments','kitchen_stock_issues','platform_admins',
    'developer_enrollments_registry','developer_issued_licenses'
  ];
  missing text[];
  unclassified text[];
BEGIN
  SELECT array_agg(x) INTO missing
  FROM unnest(expected) x
  LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || x)
  WHERE c.oid IS NULL OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'RLS missing or not forced for tables: %', missing;
  END IF;

  SELECT array_agg(c.relname) INTO unclassified
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND NOT (c.relname = ANY(expected));
  IF unclassified IS NOT NULL THEN
    RAISE EXCEPTION 'Public tables missing from the explicit RLS inventory: %', unclassified;
  END IF;

  IF (SELECT count(*) FROM unnest(expected)) <> cardinality(expected) THEN
    RAISE EXCEPTION 'Duplicate table in RLS inventory';
  END IF;

  IF (SELECT rolsuper OR rolbypassrls OR rolcanlogin
      FROM pg_roles WHERE rolname = 'billing_app_runtime') THEN
    RAISE EXCEPTION 'Runtime role must be NOLOGIN, non-superuser and NOBYPASSRLS in this test draft';
  END IF;
  IF NOT (SELECT rolbypassrls AND NOT rolcanlogin
          FROM pg_roles WHERE rolname = 'billing_rls_guard') THEN
    RAISE EXCEPTION 'Guard role must be NOLOGIN and BYPASSRLS';
  END IF;
  IF pg_has_role('billing_app_runtime','billing_rls_guard','MEMBER')
     OR pg_has_role('billing_app_runtime','billing_migration_owner','MEMBER') THEN
    RAISE EXCEPTION 'Runtime role has privileged role membership';
  END IF;

  IF (SELECT r.rolname
      FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
      WHERE p.oid = 'app_private.has_active_shop_membership(uuid,uuid)'::regprocedure)
      <> 'billing_rls_guard' THEN
    RAISE EXCEPTION 'Membership helper must be owned by billing_rls_guard';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname = 'app_private'
      AND p.prosecdef
      AND r.rolname <> 'billing_rls_guard'
  ) THEN
    RAISE EXCEPTION 'Every SECURITY DEFINER function in app_private must be owned by billing_rls_guard';
  END IF;

  IF has_table_privilege('billing_app_runtime','public.app_users','SELECT')
     OR has_table_privilege('billing_app_runtime','public.app_password_reset_tokens','SELECT')
     OR has_table_privilege('billing_app_runtime','public.shop_memberships','INSERT')
     OR has_table_privilege('billing_app_runtime','public.tenant_memberships','UPDATE') THEN
    RAISE EXCEPTION 'Runtime role has a forbidden direct privilege';
  END IF;
END $$;

-- Seed two tenants, three shops, three users, and two shop memberships.
INSERT INTO public.tenants(id,name,slug,client_id,status) VALUES
 ('10000000-0000-0000-0000-000000000001','Tenant A','tenant-a','CL-RLS-TENANT-A','active'),
 ('20000000-0000-0000-0000-000000000002','Tenant B','tenant-b','CL-RLS-TENANT-B','active');

INSERT INTO public.app_users(id,email,password_hash,display_name) VALUES
 ('a0000000-0000-0000-0000-000000000001','a@example.test','$argon2id$fixture','User A'),
 ('b0000000-0000-0000-0000-000000000002','b@example.test','$argon2id$fixture','User B'),
 ('c0000000-0000-0000-0000-000000000003','c@example.test','$argon2id$fixture','User C'),
 ('d0000000-0000-0000-0000-000000000004','d@example.test','$argon2id$fixture','User D'),
 ('e0000000-0000-0000-0000-000000000005','e@example.test','$argon2id$fixture','User E'),
 ('f0000000-0000-0000-0000-000000000006','f@example.test','$argon2id$fixture','User F');

INSERT INTO public.tenant_memberships(id,tenant_id,user_id,role,status) VALUES
 ('a1000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','owner','active'),
 ('b1000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002','member','active'),
 ('c1000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000003','owner','active'),
 ('d1000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000004','member','active'),
 ('e1000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000005','member','suspended'),
 ('f1000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000006','member','active');

INSERT INTO public.shops(id,tenant_id,name,code,business_type) VALUES
 ('a2000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Shop A','A','general'),
 ('b2000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Shop B','B','general'),
 ('c2000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','Shop C','C','wine_shop'),
 ('d2000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Inactive Shop','D','general');
UPDATE public.shops SET status='inactive' WHERE id='d2000000-0000-0000-0000-000000000004';

INSERT INTO public.shop_memberships(id,tenant_id,shop_id,user_id,role,status) VALUES
 ('a3000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','shop_owner','active'),
 ('b3000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','manager','active'),
 ('c3000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','c2000000-0000-0000-0000-000000000003','c0000000-0000-0000-0000-000000000003','shop_owner','active'),
 ('d3000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-000000000004','manager','active'),
 ('e3000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000005','manager','active'),
 ('f3000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000006','manager','suspended');

INSERT INTO public.parties(id,tenant_id,shop_id,name,party_type) VALUES
 ('a4000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','Party A','customer'),
 ('b4000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000002','Party B','customer'),
 ('c4000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','c2000000-0000-0000-0000-000000000003','Party C','customer');

SET ROLE billing_app_runtime;

-- Valid user/tenant/shop context sees only Shop A.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
INSERT INTO public.shop_install_metadata(tenant_id, shop_id, setup_status)
VALUES ('10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','in_progress');
DO $rls_test$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.parties;
  IF n <> 1 THEN RAISE EXCEPTION 'User A expected one Shop A party, got %', n; END IF;
  SELECT count(*) INTO n FROM public.shops;
  IF n <> 3 THEN RAISE EXCEPTION 'Active tenant member should see tenant shop metadata, got %', n; END IF;
  SELECT count(*) INTO n FROM public.shop_memberships;
  IF n <> 1 THEN RAISE EXCEPTION 'User A should see only own selected shop membership, got %', n; END IF;
  SELECT count(*) INTO n FROM public.shop_install_metadata;
  IF n <> 1 THEN RAISE EXCEPTION 'User A should read selected shop setup metadata, got %', n; END IF;
  IF has_table_privilege('billing_app_runtime','public.app_users','SELECT') THEN
    RAISE EXCEPTION 'Runtime unexpectedly has direct app_users access';
  END IF;
END $rls_test$;
COMMIT;

-- Same tenant but a shop without User A membership must be invisible.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','b2000000-0000-0000-0000-000000000002',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Cross-shop rows were visible';
  END IF;
END $$;
COMMIT;


-- Tenant membership alone is insufficient for shop data. Suspended tenant
-- membership, suspended shop membership and inactive shop all fail closed.
BEGIN;
SELECT set_config('app.user_id','d0000000-0000-0000-0000-000000000004',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Tenant member without shop membership accessed shop rows';
  END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('app.user_id','e0000000-0000-0000-0000-000000000005',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Suspended tenant membership accessed shop rows';
  END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('app.user_id','f0000000-0000-0000-0000-000000000006',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Suspended shop membership accessed shop rows';
  END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('app.user_id','d0000000-0000-0000-0000-000000000004',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','d2000000-0000-0000-0000-000000000004',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Inactive shop was accessible';
  END IF;
END $$;
COMMIT;

-- Cross-tenant context and malformed/missing context fail closed.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','20000000-0000-0000-0000-000000000002',true);
SELECT set_config('app.shop_id','c2000000-0000-0000-0000-000000000003',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant rows were visible';
  END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('app.user_id','not-a-uuid',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Malformed user context did not fail closed';
  END IF;
END $$;
COMMIT;

-- Valid scoped insert succeeds; cross-scope insert/update are rejected.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
INSERT INTO public.parties(id,tenant_id,shop_id,name,party_type)
VALUES ('a4000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','Scoped insert','customer');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.parties(id,tenant_id,shop_id,name,party_type)
    VALUES ('a4000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000002','c2000000-0000-0000-0000-000000000003','Cross tenant insert','customer');
    RAISE EXCEPTION 'Cross-tenant INSERT unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.parties
    SET tenant_id='20000000-0000-0000-0000-000000000002',
        shop_id='c2000000-0000-0000-0000-000000000003'
    WHERE id='a4000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'Cross-tenant UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
COMMIT;

-- Transaction-local settings must not leak through a reused connection.
BEGIN;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.parties) <> 0 THEN
    RAISE EXCEPTION 'Context leaked into a transaction without SET LOCAL';
  END IF;
END $$;
COMMIT;

-- A transaction with no context cannot write shop data.
BEGIN;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.parties(id,tenant_id,shop_id,name,party_type)
    VALUES ('a4000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','No context','customer');
    RAISE EXCEPTION 'Unscoped INSERT unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
COMMIT;

-- Session rows are limited to the authenticated user and store only digests.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
INSERT INTO public.app_sessions(id,user_id,token_hash,idle_expires_at,absolute_expires_at)
VALUES ('a5000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001',decode(repeat('a',64),'hex'),now()+interval '1 hour',now()+interval '2 hours');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.app_sessions) <> 1 THEN
    RAISE EXCEPTION 'User cannot read own session';
  END IF;
  BEGIN
    INSERT INTO public.app_sessions(id,user_id,token_hash,idle_expires_at,absolute_expires_at)
    VALUES ('b5000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002',decode(repeat('b',64),'hex'),now()+interval '1 hour',now()+interval '2 hours');
    RAISE EXCEPTION 'Cross-user session INSERT unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
COMMIT;

-- Audit logs are append-only and scoped.
BEGIN;
SELECT set_config('app.user_id','a0000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.tenant_id','10000000-0000-0000-0000-000000000001',true);
SELECT set_config('app.shop_id','a2000000-0000-0000-0000-000000000001',true);
INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type)
VALUES ('10000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','test','rls_test');
DO $$
BEGIN
  BEGIN
    UPDATE public.audit_logs SET action='tampered' WHERE action='test';
    RAISE EXCEPTION 'Audit UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.audit_logs WHERE action='test';
    RAISE EXCEPTION 'Audit DELETE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
COMMIT;

RESET ROLE;

-- Keep this inventory synchronized with every public table created by migrations 001-017.
