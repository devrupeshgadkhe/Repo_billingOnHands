-- Migration 026: append-only payment and allocation reversal foundation.
-- Safe additive DDL only. No existing payment, allocation, invoice or ledger rows are changed.
-- Application transactions must lock the payment and affected invoices, then enforce
-- cumulative reversal limits before inserting these rows.

BEGIN;

ALTER TABLE public.payment_allocations
  ADD CONSTRAINT payment_allocations_reversal_identity_key
  UNIQUE (tenant_id, shop_id, id, payment_id, invoice_id);

COMMENT ON CONSTRAINT payment_allocations_reversal_identity_key
  ON public.payment_allocations IS
  'Composite identity used to prove that a payment allocation reversal references the same tenant, shop, payment and invoice.';

CREATE TABLE public.payment_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  reversal_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 500),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 200),
  actor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, payment_id)
    REFERENCES public.payments(tenant_id, shop_id, id) ON DELETE RESTRICT,
  CONSTRAINT payment_reversals_scope_id_key UNIQUE (tenant_id, shop_id, id),
  CONSTRAINT payment_reversals_scope_payment_key UNIQUE (tenant_id, shop_id, id, payment_id),
  CONSTRAINT payment_reversals_idempotency_key UNIQUE (tenant_id, shop_id, idempotency_key)
);

CREATE INDEX payment_reversals_payment_date_idx
  ON public.payment_reversals(tenant_id, shop_id, payment_id, reversal_date, created_at);

-- One reversal may reverse portions of one or more allocations. Multiple partial
-- reversals against the same allocation are allowed; cumulative limits are enforced
-- by the transaction service while holding the source payment/allocation locks.
CREATE TABLE public.payment_allocation_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  payment_reversal_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  payment_allocation_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  allocated_amount numeric(18,2) NOT NULL CHECK (allocated_amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, payment_reversal_id, payment_id)
    REFERENCES public.payment_reversals(tenant_id, shop_id, id, payment_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, payment_allocation_id, payment_id, invoice_id)
    REFERENCES public.payment_allocations(tenant_id, shop_id, id, payment_id, invoice_id) ON DELETE RESTRICT,
  CONSTRAINT payment_allocation_reversals_scope_source_key UNIQUE (tenant_id, shop_id, payment_reversal_id, payment_allocation_id)
);

CREATE INDEX payment_allocation_reversals_allocation_idx
  ON public.payment_allocation_reversals(tenant_id, shop_id, payment_allocation_id);

ALTER TABLE public.payment_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reversals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocation_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocation_reversals FORCE ROW LEVEL SECURITY;

CREATE POLICY payment_reversals_tenant_shop_isolation
  ON public.payment_reversals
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

CREATE POLICY payment_allocation_reversals_tenant_shop_isolation
  ON public.payment_allocation_reversals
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

-- Reversal rows are append-only. Runtime can read and insert, but cannot mutate
-- or delete financial history after it has been recorded.
GRANT SELECT, INSERT ON public.payment_reversals TO billing_app_runtime;
GRANT SELECT, INSERT ON public.payment_allocation_reversals TO billing_app_runtime;

COMMENT ON TABLE public.payment_reversals IS
  'Append-only full or partial payment reversal headers. Cumulative limits are enforced by the locked application transaction.';
COMMENT ON TABLE public.payment_allocation_reversals IS
  'Append-only amounts reversed from individual payment allocations; invoice balances are recalculated from net allocations.';
COMMENT ON COLUMN public.payment_reversals.idempotency_key IS
  'Tenant/shop scoped caller key; unique to prevent duplicate reversal requests.';
COMMENT ON COLUMN public.payment_allocation_reversals.allocated_amount IS
  'Positive amount removed from the referenced allocation by this reversal.';

COMMIT;
