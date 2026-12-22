-- Payment reversal tenant/payment/invoice FK contract.
BEGIN;

DO $payment_reversal_fk_scope_test$
DECLARE
  payment_fk boolean;
  reversal_fk boolean;
  allocation_fk boolean;
  identity_key boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payment_reversals'::regclass
      AND confrelid='public.payments'::regclass
      AND contype='f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (tenant_id, shop_id, payment_id)%'
  ) INTO payment_fk;

  SELECT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payment_allocation_reversals'::regclass
      AND confrelid='public.payment_reversals'::regclass
      AND contype='f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (tenant_id, shop_id, payment_reversal_id, payment_id)%'
  ) INTO reversal_fk;

  SELECT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payment_allocation_reversals'::regclass
      AND confrelid='public.payment_allocations'::regclass
      AND contype='f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (tenant_id, shop_id, payment_allocation_id, payment_id, invoice_id)%'
  ) INTO allocation_fk;

  SELECT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payment_allocations'::regclass
      AND conname='payment_allocations_reversal_identity_key'
      AND contype='u' AND convalidated
  ) INTO identity_key;

  IF NOT payment_fk OR NOT reversal_fk OR NOT allocation_fk OR NOT identity_key THEN
    RAISE EXCEPTION 'Payment reversal composite tenant/payment/invoice reference contract is incomplete.';
  END IF;
END;
$payment_reversal_fk_scope_test$;

ROLLBACK;
