-- Billing On Hand — configurable liquor purchase tax/TCS metadata
-- Apply after 008_catalog_stock_integrity.sql on PostgreSQL 15+.
-- Rates are user/configuration supplied; this migration defines no statutory rate.

BEGIN;

ALTER TABLE public.liquor_purchase_charges
  DROP CONSTRAINT IF EXISTS liquor_purchase_charges_charge_category_check;

ALTER TABLE public.liquor_purchase_charges
  ADD CONSTRAINT liquor_purchase_charges_charge_category_check
  CHECK (charge_category IN ('freight','hamali','loading','unloading','other','tcs','tax'));

ALTER TABLE public.liquor_purchase_charges
  ADD COLUMN IF NOT EXISTS component_code text,
  ADD COLUMN IF NOT EXISTS taxable_base numeric(18,2),
  ADD COLUMN IF NOT EXISTS rate_percent numeric(7,4);

ALTER TABLE public.liquor_purchase_charges
  DROP CONSTRAINT IF EXISTS liquor_purchase_charges_tax_metadata_check;

ALTER TABLE public.liquor_purchase_charges
  ADD CONSTRAINT liquor_purchase_charges_tax_metadata_check
  CHECK (
    (taxable_base IS NULL OR taxable_base >= 0)
    AND (rate_percent IS NULL OR rate_percent >= 0)
    AND (component_code IS NULL OR length(component_code) <= 40)
  );

CREATE INDEX IF NOT EXISTS liquor_purchase_charges_component_idx
  ON public.liquor_purchase_charges(tenant_id, shop_id, charge_category, tax_treatment);

CREATE INDEX IF NOT EXISTS liquor_purchase_receipts_date_idx
  ON public.liquor_purchase_receipts(tenant_id, shop_id, receipt_date DESC, status);

CREATE INDEX IF NOT EXISTS liquor_counter_sales_date_idx
  ON public.liquor_counter_sales(tenant_id, shop_id, business_date DESC, status);

CREATE INDEX IF NOT EXISTS liquor_daily_closings_date_idx
  ON public.liquor_daily_closings(tenant_id, shop_id, business_date DESC, status);

COMMIT;
