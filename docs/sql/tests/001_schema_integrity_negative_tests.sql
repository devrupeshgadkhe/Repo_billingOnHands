-- Constraint-level negative tests for the draft schema.
-- Runs after migrations 001–018 in a disposable test database; all fixture rows roll back.

BEGIN;

INSERT INTO tenants (id, name, slug, client_id) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Schema Test Tenant', 'schema-test-tenant', 'CL-SCHEMA-TEST-001');

INSERT INTO app_users (id, email, password_hash, display_name) VALUES
  ('20000000-0000-4000-8000-000000000001', 'owner-a@example.invalid', 'test-hash', 'Owner A'),
  ('20000000-0000-4000-8000-000000000002', 'owner-b@example.invalid', 'test-hash', 'Owner B');

INSERT INTO tenant_memberships (tenant_id, user_id, role)
VALUES
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'owner'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'member');

INSERT INTO shops (id, tenant_id, name, code, business_type)
VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Shop A', 'A', 'general'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Shop B', 'B', 'general');

INSERT INTO shop_memberships (tenant_id, shop_id, user_id, role)
VALUES
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'shop_owner'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'shop_owner');

INSERT INTO items (id, tenant_id, shop_id, name, base_unit)
VALUES
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Item A', 'pcs'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Item B', 'pcs');

INSERT INTO godowns (id, tenant_id, shop_id, name)
VALUES
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Godown A'),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Godown B');

INSERT INTO item_batches (id, tenant_id, shop_id, item_id, batch_number)
VALUES
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'BATCH-A');

INSERT INTO parties (id, tenant_id, shop_id, name, party_type)
VALUES ('b0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Customer A', 'customer');

INSERT INTO invoices (id, tenant_id, shop_id, invoice_number, document_type, document_date, party_id, created_by)
VALUES
  ('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'A-INV-1', 'sale', CURRENT_DATE, 'b0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001');

INSERT INTO invoice_lines (tenant_id, shop_id, invoice_id, line_number, item_id, item_name_snapshot, quantity, unit, unit_price, amount_before_tax, total_amount)
VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 1, '40000000-0000-4000-8000-000000000001', 'Item A', 2, 'pcs', 10, 20, 20);

INSERT INTO payments (id, tenant_id, shop_id, party_id, payment_date, direction, amount, payment_mode, created_by)
VALUES ('c0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', CURRENT_DATE, 'received', 10, 'cash', '20000000-0000-4000-8000-000000000001');

INSERT INTO payment_allocations (tenant_id, shop_id, payment_id, invoice_id, allocated_amount)
VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 10);

INSERT INTO party_ledger_entries (tenant_id, shop_id, party_id, entry_date, entry_type, debit_amount, signed_amount, source_type, source_id, actor_user_id)
VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', CURRENT_DATE, 'sale_invoice', 20, 20, 'invoice', '70000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001');

INSERT INTO loyalty_ledger_entries (tenant_id, shop_id, party_id, entry_date, entry_type, points_delta, source_invoice_id, actor_user_id)
VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', CURRENT_DATE, 'earned', 2, '70000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001');

INSERT INTO stock_balances (tenant_id, shop_id, item_id, godown_id, batch_id, quantity)
VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 5);

INSERT INTO restaurant_tables (id, tenant_id, shop_id, table_number)
VALUES
  ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'T1'),
  ('80000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'T2');

INSERT INTO restaurant_orders (id, tenant_id, shop_id, table_id, order_number, order_type, status)
VALUES ('90000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 'ORD-1', 'dine_in', 'open');

INSERT INTO restaurant_orders (id, tenant_id, shop_id, table_id, order_number, order_type, status)
VALUES ('90000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000002', 'ORD-2', 'dine_in', 'open');

INSERT INTO stock_movements (id, tenant_id, shop_id, item_id, godown_id, movement_type, quantity_delta, unit, source_type)
VALUES ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'opening', 5, 'pcs', 'test');

DO $$
BEGIN
  -- Cross-shop item reference must be rejected.
  BEGIN
    INSERT INTO invoice_lines (tenant_id, shop_id, invoice_id, line_number, item_id, item_name_snapshot, quantity, unit, unit_price, amount_before_tax, total_amount)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 2, '40000000-0000-4000-8000-000000000002', 'Item B', 1, 'pcs', 10, 10, 10);
    RAISE EXCEPTION 'Expected cross-shop invoice item reference to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  -- Actor must belong to the same shop as the invoice.
  BEGIN
    INSERT INTO invoices (tenant_id, shop_id, invoice_number, document_type, document_date, created_by)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'A-INV-BAD-ACTOR', 'sale', CURRENT_DATE, '20000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Expected cross-shop invoice actor to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  -- Batch must belong to the same item as the stock balance.
  BEGIN
    INSERT INTO stock_balances (tenant_id, shop_id, item_id, godown_id, batch_id, quantity)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 1);
    RAISE EXCEPTION 'Expected mismatched item/batch stock balance to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  -- Only one active order may exist for a table.
  BEGIN
    INSERT INTO restaurant_orders (tenant_id, shop_id, table_id, order_number, order_type, status)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 'ORD-2', 'dine_in', 'open');
    RAISE EXCEPTION 'Expected second active table order to fail';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- Idempotency key cannot be reused inside the same shop.
  INSERT INTO idempotency_keys (tenant_id, shop_id, idempotency_key, request_hash, expires_at)
  VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'test-key', 'hash-1', now() + interval '1 day');

  BEGIN
    INSERT INTO idempotency_keys (tenant_id, shop_id, idempotency_key, request_hash, expires_at)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'test-key', 'hash-2', now() + interval '1 day');
    RAISE EXCEPTION 'Expected duplicate idempotency key to fail';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- A table cannot point at an active order belonging to another table.
  BEGIN
    UPDATE restaurant_tables
    SET active_order_id = '90000000-0000-4000-8000-000000000002'
    WHERE id = '80000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Expected table/order mismatch to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  -- A reversal cannot point to a movement from a different shop.
  BEGIN
    INSERT INTO stock_movements (tenant_id, shop_id, item_id, godown_id, movement_type, quantity_delta, unit, source_type, reversal_of)
    VALUES ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', 'reversal', -1, 'pcs', 'test', 'a0000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Expected cross-shop stock reversal to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END
$$;

ROLLBACK;
