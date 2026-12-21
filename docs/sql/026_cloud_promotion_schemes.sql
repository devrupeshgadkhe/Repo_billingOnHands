-- Migration 026: tenant/shop-scoped promotional offer schemes for Cloud.
-- This is additive and does not change local billing or existing invoice behavior.

BEGIN;

CREATE TABLE IF NOT EXISTS public.promotion_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  shop_id uuid NOT NULL,
  title text NOT NULL,
  scheme_type text NOT NULL,
  target_type text NOT NULL DEFAULT 'all',
  target_value text,
  buy_quantity numeric(18,3),
  free_quantity numeric(18,3),
  free_item_id uuid,
  free_item_name text,
  discount_percent numeric(7,3),
  discount_amount numeric(18,2),
  cashback_percent numeric(7,3),
  cashback_amount numeric(18,2),
  max_cashback_amount numeric(18,2),
  min_bill_amount numeric(18,2) NOT NULL DEFAULT 0,
  min_item_qty numeric(18,3) NOT NULL DEFAULT 0,
  starts_on date NOT NULL,
  ends_on date,
  is_active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promotion_schemes_shop_fk
    FOREIGN KEY (tenant_id, shop_id)
    REFERENCES public.shops(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT promotion_schemes_type_check
    CHECK (scheme_type IN ('buy_x_get_y','percentage_discount','flat_discount','bill_slab_discount','cashback')),
  CONSTRAINT promotion_schemes_target_check
    CHECK (target_type IN ('all','category','brand','item')),
  CONSTRAINT promotion_schemes_title_check
    CHECK (length(trim(title)) BETWEEN 1 AND 160),
  CONSTRAINT promotion_schemes_target_value_check
    CHECK (target_type = 'all' OR (target_value IS NOT NULL AND length(trim(target_value)) BETWEEN 1 AND 160)),
  CONSTRAINT promotion_schemes_dates_check
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT promotion_schemes_amounts_check
    CHECK (
      min_bill_amount >= 0 AND min_item_qty >= 0
      AND (discount_percent IS NULL OR discount_percent BETWEEN 0 AND 100)
      AND (discount_amount IS NULL OR discount_amount >= 0)
      AND (cashback_percent IS NULL OR cashback_percent BETWEEN 0 AND 100)
      AND (cashback_amount IS NULL OR cashback_amount >= 0)
      AND (max_cashback_amount IS NULL OR max_cashback_amount >= 0)
      AND (buy_quantity IS NULL OR buy_quantity > 0)
      AND (free_quantity IS NULL OR free_quantity > 0)
    ),
  CONSTRAINT promotion_schemes_free_item_fk
    FOREIGN KEY (tenant_id, shop_id, free_item_id)
    REFERENCES public.items(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS promotion_schemes_shop_active_dates_idx
  ON public.promotion_schemes(tenant_id, shop_id, is_active, starts_on, ends_on);

CREATE INDEX IF NOT EXISTS promotion_schemes_shop_type_idx
  ON public.promotion_schemes(tenant_id, shop_id, scheme_type, created_at DESC);

ALTER TABLE public.promotion_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_schemes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promotion_schemes_tenant_shop_isolation ON public.promotion_schemes;
CREATE POLICY promotion_schemes_tenant_shop_isolation
  ON public.promotion_schemes
  FOR ALL TO billing_app_runtime
  USING (
    tenant_id = app_private.current_tenant_id()
    AND shop_id = app_private.current_shop_id()
    AND app_private.has_active_shop_membership(tenant_id, shop_id)
  )
  WITH CHECK (
    tenant_id = app_private.current_tenant_id()
    AND shop_id = app_private.current_shop_id()
    AND app_private.has_active_shop_membership(tenant_id, shop_id)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_schemes TO billing_app_runtime;

COMMENT ON TABLE public.promotion_schemes IS
  'Cloud promotional schemes. Applying a scheme to invoices is a separate transactional workflow.';

COMMIT;
