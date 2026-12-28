-- Add immutable tax snapshots to Wine/Liquor Shop Cloud counter sales.
-- Existing rows remain valid with empty snapshots and zero tax totals.
BEGIN;

ALTER TABLE public.liquor_counter_sales
  ADD COLUMN IF NOT EXISTS tax_total numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS embedded_tax_total numeric(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.liquor_counter_sales
  DROP CONSTRAINT IF EXISTS liquor_counter_sales_tax_totals_check;
ALTER TABLE public.liquor_counter_sales
  ADD CONSTRAINT liquor_counter_sales_tax_totals_check
  CHECK (tax_total >= 0 AND embedded_tax_total >= 0 AND embedded_tax_total <= tax_total);

ALTER TABLE public.liquor_counter_sale_lines
  ADD COLUMN IF NOT EXISTS tax_snapshot jsonb NOT NULL DEFAULT '{"lines":[],"totalTax":0,"amountToCollect":0,"embeddedTax":0,"byKind":{"vat":0,"gst":0,"tcs":0,"excise":0,"other":0}}'::jsonb;

ALTER TABLE public.liquor_counter_sale_lines
  DROP CONSTRAINT IF EXISTS liquor_counter_sale_lines_tax_snapshot_check;
ALTER TABLE public.liquor_counter_sale_lines
  ADD CONSTRAINT liquor_counter_sale_lines_tax_snapshot_check
  CHECK (jsonb_typeof(tax_snapshot) = 'object' AND jsonb_typeof(tax_snapshot->'lines') = 'array');

COMMIT;
