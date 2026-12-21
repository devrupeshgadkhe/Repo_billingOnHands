import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createInvoiceRouter } from "./invoiceRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const partyId = "40000000-0000-4000-8000-000000000001";
const godownId = "50000000-0000-4000-8000-000000000001";
const itemId = "60000000-0000-4000-8000-000000000001";

class InvoiceRouteClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;

  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: "viewer", permissions: {} }];
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class InvoiceRoutePool implements CloudPgPool {
  readonly client = new InvoiceRouteClient();
  connections = 0;
  async connect() { this.connections += 1; return this.client; }
}

async function postInvoice(body: unknown, key = "invoice-route-test-000001") {
  const pool = new InvoiceRoutePool();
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
