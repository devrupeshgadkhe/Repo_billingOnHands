-- Delivery Challan invoice-conversion integrity contract for migration 025.
BEGIN;

DO $challan_invoice_integrity_test$
DECLARE
  fk_count integer;
  unique_index_count integer;
BEGIN
  SELECT count(*) INTO fk_count
  FROM pg_constraint
  WHERE conrelid = 'public.invoices'::regclass
    AND conname = 'invoices_source_challan_fk'
    AND contype = 'f'
    AND convalidated;

  IF fk_count <> 1 THEN
    RAISE EXCEPTION 'Expected a validated tenant-scoped invoice source challan FK; found %', fk_count;
  END IF;

  SELECT count(*) INTO unique_index_count
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'invoices'
    AND indexname = 'invoices_one_per_source_challan_idx'
    AND indexdef ILIKE '%UNIQUE INDEX%'
    AND indexdef ILIKE '%source_challan_id%';

  IF unique_index_count <> 1 THEN
    RAISE EXCEPTION 'Expected unique invoice-per-challan index; found %', unique_index_count;
  END IF;
END;
$challan_invoice_integrity_test$;

ROLLBACK;
