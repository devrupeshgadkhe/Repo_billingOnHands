import assert from "node:assert/strict";
import test from "node:test";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { aggregateChallanStockRequirements, calculateDeliveryChallanTotal, createDeliveryChallanRouter, readOptionalChallanText } from "./deliveryChallanRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const challanId = "70000000-0000-4000-8000-000000000001";
const itemA = "60000000-0000-4000-8000-000000000001";
const itemB = "60000000-0000-4000-8000-000000000002";
const godownId = "50000000-0000-4000-8000-000000000001";

class DispatchClient implements CloudPgClient {
  readonly calls: string[] = [];
  readonly queryValues: unknown[][] = [];
  released = false;

  constructor(
    private readonly sufficientStock = false,
    private readonly challanStatus: "pending" | "dispatched" | "converted" | "cancelled" = "pending",
    private readonly validGodowns = true
  ) {}

  async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    this.queryValues.push([...values]);
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership") || sql.includes("has_active_shop_membership")) {
      rows = [{ allowed: true }];
    } else if (sql.includes("FROM public.shop_memberships")) {
      rows = [{ role: "stock_operator", permissions: {} }];
    } else if (sql.startsWith("INSERT INTO public.idempotency_keys")) {
      rows = [{ id: "idempotency-row" }];
    } else if (sql.includes("FROM public.delivery_challans WHERE") && sql.includes("FOR UPDATE")) {
      rows = [{ id: challanId, status: this.challanStatus, updated_at: "2026-12-21T10:00:00.000Z", edit_version: "2026-12-21T10:00:00.000000Z" }];
    } else if (sql.includes("FROM public.parties") && sql.includes("party_type IN ('customer','both')")) {
      rows = [{ name: "Test Customer", address: "Test Address" }];
    } else if (sql.includes("SELECT id,name,hsn,base_unit,track_stock FROM public.items")) {
      rows = [{ id: itemA, name: "Test Item", hsn: "1234", base_unit: "PCS", track_stock: true }];
    } else if (sql.includes("SELECT id FROM public.godowns")) {
      rows = this.validGodowns ? [{ id: godownId }] : [];
    } else if (sql.includes("RETURNING to_char(updated_at")) {
      rows = [{ updated_at: "2026-12-21T10:01:00.000000Z" }];
    } else if (sql.includes("INSERT INTO public.challan_lines") && sql.includes("RETURNING id")) {
      rows = [{ id: "new-line-1" }];
    } else if (sql.includes("FROM public.stock_movements") && sql.includes("source_type='challan'")) {
      rows = [{ id: "movement-1", item_id: itemA, godown_id: godownId, quantity_delta: "-5.000", unit: "PCS" }];
    } else if (sql.includes("SELECT 1 FROM public.stock_movements") && sql.includes("reversal_of=$3")) {
      rows = [];
    } else if (sql.includes("FROM public.challan_lines l JOIN public.items")) {
      rows = [
        { id: "line-a", item_id: itemA, godown_id: godownId, quantity: "5.000", base_unit: "PCS", track_stock: true, purchase_price: "10.00" },
        { id: "line-b", item_id: itemB, godown_id: godownId, quantity: "3.000", base_unit: "PCS", track_stock: true, purchase_price: "20.00" }
      ];
    } else if (sql.includes("SELECT quantity::text FROM public.stock_balances")) {
      rows = [{ quantity: this.sufficientStock ? "10.000" : values[2] === itemA ? "10.000" : "1.000" }];
    }
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class DispatchPool implements CloudPgPool {
  readonly client: DispatchClient;
  constructor(sufficientStock = false, challanStatus: "pending" | "dispatched" | "converted" | "cancelled" = "pending", validGodowns = true) {
    this.client = new DispatchClient(sufficientStock, challanStatus, validGodowns);
  }
  async connect() { return this.client; }
}

test("challan dispatch aggregates repeated item and godown lines before checking stock", () => {
  const result = aggregateChallanStockRequirements([
    { item_id: "item-b", godown_id: "godown-1", quantity: "2.125", track_stock: true },
    { item_id: "item-a", godown_id: "godown-2", quantity: "3.000", track_stock: true },
    { item_id: "item-b", godown_id: "godown-1", quantity: "1.375", track_stock: true },
    { item_id: "item-b", godown_id: "godown-1", quantity: "99.000", track_stock: false }
  ]);

  assert.deepEqual(result, [
    { itemId: "item-a", godownId: "godown-2", quantity: 3 },
    { itemId: "item-b", godownId: "godown-1", quantity: 3.5 }
  ]);
});

test("challan dispatch stock requirements are deterministic and empty when every item is non-stock", () => {
  assert.deepEqual(aggregateChallanStockRequirements([
    { item_id: "item-z", godown_id: "godown-9", quantity: "1", track_stock: false }
  ]), []);
});

test("challan dispatch checks every stock balance before making any stock deduction", async () => {
  const pool = new DispatchPool();
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(express.json());
  app.use(createDeliveryChallanRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}/dispatch`, {
      method: "POST",
      headers: { "idempotency-key": "challan-dispatch-test-0001" }
    });

    assert.equal(response.status, 409);
    assert.match((await response.json() as { error: string }).error, /Insufficient stock/);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity-")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.delivery_challans SET status='dispatched'")), false);
    assert.equal(pool.client.calls.at(-1), "COMMIT");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("challan dispatch deducts every stock requirement and records movements after all balances pass", async () => {
  const pool = new DispatchPool(true);
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(express.json());
  app.use(createDeliveryChallanRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}/dispatch`, {
      method: "POST",
      headers: { "idempotency-key": "challan-dispatch-success-0001" }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { challan: { id: challanId, status: "dispatched" } });
    assert.equal(pool.client.calls.filter(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity-")).length, 2);
    assert.equal(pool.client.calls.filter(sql => sql.startsWith("INSERT INTO public.stock_movements")).length, 2);
    assert.equal(pool.client.calls.some(sql => sql.includes("UPDATE public.delivery_challans SET status='dispatched'")), true);
    assert.equal(pool.client.calls.at(-1), "COMMIT");
    assert.equal(pool.client.released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("pending challan cancellation changes status without touching stock", async () => {
  const pool = new DispatchPool();
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(express.json());
  app.use(createDeliveryChallanRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}/cancel`, {
      method: "POST",
      headers: { "idempotency-key": "challan-cancel-pending-0001" }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { challan: { id: challanId, status: "cancelled" } });
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+")), false);
    assert.equal(pool.client.calls.some(sql => sql.includes("INSERT INTO public.stock_movements")), false);
    assert.equal(pool.client.calls.some(sql => sql.includes("SET status='cancelled'")), true);
    const auditIndex = pool.client.calls.findIndex(sql => sql.startsWith("INSERT INTO public.audit_logs") && sql.includes("delivery_challan.cancelled"));
    assert.notEqual(auditIndex, -1);
    assert.deepEqual(JSON.parse(String(pool.client.queryValues[auditIndex]?.[5])), { status: "pending" });
    assert.deepEqual(JSON.parse(String(pool.client.queryValues[auditIndex]?.[6])), { status: "cancelled", reversedStockMovements: 0 });
    assert.equal(pool.client.calls.at(-1), "COMMIT");
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("dispatched challan cancellation reverses the original stock movement", async () => {
  const pool = new DispatchPool(false, "dispatched");
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(express.json());
  app.use(createDeliveryChallanRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}/cancel`, {
      method: "POST",
      headers: { "idempotency-key": "challan-cancel-dispatched-001" }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { challan: { id: challanId, status: "cancelled" } });
    assert.equal(pool.client.calls.filter(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+")).length, 1);
    assert.equal(pool.client.calls.filter(sql => sql.includes("INSERT INTO public.stock_movements") && sql.includes("challan_cancel")).length, 1);
    const reversalInsertIndex = pool.client.calls.findIndex(sql => sql.startsWith("INSERT INTO public.stock_movements") && sql.includes("reason,reversal_of"));
    assert.notEqual(reversalInsertIndex, -1);
    assert.equal(pool.client.queryValues[reversalInsertIndex]?.[8], "movement-1");
    assert.equal(pool.client.calls.some(sql => sql.includes("SET status='cancelled'")), true);
    const auditIndex = pool.client.calls.findIndex(sql => sql.startsWith("INSERT INTO public.audit_logs") && sql.includes("delivery_challan.cancelled"));
    assert.notEqual(auditIndex, -1);
    assert.deepEqual(JSON.parse(String(pool.client.queryValues[auditIndex]?.[5])), { status: "dispatched" });
    assert.deepEqual(JSON.parse(String(pool.client.queryValues[auditIndex]?.[6])), { status: "cancelled", reversedStockMovements: 1 });
    assert.equal(pool.client.calls.at(-1), "COMMIT");
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("delivery challan total includes additional and legacy header charges with currency rounding", () => {
  assert.equal(calculateDeliveryChallanTotal(100, 5, [{ amount: "12.50" }, { amount: "2.25" }], ["3.00", "4.00"]), 126.75);
  assert.equal(calculateDeliveryChallanTotal(100, 5, []), 105);
  assert.equal(calculateDeliveryChallanTotal(100, 5, [], ["3.00", "4.00"]), 112);
});

test("optional challan party and delivery text rejects non-strings and oversized values", () => {
  assert.equal(readOptionalChallanText(undefined, 20), null);
  assert.equal(readOptionalChallanText("  Receiver  ", 20), "Receiver");
  assert.equal(readOptionalChallanText("   ", 20), null);
  assert.throws(() => readOptionalChallanText({ label: "Receiver" }, 20), /text field is invalid/);
  assert.throws(() => readOptionalChallanText("x".repeat(21), 20), /text field is invalid/);
});

test("converted and already-cancelled challans cannot be cancelled or mutate stock", async () => {
  for (const [status, key] of [["converted", "challan-cancel-converted-001"], ["cancelled", "challan-cancel-repeat-001"]] as const) {
    const pool = new DispatchPool(false, status);
    const app = express();
    const testSession: RequestHandler = (_req, res, next) => {
      res.locals.cloudUserId = userId;
      next();
    };
    app.use(express.json());
    app.use(createDeliveryChallanRouter(pool, testSession));
    app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
    });

    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise<void>(resolve => server.once("listening", resolve));
      const address = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}/cancel`, {
        method: "POST",
        headers: { "idempotency-key": key }
      });

      assert.equal(response.status, 409);
      assert.match((await response.json() as { error: string }).error, /Only a pending or dispatched challan can be cancelled/);
      assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances SET quantity=quantity+")), false);
      assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
      assert.equal(pool.client.calls.some(sql => sql.includes("SET status='cancelled'")), false);
      assert.equal(pool.client.calls.at(-1), "COMMIT");
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
});


const validEditBody = {
  challanNumber: "DC-EDIT-001",
  challanDate: "2026-12-21",
  purpose: "dispatch",
  partyId: "40000000-0000-4000-8000-000000000001",
  billingMode: "gst",
  grossWeight: "10",
  netWeight: "8",
  weightUnit: "KG",
  lines: [{ itemId: itemA, godownId, quantity: "2", unitPrice: "12.50", gstRate: "5", lineNotes: "updated" }],
  charges: [{ chargeType: "packing", payer: "sender", amount: "5.00", notes: "box" }],
  expectedUpdatedAt: "2026-12-21T10:00:00.000000Z"
};

async function sendChallanEdit(pool: DispatchPool, body: Record<string, unknown>, key: string) {
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(express.json());
  app.use(createDeliveryChallanRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/delivery-challans/${challanId}`, {
      method: "PUT",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body)
    });
    return { response, pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("pending challan edit replaces document rows atomically without touching stock", async () => {
  const pool = new DispatchPool(true);
  const { response } = await sendChallanEdit(pool, validEditBody, "challan-edit-success-0001");
  assert.equal(response.status, 200);
  const result = await response.json() as { challan: { id: string; status: string; totalAmount: string; updatedAt: string } };
  assert.equal(result.challan.id, challanId);
  assert.equal(result.challan.status, "pending");
  assert.equal(result.challan.totalAmount, "31.25");
  assert.equal(result.challan.updatedAt, "2026-12-21T10:01:00.000000Z");
  assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.delivery_challans SET challan_number=")), true);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.challan_lines")), true);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.challan_charges")), true);
  assert.equal(pool.client.calls.filter(sql => sql.startsWith("INSERT INTO public.challan_lines")).length, 1);
  assert.equal(pool.client.calls.filter(sql => sql.startsWith("INSERT INTO public.challan_charges")).length, 1);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances")), false);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.stock_movements")), false);
  assert.equal(pool.client.calls.at(-1), "COMMIT");
});

test("non-pending and stale challan edits are rejected before document or stock mutations", async () => {
  for (const [status, expectedStatus, key] of [
    ["dispatched", 409, "challan-edit-dispatched-001"],
    ["converted", 409, "challan-edit-converted-001"],
    ["cancelled", 409, "challan-edit-cancelled-001"],
    ["pending", 409, "challan-edit-stale-000001"]
  ] as const) {
    const pool = new DispatchPool(false, status);
    const body = status === "pending" ? { ...validEditBody, expectedUpdatedAt: "2026-12-20T10:00:00.000000Z" } : validEditBody;
    const { response } = await sendChallanEdit(pool, body, key);
    assert.equal(response.status, expectedStatus);
    assert.match((await response.json() as { error: string }).error, status === "pending" ? /changed after it was opened/ : /Only pending Delivery Challans can be edited/);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.delivery_challans SET challan_number=")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.challan_lines")), false);
    assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances") || sql.startsWith("INSERT INTO public.stock_movements")), false);
    assert.equal(pool.client.calls.at(-1), "COMMIT");
  }
});

test("challan edit rejects inactive stock locations without replacing existing lines", async () => {
  const pool = new DispatchPool(false, "pending", false);
  const { response } = await sendChallanEdit(pool, validEditBody, "challan-edit-invalid-godown-01");
  assert.equal(response.status, 400);
  assert.match((await response.json() as { error: string }).error, /stock location must be active/);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.delivery_challans SET challan_number=")), false);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("DELETE FROM public.challan_lines")), false);
  assert.equal(pool.client.calls.some(sql => sql.startsWith("UPDATE public.stock_balances") || sql.startsWith("INSERT INTO public.stock_movements")), false);
  assert.equal(pool.client.calls.at(-1), "COMMIT");
});


test("challan edit requires an expected updated timestamp before opening a transaction", async () => {
  const pool = new DispatchPool();
  const body = { ...validEditBody, expectedUpdatedAt: undefined };
  const { response } = await sendChallanEdit(pool, body, "challan-edit-no-timestamp-01");
  assert.equal(response.status, 400);
  assert.match((await response.json() as { error: string }).error, /expectedUpdatedAt/);
  assert.equal(pool.client.calls.length, 0);
});
