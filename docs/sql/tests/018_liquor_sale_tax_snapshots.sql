-- Verify the additive immutable Liquor/Wine Shop sale-tax snapshot schema.
DO $$
DECLARE
  has_header_tax boolean;
  has_embedded_tax boolean;
  has_line_snapshot boolean;
  has_header_check boolean;
  has_snapshot_check boolean;
  snapshot_default jsonb;
BEGIN
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='liquor_counter_sales' AND column_name='tax_total'),
         EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='liquor_counter_sales' AND column_name='embedded_tax_total'),
         EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='liquor_counter_sale_lines' AND column_name='tax_snapshot')
    INTO has_header_tax,has_embedded_tax,has_line_snapshot;
  IF NOT (has_header_tax AND has_embedded_tax AND has_line_snapshot) THEN
    RAISE EXCEPTION 'Liquor sale-tax snapshot columns are missing.';
  END IF;
  SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.liquor_counter_sales'::regclass AND conname='liquor_counter_sales_tax_totals_check'),
         EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.liquor_counter_sale_lines'::regclass AND conname='liquor_counter_sale_lines_tax_snapshot_check')
    INTO has_header_check,has_snapshot_check;
  IF NOT (has_header_check AND has_snapshot_check) THEN
    RAISE EXCEPTION 'Liquor sale-tax integrity constraints are missing.';
  END IF;
  SELECT column_default::jsonb INTO snapshot_default
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='liquor_counter_sale_lines' AND column_name='tax_snapshot';
  IF snapshot_default->'lines' IS NULL OR jsonb_typeof(snapshot_default->'lines') <> 'array' THEN
    RAISE EXCEPTION 'Counter sale tax snapshot default is not a valid breakdown.';
  END IF;
END $$;
