-- Cloud staff management: owner-only provisioning, safe listing and session revocation.
BEGIN;

DO $staff_fixtures$
DECLARE
  v_owner uuid := gen_random_uuid();
  v_tenant uuid := gen_random_uuid();
  v_shop uuid := gen_random_uuid();
  v_second_shop uuid := gen_random_uuid();
  v_foreign_tenant uuid := gen_random_uuid();
  v_foreign_shop uuid := gen_random_uuid();
  v_foreign_user uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.app_users(id,email,username,password_hash,display_name,status)
  VALUES (v_owner,NULL,'staff.owner.fixture','$argon2id$owner-fixture','Staff Owner','active');
  INSERT INTO public.tenants(id,name,slug,client_id,status)
  VALUES (v_tenant,'Staff Test Tenant','staff-test-'||replace(v_tenant::text,'-',''),'STAFF-'||substr(replace(v_tenant::text,'-',''),1,8),'active');
  INSERT INTO public.shops(id,tenant_id,name,code,business_type,status)
  VALUES (v_shop,v_tenant,'Staff Test Shop','STAFF-01','general','active');
  INSERT INTO public.shops(id,tenant_id,name,code,business_type,status)
  VALUES (v_second_shop,v_tenant,'Staff Second Shop','STAFF-02','general','active');
  INSERT INTO public.tenants(id,name,slug,client_id,status)
  VALUES (v_foreign_tenant,'Foreign Staff Tenant','foreign-staff-'||replace(v_foreign_tenant::text,'-',''),'FSTAFF-'||substr(replace(v_foreign_tenant::text,'-',''),1,8),'active');
  INSERT INTO public.shops(id,tenant_id,name,code,business_type,status)
  VALUES (v_foreign_shop,v_foreign_tenant,'Foreign Staff Shop','FSTAFF-01','general','active');
  INSERT INTO public.app_users(id,email,username,password_hash,display_name,status)
  VALUES (v_foreign_user,NULL,'foreign.staff.fixture','$argon2id$foreign-fixture','Foreign Staff','active');
  INSERT INTO public.tenant_memberships(tenant_id,user_id,role,status)
  VALUES (v_foreign_tenant,v_foreign_user,'member','active');
  INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status)
  VALUES (v_foreign_tenant,v_foreign_shop,v_foreign_user,'cashier','active');
  INSERT INTO public.tenant_memberships(tenant_id,user_id,role,status)
  VALUES (v_tenant,v_owner,'owner','active');
  INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status)
  VALUES (v_tenant,v_shop,v_owner,'shop_owner','active');
  INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status)
  VALUES (v_tenant,v_second_shop,v_owner,'shop_owner','active');
  PERFORM set_config('test.staff.owner_id',v_owner::text,true);
  PERFORM set_config('test.staff.tenant_id',v_tenant::text,true);
  PERFORM set_config('test.staff.shop_id',v_shop::text,true);
  PERFORM set_config('test.staff.second_shop_id',v_second_shop::text,true);
  PERFORM set_config('test.staff.foreign_user_id',v_foreign_user::text,true);
END
$staff_fixtures$;

SET ROLE billing_app_runtime;

DO $staff_test$
DECLARE
  v_owner uuid := current_setting('test.staff.owner_id')::uuid;
  v_tenant uuid := current_setting('test.staff.tenant_id')::uuid;
  v_shop uuid := current_setting('test.staff.shop_id')::uuid;
  v_second_shop uuid := current_setting('test.staff.second_shop_id')::uuid;
  v_foreign_user uuid := current_setting('test.staff.foreign_user_id')::uuid;
  v_staff record;
  v_count integer;
BEGIN
  PERFORM set_config('app.user_id',v_owner::text,true);
  PERFORM set_config('app.tenant_id',v_tenant::text,true);
  PERFORM set_config('app.shop_id',v_shop::text,true);

  SELECT * INTO v_staff
  FROM app_private.create_shop_staff('cashier.fixture','$argon2id$fixture','Cashier Fixture','cashier');
  IF v_staff.user_id IS NULL OR v_staff.username <> 'cashier.fixture'
    OR v_staff.role <> 'cashier' OR v_staff.status <> 'active' THEN
    RAISE EXCEPTION 'Staff creation returned an unexpected result';
  END IF;

  SELECT count(*) INTO v_count
  FROM app_private.list_shop_staff(v_tenant,v_shop)
  WHERE user_id = v_staff.user_id AND role = 'cashier';
  IF v_count <> 1 THEN RAISE EXCEPTION 'Created staff account was not listed'; END IF;

  -- The same employee can be assigned to another shop in this tenant with a different role.
  PERFORM set_config('app.shop_id',v_second_shop::text,true);
  SELECT count(*) INTO v_count
  FROM app_private.list_assignable_shop_staff(v_tenant,v_second_shop)
  WHERE user_id = v_staff.user_id AND assigned_shop_count = 1;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Existing staff was not available for second-shop assignment'; END IF;

  PERFORM * FROM app_private.assign_existing_shop_staff(v_staff.user_id,'viewer');
  SELECT count(*) INTO v_count
  FROM app_private.list_shop_staff(v_tenant,v_second_shop)
  WHERE user_id = v_staff.user_id AND role = 'viewer' AND status = 'active';
  IF v_count <> 1 THEN RAISE EXCEPTION 'Second-shop staff assignment failed'; END IF;

  -- An account from another tenant cannot be attached by guessing its user ID.
  BEGIN
    PERFORM * FROM app_private.assign_existing_shop_staff(v_foreign_user,'cashier');
    RAISE EXCEPTION 'Cross-tenant employee assignment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('app.shop_id',v_shop::text,true);
  SELECT * INTO v_staff
  FROM app_private.update_shop_staff(v_staff.user_id,'accountant','suspended');
  IF v_staff.role <> 'accountant' OR v_staff.status <> 'suspended' THEN
    RAISE EXCEPTION 'Staff role/status update failed';
  END IF;

  IF NOT app_private.reset_shop_staff_password(v_staff.user_id,'$argon2id$new-fixture') THEN
    RAISE EXCEPTION 'Staff password reset failed';
  END IF;

  -- A cashier cannot provision additional staff, even when calling the function directly.
  PERFORM set_config('app.user_id',v_staff.user_id::text,true);
  BEGIN
    PERFORM * FROM app_private.create_shop_staff('blocked.fixture','$argon2id$fixture','Blocked Fixture','cashier');
    RAISE EXCEPTION 'Non-owner was allowed to create staff';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$staff_test$;

RESET ROLE;
ROLLBACK;
