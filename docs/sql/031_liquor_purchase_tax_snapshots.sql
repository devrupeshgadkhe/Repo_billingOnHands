-- Add immutable configured purchase-tax snapshots to Cloud Wine/Liquor receipts.
-- Existing receipt tax_total remains the existing receipt-charge tax total.
-- Existing posted lines receive an empty snapshot and all new totals default to zero.
BEGIN;

ALTER TABLE public.liquor_purchase_lines
  ADD COLUMN IF NOT EXISTS tax_snapshot jsonb NOT NULL DEFAULT '{"components":[],"taxTotal":0,"embeddedTaxTotal":0,"separatelyCollectedTaxTotal":0,"tcsTotal":0,"nonCreditableTaxTotal":0}'::jsonb;

ALTER TABLE public.liquor_purchase_lines
  DROP CONSTRAINT IF EXISTS liquor_purchase_lines_tax_snapshot_shape_check;
ALTER TABLE public.liquor_purchase_lines
  ADD CONSTRAINT liquor_purchase_lines_tax_snapshot_shape_check
  CHECK (
    jsonb_typeof(tax_snapshot) = 'object'
    AND jsonb_typeof(tax_snapshot->'components') = 'array'
  );

ALTER TABLE public.liquor_purchase_receipts
  ADD COLUMN IF NOT EXISTS line_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS embedded_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS separately_collected_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS line_tcs_total numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS non_creditable_tax_total numeric(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.liquor_purchase_receipts
  DROP CONSTRAINT IF EXISTS liquor_purchase_receipts_line_tax_totals_check;
ALTER TABLE public.liquor_purchase_receipts
  ADD CONSTRAINT liquor_purchase_receipts_line_tax_totals_check
  CHECK (
    line_tax_total >= 0
    AND embedded_tax_total >= 0
    AND separately_collected_tax_total >= 0
    AND line_tcs_total >= 0
    AND non_creditable_tax_total >= 0
  );

COMMENT ON COLUMN public.liquor_purchase_lines.tax_snapshot IS
  'Immutable purchase tax rule/component snapshot captured at posting; purchase returns prorate this original snapshot.';
COMMENT ON COLUMN public.liquor_purchase_receipts.line_tax_total IS
  'Purchase line tax total excluding TCS; separate from the existing receipt-charge tax_total.';
COMMENT ON COLUMN public.liquor_purchase_receipts.separately_collected_tax_total IS
  'Purchase line taxes collected separately from the discounted line base; used in supplier payable total.';

COMMIT;
