-- Liquor daily close reversal metadata and re-close support.
BEGIN;

ALTER TABLE public.liquor_daily_closings
  ADD COLUMN IF NOT EXISTS reversed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reversal_reason text,
  ADD COLUMN IF NOT EXISTS reversal_of uuid;

ALTER TABLE public.liquor_daily_closings
  DROP CONSTRAINT IF EXISTS liquor_daily_closings_reversal_of_fk;

ALTER TABLE public.liquor_daily_closings
  ADD CONSTRAINT liquor_daily_closings_reversal_of_fk
  FOREIGN KEY (tenant_id, shop_id, reversal_of)
  REFERENCES public.liquor_daily_closings(tenant_id, shop_id, id)
  ON DELETE RESTRICT;

ALTER TABLE public.liquor_daily_closings
  DROP CONSTRAINT IF EXISTS liquor_daily_closings_reversal_metadata_check;

ALTER TABLE public.liquor_daily_closings
  ADD CONSTRAINT liquor_daily_closings_reversal_metadata_check
  CHECK (
    status <> 'reversed'
    OR (reversed_by IS NOT NULL AND reversed_at IS NOT NULL
        AND reversal_reason IS NOT NULL AND length(btrim(reversal_reason)) >= 5)
  );

ALTER TABLE public.liquor_daily_closings
  DROP CONSTRAINT IF EXISTS liquor_daily_closings_tenant_id_shop_id_business_date_shift_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS liquor_daily_closings_active_date_shift_uq
  ON public.liquor_daily_closings(tenant_id, shop_id, business_date, shift_name)
  WHERE status <> 'reversed';

COMMIT;
