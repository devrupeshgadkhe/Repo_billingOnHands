-- Formal Wine Shop sale/purchase return document links and supplier ledger backfill.
BEGIN;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS original_document_id uuid,
  ADD COLUMN IF NOT EXISTS original_purchase_receipt_id uuid;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_original_document_fk,
  DROP CONSTRAINT IF EXISTS invoices_original_purchase_receipt_fk,
  DROP CONSTRAINT IF EXISTS invoices_return_source_check;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_original_document_fk
    FOREIGN KEY (tenant_id, shop_id, original_document_id)
    REFERENCES public.invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_original_purchase_receipt_fk
    FOREIGN KEY (tenant_id, shop_id, original_purchase_receipt_id)
    REFERENCES public.liquor_purchase_receipts(tenant_id, shop_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_return_source_check CHECK (
    (document_type = 'sale_return' AND original_document_id IS NOT NULL AND original_purchase_receipt_id IS NULL)
    OR (document_type = 'purchase_return' AND original_purchase_receipt_id IS NOT NULL AND original_document_id IS NULL)
    OR (document_type NOT IN ('sale_return','purchase_return') AND original_document_id IS NULL AND original_purchase_receipt_id IS NULL)
  );

CREATE INDEX IF NOT EXISTS invoices_original_document_idx
  ON public.invoices(tenant_id, shop_id, original_document_id)
  WHERE original_document_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS invoices_original_purchase_receipt_idx
  ON public.invoices(tenant_id, shop_id, original_purchase_receipt_id)
  WHERE original_purchase_receipt_id IS NOT NULL;

-- A posted supplier receipt is a payable. Backfill it once so that later
-- purchase-return documents can reverse the exact supplier-side balance.
INSERT INTO public.party_ledger_entries
  (tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,
   source_type,source_id,description,actor_user_id)
SELECT r.tenant_id,r.shop_id,r.supplier_party_id,r.receipt_date,'purchase_invoice',
       0,r.grand_total,-r.grand_total,'liquor_purchase_receipt',r.id,
       'Liquor purchase receipt '||r.receipt_number,r.created_by
FROM public.liquor_purchase_receipts r
WHERE r.status='posted' AND r.supplier_party_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.party_ledger_entries e
    WHERE e.tenant_id=r.tenant_id AND e.shop_id=r.shop_id
      AND e.source_type='liquor_purchase_receipt' AND e.source_id=r.id
  );

COMMIT;
