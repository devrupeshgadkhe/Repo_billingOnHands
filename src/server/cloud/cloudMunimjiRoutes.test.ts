import assert from "node:assert/strict";
import test from "node:test";
import { createCloudMunimjiRouter } from "./cloudMunimjiRoutes.ts";
import type { CloudPgPool, CloudPgClient } from "./tenantTransaction.ts";
import { createServer } from "node:http";
import express from "express";

const tenantId = "10000000-0000-0000-0000-000000000001";
const shopId = "20000000-0000-0000-0000-000000000001";

function createPool() {
  const sql: Array<{ query: string; values?: readonly unknown[] }> = [];
  const client: CloudPgClient = {
    async query<Row = unknown>(query: string, values?: readonly unknown[]) {
      sql.push({ query, values });
      if (query.includes("has_active_tenant_membership")) return { rows: [{ allowed: true }] as Row[] };
      if (query.includes("has_active_shop_membership")) return { rows: [{ allowed: true }] as Row[] };
      if (query.includes("FROM public.shop_memberships")) return { rows: [{ role: "shop_owner", permissions: {} }] as Row[] };
      if (query.includes("SELECT name,business_type,timezone")) return { rows: [{ name: "Test Wine Shop", business_type: "wine_shop", timezone: "Asia/Kolkata" }] as Row[] };
      if (query.includes("count(*)::text AS total")) return { rows: [{ total: "1" }] as Row[] };
      if (query.includes("FROM public.items i LEFT JOIN")) return { rows: [{ name: "Test Whisky", brand: "Test", base_unit: "BTL", sale_price: "500.00", purchase_price: "350.00", stock: "12.000", volume_ml: 750, bottles_per_case: 12 }] as Row[] };
      return { rows: [] as Row[] };
    },
    release() {}
  };
  const pool: CloudPgPool = { async connect() { return client; } };
  return { pool, sql };
}

async function start(pool: CloudPgPool, generateReply: Parameters<typeof createCloudMunimjiRouter>[2], rateLimiter?: Parameters<typeof createCloudMunimjiRouter>[3]) {
  const app = express();
  app.use(express.json());
  app.use("/api/v2", createCloudMunimjiRouter(pool, (_req, res, next) => {
    res.locals.cloudUserId = "30000000-0000-0000-0000-000000000001";
    next();
  }, generateReply, rateLimiter));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not start.");
  return { url: "http://127.0.0.1:" + address.port, close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) };
}

test("Cloud Munimji uses authenticated tenant/shop context and never returns executable actions", async () => {
  const { pool, sql } = createPool();
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-server-side-gemini-key";
  let received: any;
  const server = await start(pool, async args => {
    received = args;
    return { intent: "PRICE_QUERY", replyText: "Test Whisky ₹500", displayCards: [] };
  });
  try {
    const response = await fetch(server.url + `/api/v2/tenants/${tenantId}/shops/${shopId}/munimji/command`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "व्हिस्कीचा भाव काय?", language: "mr", history: [{ sender: "user", text: "नमस्कार" }] })
    });
    assert.equal(response.status, 200);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(body.replyText, "Test Whisky ₹500");
    assert.equal(body.actionPayload, null);
    assert.equal(received.apiKey, "test-server-side-gemini-key");
    assert.equal(received.context.shop.name, "Test Wine Shop");
    assert.equal(received.context.products[0].name, "Test Whisky");
    assert.ok(sql.some(entry => entry.query.includes("has_active_shop_membership") && entry.values?.[1] === shopId));
    assert.ok(sql.some(entry => entry.query.includes("FROM public.items i LEFT JOIN") && entry.values?.[1] === shopId));
  } finally {
    await server.close();
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Cloud Munimji rejects invalid commands before invoking Gemini", async () => {
  const { pool } = createPool();
  let called = false;
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-server-side-gemini-key";
  const server = await start(pool, async () => {
    called = true;
    return { intent: "GENERAL_CHAT", replyText: "ok", displayCards: [] };
  });
  try {
    const response = await fetch(server.url + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/munimji/command", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "x".repeat(1201), language: "mr" })
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  } finally {
    await server.close();
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Cloud Munimji fails closed when server Gemini configuration is missing", async () => {
  const { pool } = createPool();
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  let called = false;
  const server = await start(pool, async () => {
    called = true;
    return { intent: "GENERAL_CHAT", replyText: "ok", displayCards: [] };
  });
  try {
    const response = await fetch(server.url + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/munimji/command", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "नमस्कार", language: "mr" })
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
  } finally {
    await server.close();
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Cloud Munimji stops before Gemini when the shared per-user rate limit is exceeded", async () => {
  const { pool } = createPool();
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-server-side-gemini-key";
  let called = false;
  let limiterKey = "";
  const server = await start(pool, async () => {
    called = true;
    return { intent: "GENERAL_CHAT", replyText: "ok", displayCards: [] };
  }, {
    async consume(key: string) {
      limiterKey = key;
      return { allowed: false as const, retryAfterSeconds: 90 };
    }
  });
  try {
    const response = await fetch(server.url + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/munimji/command", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "आजचा स्टॉक किती?", language: "mr" })
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "90");
    assert.ok(limiterKey.includes(tenantId) && limiterKey.includes(shopId));
    assert.equal(called, false);
  } finally {
    await server.close();
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});
