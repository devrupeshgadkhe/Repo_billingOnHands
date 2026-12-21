-- Promotion scheme schema contract for migration 026.
BEGIN;

DO $promotion_scheme_schema_test$
DECLARE
  required_columns text[] := ARRAY[
    'tenant_id','shop_id','title','scheme_type','target_type','target_value',
    'buy_quantity','free_quantity','free_item_id','discount_percent',
    'discount_amount','cashback_percent','cashback_amount','max_cashback_amount',
    'min_bill_amount','min_item_qty','starts_on','ends_on','is_active','notes',
    'created_at','updated_at'
  ];
  column_name text;
BEGIN
  FOREACH column_name IN ARRAY required_columns LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='promotion_schemes'
        AND information_schema.columns.column_name = column_name
    ) THEN
      RAISE EXCEPTION 'promotion_schemes.% is missing after migration 026', column_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.promotion_schemes'::regclass
      AND conname='promotion_schemes_type_check'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.promotion_schemes'::regclass
      AND conname='promotion_schemes_target_check'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.promotion_schemes'::regclass
      AND conname='promotion_schemes_amounts_check'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.promotion_schemes'::regclass
      AND conname='promotion_schemes_shop_fk'
  ) THEN
    RAISE EXCEPTION 'Promotion scheme integrity constraints are incomplete';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='promotion_schemes'
      AND policyname='promotion_schemes_tenant_shop_isolation'
      AND roles @> ARRAY['billing_app_runtime']::name[]
  ) THEN
    RAISE EXCEPTION 'Promotion scheme tenant/shop RLS policy is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid='public.promotion_schemes'::regclass AND relrowsecurity AND relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'Promotion scheme RLS must be enabled and forced';
  END IF;
END;
$promotion_scheme_schema_test$;

ROLLBACK;
