import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createLiquorRouter, isValidLiquorDate, summarizeLiquorPurchaseCharges } from "./liquorRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";

class LiquorRouteClient implements CloudPgClient {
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

class LiquorRoutePool implements CloudPgPool {
  readonly client = new LiquorRouteClient();
  connections = 0;
  async connect() { this.connections += 1; return this.client; }
}

async function postLiquorProduct(body: unknown) {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/liquor/products`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "liquor-route-test-000001" },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("liquor product creation denies a viewer before idempotency or catalogue writes", async () => {
  const result = await postLiquorProduct({
    name: "Test Spirit",
    brand: "Test Brand",
    volumeMl: 750,
    bottlesPerCase: 12,
    purchasePrice: "100",
    salePrice: "120"
  });

  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.idempotency_keys")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.items")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.liquor_item_profiles")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("Cloud purchase tax rules deny a viewer before reading shop tax settings", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/liquor/purchase-tax-rules`);
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.includes("shop_settings")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("Cloud liquor purchase scan denies a viewer before invoking Gemini", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/liquor/purchases/scan`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fileBase64: "YWJj", mimeType: "image/jpeg", fileName: "bill.jpg" })
    });
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("liquor product creation rejects malformed payloads before opening a database transaction", async () => {
  const result = await postLiquorProduct([]);

  assert.equal(result.status, 400);
  assert.equal(result.pool.connections, 0);
  assert.equal(result.pool.client.calls.length, 0);
});

test("informational purchase tax components are recorded but not added to the supplier grand total", () => {
  const totals = summarizeLiquorPurchaseCharges([
    { amount: "100.00", taxTreatment: "review_required" },
    { amount: "18.00", taxTreatment: "informational" },
    { amount: "2.00", taxTreatment: "withheld_receivable" },
    { amount: "5.00", taxTreatment: "non_creditable" }
  ]);
  assert.equal(totals.chargesTotal, 107);
  assert.equal(totals.taxTotal, 2);
});


test("Liquor Cloud API date validator accepts real dates and rejects impossible calendar dates", () => {
  for (const value of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-04-31", "not-a-date", "2026-2-01", ""]) {
    assert.equal(isValidLiquorDate(value), false, `Expected ${value} to be rejected`);
  }
  for (const value of ["2026-12-28", "2024-02-29", "2026-04-30"]) {
    assert.equal(isValidLiquorDate(value), true, `Expected ${value} to be accepted`);
  }
});

test("Cloud liquor product-list scan denies a viewer before invoking Gemini", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/liquor/products/scan`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fileBase64: "YWJj", mimeType: "image/jpeg", fileName: "catalog.jpg" })
    });
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});


test("Cloud liquor bill detail endpoint denies viewers before reading purchase or sales documents", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/liquor/documents?kind=sales_bills&from=2026-12-01&to=2026-12-28`);
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.includes("liquor_counter_sales") || sql.includes("liquor_purchase_receipts")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

 
test("Liquor rate-card deactivation denies a viewer before changing active status or writing audit history", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createLiquorRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const url = "http://127.0.0.1:" + address.port + "/tenants/" + tenantId + "/shops/" + shopId + "/liquor/rate-cards/40000000-0000-4000-8000-000000000001/deactivate";
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Contract ended" }) });
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.liquor_rate_cards")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("Liquor rate-card deactivation rejects malformed identifiers before database access", async () => {
  const pool = new LiquorRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createLiquorRouter(pool, testSession));
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const url = "http://127.0.0.1:" + address.port + "/tenants/" + tenantId + "/shops/" + shopId + "/liquor/rate-cards/not-a-uuid/deactivate";
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Contract ended" }) });
    assert.equal(response.status, 400);
    assert.equal(pool.connections, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
