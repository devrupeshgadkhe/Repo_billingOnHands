-- Billing On Hand — Phase 2 additive schema completion
-- Apply only AFTER 001_initial_schema_draft.sql on a disposable PostgreSQL 15+ database.
-- Design draft; NOT executed or production-approved.
-- This migration adds source-model areas omitted from 001 and supporting transaction metadata.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Shop onboarding and display/legal identity
-- ---------------------------------------------------------------------------

ALTER TABLE business_profiles
  ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS shop_install_metadata (
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  setup_status text NOT NULL DEFAULT 'pending'
    CHECK (setup_status IN ('pending','in_progress','completed','blocked')),
  setup_version integer NOT NULL DEFAULT 1 CHECK (setup_version > 0),
  completed_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, shop_id),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 2. Party and loyalty ledgers
-- Signed amount convention is intentionally explicit:
-- receivable/payable semantics are represented by entry_type + signed_amount.
-- The importer must translate legacy balance signs only after source behavior
-- is confirmed per party type.
-- ---------------------------------------------------------------------------

CREATE TABLE party_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  party_id uuid NOT NULL,
  entry_date date NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN (
    'opening_balance','sale_invoice','purchase_invoice','payment_received',
    'payment_made','sale_return','purchase_return','adjustment','reversal'
  )),
  debit_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  signed_amount numeric(18,2) NOT NULL,
  source_type text,
  source_id uuid,
  source_line_id uuid,
  description text NOT NULL DEFAULT '',
  actor_user_id uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  reversal_of uuid REFERENCES party_ledger_entries(id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, party_id)
    REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  CHECK (debit_amount = 0 OR credit_amount = 0)
);

CREATE INDEX party_ledger_party_date_idx
  ON party_ledger_entries(tenant_id, shop_id, party_id, entry_date, occurred_at);

CREATE INDEX party_ledger_source_idx
  ON party_ledger_entries(tenant_id, shop_id, source_type, source_id);

CREATE TABLE loyalty_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  party_id uuid NOT NULL,
  entry_date date NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN (
    'earned','redeemed','adjustment','expired','reversal'
  )),
  points_delta numeric(18,3) NOT NULL CHECK (points_delta <> 0),
  points_balance_after numeric(18,3),
  source_invoice_id uuid,
  source_reference text,
  description text NOT NULL DEFAULT '',
  actor_user_id uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  reversal_of uuid REFERENCES loyalty_ledger_entries(id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, party_id)
    REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, source_invoice_id)
    REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT
);

CREATE INDEX loyalty_ledger_party_date_idx
  ON loyalty_ledger_entries(tenant_id, shop_id, party_id, entry_date, occurred_at);

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS points_redeemed numeric(18,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS points_discount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS points_earned numeric(18,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scheme_discount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scheme_type_applied text,
  ADD COLUMN IF NOT EXISTS cashback_earned numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bogo_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS source_restaurant_order_id uuid;

-- ---------------------------------------------------------------------------
-- 3. Offer schemes and immutable applied-offer snapshots
-- ---------------------------------------------------------------------------

CREATE TABLE offer_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  name text NOT NULL,
  offer_type text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN (
    'all_items','item','category','brand','party','invoice'
  )),
  target_id text,
  discount_type text CHECK (discount_type IS NULL OR discount_type IN (
    'percentage','flat','free_item','cashback','points'
  )),
  discount_value numeric(18,4),
  minimum_quantity numeric(18,3),
  minimum_invoice_value numeric(18,2),
  maximum_discount numeric(18,2),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 100,
  configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE invoice_applied_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  offer_id uuid,
  offer_name_snapshot text NOT NULL,
  offer_type_snapshot text NOT NULL,
  target_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  benefit_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  discount_amount numeric(18,2) NOT NULL DEFAULT 0,
  awarded_items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id, invoice_id)
    REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, offer_id)
    REFERENCES offer_schemes(tenant_id, shop_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 4. Quotations
-- ---------------------------------------------------------------------------

CREATE TABLE quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  quotation_number text NOT NULL,
  quotation_date date NOT NULL,
  valid_until date,
  party_id uuid,
  party_name_snapshot text NOT NULL DEFAULT '',
  party_phone_snapshot text NOT NULL DEFAULT '',
  party_address_snapshot text NOT NULL DEFAULT '',
  party_gstin_snapshot text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft','sent','accepted','converted','rejected','expired','cancelled'
  )),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  discount_total numeric(18,2) NOT NULL DEFAULT 0,
  tax_total numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  terms text NOT NULL DEFAULT '',
  converted_invoice_id uuid,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id)
    REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, converted_invoice_id)
    REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, quotation_number),
  CHECK (valid_until IS NULL OR valid_until >= quotation_date)
);

CREATE TABLE quotation_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  line_number integer NOT NULL,
  item_id uuid,
  item_name_snapshot text NOT NULL,
  hsn_snapshot text NOT NULL DEFAULT '',
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,4) NOT NULL,
  discount_amount numeric(18,2) NOT NULL DEFAULT 0,
  gst_rate numeric(7,3) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL,
  extra_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (tenant_id, shop_id, quotation_id)
    REFERENCES quotations(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id)
    REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, quotation_id, line_number)
);

CREATE TABLE quotation_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  title text NOT NULL,
  amount numeric(18,2) NOT NULL,
  charge_type text NOT NULL DEFAULT 'other',
  tax_treatment text,
  FOREIGN KEY (tenant_id, shop_id, quotation_id)
    REFERENCES quotations(tenant_id, shop_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 5. Delivery challans
-- ---------------------------------------------------------------------------

CREATE TABLE delivery_challans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  challan_number text NOT NULL,
  challan_date date NOT NULL,
  purpose text NOT NULL CHECK (purpose IN (
    'dispatch','approval','job_work','branch_transfer','exhibition','other'
  )),
  party_id uuid,
  party_name_snapshot text NOT NULL DEFAULT '',
  party_address_snapshot text NOT NULL DEFAULT '',
  ship_to_snapshot text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft','pending','dispatched','converted','cancelled'
  )),
  vehicle_number text,
  transporter_name text,
  driver_name text,
  driver_phone text,
  lr_number text,
  eway_bill_number text,
  total_weight numeric(18,3),
  package_count numeric(18,3),
  hamali_amount numeric(18,2) NOT NULL DEFAULT 0,
  freight_amount numeric(18,2) NOT NULL DEFAULT 0,
  hamali_payer text CHECK (hamali_payer IS NULL OR hamali_payer IN ('sender','receiver','third_party')),
  freight_payer text CHECK (freight_payer IS NULL OR freight_payer IN ('sender','receiver','third_party')),
  notes text NOT NULL DEFAULT '',
  converted_invoice_id uuid,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, party_id)
    REFERENCES parties(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, converted_invoice_id)
    REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, challan_number)
);

CREATE TABLE challan_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  challan_id uuid NOT NULL,
  line_number integer NOT NULL,
  item_id uuid,
  godown_id uuid,
  item_name_snapshot text NOT NULL,
  hsn_snapshot text NOT NULL DEFAULT '',
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  batch_number_snapshot text,
  expiry_date_snapshot date,
  manufacture_date_snapshot date,
  line_notes text,
  FOREIGN KEY (tenant_id, shop_id, challan_id)
    REFERENCES delivery_challans(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id)
    REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, godown_id)
    REFERENCES godowns(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, challan_id, line_number)
);

CREATE TABLE challan_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  challan_id uuid NOT NULL,
  charge_type text NOT NULL CHECK (charge_type IN ('hamali','freight','packing','other')),
  payer text NOT NULL CHECK (payer IN ('sender','receiver','third_party')),
  amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  notes text,
  FOREIGN KEY (tenant_id, shop_id, challan_id)
    REFERENCES delivery_challans(tenant_id, shop_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 6. Stock transfers; posting creates paired stock movements atomically.
-- ---------------------------------------------------------------------------

CREATE TABLE stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  legacy_id text,
  voucher_number text NOT NULL,
  transfer_date date NOT NULL,
  source_godown_id uuid NOT NULL,
  destination_godown_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed','cancelled')),
  driver_name text,
  vehicle_number text,
  notes text,
  created_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  posted_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, source_godown_id)
    REFERENCES godowns(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, destination_godown_id)
    REFERENCES godowns(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, id),
  UNIQUE (tenant_id, shop_id, legacy_id),
  UNIQUE (tenant_id, shop_id, voucher_number),
  CHECK (source_godown_id <> destination_godown_id)
);

CREATE TABLE stock_transfer_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  line_number integer NOT NULL,
  item_id uuid NOT NULL,
  batch_id uuid,
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_cost_snapshot numeric(18,4),
  item_name_snapshot text NOT NULL,
  batch_number_snapshot text,
  expiry_date_snapshot date,
  FOREIGN KEY (tenant_id, shop_id, transfer_id)
    REFERENCES stock_transfers(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, item_id)
    REFERENCES items(tenant_id, shop_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, shop_id, batch_id)
    REFERENCES item_batches(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, transfer_id, line_number)
);

-- ---------------------------------------------------------------------------
-- 7. Restaurant order draft fidelity and charges
-- ---------------------------------------------------------------------------

ALTER TABLE restaurant_orders
  ADD COLUMN IF NOT EXISTS legacy_order_id text,
  ADD COLUMN IF NOT EXISTS legacy_invoice_number text,
  ADD COLUMN IF NOT EXISTS draft_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS invoice_id uuid,
  ADD COLUMN IF NOT EXISTS notes_snapshot text NOT NULL DEFAULT '';

ALTER TABLE restaurant_orders
  ADD CONSTRAINT restaurant_orders_invoice_fk
  FOREIGN KEY (tenant_id, shop_id, invoice_id)
  REFERENCES invoices(tenant_id, shop_id, id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS restaurant_orders_legacy_id_idx
  ON restaurant_orders(tenant_id, shop_id, legacy_order_id)
  WHERE legacy_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS restaurant_orders_invoice_idx
  ON restaurant_orders(tenant_id, shop_id, invoice_id)
  WHERE invoice_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS restaurant_orders_one_active_per_table_idx
  ON restaurant_orders(tenant_id, shop_id, table_id)
  WHERE table_id IS NOT NULL AND status IN ('open','submitted');

CREATE TABLE restaurant_order_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  order_id uuid NOT NULL,
  line_number integer NOT NULL,
  title text NOT NULL,
  amount numeric(18,2) NOT NULL,
  charge_type text NOT NULL DEFAULT 'other',
  tax_treatment text,
  payer_snapshot text,
  extra_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (tenant_id, shop_id, order_id)
    REFERENCES restaurant_orders(tenant_id, shop_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, order_id, line_number)
);

-- Preserve item availability as a distinct concept from is_active.
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true;

-- ---------------------------------------------------------------------------
-- 8. Transactional document numbering
-- Allocate numbers by locking the row in the same transaction as posting.
-- The application must not use MAX(number)+1.
-- ---------------------------------------------------------------------------

CREATE TABLE document_number_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  document_type text NOT NULL,
  financial_year text NOT NULL,
  prefix text NOT NULL DEFAULT '',
  next_number bigint NOT NULL DEFAULT 1 CHECK (next_number > 0),
  padding_width integer NOT NULL DEFAULT 4 CHECK (padding_width BETWEEN 1 AND 18),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, document_type, financial_year)
);

-- ---------------------------------------------------------------------------
-- 9. Reconciliation and import identity mapping
-- ---------------------------------------------------------------------------

CREATE TABLE migration_record_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  source_system text NOT NULL,
  source_collection text NOT NULL,
  source_legacy_id text NOT NULL,
  target_table text NOT NULL,
  target_id uuid NOT NULL,
  source_payload_hash text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, shop_id, source_system, source_collection, source_legacy_id)
);

CREATE TABLE migration_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  source_system text NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN (
    'created','dry_run','running','completed','failed','rolled_back'
  )),
  source_backup_reference text,
  started_at timestamptz,
  completed_at timestamptz,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shop_id)
    REFERENCES shops(tenant_id, id) ON DELETE RESTRICT
);

-- Cross-document references are added only after all participating tables exist.
ALTER TABLE invoices
  ADD CONSTRAINT invoices_source_challan_fk
  FOREIGN KEY (tenant_id, shop_id, source_challan_id)
  REFERENCES delivery_challans(tenant_id, shop_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_source_quotation_fk
  FOREIGN KEY (tenant_id, shop_id, source_quotation_id)
  REFERENCES quotations(tenant_id, shop_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_restaurant_table_fk
  FOREIGN KEY (tenant_id, shop_id, table_id)
  REFERENCES restaurant_tables(tenant_id, shop_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT invoices_source_restaurant_order_fk
  FOREIGN KEY (tenant_id, shop_id, source_restaurant_order_id)
  REFERENCES restaurant_orders(tenant_id, shop_id, id) ON DELETE RESTRICT;

-- A batch must belong to the same item as the balance/movement/transfer line.
CREATE UNIQUE INDEX item_batches_item_identity_idx
  ON item_batches(tenant_id, shop_id, item_id, id);

ALTER TABLE stock_balances
  ADD CONSTRAINT stock_balances_batch_item_fk
  FOREIGN KEY (tenant_id, shop_id, item_id, batch_id)
  REFERENCES item_batches(tenant_id, shop_id, item_id, id) ON DELETE RESTRICT;

ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_batch_item_fk
  FOREIGN KEY (tenant_id, shop_id, item_id, batch_id)
  REFERENCES item_batches(tenant_id, shop_id, item_id, id) ON DELETE RESTRICT;

ALTER TABLE stock_transfer_lines
  ADD CONSTRAINT stock_transfer_lines_batch_item_fk
  FOREIGN KEY (tenant_id, shop_id, item_id, batch_id)
  REFERENCES item_batches(tenant_id, shop_id, item_id, id) ON DELETE RESTRICT;

-- Reversal references must remain inside the same tenant and shop.
CREATE UNIQUE INDEX stock_movements_scope_id_idx
  ON stock_movements(tenant_id, shop_id, id);
CREATE UNIQUE INDEX party_ledger_scope_id_idx
  ON party_ledger_entries(tenant_id, shop_id, id);
CREATE UNIQUE INDEX loyalty_ledger_scope_id_idx
  ON loyalty_ledger_entries(tenant_id, shop_id, id);

ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_reversal_scope_fk
  FOREIGN KEY (tenant_id, shop_id, reversal_of)
  REFERENCES stock_movements(tenant_id, shop_id, id) ON DELETE RESTRICT;

ALTER TABLE party_ledger_entries
  ADD CONSTRAINT party_ledger_reversal_scope_fk
  FOREIGN KEY (tenant_id, shop_id, reversal_of)
  REFERENCES party_ledger_entries(tenant_id, shop_id, id) ON DELETE RESTRICT;

ALTER TABLE loyalty_ledger_entries
  ADD CONSTRAINT loyalty_ledger_reversal_scope_fk
  FOREIGN KEY (tenant_id, shop_id, reversal_of)
  REFERENCES loyalty_ledger_entries(tenant_id, shop_id, id) ON DELETE RESTRICT;

-- Actor identities must be members of the tenant and the specific shop.
-- Nullable actor columns remain optional; when present, membership is enforced.
ALTER TABLE invoices
  ADD CONSTRAINT invoices_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_actor_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, actor_user_id)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE payments
  ADD CONSTRAINT payments_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE misc_transactions
  ADD CONSTRAINT misc_transactions_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE restaurant_orders
  ADD CONSTRAINT restaurant_orders_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE quotations
  ADD CONSTRAINT quotations_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE delivery_challans
  ADD CONSTRAINT delivery_challans_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE stock_transfers
  ADD CONSTRAINT stock_transfers_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE party_ledger_entries
  ADD CONSTRAINT party_ledger_actor_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, actor_user_id)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE loyalty_ledger_entries
  ADD CONSTRAINT loyalty_ledger_actor_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, actor_user_id)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE liquor_purchase_receipts
  ADD CONSTRAINT liquor_purchase_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE liquor_counter_sales
  ADD CONSTRAINT liquor_counter_created_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, created_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;
ALTER TABLE liquor_daily_closings
  ADD CONSTRAINT liquor_closing_finalized_by_shop_member_fk
  FOREIGN KEY (tenant_id, shop_id, finalized_by)
  REFERENCES shop_memberships(tenant_id, shop_id, user_id) ON DELETE RESTRICT;

ALTER TABLE audit_logs
  ADD CONSTRAINT audit_logs_actor_tenant_member_fk
  FOREIGN KEY (tenant_id, actor_user_id)
  REFERENCES tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT;

-- If a table stores an active_order_id, that order must belong to that exact table.
CREATE UNIQUE INDEX restaurant_orders_table_order_identity_idx
  ON restaurant_orders(tenant_id, shop_id, table_id, id);

ALTER TABLE restaurant_tables
  ADD CONSTRAINT restaurant_tables_active_order_same_table_fk
  FOREIGN KEY (tenant_id, shop_id, id, active_order_id)
  REFERENCES restaurant_orders(tenant_id, shop_id, table_id, id)
  ON DELETE RESTRICT;

COMMIT;

-- Deliberately not included here:
-- * RLS policies (must follow verified auth context and role matrix).
-- * triggers/procedures for stock_balances and ledger projection maintenance.
-- * posting functions for invoices/challans/transfers/restaurant checkout.
-- * jurisdiction-specific liquor excise/tax calculations and statutory registers.
-- * production indexes selected from measured query plans.
