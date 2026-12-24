-- Billing On Hand — catalog and stock-ledger integrity
-- Apply after migrations 001–007 on PostgreSQL 15+.
-- Protects invariants that must be enforced even under concurrent API requests.

BEGIN;

-- A shop has one default stock location at most. The application may create
-- the first location concurrently; the unique index makes that race fail safe.
CREATE UNIQUE INDEX IF NOT EXISTS godowns_one_default_per_shop_idx
  ON public.godowns(tenant_id, shop_id)
  WHERE is_default = true;

-- An item may have multiple scannable codes but only one primary code.
CREATE UNIQUE INDEX IF NOT EXISTS item_barcodes_one_primary_per_item_idx
  ON public.item_barcodes(tenant_id, shop_id, item_id)
  WHERE is_primary = true;

-- Stock movement rows are an append-only audit ledger. Corrections must use
-- compensating/reversal movements; runtime must never rewrite posted history.
REVOKE UPDATE, DELETE ON public.stock_movements FROM billing_app_runtime;

COMMIT;
