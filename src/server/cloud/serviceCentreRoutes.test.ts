import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createServiceCentreRouter } from "./serviceCentreRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const itemId = "40000000-0000-4000-8000-000000000001";

class ServiceRouteClient implements CloudPgClient {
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

class ServiceRoutePool implements CloudPgPool {
  readonly client = new ServiceRouteClient();
  connections = 0;
  async connect() { this.connections += 1; return this.client; }
}

test("service job creation denies a viewer before service-job, line or audit writes", async () => {
  const pool = new ServiceRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createServiceCentreRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/service/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobNumber: "JOB-TEST-001",
        customerName: "Test Customer",
        customerPhone: "9999999999",
        serviceCategory: "Repair",
        assetType: "Mobile",
        assetBrand: "Test",
        assetModel: "Model",
        assetIdentifier: "TEST-001",
        complaint: "Device does not start",
        diagnosis: "",
        workPerformed: "",
        technicianName: "",
        internalNotes: "",
        expectedAt: "",
        estimateAmount: "500",
        advanceAmount: "0",
        warrantyDays: 0,
        lines: []
      })
    });
    assert.equal(response.status, 403);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.service_jobs")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.service_job_lines")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
    assert.equal(pool.client.calls.at(-1), "ROLLBACK");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("invalid service job identifiers are rejected before opening a database transaction", async () => {
  const pool = new ServiceRoutePool();
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createServiceCentreRouter(pool, testSession));
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/not-a-uuid/shops/${shopId}/service/jobs`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({})
    });
    assert.equal(response.status, 400);
    assert.equal(pool.connections, 0);
    assert.equal(pool.client.calls.length, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
