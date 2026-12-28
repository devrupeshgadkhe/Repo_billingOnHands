-- Verify additive Cloud Liquor purchase-tax snapshot schema and safe legacy defaults.
DO $$
DECLARE
  missing_columns integer;
  bad_snapshot_default boolean;
  snapshot_constraint boolean;
  totals_constraint boolean;
BEGIN
  SELECT count(*) INTO missing_columns
  FROM (VALUES
    ('liquor_purchase_lines','tax_snapshot'),
    ('liquor_purchase_receipts','line_tax_total'),
    ('liquor_purchase_receipts','embedded_tax_total'),
    ('liquor_purchase_receipts','separately_collected_tax_total'),
    ('liquor_purchase_receipts','line_tcs_total'),
    ('liquor_purchase_receipts','non_creditable_tax_total')
  ) AS expected(table_name,column_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name=expected.table_name AND c.column_name=expected.column_name
  );
  IF missing_columns <> 0 THEN RAISE EXCEPTION 'Missing % Liquor purchase-tax columns.', missing_columns; END IF;

  SELECT column_default IS NULL
    OR column_default NOT LIKE '%components%'
    OR column_default NOT LIKE '%taxTotal%'
    OR column_default NOT LIKE '%embeddedTaxTotal%'
    OR column_default NOT LIKE '%separatelyCollectedTaxTotal%'
    OR column_default NOT LIKE '%tcsTotal%'
    OR column_default NOT LIKE '%nonCreditableTaxTotal%'
  INTO bad_snapshot_default
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='liquor_purchase_lines' AND column_name='tax_snapshot';
  IF bad_snapshot_default THEN RAISE EXCEPTION 'Legacy purchase lines must default to a complete empty tax snapshot.'; END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='liquor_purchase_receipts'
      AND column_name IN ('line_tax_total','embedded_tax_total','separately_collected_tax_total','line_tcs_total','non_creditable_tax_total')
      AND (column_default IS NULL OR column_default NOT LIKE '%0%')
  ) THEN RAISE EXCEPTION 'New receipt tax totals must default to zero for legacy receipts.'; END IF;

  SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.liquor_purchase_lines'::regclass AND conname='liquor_purchase_lines_tax_snapshot_shape_check') INTO snapshot_constraint;
  SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.liquor_purchase_receipts'::regclass AND conname='liquor_purchase_receipts_line_tax_totals_check') INTO totals_constraint;
  IF NOT snapshot_constraint OR NOT totals_constraint THEN RAISE EXCEPTION 'Liquor purchase-tax integrity constraints are missing.'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.liquor_purchase_lines
    WHERE jsonb_typeof(tax_snapshot) <> 'object' OR jsonb_typeof(tax_snapshot->'components') <> 'array'
  ) THEN RAISE EXCEPTION 'A purchase tax snapshot has an invalid shape.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.liquor_purchase_receipts
    WHERE line_tax_total < 0 OR embedded_tax_total < 0 OR separately_collected_tax_total < 0 OR line_tcs_total < 0 OR non_creditable_tax_total < 0
  ) THEN RAISE EXCEPTION 'A purchase tax total is negative.'; END IF;
END $$;
