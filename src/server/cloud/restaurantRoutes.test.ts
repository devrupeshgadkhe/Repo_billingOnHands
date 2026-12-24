import test from "node:test";
import assert from "node:assert/strict";
import { calculateRestaurantDraftTotals, parseRestaurantDraftLines } from "./restaurantRoutes.ts";

const itemId = "11111111-1111-4111-8111-111111111111";
const line = {
  itemId, itemName: "Paneer Tikka", quantity: "2", unit: "plate",
  unitPrice: "180.00", portionLabel: "Full", modifiers: ["less spicy"],
  kitchenStation: "Tandoor", notes: "No onion"
};

test("restaurant draft parser accepts a valid line and normalizes optional values", () => {
  const parsed = parseRestaurantDraftLines([line]);
  assert.equal(parsed?.length, 1);
  assert.equal(parsed?.[0].itemId, itemId);
  assert.equal(parsed?.[0].quantity, "2");
  assert.equal(parsed?.[0].portionLabel, "Full");
});

test("restaurant draft parser rejects invalid identifiers, quantities and prices", () => {
  assert.equal(parseRestaurantDraftLines([{ ...line, itemId: "bad" }]), null);
  assert.equal(parseRestaurantDraftLines([{ ...line, quantity: "0" }]), null);
  assert.equal(parseRestaurantDraftLines([{ ...line, unitPrice: "-10" }]), null);
  assert.equal(parseRestaurantDraftLines([]), null);
});

test("restaurant order totals are calculated with two-decimal rounding", () => {
  const parsed = parseRestaurantDraftLines([line, { ...line, quantity: "1", unitPrice: "99.99" }]);
  assert.ok(parsed);
  assert.deepEqual(calculateRestaurantDraftTotals(parsed), { subtotal: "459.99", total: "459.99" });
});


import express from "express";
import type { AddressInfo } from "node:net";
import { createRestaurantRouter } from "./restaurantRoutes.ts";
import { CloudAuthorizationError, type CloudPgClient, type CloudPgPool, type CloudQueryResult } from "./tenantTransaction.ts";

const routeTenantId = "10000000-0000-4000-8000-000000000001";
const routeShopId = "20000000-0000-4000-8000-000000000001";
const routeUserId = "30000000-0000-4000-8000-000000000001";
const routeOrderId = "40000000-0000-4000-8000-000000000001";
const routeItemId = "50000000-0000-4000-8000-000000000001";
const routeInvoiceId = "60000000-0000-4000-8000-000000000001";

class RestaurantRouteClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;
  constructor(private readonly role: string) {}

  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql === "SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2") rows = [{ business_type: "restaurant" }];
    else if (sql.startsWith("SELECT id,table_id,order_number")) rows = [{
      id: routeOrderId, table_id: null, order_number: "R-001", order_type: "takeaway",
      status: "open", customer_party_id: null, customer_name_snapshot: null,
      subtotal: "200.00", version: 1, invoice_id: null
    }];
    else if (sql.startsWith("SELECT item_id,item_name_snapshot")) rows = [{
      item_id: routeItemId, item_name_snapshot: "Paneer Tikka", quantity: "2",
      unit: "plate", unit_price: "100.00", line_number: 1, notes: null
    }];
    else if (sql.startsWith("SELECT id AS item_id,hsn,gst_rate")) rows = [{
      item_id: routeItemId, hsn: "", gst_rate: "0", track_stock: false,
      purchase_price: "0", base_unit: "plate"
    }];
    else if (sql.startsWith("SELECT state,gstin FROM public.business_profiles")) rows = [{ state: "Maharashtra", gstin: null }];
    else if (sql.startsWith("INSERT INTO public.invoices")) rows = [{ id: routeInvoiceId }];
    else if (sql.startsWith("INSERT INTO public.invoice_lines")) throw new Error("simulated invoice-line persistence failure");
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release(): void { this.released = true; }
}

class RestaurantRoutePool implements CloudPgPool {
  readonly client: RestaurantRouteClient;
  constructor(role: string) { this.client = new RestaurantRouteClient(role); }
  async connect(): Promise<CloudPgClient> { return this.client; }
}

async function postRestaurantCheckout(role: string) {
  const pool = new RestaurantRoutePool(role);
  const app = express();
  app.use(express.json());
  const testSession: express.RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = routeUserId;
    next();
  };
  app.use(createRestaurantRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof CloudAuthorizationError ? 403 : 500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${routeTenantId}/shops/${routeShopId}/restaurant/orders/${routeOrderId}/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceNumber: "R-INV-001", invoiceDate: "2026-12-20" })
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("restaurant checkout rejects a viewer before executing restaurant business queries", async () => {
  const result = await postRestaurantCheckout("viewer");
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.includes("FROM public.shops")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("restaurant checkout rolls back invoice creation when invoice-line persistence fails", async () => {
  const result = await postRestaurantCheckout("cashier");
  assert.equal(result.status, 500);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoices")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.invoice_lines")), true);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
  assert.equal(result.pool.client.released, true);
});
