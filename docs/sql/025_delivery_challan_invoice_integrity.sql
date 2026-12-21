-- Migration 025: enforce one-to-one Cloud Delivery Challan invoice conversion.
-- The invoice source reference is already present in the initial schema. This
-- migration adds tenant-safe referential integrity and prevents duplicate
-- invoice conversions without changing existing challan or invoice rows.

BEGIN;

DO $challan_invoice_fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.invoices'::regclass
      AND conname = 'invoices_source_challan_fk'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_source_challan_fk
      FOREIGN KEY (tenant_id, shop_id, source_challan_id)
      REFERENCES public.delivery_challans(tenant_id, shop_id, id)
      ON DELETE RESTRICT
      NOT VALID;
  END IF;
END;
$challan_invoice_fk$;

ALTER TABLE public.invoices
  VALIDATE CONSTRAINT invoices_source_challan_fk;

CREATE UNIQUE INDEX IF NOT EXISTS invoices_one_per_source_challan_idx
  ON public.invoices(tenant_id, shop_id, source_challan_id)
  WHERE source_challan_id IS NOT NULL;

COMMENT ON COLUMN public.invoices.source_challan_id IS
  'Delivery Challan converted into this invoice. Conversion must not post stock a second time.';

COMMIT;
