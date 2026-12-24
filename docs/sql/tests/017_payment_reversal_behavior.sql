-- Runtime behavior tests for database-enforced cumulative payment reversal limits.
-- Uses isolated fixtures and rolls all rows back.
BEGIN;

INSERT INTO public.tenants(id,name,slug,client_id,status)
VALUES ('a1000000-0000-0000-0000-000000000001','Reversal Test Tenant','reversal-test-tenant','REVTEST-0001','active');
INSERT INTO public.app_users(id,email,password_hash,display_name)
VALUES ('a2000000-0000-0000-0000-000000000002','reversal-test@example.test','$argon2id$fixture','Reversal Test User');
INSERT INTO public.shops(id,tenant_id,name,code,business_type)
VALUES ('a3000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000001','Reversal Test Shop','REV-TEST','general');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role,status)
VALUES ('a1000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002','member','active');
INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,permissions,status)
VALUES ('a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a2000000-0000-0000-0000-000000000002','shop_owner','{}'::jsonb,'active');
INSERT INTO public.parties(id,tenant_id,shop_id,name,party_type)
VALUES ('a4000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','Test Customer','customer');
INSERT INTO public.invoices(id,tenant_id,shop_id,invoice_number,document_type,document_date,party_id,total_amount,paid_amount,remaining_amount,status)
VALUES ('a5000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','REV-INV-1','sale',DATE '2026-12-22','a4000000-0000-0000-0000-000000000004',100.00,100.00,0.00,'paid');
INSERT INTO public.payments(id,tenant_id,shop_id,party_id,payment_date,direction,amount,payment_mode,created_by)
VALUES ('a6000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a4000000-0000-0000-0000-000000000004',DATE '2026-12-22','received',100.00,'cash','a2000000-0000-0000-0000-000000000002');
INSERT INTO public.payment_allocations(id,tenant_id,shop_id,payment_id,invoice_id,allocated_amount)
VALUES ('a7000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000006','a5000000-0000-0000-0000-000000000005',100.00);
INSERT INTO public.invoices(id,tenant_id,shop_id,invoice_number,document_type,document_date,party_id,total_amount,paid_amount,remaining_amount,status)
VALUES ('aa000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','REV-INV-2','sale',DATE '2026-12-22','a4000000-0000-0000-0000-000000000004',50.00,50.00,0.00,'paid');
INSERT INTO public.payments(id,tenant_id,shop_id,party_id,payment_date,direction,amount,payment_mode,created_by)
VALUES ('ab000000-0000-0000-0000-00000000000b','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a4000000-0000-0000-0000-000000000004',DATE '2026-12-22','received',50.00,'cash','a2000000-0000-0000-0000-000000000002');
INSERT INTO public.payment_allocations(id,tenant_id,shop_id,payment_id,invoice_id,allocated_amount)
VALUES ('ac000000-0000-0000-0000-00000000000c','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','ab000000-0000-0000-0000-00000000000b','aa000000-0000-0000-0000-00000000000a',50.00);

DO $payment_reversal_behavior_test$
DECLARE
  first_reversal uuid := 'a8000000-0000-0000-0000-000000000008';
  second_reversal uuid := 'a9000000-0000-0000-0000-000000000009';
BEGIN
  INSERT INTO public.payment_reversals(id,tenant_id,shop_id,payment_id,reversal_date,amount,reason,idempotency_key,actor_user_id)
  VALUES(first_reversal,'a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000006',DATE '2026-12-22',60.00,'First partial reversal','reversal-test-key-001','a2000000-0000-0000-0000-000000000002');

  INSERT INTO public.payment_allocation_reversals(tenant_id,shop_id,payment_reversal_id,payment_id,payment_allocation_id,invoice_id,allocated_amount)
  VALUES('a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',first_reversal,'a6000000-0000-0000-0000-000000000006','a7000000-0000-0000-0000-000000000007','a5000000-0000-0000-0000-000000000005',60.00);

  BEGIN
    INSERT INTO public.payment_reversals(id,tenant_id,shop_id,payment_id,reversal_date,amount,reason,idempotency_key,actor_user_id)
    VALUES(second_reversal,'a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000006',DATE '2026-12-22',40.01,'Over payment reversal','reversal-test-key-002','a2000000-0000-0000-0000-000000000002');
    RAISE EXCEPTION 'Expected cumulative payment over-reversal to be rejected.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  INSERT INTO public.payment_reversals(id,tenant_id,shop_id,payment_id,reversal_date,amount,reason,idempotency_key,actor_user_id)
  VALUES(second_reversal,'a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000006',DATE '2026-12-22',40.00,'Second partial reversal','reversal-test-key-003','a2000000-0000-0000-0000-000000000002');

  BEGIN
    INSERT INTO public.payment_allocation_reversals(tenant_id,shop_id,payment_reversal_id,payment_id,payment_allocation_id,invoice_id,allocated_amount)
    VALUES('a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',second_reversal,'a6000000-0000-0000-0000-000000000006','a7000000-0000-0000-0000-000000000007','a5000000-0000-0000-0000-000000000005',40.01);
    RAISE EXCEPTION 'Expected cumulative allocation over-reversal to be rejected.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- The exact remaining allocation/header boundary is valid and must be accepted.
  INSERT INTO public.payment_allocation_reversals(tenant_id,shop_id,payment_reversal_id,payment_id,payment_allocation_id,invoice_id,allocated_amount)
  VALUES('a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',second_reversal,'a6000000-0000-0000-0000-000000000006','a7000000-0000-0000-0000-000000000007','a5000000-0000-0000-0000-000000000005',40.00);

  -- Header cap must be enforced independently of the source allocation balance.
  INSERT INTO public.payment_reversals(id,tenant_id,shop_id,payment_id,reversal_date,amount,reason,idempotency_key,actor_user_id)
  VALUES('ad000000-0000-0000-0000-00000000000d','a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','ab000000-0000-0000-0000-00000000000b',DATE '2026-12-22',10.00,'Header allocation cap','reversal-test-key-004','a2000000-0000-0000-0000-000000000002');
  BEGIN
    INSERT INTO public.payment_allocation_reversals(tenant_id,shop_id,payment_reversal_id,payment_id,payment_allocation_id,invoice_id,allocated_amount)
    VALUES('a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','ad000000-0000-0000-0000-00000000000d','ab000000-0000-0000-0000-00000000000b','ac000000-0000-0000-0000-00000000000c','aa000000-0000-0000-0000-00000000000a',10.01);
    RAISE EXCEPTION 'Expected allocation amount above reversal header to be rejected.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  IF (SELECT COALESCE(sum(allocated_amount),0) FROM public.payment_allocation_reversals
      WHERE tenant_id='a1000000-0000-0000-0000-000000000001'
        AND shop_id='a3000000-0000-0000-0000-000000000003'
        AND payment_allocation_id='a7000000-0000-0000-0000-000000000007') <> 100.00 THEN
    RAISE EXCEPTION 'Exact allocation reversal boundary did not conserve the original allocation amount.';
  END IF;
END;
$payment_reversal_behavior_test$;

ROLLBACK;
