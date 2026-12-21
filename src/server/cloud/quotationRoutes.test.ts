import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createQuotationRouter } from "./quotationRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";

class QuotationRouteClient implements CloudPgClient {\n  constructor(private readonly role = "viewer") {}
  readonly calls: string[] = [];
  released = false;
  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];\n    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) rows = [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }];\n    else if (sql.startsWith("INSERT INTO public.quotations")) rows = [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }];
    return { rows: rows as Row[], rowCount: rows.length };
  }
  release() { this.released = true; }
}
class QuotationRoutePool implements CloudPgPool {
  readonly client = new QuotationRouteClient();
  connections = 0;
  async connect() { this.connections += 1; return this.client; }
}

async function request(method: string, path: string, body?: unknown) {
  const pool = new QuotationRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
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

test("quotation creation rejects malformed documents before opening a database transaction", async () => {
  const result = await request("POST", `/tenants/${tenantId}/shops/${shopId}/quotations`, []);
  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});

test("quotation creation requires the quotation capability before any business write", async () => {
  const result = await request("POST", `/tenants/${tenantId}/shops/${shopId}/quotations`, {
    quotationNumber: "QTN-001",
    quotationDate: "2026-12-21",
    lines: [{ itemName: "Test item", hsn: "", quantity: "1", unit: "PCS", unitPrice: "100", discountAmount: "0", gstRate: "0" }]
  });
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotations")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.quotation_lines")), false);
  assert.equal(result.pool.client.released, true);
});

test("quotation creation persists a validated draft with calculated totals", async () => {
  const result = await request("POST", `/tenants/${tenantId}/shops/${shopId}/quotations`, {
    quotationNumber: "QTN-API-001",
    quotationDate: "2026-12-21",
    lines: [{ itemName: "Custom service", hsn: "", quantity: "2", unit: "PCS", unitPrice: "50", discountAmount: "0", gstRate: "5" }]
  }, "shop_owner");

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
