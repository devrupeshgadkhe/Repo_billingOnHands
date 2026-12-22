-- Migration 027: database-enforced cumulative payment/allocation reversal limits.
-- Serializes concurrent reversals on the source payment and allocation rows.
-- Append-only history remains unchanged; this is a defensive database backstop.
BEGIN;

CREATE OR REPLACE FUNCTION app_private.enforce_payment_reversal_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  original_payment_amount numeric(18,2);
  original_allocation_amount numeric(18,2);
  reversal_header_amount numeric(18,2);
  prior_payment_reversals numeric(18,2);
  prior_allocation_reversals numeric(18,2);
  prior_header_allocations numeric(18,2);
BEGIN
  IF TG_TABLE_NAME = 'payment_reversals' THEN
    SELECT p.amount INTO original_payment_amount
      FROM public.payments p
     WHERE p.tenant_id = NEW.tenant_id AND p.shop_id = NEW.shop_id AND p.id = NEW.payment_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Source payment was not found for reversal.' USING ERRCODE = '23503';
    END IF;
    SELECT COALESCE(sum(pr.amount), 0) INTO prior_payment_reversals
      FROM public.payment_reversals pr
     WHERE pr.tenant_id = NEW.tenant_id AND pr.shop_id = NEW.shop_id AND pr.payment_id = NEW.payment_id;
    IF prior_payment_reversals + NEW.amount > original_payment_amount THEN
      RAISE EXCEPTION 'Cumulative payment reversals exceed the original payment amount.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'payment_allocation_reversals' THEN
    -- All writers lock payment first, then allocation, preventing over-reversal races.
    PERFORM 1 FROM public.payments p
     WHERE p.tenant_id = NEW.tenant_id AND p.shop_id = NEW.shop_id AND p.id = NEW.payment_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Source payment was not found for allocation reversal.' USING ERRCODE = '23503';
    END IF;

    SELECT pa.allocated_amount INTO original_allocation_amount
      FROM public.payment_allocations pa
     WHERE pa.tenant_id = NEW.tenant_id AND pa.shop_id = NEW.shop_id
       AND pa.id = NEW.payment_allocation_id AND pa.payment_id = NEW.payment_id AND pa.invoice_id = NEW.invoice_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Source payment allocation was not found for reversal.' USING ERRCODE = '23503';
    END IF;

    SELECT pr.amount INTO reversal_header_amount
      FROM public.payment_reversals pr
     WHERE pr.tenant_id = NEW.tenant_id AND pr.shop_id = NEW.shop_id
       AND pr.id = NEW.payment_reversal_id AND pr.payment_id = NEW.payment_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payment reversal header was not found for allocation reversal.' USING ERRCODE = '23503';
    END IF;

    SELECT COALESCE(sum(par.allocated_amount), 0) INTO prior_allocation_reversals
      FROM public.payment_allocation_reversals par
     WHERE par.tenant_id = NEW.tenant_id AND par.shop_id = NEW.shop_id
       AND par.payment_allocation_id = NEW.payment_allocation_id;
    IF prior_allocation_reversals + NEW.allocated_amount > original_allocation_amount THEN
      RAISE EXCEPTION 'Cumulative allocation reversals exceed the original allocation amount.' USING ERRCODE = '23514';
    END IF;

    SELECT COALESCE(sum(par.allocated_amount), 0) INTO prior_header_allocations
      FROM public.payment_allocation_reversals par
     WHERE par.tenant_id = NEW.tenant_id AND par.shop_id = NEW.shop_id
       AND par.payment_reversal_id = NEW.payment_reversal_id;
    IF prior_header_allocations + NEW.allocated_amount > reversal_header_amount THEN
      RAISE EXCEPTION 'Allocation reversals exceed the payment reversal header amount.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unsupported payment reversal trigger table: %', TG_TABLE_NAME USING ERRCODE = '22023';
END;
$function$;

GRANT CREATE ON SCHEMA app_private TO billing_rls_guard;
-- SECURITY DEFINER trigger owner needs narrowly scoped read access to enforce limits.
GRANT SELECT ON public.payments, public.payment_allocations, public.payment_reversals TO billing_rls_guard;
GRANT SELECT ON public.payment_allocation_reversals TO billing_rls_guard;
-- PostgreSQL requires UPDATE privilege on a column for SELECT ... FOR UPDATE.
-- Column-scoped grants permit row locking without granting financial-row mutation.
GRANT UPDATE (id) ON public.payments, public.payment_allocations, public.payment_reversals TO billing_rls_guard;
ALTER FUNCTION app_private.enforce_payment_reversal_limits() OWNER TO billing_rls_guard;
REVOKE CREATE ON SCHEMA app_private FROM billing_rls_guard;
REVOKE ALL ON FUNCTION app_private.enforce_payment_reversal_limits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.enforce_payment_reversal_limits() TO billing_app_runtime;

CREATE TRIGGER payment_reversals_cumulative_limit
  BEFORE INSERT ON public.payment_reversals
  FOR EACH ROW EXECUTE FUNCTION app_private.enforce_payment_reversal_limits();
CREATE TRIGGER payment_allocation_reversals_cumulative_limit
  BEFORE INSERT ON public.payment_allocation_reversals
  FOR EACH ROW EXECUTE FUNCTION app_private.enforce_payment_reversal_limits();

COMMENT ON FUNCTION app_private.enforce_payment_reversal_limits() IS
  'Serializes payment and allocation reversal inserts and enforces cumulative reversal limits as a database backstop.';
COMMIT;
