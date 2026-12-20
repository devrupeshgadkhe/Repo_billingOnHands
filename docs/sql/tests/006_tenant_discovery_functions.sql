-- Verify tenant/shop discovery is tied to transaction-local authenticated user context.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO public.app_users(id, email, password_hash, display_name, status)
VALUES
 ('a1000000-0000-4000-8000-000000000001','ctx-a@example.test','$argon2id$test','Context A','active'),
 ('b1000000-0000-4000-8000-000000000002','ctx-b@example.test','$argon2id$test','Context B','active');

INSERT INTO public.tenants(id,name,slug,client_id,status) VALUES
 ('a2000000-0000-4000-8000-000000000001','Tenant A','tenant-a-ctx','CL-CTX-TENANT-A','active'),
 ('b2000000-0000-4000-8000-000000000002','Tenant B','tenant-b-ctx','CL-CTX-TENANT-B','active');

INSERT INTO public.tenant_memberships(tenant_id,user_id,role,status) VALUES
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','owner','active'),
 ('b2000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002','owner','active');

INSERT INTO public.shops(id,tenant_id,name,code,business_type,status) VALUES
 ('a3000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','Shop A','A','general','active'),
 ('b3000000-0000-4000-8000-000000000002','b2000000-0000-4000-8000-000000000002','Shop B','B','restaurant','active');

INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status) VALUES
 ('a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','shop_owner','active'),
 ('b2000000-0000-4000-8000-000000000002','b3000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002','shop_owner','active');

SET LOCAL ROLE billing_app_runtime;
SELECT set_config('app.user_id','a1000000-0000-4000-8000-000000000001',true);

DO $$
DECLARE tenant_count integer; shop_count integer; leaked_count integer;
BEGIN
  SELECT count(*) INTO tenant_count FROM app_private.list_my_tenants();
  SELECT count(*) INTO shop_count FROM app_private.list_my_shops('a2000000-0000-4000-8000-000000000001');
  SELECT count(*) INTO leaked_count FROM app_private.list_my_shops('b2000000-0000-4000-8000-000000000002');
  IF tenant_count <> 1 OR shop_count <> 1 OR leaked_count <> 0 THEN
    RAISE EXCEPTION 'Tenant/shop discovery isolation failed: tenants %, own shops %, foreign shops %',
      tenant_count, shop_count, leaked_count;
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
