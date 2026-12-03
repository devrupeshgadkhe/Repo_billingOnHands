-- Verify catalog and stock-ledger integrity hardening.
DO $$
BEGIN
  IF to_regclass('public.godowns_one_default_per_shop_idx') IS NULL THEN
    RAISE EXCEPTION 'Default godown uniqueness index is missing';
  END IF;
  IF to_regclass('public.item_barcodes_one_primary_per_item_idx') IS NULL THEN
    RAISE EXCEPTION 'Primary barcode uniqueness index is missing';
  END IF;
  IF has_table_privilege('billing_app_runtime', 'public.stock_movements', 'UPDATE') THEN
    RAISE EXCEPTION 'Runtime role must not update stock movement history';
  END IF;
  IF has_table_privilege('billing_app_runtime', 'public.stock_movements', 'DELETE') THEN
    RAISE EXCEPTION 'Runtime role must not delete stock movement history';
  END IF;
  IF NOT has_table_privilege('billing_app_runtime', 'public.stock_movements', 'INSERT') THEN
    RAISE EXCEPTION 'Runtime role must retain stock movement insert privilege';
  END IF;
  IF NOT has_table_privilege('billing_app_runtime', 'public.stock_movements', 'SELECT') THEN
    RAISE EXCEPTION 'Runtime role must retain stock movement read privilege';
  END IF;
END $$;
