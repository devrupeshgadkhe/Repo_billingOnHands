import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createCatalogStockRouter } from "./catalogStockRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const itemId = "40000000-0000-4000-8000-000000000001";
const godownId = "50000000-0000-4000-8000-000000000001";
const key = "stock-adjustment-test-001";

class StockClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;
  constructor(private readonly role: string, private readonly failAudit = false) {}

  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    if (sql.startsWith("INSERT INTO public.audit_logs") && this.failAudit) {
      throw new Error("simulated stock audit persistence failure");
    }
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql.includes("SELECT base_unit,track_stock FROM public.items")) rows = [{ base_unit: "kg", track_stock: true }];
    else if (sql.includes("SELECT id FROM public.godowns")) rows = [{ id: godownId }];
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) rows = [{ id: "60000000-0000-4000-8000-000000000001" }];
    else if (sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+$6")) rows = [{ quantity: "12.500" }];
    else if (sql.startsWith("INSERT INTO public.stock_movements")) rows = [{ id: "70000000-0000-4000-8000-000000000001" }];
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class StockPool implements CloudPgPool {
  readonly client: StockClient;
  constructor(role: string, failAudit = false) { this.client = new StockClient(role, failAudit); }
  async connect() { return this.client; }
}

async function postAdjustment(role: string, failAudit = false) {
  const pool = new StockPool(role, failAudit);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createCatalogStockRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/stock/adjustments`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify({ itemId, godownId, movementType: "opening", quantity: "12.5", reason: "Initial physical stock" })
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("stock adjustment denies a viewer before any inventory write", async () => {
  const result = await postAdjustment("viewer");
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_balances")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("stock adjustment commits balance, movement, audit and idempotency response atomically", async () => {
  const result = await postAdjustment("stock_operator");
  assert.equal(result.status, 201);
  assert.equal((result.body as { movementId: string }).movementId, "70000000-0000-4000-8000-000000000001");
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_balances")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+$6")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.idempotency_keys")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("stock adjustment rolls back inventory changes when audit persistence fails", async () => {
  const result = await postAdjustment("stock_operator", true);
  assert.equal(result.status, 500);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+$6")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
  assert.equal(result.pool.client.released, true);
});
