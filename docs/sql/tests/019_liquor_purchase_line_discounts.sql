-- Verify the additive Cloud Liquor purchase line discount column.
DO $$
DECLARE
  has_discount_column boolean;
  has_discount_check boolean;
  discount_default text;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='liquor_purchase_lines' AND column_name='discount_amount'
  ) INTO has_discount_column;
  IF NOT has_discount_column THEN
    RAISE EXCEPTION 'Liquor purchase line discount column is missing.';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.liquor_purchase_lines'::regclass
      AND conname='liquor_purchase_lines_discount_amount_check'
  ) INTO has_discount_check;
  IF NOT has_discount_check THEN
    RAISE EXCEPTION 'Liquor purchase line discount integrity constraint is missing.';
  END IF;

  SELECT column_default INTO discount_default
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='liquor_purchase_lines' AND column_name='discount_amount';
  IF discount_default IS NULL OR discount_default NOT LIKE '%0%' THEN
    RAISE EXCEPTION 'Liquor purchase line discount default must be zero.';
  END IF;
END $$;
