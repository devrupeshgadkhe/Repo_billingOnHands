import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createLoyaltySettingsRouter, DEFAULT_CLOUD_LOYALTY_CONFIG } from "./loyaltySettingsRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const idempotencyKey = "loyalty-settings-test-01";
const config = { enabled: true, pointsPer100Rupees: 2, redemptionRate: 0.5, minPointsToRedeem: 20, maxRedemptionPercentage: 40, expiryDays: 180 };

class LoyaltySettingsClient implements CloudPgClient {
  readonly calls: string[] = [];
  readonly statements: Array<{ sql: string; values: readonly unknown[] }> = [];
  released = false;
  constructor(
    private readonly role: string,
    private readonly failOnAudit = false,
    private readonly existingIdempotency?: { request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null },
    private readonly storedConfig: unknown = null
  ) {}
  async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    this.statements.push({ sql, values });
    if (sql.startsWith("INSERT INTO public.audit_logs") && this.failOnAudit) throw new Error("simulated audit failure");
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership") || sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) rows = this.existingIdempotency ? [] : [{ id: "50000000-0000-4000-8000-000000000001" }];
    else if (sql.includes("SELECT request_hash,response_status,response_body")) rows = this.existingIdempotency ? [this.existingIdempotency] : [];
    else if (sql.startsWith("SELECT setting_value") && sql.includes("FOR UPDATE")) rows = this.storedConfig === null ? [] : [{ setting_value: this.storedConfig }];
    else if (sql.startsWith("SELECT setting_value")) rows = this.storedConfig === null ? [] : [{ setting_value: this.storedConfig }];
    else if (sql.startsWith("INSERT INTO public.shop_settings")) rows = [{ setting_value: JSON.parse(String(values[3])) }];
    return { rows: rows as Row[], rowCount: rows.length };
  }
  release() { this.released = true; }
}
class LoyaltySettingsPool implements CloudPgPool {
  readonly client: LoyaltySettingsClient;
  constructor(role: string, options: { failOnAudit?: boolean; existingIdempotency?: LoyaltySettingsClient["existingIdempotency"]; storedConfig?: unknown } = {}) {
    this.client = new LoyaltySettingsClient(role, options.failOnAudit, options.existingIdempotency, options.storedConfig);
  }
  async connect() { return this.client; }
}
async function request(role: string, method: "GET" | "PATCH", body?: unknown, options: { failOnAudit?: boolean; existingIdempotency?: LoyaltySettingsClient["existingIdempotency"]; storedConfig?: unknown; tenant?: string } = {}) {
  const pool = new LoyaltySettingsPool(role, options);
  const app = express(); app.use(express.json());
  const session: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createLoyaltySettingsRouter(pool, session));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${options.tenant ?? tenantId}/shops/${shopId}/settings/loyalty`, {
      method, headers: { "content-type": "application/json", "idempotency-key": idempotencyKey }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    return { status: response.status, body: await response.json(), pool };
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test("loyalty settings GET returns established local defaults without creating rows", async () => {
  const result = await request("shop_owner", "GET");
  assert.equal(result.status, 200);
  assert.deepEqual((result.body as any).config, DEFAULT_CLOUD_LOYALTY_CONFIG);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT")), false);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("shop owner saves validated loyalty settings with audit and idempotency in one transaction", async () => {
  const result = await request("shop_owner", "PATCH", config);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual((result.body as any).config, config);
  assert.ok(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.shop_settings")));
  assert.ok(result.pool.client.calls.some(sql => sql.includes("'shop.loyalty.settings.updated'")));
  assert.ok(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.idempotency_keys SET response_status=200")));
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
});

test("loyalty settings rejects out-of-range or unsupported values before opening a transaction", async () => {
  const invalid = await request("shop_owner", "PATCH", { ...config, maxRedemptionPercentage: 101 });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.pool.client.calls.length, 0);
  const extra = await request("shop_owner", "PATCH", { ...config, arbitrary: true });
  assert.equal(extra.status, 400);
  assert.equal(extra.pool.client.calls.length, 0);
});

test("loyalty settings are not writable by manager role without settings capability", async () => {
  const result = await request("manager", "PATCH", config);
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.shop_settings")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
});

test("loyalty settings roll back when audit persistence fails", async () => {
  const result = await request("shop_owner", "PATCH", config, { failOnAudit: true });
  assert.equal(result.status, 500);
  assert.ok(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.shop_settings")));
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
});

test("loyalty settings rejects idempotency key reuse for a different request", async () => {
  const result = await request("shop_owner", "PATCH", config, {
    existingIdempotency: { request_hash: "another-request", response_status: 200, response_body: { config } }
  });
  assert.equal(result.status, 409);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.shop_settings")), false);
});

test("loyalty settings GET returns the saved shop-specific configuration", async () => {
  const result = await request("viewer", "GET", undefined, { storedConfig: config });
  assert.equal(result.status, 200);
  assert.deepEqual((result.body as any).config, config);
});

test("loyalty settings GET fails closed instead of silently replacing malformed stored values", async () => {
  const result = await request("shop_owner", "GET", undefined, { storedConfig: { enabled: true, pointsPer100Rupees: -1 } });
  assert.equal(result.status, 500);
});
