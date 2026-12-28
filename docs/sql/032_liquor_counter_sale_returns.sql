-- Link counter-sale returns to the original aggregated receipt and preserve refund settlement mode.
BEGIN;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS original_counter_sale_id uuid,
  ADD COLUMN IF NOT EXISTS liquor_return_settlement_mode text;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_original_counter_sale_fk
    FOREIGN KEY (tenant_id, shop_id, original_counter_sale_id)
    REFERENCES public.liquor_counter_sales(tenant_id, shop_id, id) ON DELETE RESTRICT;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_return_source_check,
  ADD CONSTRAINT invoices_return_source_check CHECK (
    (
      document_type = 'sale_return'
      AND original_purchase_receipt_id IS NULL
      AND (
        (original_document_id IS NOT NULL AND original_counter_sale_id IS NULL
          AND (liquor_return_settlement_mode IS NULL OR liquor_return_settlement_mode = 'adjust_ledger'))
        OR (original_document_id IS NULL AND original_counter_sale_id IS NOT NULL
          AND liquor_return_settlement_mode IS NOT NULL
          AND liquor_return_settlement_mode IN ('cash','upi','bank'))
      )
    )
    OR (
      document_type = 'purchase_return'
      AND original_purchase_receipt_id IS NOT NULL
      AND original_document_id IS NULL
      AND original_counter_sale_id IS NULL
      AND (liquor_return_settlement_mode IS NULL OR liquor_return_settlement_mode = 'adjust_ledger')
    )
    OR (
      document_type NOT IN ('sale_return','purchase_return')
      AND original_document_id IS NULL
      AND original_purchase_receipt_id IS NULL
      AND original_counter_sale_id IS NULL
      AND liquor_return_settlement_mode IS NULL
    )
  ),
  ADD CONSTRAINT invoices_liquor_return_settlement_mode_check CHECK (
    liquor_return_settlement_mode IS NULL
    OR liquor_return_settlement_mode IN ('adjust_ledger','cash','upi','bank')
  );

CREATE INDEX IF NOT EXISTS invoices_original_counter_sale_idx
  ON public.invoices(tenant_id, shop_id, original_counter_sale_id)
  WHERE original_counter_sale_id IS NOT NULL;

COMMIT;
