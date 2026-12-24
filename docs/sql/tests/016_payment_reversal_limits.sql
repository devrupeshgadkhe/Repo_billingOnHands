-- Migration 027 trigger/security contract for cumulative reversal limits.
BEGIN;
DO $payment_reversal_limits_test$
DECLARE
  trigger_count integer;
  function_owner text;
  function_is_definer boolean;
  function_config text[];
  public_execute boolean;
  runtime_execute boolean;
BEGIN
  SELECT count(*) INTO trigger_count
    FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public'
     AND c.relname IN ('payment_reversals','payment_allocation_reversals')
     AND NOT t.tgisinternal
     AND t.tgname IN ('payment_reversals_cumulative_limit','payment_allocation_reversals_cumulative_limit')
     AND t.tgfoid='app_private.enforce_payment_reversal_limits()'::regprocedure;
  IF trigger_count <> 2 THEN
    RAISE EXCEPTION 'Expected both cumulative reversal limit triggers; found %', trigger_count;
  END IF;

  SELECT r.rolname,p.prosecdef,p.proconfig
    INTO function_owner,function_is_definer,function_config
    FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
   WHERE p.oid='app_private.enforce_payment_reversal_limits()'::regprocedure;
  IF function_owner <> 'billing_rls_guard' OR function_is_definer IS NOT TRUE THEN
    RAISE EXCEPTION 'Reversal limit trigger function must be SECURITY DEFINER owned by billing_rls_guard.';
  END IF;
  IF NOT (function_config @> ARRAY['search_path=pg_catalog, public']) THEN
    RAISE EXCEPTION 'Reversal limit trigger function must pin search_path.';
  END IF;

  IF NOT has_table_privilege('billing_rls_guard','public.payments','SELECT')
     OR NOT has_table_privilege('billing_rls_guard','public.payment_allocations','SELECT')
     OR NOT has_table_privilege('billing_rls_guard','public.payment_reversals','SELECT')
     OR NOT has_table_privilege('billing_rls_guard','public.payment_allocation_reversals','SELECT') THEN
    RAISE EXCEPTION 'SECURITY DEFINER owner is missing the minimum SELECT grants required by reversal triggers.';
  END IF;

  IF NOT has_column_privilege('billing_rls_guard','public.payments','id','UPDATE')
     OR NOT has_column_privilege('billing_rls_guard','public.payment_allocations','id','UPDATE')
     OR NOT has_column_privilege('billing_rls_guard','public.payment_reversals','id','UPDATE') THEN
    RAISE EXCEPTION 'SECURITY DEFINER owner is missing the column-scoped UPDATE grants required for row locking.';
  END IF;

  public_execute := has_function_privilege('public','app_private.enforce_payment_reversal_limits()','EXECUTE');
  runtime_execute := has_function_privilege('billing_app_runtime','app_private.enforce_payment_reversal_limits()','EXECUTE');
  IF public_execute OR NOT runtime_execute THEN
    RAISE EXCEPTION 'Reversal limit trigger function execution grants are not least-privilege.';
  END IF;
END;
$payment_reversal_limits_test$;
ROLLBACK;
