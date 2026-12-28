-- Verify counter-sale return links, tenant-scoped FK, and refund settlement mode.
DO $$
DECLARE
  missing_columns integer;
  source_check text;
  settlement_check text;
  counter_fk text;
  counter_index boolean;
BEGIN
  SELECT count(*) INTO missing_columns
  FROM (VALUES
    ('invoices','original_counter_sale_id'),
    ('invoices','liquor_return_settlement_mode')
  ) AS expected(table_name,column_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name=expected.table_name AND c.column_name=expected.column_name
  );
  IF missing_columns <> 0 THEN RAISE EXCEPTION 'Missing % Liquor counter-return columns.', missing_columns; END IF;

  SELECT pg_get_constraintdef(oid) INTO source_check
  FROM pg_constraint
  WHERE conrelid='public.invoices'::regclass AND conname='invoices_return_source_check';
  IF source_check IS NULL OR position('original_counter_sale_id' IN source_check)=0 OR position('liquor_return_settlement_mode' IN source_check)=0 OR position('IS NOT NULL' IN source_check)=0 THEN
    RAISE EXCEPTION 'Return source constraint does not enforce counter-sale return links and settlement.';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO settlement_check
  FROM pg_constraint
  WHERE conrelid='public.invoices'::regclass AND conname='invoices_liquor_return_settlement_mode_check';
  IF settlement_check IS NULL OR position('upi' IN settlement_check)=0 OR position('cash' IN settlement_check)=0 OR position('bank' IN settlement_check)=0 THEN
    RAISE EXCEPTION 'Counter-return settlement modes are not constrained.';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO counter_fk
  FROM pg_constraint
  WHERE conrelid='public.invoices'::regclass AND conname='invoices_original_counter_sale_fk' AND contype='f';
  IF counter_fk IS NULL OR position('tenant_id' IN counter_fk)=0 OR position('shop_id' IN counter_fk)=0 OR position('liquor_counter_sales' IN counter_fk)=0 THEN
    RAISE EXCEPTION 'Tenant/shop-scoped counter-sale return foreign key is missing.';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND tablename='invoices'
      AND indexname='invoices_original_counter_sale_idx'
  ) INTO counter_index;
  IF NOT counter_index THEN RAISE EXCEPTION 'Counter-sale return source index is missing.'; END IF;
END $$;
