-- Delivery Challan Cloud parity schema contract for migration 024.
BEGIN;

DO $delivery_challan_schema_test$
DECLARE
  required_columns text[] := ARRAY[
    'dispatch_from_snapshot','gross_weight','net_weight','weight_unit',
    'weight_slip_no','subtotal','tax_amount','total_amount','billing_mode'
  ];
  column_name text;
  missing_count integer;
BEGIN
  FOREACH column_name IN ARRAY required_columns LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='delivery_challans'
        AND information_schema.columns.column_name = column_name
    ) THEN
      RAISE EXCEPTION 'delivery_challans.% is missing after migration 024', column_name;
    END IF;
  END LOOP;

  FOREACH column_name IN ARRAY ARRAY[
    'gst_rate','amount_before_tax','tax_amount','total_amount'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='challan_lines'
        AND information_schema.columns.column_name = column_name
    ) THEN
      RAISE EXCEPTION 'challan_lines.% is missing after migration 024', column_name;
    END IF;
  END LOOP;

  SELECT count(*) INTO missing_count
  FROM pg_constraint
  WHERE conrelid IN ('public.delivery_challans'::regclass, 'public.challan_lines'::regclass)
    AND conname IN (
      'delivery_challans_weight_nonnegative_check',
      'delivery_challans_net_weight_lte_gross_check',
      'delivery_challans_billing_mode_check',
      'delivery_challans_amounts_nonnegative_check',
      'challan_lines_gst_rate_check',
      'challan_lines_amounts_nonnegative_check'
    );

  IF missing_count <> 6 THEN
    RAISE EXCEPTION 'Expected six Delivery Challan data-integrity constraints; found %', missing_count;
  END IF;
END;
$delivery_challan_schema_test$;

ROLLBACK;
