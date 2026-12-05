-- Flexible, cross-industry Service Centre job cards.
-- Apply after migrations 001-012. This is additive and tenant/shop scoped.
BEGIN;

ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_business_type_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_business_type_check
  CHECK (business_type IN ('kirana','krishi_seva','garment','medical','wine_shop','restaurant','electronics','mall','general','service_center'));

CREATE TABLE public.service_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  job_number text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  expected_at timestamptz,
  completed_at timestamptz,
  customer_party_id uuid,
  customer_name_snapshot text NOT NULL DEFAULT '',
  customer_phone_snapshot text NOT NULL DEFAULT '',
  service_category text NOT NULL,
  asset_type text NOT NULL,
  asset_brand text NOT NULL DEFAULT '',
  asset_model text NOT NULL DEFAULT '',
  asset_identifier text NOT NULL DEFAULT '',
  asset_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  complaint text NOT NULL,
  diagnosis text NOT NULL DEFAULT '',
  work_performed text NOT NULL DEFAULT '',
  technician_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','inspection','awaiting_approval','approved','in_progress','on_hold','ready','delivered','cancelled')),
  estimate_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (estimate_amount >= 0),
  final_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (final_amount >= 0),
  advance_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (advance_amount >= 0),
  warranty_days integer NOT NULL DEFAULT 0 CHECK (warranty_days BETWEEN 0 AND 3650),
  warranty_terms text NOT NULL DEFAULT '',
  internal_notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,shop_id) REFERENCES public.shops(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,shop_id,customer_party_id) REFERENCES public.parties(tenant_id,shop_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,shop_id,id),
  UNIQUE (tenant_id,shop_id,job_number)
);

CREATE TABLE public.service_job_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  job_id uuid NOT NULL,
  line_number integer NOT NULL,
  line_type text NOT NULL CHECK (line_type IN ('service','part','labour','other')),
  item_id uuid,
  description text NOT NULL,
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'pcs',
  unit_price numeric(18,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  line_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,shop_id,job_id) REFERENCES public.service_jobs(tenant_id,shop_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,shop_id,item_id) REFERENCES public.items(tenant_id,shop_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,shop_id,job_id,line_number)
);

CREATE INDEX service_jobs_status_date_idx ON public.service_jobs(tenant_id,shop_id,status,received_at DESC);
CREATE INDEX service_jobs_customer_idx ON public.service_jobs(tenant_id,shop_id,customer_party_id,received_at DESC);
CREATE INDEX service_job_lines_job_idx ON public.service_job_lines(tenant_id,shop_id,job_id,line_number);

-- Apply the same forced tenant/shop isolation as the core cloud tables.
ALTER TABLE public.service_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.service_job_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_job_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_shop_isolation ON public.service_jobs FOR ALL TO billing_app_runtime
  USING (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id,shop_id))
  WITH CHECK (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id,shop_id));
CREATE POLICY tenant_shop_isolation ON public.service_job_lines FOR ALL TO billing_app_runtime
  USING (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id,shop_id))
  WITH CHECK (tenant_id=app_private.current_tenant_id() AND shop_id=app_private.current_shop_id() AND app_private.has_active_shop_membership(tenant_id,shop_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.service_jobs,public.service_job_lines TO billing_app_runtime;

COMMIT;
