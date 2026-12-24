import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { challanLinesMatchInvoice, createInvoiceRouter, formatMoneyCents, formatSignedMoneyCents, isValidIsoDate, parseMoneyCents, parsePositiveMoneyCents, shouldCheckInvoiceStockAvailability, shouldPostInvoiceStock } from "./invoiceRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";
import type { InvoiceOfferCandidate } from "./invoiceOfferEngine.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const partyId = "40000000-0000-4000-8000-000000000001";
const godownId = "50000000-0000-4000-8000-000000000001";
const itemId = "60000000-0000-4000-8000-000000000001";

class InvoiceRouteClient implements CloudPgClient {
  readonly calls: string[] = [];
  readonly statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  released = false;

  constructor(
    readonly role = "viewer",
    readonly offers: InvoiceOfferCandidate[] = [],
    readonly loyaltyConfig: unknown = null,
    readonly loyaltyBalance = "0",
    readonly existingIdempotency?: { request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null },
    readonly reversalSchemaAvailable = false,
  ) {}

  async query<Row = unknown>(sql: string, values?: readonly unknown[]): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    this.statements.push({ sql, values });
    let rows: unknown[] = [];
    if (sql.includes("to_regclass('public.payment_reversals')")) rows = [{ available: this.reversalSchemaAvailable }];
    else if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: null }];
    else if (sql.includes("FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND document_type IN ('sale','purchase') FOR UPDATE")) rows = [{
      id: "90000000-0000-4000-8000-000000000002", document_type: "sale", invoice_number: "INV-PAY-001",
      party_id: partyId, paid_amount: "0.00", remaining_amount: "106.20", status: "posted", payment_type: "unpaid"
    }];
    else if (sql.includes("FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3")) rows = [{ id: "90000000-0000-4000-8000-000000000002", document_type: "sale" }];
    else if (sql.includes("FROM public.payment_allocations pa") && sql.includes("payment_allocation_reversals")) rows = [{
      id: "91000000-0000-4000-8000-000000000001", payment_date: "2026-12-22", direction: "received",
      amount: "250.00", payment_mode: "upi", reference_number: "UPI-REF-1", notes: "Advance",
      created_at: "2026-12-22T10:00:00.000Z", allocation_id: "93000000-0000-4000-8000-000000000001",
      allocated_amount: "250.00", reversed_allocated_amount: "40.00", net_allocated_amount: "210.00",
      reversals: [
        { id: "94000000-0000-4000-8000-000000000001", reversal_date: "2026-12-23", amount: "25.00", reason: "Customer refund" },
        { id: "94000000-0000-4000-8000-000000000002", reversal_date: "2026-12-24", amount: "15.00", reason: "Duplicate receipt" }
      ]
    }];
    else if (sql.includes("FROM public.payment_allocations pa")) rows = [{
      id: "91000000-0000-4000-8000-000000000001", payment_date: "2026-12-22", direction: "received",
      amount: "250.00", payment_mode: "upi", reference_number: "UPI-REF-1", notes: "Advance",
      created_at: "2026-12-22T10:00:00.000Z", allocation_id: "93000000-0000-4000-8000-000000000001",
      allocated_amount: "250.00", reversed_allocated_amount: "0.00", net_allocated_amount: "250.00", reversals: []
    }];
    else if (sql.includes("FROM public.invoices i")) rows = [{
      id: "90000000-0000-4000-8000-000000000002", invoice_number: "INV-OFFER-001", document_type: "sale",
      document_date: "2026-12-21", party_name_snapshot: "Test Customer", subtotal: "100.00",
      discount_total: "10.00", tax_total: "16.20", total_amount: "106.20", paid_amount: "0.00",
      remaining_amount: "106.20", status: "posted", payment_type: "unpaid", notes: null,
      applied_offer_name: "Snack promo 10%", applied_offer_type: "percentage_discount", applied_offer_discount: "10.00"
    }];
    else if (sql.includes("FROM public.shops")) rows = [{ business_type: "general", timezone: "Asia/Kolkata" }];
    else if (sql.includes("FROM public.shop_settings")) rows = this.loyaltyConfig === null ? [] : [{ setting_value: this.loyaltyConfig }];
    else if (sql.includes("SUM(points_delta)") && sql.includes("loyalty_ledger_entries")) rows = [{ balance: this.loyaltyBalance }];
    else if (sql.includes("FROM public.parties")) rows = [{ id: partyId, name: "Test Customer", gstin: null, state: "Maharashtra", party_type: "customer" }];
    else if (sql.includes("FROM public.godowns")) rows = [{ id: godownId }];
    else if (sql.includes("FROM public.business_profiles")) rows = [{ state: "Maharashtra" }];
    else if (sql.includes("FROM public.items")) rows = [{ id: itemId, name: "Sample item", hsn: null, base_unit: "pcs", purchase_price: "50.00", sale_price: "100.00", gst_rate: "18.000", track_stock: false, category: "snacks", brand: "acme" }];
    else if (sql.includes("FROM public.offer_schemes")) rows = this.offers;
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) rows = this.existingIdempotency ? [] : [{ id: "90000000-0000-4000-8000-000000000001" }];
    else if (sql.startsWith("SELECT request_hash,response_status,response_body FROM public.idempotency_keys")) rows = this.existingIdempotency ? [this.existingIdempotency] : [];
    else if (sql.startsWith("INSERT INTO public.payments")) rows = [{ id: "92000000-0000-4000-8000-000000000001" }];
    else if (sql.startsWith("INSERT INTO public.invoices")) rows = [{ id: "90000000-0000-4000-8000-000000000002" }];
    else if (sql.startsWith("INSERT INTO public.invoice_lines")) rows = [{ id: "90000000-0000-4000-8000-000000000003" }];
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class InvoiceRoutePool implements CloudPgPool {
  readonly client: InvoiceRouteClient;
  connections = 0;
  constructor(role = "viewer", offers: InvoiceOfferCandidate[] = [], loyaltyConfig: unknown = null, loyaltyBalance = "0", existingIdempotency?: InvoiceRouteClient["existingIdempotency"], reversalSchemaAvailable = false) {
    this.client = new InvoiceRouteClient(role, offers, loyaltyConfig, loyaltyBalance, existingIdempotency, reversalSchemaAvailable);
  }
  async connect() { this.connections += 1; return this.client; }
}

async function postInvoice(
  body: unknown,
  key = "invoice-route-test-000001",
  role = "viewer",
  offers: InvoiceOfferCandidate[] = [],
  loyaltyConfig: unknown = null,
  loyaltyBalance = "0",
  existingIdempotency?: InvoiceRouteClient["existingIdempotency"],
) {
  const pool = new InvoiceRoutePool(role, offers, loyaltyConfig, loyaltyBalance, existingIdempotency);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/invoices`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function getInvoicePayments(role = "accountant", invoice = "90000000-0000-4000-8000-000000000002", reversalSchemaAvailable = false) {
  const pool = new InvoiceRoutePool(role, [], null, "0", undefined, reversalSchemaAvailable);
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/invoices/${invoice}/payments`);
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function postInvoicePayment(body: unknown, key = "invoice-payment-route-test-000001", role = "cashier") {
  const pool = new InvoiceRoutePool(role);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/invoices/90000000-0000-4000-8000-000000000002/payments`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function getInvoiceList(role = "manager") {
  const pool = new InvoiceRoutePool(role);
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/invoices?documentType=sale`);
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("invoice creation denies a viewer before idempotency or invoice writes", async () => {
  const result = await postInvoice({
    documentType: "sale",
    invoiceNumber: "INV-TEST-001",
    invoiceDate: "2026-12-20",
    partyId,
    godownId,
    billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  });

  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.idempotency_keys")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("invoice creation rejects malformed document bodies before opening a database transaction", async () => {
  const result = await postInvoice([]);

  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});


test("invoice creation rejects impossible calendar dates before opening a database transaction", async () => {
  for (const invoiceDate of ["2026-02-30", "2026-04-31", "2025-02-29", "2026-13-01"]) {
    const result = await postInvoice({
      documentType: "sale", invoiceNumber: "INV-INVALID-DATE", invoiceDate, partyId, godownId,
      billingMode: "gst", lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
    });
    assert.equal(result.status, 400, invoiceDate);
    assert.equal(result.pool.connections, 0, invoiceDate);
    assert.equal(result.pool.client.calls.length, 0, invoiceDate);
  }
});

test("invoice creation accepts a real leap-day date through input validation", async () => {
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LEAP-DATE", invoiceDate: "2024-02-29", partyId, godownId,
    billingMode: "gst", lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  });
  assert.equal(result.status, 403);
  assert.equal(result.pool.connections, 1);
});

test("challan conversion validates every source line and the dispatch godown", () => {
  const invoiceLines = [
    { itemId, quantity: "2", unitPrice: "125.00", gstRate: "5", discountAmount: "0" },
    { itemId: "60000000-0000-4000-8000-000000000002", quantity: "1.5", unitPrice: "40.00", gstRate: "0", discountAmount: "0" }
  ];
  const sourceLines = [
    { item_id: itemId, godown_id: godownId, quantity: "2.000", unit_price: "125.0000", gst_rate: "5.000" },
    { item_id: "60000000-0000-4000-8000-000000000002", godown_id: godownId, quantity: "1.500", unit_price: "40.0000", gst_rate: "0.000" }
  ];
  assert.equal(challanLinesMatchInvoice(invoiceLines, sourceLines, godownId), true);
  assert.equal(challanLinesMatchInvoice(invoiceLines.slice(0, 1), sourceLines, godownId), false);
  assert.equal(challanLinesMatchInvoice(invoiceLines, sourceLines.map((line, index) => index ? { ...line, godown_id: "50000000-0000-4000-8000-000000000002" } : line), godownId), false);
  assert.equal(challanLinesMatchInvoice(invoiceLines, sourceLines.map((line, index) => index ? { ...line, quantity: "1.000" } : line), godownId), false);
  assert.equal(challanLinesMatchInvoice(invoiceLines.map((line, index) => index ? { ...line, discountAmount: "1" } : line), sourceLines, godownId), false);
});

test("invoice stock is posted only for ordinary sales, never for challan conversions", () => {
  assert.equal(shouldCheckInvoiceStockAvailability("sale", null), true);
  assert.equal(shouldCheckInvoiceStockAvailability("sale", "70000000-0000-4000-8000-000000000001"), false);
  assert.equal(shouldCheckInvoiceStockAvailability("purchase", null), false);
  assert.equal(shouldPostInvoiceStock("sale", null), true);
  assert.equal(shouldPostInvoiceStock("sale", "70000000-0000-4000-8000-000000000001"), false);
  assert.equal(shouldPostInvoiceStock("purchase", null), true);
});


test("sale invoice applies an eligible offer, recalculates GST and persists an auditable allocation", async () => {
  const promotion: InvoiceOfferCandidate = {
    id: "80000000-0000-4000-8000-000000000001",
    name: "Snack promo 10%",
    offer_type: "percentage_discount",
    target_type: "all_items",
    target_id: null,
    discount_type: "percentage",
    discount_value: "10",
    minimum_quantity: "0",
    minimum_invoice_value: "0",
    maximum_discount: null,
    starts_at: "2026-12-01",
    ends_at: "2026-12-31",
    priority: 1,
  };
  const result = await postInvoice({
    documentType: "sale",
    invoiceNumber: "INV-OFFER-001",
    invoiceDate: "2026-12-21",
    partyId,
    godownId,
    billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "18" }],
  }, "invoice-offer-test-000001", "manager", [promotion]);

  assert.equal(result.status, 201);
  const invoice = (result.body as { invoice: Record<string, unknown> }).invoice;
  assert.equal(invoice.discountTotal, "10.00");
  assert.equal(invoice.taxTotal, "16.20");
  assert.equal(invoice.totalAmount, "106.20");
  assert.deepEqual(invoice.appliedOffer, {
    id: promotion.id,
    name: promotion.name,
    type: promotion.offer_type,
    discountAmount: "10.00",
  });

  const invoiceInsert = result.pool.client.statements.find(entry => entry.sql.startsWith("INSERT INTO public.invoices"));
  assert.equal(invoiceInsert?.values?.[9], "10.00");
  assert.equal(invoiceInsert?.values?.[10], "16.20");
  assert.equal(invoiceInsert?.values?.[14], "106.20");

  const appliedOfferInsert = result.pool.client.statements.find(entry => entry.sql.startsWith("INSERT INTO public.invoice_applied_offers"));
  assert.ok(appliedOfferInsert);
  assert.equal(appliedOfferInsert?.values?.[8], "10.00");
  const lineInsert = result.pool.client.statements.find(entry => entry.sql.startsWith("INSERT INTO public.invoice_lines"));
  assert.equal(lineInsert?.values?.[10], "10.00");
  assert.equal(lineInsert?.values?.[12], "90.00");
  assert.equal(lineInsert?.values?.[13], "16.20");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.idempotency_keys")), true);
  assert.equal(result.pool.client.calls.includes("COMMIT"), true);
  assert.equal(result.pool.client.released, true);
});

test("invoice history returns the applied promotion snapshot for display", async () => {
  const result = await getInvoiceList();
  assert.equal(result.status, 200);
  const items = (result.body as { items: Array<Record<string, unknown>> }).items;
  assert.equal(items.length, 1);
  assert.equal(items[0]?.applied_offer_name, "Snack promo 10%");
  assert.equal(items[0]?.applied_offer_type, "percentage_discount");
  assert.equal(items[0]?.applied_offer_discount, "10.00");
  assert.ok(result.pool.client.calls.some(sql => sql.includes("LEFT JOIN LATERAL") && sql.includes("public.invoice_applied_offers")));
});

test("sales invoice awards configured points on gross merchandise value and records an atomic ledger entry", async () => {
  const loyaltyConfig = {
    enabled: true,
    pointsPer100Rupees: 1.5,
    redemptionRate: 1,
    minPointsToRedeem: 10,
    maxRedemptionPercentage: 50,
    expiryDays: 365
  };
  const result = await postInvoice({
    documentType: "sale",
    invoiceNumber: "INV-LOYALTY-EARN-001",
    invoiceDate: "2026-12-21",
    partyId,
    godownId,
    billingMode: "gst",
    lines: [{ itemId, quantity: "2", unitPrice: "100", discountAmount: "25", gstRate: "18" }]
  }, "invoice-loyalty-earn-0001", "manager", [], loyaltyConfig, "4.250");

  assert.equal(result.status, 201, JSON.stringify(result.body));
  const invoice = (result.body as { invoice: Record<string, unknown> }).invoice;
  assert.equal(invoice.pointsEarned, "3.000");

  const invoiceInsert = result.pool.client.statements.find(entry => entry.sql.startsWith("INSERT INTO public.invoices"));
  assert.ok(invoiceInsert?.sql.includes("points_earned"));
  assert.equal(invoiceInsert?.values?.[23], "3.000");

  const ledgerInsert = result.pool.client.statements.find(entry => entry.sql.startsWith("INSERT INTO public.loyalty_ledger_entries"));
  assert.ok(ledgerInsert);
  assert.match(ledgerInsert?.sql ?? "", /'earned'/);
  assert.deepEqual(ledgerInsert?.values?.slice(3), [
    "2026-12-21", "3.000", "7.250",
    "90000000-0000-4000-8000-000000000002", "INV-LOYALTY-EARN-001",
    "Points earned on sales invoice INV-LOYALTY-EARN-001", userId
  ]);
  const lockIndex = result.pool.client.calls.findIndex(sql => sql.includes("FROM public.parties") && sql.includes("FOR UPDATE"));
  const balanceIndex = result.pool.client.calls.findIndex(sql => sql.includes("SUM(points_delta)") && sql.includes("loyalty_ledger_entries"));
  const ledgerIndex = result.pool.client.calls.findIndex(sql => sql.startsWith("INSERT INTO public.loyalty_ledger_entries"));
  assert.ok(lockIndex >= 0 && balanceIndex > lockIndex && ledgerIndex > balanceIndex);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("sales invoice does not award points when the shop has disabled its loyalty program", async () => {
  const loyaltyConfig = {
    enabled: false,
    pointsPer100Rupees: 2,
    redemptionRate: 1,
    minPointsToRedeem: 10,
    maxRedemptionPercentage: 50,
    expiryDays: 365
  };
  const result = await postInvoice({
    documentType: "sale",
    invoiceNumber: "INV-LOYALTY-OFF-001",
    invoiceDate: "2026-12-21",
    partyId,
    godownId,
    billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "500", discountAmount: "0", gstRate: "0" }]
  }, "invoice-loyalty-off-0001", "manager", [], loyaltyConfig);

  assert.equal(result.status, 201, JSON.stringify(result.body));
  const invoice = (result.body as { invoice: Record<string, unknown> }).invoice;
  assert.equal(invoice.pointsEarned, "0.000");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.loyalty_ledger_entries")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FOR UPDATE") && sql.includes("public.parties")), false);
});


test("sales invoice redeems loyalty points atomically, discounts taxable lines and recalculates GST", async () => {
  const config = { enabled: true, pointsPer100Rupees: 1.5, redemptionRate: 1, minPointsToRedeem: 10, maxRedemptionPercentage: 50, expiryDays: 365 };
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LOYALTY-REDEEM-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", pointsToRedeem: "20",
    lines: [{ itemId, quantity: "2", unitPrice: "100", discountAmount: "25", gstRate: "18" }]
  }, "invoice-loyalty-redeem-0001", "manager", [], config, "100.000");
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const invoice = (result.body as { invoice: Record<string, unknown> }).invoice;
  assert.equal(invoice.pointsRedeemed, "20.000");
  assert.equal(invoice.pointsDiscount, "20.00");
  assert.equal(invoice.pointsEarned, "3.000");
  assert.equal(invoice.totalAmount, "182.90");
  const insert = result.pool.client.statements.find(x => x.sql.startsWith("INSERT INTO public.invoices"));
  assert.ok(insert?.sql.includes("points_redeemed") && insert.sql.includes("points_discount"));
  assert.deepEqual(insert?.values?.slice(23), ["3.000", "20.000", "20.00"]);
  const ledger = result.pool.client.statements.filter(x => x.sql.startsWith("INSERT INTO public.loyalty_ledger_entries"));
  assert.equal(ledger.length, 2);
  assert.match(ledger[0]?.sql ?? "", /'redeemed'/);
  assert.equal(ledger[0]?.values?.[4], "-20.000");
  assert.equal(ledger[0]?.values?.[5], "80.000");
  assert.match(ledger[1]?.sql ?? "", /'earned'/);
  assert.equal(ledger[1]?.values?.[4], "3.000");
  assert.equal(ledger[1]?.values?.[5], "83.000");
});

test("loyalty redemption rejects insufficient balance and non-sales documents", async () => {
  const config = { enabled: true, pointsPer100Rupees: 1, redemptionRate: 1, minPointsToRedeem: 10, maxRedemptionPercentage: 50, expiryDays: 365 };
  const insufficient = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LOYALTY-LOW-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", pointsToRedeem: "20",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  }, "invoice-loyalty-low-00001", "manager", [], config, "10.000");
  assert.equal(insufficient.status, 409);
  assert.equal(insufficient.pool.client.calls.some(x => x.startsWith("INSERT INTO public.invoices")), false);

  const purchase = await postInvoice({
    documentType: "purchase", invoiceNumber: "PUR-LOYALTY-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", pointsToRedeem: "10",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  });
  assert.equal(purchase.status, 400);
  assert.equal(purchase.pool.connections, 0);
});


test("loyalty redemption enforces the configured minimum and maximum discount", async () => {
  const config = { enabled: true, pointsPer100Rupees: 1, redemptionRate: 1, minPointsToRedeem: 10, maxRedemptionPercentage: 50, expiryDays: 365 };
  const base = {
    documentType: "sale", invoiceDate: "2026-12-21", partyId, godownId, billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  };
  const belowMinimum = await postInvoice({
    ...base, invoiceNumber: "INV-LOYALTY-MIN-001", pointsToRedeem: "9.999"
  }, "invoice-loyalty-min-00001", "manager", [], config, "100.000");
  assert.equal(belowMinimum.status, 400);
  assert.match(String((belowMinimum.body as { error?: string }).error), /Minimum redemption/);
  assert.equal(belowMinimum.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);

  const aboveMaximum = await postInvoice({
    ...base, invoiceNumber: "INV-LOYALTY-CAP-001", pointsToRedeem: "60"
  }, "invoice-loyalty-cap-00001", "manager", [], config, "100.000");
  assert.equal(aboveMaximum.status, 400);
  assert.match(String((aboveMaximum.body as { error?: string }).error), /maximum allowed invoice discount/);
  assert.equal(aboveMaximum.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
});

test("loyalty redemption is rejected when the shop loyalty program is disabled", async () => {
  const config = { enabled: false, pointsPer100Rupees: 1, redemptionRate: 1, minPointsToRedeem: 10, maxRedemptionPercentage: 50, expiryDays: 365 };
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LOYALTY-DISABLED-REDEEM", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", pointsToRedeem: "10",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  }, "invoice-loyalty-disabled-0001", "manager", [], config, "100.000");
  assert.equal(result.status, 400);
  assert.match(String((result.body as { error?: string }).error), /Loyalty is disabled/);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
});

test("loyalty redemption allocates a one-cent discount deterministically across multiple lines", async () => {
  const config = { enabled: true, pointsPer100Rupees: 0.01, redemptionRate: 0.01, minPointsToRedeem: 1, maxRedemptionPercentage: 50, expiryDays: 365 };
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LOYALTY-ROUND-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", pointsToRedeem: "1",
    lines: [
      { itemId, quantity: "1", unitPrice: "1.00", discountAmount: "0", gstRate: "18" },
      { itemId, quantity: "1", unitPrice: "2.00", discountAmount: "0", gstRate: "18" }
    ]
  }, "invoice-loyalty-round-0001", "manager", [], config, "10.000");

  assert.equal(result.status, 201, JSON.stringify(result.body));
  const invoice = (result.body as { invoice: Record<string, unknown> }).invoice;
  assert.equal(invoice.discountTotal, "0.01");
  assert.equal(invoice.taxTotal, "0.54");
  assert.equal(invoice.totalAmount, "3.53");

  const lineInserts = result.pool.client.statements.filter(entry => entry.sql.startsWith("INSERT INTO public.invoice_lines"));
  assert.equal(lineInserts.length, 2);
  assert.equal(lineInserts[0]?.values?.[12], "1.00");
  assert.equal(lineInserts[1]?.values?.[12], "1.99");
  assert.equal(lineInserts[0]?.values?.[13], "0.18");
  assert.equal(lineInserts[1]?.values?.[13], "0.36");
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("loyalty redemption is rejected for dispatched Delivery Challan conversions before database access", async () => {
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-LOYALTY-CHALLAN-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", sourceChallanId: "70000000-0000-4000-8000-000000000001",
    pointsToRedeem: "10",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  }, "invoice-loyalty-challan-0001");

  assert.equal(result.status, 400);
  assert.match(String((result.body as { error?: string }).error), /direct sales invoices/);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});


test("invoice creation replays the original response for an identical idempotency key without repeating writes", async () => {
  const request = {
    documentType: "sale", invoiceNumber: "INV-REPLAY-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst", notes: "", sourceChallanId: null,
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "18" }],
    payments: []
  };
  const requestHash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const replayBody = { invoice: { id: "90000000-0000-4000-8000-000000000002", invoiceNumber: "INV-REPLAY-001", totalAmount: "118.00" } };
  const result = await postInvoice({
    documentType: request.documentType, invoiceNumber: request.invoiceNumber, invoiceDate: request.invoiceDate,
    partyId, godownId, billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "18" }]
  }, "invoice-replay-key-000001", "manager", [], null, "0", {
    request_hash: requestHash, response_status: 201, response_body: replayBody
  });

  assert.equal(result.status, 201);
  assert.deepEqual(result.body, replayBody);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoice_lines")), false);
  assert.equal(result.pool.client.calls.includes("COMMIT"), true);
});

test("invoice creation rejects an idempotency key reused for a different request without repeating writes", async () => {
  const result = await postInvoice({
    documentType: "sale", invoiceNumber: "INV-CONFLICT-001", invoiceDate: "2026-12-21",
    partyId, godownId, billingMode: "gst",
    lines: [{ itemId, quantity: "1", unitPrice: "100", discountAmount: "0", gstRate: "18" }]
  }, "invoice-conflict-key-0001", "manager", [], null, "0", {
    request_hash: "a".repeat(64), response_status: 201, response_body: { invoice: { id: "previous-invoice" } }
  });

  assert.equal(result.status, 409);
  assert.match(String((result.body as { error?: string }).error), /Idempotency key conflict/);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoice_lines")), false);
});


test("invoice payment history returns only allocated payments for the authorized invoice", async () => {
  const result = await getInvoicePayments();
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.items, [{
    id: "91000000-0000-4000-8000-000000000001",
    payment_date: "2026-12-22",
    direction: "received",
    amount: "250.00",
    payment_mode: "upi",
    reference_number: "UPI-REF-1",
    notes: "Advance",
    created_at: "2026-12-22T10:00:00.000Z",
    allocation_id: "93000000-0000-4000-8000-000000000001",
    allocated_amount: "250.00",
    reversed_allocated_amount: "0.00",
    net_allocated_amount: "250.00",
    reversals: []
  }]);
  const query = result.pool.client.statements.find(x => x.sql.includes("FROM public.payment_allocations pa"));
  assert.ok(query);
  assert.match(query.sql, /pa\.tenant_id=\$1 AND pa\.shop_id=\$2 AND pa\.invoice_id=\$3/);
  assert.equal(result.pool.client.calls.some(sql => /^(INSERT|UPDATE|DELETE) /i.test(sql)), false);
});

test("invoice payment history returns reversal details and net allocation when migration 026 is available", async () => {
  const result = await getInvoicePayments("accountant", "90000000-0000-4000-8000-000000000002", true);
  assert.equal(result.status, 200);
  const items = (result.body as { items: Array<Record<string, unknown>> }).items;
  assert.equal(items.length, 1);
  assert.equal(items[0]?.allocated_amount, "250.00");
  assert.equal(items[0]?.reversed_allocated_amount, "40.00");
  assert.equal(items[0]?.net_allocated_amount, "210.00");
  assert.deepEqual(items[0]?.reversals, [
    { id: "94000000-0000-4000-8000-000000000001", reversal_date: "2026-12-23", amount: "25.00", reason: "Customer refund" },
    { id: "94000000-0000-4000-8000-000000000002", reversal_date: "2026-12-24", amount: "15.00", reason: "Duplicate receipt" }
  ]);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("LEFT JOIN public.payment_allocation_reversals")), true);
  assert.equal(result.pool.client.calls.some(sql => /^(INSERT|UPDATE|DELETE) /i.test(sql)), false);
});

test("cashier can view sales payment history without operational report access", async () => {
  const result = await getInvoicePayments("cashier");
  assert.equal(result.status, 200);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.payment_allocations pa")), true);
});

test("invoice payment history denies users without payment capability", async () => {
  const result = await getInvoicePayments("viewer");
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.payment_allocations pa")), false);
});

test("invoice payment history validates identifiers before opening a database transaction", async () => {
  const result = await getInvoicePayments("owner", "not-a-uuid");
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});


test("invoice payment endpoint rejects invalid dates and amounts before opening a transaction", async () => {
  const invalidPayments = [
    { paymentDate: "2026-02-30", amount: "10.00", paymentMode: "cash" },
    { paymentDate: "2026-12-22", amount: "0", paymentMode: "cash" },
    { paymentDate: "2026-12-22", amount: "-1.00", paymentMode: "cash" },
    { paymentDate: "2026-12-22", amount: "1.001", paymentMode: "cash" },
    { paymentDate: "2026-12-22", amount: "10.00", paymentMode: "crypto" },
    { paymentDate: "2026-12-22", amount: "10.00", paymentMode: "cash", unsupported: true }
  ];

  for (const body of invalidPayments) {
    const result = await postInvoicePayment(body);
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.equal(result.pool.connections, 0, JSON.stringify(body));
    assert.equal(result.pool.client.calls.length, 0, JSON.stringify(body));
  }
});

test("invoice payment endpoint posts exact cents and updates the invoice and party ledger atomically", async () => {
  const result = await postInvoicePayment({
    paymentDate: "2026-12-22",
    amount: "0.01",
    paymentMode: "upi",
    referenceNumber: "UPI-TEST-1",
    notes: "One paisa precision test"
  });

  assert.equal(result.status, 201);
  assert.deepEqual(result.body.payment, {
    id: "92000000-0000-4000-8000-000000000001",
    invoiceId: "90000000-0000-4000-8000-000000000002",
    invoiceNumber: "INV-PAY-001",
    paymentDate: "2026-12-22",
    amount: "0.01",
    paymentMode: "upi",
    paidAmount: "0.01",
    remainingAmount: "106.19",
    status: "part_paid"
  });
  const paymentInsert = result.pool.client.statements.find(x => x.sql.startsWith("INSERT INTO public.payments"));
  assert.equal(paymentInsert?.values?.[5], "0.01");
  const invoiceUpdate = result.pool.client.statements.find(x => x.sql.startsWith("UPDATE public.invoices SET paid_amount"));
  assert.deepEqual(invoiceUpdate?.values?.slice(3, 7), ["0.01", "106.19", "part_paid", "bank"]);
  const partyLedger = result.pool.client.statements.find(x => x.sql.startsWith("INSERT INTO public.party_ledger_entries"));
  assert.equal(partyLedger?.values?.[7], "-0.01");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.payment_allocations")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("invoice.payment.posted")), true);
});

test("invoice payment endpoint denies a stock-only role without payment capability", async () => {
  const result = await postInvoicePayment({
    paymentDate: "2026-12-22",
    amount: "1.00",
    paymentMode: "cash"
  }, "invoice-payment-denied-000001", "stock_operator");

  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.payments")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.payment_allocations")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.party_ledger_entries")), false);
});

test("invoice payment endpoint rejects overpayment without creating financial entries", async () => {
  const result = await postInvoicePayment({
    paymentDate: "2026-12-22",
    amount: "106.21",
    paymentMode: "cash"
  });

  assert.equal(result.status, 409);
  assert.equal(result.body.error, "Payment cannot exceed the outstanding invoice balance.");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.payments")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.payment_allocations")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.party_ledger_entries")), false);
});

test("invoice payment endpoint requires an idempotency key before opening a transaction", async () => {
  const result = await postInvoicePayment(
    { paymentDate: "2026-12-22", amount: "10.00", paymentMode: "cash" },
    ""
  );
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});

test("positive payment money parsing rejects zero and preserves exact cents", () => {
  assert.equal(parsePositiveMoneyCents("0"), null);
  assert.equal(parsePositiveMoneyCents("0.00"), null);
  assert.equal(parsePositiveMoneyCents("0.01"), 1n);
  assert.equal(parsePositiveMoneyCents("12.30"), 1230n);
  assert.equal(parsePositiveMoneyCents("1.001"), null);
  assert.equal(parsePositiveMoneyCents("-0.01"), null);
});

test("signed report money formatting preserves exact cents for negative and large totals", () => {
  assert.equal(formatSignedMoneyCents(0n), "0.00");
  assert.equal(formatSignedMoneyCents(1n), "0.01");
  assert.equal(formatSignedMoneyCents(-1n), "-0.01");
  assert.equal(formatSignedMoneyCents(-123456789012345678n), "-1234567890123456.78");
  assert.equal(formatSignedMoneyCents(999999999999999999n), "9999999999999999.99");
});

test("payment money parsing uses exact integer cents and rejects unsupported precision", () => {
  assert.equal(parseMoneyCents("0"), 0n);
  assert.equal(parseMoneyCents("0.01"), 1n);
  assert.equal(parseMoneyCents("125.5"), 12550n);
  assert.equal(parseMoneyCents("99999999999999.99"), 9999999999999999n);
  assert.equal(parseMoneyCents("01.00"), null);
  assert.equal(parseMoneyCents("1.001"), null);
  assert.equal(parseMoneyCents("-1.00"), null);
  assert.equal(parseMoneyCents("1e2"), null);
  assert.equal(formatMoneyCents(0n), "0.00");
  assert.equal(formatMoneyCents(1n), "0.01");
  assert.equal(formatMoneyCents(12550n), "125.50");
  assert.equal(formatMoneyCents(9999999999999999n), "99999999999999.99");
  assert.throws(() => formatMoneyCents(-1n), RangeError);
});

test("strict ISO calendar validation rejects normalized and impossible payment dates", () => {
  assert.equal(isValidIsoDate("2026-12-22"), true);
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(isValidIsoDate("2025-02-29"), false);
  assert.equal(isValidIsoDate("2026-02-30"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("2026-04-31"), false);
  assert.equal(isValidIsoDate("22-12-2026"), false);
});


class InvoiceSummaryClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;
  constructor(private readonly invalidSales = false, private readonly reversalSchemaAvailable = false) {}
  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    let rows: unknown[] = [];
    if (sql.includes("to_regclass('public.payment_reversals')")) rows = [{ available: this.reversalSchemaAvailable }];
    else if (sql.includes("FROM public.payments p")) rows = [
      { payment_id: "91000000-0000-4000-8000-000000000001", payment_date: "2026-12-01", direction: "received", payment_mode: "cash", amount: "100.00" },
      { payment_id: "91000000-0000-4000-8000-000000000002", payment_date: "2026-11-20", direction: "received", payment_mode: "upi", amount: "20.00" }
    ];
    else if (sql.includes("FROM public.payment_reversals WHERE")) rows = [
      { reversal_id: "92000000-0000-4000-8000-000000000001", payment_id: "91000000-0000-4000-8000-000000000001", reversal_date: "2026-12-10", amount: "25.00" },
      { reversal_id: "92000000-0000-4000-8000-000000000002", payment_id: "91000000-0000-4000-8000-000000000002", reversal_date: "2026-12-11", amount: "5.00" }
    ];
    else if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: "shop_owner", permissions: null }];
    else if (sql.includes("FROM public.shops")) rows = [{ business_type: "general", timezone: "Asia/Kolkata" }];
    else if (sql.includes("AS revenue FROM public.invoices")) rows = [{ revenue: this.invalidSales ? "not-money" : "90071992547409.91" }];
    else if (sql.includes("AS amount FROM public.invoices")) rows = [{ amount: "2.00" }];
    else if (sql.includes("FROM public.stock_movements sm")) rows = [{ amount: "90071992547409.92" }];
    else if (sql.includes("FILTER(WHERE transaction_type='income')")) rows = [{ income: "0.01", expenses: "0.02" }];
    return { rows: rows as Row[], rowCount: rows.length };
  }
  release() { this.released = true; }
}
class InvoiceSummaryPool implements CloudPgPool {
  readonly client: InvoiceSummaryClient;
  constructor(invalidSales = false, reversalSchemaAvailable = false) { this.client = new InvoiceSummaryClient(invalidSales, reversalSchemaAvailable); }
  async connect() { return this.client; }
}
async function getInvoiceSummary(invalidSales = false, reversalSchemaAvailable = false) {
  const pool = new InvoiceSummaryPool(invalidSales, reversalSchemaAvailable);
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/reports/summary?from=2026-12-01&to=2026-12-22`);
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("payment summary reports original receipts and reversals on their own activity dates after migration 026", async () => {
  const result = await getInvoiceSummary(false, true);
  assert.equal(result.status, 200);
  const summary = (result.body as { paymentSummary: Array<Record<string, unknown>> }).paymentSummary;
  assert.deepEqual(summary, [
    { direction: "received", payment_mode: "cash", amount: "75.00", gross_amount: "100.00", reversed_amount: "25.00", payment_count: 1, reversal_count: 1 },
    { direction: "received", payment_mode: "upi", amount: "-5.00", gross_amount: "0.00", reversed_amount: "5.00", payment_count: 0, reversal_count: 1 }
  ]);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.payment_reversals WHERE")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("payment summary fails closed when historical cumulative reversals exceed a payment", async () => {
  const pool = new InvoiceSummaryPool(false, true);
  const originalQuery = pool.client.query.bind(pool.client);
  pool.client.query = async <Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> => {
    if (sql.includes("FROM public.payment_reversals WHERE")) {
      return { rows: [
        { reversal_id: "92000000-0000-4000-8000-000000000001", payment_id: "91000000-0000-4000-8000-000000000001", reversal_date: "2026-12-10", amount: "100.01" }
      ] as Row[], rowCount: 1 };
    }
    return originalQuery(sql);
  };
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createInvoiceRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/reports/summary?from=2026-12-01&to=2026-12-22`);
    assert.equal(response.status, 500);
    assert.match((await response.json() as { error: string }).error, /Cumulative payment reversals exceed/);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("profit and loss summary preserves cent precision beyond JavaScript safe integer range", async () => {
  const result = await getInvoiceSummary();
  assert.equal(result.status, 200);
  const profit = (result.body as { profitAndLoss: Record<string, string> }).profitAndLoss;
  assert.equal(profit.salesRevenue, "90071992547409.91");
  assert.equal(profit.costOfGoodsSold, "90071992547409.92");
  assert.equal(profit.grossProfit, "-0.01");
  assert.equal(profit.otherIncome, "0.01");
  assert.equal(profit.expenses, "0.02");
  assert.equal(profit.netProfit, "-0.02");
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("profit and loss summary rolls back when a stored monetary aggregate has invalid precision", async () => {
  const result = await getInvoiceSummary(true);
  assert.equal(result.status, 500);
  assert.equal((result.body as { error: string }).error, "Stored report amount has invalid monetary precision.");
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
  assert.equal(result.pool.client.released, true);
});
