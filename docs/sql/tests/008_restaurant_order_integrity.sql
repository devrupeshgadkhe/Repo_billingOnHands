-- Restaurant cloud lifecycle schema guardrails.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='restaurant_orders' AND column_name='draft_snapshot'
  ) THEN RAISE EXCEPTION 'Restaurant draft snapshot column is missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='restaurant_orders' AND column_name='invoice_id'
  ) THEN RAISE EXCEPTION 'Restaurant checkout invoice link is missing'; END IF;
  IF to_regclass('public.restaurant_orders_one_active_per_table_idx') IS NULL THEN
    RAISE EXCEPTION 'Only-one-active-order-per-table index is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='restaurant_orders_invoice_fk' AND conrelid='public.restaurant_orders'::regclass
  ) THEN RAISE EXCEPTION 'Restaurant order invoice foreign key is missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='restaurant_tables_active_order_fk' AND conrelid='public.restaurant_tables'::regclass AND condeferrable
  ) THEN RAISE EXCEPTION 'Restaurant table active-order constraint must remain deferrable'; END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.restaurant_orders'::regclass) THEN
    RAISE EXCEPTION 'Restaurant orders must enforce row-level security';
  END IF;
  IF NOT has_table_privilege('billing_app_runtime','public.restaurant_order_lines','INSERT') THEN
    RAISE EXCEPTION 'Runtime role must be able to save restaurant order lines';
  END IF;
END $$;
