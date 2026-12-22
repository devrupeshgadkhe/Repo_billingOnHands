-- Payment reversal schema contract for migration 026.
BEGIN;

DO $payment_reversal_schema_test$
DECLARE
  rls_count integer;
  policy_count integer;
  fk_count integer;
  unique_count integer;
  runtime_mutation_privileges integer;
BEGIN
  SELECT count(*) INTO rls_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public'
    AND c.relname IN ('payment_reversals','payment_allocation_reversals')
    AND c.relrowsecurity AND c.relforcerowsecurity;

  IF rls_count <> 2 THEN
    RAISE EXCEPTION 'Expected forced RLS on both reversal tables; found %', rls_count;
  END IF;

  SELECT count(*) INTO policy_count
  FROM pg_policies
  WHERE schemaname='public'
    AND tablename IN ('payment_reversals','payment_allocation_reversals')
    AND policyname IN ('payment_reversals_tenant_shop_isolation','payment_allocation_reversals_tenant_shop_isolation')
    AND roles @> ARRAY['billing_app_runtime']::name[];

  IF policy_count <> 2 THEN
    RAISE EXCEPTION 'Expected tenant/shop runtime policies on both reversal tables; found %', policy_count;
  END IF;

  SELECT count(*) INTO fk_count
  FROM pg_constraint
  WHERE conrelid IN ('public.payment_reversals'::regclass,'public.payment_allocation_reversals'::regclass)
    AND contype='f' AND convalidated;

  IF fk_count <> 3 THEN
    RAISE EXCEPTION 'Expected three validated scope/source foreign keys; found %', fk_count;
  END IF;

  SELECT count(*) INTO unique_count
  FROM pg_constraint
  WHERE conrelid IN ('public.payment_reversals'::regclass,'public.payment_allocation_reversals'::regclass,'public.payment_allocations'::regclass)
    AND contype='u'
    AND conname IN ('payment_reversals_tenant_id_shop_id_idempotency_key_key',
                    'payment_allocation_reversals_tenant_id_shop_id_payment_reversal_id_payment_allocation_id_key',
                    'payment_allocations_reversal_identity_key');

  IF unique_count <> 3 THEN
    RAISE EXCEPTION 'Expected idempotency/allocation identity uniqueness constraints; found %', unique_count;
  END IF;

  SELECT count(*) INTO runtime_mutation_privileges
  FROM (VALUES
    (has_table_privilege('billing_app_runtime','public.payment_reversals','UPDATE')),
    (has_table_privilege('billing_app_runtime','public.payment_reversals','DELETE')),
    (has_table_privilege('billing_app_runtime','public.payment_allocation_reversals','UPDATE')),
    (has_table_privilege('billing_app_runtime','public.payment_allocation_reversals','DELETE'))
  ) p(has_privilege)
  WHERE has_privilege;

  IF runtime_mutation_privileges <> 0 THEN
    RAISE EXCEPTION 'Runtime role must not update/delete append-only reversal history.';
  END IF;
END;
$payment_reversal_schema_test$;

ROLLBACK;
