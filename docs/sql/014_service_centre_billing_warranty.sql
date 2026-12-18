-- Service Centre billing linkage and warranty claim lifecycle.
-- Additive migration; existing invoice/payment ledgers remain the accounting source of truth.
BEGIN;

ALTER TABLE public.service_jobs
  ADD COLUMN invoice_id uuid,
  ADD COLUMN invoice_number_snapshot text NOT NULL DEFAULT '',
  ADD COLUMN billed_at timestamptz;

ALTER TABLE public.service_jobs
  ADD CONSTRAINT service_jobs_invoice_fk
  FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX service_jobs_invoice_unique
  ON public.service_jobs(tenant_id, shop_id, invoice_id)
  WHERE invoice_id IS NOT NULL;

CREATE TABLE public.service_warranty_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  job_id uuid NOT NULL,
  claim_number text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  issue_description text NOT NULL,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','inspection','approved','rejected','in_progress','resolved','closed')),
  resolution_notes text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,shop_id,job_id)
    REFERENCES public.service_jobs(tenant_id,shop_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,shop_id,id),
  UNIQUE (tenant_id,shop_id,claim_number)
);

CREATE INDEX service_warranty_claims_job_idx
  ON public.service_warranty_claims(tenant_id,shop_id,job_id,reported_at DESC);

ALTER TABLE public.service_warranty_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_warranty_claims FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_shop_isolation ON public.service_warranty_claims FOR ALL TO billing_app_runtime
  USING (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id()
    AND app_private.has_active_shop_membership(tenant_id,shop_id))
  WITH CHECK (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id()
    AND app_private.has_active_shop_membership(tenant_id,shop_id));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.service_warranty_claims TO billing_app_runtime;

COMMIT;
