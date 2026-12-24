-- Migration 024: preserve the full local Delivery Challan document in Cloud.
-- Additive only: existing challan and line records remain valid and retain their
-- legacy total_weight / payer columns. No stock is posted by this schema migration.

BEGIN;

ALTER TABLE public.delivery_challans
  ADD COLUMN IF NOT EXISTS dispatch_from_snapshot text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS gross_weight numeric(18,3),
  ADD COLUMN IF NOT EXISTS net_weight numeric(18,3),
  ADD COLUMN IF NOT EXISTS weight_unit text NOT NULL DEFAULT 'KG',
  ADD COLUMN IF NOT EXISTS weight_slip_no text,
  ADD COLUMN IF NOT EXISTS subtotal numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS billing_mode text NOT NULL DEFAULT 'gst';

DO $delivery_challan_header_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.delivery_challans'::regclass
      AND conname = 'delivery_challans_weight_nonnegative_check'
  ) THEN
    ALTER TABLE public.delivery_challans
      ADD CONSTRAINT delivery_challans_weight_nonnegative_check
      CHECK (
        (gross_weight IS NULL OR gross_weight >= 0)
        AND (net_weight IS NULL OR net_weight >= 0)
        AND (package_count IS NULL OR package_count >= 0)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.delivery_challans'::regclass
      AND conname = 'delivery_challans_net_weight_lte_gross_check'
  ) THEN
    ALTER TABLE public.delivery_challans
      ADD CONSTRAINT delivery_challans_net_weight_lte_gross_check
      CHECK (gross_weight IS NULL OR net_weight IS NULL OR net_weight <= gross_weight);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.delivery_challans'::regclass
      AND conname = 'delivery_challans_billing_mode_check'
  ) THEN
    ALTER TABLE public.delivery_challans
      ADD CONSTRAINT delivery_challans_billing_mode_check
      CHECK (billing_mode IN ('gst', 'non_gst'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.delivery_challans'::regclass
      AND conname = 'delivery_challans_amounts_nonnegative_check'
  ) THEN
    ALTER TABLE public.delivery_challans
      ADD CONSTRAINT delivery_challans_amounts_nonnegative_check
      CHECK (subtotal >= 0 AND tax_amount >= 0 AND total_amount >= 0);
  END IF;
END;
$delivery_challan_header_constraints$;

ALTER TABLE public.challan_lines
  ADD COLUMN IF NOT EXISTS gst_rate numeric(7,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount_before_tax numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount numeric(18,2) NOT NULL DEFAULT 0;

DO $delivery_challan_line_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.challan_lines'::regclass
      AND conname = 'challan_lines_gst_rate_check'
  ) THEN
    ALTER TABLE public.challan_lines
      ADD CONSTRAINT challan_lines_gst_rate_check
      CHECK (gst_rate >= 0 AND gst_rate <= 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.challan_lines'::regclass
      AND conname = 'challan_lines_amounts_nonnegative_check'
  ) THEN
    ALTER TABLE public.challan_lines
      ADD CONSTRAINT challan_lines_amounts_nonnegative_check
      CHECK (amount_before_tax >= 0 AND tax_amount >= 0 AND total_amount >= 0);
  END IF;
END;
$delivery_challan_line_constraints$;

COMMENT ON COLUMN public.delivery_challans.total_weight IS
  'Legacy combined weight field. New Cloud challans store gross_weight and net_weight separately.';
COMMENT ON COLUMN public.delivery_challans.hamali_payer IS
  'Charge payer: sender maps to locally paid_by_us; receiver maps to to_pay_by_party.';
COMMENT ON COLUMN public.delivery_challans.freight_payer IS
  'Charge payer: sender maps to locally paid_by_us; receiver maps to to_pay_by_party.';
COMMENT ON COLUMN public.challan_lines.unit_price IS
  'Unit price snapshot retained from the local Delivery Challan line.';
COMMENT ON COLUMN public.challan_lines.total_amount IS
  'Line total including tax, snapshotted when the challan is saved.';

COMMIT;
