-- Migration 015: Liquor Shop / Wine Shop dedicated business_type ('liquor_shop')
-- Additive, backward-compatible migration preserving all existing business_type values including 'wine_shop'.

ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_business_type_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_business_type_check
  CHECK (business_type IN (
    'kirana',
    'krishi_seva',
    'garment',
    'medical',
    'wine_shop',
    'liquor_shop',
    'restaurant',
    'electronics',
    'mall',
    'general',
    'service_center'
  ));
