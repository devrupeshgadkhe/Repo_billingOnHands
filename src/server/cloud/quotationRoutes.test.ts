import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createQuotationRouter } from "./quotationRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";

class QuotationRouteClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;
  constructor(private readonly role = "viewer", private readonly quotationExpired = false) {}

  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) rows = [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }];
    else if (sql.startsWith("INSERT INTO public.quotations")) rows = [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }];
    else if (sql.startsWith("INSERT INTO public.invoices")) rows = [{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }];
    else if (sql.startsWith("INSERT INTO public.invoice_lines")) rows = [{ id: "ffffffff-ffff-4fff-8fff-ffffffffffff" }];
    else if (sql.startsWith("SELECT (now() AT TIME ZONE")) rows = [{ expired: this.quotationExpired }];
    else if (sql.startsWith("SELECT business_type,timezone FROM public.shops")) rows = [{ business_type: "retail", timezone: "Asia/Kolkata" }];
    else if (sql.startsWith("SELECT id FROM public.godowns")) rows = [{ id: "77777777-7777-4777-8777-777777777777" }];
    else if (sql.startsWith("SELECT name,gstin,state,party_type FROM public.parties")) rows = [{ name: "Test Customer", gstin: "", state: "Maharashtra", party_type: "customer" }];
    else if (sql.startsWith("SELECT state FROM public.business_profiles")) rows = [{ state: "Maharashtra" }];
    else if (sql.startsWith("SELECT id,name,hsn,base_unit,purchase_price::text,track_stock")) rows = [{ id: "55555555-5555-4555-8555-555555555555", name: "Test item", hsn: "1234", base_unit: "PCS", purchase_price: "30.00", track_stock: false }];
    else if (sql.startsWith("SELECT name,phone,address,gstin FROM public.parties")) rows = [{ name: "Test Customer", phone: "", address: "", gstin: "" }];
    else if (sql.startsWith("SELECT id,name,hsn,base_unit FROM public.items")) rows = [{ id: "55555555-5555-4555-8555-555555555555", name: "Test item", hsn: "1234", base_unit: "PCS" }];
    else if (sql.includes("FROM public.quotations WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE")) rows = [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", quotation_number: "QTN-API-001", status: "draft", party_id: "66666666-6666-4666-8666-666666666666", party_name_snapshot: "Test Customer", party_gstin_snapshot: "", subtotal: "100.00", discount_total: "0.00", total_amount: "105.00", notes: "", converted_invoice_id: null, valid_until: this.quotationExpired ? "2026-12-21" : null, updated_at: "2026-12-21T10:00:00.000Z" }];
    else if (sql.includes("FROM public.quotations q WHERE q.tenant_id=$1 AND q.shop_id=$2 AND q.id=$3")) rows = [{
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", quotation_number: "QTN-API-001",
      quotation_date: "2026-12-21", valid_until: null, party_id: "66666666-6666-4666-8666-666666666666",
      status: "draft", total_amount: "105.00"
    }];
    else if (sql.includes("FROM public.quotation_lines WHERE tenant_id=$1 AND shop_id=$2 AND quotation_id=$3")) rows = [{
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", line_number: 1, item_id: "55555555-5555-4555-8555-555555555555",
      item_name_snapshot: "Test item", hsn_snapshot: "1234", quantity: "2.000", unit: "PCS", unit_price: "50.0000", discount_amount: "0.00", gst_rate: "5.000"
    }];
    else if (sql.includes("SELECT id,title,amount::text,charge_type,tax_treatment FROM public.quotation_charges")) rows = [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", title: "Freight", amount: "10.00", charge_type: "other", tax_treatment: "taxable" }];
    else if (sql.includes("FROM public.quotation_charges")) rows = [];
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class QuotationRoutePool implements CloudPgPool {
  readonly client: QuotationRouteClient;
  connections = 0;
  constructor(role = "viewer", quotationExpired = false) { this.client = new QuotationRouteClient(role, quotationExpired); }
  async connect() { this.connections += 1; return this.client; }
}

async function request(method: string, path: string, body?: unknown, role = "viewer", quotationExpired = false) {
  const pool = new QuotationRoutePool(role, quotationExpired);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createQuotationRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: { "content-type": "application/json", "idempotency-key": "quotation-test-key-0001" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

const quotationPath = `/tenants/${tenantId}/shops/${shopId}/quotations`;
const validDraft = {
  quotationNumber: "QTN-API-001",
  quotationDate: "2026-12-21",
  partyId: "66666666-6666-4666-8666-666666666666",
  lines: [{ itemId: "55555555-5555-4555-8555-555555555555", itemName: "Custom service", hsn: "", quantity: "2", unit: "PCS", unitPrice: "50", discountAmount: "0", gstRate: "5" }]
};

test("quotation list derives expired status using the shop timezone and applies the effective status filter", async () => {
  const result = await request("GET", quotationPath + "?status=expired", undefined, "shop_owner");
  assert.equal(result.status, 200);
  const listQuery = result.pool.client.calls.find(sql => sql.includes("FROM public.quotations q WHERE q.tenant_id=$1 AND q.shop_id=$2"));
  assert.ok(listQuery);
  assert.match(listQuery, /CASE WHEN q\.valid_until IS NOT NULL AND q\.status IN \('draft','sent','accepted'\)/);
  assert.match(listQuery, /AT TIME ZONE COALESCE/);
  assert.match(listQuery, /END=\$4/);
});

test("quotation creation rejects malformed documents before opening a database transaction", async () => {
  const result = await request("POST", quotationPath, []);
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});

test("quotation creation requires the quotation capability before any business write", async () => {
  const result = await request("POST", quotationPath, validDraft);
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotation_lines")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("quotation creation persists a validated draft with calculated totals", async () => {
  const result = await request("POST", quotationPath, validDraft, "shop_owner");
  assert.equal(result.status, 201);
  assert.equal((result.body as any).quotation.quotationNumber, "QTN-API-001");
  assert.equal((result.body as any).quotation.subtotal, "100.00");
  assert.equal((result.body as any).quotation.taxTotal, "5.00");
  assert.equal((result.body as any).quotation.totalAmount, "105.00");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotation_lines")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("quotation dates reject impossible calendar values", async () => {
  const result = await request("POST", quotationPath, { ...validDraft, quotationDate: "2026-02-30" }, "shop_owner");
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
});

test("quotation creation requires a customer party and at least one catalog item", async () => {
  const missingParty = await request("POST", quotationPath, { ...validDraft, partyId: null }, "shop_owner");
  assert.equal(missingParty.status, 400);
  assert.equal(missingParty.pool.connections, 0);

  const noCatalogItem = await request("POST", quotationPath, {
    ...validDraft,
    lines: [{ itemName: "Custom only", hsn: "", quantity: "1", unit: "PCS", unitPrice: "10", discountAmount: "0", gstRate: "0" }]
  }, "shop_owner");
  assert.equal(noCatalogItem.status, 400);
  assert.equal(noCatalogItem.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), false);
});

test("quotation creation persists extra charges and applies overall discount to the total", async () => {
  const result = await request("POST", quotationPath, {
    ...validDraft,
    discountAmount: "10.00",
    extraCharges: [{ title: "Freight", amount: "20.00" }]
  }, "shop_owner");
  assert.equal(result.status, 201);
  assert.equal((result.body as any).quotation.subtotal, "100.00");
  assert.equal((result.body as any).quotation.discountTotal, "10.00");
  assert.equal((result.body as any).quotation.extraChargesTotal, "20.00");
  assert.equal((result.body as any).quotation.totalAmount, "115.00");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotation_charges")), true);
});

test("quotation creation rejects invalid extra charges and excessive overall discount", async () => {
  const invalidCharge = await request("POST", quotationPath, {
    ...validDraft, extraCharges: [{ title: "", amount: "10" }]
  }, "shop_owner");
  assert.equal(invalidCharge.status, 400);
  assert.equal(invalidCharge.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), false);

  const excessiveDiscount = await request("POST", quotationPath, {
    ...validDraft, discountAmount: "101"
  }, "shop_owner");
  assert.equal(excessiveDiscount.status, 400);
  assert.equal(excessiveDiscount.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), false);
});

test("quotation detail returns header, lines and charges only after shop authorization", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("GET", quotationPath + "/" + id, undefined, "shop_owner");
  assert.equal(result.status, 200);
  assert.equal((result.body as any).quotation.quotation_number, "QTN-API-001");
  assert.equal((result.body as any).lines.length, 1);
  assert.equal((result.body as any).extraCharges[0].title, "Freight");
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.quotation_lines")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("quotation detail requires the quotation capability", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("GET", quotationPath + "/" + id);
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.quotations q WHERE")), false);
});

test("quotation update replaces draft lines and charges atomically with a fresh version", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const update = {
    ...validDraft,
    quotationNumber: "QTN-API-001-EDIT",
    expectedUpdatedAt: "2026-12-21T10:00:00.000Z",
    discountAmount: "5",
    extraCharges: [{ title: "Packing", amount: "10" }]
  };
  const result = await request("PUT", quotationPath + "/" + id, update, "shop_owner");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal((result.body as any).quotation.quotationNumber, "QTN-API-001-EDIT");
  assert.equal((result.body as any).quotation.totalAmount, "110.00");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.quotation_lines")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.quotation_charges")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("quotation update requires the quotation capability", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("PUT", quotationPath + "/" + id, {
    ...validDraft, expectedUpdatedAt: "2026-12-21T10:00:00.000Z"
  });
  assert.equal(result.status, 403, JSON.stringify(result.body));
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
});

test("quotation update rejects a stale editor version without writing", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("PUT", quotationPath + "/" + id, {
    ...validDraft, expectedUpdatedAt: "2026-12-20T10:00:00.000Z"
  }, "shop_owner");
  assert.equal(result.status, 409, JSON.stringify(result.body));
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET")), false);
});



test("quotation status can move a draft to sent with a locked current version", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/status", {
    status: "sent", expectedUpdatedAt: "2026-12-21T10:00:00.000Z"
  }, "shop_owner");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal((result.body as any).status, "sent");
  assert.ok(result.pool.client.calls.some(sql => sql.startsWith("SELECT status,updated_at") && sql.includes("FOR UPDATE")));
  assert.ok(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET status=$4")));
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("quotation status rejects an invalid draft-to-accepted transition", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/status", {
    status: "accepted", expectedUpdatedAt: "2026-12-21T10:00:00.000Z"
  }, "shop_owner");
  assert.equal(result.status, 409);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET status=$4")), false);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("quotation status requires the quotation capability", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/status", {
    status: "sent", expectedUpdatedAt: "2026-12-21T10:00:00.000Z"
  });
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET status=$4")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
});


test("quotation conversion posts invoice and marks quotation converted atomically", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/convert", {
    invoiceNumber: "SALE-FROM-QTN-001", invoiceDate: "2026-12-21",
    godownId: "77777777-7777-4777-8777-777777777777", billingMode: "gst"
  }, "shop_owner");
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal((result.body as any).invoice.totalAmount, "105.00");
  assert.equal((result.body as any).invoice.status, "posted");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices") && sql.includes("source_quotation_id")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoice_lines")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.party_ledger_entries")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.quotations SET status='converted'")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("expired quotations cannot be converted even when an invoice date is backdated", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/convert", {
    invoiceNumber: "SALE-FROM-EXPIRED-QTN", invoiceDate: "2026-12-21",
    godownId: "77777777-7777-4777-8777-777777777777", billingMode: "gst"
  }, "shop_owner", true);
  assert.equal(result.status, 409);
  assert.match((result.body as any).error, /quotation has expired/i);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("quotation conversion requires sales permission and does not create an invoice for viewers", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/convert", {
    invoiceNumber: "SALE-FROM-QTN-DENIED", invoiceDate: "2026-12-21",
    godownId: "77777777-7777-4777-8777-777777777777", billingMode: "gst"
  });
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
});

test("quotation conversion rejects impossible invoice dates before opening a transaction", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const result = await request("POST", quotationPath + "/" + id + "/convert", {
    invoiceNumber: "SALE-FROM-QTN-BAD-DATE", invoiceDate: "2026-02-30",
    godownId: "77777777-7777-4777-8777-777777777777", billingMode: "gst"
  }, "shop_owner");
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
});
