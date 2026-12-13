-- Stable Wine Shop product identity: brand + product name + volume.
-- Existing profiles are backfilled from their shared catalog item.
BEGIN;

ALTER TABLE public.liquor_item_profiles
  ADD COLUMN IF NOT EXISTS brand_key text,
  ADD COLUMN IF NOT EXISTS product_name_key text;

UPDATE public.liquor_item_profiles p
SET brand_key = COALESCE(NULLIF(lower(btrim(i.brand)), ''), '_legacy_' || i.id::text),
    product_name_key = lower(btrim(i.name))
FROM public.items i
WHERE i.tenant_id = p.tenant_id
  AND i.shop_id = p.shop_id
  AND i.id = p.item_id
  AND (p.brand_key IS NULL OR p.product_name_key IS NULL);

ALTER TABLE public.liquor_item_profiles
  ALTER COLUMN brand_key SET NOT NULL,
  ALTER COLUMN product_name_key SET NOT NULL;

ALTER TABLE public.liquor_item_profiles
  DROP CONSTRAINT IF EXISTS liquor_item_profiles_identity_key_check;

ALTER TABLE public.liquor_item_profiles
  ADD CONSTRAINT liquor_item_profiles_identity_key_check
  CHECK (length(brand_key) BETWEEN 1 AND 120 AND length(product_name_key) BETWEEN 1 AND 200);

CREATE UNIQUE INDEX IF NOT EXISTS liquor_item_profiles_brand_name_volume_uq
  ON public.liquor_item_profiles(tenant_id, shop_id, brand_key, product_name_key, volume_ml);

COMMIT;
