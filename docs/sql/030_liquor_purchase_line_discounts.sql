-- Add an explicit discount snapshot to each Cloud Wine/Liquor purchase line.
-- Existing posted receipts remain unchanged and receive a zero discount.
BEGIN;

ALTER TABLE public.liquor_purchase_lines
  ADD COLUMN IF NOT EXISTS discount_amount numeric(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.liquor_purchase_lines
  DROP CONSTRAINT IF EXISTS liquor_purchase_lines_discount_amount_check;
ALTER TABLE public.liquor_purchase_lines
  ADD CONSTRAINT liquor_purchase_lines_discount_amount_check
  CHECK (discount_amount >= 0);

COMMENT ON COLUMN public.liquor_purchase_lines.discount_amount IS
  'Absolute document-line discount in the receipt currency, captured when the receipt is posted.';

COMMIT;
