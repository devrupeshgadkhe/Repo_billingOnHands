import assert from "node:assert/strict";
import test from "node:test";
import { createCloudMunimjiRouter, parseCloudMunimjiResponse } from "./cloudMunimjiRoutes.ts";
import type { CloudPgPool, CloudPgClient } from "./tenantTransaction.ts";
import { createServer } from "node:http";
import express from "express";

const tenantId = "10000000-0000-0000-0000-000000000001";
const shopId = "20000000-0000-0000-0000-000000000001";

function createPool(role = "shop_owner", permissions: Record<string, boolean> = {}) {
  const sql: Array<{ query: string; values?: readonly unknown[] }> = [];
  const client: CloudPgClient = {
    async query<Row = unknown>(query: string, values?: readonly unknown[]) {
      sql.push({ query, values });
      if (query.includes("has_active_tenant_membership")) return { rows: [{ allowed: true }] as Row[] };
      if (query.includes("has_active_shop_membership")) return { rows: [{ allowed: true }] as Row[] };
      if (query.includes("FROM public.shop_memberships")) return { rows: [{ role, permissions }] as Row[] };
      if (query.includes("SELECT name,business_type,timezone")) return { rows: [{ name: "Test Wine Shop", business_type: "wine_shop", timezone: "Asia/Kolkata" }] as Row[] };
      if (query.includes("count(*)::text AS total")) return { rows: [{ total: "1" }] as Row[] };
      if (query.includes("FROM public.items i LEFT JOIN")) return { rows: [{ name: "Test Whisky", brand: "Test", base_unit: "BTL", sale_price: "500.00", purchase_price: "350.00", stock: "12.000", volume_ml: 750, bottles_per_case: 12 }] as Row[] };
      if (query.includes("FROM public.liquor_purchase_receipts")) return { rows: [{ receipt_date: "2026-12-27", receipt_number: "PUR-001", supplier: "Test Supplier", total: "12000.00" }] as Row[] };
      if (query.includes("GROUP BY business_date") && query.includes("FROM public.liquor_counter_sales")) return { rows: [{ business_date: "2026-12-27", transaction_count: "14", total: "12500.00", cash: "5000.00", upi: "6500.00", card: "1000.00" }] as Row[] };
      if (query.includes("FROM public.liquor_counter_sales")) return { rows: [{ business_date: "2026-12-27", sale_number: "CS-001", shift_name: "NIGHT", grand_total: "3500.00", cash_total: "1500.00", upi_total: "2000.00", card_total: "0.00" }] as Row[] };
      if (query.includes("document_type='sale'") && query.includes("FROM public.invoices")) return { rows: [{ document_date: "2026-12-26", invoice_number: "WS-001", party: "Test Retailer", total: "8000.00", outstanding: "2500.00", status: "part_paid" }] as Row[] };
      if (query.includes("document_type IN ('sale_return','purchase_return')")) return { rows: [{ document_date: "2026-12-25", invoice_number: "SR-001", document_type: "sale_return", party: "Test Retailer", total: "500.00", original_invoice_number: "WS-001", settlement_mode: "adjust_ledger" }] as Row[] };
      if (query.includes("FROM public.invoices") && query.includes("remaining_amount::text AS outstanding")) return { rows: [{ document_date: "2026-12-26", invoice_number: "INV-001", document_type: "sale", party: "Test Retailer", total: "8000.00", outstanding: "2500.00", status: "part_paid" }] as Row[] };
      if (query.includes("FROM public.liquor_daily_closings")) return { rows: [{ business_date: "2026-12-27", shift_name: "NIGHT", status: "finalized", calculated_closing_value: "3500.00", physical_closing_value: "3500.00", variance_value: "0.00" }] as Row[] };
      if (query.includes("FROM public.parties p LEFT JOIN")) return { rows: [{ name: "Test Retailer", phone: "9999999999", balance: "2500.00" }] as Row[] };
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
    assert.equal(received.context.products[0].purchasePrice, "350.00");
    assert.equal(received.context.recentDocuments[0].documentNumber, "INV-001");
    assert.equal(received.context.partyBalances[0].balance, "2500.00");
    assert.equal(received.context.liquor.recentPurchases[0].receiptNumber, "PUR-001");
    assert.equal(received.context.liquor.recentCounterSales[0].shift, "NIGHT");
    assert.equal(received.context.liquor.recentWholesaleSales[0].outstanding, "2500.00");
    assert.equal(received.context.liquor.recentReturns[0].originalDocument, "WS-001");
    assert.equal(received.context.liquor.dailyClosings[0].variance, "0.00");
    assert.deepEqual(received.context.liquor.dailySettlementSummary[0], { date: "2026-12-27", transactionCount: "14", total: "12500.00", cash: "5000.00", upi: "6500.00", card: "1000.00" });
    assert.equal(received.context.liquor.partyBalances[0].balance, "2500.00");
    assert.equal("phone" in received.context.liquor.partyBalances[0], false);
    assert.ok(sql.some(entry => entry.query.includes("has_active_shop_membership") && entry.values?.[1] === shopId));
    assert.ok(sql.some(entry => entry.query.includes("FROM public.items i LEFT JOIN") && entry.values?.[1] === shopId));
    assert.ok(sql.some(entry => entry.query.includes("remaining_amount::text AS outstanding") && entry.values?.[1] === shopId));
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


test("Cloud Munimji omits liquor operations and party balances when the employee lacks those capabilities", async () => {
  const { pool, sql } = createPool("cashier");
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-server-side-gemini-key";
  let received: any;
  const server = await start(pool, async args => { received = args; return { intent: "GENERAL_CHAT", replyText: "ok", displayCards: [] }; });
  try {
    const response = await fetch(server.url + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/munimji/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "आजचा हिशोब सांगा", language: "mr" }) });
    assert.equal(response.status, 200);
    assert.equal(received.context.liquor.recentPurchases, undefined);
    assert.equal(received.context.liquor.recentCounterSales, undefined);
    assert.equal(received.context.liquor.dailyClosings, undefined);
    assert.equal(received.context.liquor.dailySettlementSummary, undefined);
    assert.equal(received.context.liquor.partyBalances, undefined);
    assert.equal(received.context.products[0].purchasePrice, undefined);
    assert.deepEqual(received.context.recentDocuments, []);
    assert.deepEqual(received.context.partyBalances, []);
    assert.equal(sql.some(entry => entry.query.includes("remaining_amount::text AS outstanding")), false);
    assert.equal(sql.some(entry => entry.query.includes("FROM public.liquor_purchase_receipts")), false);
    assert.equal(sql.some(entry => entry.query.includes("FROM public.parties p LEFT JOIN")), false);
  } finally {
    await server.close();
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("Cloud Munimji parser allows only whitelisted navigation actions and rejects mutations", () => {
  const allowed = parseCloudMunimjiResponse(JSON.stringify({ intent: "NAVIGATE", replyText: "Opening reports.", displayCards: [], actionPayload: { action: "NAVIGATE", targetTab: "reports" } }), "fallback");
  assert.deepEqual(allowed.actionPayload, { action: "NAVIGATE", targetTab: "reports" });
  const unknownTarget = parseCloudMunimjiResponse(JSON.stringify({ intent: "NAVIGATE", replyText: "Opening.", displayCards: [], actionPayload: { action: "NAVIGATE", targetTab: "../../admin" } }), "fallback");
  assert.equal(unknownTarget.actionPayload, null);
  const mutation = parseCloudMunimjiResponse(JSON.stringify({ intent: "GENERAL_CHAT", replyText: "Invoice created.", displayCards: [], actionPayload: { action: "CREATE_INVOICE", invoice: { total: 100 } } }), "fallback");
  assert.equal(mutation.actionPayload, null);
});
