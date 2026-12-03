-- Billing On Hand: Phase 2 PostgreSQL schema draft
-- Design artifact only. NOT executed against any database.
-- Requires PostgreSQL 15+.
-- Apply later only to an isolated development database after review.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  email_normalized text GENERATED ALWAYS AS (lower(trim(email))) STORED,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','locked','disabled')),
  email_verified_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email_normalized)
);

CREATE TABLE tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, user_id, id)
);

CREATE TABLE shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  code text NOT NULL,
  business_type text NOT NULL CHECK (business_type IN ('kirana','krishi_seva','garment','medical','wine_shop','restaurant','electronics','mall','general')),
  operation_mode text NOT NULL DEFAULT 'retail' CHECK (operation_mode IN ('retail','wholesale','both')),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency_code char(3) NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','suspended','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE shop_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('shop_owner','manager','cashier','stock_operator','accountant','viewer')),
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, user_id),
  UNIQUE (tenant_id, shop_id, id)
);

CREATE TABLE business_profiles (
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legal_name text NOT NULL DEFAULT '',
  gstin text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  city text,
  pincode text,
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  signature_text text NOT NULL DEFAULT '',
  drug_license_no text,
  fertilizer_license_no text,
  seed_license_no text,
  pesticide_license_no text,
  fssai_no text,
  excise_license_no text,
  logo_url text,
  bank_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  upi_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, shop_id),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE shop_settings (
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL,
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, shop_id, setting_key),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  name text NOT NULL,
  party_type text NOT NULL CHECK (party_type IN ('customer','supplier','both')),
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  gstin text NOT NULL DEFAULT '',
  opening_balance numeric(18,2) NOT NULL DEFAULT 0,
  credit_limit numeric(18,2),
  credit_days integer,
  loyalty_points numeric(18,3) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  CHECK (credit_limit IS NULL OR credit_limit >= 0),
  CHECK (credit_days IS NULL OR credit_days >= 0)
);

CREATE INDEX parties_shop_name_idx ON parties(tenant_id, shop_id, lower(name));
CREATE INDEX parties_shop_phone_idx ON parties(tenant_id, shop_id, phone);

CREATE TABLE items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  name text NOT NULL,
  sku text,
  hsn text NOT NULL DEFAULT '',
  category text,
  brand text,
  base_unit text NOT NULL,
  purchase_price numeric(18,2) NOT NULL DEFAULT 0,
  sale_price numeric(18,2) NOT NULL DEFAULT 0,
  mrp numeric(18,2),
  wholesale_price numeric(18,2),
  min_wholesale_qty numeric(18,3),
  gst_rate numeric(7,3) NOT NULL DEFAULT 0,
  min_stock_alert numeric(18,3) NOT NULL DEFAULT 0,
  track_stock boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  dietary_type text CHECK (dietary_type IS NULL OR dietary_type IN ('veg','non_veg','egg','beverage')),
  half_price numeric(18,2),
  kitchen_station text,
  short_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, sku),
  CHECK (purchase_price >= 0 AND sale_price >= 0 AND gst_rate >= 0),
  CHECK (min_stock_alert >= 0)
);

CREATE INDEX items_shop_name_idx ON items(tenant_id, shop_id, lower(name));

CREATE TABLE item_barcodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  item_id uuid NOT NULL,
  barcode text NOT NULL,
  barcode_type text NOT NULL DEFAULT 'custom' CHECK (barcode_type IN ('custom','manufacturer','pack','variant')),
  label text,
  is_primary boolean NOT NULL DEFAULT false,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, barcode)
);

CREATE TABLE item_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  item_id uuid NOT NULL,
  legacy_id text,
  batch_number text NOT NULL,
  manufacture_date date,
  expiry_date date,
  purchase_price numeric(18,2),
  sale_price numeric(18,2),
  mrp numeric(18,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, item_id, batch_number)
);

CREATE TABLE godowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  name text NOT NULL,
  address text,
  manager_name text,
  phone text,
  is_default boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, name)
);

CREATE TABLE stock_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  item_id uuid NOT NULL,
  godown_id uuid NOT NULL,
  batch_id uuid,
  quantity numeric(18,3) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, godown_id) REFERENCES godowns(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, batch_id) REFERENCES item_batches(tenant_id, shop_id, id) ON DELETE RESTRICT,
  CHECK (quantity >= 0)
);

-- PostgreSQL 15+ treats NULL batch_id values as equal for this unique index,
-- allowing exactly one non-batch balance row per item/godown.
CREATE UNIQUE INDEX stock_balances_identity_idx
  ON stock_balances(tenant_id, shop_id, item_id, godown_id, batch_id) NULLS NOT DISTINCT;

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  item_id uuid NOT NULL,
  godown_id uuid NOT NULL,
  batch_id uuid,
  movement_type text NOT NULL CHECK (movement_type IN ('opening','purchase','sale','sale_return','purchase_return','transfer_in','transfer_out','breakage','wastage','adjustment_in','adjustment_out','production_in','consumption_out','reversal')),
  quantity_delta numeric(18,3) NOT NULL CHECK (quantity_delta <> 0),
  unit text NOT NULL,
  source_type text NOT NULL,
  source_id uuid,
  source_line_id uuid,
  unit_cost numeric(18,4),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  reason text,
  reversal_of uuid REFERENCES stock_movements(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, godown_id) REFERENCES godowns(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, batch_id) REFERENCES item_batches(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE INDEX stock_movements_item_time_idx ON stock_movements(tenant_id, shop_id, item_id, occurred_at DESC);
CREATE INDEX stock_movements_source_idx ON stock_movements(tenant_id, shop_id, source_type, source_id);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  invoice_number text NOT NULL,
  financial_year text,
  document_type text NOT NULL CHECK (document_type IN ('sale','purchase','sale_return','purchase_return')),
  document_date date NOT NULL,
  party_id uuid,
  party_name_snapshot text NOT NULL DEFAULT '',
  party_gstin_snapshot text NOT NULL DEFAULT '',
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  discount_total numeric(18,2) NOT NULL DEFAULT 0,
  tax_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0,
  sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  paid_amount numeric(18,2) NOT NULL DEFAULT 0,
  remaining_amount numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','part_paid','paid','cancelled','reversed')),
  payment_type text NOT NULL DEFAULT 'unpaid' CHECK (payment_type IN ('cash','bank','unpaid','mixed')),
  billing_mode text CHECK (billing_mode IS NULL OR billing_mode IN ('gst','non_gst')),
  notes text NOT NULL DEFAULT '',
  original_invoice_number text,
  source_challan_id uuid,
  source_quotation_id uuid,
  table_id uuid,
  order_type text CHECK (order_type IS NULL OR order_type IN ('dine_in','takeaway','delivery')),
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  posted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id) REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, document_type, invoice_number),
  CHECK (subtotal >= 0 AND total_amount >= 0 AND paid_amount >= 0 AND remaining_amount >= 0)
);

CREATE TABLE invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  line_number integer NOT NULL,
  item_id uuid,
  item_name_snapshot text NOT NULL,
  hsn_snapshot text NOT NULL DEFAULT '',
  quantity numeric(18,3) NOT NULL,
  unit text NOT NULL,
  unit_price numeric(18,4) NOT NULL,
  discount_amount numeric(18,2) NOT NULL DEFAULT 0,
  batch_number_snapshot text,
  expiry_date_snapshot date,
  manufacture_date_snapshot date,
  gst_rate numeric(7,3) NOT NULL DEFAULT 0,
  amount_before_tax numeric(18,2) NOT NULL,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL,
  extra_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (tenant_id, shop_id, invoice_id) REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, invoice_id, line_number),
  CHECK (quantity > 0)
);

CREATE TABLE invoice_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  title text NOT NULL,
  amount numeric(18,2) NOT NULL,
  charge_type text NOT NULL DEFAULT 'other',
  tax_treatment text,
  FOREIGN KEY (tenant_id, shop_id, invoice_id) REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  party_id uuid,
  payment_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('received','paid')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash','bank','upi','card','cheque','other')),
  reference_number text,
  notes text,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id) REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id)
);

CREATE TABLE payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  allocated_amount numeric(18,2) NOT NULL CHECK (allocated_amount > 0),
  FOREIGN KEY (tenant_id, shop_id, payment_id) REFERENCES payments(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, invoice_id) REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, payment_id, invoice_id)
);

CREATE TABLE misc_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  transaction_date date NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('expense','income')),
  category text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash','bank','upi','card','other')),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, legacy_id)
);

CREATE TABLE restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  table_number text NOT NULL,
  section text,
  capacity integer NOT NULL DEFAULT 2 CHECK (capacity > 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','occupied','reserved','cleaning')),
  active_order_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, table_number),
  UNIQUE (tenant_id, shop_id, legacy_id)
);

CREATE TABLE restaurant_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  table_id uuid,
  order_number text NOT NULL,
  order_type text NOT NULL CHECK (order_type IN ('dine_in','takeaway','delivery')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','billed','cancelled')),
  customer_party_id uuid,
  customer_name_snapshot text,
  notes text,
  extra_charges jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  opened_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, table_id) REFERENCES restaurant_tables(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, customer_party_id) REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, order_number)
);

ALTER TABLE restaurant_tables
  ADD CONSTRAINT restaurant_tables_active_order_fk
  FOREIGN KEY (tenant_id, shop_id, active_order_id)
  REFERENCES restaurant_orders(tenant_id, shop_id, id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE restaurant_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  order_id uuid NOT NULL,
  line_number integer NOT NULL,
  item_id uuid,
  item_name_snapshot text NOT NULL,
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,4) NOT NULL,
  portion_label text,
  modifiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  kitchen_station text,
  line_status text NOT NULL DEFAULT 'pending' CHECK (line_status IN ('pending','sent_to_kitchen','prepared','served','cancelled')),
  notes text,
  FOREIGN KEY (tenant_id, shop_id, order_id) REFERENCES restaurant_orders(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, order_id, line_number)
);

CREATE TABLE liquor_item_profiles (
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  item_id uuid NOT NULL,
  volume_ml integer NOT NULL CHECK (volume_ml > 0),
  base_unit text NOT NULL DEFAULT 'BTL' CHECK (base_unit = 'BTL'),
  bottles_per_case integer NOT NULL CHECK (bottles_per_case > 0),
  pack_description text,
  product_category text,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  compliance_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id, shop_id, item_id),
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE liquor_rate_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  party_id uuid,
  name text NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id) REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE liquor_rate_card_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  rate_card_id uuid NOT NULL,
  item_id uuid NOT NULL,
  rate_basis text NOT NULL CHECK (rate_basis IN ('bottle','case')),
  unit_rate numeric(18,2) NOT NULL CHECK (unit_rate >= 0),
  bottles_per_case_snapshot integer,
  FOREIGN KEY (tenant_id, shop_id, rate_card_id) REFERENCES liquor_rate_cards(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, rate_card_id, item_id, rate_basis)
);

CREATE TABLE liquor_purchase_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  receipt_number text NOT NULL,
  receipt_date date NOT NULL,
  supplier_party_id uuid,
  supplier_name_snapshot text NOT NULL DEFAULT '',
  supplier_reference text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  charges_total numeric(18,2) NOT NULL DEFAULT 0,
  tax_total numeric(18,2) NOT NULL DEFAULT 0,
  grand_total numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, supplier_party_id) REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, receipt_number)
);

CREATE TABLE liquor_purchase_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  item_id uuid NOT NULL,
  case_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK (case_quantity >= 0),
  loose_bottles numeric(18,3) NOT NULL DEFAULT 0 CHECK (loose_bottles >= 0),
  bottles_per_case_snapshot integer NOT NULL CHECK (bottles_per_case_snapshot > 0),
  received_bottles numeric(18,3) NOT NULL CHECK (received_bottles > 0),
  rate_basis text NOT NULL CHECK (rate_basis IN ('bottle','case')),
  unit_rate numeric(18,4) NOT NULL CHECK (unit_rate >= 0),
  line_cost numeric(18,2) NOT NULL CHECK (line_cost >= 0),
  landed_cost_per_bottle numeric(18,4),
  allocation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (tenant_id, shop_id, receipt_id) REFERENCES liquor_purchase_receipts(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE liquor_purchase_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  charge_category text NOT NULL CHECK (charge_category IN ('freight','hamali','loading','unloading','other')),
  description text,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  allocation_method text NOT NULL CHECK (allocation_method IN ('quantity','value','equal','manual')),
  tax_treatment text NOT NULL DEFAULT 'review_required' CHECK (tax_treatment IN ('creditable','non_creditable','withheld_receivable','informational','review_required')),
  source_reference text,
  FOREIGN KEY (tenant_id, shop_id, receipt_id) REFERENCES liquor_purchase_receipts(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE liquor_counter_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  sale_number text NOT NULL,
  business_date date NOT NULL,
  shift_name text,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('draft','posted','cancelled','reversed')),
  cash_total numeric(18,2) NOT NULL DEFAULT 0,
  upi_total numeric(18,2) NOT NULL DEFAULT 0,
  card_total numeric(18,2) NOT NULL DEFAULT 0,
  other_total numeric(18,2) NOT NULL DEFAULT 0,
  grand_total numeric(18,2) NOT NULL DEFAULT 0,
  linked_invoice_id uuid,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, linked_invoice_id) REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, sale_number)
);

CREATE TABLE liquor_counter_sale_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  counter_sale_id uuid NOT NULL,
  item_id uuid NOT NULL,
  bottle_quantity numeric(18,3) NOT NULL CHECK (bottle_quantity > 0),
  unit_rate numeric(18,2) NOT NULL CHECK (unit_rate >= 0),
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash','upi','card','other')),
  FOREIGN KEY (tenant_id, shop_id, counter_sale_id) REFERENCES liquor_counter_sales(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE liquor_daily_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  business_date date NOT NULL,
  shift_name text NOT NULL DEFAULT 'DAY',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','finalized','reversed')),
  opening_total_value numeric(18,2),
  calculated_closing_value numeric(18,2),
  physical_closing_value numeric(18,2),
  variance_value numeric(18,2),
  cash_total numeric(18,2) NOT NULL DEFAULT 0,
  upi_total numeric(18,2) NOT NULL DEFAULT 0,
  card_total numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  finalized_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, business_date, shift_name)
);

CREATE TABLE liquor_daily_closing_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  closing_id uuid NOT NULL,
  item_id uuid NOT NULL,
  opening_bottles numeric(18,3) NOT NULL DEFAULT 0,
  received_bottles numeric(18,3) NOT NULL DEFAULT 0,
  wholesale_bottles numeric(18,3) NOT NULL DEFAULT 0,
  counter_bottles numeric(18,3) NOT NULL DEFAULT 0,
  returns_in_bottles numeric(18,3) NOT NULL DEFAULT 0,
  returns_out_bottles numeric(18,3) NOT NULL DEFAULT 0,
  breakage_bottles numeric(18,3) NOT NULL DEFAULT 0,
  adjustment_bottles numeric(18,3) NOT NULL DEFAULT 0,
  calculated_closing_bottles numeric(18,3) NOT NULL DEFAULT 0,
  physical_closing_bottles numeric(18,3),
  variance_bottles numeric(18,3),
  unit_cost_snapshot numeric(18,4),
  FOREIGN KEY (tenant_id, shop_id, closing_id) REFERENCES liquor_daily_closings(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id) REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, closing_id, item_id)
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid,
  actor_user_id uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  reason text,
  before_snapshot jsonb,
  after_snapshot jsonb,
  request_id text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, shop_id) REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, idempotency_key),
  CHECK (expires_at > created_at)
);

COMMIT;

-- Follow-up migrations (not included in this initial draft):
-- 1. Quotations/challans/stock transfers/offers and loyalty ledgers after complete field mapping.
-- 2. RLS policies after authenticated request context design is implemented and tested.
-- 3. Triggers/procedures for updated_at, stock balance projection and audit events.
-- 4. Invoice/table/order cyclic links and exact document-posting transaction procedures.
-- 5. Financial-year invoice numbering and sequence locking.
-- 6. Add CHECK/partial indexes after reviewing actual business requirements and query patterns.
